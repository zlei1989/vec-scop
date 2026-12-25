import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { waitForRunToFinish } from '@workbench/api';
import type { RunDetail, RunResponse } from '@workbench/contracts';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { GET as getRunRoute } from '../app/api/runs/[id]/route';
import { POST as retryRunRoute } from '../app/api/runs/[id]/retry/route';
import { GET as streamRunRoute } from '../app/api/runs/[id]/stream/route';
import { POST as createRunRoute } from '../app/api/runs/route';
import { startFakeMlServer, type FakeMlServer } from './fake-ml-server';
import { isolateDataDir, jsonRequest, readJson } from './helpers';
import { defaultRunRequest, importSampleSnapshot } from './run-fixtures';

let env: ReturnType<typeof isolateDataDir>;
let ml: FakeMlServer;
let previousMlUrl: string | undefined;
const dataDir = () => process.env.LABELING_DATA_DIR as string;

beforeEach(async () => {
  env = isolateDataDir();
  previousMlUrl = process.env.LABELING_ML_URL;
  ml = await startFakeMlServer();
  process.env.LABELING_ML_URL = ml.url;
});

afterEach(async () => {
  await ml.close();
  if (previousMlUrl === undefined) delete process.env.LABELING_ML_URL;
  else process.env.LABELING_ML_URL = previousMlUrl;
  env.restore();
});

function runContext(id: string) {
  return { params: Promise.resolve({ id }) };
}

async function createRun(body: unknown): Promise<Response> {
  return createRunRoute(jsonRequest('http://localhost/api/runs', body), undefined as never);
}

async function fetchRun(id: string): Promise<RunDetail> {
  const response = await getRunRoute(new Request(`http://localhost/api/runs/${id}`), runContext(id));
  expect(response.status).toBe(200);
  return (await readJson<RunResponse>(response)).run;
}

async function readUntil(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  predicate: (buffer: string) => boolean,
  timeoutMs: number,
): Promise<string> {
  const decoder = new TextDecoder();
  let buffer = '';
  const deadline = Date.now() + timeoutMs;
  while (!predicate(buffer)) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) throw new Error(`SSE 读取超时，已收到：${buffer.slice(-800)}`);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const result = await Promise.race([
      reader.read(),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error('SSE 读取超时')), remaining);
      }),
    ]).finally(() => {
      if (timer) clearTimeout(timer);
    });
    if (result.done) break;
    buffer += decoder.decode(result.value, { stream: true });
  }
  return buffer;
}

function parseRunEvents(buffer: string): RunDetail[] {
  return buffer
    .split(/\r?\n\r?\n/)
    .filter((block) => block.startsWith('event: run'))
    .map((block) => {
      const dataLine = block.split(/\r?\n/).find((line) => line.startsWith('data: '));
      if (!dataLine) throw new Error('event: run 缺少 data 行');
      return (JSON.parse(dataLine.slice('data: '.length)) as { run: RunDetail }).run;
    });
}

describe('SSE 状态流与运行生命周期', () => {
  it('SSE 在阶段进度与完成时推送详情；执行中再次重试返回 409', async () => {
    ml.options.delayEmbedMs = 20;
    ml.options.delayUmapMs = 120;
    const snapshot = importSampleSnapshot();
    const createdResponse = await createRun(defaultRunRequest(snapshot.id));
    expect(createdResponse.status).toBe(201);
    const created = (await readJson<RunResponse>(createdResponse)).run;

    const conflictResponse = await retryRunRoute(
      new Request(`http://localhost/api/runs/${created.id}/retry`, { method: 'POST' }),
      runContext(created.id),
    );
    expect(conflictResponse.status).toBe(409);
    expect(((await conflictResponse.json()) as { error: string }).error).toContain(
      '不能重复启动',
    );

    const controller = new AbortController();
    const streamResponse = await streamRunRoute(
      new Request(`http://localhost/api/runs/${created.id}/stream`, { signal: controller.signal }),
      runContext(created.id),
    );
    expect(streamResponse.status).toBe(200);
    expect(streamResponse.headers.get('content-type')).toContain('text/event-stream');
    const reader = streamResponse.body!.getReader();
    let buffer = '';
    try {
      buffer = await readUntil(
        reader,
        // 只匹配顶层 run.status；阶段也有 status=completed，不能混用。
        (text) => text.includes('event: run') && text.includes('"status":"completed","stages"'),
        15_000,
      );
    } finally {
      controller.abort();
      await reader.cancel().catch(() => undefined);
    }
    expect(buffer).toContain('retry: 1000');
    const events = parseRunEvents(buffer);
    expect(events.length).toBeGreaterThanOrEqual(2);
    expect(['queued', 'running']).toContain(events[0]!.status);
    expect(events.at(-1)!.status).toBe('completed');
    for (let index = 1; index < events.length; index += 1) {
      expect(events[index]!.revision).toBeGreaterThan(events[index - 1]!.revision);
    }
    // 流中确实有阶段进度（部分进度或 running 状态）
    expect(
      events.some((event) =>
        event.stages.some(
          (stage) => stage.status === 'running' || (stage.status === 'completed' && stage.progress === 1),
        ),
      ),
    ).toBe(true);
    const final = events.at(-1)!;
    expect(final.points).toHaveLength(24);
    expect(final.clusters.length).toBeGreaterThan(0);
    expect(final.artifacts.combined).not.toBeNull();
    expect(JSON.stringify(final)).not.toContain('"vectors"');

    const detail = await fetchRun(created.id);
    expect(detail.status).toBe('completed');

    // 终态之后再打开流，仍会立即收到完整的最终详情
    const finalController = new AbortController();
    const finalStream = await streamRunRoute(
      new Request(`http://localhost/api/runs/${created.id}/stream`, {
        signal: finalController.signal,
      }),
      runContext(created.id),
    );
    const finalReader = finalStream.body!.getReader();
    let finalBuffer = '';
    try {
      finalBuffer = await readUntil(finalReader, (text) => text.includes('event: run'), 5_000);
    } finally {
      finalController.abort();
      await finalReader.cancel().catch(() => undefined);
    }
    const finalEvents = parseRunEvents(finalBuffer);
    expect(finalEvents[0]!.status).toBe('completed');
    expect(finalEvents[0]!.revision).toBe(detail.revision);
  });

  it('进程重启导致的未完成运行会被标为失败并可从失败阶段重试（缓存保留）', async () => {
    const snapshot = importSampleSnapshot();
    const createdResponse = await createRun(defaultRunRequest(snapshot.id));
    const created = (await readJson<RunResponse>(createdResponse)).run;
    const completed = await waitForRunToFinish(created.id, { timeoutMs: 15_000 });
    expect(completed.status).toBe('completed');

    // 直接改写本地运行记录，模拟服务在 visualize 阶段被杀掉后重新启动
    const file = join(dataDir(), 'runs', created.id, 'run.json');
    const stored = JSON.parse(readFileSync(file, 'utf8')) as RunDetail;
    const interrupted = {
      ...stored,
      status: 'running' as const,
      failedStage: null,
      error: null,
      stages: stored.stages.map((stage) =>
        stage.name === 'visualize'
          ? {
              ...stage,
              status: 'running' as const,
              progress: 0.3,
              finishedAt: null,
              durationMs: null,
              detail: '被中断之前',
            }
          : stage,
      ),
      artifacts: { ...stored.artifacts, visualization: null },
      updatedAt: new Date().toISOString(),
    };
    writeFileSync(file, JSON.stringify(interrupted), 'utf8');

    const reconciled = await fetchRun(created.id);
    expect(reconciled.status).toBe('failed');
    expect(reconciled.failedStage).toBe('visualize');
    expect(reconciled.error).toContain('重启');
    expect(reconciled.error).toContain('重试');
    expect(reconciled.stages.find((stage) => stage.name === 'embed')?.status).toBe('completed');
    expect(reconciled.stages.find((stage) => stage.name === 'cluster')?.status).toBe('completed');
    expect(reconciled.stages.find((stage) => stage.name === 'visualize')?.status).toBe('failed');
    expect(reconciled.artifacts.reduction).not.toBeNull();
    expect(reconciled.points).toEqual([]);

    const embedCalls = ml.calls.embed;
    const umapCalls = ml.calls.umap;
    const retryResponse = await retryRunRoute(
      new Request(`http://localhost/api/runs/${created.id}/retry`, { method: 'POST' }),
      runContext(created.id),
    );
    expect(retryResponse.status).toBe(202);
    const retried = await waitForRunToFinish(created.id, { timeoutMs: 15_000 });
    expect(retried.status).toBe('completed');
    expect(retried.stages.every((stage) => stage.status === 'completed')).toBe(true);
    expect(ml.calls.embed).toBe(embedCalls);
    // 第一次运行已经写入 2D 展示缓存；重试时直接命中，不再调用 UMAP。
    expect(ml.calls.umap).toBe(umapCalls);
    expect(retried.stages.find((stage) => stage.name === 'visualize')?.cacheHit).toBe(true);
    expect(retried.artifacts.visualization).not.toBeNull();
    expect(retried.points).toHaveLength(24);
  });
});
