import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  assertPublishAllowed,
  createRun,
  getProtectionReport,
  getPublishGate,
  waitForRunToFinish,
} from '@workbench/api';
import { startFakeMlServer, type FakeMlServer } from './fake-ml-server';
import { isolateDataDir } from './helpers';
import { defaultRunRequest } from './run-fixtures';
import {
  actOnReview,
  createCompletedRun,
  getAudit,
  getEffectiveLabels,
  getReview,
  reviewContext,
} from './review-test-helpers';
import { GET as protectionRoute } from '../app/api/runs/[id]/protection/route';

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

export function labelDraft(name: string, overrides: Record<string, unknown> = {}) {
  return {
    name,
    definition: `${name}的定义`,
    includeWhen: ['包含对应主题的文本'],
    excludeWhen: ['不相关主题'],
    ...overrides,
  };
}

export async function twoConfirmedLabels(runId: string) {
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

export function linesOfCluster(
  run: Awaited<ReturnType<typeof createCompletedRun>>,
  clusterId: number,
): number[] {
  return run.points
    .filter((point) => point.cluster === clusterId)
    .map((point) => point.lineNumber)
    .sort((left, right) => left - right);
}

describe('受保护标签对与锚点（公开 API）', () => {
  it('保护对要求两个不同标签且双方锚点都是各自标签的已确认记录；创建/更新/撤回持久并写审计', async () => {
    const run = await createCompletedRun(24);
    await getReview(run.id);

    // 还没有任何已确认标签：发布门禁被「无确认标签」阻断。
    const emptyGate = getPublishGate(run.id);
    expect(emptyGate.allowed).toBe(false);
    expect(emptyGate.blockers.map((blocker) => blocker.code)).toContain('no-confirmed-labels');

    const { labelA, labelB } = await twoConfirmedLabels(run.id);
    const cluster0Lines = linesOfCluster(run, 0);
    const cluster1Lines = linesOfCluster(run, 1);
    const anchorA = cluster0Lines[0]!;
    const anchorB = cluster1Lines[0]!;

    // 用簇 0 的行（当前标签是 A）当 B 的锚点：必须被拒绝，不能把未确认行当锚点。
    const unconfirmed = await actOnReview(run.id, {
      action: 'create-protected-pair',
      sides: [
        { labelId: labelA.id, anchors: [anchorA] },
        { labelId: labelB.id, anchors: [cluster0Lines[1]!] },
      ],
      note: '坏锚点',
    });
    expect(unconfirmed.status).toBe(400);
    expect(unconfirmed.body.error).toContain('不是标签「支付项目开发」的已确认记录');

    const nonexistentAnchor = await actOnReview(run.id, {
      action: 'create-protected-pair',
      sides: [
        { labelId: labelA.id, anchors: [99999] },
        { labelId: labelB.id, anchors: [anchorB] },
      ],
    });
    expect(nonexistentAnchor.status).toBe(400);
    expect(nonexistentAnchor.body.error).toContain('不在当前运行的聚类结果中');

    const missingLabel = await actOnReview(run.id, {
      action: 'create-protected-pair',
      sides: [
        { labelId: 'label_missing', anchors: [anchorA] },
        { labelId: labelB.id, anchors: [anchorB] },
      ],
    });
    expect(missingLabel.status).toBe(404);

    const sameLabel = await actOnReview(run.id, {
      action: 'create-protected-pair',
      sides: [
        { labelId: labelA.id, anchors: [anchorA] },
        { labelId: labelA.id, anchors: [cluster0Lines[1]!] },
      ],
    });
    expect(sameLabel.status).toBe(400);
    expect(sameLabel.body.error).toContain('不同的标签');

    const noAnchors = await actOnReview(run.id, {
      action: 'create-protected-pair',
      sides: [
        { labelId: labelA.id, anchors: [] },
        { labelId: labelB.id, anchors: [anchorB] },
      ],
    });
    expect(noAnchors.status).toBe(400);
    // 失败均未创建保护对。
    expect((await getReview(run.id)).protectedPairs).toEqual([]);

    const created = await actOnReview(run.id, {
      action: 'create-protected-pair',
      sides: [
        { labelId: labelA.id, anchors: [anchorA] },
        { labelId: labelB.id, anchors: [anchorB] },
      ],
      note: '业务边界：资料与开发不可合并',
    });
    expect(created.status).toBe(200);
    const review = created.body.review!;
    expect(review.protectedPairs).toHaveLength(1);
    const pair = review.protectedPairs[0]!;
    expect(pair.id).toMatch(/^pair_/);
    expect(pair.sides).toEqual([
      { labelId: labelA.id, anchors: [anchorA] },
      { labelId: labelB.id, anchors: [anchorB] },
    ]);
    expect(pair.note).toBe('业务边界：资料与开发不可合并');

    // 已分属两个标注正确的簇：没有冲突，保护已生效。
    expect(review.protection).not.toBeNull();
    expect(review.protection?.pairs).toHaveLength(1);
    expect(review.protection?.pairs[0]).toMatchObject({
      id: pair.id,
      sides: [
        { labelId: labelA.id, labelName: '支付产品资料', anchors: [anchorA] },
        { labelId: labelB.id, labelName: '支付项目开发', anchors: [anchorB] },
      ],
      conflictIds: [],
    });
    expect(review.protection?.blocking).toBe(false);
    expect(review.protection?.conflicts).toEqual([]);

    // 共享校验入口与 HTTP 路由返回同一份报告。
    const report = getProtectionReport(run.id);
    expect(report.blocking).toBe(false);
    expect(report.pairs.map((item) => item.id)).toEqual([pair.id]);
    const routeResponse = await protectionRoute(
      new Request(`http://localhost/api/runs/${run.id}/protection`),
      reviewContext(run.id),
    );
    expect(routeResponse.status).toBe(200);
    const routeBody = (await routeResponse.json()) as { protection: typeof report };
    expect(routeBody.protection.conflicts).toEqual([]);
    expect(routeBody.protection.pairs[0]?.sides[0]?.anchors).toEqual([anchorA]);

    // 有已确认标签且无冲突时共享发布门禁放行（05 还需追加自己的分类器锚点检查）。
    const gate = getPublishGate(run.id);
    expect(gate.allowed).toBe(true);
    expect(gate.blockers).toEqual([]);
    expect(assertPublishAllowed(run.id).allowed).toBe(true);

    // 重复的同一对标签不能再建第二个保护对。
    const duplicate = await actOnReview(run.id, {
      action: 'create-protected-pair',
      sides: [
        { labelId: labelB.id, anchors: [anchorB] },
        { labelId: labelA.id, anchors: [anchorA] },
      ],
    });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error).toContain('已经建立了保护对');

    // 更换锚点：仍须是各自标签的已确认记录。
    const newAnchorA = cluster0Lines[1]!;
    const newAnchorB = cluster1Lines[1]!;
    const badUpdate = await actOnReview(run.id, {
      action: 'update-protected-pair',
      pairId: pair.id,
      sides: [
        { labelId: labelA.id, anchors: [newAnchorA] },
        { labelId: labelB.id, anchors: [cluster0Lines[2]!] },
      ],
    });
    expect(badUpdate.status).toBe(400);
    expect((await getReview(run.id)).protectedPairs[0]?.sides[0]?.anchors).toEqual([anchorA]);

    const updated = await actOnReview(run.id, {
      action: 'update-protected-pair',
      pairId: pair.id,
      sides: [
        { labelId: labelA.id, anchors: [newAnchorA] },
        { labelId: labelB.id, anchors: [newAnchorB] },
      ],
      note: '换锚点',
    });
    expect(updated.status).toBe(200);
    expect(updated.body.review?.protectedPairs[0]?.sides).toEqual([
      { labelId: labelA.id, anchors: [newAnchorA] },
      { labelId: labelB.id, anchors: [newAnchorB] },
    ]);
    expect(updated.body.review?.protection?.blocking).toBe(false);

    const missingPair = await actOnReview(run.id, {
      action: 'update-protected-pair',
      pairId: 'pair_missing',
      sides: [
        { labelId: labelA.id, anchors: [newAnchorA] },
        { labelId: labelB.id, anchors: [newAnchorB] },
      ],
    });
    expect(missingPair.status).toBe(404);

    const removed = await actOnReview(run.id, {
      action: 'remove-protected-pair',
      pairId: pair.id,
      note: '暂时撤回保护',
    });
    expect(removed.status).toBe(200);
    expect(removed.body.review?.protectedPairs).toEqual([]);
    expect(removed.body.review?.protection?.blocking).toBe(false);
    expect(removed.body.review?.protection?.pairs).toEqual([]);

    const again = await actOnReview(run.id, {
      action: 'remove-protected-pair',
      pairId: pair.id,
    });
    expect(again.status).toBe(404);

    const audit = await getAudit(run.id);
    expect(
      audit.events.some(
        (event) =>
          event.action === 'protected-pair-created' &&
          event.note === '业务边界：资料与开发不可合并',
      ),
    ).toBe(true);
    expect(audit.events.some((event) => event.action === 'protected-pair-updated')).toBe(true);
    expect(
      audit.events.some(
        (event) =>
          event.action === 'protected-pair-removed' && event.note === '暂时撤回保护',
      ),
    ).toBe(true);
    // 审计是倒序的：撤回发生在创建之后。
    const removedEvent = audit.events.find((event) => event.action === 'protected-pair-removed')!;
    const createdEvent = audit.events.find((event) => event.action === 'protected-pair-created')!;
    expect(removedEvent.at >= createdEvent.at).toBe(true);

    // 撤回保护后，同一对标签可以重新建立。
    const recreated = await actOnReview(run.id, {
      action: 'create-protected-pair',
      sides: [
        { labelId: labelA.id, anchors: [newAnchorA] },
        { labelId: labelB.id, anchors: [newAnchorB] },
      ],
    });
    expect(recreated.status).toBe(200);
    expect(recreated.body.review?.protectedPairs).toHaveLength(1);
  });

  it('共享校验发现未拆分混簇与覆写矛盾并阻断；拆成两侧子组且锚点归属正确后解除', async () => {
    const run = await createCompletedRun(24);
    await getReview(run.id);
    const { labelA, labelB } = await twoConfirmedLabels(run.id);
    const cluster0Lines = linesOfCluster(run, 0);
    const cluster1Lines = linesOfCluster(run, 1);
    const anchorA = cluster0Lines[0]!;
    const mixedAnchor = cluster0Lines[1]!;
    const anchorB = cluster1Lines[0]!;

    // 在同一簇 0 里把一条行人工覆写为标签 B：它成为 B 的已确认锚点，但簇 0 未拆分。
    const overridden = await actOnReview(run.id, {
      action: 'override-row',
      lineNumber: mixedAnchor,
      labelId: labelB.id,
      note: '混在资料簇里的开发行',
    });
    expect(overridden.status).toBe(200);

    const created = await actOnReview(run.id, {
      action: 'create-protected-pair',
      sides: [
        { labelId: labelA.id, anchors: [anchorA] },
        { labelId: labelB.id, anchors: [mixedAnchor, anchorB] },
      ],
    });
    expect(created.status).toBe(200);
    const review = created.body.review!;
    const pairId = review.protectedPairs[0]!.id;
    const report = getProtectionReport(run.id);
    expect(report.blocking).toBe(true);

    const kinds = report.conflicts.map((conflict) => conflict.kind);
    expect(kinds).toContain('cluster-mixed');
    expect(kinds).toContain('row-contradiction');
    const clusterConflict = report.conflicts.find((conflict) => conflict.kind === 'cluster-mixed')!;
    expect(clusterConflict).toMatchObject({
      pairId,
      clusterId: 0,
      subgroupId: null,
      lineNumbers: [anchorA, mixedAnchor].sort((left, right) => left - right),
      sideAAnchors: [anchorA],
      sideBAnchors: [mixedAnchor],
      labelIds: [labelA.id, labelB.id],
    });
    expect(clusterConflict.message).toContain('簇 0');
    expect(clusterConflict.message).toContain('支付产品资料');
    expect(clusterConflict.message).toContain('支付项目开发');
    expect(clusterConflict.resolutions).toContain('split-cluster');
    expect(clusterConflict.resolutions).toContain('remove-pair');
    expect(clusterConflict.lineNumbers.every((line) => Number.isInteger(line))).toBe(true);

    const rowConflict = report.conflicts.find((conflict) => conflict.kind === 'row-contradiction')!;
    expect(rowConflict).toMatchObject({
      severity: 'warning',
      clusterId: 0,
      subgroupId: null,
      lineNumbers: [mixedAnchor],
    });
    expect(rowConflict.message).toContain(`行 ${mixedAnchor}`);
    expect(rowConflict.resolutions).toContain('override-row');
    // 锚点是簇 1 的 B：它与簇 0 的宿主簇不冲突，所以不应报锚点失配。
    expect(kinds).not.toContain('anchor-mismatch');

    // 视图里的 protection 与共享校验入口一致。
    expect(review.protection?.blocking).toBe(true);
    expect(review.protection?.conflicts.map((conflict) => conflict.id)).toEqual(
      report.conflicts.map((conflict) => conflict.id),
    );

    // 发布门禁：任一保护冲突都阻断，并给出结构化 blocker。
    const blockedGate = getPublishGate(run.id);
    expect(blockedGate.allowed).toBe(false);
    expect(blockedGate.blockers.every((blocker) => blocker.code === 'protected-pair-conflict')).toBe(true);
    expect(blockedGate.blockers.some((blocker) => blocker.pairId === pairId)).toBe(true);
    expect(blockedGate.blockers.map((blocker) => blocker.conflictId)).toEqual(
      report.conflicts
        .filter((conflict) => conflict.severity === 'blocking')
        .map((conflict) => conflict.id),
    );
    expect(() => assertPublishAllowed(run.id)).toThrow(/还不能发布预测版本/);

    // 以两个锚点为种子拆分簇 0，两侧各自成为带标签的子组。
    const split = await actOnReview(run.id, {
      action: 'apply-split',
      clusterId: 0,
      sides: [
        { seedLineNumbers: [anchorA], labelId: labelA.id },
        { seedLineNumbers: [mixedAnchor], labelId: labelB.id },
      ],
      note: '按混入的锚点拆开',
    });
    expect(split.status).toBe(200);
    const subgroupA = split.body.review!.subgroups.find((subgroup) =>
      subgroup.seedLineNumbers.includes(anchorA),
    )!;
    const subgroupB = split.body.review!.subgroups.find((subgroup) =>
      subgroup.seedLineNumbers.includes(mixedAnchor),
    )!;
    expect(subgroupA.labelId).toBe(labelA.id);
    expect(subgroupB.labelId).toBe(labelB.id);
    expect(subgroupA.lineNumbers).toContain(anchorA);
    expect(subgroupB.lineNumbers).toContain(mixedAnchor);

    const resolved = getProtectionReport(run.id);
    expect(resolved.blocking).toBe(false);
    expect(resolved.conflicts).toEqual([]);
    expect(resolved.pairs[0]?.conflictIds).toEqual([]);
    const resolvedGate = getPublishGate(run.id);
    expect(resolvedGate.allowed).toBe(true);

    // 被覆写的行仍是 override 优先于子组，且现在覆写标签与子组标签一致。
    const effective = await getEffectiveLabels(run.id);
    expect(effective.assignments.find((item) => item.lineNumber === mixedAnchor)).toMatchObject({
      labelId: labelB.id,
      source: 'override',
      subgroupId: subgroupB.id,
    });
    expect(effective.assignments.find((item) => item.lineNumber === anchorA)).toMatchObject({
      labelId: labelA.id,
      source: 'subgroup',
      subgroupId: subgroupA.id,
    });
  });

  it('非锚点的行覆写矛盾只作为 warning 报告，不额外阻断发布', async () => {
    const run = await createCompletedRun(24);
    await getReview(run.id);
    const { labelA, labelB } = await twoConfirmedLabels(run.id);
    const cluster0Lines = linesOfCluster(run, 0);
    const cluster1Lines = linesOfCluster(run, 1);
    const created = await actOnReview(run.id, {
      action: 'create-protected-pair',
      sides: [
        { labelId: labelA.id, anchors: [cluster0Lines[0]!] },
        { labelId: labelB.id, anchors: [cluster1Lines[0]!] },
      ],
    });
    expect(created.status).toBe(200);
    expect(getProtectionReport(run.id).blocking).toBe(false);

    // 只覆写一条非锚点行；锚点位置与标签归属不变，也没有同一个未拆分组混入两侧锚点。
    const nonAnchorLine = cluster0Lines[1]!;
    const overridden = await actOnReview(run.id, {
      action: 'override-row',
      lineNumber: nonAnchorLine,
      labelId: labelB.id,
      note: '非锚点行跨保护对覆写',
    });
    expect(overridden.status).toBe(200);
    const report = getProtectionReport(run.id);
    const warning = report.conflicts.find((conflict) => conflict.kind === 'row-contradiction');
    expect(warning).toMatchObject({
      severity: 'warning',
      lineNumbers: [nonAnchorLine],
      clusterId: 0,
    });
    expect(report.conflicts.some((conflict) => conflict.kind === 'cluster-mixed')).toBe(false);
    expect(report.conflicts.some((conflict) => conflict.kind === 'subgroup-mixed')).toBe(false);
    expect(report.conflicts.some((conflict) => conflict.kind === 'anchor-mismatch')).toBe(false);
    expect(report.blocking).toBe(false);
    const pair = report.pairs[0]!;
    expect(pair.warningIds).toEqual([warning!.id]);
    expect(pair.blockingConflictIds).toEqual([]);

    const gate = getPublishGate(run.id);
    expect(gate.allowed).toBe(true);
    expect(gate.blockers).toEqual([]);
    expect(assertPublishAllowed(run.id).allowed).toBe(true);
  });

  it('同一子组混入两侧锚点判为 subgroup-mixed；锚点标签被改掉判为 anchor-mismatch，改回后解除', async () => {
    const run = await createCompletedRun(24);
    await getReview(run.id);
    const { labelA, labelB } = await twoConfirmedLabels(run.id);
    const cluster0Lines = linesOfCluster(run, 0);
    const cluster1Lines = linesOfCluster(run, 1);
    const anchorA = cluster0Lines[0]!;
    const anchorB = cluster1Lines[0]!;

    const created = await actOnReview(run.id, {
      action: 'create-protected-pair',
      sides: [
        { labelId: labelA.id, anchors: [anchorA] },
        { labelId: labelB.id, anchors: [anchorB] },
      ],
    });
    expect(created.status).toBe(200);
    expect(getProtectionReport(run.id).blocking).toBe(false);

    // 改掉 B 锚点的标签（人工覆写为 A）：锚点不再是 B 的已确认记录。
    const relabeled = await actOnReview(run.id, {
      action: 'override-row',
      lineNumber: anchorB,
      labelId: labelA.id,
      note: '把 B 锚点改成 A',
    });
    expect(relabeled.status).toBe(200);
    let report = getProtectionReport(run.id);
    expect(report.blocking).toBe(true);
    const mismatch = report.conflicts.find((conflict) => conflict.kind === 'anchor-mismatch')!;
    expect(mismatch).toMatchObject({
      lineNumbers: [anchorB],
      clusterId: 1,
      sideBAnchors: [anchorB],
      sideAAnchors: [],
    });
    expect(mismatch.message).toContain('支付项目开发');
    expect(mismatch.message).toContain('支付产品资料');
    expect(mismatch.resolutions).toContain('override-row');
    expect(mismatch.resolutions).toContain('remove-pair');
    // 同时，行覆写为 A、所属簇 1 的标签为 B → 覆写矛盾。
    expect(report.conflicts.some((conflict) => conflict.kind === 'row-contradiction')).toBe(true);
    expect(getPublishGate(run.id).allowed).toBe(false);

    // 清除覆写恢复 B：锚点失配与覆写矛盾消失。
    const restored = await actOnReview(run.id, {
      action: 'clear-row-override',
      lineNumber: anchorB,
      note: '恢复 B 锚点',
    });
    expect(restored.status).toBe(200);
    report = getProtectionReport(run.id);
    expect(report.blocking).toBe(false);
    expect(report.conflicts).toEqual([]);

    // 在簇 0 内：把一条行覆写为 B 并以「同一侧两个锚点」作为种子拆分，
    // 让子组同时装下 A、B 两侧的锚点（anchorA 与 mixedAnchor）→ subgroup-mixed。
    const mixedAnchor = cluster0Lines[1]!;
    const otherSeed = cluster0Lines[2]!;
    const overridden = await actOnReview(run.id, {
      action: 'override-row',
      lineNumber: mixedAnchor,
      labelId: labelB.id,
    });
    expect(overridden.status).toBe(200);
    const updated = await actOnReview(run.id, {
      action: 'update-protected-pair',
      pairId: created.body.review!.protectedPairs[0]!.id,
      sides: [
        { labelId: labelA.id, anchors: [anchorA] },
        { labelId: labelB.id, anchors: [mixedAnchor, anchorB] },
      ],
    });
    expect(updated.status).toBe(200);
    expect(getProtectionReport(run.id).blocking).toBe(true);

    const split = await actOnReview(run.id, {
      action: 'apply-split',
      clusterId: 0,
      sides: [
        { seedLineNumbers: [anchorA, mixedAnchor], labelId: labelA.id },
        { seedLineNumbers: [otherSeed], labelId: labelB.id },
      ],
      note: '故意让同一子组装下两侧锚点',
    });
    expect(split.status).toBe(200);
    const subgroup = split.body.review!.subgroups.find((item) =>
      item.seedLineNumbers.includes(anchorA),
    )!;
    expect(subgroup.lineNumbers).toContain(anchorA);
    expect(subgroup.lineNumbers).toContain(mixedAnchor);
    const mixedReport = getProtectionReport(run.id);
    expect(mixedReport.blocking).toBe(true);
    const subgroupConflict = mixedReport.conflicts.find(
      (conflict) => conflict.kind === 'subgroup-mixed',
    )!;
    expect(subgroupConflict).toMatchObject({
      subgroupId: subgroup.id,
      clusterId: 0,
      sideAAnchors: [anchorA],
      sideBAnchors: [mixedAnchor],
    });
    expect(subgroupConflict.message).toContain('复核子组');
    expect(getPublishGate(run.id).allowed).toBe(false);
    // 不再有未拆分簇的 cluster-mixed（该簇已被子组覆盖）。
    expect(mixedReport.conflicts.some((conflict) => conflict.kind === 'cluster-mixed')).toBe(false);
  });

  it('同一快照重跑：按行身份保留覆写、子组/种子、锚点与保护对；旧簇标签不沿用，旧运行不被改写', async () => {
    const runA = await createCompletedRun(24);
    await getReview(runA.id);
    const { labelA, labelB } = await twoConfirmedLabels(runA.id);
    const cluster0Lines = linesOfCluster(runA, 0);
    const seedA = cluster0Lines[0]!;
    const seedB = cluster0Lines[1]!;

    const split = await actOnReview(runA.id, {
      action: 'apply-split',
      clusterId: 0,
      sides: [
        { seedLineNumbers: [seedA], labelId: labelA.id },
        { seedLineNumbers: [seedB], labelId: labelB.id },
      ],
      note: '运行 A 的拆分',
    });
    expect(split.status).toBe(200);
    const reviewABefore = split.body.review!;
    const subgroupA = reviewABefore.subgroups.find((subgroup) =>
      subgroup.seedLineNumbers.includes(seedA),
    )!;
    const subgroupB = reviewABefore.subgroups.find((subgroup) =>
      subgroup.seedLineNumbers.includes(seedB),
    )!;
    expect(subgroupA.lineNumbers).toContain(seedA);
    expect(subgroupB.lineNumbers).toContain(seedB);

    // 在子组 A 里做一条同标签行覆写（按行身份保留，不破坏保护对）。
    const overrideLine = subgroupA.lineNumbers.at(-1)!;
    const overridden = await actOnReview(runA.id, {
      action: 'override-row',
      lineNumber: overrideLine,
      labelId: labelA.id,
      note: '重跑后仍保留',
    });
    expect(overridden.status).toBe(200);

    const pair = await actOnReview(runA.id, {
      action: 'create-protected-pair',
      sides: [
        { labelId: labelA.id, anchors: [seedA] },
        { labelId: labelB.id, anchors: [seedB] },
      ],
      note: '重跑仍生效',
    });
    expect(pair.status).toBe(200);
    const pairId = pair.body.review!.protectedPairs[0]!.id;
    expect(pair.body.review!.protection?.blocking).toBe(false);

    const effectiveABefore = await getEffectiveLabels(runA.id);
    const reviewABaseline = await getReview(runA.id);
    const auditBefore = await getAudit(runA.id);

    // 同一快照再创建一个运行（同配置、同种子）。
    const createdB = await createRun(defaultRunRequest(runA.snapshot.id));
    const runB = await waitForRunToFinish(createdB.id, { timeoutMs: 15_000 });
    expect(runB.status).toBe('completed');
    expect(runB.id).not.toBe(runA.id);

    const reviewB = await getReview(runB.id);
    expect(reviewB.labels.map((label) => label.id).sort()).toEqual(
      [labelA.id, labelB.id].sort(),
    );
    expect(reviewB.overrides.find((item) => item.lineNumber === overrideLine)).toMatchObject({
      labelId: labelA.id,
      note: '重跑后仍保留',
    });
    // 子组划分按行身份与种子保留，ID 稳定、来源运行仍是 A。
    expect(reviewB.subgroups).toHaveLength(2);
    const carriedA = reviewB.subgroups.find((subgroup) => subgroup.id === subgroupA.id)!;
    const carriedB = reviewB.subgroups.find((subgroup) => subgroup.id === subgroupB.id)!;
    expect(carriedA).toBeDefined();
    expect(carriedB).toBeDefined();
    expect(carriedA.lineNumbers).toEqual(subgroupA.lineNumbers);
    expect(carriedA.seedLineNumbers).toEqual(subgroupA.seedLineNumbers);
    expect(carriedA.labelId).toBe(labelA.id);
    expect(carriedA.originRunId).toBe(runA.id);
    expect(carriedB.labelId).toBe(labelB.id);
    expect(carriedB.originRunId).toBe(runA.id);
    expect(reviewB.protectedPairs.map((item) => item.id)).toEqual([pairId]);
    expect(reviewB.protectedPairs[0]?.sides).toEqual([
      { labelId: labelA.id, anchors: [seedA] },
      { labelId: labelB.id, anchors: [seedB] },
    ]);
    // 旧簇标签不会自动套到新运行。
    expect(reviewB.clusters.every((cluster) => cluster.labelId === null)).toBe(true);
    expect(reviewB.clusters.every((cluster) => cluster.attempts.length === 0)).toBe(true);
    // 继承来的子组在新运行里照样生效（行身份），保护对仍被满足。
    const effectiveB = await getEffectiveLabels(runB.id);
    for (const line of subgroupA.lineNumbers) {
      const assignment = effectiveB.assignments.find((item) => item.lineNumber === line)!;
      expect(assignment.labelId).toBe(labelA.id);
      expect(assignment.source).toBe(line === overrideLine ? 'override' : 'subgroup');
      expect(assignment.subgroupId).toBe(subgroupA.id);
    }
    for (const line of subgroupB.lineNumbers) {
      expect(effectiveB.assignments.find((item) => item.lineNumber === line)).toMatchObject({
        labelId: labelB.id,
        source: 'subgroup',
        subgroupId: subgroupB.id,
      });
    }
    // 未落入任何子组的新簇成员：旧簇标签不沿用，仍未标注。
    const nonSubgroupLines = runB.points
      .filter((point) => point.cluster >= 0)
      .map((point) => point.lineNumber)
      .filter(
        (line) =>
          !subgroupA.lineNumbers.includes(line) && !subgroupB.lineNumbers.includes(line),
      );
    for (const line of nonSubgroupLines) {
      expect(effectiveB.assignments.find((item) => item.lineNumber === line)?.labelId).toBeNull();
    }
    expect(reviewB.protection?.blocking).toBe(false);
    expect(getPublishGate(runB.id).allowed).toBe(true);
    const auditB = await getAudit(runB.id);
    expect(
      auditB.events.some(
        (event) => event.action === 'subgroups-carried' && event.runId === runB.id,
      ),
    ).toBe(true);

    // 旧运行原样：簇绑定、子组、覆写、保护结果与最终标签都没被新运行改写。
    const reviewAAfter = await getReview(runA.id);
    expect(reviewAAfter.clusters.map((cluster) => cluster.labelId)).toEqual(
      reviewABaseline.clusters.map((cluster) => cluster.labelId),
    );
    expect(reviewAAfter.subgroups.map((subgroup) => subgroup.id)).toEqual(
      reviewABaseline.subgroups.map((subgroup) => subgroup.id),
    );
    expect(reviewAAfter.protectedPairs).toEqual(reviewABaseline.protectedPairs);
    expect(reviewAAfter.protection?.conflicts).toEqual([]);
    const effectiveAAfter = await getEffectiveLabels(runA.id);
    expect(effectiveAAfter.assignments).toEqual(effectiveABefore.assignments);
    // 审计是追加式的：先前的事件仍在。
    const auditAfter = await getAudit(runA.id);
    const idsAfter = new Set(auditAfter.events.map((event) => event.id));
    expect(auditBefore.events.every((event) => idsAfter.has(event.id))).toBe(true);
  });

  it('重跑把两侧锚点合进同一个未拆分的新簇：保护对保留但重新进入阻断，拆分新簇后才解除；旧运行仍通过', async () => {
    const runA = await createCompletedRun(24);
    await getReview(runA.id);
    const { labelA, labelB } = await twoConfirmedLabels(runA.id);
    expect(runA.clusters.length).toBe(2);
    const anchorA = linesOfCluster(runA, 0)[0]!;
    const anchorB = linesOfCluster(runA, 1)[0]!;
    const createdPair = await actOnReview(runA.id, {
      action: 'create-protected-pair',
      sides: [
        { labelId: labelA.id, anchors: [anchorA] },
        { labelId: labelB.id, anchors: [anchorB] },
      ],
    });
    expect(createdPair.status).toBe(200);
    expect(getProtectionReport(runA.id).blocking).toBe(false);
    const effectiveABefore = await getEffectiveLabels(runA.id);

    // 换一组 HDBSCAN 参数：fake 服务把 24 条合并成 1 个簇（含两侧锚点）。
    const base = defaultRunRequest(runA.snapshot.id);
    const createdB = await createRun({
      ...base,
      hdbscan: { ...base.hdbscan!, minClusterSize: 12, minSamples: 2 },
    });
    const runB = await waitForRunToFinish(createdB.id, { timeoutMs: 15_000 });
    expect(runB.status).toBe('completed');
    expect(runB.clusters).toHaveLength(1);
    expect(
      runB.points.find((point) => point.lineNumber === anchorA)?.cluster,
    ).toBe(runB.points.find((point) => point.lineNumber === anchorB)?.cluster);

    const reviewB = await getReview(runB.id);
    // 保护对与锚点保留；新簇没有沿用旧簇标签。
    expect(reviewB.protectedPairs).toHaveLength(1);
    expect(reviewB.protectedPairs[0]?.sides).toEqual([
      { labelId: labelA.id, anchors: [anchorA] },
      { labelId: labelB.id, anchors: [anchorB] },
    ]);
    expect(reviewB.clusters.every((cluster) => cluster.labelId === null)).toBe(true);
    expect(reviewB.subgroups).toEqual([]);

    const reportB = getProtectionReport(runB.id);
    expect(reportB.blocking).toBe(true);
    const clusterConflict = reportB.conflicts.find(
      (conflict) => conflict.kind === 'cluster-mixed',
    )!;
    expect(clusterConflict.clusterId).toBe(0);
    expect(clusterConflict.sideAAnchors).toEqual([anchorA]);
    expect(clusterConflict.sideBAnchors).toEqual([anchorB]);
    // 新运行里锚点还没有被重新确认（旧簇标签不沿用）→ 同时也报锚点失配。
    expect(reportB.conflicts.some((conflict) => conflict.kind === 'anchor-mismatch')).toBe(true);
    expect(getPublishGate(runB.id).allowed).toBe(false);
    expect(getPublishGate(runB.id).blockers.some((blocker) => blocker.code === 'no-confirmed-labels')).toBe(true);

    // 在新簇里按两个锚点重新拆分：新子组（新 ID）让两侧锚点各自确认，阻断解除。
    const splitB = await actOnReview(runB.id, {
      action: 'apply-split',
      clusterId: 0,
      sides: [
        { seedLineNumbers: [anchorA], labelId: labelA.id },
        { seedLineNumbers: [anchorB], labelId: labelB.id },
      ],
      note: '重跑后重新拆分',
    });
    expect(splitB.status).toBe(200);
    const newSubgroups = splitB.body.review!.subgroups;
    expect(newSubgroups).toHaveLength(2);
    expect(newSubgroups.every((subgroup) => subgroup.originRunId === runB.id)).toBe(true);
    const newSubgroupA = newSubgroups.find((subgroup) =>
      subgroup.seedLineNumbers.includes(anchorA),
    )!;
    expect(newSubgroupA.lineNumbers).toContain(anchorA);
    const resolvedB = getProtectionReport(runB.id);
    expect(resolvedB.conflicts).toEqual([]);
    expect(resolvedB.blocking).toBe(false);
    const gateB = getPublishGate(runB.id);
    expect(gateB.allowed).toBe(true);

    // 旧运行 A 的标签、保护结果与最终标签没有被新运行改写。
    expect(getProtectionReport(runA.id).blocking).toBe(false);
    const effectiveAAfter = await getEffectiveLabels(runA.id);
    expect(effectiveAAfter.assignments).toEqual(effectiveABefore.assignments);
    const reviewA = await getReview(runA.id);
    expect(reviewA.subgroups).toEqual([]);
    expect(reviewA.clusters.map((cluster) => cluster.labelId)).toEqual([labelA.id, labelB.id]);
  });
});
