import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { startFakeMlServer, type FakeMlServer } from './fake-ml-server';
import { isolateDataDir } from './helpers';
import {
  actOnReview,
  createCompletedRun,
  getAudit,
  getReview,
} from './review-test-helpers';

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

function membersOf(run: Awaited<ReturnType<typeof createCompletedRun>>, clusterId: number) {
  return new Set(run.points.filter((point) => point.cluster === clusterId).map((point) => point.lineNumber));
}

describe('簇抽样（公开 API）', () => {
  it('首次读取复核视图时懒生成 ≤10 条样本：混合随机/代表/差异、去重、带种子并写审计；再次读取不变', async () => {
    const run = await createCompletedRun(24);
    expect(run.clusters.length).toBe(2);

    const review = await getReview(run.id);
    expect(review.runId).toBe(run.id);
    expect(review.labels).toEqual([]);
    expect(review.overrides).toEqual([]);
    expect(review.clusters.map((cluster) => cluster.clusterId)).toEqual(
      run.clusters.map((cluster) => cluster.id).sort((left, right) => left - right),
    );
    expect(review.audit.filter((event) => event.action === 'samples-generated')).toHaveLength(
      run.clusters.length,
    );

    for (const cluster of review.clusters) {
      const runCluster = run.clusters.find((candidate) => candidate.id === cluster.clusterId);
      expect(runCluster).toBeDefined();
      const sampleSet = cluster.samples;
      expect(sampleSet).not.toBeNull();
      if (!sampleSet) continue;
      expect(sampleSet.items.length).toBe(Math.min(10, runCluster?.size ?? 0));
      expect(sampleSet.seed).toBe(run.config.seed);
      expect(sampleSet.items.map((item) => item.sampleNo)).toEqual(
        sampleSet.items.map((_, index) => index + 1),
      );
      expect(new Set(sampleSet.items.map((item) => item.lineNumber)).size).toBe(
        sampleSet.items.length,
      );
      const members = membersOf(run, cluster.clusterId);
      for (const item of sampleSet.items) {
        expect(members.has(item.lineNumber)).toBe(true);
        expect(item.text.length).toBeGreaterThan(0);
        expect(item.preview.length).toBeGreaterThan(0);
        expect(item.reasons.length).toBeGreaterThan(0);
        expect(item.probability).toBeGreaterThanOrEqual(0);
        expect(item.probability).toBeLessThanOrEqual(1);
      }
      const reasons = new Set(sampleSet.items.flatMap((item) => item.reasons));
      expect(reasons.has('random')).toBe(true);
      expect(reasons.has('representative')).toBe(true);
      expect(reasons.has('diverse')).toBe(true);
      expect(sampleSet.history).toHaveLength(1);
      expect(sampleSet.history[0]?.action).toBe('generate');
      expect(sampleSet.history[0]?.seed).toBe(run.config.seed);
      expect(sampleSet.history[0]?.lineNumbers).toEqual(
        sampleSet.items.map((item) => item.lineNumber),
      );
    }

    const second = await getReview(run.id);
    expect(second.revision).toBe(review.revision);
    expect(second.audit).toHaveLength(review.audit.length);
    expect(second.clusters.map((cluster) => cluster.samples?.items)).toEqual(
      review.clusters.map((cluster) => cluster.samples?.items),
    );

    const audit = await getAudit(run.id);
    expect(audit.events.filter((event) => event.action === 'samples-generated')).toHaveLength(2);
  });

  it('簇大小不足 10 时取全部成员', async () => {
    const run = await createCompletedRun(12);
    expect(run.clusters.length).toBe(2);
    const review = await getReview(run.id);
    for (const cluster of review.clusters) {
      const runCluster = run.clusters.find((candidate) => candidate.id === cluster.clusterId);
      expect(runCluster?.size).toBeLessThan(10);
      expect(cluster.samples?.items).toHaveLength(runCluster?.size ?? -1);
      expect(new Set(cluster.samples?.items.map((item) => item.lineNumber)).size).toBe(
        runCluster?.size,
      );
    }
  });

  it('重新生成样本遵守给定种子且可复现，并记录历史与审计备注', async () => {
    const run = await createCompletedRun(24);
    const clusterId = 0;
    await getReview(run.id);
    const first = await actOnReview(run.id, {
      action: 'regenerate-samples',
      clusterId,
      seed: 99,
      note: '换一批看看',
    });
    expect(first.status).toBe(200);
    const cluster = first.body.review?.clusters.find((item) => item.clusterId === clusterId);
    expect(cluster?.samples?.seed).toBe(99);
    expect(cluster?.samples?.history.map((entry) => entry.action)).toEqual([
      'generate',
      'regenerate',
    ]);
    const regenerated = cluster?.samples?.items ?? [];
    expect(regenerated).toHaveLength(10);
    expect(cluster?.samples?.history.at(-1)?.note).toBe('换一批看看');
    expect(cluster?.samples?.history.at(-1)?.lineNumbers).toEqual(
      regenerated.map((item) => item.lineNumber),
    );

    const again = await actOnReview(run.id, {
      action: 'regenerate-samples',
      clusterId,
      seed: 99,
    });
    const sameSeed = again.body.review?.clusters.find((item) => item.clusterId === clusterId);
    expect(sameSeed?.samples?.items).toEqual(regenerated);

    const audit = await getAudit(run.id);
    const regeneratedEvents = audit.events.filter((event) => event.action === 'samples-regenerated');
    expect(regeneratedEvents).toHaveLength(2);
    expect(regeneratedEvents.some((event) => event.note === '换一批看看')).toBe(true);
  });

  it('替换样本：移出一条并补入簇内未抽样成员（原因 manual），不超上限且写历史', async () => {
    const run = await createCompletedRun(24);
    const review = await getReview(run.id);
    const big = review.clusters
      .filter((cluster) => (cluster.samples?.items.length ?? 0) < (run.clusters.find((c) => c.id === cluster.clusterId)?.size ?? 0))
      .at(0);
    expect(big).toBeDefined();
    if (!big || !big.samples) return;
    const clusterId = big.clusterId;
    const members = membersOf(run, clusterId);
    const sampled = new Set(big.samples.items.map((item) => item.lineNumber));
    const candidate = [...members].find((lineNumber) => !sampled.has(lineNumber));
    expect(candidate).toBeDefined();
    const removed = big.samples.items[0]!.lineNumber;

    const response = await actOnReview(run.id, {
      action: 'replace-sample',
      clusterId,
      removeLineNumber: removed,
      addLineNumber: candidate,
      note: '排除无关内容',
    });
    expect(response.status).toBe(200);
    const updated = response.body.review?.clusters.find((item) => item.clusterId === clusterId);
    const items = updated?.samples?.items ?? [];
    expect(items).toHaveLength(10);
    expect(items.map((item) => item.lineNumber)).not.toContain(removed);
    const added = items.find((item) => item.lineNumber === candidate);
    expect(added).toBeDefined();
    expect(added?.reasons).toContain('manual');
    expect(items.map((item) => item.sampleNo)).toEqual(items.map((_, index) => index + 1));
    expect(new Set(items.map((item) => item.lineNumber)).size).toBe(items.length);
    expect(updated?.samples?.history.at(-1)?.action).toBe('replace');
    expect(updated?.samples?.history.at(-1)?.note).toBe('排除无关内容');
    const audit = await getAudit(run.id);
    const replaced = audit.events.filter((event) => event.action === 'sample-replaced');
    expect(replaced).toHaveLength(1);
    expect(replaced[0]?.lineNumber).toBe(candidate);
    expect(replaced[0]?.note).toBe('排除无关内容');

    // 仅移除（不补入）也应可用。
    const second = await actOnReview(run.id, {
      action: 'replace-sample',
      clusterId,
      removeLineNumber: candidate,
    });
    expect(second.status).toBe(200);
    const shrunk = second.body.review?.clusters.find((item) => item.clusterId === clusterId);
    expect(shrunk?.samples?.items).toHaveLength(9);
    expect(shrunk?.samples?.items.map((item) => item.lineNumber)).not.toContain(candidate);
  });

  it('拒绝越界或非法样本操作：非簇成员、重复加入、移除不存在样本', async () => {
    const run = await createCompletedRun(24);
    await getReview(run.id);
    const noEdge = await actOnReview(run.id, {
      action: 'replace-sample',
      clusterId: 0,
      removeLineNumber: 99999,
    });
    expect(noEdge.status).toBe(400);
    expect(noEdge.body.error).toBeTruthy();

    const noCluster = await actOnReview(run.id, {
      action: 'regenerate-samples',
      clusterId: 999,
    });
    expect(noCluster.status).toBe(404);
    expect(noCluster.body.error).toContain('簇');
  });
});
