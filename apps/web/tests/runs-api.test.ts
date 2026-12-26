import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { waitForRunToFinish } from '@vec-scope/api';
import {
  RUN_STAGE_ORDER,
  type ClusterCoordinatesArtifact,
  type CombinedEmbeddingsArtifact,
  type HdbscanAssignmentsArtifact,
  type RunDetail,
  type RunListResponse,
  type RunResponse,
  type VisualizationCoordinatesArtifact,
  type ViewEmbeddingsArtifact,
} from '@vec-scope/contracts';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { GET as listRunsRoute, POST as createRunRoute } from '../app/api/runs/route';
import { GET as getRunRoute } from '../app/api/runs/[id]/route';
import { POST as retryRunRoute } from '../app/api/runs/[id]/retry/route';
import { GET as mlHealthRoute } from '../app/api/ml/health/route';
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

function readArtifact<T>(relativePath: string | null | undefined): T {
  expect(relativePath).toBeTruthy();
  return JSON.parse(readFileSync(join(dataDir(), relativePath as string), 'utf8')) as T;
}

function norm(vector: number[]): number {
  return Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
}

/** 测试侧的独立实现：按规格公式验证合并向量，不复用被测函数。 */
function expectedCombined(viewVectors: number[][][], weights: number[]): number[][] {
  return viewVectors[0]!.map((_, row) => {
    const chunks: number[] = [];
    for (let part = 0; part < viewVectors.length; part += 1) {
      const vector = viewVectors[part]![row]!;
      const length = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
      for (const value of vector) chunks.push((value / length) * weights[part]!);
    }
    const length = Math.sqrt(chunks.reduce((sum, value) => sum + value * value, 0));
    return chunks.map((value) => value / length);
  });
}

describe('聚类运行（确定性假计算服务）', () => {
  it('完成 embed→reduce→cluster→visualize，并持久化视角嵌入、合并向量、聚类坐标、2D 坐标、标签与成员强度', async () => {
    const snapshot = importSampleSnapshot();
    const response = await createRun(defaultRunRequest(snapshot.id));
    expect(response.status).toBe(201);
    const created = (await readJson<RunResponse>(response)).run;
    expect(['queued', 'running']).toContain(created.status);
    expect(created.id).toMatch(/^run_/);

    const run = await waitForRunToFinish(created.id, { timeoutMs: 15_000 });
    expect(run.status).toBe('completed');
    expect(run.error).toBeNull();
    expect(run.failedStage).toBeNull();
    expect(run.stages.map((stage) => stage.name)).toEqual([...RUN_STAGE_ORDER]);
    expect(run.stages.every((stage) => stage.status === 'completed' && stage.progress === 1)).toBe(
      true,
    );
    expect(run.stats).toMatchObject({
      recordCount: 24,
      combinedDimension: 8,
      clusterCount: 2,
      noiseCount: 3,
    });
    expect(run.stats.noiseRatio).toBeCloseTo(0.125, 12);

    expect(run.artifacts.views).toHaveLength(2);
    for (const view of run.artifacts.views) {
      expect(view.skipped).toBe(false);
      expect(view.dimension).toBe(4);
      expect(view.recordCount).toBe(24);
      expect(view.missingCount).toBe(0);
      expect(view.path).toMatch(/^cache\/view-embeddings\/[a-f0-9]{32}\.json$/);
    }

    const viewArtifacts = run.artifacts.views.map((view) =>
      readArtifact<ViewEmbeddingsArtifact>(view.path),
    );
    for (const artifact of viewArtifacts) {
      expect(artifact.kind).toBe('view-embeddings');
      expect(artifact.normalized).toBe(true);
      expect(artifact.vectors).toHaveLength(24);
      expect(artifact.dimension).toBe(4);
      expect(artifact.lineNumbers).toEqual(
        Array.from({ length: 24 }, (_, index) => index + 1),
      );
      expect(artifact.vectors.every((vector) => vector.length === 4)).toBe(true);
      for (const vector of artifact.vectors) expect(norm(vector)).toBeCloseTo(1, 3);
      expect(artifact.missing.every((flag) => flag === false)).toBe(true);
    }

    const combined = readArtifact<CombinedEmbeddingsArtifact>(run.artifacts.combined?.path);
    expect(combined.kind).toBe('combined-embeddings');
    expect(combined.dimension).toBe(8);
    expect(combined.vectors).toHaveLength(24);
    expect(combined.normalized).toBe(true);
    expect(combined.sourceKeys).toEqual(viewArtifacts.map((artifact) => artifact.cacheKey));
    expect(combined.weights).toEqual([1, 0.3]);
    const expected = expectedCombined(
      viewArtifacts.map((artifact) => artifact.vectors),
      [1, 0.3],
    );
    combined.vectors.forEach((vector, row) => {
      expect(vector).toHaveLength(8);
      expect(norm(vector)).toBeCloseTo(1, 12);
      vector.forEach((value, column) => {
        expect(value).toBeCloseTo(expected[row]![column]!, 10);
      });
    });
    expect(combined.vectors.map((vector) => vector.slice(0, 4))).not.toEqual(
      viewArtifacts[0]!.vectors,
    );

    const reduction = readArtifact<ClusterCoordinatesArtifact>(run.artifacts.reduction?.path);
    expect(reduction.kind).toBe('cluster-coordinates');
    expect(reduction.dimensions).toBe(4);
    expect(reduction.coordinates).toHaveLength(24);
    expect(reduction.coordinates.every((row) => row.length === 4)).toBe(true);
    expect(reduction.effective.nNeighbors).toBe(5);
    expect(reduction.effective.nComponents).toBe(4);

    const assignments = readArtifact<HdbscanAssignmentsArtifact>(run.artifacts.clustering?.path);
    expect(assignments.kind).toBe('hdbscan-assignments');
    expect(assignments.labels).toHaveLength(24);
    expect(assignments.labels.filter((label) => label === -1)).toHaveLength(3);
    expect(assignments.clusterCount).toBe(2);
    expect(assignments.noiseCount).toBe(3);
    expect(assignments.probabilities.every((value) => value >= 0 && value <= 1)).toBe(true);
    expect(new Set(assignments.labels.filter((label) => label >= 0))).toEqual(new Set([0, 1]));

    const visualization = readArtifact<VisualizationCoordinatesArtifact>(
      run.artifacts.visualization?.path,
    );
    expect(visualization.kind).toBe('visualization-coordinates');
    expect(visualization.dimensions).toBe(2);
    expect(visualization.coordinates).toHaveLength(24);
    expect(visualization.coordinates.every((row) => row.length === 2)).toBe(true);
    expect(visualization.cacheKey).not.toBe(reduction.cacheKey);

    // HDBSCAN 只能收到 UMAP 聚类空间坐标（4 维）；2D 展示坐标走的是另一次独立 UMAP。
    expect(ml.hdbscanRequests).toHaveLength(1);
    expect(ml.hdbscanRequests[0]!.coordinates).toEqual(reduction.coordinates);
    expect(ml.hdbscanRequests[0]!.coordinates.every((row) => row.length === 4)).toBe(true);
    expect(ml.umapRequests).toHaveLength(2);
    expect(ml.umapRequests[0]!.nComponents).toBe(4);
    expect(ml.umapRequests[1]!.nComponents).toBe(2);
    expect(ml.umapRequests[1]!.vectors).toEqual(combined.vectors);
    expect(ml.umapRequests[1]!.seed).toBe(7);
    expect(ml.embedRequests.reduce((sum, request) => sum + request.texts.length, 0)).toBe(48);

    expect(run.points).toHaveLength(24);
    expect(run.points.filter((point) => point.cluster === -1)).toHaveLength(3);
    expect(run.clusters.map((cluster) => cluster.size).reduce((a, b) => a + b, 0)).toBe(21);
    expect(run.clusters.every((cluster) => cluster.representatives.length > 0)).toBe(true);
    expect(run.clusters.every((cluster) => cluster.representatives.length <= 5)).toBe(true);
    expect(run.noiseMembers).toHaveLength(3);
    expect(run.detailError).toBeNull();
    for (const point of run.points) {
      const rowIndex = point.lineNumber - 1;
      expect(point.x).toBeCloseTo(visualization.coordinates[rowIndex]![0]!, 12);
      expect(point.y).toBeCloseTo(visualization.coordinates[rowIndex]![1]!, 12);
      expect(point.cluster).toBe(assignments.labels[rowIndex]!);
      expect(point.probability).toBe(assignments.probabilities[rowIndex]!);
      expect(point.preview.length).toBeGreaterThan(0);
    }
    expect(run.clusters.flatMap((cluster) => cluster.representatives).length).toBeGreaterThan(0);
    expect(run.noiseMembers.every((member) => member.preview.includes('支付'))).toBe(true);
    expect(run.warnings.some((warning) => warning.includes('噪声'))).toBe(true);
    // 浏览器拿到的详情不含嵌入向量大数组
    expect(JSON.stringify(run)).not.toContain('"vectors"');

    const listResponse = await listRunsRoute(new Request('http://localhost/api/runs'), undefined as never);
    expect(listResponse.status).toBe(200);
    const listBody = await readJson<RunListResponse>(listResponse);
    expect(listBody.runs).toHaveLength(1);
    expect(listBody.runs[0]!.id).toBe(run.id);
    expect('points' in listBody.runs[0]!).toBe(false);
    expect(JSON.stringify(listBody)).not.toContain('"vectors"');

    const healthResponse = await mlHealthRoute(
      new Request('http://localhost/api/ml/health'),
      undefined as never,
    );
    expect(healthResponse.status).toBe(200);
    const healthBody = (await healthResponse.json()) as {
      health: { reachable: boolean; health: { ok: boolean; model: { id: string } } | null };
    };
    expect(healthBody.health.reachable).toBe(true);
    expect(healthBody.health.health?.ok).toBe(true);
    expect(healthBody.health.health?.model.id).toBe('Qwen/Qwen3-Embedding-0.6B');
  });

  it('调整权重只影响合并向量及下游：视角嵌入缓存复用，旧运行不被改写；只改 HDBSCAN 参数只重算聚类', async () => {
    const snapshot = importSampleSnapshot();
    const firstCreated = await createRun(defaultRunRequest(snapshot.id));
    expect(firstCreated.status).toBe(201);
    const first = await waitForRunToFinish(
      (await readJson<RunResponse>(firstCreated)).run.id,
      { timeoutMs: 15_000 },
    );
    expect(first.status).toBe('completed');
    const firstCombined = readArtifact<CombinedEmbeddingsArtifact>(first.artifacts.combined?.path);
    const embedCallsAfterFirst = ml.calls.embed;
    const umapCallsAfterFirst = ml.calls.umap;
    const hdbscanCallsAfterFirst = ml.calls.hdbscan;
    expect(embedCallsAfterFirst).toBeGreaterThan(0);
    expect(umapCallsAfterFirst).toBe(2);
    expect(hdbscanCallsAfterFirst).toBe(1);

    const weightedBody = {
      ...defaultRunRequest(snapshot.id),
      views: [
        { name: '内容视角', fields: ['content'], weight: 1 },
        { name: '文档形态视角', fields: ['title'], weight: 3 },
      ],
    };
    const secondCreated = await createRun(weightedBody);
    expect(secondCreated.status).toBe(201);
    const second = await waitForRunToFinish(
      (await readJson<RunResponse>(secondCreated)).run.id,
      { timeoutMs: 15_000 },
    );
    expect(second.status).toBe('completed');
    expect(second.id).not.toBe(first.id);

    // 同一视角文本的嵌入缓存被复用：没有新的 /embed 调用；权重变化只让合并与下游缓存失效。
    expect(ml.calls.embed).toBe(embedCallsAfterFirst);
    expect(ml.calls.umap).toBe(umapCallsAfterFirst + 2);
    expect(ml.calls.hdbscan).toBe(hdbscanCallsAfterFirst + 1);
    expect(second.stages.find((stage) => stage.name === 'embed')?.cacheHit).toBe(true);
    expect(second.artifacts.views.map((view) => view.cacheKey)).toEqual(
      first.artifacts.views.map((view) => view.cacheKey),
    );
    const secondCombined = readArtifact<CombinedEmbeddingsArtifact>(second.artifacts.combined?.path);
    expect(secondCombined.cacheKey).not.toBe(firstCombined.cacheKey);
    expect(secondCombined.weights).toEqual([1, 3]);
    expect(secondCombined.vectors).not.toEqual(firstCombined.vectors);
    const viewArtifacts = second.artifacts.views.map((view) =>
      readArtifact<ViewEmbeddingsArtifact>(view.path),
    );
    const expected = expectedCombined(
      viewArtifacts.map((artifact) => artifact.vectors),
      [1, 3],
    );
    secondCombined.vectors.forEach((vector, row) => {
      vector.forEach((value, column) => {
        expect(value).toBeCloseTo(expected[row]![column]!, 10);
      });
    });
    // 假 HDBSCAN 使用传入的坐标做确定性分组；聚类输入变了，标签可以不同，且结果已持久化。
    expect(second.artifacts.clustering?.cacheKey).not.toBe(first.artifacts.clustering?.cacheKey);

    // 只改 HDBSCAN 参数：嵌入、UMAP 聚类坐标、2D 展示坐标都应来自缓存；只重算 HDBSCAN。
    const umapCallsBeforeThird = ml.calls.umap;
    const hdbscanCallsBeforeThird = ml.calls.hdbscan;
    const thirdBody = {
      ...weightedBody,
      hdbscan: { ...weightedBody.hdbscan!, minSamples: 4 },
    };
    const thirdCreated = await createRun(thirdBody);
    expect(thirdCreated.status).toBe(201);
    const third = await waitForRunToFinish(
      (await readJson<RunResponse>(thirdCreated)).run.id,
      { timeoutMs: 15_000 },
    );
    expect(third.status).toBe('completed');
    expect(ml.calls.embed).toBe(embedCallsAfterFirst);
    expect(ml.calls.umap).toBe(umapCallsBeforeThird);
    expect(ml.calls.hdbscan).toBe(hdbscanCallsBeforeThird + 1);
    expect(third.stages.find((stage) => stage.name === 'reduce')?.cacheHit).toBe(true);
    expect(third.stages.find((stage) => stage.name === 'visualize')?.cacheHit).toBe(true);
    expect(third.stages.find((stage) => stage.name === 'cluster')?.cacheHit).toBe(false);
    expect(third.artifacts.reduction?.cacheKey).toBe(second.artifacts.reduction?.cacheKey);
    expect(third.artifacts.visualization?.cacheKey).toBe(second.artifacts.visualization?.cacheKey);
    expect(third.artifacts.clustering?.cacheKey).not.toBe(second.artifacts.clustering?.cacheKey);

    // 只改 2D 展示参数：聚类侧的嵌入/UMAP/HDBSCAN 全部复用缓存，簇指派与成员强度不变。
    const hdbscanCallsBeforeFourth = ml.calls.hdbscan;
    const umapCallsBeforeFourth = ml.calls.umap;
    const fourthBody = {
      ...weightedBody,
      visualization: { nNeighbors: 8, minDist: 0.3, metric: 'cosine' },
    };
    const fourthCreated = await createRun(fourthBody);
    expect(fourthCreated.status).toBe(201);
    const fourth = await waitForRunToFinish(
      (await readJson<RunResponse>(fourthCreated)).run.id,
      { timeoutMs: 15_000 },
    );
    expect(fourth.status).toBe('completed');
    expect(ml.calls.embed).toBe(embedCallsAfterFirst);
    expect(ml.calls.hdbscan).toBe(hdbscanCallsBeforeFourth);
    expect(ml.calls.umap).toBe(umapCallsBeforeFourth + 1);
    expect(fourth.stages.find((stage) => stage.name === 'embed')?.cacheHit).toBe(true);
    expect(fourth.stages.find((stage) => stage.name === 'reduce')?.cacheHit).toBe(true);
    expect(fourth.stages.find((stage) => stage.name === 'cluster')?.cacheHit).toBe(true);
    expect(fourth.stages.find((stage) => stage.name === 'visualize')?.cacheHit).toBe(false);
    expect(fourth.artifacts.reduction?.cacheKey).toBe(second.artifacts.reduction?.cacheKey);
    expect(fourth.artifacts.clustering?.cacheKey).toBe(second.artifacts.clustering?.cacheKey);
    expect(fourth.artifacts.visualization?.cacheKey).not.toBe(second.artifacts.visualization?.cacheKey);
    const secondAssignments = readArtifact<HdbscanAssignmentsArtifact>(
      second.artifacts.clustering?.path,
    );
    const fourthAssignments = readArtifact<HdbscanAssignmentsArtifact>(
      fourth.artifacts.clustering?.path,
    );
    expect(fourthAssignments.labels).toEqual(secondAssignments.labels);
    expect(fourthAssignments.probabilities).toEqual(secondAssignments.probabilities);
    expect(fourth.points.map((point) => point.cluster)).toEqual(
      second.points.map((point) => point.cluster),
    );
    expect(fourth.artifacts.visualization?.requested.nNeighbors).toBe(8);
    const fourthUmap = ml.umapRequests.at(-1)!;
    expect(fourthUmap.nComponents).toBe(2);
    expect(fourthUmap.nNeighbors).toBe(8);
    expect(fourthUmap.minDist).toBe(0.3);

    // 旧运行仍是旧配置、旧权重、旧合并向量
    const old = await fetchRun(first.id);
    expect(old.config.views.map((view) => view.weight)).toEqual([1, 0.3]);
    expect(readArtifact<CombinedEmbeddingsArtifact>(old.artifacts.combined?.path).vectors).toEqual(
      firstCombined.vectors,
    );
    expect(old.status).toBe('completed');
  });

  it('HDBSCAN 失败保存 failedStage/可读错误；重试只重算失败阶段，已完成阶段与缓存跳过', async () => {
    ml.options.failHdbscanCount = 1;
    const snapshot = importSampleSnapshot();
    const createdResponse = await createRun(defaultRunRequest(snapshot.id));
    expect(createdResponse.status).toBe(201);
    const created = (await readJson<RunResponse>(createdResponse)).run;
    const failed = await waitForRunToFinish(created.id, { timeoutMs: 15_000 });
    expect(failed.status).toBe('failed');
    expect(failed.failedStage).toBe('cluster');
    expect(failed.error).toContain('HDBSCAN');
    expect(failed.error).toContain('假装 HDBSCAN 失败');
    expect(failed.error).toContain('调大 min_cluster_size');
    const failedStage = failed.stages.find((stage) => stage.name === 'cluster')!;
    expect(failedStage.status).toBe('failed');
    expect(failedStage.error).toBe(failed.error);
    expect(failed.stages.find((stage) => stage.name === 'embed')?.status).toBe('completed');
    expect(failed.stages.find((stage) => stage.name === 'reduce')?.status).toBe('completed');
    expect(failed.stages.find((stage) => stage.name === 'cluster')?.status).toBe('failed');
    expect(failed.stages.find((stage) => stage.name === 'visualize')?.status).toBe('pending');
    expect(failed.artifacts.combined).not.toBeNull();
    expect(failed.artifacts.reduction).not.toBeNull();
    expect(failed.artifacts.clustering).toBeNull();
    expect(failed.artifacts.visualization).toBeNull();
    expect(failed.points).toEqual([]);
    expect(failed.detailError).toBeNull();
    const embedCallsAtFailure = ml.calls.embed;
    const umapCallsAtFailure = ml.calls.umap;
    expect(ml.calls.hdbscan).toBe(1);

    const retryResponse = await retryRunRoute(
      new Request(`http://localhost/api/runs/${created.id}/retry`, { method: 'POST' }),
      runContext(created.id),
    );
    expect(retryResponse.status).toBe(202);
    const retried = (await readJson<RunResponse>(retryResponse)).run;
    expect(['queued', 'running', 'completed']).toContain(retried.status);
    const completed = await waitForRunToFinish(created.id, { timeoutMs: 15_000 });
    expect(completed.status).toBe('completed');
    expect(completed.failedStage).toBeNull();
    expect(completed.error).toBeNull();
    expect(completed.stages.every((stage) => stage.status === 'completed')).toBe(true);
    expect(completed.stages.find((stage) => stage.name === 'embed')?.cacheHit).toBe(true);
    expect(completed.stages.find((stage) => stage.name === 'reduce')?.cacheHit).toBe(true);
    expect(completed.stages.find((stage) => stage.name === 'cluster')?.cacheHit).toBe(false);
    expect(completed.stages.find((stage) => stage.name === 'visualize')?.cacheHit).toBe(false);
    expect(ml.calls.embed).toBe(embedCallsAtFailure);
    expect(ml.calls.umap).toBe(umapCallsAtFailure + 1);
    expect(ml.calls.hdbscan).toBe(2);
    expect(completed.artifacts.clustering).not.toBeNull();
    expect(completed.artifacts.visualization).not.toBeNull();
    expect(completed.points).toHaveLength(24);
    expect(completed.clusters.length).toBeGreaterThan(0);
    expect(completed.noiseMembers.length).toBe(3);

    const secondRetry = await retryRunRoute(
      new Request(`http://localhost/api/runs/${created.id}/retry`, { method: 'POST' }),
      runContext(created.id),
    );
    expect(secondRetry.status).toBe(409);
    const errorBody = (await secondRetry.json()) as { error: string };
    expect(errorBody.error).toContain('无需重试');
  });
});
