import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createRun, waitForRunToFinish } from '@workbench/api';
import { startFakeMlServer, type FakeMlServer } from './fake-ml-server';
import { isolateDataDir } from './helpers';
import { defaultRunRequest } from './run-fixtures';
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

const labelDraft = (name: string, overrides: Record<string, unknown> = {}) => ({
  name,
  definition: `${name}的定义`,
  includeWhen: ['包含对应主题的文本'],
  excludeWhen: ['不相关主题'],
  ...overrides,
});

describe('标签体系、人工复核与行级覆写（公开 API）', () => {
  it('手工创建标签并接受后进入数据集标签体系且绑定簇；最终标签解析 override 优先于簇标签', async () => {
    const run = await createCompletedRun(24);
    const before = await getReview(run.id);
    expect(before.labels).toEqual([]);
    expect(before.clusters.every((cluster) => cluster.labelId === null)).toBe(true);

    const created = await actOnReview(run.id, {
      action: 'create-label',
      clusterId: 0,
      label: labelDraft('支付产品资料'),
      note: '人工命名',
    });
    expect(created.status).toBe(200);
    const afterCreate = created.body.review;
    expect(afterCreate?.labels).toHaveLength(1);
    const productLabel = afterCreate?.labels[0];
    expect(productLabel).toMatchObject({
      name: '支付产品资料',
      definition: '支付产品资料的定义',
      includeWhen: ['包含对应主题的文本'],
      excludeWhen: ['不相关主题'],
    });
    expect(productLabel?.id).toMatch(/^label_/);
    const cluster0 = afterCreate?.clusters.find((cluster) => cluster.clusterId === 0);
    expect(cluster0?.labelId).toBe(productLabel?.id);
    expect(cluster0?.acceptedSource).toBe('manual-label');
    expect(cluster0?.acceptedAt).toBeTruthy();
    expect(afterCreate?.audit.some((event) => event.action === 'label-created')).toBe(true);
    expect(
      afterCreate?.audit.some(
        (event) => event.action === 'cluster-label-accepted' && event.note === '人工命名',
      ),
    ).toBe(true);

    const second = await actOnReview(run.id, {
      action: 'create-label',
      clusterId: 1,
      label: labelDraft('支付项目开发'),
    });
    expect(second.status).toBe(200);
    expect(second.body.review?.labels).toHaveLength(2);
    const projectLabel = second.body.review?.labels.find((label) => label.name === '支付项目开发');
    expect(projectLabel).toBeDefined();
    expect(
      second.body.review?.clusters.find((cluster) => cluster.clusterId === 1)?.labelId,
    ).toBe(projectLabel?.id);

    const cluster0Lines = run.points
      .filter((point) => point.cluster === 0)
      .map((point) => point.lineNumber);
    const cluster1Lines = run.points
      .filter((point) => point.cluster === 1)
      .map((point) => point.lineNumber);
    const noiseLines = run.points
      .filter((point) => point.cluster === -1)
      .map((point) => point.lineNumber);

    let effective = await getEffectiveLabels(run.id);
    expect(effective.assignments).toHaveLength(run.points.length);
    for (const lineNumber of cluster0Lines) {
      const assignment = effective.assignments.find((item) => item.lineNumber === lineNumber);
      expect(assignment).toMatchObject({
        clusterId: 0,
        labelId: productLabel?.id,
        labelName: '支付产品资料',
        source: 'cluster',
        overridden: false,
        explicitlyUnclassified: false,
      });
    }
    for (const lineNumber of cluster1Lines) {
      expect(
        effective.assignments.find((item) => item.lineNumber === lineNumber)?.labelId,
      ).toBe(projectLabel?.id);
    }
    for (const lineNumber of noiseLines) {
      expect(effective.assignments.find((item) => item.lineNumber === lineNumber)).toMatchObject({
        clusterId: -1,
        labelId: null,
        source: 'none',
      });
    }

    // 单条覆写：改到另一个标签，优先于已接受的簇标签。
    const overriddenLine = cluster0Lines[0]!;
    const overridden = await actOnReview(run.id, {
      action: 'override-row',
      lineNumber: overriddenLine,
      labelId: projectLabel?.id,
      note: '单条改标',
    });
    expect(overridden.status).toBe(200);
    effective = await getEffectiveLabels(run.id);
    const overriddenAssignment = effective.assignments.find(
      (item) => item.lineNumber === overriddenLine,
    );
    expect(overriddenAssignment).toMatchObject({
      clusterId: 0,
      labelId: projectLabel?.id,
      labelName: '支付项目开发',
      source: 'override',
      overridden: true,
      explicitlyUnclassified: false,
    });
    // 同簇其余行不受影响。
    const otherLine = cluster0Lines[1]!;
    expect(
      effective.assignments.find((item) => item.lineNumber === otherLine)?.labelId,
    ).toBe(productLabel?.id);
    const overrideAudit = await getAudit(run.id);
    expect(
      overrideAudit.events.some(
        (event) =>
          event.action === 'row-override-set' &&
          event.lineNumber === overriddenLine &&
          event.note === '单条改标',
      ),
    ).toBe(true);

    // 显式未归类：override labelId=null 覆盖簇标签。
    const unclassifiedLine = cluster0Lines[2]!;
    const unclassified = await actOnReview(run.id, {
      action: 'override-row',
      lineNumber: unclassifiedLine,
      labelId: null,
      note: '暂不归类',
    });
    expect(unclassified.status).toBe(200);
    effective = await getEffectiveLabels(run.id);
    expect(effective.assignments.find((item) => item.lineNumber === unclassifiedLine)).toMatchObject({
      labelId: null,
      labelName: null,
      source: 'override',
      overridden: true,
      explicitlyUnclassified: true,
    });

    // 清除覆写后恢复簇标签。
    const cleared = await actOnReview(run.id, {
      action: 'clear-row-override',
      lineNumber: unclassifiedLine,
      note: '恢复簇标签',
    });
    expect(cleared.status).toBe(200);
    effective = await getEffectiveLabels(run.id);
    expect(effective.assignments.find((item) => item.lineNumber === unclassifiedLine)).toMatchObject({
      labelId: productLabel?.id,
      source: 'cluster',
      overridden: false,
    });
    const finalAudit = await getAudit(run.id);
    expect(finalAudit.events.some((event) => event.action === 'row-override-cleared')).toBe(true);

    // 噪声行显式归入已有标签（overrides），噪声本身仍不自动获得标签。
    const noiseLine = noiseLines[0]!;
    const noiseReviewBefore = await getReview(run.id);
    expect(
      noiseReviewBefore.noise.find((row) => row.lineNumber === noiseLine),
    ).toMatchObject({ overridden: false, effectiveLabelId: null });
    const noiseAssigned = await actOnReview(run.id, {
      action: 'override-row',
      lineNumber: noiseLine,
      labelId: productLabel?.id,
      note: '人工归入',
    });
    expect(noiseAssigned.status).toBe(200);
    expect(
      noiseAssigned.body.review?.noise.find((row) => row.lineNumber === noiseLine),
    ).toMatchObject({
      overridden: true,
      effectiveLabelId: productLabel?.id,
      effectiveLabelName: '支付产品资料',
    });
    effective = await getEffectiveLabels(run.id);
    expect(effective.assignments.find((item) => item.lineNumber === noiseLine)).toMatchObject({
      clusterId: -1,
      labelId: productLabel?.id,
      source: 'override',
      overridden: true,
    });
    for (const lineNumber of noiseLines.slice(1)) {
      expect(effective.assignments.find((item) => item.lineNumber === lineNumber)?.labelId).toBeNull();
    }
  });

  it('多个簇可绑定同一标签；同名标签不会重复创建；绑定已有标签与错误矩阵', async () => {
    const run = await createCompletedRun(24);
    await getReview(run.id);
    const created = await actOnReview(run.id, {
      action: 'create-label',
      clusterId: 0,
      label: labelDraft('支付产品资料'),
    });
    const labelId = created.body.review?.labels[0]?.id;
    expect(labelId).toBeTruthy();

    const bound = await actOnReview(run.id, {
      action: 'bind-label',
      clusterId: 1,
      labelId,
      note: '同义合并',
    });
    expect(bound.status).toBe(200);
    expect(bound.body.review?.labels).toHaveLength(1);
    expect(bound.body.review?.clusters.map((cluster) => cluster.labelId)).toEqual([labelId, labelId]);
    expect(bound.body.review?.clusters[1]?.acceptedSource).toBe('existing-label');

    const effective = await getEffectiveLabels(run.id);
    expect(effective.assignments.filter((item) => item.clusterId >= 0)).toHaveLength(
      run.points.filter((point) => point.cluster >= 0).length,
    );
    expect(
      effective.assignments
        .filter((item) => item.clusterId >= 0)
        .every((item) => item.labelId === labelId && item.source === 'cluster'),
    ).toBe(true);

    // 同名（忽略首尾空白）创建：复用已有标签并按本次草稿更新定义，标签体系仍 1 个。
    const sameName = await actOnReview(run.id, {
      action: 'create-label',
      clusterId: 1,
      label: {
        name: '  支付产品资料  ',
        definition: '更新后的定义',
        includeWhen: ['新包含条件'],
        excludeWhen: [],
      },
      note: '编辑定义',
    });
    expect(sameName.status).toBe(200);
    expect(sameName.body.review?.labels).toHaveLength(1);
    expect(sameName.body.review?.labels[0]).toMatchObject({
      id: labelId,
      name: '支付产品资料',
      definition: '更新后的定义',
      includeWhen: ['新包含条件'],
      excludeWhen: [],
    });
    expect(sameName.body.review?.clusters.every((cluster) => cluster.labelId === labelId)).toBe(true);
    expect(sameName.body.review?.audit.some((event) => event.action === 'label-updated')).toBe(true);

    // 错误矩阵：不存在的标签/簇 404；空标签名 400；不存在的行 404。
    const badLabel = await actOnReview(run.id, {
      action: 'bind-label',
      clusterId: 0,
      labelId: 'label_does-not-exist',
    });
    expect(badLabel.status).toBe(404);
    expect(badLabel.body.error).toContain('标签');

    const badCluster = await actOnReview(run.id, {
      action: 'create-label',
      clusterId: 99,
      label: labelDraft('不存在'),
    });
    expect(badCluster.status).toBe(404);
    expect(badCluster.body.error).toContain('簇');

    const emptyName = await actOnReview(run.id, {
      action: 'create-label',
      clusterId: 0,
      label: { name: '   ', definition: '', includeWhen: [], excludeWhen: [] },
    });
    expect(emptyName.status).toBe(400);

    const badLine = await actOnReview(run.id, {
      action: 'override-row',
      lineNumber: 99999,
      labelId,
    });
    expect(badLine.status).toBe(404);
    expect(badLine.body.error).toContain('行');

    // 未配置 LLM 也不影响人工复核：视图里 llm.configured=false，但标签与最终标签可读。
    const review = await getReview(run.id);
    expect(review.llm).toMatchObject({ configured: false, baseUrl: '', model: '' });
    expect(review.llm).not.toHaveProperty('apiKey');
    expect(review.labels).toHaveLength(1);
  });

  it('同一快照的新运行保留标签体系与行级覆写，但不自动沿用旧簇绑定', async () => {
    const runA = await createCompletedRun(24);
    await getReview(runA.id);
    const created = await actOnReview(runA.id, {
      action: 'create-label',
      clusterId: 0,
      label: labelDraft('跨运行标签'),
    });
    const labelId = created.body.review?.labels[0]?.id;
    expect(labelId).toBeTruthy();
    const overriddenLine = runA.points.find((point) => point.cluster === 0)?.lineNumber;
    expect(overriddenLine).toBeDefined();
    const overridden = await actOnReview(runA.id, {
      action: 'override-row',
      lineNumber: overriddenLine,
      labelId,
      note: '重跑后仍保留',
    });
    expect(overridden.status).toBe(200);

    const createdRunB = await createRun(defaultRunRequest(runA.snapshot.id));
    const runB = await waitForRunToFinish(createdRunB.id, { timeoutMs: 15_000 });
    expect(runB.status).toBe('completed');
    expect(runB.id).not.toBe(runA.id);
    const reviewB = await getReview(runB.id);
    expect(reviewB.labels.map((label) => label.id)).toEqual([labelId]);
    expect(reviewB.overrides.find((override) => override.lineNumber === overriddenLine)).toMatchObject({
      labelId,
      note: '重跑后仍保留',
    });
    // 旧运行的簇绑定不会自动套到新运行上。
    expect(reviewB.clusters.every((cluster) => cluster.labelId === null)).toBe(true);
    expect(reviewB.clusters.every((cluster) => cluster.acceptedAt === null)).toBe(true);
    // 新运行里样本/建议从零懒生成。
    expect(reviewB.clusters.every((cluster) => (cluster.samples?.items.length ?? 0) <= 10)).toBe(true);
    expect(reviewB.clusters.every((cluster) => cluster.attempts.length === 0)).toBe(true);

    const effectiveB = await getEffectiveLabels(runB.id);
    expect(effectiveB.assignments.find((item) => item.lineNumber === overriddenLine)).toMatchObject({
      labelId,
      source: 'override',
      overridden: true,
    });
    expect(
      effectiveB.assignments.filter((item) => item.lineNumber !== overriddenLine && item.labelId !== null),
    ).toHaveLength(0);

    // 旧运行仍保留自己的簇绑定与最终标签。
    const reviewA = await getReview(runA.id);
    expect(reviewA.clusters.find((cluster) => cluster.clusterId === 0)?.labelId).toBe(labelId);
    const effectiveA = await getEffectiveLabels(runA.id);
    expect(
      effectiveA.assignments.filter(
        (item) => item.clusterId === 0 && item.lineNumber !== overriddenLine && item.labelId === labelId,
      ).length,
    ).toBeGreaterThan(0);
    const audit = await getAudit(runB.id);
    expect(audit.events.some((event) => event.runId === runB.id)).toBe(true);
    expect(audit.events.some((event) => event.runId === runA.id)).toBe(true);
  });
});
