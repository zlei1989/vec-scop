import { waitForRunToFinish } from '@vec-scope/api';
import type {
  RunResponse,
  ViewPreviewResponse,
} from '@vec-scope/contracts';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { POST as previewRoute } from '../app/api/runs/preview/route';
import { POST as createRunRoute } from '../app/api/runs/route';
import { startFakeMlServer, type FakeMlServer } from './fake-ml-server';
import { isolateDataDir, jsonRequest, readJson } from './helpers';
import { defaultRunRequest, importSampleSnapshot } from './run-fixtures';

let env: ReturnType<typeof isolateDataDir>;
let ml: FakeMlServer;
let previousMlUrl: string | undefined;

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

async function preview(body: unknown): Promise<Response> {
  return previewRoute(jsonRequest('http://localhost/api/runs/preview', body), undefined as never);
}

async function createRun(body: unknown): Promise<Response> {
  return createRunRoute(jsonRequest('http://localhost/api/runs', body), undefined as never);
}

describe('文本视角预览与校验', () => {
  it('预览按字段顺序构造的实际文本、缺失与截断计数；不存在字段被拒绝', async () => {
    const longTitle = '标'.repeat(250);
    const text = [
      JSON.stringify({ id: '1', content: '内容一', title: '标题一' }),
      JSON.stringify({ id: '2', content: '内容二' }),
      JSON.stringify({ id: '3', content: '内容三', title: '   ' }),
      JSON.stringify({ id: '4', content: '内容四', title: longTitle }),
      JSON.stringify({ id: '5', content: '内容五' }),
    ].join('\n');
    const snapshot = importSampleSnapshot(5, text);
    const response = await preview({
      snapshotId: snapshot.id,
      maxCharsPerView: 200,
      previewCount: 4,
      views: [
        { name: '内容视角', fields: ['content'], weight: 1 },
        { name: '文档形态视角', fields: ['title'], weight: 0 },
        { name: '标题加内容', fields: ['title', 'content'], weight: 0.5 },
      ],
    });
    expect(response.status).toBe(200);
    const body = await readJson<ViewPreviewResponse>(response);
    expect(body.snapshotId).toBe(snapshot.id);
    expect(body.recordCount).toBe(5);
    expect(body.maxCharsPerView).toBe(200);
    expect(body.textRule).toBe('fields-newline-join-v1');
    expect(body.views).toHaveLength(3);

    const content = body.views[0]!;
    expect(content).toMatchObject({
      index: 0,
      name: '内容视角',
      fields: ['content'],
      weight: 1,
      active: true,
      recordCount: 5,
      missingCount: 0,
      truncatedCount: 0,
      usable: true,
      missingByField: [{ field: 'content', missingCount: 0 }],
    });
    expect(content.previews).toHaveLength(4);
    expect(content.previews[0]).toMatchObject({
      lineNumber: 1,
      text: '内容一',
      rawLength: 3,
      missing: false,
      truncated: false,
      missingFields: [],
    });

    const title = body.views[1]!;
    expect(title).toMatchObject({
      index: 1,
      name: '文档形态视角',
      fields: ['title'],
      weight: 0,
      active: false,
      recordCount: 5,
      missingCount: 3,
      truncatedCount: 1,
      usable: true,
      missingByField: [{ field: 'title', missingCount: 3 }],
    });
    expect(title.previews.map((sample) => sample.lineNumber)).toEqual([1, 2, 3, 4]);
    expect(title.previews[0]).toMatchObject({ text: '标题一', missing: false });
    expect(title.previews[1]).toMatchObject({
      text: '',
      rawLength: 0,
      missing: true,
      missingFields: ['title'],
    });
    expect(title.previews[2]).toMatchObject({ text: '', missing: true, missingFields: ['title'] });
    expect(title.previews[3]).toMatchObject({
      text: '标'.repeat(200),
      rawLength: 250,
      truncated: true,
      missing: false,
    });

    const combined = body.views[2]!;
    expect(combined.fields).toEqual(['title', 'content']);
    expect(combined.missingCount).toBe(0);
    expect(combined.truncatedCount).toBe(1);
    expect(combined.missingByField).toEqual([
      { field: 'title', missingCount: 3 },
      { field: 'content', missingCount: 0 },
    ]);
    expect(combined.previews[0]).toMatchObject({
      lineNumber: 1,
      text: '标题一\n内容一',
      rawLength: 7,
      truncated: false,
      missing: false,
    });
    expect(combined.previews[1]).toMatchObject({
      text: '内容二',
      rawLength: 3,
      truncated: false,
    });
    expect(combined.previews[3]).toMatchObject({
      text: '标'.repeat(200),
      rawLength: 254,
      truncated: true,
    });

    const unknownField = await preview({
      snapshotId: snapshot.id,
      views: [{ name: '不存在字段', fields: ['does_not_exist'], weight: 1 }],
    });
    expect(unknownField.status).toBe(400);
    expect(((await unknownField.json()) as { error: string }).error).toContain('不存在的字段');
  });

  it('文档形态字段全缺失时提示无可信信号，拒绝以该视角作为聚类输入；权重 0 可运行并记录 skipped', async () => {
    const text = Array.from({ length: 6 }, (_, index) =>
      JSON.stringify({
        id: `n-${index + 1}`,
        content: `支付产品资料第 ${index + 1} 条：功能介绍、费率与适用场景。`,
        title: null,
      }),
    ).join('\n');
    const snapshot = importSampleSnapshot(6, text);
    expect(snapshot.fields.find((field) => field.path === 'title')?.fillCount).toBe(0);

    const previewResponse = await preview({
      snapshotId: snapshot.id,
      views: [
        { name: '内容视角', fields: ['content'], weight: 1 },
        { name: '文档形态视角', fields: ['title'], weight: 2 },
      ],
    });
    expect(previewResponse.status).toBe(200);
    const previewBody = await readJson<ViewPreviewResponse>(previewResponse);
    expect(previewBody.views[1]).toMatchObject({
      missingCount: 6,
      usable: false,
      active: true,
      missingByField: [{ field: 'title', missingCount: 6 }],
    });
    expect(previewBody.views[1]!.previews.every((sample) => sample.text === '')).toBe(true);

    const request = defaultRunRequest(snapshot.id);
    const rejected = await createRun({
      ...request,
      views: [
        { name: '内容视角', fields: ['content'], weight: 1 },
        { name: '文档形态视角', fields: ['title'], weight: 2 },
      ],
    });
    expect(rejected.status).toBe(400);
    const rejectedBody = (await rejected.json()) as { error: string };
    expect(rejectedBody.error).toContain('没有可用文本');
    expect(rejectedBody.error).toContain('无法保证分开');
    expect(ml.calls.embed).toBe(0);

    const zeroWeight = await createRun({
      ...request,
      views: [
        { name: '内容视角', fields: ['content'], weight: 1 },
        { name: '文档形态视角', fields: ['title'], weight: 0 },
      ],
    });
    expect(zeroWeight.status).toBe(201);
    const created = (await readJson<RunResponse>(zeroWeight)).run;
    const completed = await waitForRunToFinish(created.id, { timeoutMs: 15_000 });
    expect(completed.status).toBe('completed');
    expect(completed.artifacts.views[1]).toMatchObject({
      skipped: true,
      cacheKey: null,
      path: null,
      missingCount: 6,
    });
    expect(completed.artifacts.views[0]!.skipped).toBe(false);
    expect(completed.artifacts.combined?.weights).toEqual([1]);
    expect(completed.artifacts.combined?.dimension).toBe(4);
    expect(completed.points).toHaveLength(6);
  });

  it('创建前拒绝全零权重与超过记录数的 min_cluster_size', async () => {
    const snapshot = importSampleSnapshot(24);
    const request = defaultRunRequest(snapshot.id);
    const zeroWeights = await createRun({
      ...request,
      views: [
        { name: '内容视角', fields: ['content'], weight: 0 },
        { name: '文档形态视角', fields: ['title'], weight: 0 },
      ],
    });
    expect(zeroWeights.status).toBe(400);
    expect(((await zeroWeights.json()) as { error: string }).error).toContain('至少一个视角');

    const tooLarge = await createRun({
      ...request,
      hdbscan: { ...request.hdbscan!, minClusterSize: 99 },
    });
    expect(tooLarge.status).toBe(400);
    expect(((await tooLarge.json()) as { error: string }).error).toContain(
      '不能大于参与运行的记录数',
    );
    expect(ml.calls.embed).toBe(0);
  });
});
