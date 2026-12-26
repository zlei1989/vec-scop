import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getProtectionReport } from '@vec-scope/api';
import { startFakeMlServer, type FakeMlServer } from './fake-ml-server';
import { isolateDataDir } from './helpers';
import {
  actOnReview,
  createCompletedRun,
  getAudit,
  getEffectiveLabels,
  getReview,
} from './review-test-helpers';

let env: ReturnType<typeof isolateDataDir>;
let ml: FakeMlServer;
let previousMlUrl: string | undefined;

const draft = (name: string, overrides: Record<string, unknown> = {}) => ({
  name,
  definition: `${name}的定义`,
  includeWhen: ['包含对应主题的文本'],
  excludeWhen: ['不相关主题'],
  ...overrides,
});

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

async function splitAndProtect(runId: string) {
  const before = await getReview(runId);
  const cluster0 = before.clusters.find((cluster) => cluster.clusterId === 0)!;
  const seedA = cluster0.samples!.items[0]!.lineNumber;
  const seedB = cluster0.samples!.items[1]!.lineNumber;
  const createdA = await actOnReview(runId, {
    action: 'create-label',
    clusterId: 0,
    label: draft('支付产品资料'),
  });
  const createdB = await actOnReview(runId, {
    action: 'create-label',
    clusterId: 1,
    label: draft('支付项目开发'),
  });
  expect(createdA.status).toBe(200);
  expect(createdB.status).toBe(200);
  const labels = createdB.body.review!.labels;
  const labelA = labels.find((label) => label.name === '支付产品资料')!;
  const labelB = labels.find((label) => label.name === '支付项目开发')!;

  const split = await actOnReview(runId, {
    action: 'apply-split',
    clusterId: 0,
    sides: [
      { seedLineNumbers: [seedA], labelId: labelA.id },
      { seedLineNumbers: [seedB], labelId: labelB.id },
    ],
    note: '建立子组用于改名回归',
  });
  expect(split.status).toBe(200);
  const subgroups = split.body.review!.subgroups;
  const subgroupA = subgroups.find((subgroup) => subgroup.seedLineNumbers.includes(seedA))!;
  const subgroupB = subgroups.find((subgroup) => subgroup.seedLineNumbers.includes(seedB))!;
  const anchorA = subgroupA.lineNumbers[0]!;
  const anchorB = subgroupB.lineNumbers[0]!;
  const pair = await actOnReview(runId, {
    action: 'create-protected-pair',
    sides: [
      { labelId: labelA.id, anchors: [anchorA] },
      { labelId: labelB.id, anchors: [anchorB] },
    ],
    note: '改名后锚点仍应有效',
  });
  expect(pair.status).toBe(200);
  return {
    labelA,
    labelB,
    subgroupA,
    subgroupB,
    anchorA,
    anchorB,
    pairId: pair.body.review!.protectedPairs[0]!.id,
  };
}

describe('标签体系编辑按稳定 ID 贯穿所有引用（公开 API）', () => {
  it('共享标签改名后，其他簇、子组、行覆写、保护对与锚点仍指向同一 ID 和新名称', async () => {
    const run = await createCompletedRun(24);
    await getReview(run.id);
    const setup = await splitAndProtect(run.id);

    // 两个簇共用标签 A，并留一条指向 A 的行级覆写。
    const bound = await actOnReview(run.id, {
      action: 'bind-label',
      clusterId: 1,
      labelId: setup.labelA.id,
      note: '同义合并',
    });
    expect(bound.status).toBe(200);
    const overrideLine = run.points.find((point) => point.cluster === 1)!.lineNumber;
    const overridden = await actOnReview(run.id, {
      action: 'override-row',
      lineNumber: overrideLine,
      labelId: setup.labelA.id,
      note: '共享标签的显式覆写',
    });
    expect(overridden.status).toBe(200);

    const renamedA = await actOnReview(run.id, {
      action: 'update-label',
      labelId: setup.labelA.id,
      label: draft('支付产品资料（新版）', { definition: '按标签 ID 编辑后的定义' }),
      note: '统一改名',
    });
    expect(renamedA.status).toBe(200);
    const reviewA = renamedA.body.review!;
    expect(reviewA.labels).toHaveLength(2);
    expect(reviewA.labels.find((label) => label.id === setup.labelA.id)).toMatchObject({
      id: setup.labelA.id,
      name: '支付产品资料（新版）',
      definition: '按标签 ID 编辑后的定义',
    });
    expect(reviewA.labels.some((label) => label.name === '支付产品资料')).toBe(false);
    expect(reviewA.clusters.every((cluster) => cluster.labelId === setup.labelA.id)).toBe(true);
    expect(reviewA.subgroups.find((subgroup) => subgroup.id === setup.subgroupA.id)).toMatchObject({
      labelId: setup.labelA.id,
    });
    expect(reviewA.overrides.find((override) => override.lineNumber === overrideLine)).toMatchObject({
      labelId: setup.labelA.id,
    });
    expect(reviewA.protectedPairs[0]!.sides[0]).toEqual({
      labelId: setup.labelA.id,
      anchors: [setup.anchorA],
    });
    expect(reviewA.protection!.pairs[0]!.sides[0]).toMatchObject({
      labelId: setup.labelA.id,
      labelName: '支付产品资料（新版）',
      anchors: [setup.anchorA],
    });
    const effectiveA = await getEffectiveLabels(run.id);
    expect(
      effectiveA.assignments
        .filter((assignment) => assignment.labelId === setup.labelA.id)
        .every((assignment) => assignment.labelName === '支付产品资料（新版）'),
    ).toBe(true);
    const reportA = getProtectionReport(run.id);
    expect(reportA.conflicts.filter((conflict) => conflict.kind === 'anchor-mismatch')).toEqual([]);
    const audit = await getAudit(run.id);
    expect(
      audit.events.some(
        (event) =>
          event.action === 'label-updated' &&
          event.labelId === setup.labelA.id &&
          event.note === '统一改名' &&
          event.summary.includes('支付产品资料（新版）'),
      ),
    ).toBe(true);

    const renamedB = await actOnReview(run.id, {
      action: 'update-label',
      labelId: setup.labelB.id,
      label: draft('支付项目开发（新版）'),
      note: '另一侧同时改名',
    });
    expect(renamedB.status).toBe(200);
    const reviewB = renamedB.body.review!;
    expect(reviewB.subgroups.find((subgroup) => subgroup.id === setup.subgroupB.id)).toMatchObject({
      labelId: setup.labelB.id,
    });
    expect(reviewB.protection!.pairs[0]!.sides[1]).toMatchObject({
      labelId: setup.labelB.id,
      labelName: '支付项目开发（新版）',
      anchors: [setup.anchorB],
    });
    expect(
      (await getEffectiveLabels(run.id)).assignments
        .filter((assignment) => assignment.labelId === setup.labelB.id)
        .every((assignment) => assignment.labelName === '支付项目开发（新版）'),
    ).toBe(true);

    // 改名不能与其他标签规范化同名，也不能偷偷新建第三个标签。
    const collision = await actOnReview(run.id, {
      action: 'update-label',
      labelId: setup.labelA.id,
      label: draft('  支付项目开发（新版）  '),
    });
    expect(collision.status).toBe(409);
    expect(collision.body.error).toContain('同名标签');
    const finalReview = await getReview(run.id);
    expect(finalReview.labels).toHaveLength(2);
    expect(finalReview.labels.find((label) => label.id === setup.labelA.id)?.name).toBe(
      '支付产品资料（新版）',
    );
  });

  it('修改复核子组标签会更新最终标签、保持行覆写优先级、重评保护冲突并写审计', async () => {
    const run = await createCompletedRun(24);
    await getReview(run.id);
    const setup = await splitAndProtect(run.id);
    const overrideLine = setup.subgroupB.lineNumbers.find((line) => line !== setup.anchorB)!;
    const overridden = await actOnReview(run.id, {
      action: 'override-row',
      lineNumber: overrideLine,
      labelId: setup.labelB.id,
      note: '子组内显式确认，保持最高优先级',
    });
    expect(overridden.status).toBe(200);

    const relabel = await actOnReview(run.id, {
      action: 'update-subgroup-label',
      subgroupId: setup.subgroupB.id,
      labelId: setup.labelA.id,
      note: '子组改标回归',
    });
    expect(relabel.status).toBe(200);
    const relabeledReview = relabel.body.review!;
    expect(
      relabeledReview.subgroups.find((subgroup) => subgroup.id === setup.subgroupB.id),
    ).toMatchObject({ labelId: setup.labelA.id });
    const effective = await getEffectiveLabels(run.id);
    expect(effective.assignments.find((item) => item.lineNumber === setup.anchorB)).toMatchObject({
      labelId: setup.labelA.id,
      source: 'subgroup',
      subgroupId: setup.subgroupB.id,
    });
    expect(effective.assignments.find((item) => item.lineNumber === overrideLine)).toMatchObject({
      labelId: setup.labelB.id,
      source: 'override',
      subgroupId: setup.subgroupB.id,
    });
    let report = getProtectionReport(run.id);
    expect(report.blocking).toBe(true);
    expect(report.conflicts.some((conflict) => conflict.kind === 'anchor-mismatch')).toBe(true);
    const audit = await getAudit(run.id);
    expect(
      audit.events.some(
        (event) =>
          event.action === 'subgroup-label-updated' &&
          event.runId === run.id &&
          event.note === '子组改标回归' &&
          event.summary.includes(setup.subgroupB.id),
      ),
    ).toBe(true);

    const restored = await actOnReview(run.id, {
      action: 'update-subgroup-label',
      subgroupId: setup.subgroupB.id,
      labelId: setup.labelB.id,
      note: '恢复保护约束',
    });
    expect(restored.status).toBe(200);
    report = getProtectionReport(run.id);
    expect(report.blocking).toBe(false);
    expect(report.conflicts).toEqual([]);
  });
});
