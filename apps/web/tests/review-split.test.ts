import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { previewRunSplit } from '@workbench/api';
import { startFakeMlServer, type FakeMlServer } from './fake-ml-server';
import { isolateDataDir, jsonRequest } from './helpers';
import {
  actOnReview,
  createCompletedRun,
  getAudit,
  getEffectiveLabels,
  getReview,
  reviewContext,
} from './review-test-helpers';
import { POST as splitPreviewRoute } from '../app/api/runs/[id]/split-preview/route';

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

function labelDraft(name: string, overrides: Record<string, unknown> = {}) {
  return {
    name,
    definition: `${name}的定义`,
    includeWhen: ['包含对应主题的文本'],
    excludeWhen: ['不相关主题'],
    ...overrides,
  };
}

async function twoLabels(runId: string) {
  const first = await actOnReview(runId, {
    action: 'create-label',
    clusterId: 0,
    label: labelDraft('支付产品资料'),
  });
  expect(first.status).toBe(200);
  const second = await actOnReview(runId, {
    action: 'create-label',
    clusterId: 1,
    label: labelDraft('支付项目开发'),
  });
  expect(second.status).toBe(200);
  const labels = second.body.review?.labels ?? [];
  const labelA = labels.find((label) => label.name === '支付产品资料');
  const labelB = labels.find((label) => label.name === '支付项目开发');
  expect(labelA).toBeDefined();
  expect(labelB).toBeDefined();
  return { labelA: labelA!, labelB: labelB! };
}

describe('种子拆分（公开 API）', () => {
  it('预览按同一加权嵌入给簇内成员分组：两两覆盖、种子归各自侧，且不改任何复核状态', async () => {
    const run = await createCompletedRun(24);
    const initial = await getReview(run.id);
    const { labelA } = await twoLabels(run.id);
    const cluster0 = initial.clusters.find((cluster) => cluster.clusterId === 0)!;
    const samples = cluster0.samples!.items;
    expect(samples.length).toBeGreaterThan(2);
    const seedA = samples[0]!.lineNumber;
    const seedB = samples[1]!.lineNumber;
    const cluster0Lines = run.points
      .filter((point) => point.cluster === 0)
      .map((point) => point.lineNumber)
      .sort((left, right) => left - right);

    const before = await getReview(run.id);
    const preview = previewRunSplit(run.id, {
      clusterId: 0,
      sides: [
        { seedLineNumbers: [seedA], labelId: labelA.id },
        { seedLineNumbers: [seedB], label: labelDraft('开发子组') },
      ],
    });

    expect(preview.clusterId).toBe(0);
    expect(preview.clusterSize).toBe(cluster0Lines.length);
    expect(preview.method).toBe('nearest-seed-centroid-cosine-v1');
    expect(preview.embedding.source).toBe('combined-embeddings');
    expect(preview.embedding.dimension).toBeGreaterThan(0);
    expect(preview.groups[0]).toMatchObject({
      side: 0,
      labelId: labelA.id,
      labelName: '支付产品资料',
      seedLineNumbers: [seedA],
    });
    // 草稿标签在预览阶段不落盘，所以还没有 labelId。
    expect(preview.groups[1]).toMatchObject({
      side: 1,
      labelId: null,
      labelName: '开发子组',
      seedLineNumbers: [seedB],
    });

    const groupA = preview.groups[0];
    const groupB = preview.groups[1];
    expect(groupA.lineNumbers).toContain(seedA);
    expect(groupA.lineNumbers).not.toContain(seedB);
    expect(groupB.lineNumbers).toContain(seedB);
    expect(groupB.lineNumbers).not.toContain(seedA);
    // 两组合起来恰好是整个簇（不重不漏），没有伪造新的 HDBSCAN 簇。
    expect([...groupA.lineNumbers, ...groupB.lineNumbers].sort((left, right) => left - right)).toEqual(
      cluster0Lines,
    );
    expect(groupA.count).toBe(groupA.lineNumbers.length);
    expect(groupB.count).toBe(groupB.lineNumbers.length);
    expect(groupA.representatives.length).toBeGreaterThan(0);
    expect(groupA.representatives.length).toBeLessThanOrEqual(3);
    expect(groupA.representatives[0]).toMatchObject({ lineNumber: expect.any(Number) });
    expect(groupA.representatives[0]!.preview.length).toBeGreaterThan(0);
    expect(Number.isFinite(groupA.representatives[0]!.similarity)).toBe(true);

    // HTTP 契约：POST /api/runs/[id]/split-preview 返回同一份预览，同样无副作用。
    const routeResponse = await splitPreviewRoute(
      jsonRequest(`http://localhost/api/runs/${run.id}/split-preview`, {
        clusterId: 0,
        sides: [
          { seedLineNumbers: [seedA], labelId: labelA.id },
          { seedLineNumbers: [seedB], label: labelDraft('开发子组') },
        ],
      }),
      reviewContext(run.id),
    );
    expect(routeResponse.status).toBe(200);
    const routeBody = (await routeResponse.json()) as { preview: typeof preview };
    expect(routeBody.preview.groups.map((group) => group.lineNumbers)).toEqual(
      preview.groups.map((group) => group.lineNumbers),
    );
    const badRouteResponse = await splitPreviewRoute(
      jsonRequest(`http://localhost/api/runs/${run.id}/split-preview`, { clusterId: 0 }),
      reviewContext(run.id),
    );
    expect(badRouteResponse.status).toBe(400);

    // 预览无副作用：不建标签、不建子组、不追加审计、revision 不变。
    const after = await getReview(run.id);
    expect(after.revision).toBe(before.revision);
    expect(after.labels.map((label) => label.id)).toEqual(before.labels.map((label) => label.id));
    expect(after.subgroups).toEqual([]);
    expect(after.audit.map((event) => event.id)).toEqual(before.audit.map((event) => event.id));

    // 同一输入再预览一次得到同样分区。
    const again = previewRunSplit(run.id, {
      clusterId: 0,
      sides: [
        { seedLineNumbers: [seedA], labelId: labelA.id },
        { seedLineNumbers: [seedB], label: labelDraft('开发子组') },
      ],
    });
    expect(again.groups.map((group) => group.lineNumbers)).toEqual(
      preview.groups.map((group) => group.lineNumbers),
    );
  });

  it('确认拆分后生成带稳定 ID 的复核子组：子组标签优先于簇标签、override 仍最高，并写审计', async () => {
    const run = await createCompletedRun(24);
    const initial = await getReview(run.id);
    const { labelA } = await twoLabels(run.id);
    const cluster0 = initial.clusters.find((cluster) => cluster.clusterId === 0)!;
    const items = cluster0.samples!.items;
    const seedA = items[0]!.lineNumber;
    const seedB = items[1]!.lineNumber;
    const sides = [
      { seedLineNumbers: [seedA], labelId: labelA.id },
      { seedLineNumbers: [seedB], label: labelDraft('开发子组') },
    ];
    const preview = previewRunSplit(run.id, { clusterId: 0, sides });

    const applied = await actOnReview(run.id, {
      action: 'apply-split',
      clusterId: 0,
      sides,
      note: '按种子拆分',
    });
    expect(applied.status).toBe(200);
    const review = applied.body.review!;
    expect(review.subgroups).toHaveLength(2);
    const newLabel = review.labels.find((label) => label.name === '开发子组');
    expect(newLabel).toBeDefined();
    const subgroupA = review.subgroups.find((subgroup) => subgroup.seedLineNumbers.includes(seedA))!;
    const subgroupB = review.subgroups.find((subgroup) => subgroup.seedLineNumbers.includes(seedB))!;
    expect(subgroupA.id).toMatch(/^grp_/);
    expect(subgroupA.id).not.toBe(subgroupB.id);
    expect(subgroupA.labelId).toBe(labelA.id);
    expect(subgroupB.labelId).toBe(newLabel!.id);
    expect(subgroupA.lineNumbers).toEqual(preview.groups[0].lineNumbers);
    expect(subgroupB.lineNumbers).toEqual(preview.groups[1].lineNumbers);
    expect(subgroupA.seedLineNumbers).toEqual([seedA]);
    expect(subgroupB.seedLineNumbers).toEqual([seedB]);
    expect(subgroupA.originRunId).toBe(run.id);
    expect(subgroupA.originClusterId).toBe(0);
    expect(subgroupA.note).toBe('按种子拆分');
    // 原簇归属不变（仍是 HDBSCAN 簇 0 的成员）。
    expect(run.points.filter((point) => subgroupA.lineNumbers.includes(point.lineNumber)).every((point) => point.cluster === 0)).toBe(true);

    const effective = await getEffectiveLabels(run.id);
    for (const line of subgroupA.lineNumbers) {
      expect(effective.assignments.find((item) => item.lineNumber === line)).toMatchObject({
        clusterId: 0,
        labelId: labelA.id,
        source: 'subgroup',
        subgroupId: subgroupA.id,
        overridden: false,
      });
    }
    for (const line of subgroupB.lineNumbers) {
      expect(effective.assignments.find((item) => item.lineNumber === line)).toMatchObject({
        clusterId: 0,
        labelId: newLabel!.id,
        source: 'subgroup',
        subgroupId: subgroupB.id,
        overridden: false,
      });
    }

    // 行级覆写仍然优先于子组标签。
    const overrideLine = subgroupA.lineNumbers[0]!;
    const overridden = await actOnReview(run.id, {
      action: 'override-row',
      lineNumber: overrideLine,
      labelId: newLabel!.id,
      note: '覆写优先',
    });
    expect(overridden.status).toBe(200);
    const effectiveAfter = await getEffectiveLabels(run.id);
    expect(effectiveAfter.assignments.find((item) => item.lineNumber === overrideLine)).toMatchObject({
      labelId: newLabel!.id,
      source: 'override',
      overridden: true,
      subgroupId: subgroupA.id,
    });

    const audit = await getAudit(run.id);
    expect(
      audit.events.some(
        (event) =>
          event.action === 'split-applied' && event.clusterId === 0 && event.note === '按种子拆分',
      ),
    ).toBe(true);
    // 子组 ID 持久且稳定：再次读取不变。
    const again = await getReview(run.id);
    expect(again.subgroups.map((subgroup) => subgroup.id)).toEqual(
      review.subgroups.map((subgroup) => subgroup.id),
    );
    expect(again.protection).not.toBeNull();
    expect(again.protection?.blocking).toBe(false);
  });

  it('拆分的错误矩阵：种子不属于簇、两侧同标签/重叠种子、整簇都是种子都给可读 4xx', async () => {
    const run = await createCompletedRun(24);
    await getReview(run.id);
    const { labelA, labelB } = await twoLabels(run.id);
    const cluster0Lines = run.points
      .filter((point) => point.cluster === 0)
      .map((point) => point.lineNumber)
      .sort((left, right) => left - right);
    const cluster1Line = run.points.find((point) => point.cluster === 1)!.lineNumber;
    expect(cluster0Lines.length).toBeGreaterThan(2);
    const seedA = cluster0Lines[0]!;
    const seedB = cluster0Lines[1]!;

    const wrongCluster = await actOnReview(run.id, {
      action: 'apply-split',
      clusterId: 0,
      sides: [
        { seedLineNumbers: [cluster1Line], labelId: labelA.id },
        { seedLineNumbers: [seedB], labelId: labelB.id },
      ],
    });
    expect(wrongCluster.status).toBe(400);
    expect(wrongCluster.body.error).toContain('不属于簇 0');

    expect(() =>
      previewRunSplit(run.id, {
        clusterId: 0,
        sides: [
          { seedLineNumbers: [99999], labelId: labelA.id },
          { seedLineNumbers: [seedB], labelId: labelB.id },
        ],
      }),
    ).toThrow(/没有来源行 99999/);

    const sameLabel = await actOnReview(run.id, {
      action: 'apply-split',
      clusterId: 0,
      sides: [
        { seedLineNumbers: [seedA], labelId: labelA.id },
        { seedLineNumbers: [seedB], labelId: labelA.id },
      ],
    });
    expect(sameLabel.status).toBe(400);
    expect(sameLabel.body.error).toContain('不同的标签');

    const sameDraftName = await actOnReview(run.id, {
      action: 'apply-split',
      clusterId: 0,
      sides: [
        { seedLineNumbers: [seedA], labelId: labelA.id },
        { seedLineNumbers: [seedB], label: labelDraft(labelA.name) },
      ],
    });
    expect(sameDraftName.status).toBe(400);
    expect(sameDraftName.body.error).toContain('不同的标签');

    const overlapping = await actOnReview(run.id, {
      action: 'apply-split',
      clusterId: 0,
      sides: [
        { seedLineNumbers: [seedA], labelId: labelA.id },
        { seedLineNumbers: [seedA], labelId: labelB.id },
      ],
    });
    expect(overlapping.status).toBe(400);
    expect(overlapping.body.error).toContain('不能同时出现在两侧');

    // 簇 0 全部 10 条成员都是种子：没有可再分组的其余成员。
    const half = Math.ceil(cluster0Lines.length / 2);
    const allSeeds = await actOnReview(run.id, {
      action: 'apply-split',
      clusterId: 0,
      sides: [
        { seedLineNumbers: cluster0Lines.slice(0, half), labelId: labelA.id },
        { seedLineNumbers: cluster0Lines.slice(half), labelId: labelB.id },
      ],
    });
    expect(allSeeds.status).toBe(400);
    expect(allSeeds.body.error).toContain('没有其他成员');

    const badLabel = await actOnReview(run.id, {
      action: 'apply-split',
      clusterId: 0,
      sides: [
        { seedLineNumbers: [seedA], labelId: 'label_missing' },
        { seedLineNumbers: [seedB], labelId: labelB.id },
      ],
    });
    expect(badLabel.status).toBe(404);

    // 以上失败都没有产生子组或新标签。
    const after = await getReview(run.id);
    expect(after.subgroups).toEqual([]);
    expect(after.labels.map((label) => label.name).sort()).toEqual(['支付产品资料', '支付项目开发']);
  });
});
