import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getRunDetail, isRunActive } from '@vec-scope/api';
import type { RunDetail, RunResponse } from '@vec-scope/contracts';
import { POST as createRunRoute } from '../app/api/runs/route';
import { POST as cancelRunRoute } from '../app/api/runs/[id]/cancel/route';
import { POST as retryRunRoute } from '../app/api/runs/[id]/retry/route';
import { startFakeMlServer, type FakeMlServer } from './fake-ml-server';
import { isolateDataDir, jsonRequest, readJson } from './helpers';
import { defaultRunRequest, importSampleSnapshot } from './run-fixtures';

let env: ReturnType<typeof isolateDataDir>;
let ml: FakeMlServer;
let previousMlUrl: string | undefined;

function context(id: string) {
  return { params: Promise.resolve({ id }) };
}

async function createRun(body: unknown): Promise<RunDetail> {
  const response = await createRunRoute(
    jsonRequest('http://localhost/api/runs', body),
    undefined as never,
  );
  expect(response.status).toBe(201);
  return (await readJson<RunResponse>(response)).run;
}

async function waitFor<T>(probe: () => T | null | undefined | false, timeoutMs = 5_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const result = probe();
    if (result) return result;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error('等待条件超时');
}

async function cancel(id: string): Promise<Response> {
  return cancelRunRoute(
    new Request(`http://localhost/api/runs/${id}/cancel`, { method: 'POST' }),
    context(id),
  );
}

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

describe('协作式取消运行（公开路由）', () => {
  it('执行中只登记取消请求，在当前 embed 阶段边界持久化为 cancelled；不调用后续阶段，可重试并复用缓存', async () => {
    ml.options.delayEmbedMs = 120;
    const snapshot = importSampleSnapshot();
    const created = await createRun(defaultRunRequest(snapshot.id));

    await waitFor(() => {
      const run = getRunDetail(created.id);
      return run.stages.find((stage) => stage.name === 'embed')?.status === 'running';
    });
    const umapCallsBefore = ml.calls.umap;
    const hdbscanCallsBefore = ml.calls.hdbscan;
    const response = await cancel(created.id);
    expect(response.status).toBe(202);
    const requested = (await readJson<RunResponse>(response)).run;
    expect(requested.status).toBe('running');
    expect(requested.cancelRequestedAt).toBeTruthy();
    expect(isRunActive(created.id)).toBe(true);

    const cancelled = await waitFor(() => {
      const run = getRunDetail(created.id);
      return run.status === 'cancelled' ? run : null;
    }, 15_000);
    expect(cancelled.cancelRequestedAt).toBeTruthy();
    expect(cancelled.revision).toBeGreaterThan(requested.revision);
    expect(cancelled.failedStage).toBeNull();
    expect(cancelled.error).toBeNull();
    expect(cancelled.stages.find((stage) => stage.name === 'embed')?.status).toBe('completed');
    expect(cancelled.stages.find((stage) => stage.name === 'reduce')?.status).toBe('cancelled');
    expect(cancelled.stages.find((stage) => stage.name === 'cluster')?.status).toBe('cancelled');
    expect(cancelled.stages.find((stage) => stage.name === 'visualize')?.status).toBe('cancelled');
    expect(cancelled.artifacts.combined).not.toBeNull();
    expect(cancelled.artifacts.reduction).toBeNull();
    expect(cancelled.points).toEqual([]);
    expect(ml.calls.umap).toBe(umapCallsBefore);
    expect(ml.calls.hdbscan).toBe(hdbscanCallsBefore);
    // 终态后 runner 不再持有该任务，也没有遗留可执行的排队项。
    await waitFor(() => !isRunActive(created.id));

    // 再次取消是幂等的；完成后的运行不能再取消。
    const again = await cancel(created.id);
    expect(again.status).toBe(202);
    expect((await readJson<RunResponse>(again)).run.status).toBe('cancelled');

    const embedCallsBeforeRetry = ml.calls.embed;
    const retry = await retryRunRoute(
      new Request(`http://localhost/api/runs/${created.id}/retry`, { method: 'POST' }),
      context(created.id),
    );
    expect(retry.status).toBe(202);
    const retryRun = (await readJson<RunResponse>(retry)).run;
    expect(retryRun.cancelRequestedAt).toBeNull();
    expect(['queued', 'running', 'completed']).toContain(retryRun.status);
    const completed = await waitFor(() => {
      const run = getRunDetail(created.id);
      return run.status === 'completed' ? run : null;
    }, 15_000);
    expect(completed.stages.every((stage) => stage.status === 'completed')).toBe(true);
    expect(completed.stages.find((stage) => stage.name === 'embed')?.cacheHit).toBe(true);
    expect(ml.calls.embed).toBe(embedCallsBeforeRetry);
    expect(ml.calls.umap).toBeGreaterThan(umapCallsBefore);

    const completeCancel = await cancel(created.id);
    expect(completeCancel.status).toBe(409);
    expect(((await completeCancel.json()) as { error: string }).error).toContain('已经完成');
  });

  it('尚在排队的运行立即取消并移出队列，不会在占位任务之后偷偷开始', async () => {
    ml.options.delayEmbedMs = 80;
    const snapshot = importSampleSnapshot();
    const first = await createRun(defaultRunRequest(snapshot.id));
    const second = await createRun(defaultRunRequest(snapshot.id));
    expect(second.status).toBe('queued');
    expect(isRunActive(second.id)).toBe(true);

    const response = await cancel(second.id);
    expect(response.status).toBe(202);
    const cancelled = (await readJson<RunResponse>(response)).run;
    expect(cancelled.status).toBe('cancelled');
    expect(cancelled.stages.every((stage) => stage.status === 'cancelled')).toBe(true);
    expect(isRunActive(second.id)).toBe(false);

    const firstDone = await waitFor(() => {
      const run = getRunDetail(first.id);
      return run.status === 'completed' ? run : null;
    }, 15_000);
    expect(firstDone.status).toBe('completed');
    const secondAfter = getRunDetail(second.id);
    expect(secondAfter.status).toBe('cancelled');
    expect(secondAfter.stages.every((stage) => stage.status === 'cancelled')).toBe(true);
    expect(secondAfter.artifacts.combined).toBeNull();
  });
});
