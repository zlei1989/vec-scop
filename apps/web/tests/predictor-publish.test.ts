import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { getEffectiveLabels, getPublishGate } from '@vec-scope/api';
import type { RunDetail } from '@vec-scope/contracts';
import { startFakeMlServer, type FakeMlServer } from './fake-ml-server';
import { isolateDataDir } from './helpers';
import { actOnReview, getReview } from './review-test-helpers';
import {
  confirmMispredictionLabels,
  confirmStandardLabels,
  controlledEmbed,
  createMispredictionFollowUpRun,
  createMispredictionRun,
  createStandardProtectedPair,
  createStandardRun,
  labelA,
} from './predictor-fixtures';
import {
  getPredictorViaRoute,
  listPredictorsViaRoute,
  publishViaRoute,
} from './predictor-test-helpers';

let env: ReturnType<typeof isolateDataDir>;
let ml: FakeMlServer;
let previousMlUrl: string | undefined;

beforeEach(async () => {
  env = isolateDataDir();
  previousMlUrl = process.env.LABELING_ML_URL;
  ml = await startFakeMlServer({ dimension: 4, embedOverride: controlledEmbed });
  process.env.LABELING_ML_URL = ml.url;
});

afterEach(async () => {
  await ml.close();
  if (previousMlUrl === undefined) delete process.env.LABELING_ML_URL;
  else process.env.LABELING_ML_URL = previousMlUrl;
  env.restore();
});

describe('票 05：发布不可变预测版本（公开 API 路由）', () => {
  it('没有已确认标签时被 04 共享门禁阻断，返回可操作错误且不生成版本', async () => {
    const run = await createStandardRun();
    const blocked = await publishViaRoute(run.id);
    expect(blocked.status).toBe(409);
    expect(blocked.body.error).toContain('还不能发布');
    const blockers = blocked.body.context?.blockers ?? [];
    expect(blockers.map((blocker) => blocker.code)).toContain('no-confirmed-labels');
    expect(blockers[0]!.message).toContain('已确认');
    expect((await listPredictorsViaRoute()).body.predictors).toEqual([]);

    const missing = await publishViaRoute('run_missing');
    expect(missing.status).toBe(404);
    expect(missing.body.error).toContain('运行不存在');

    const invalid = await publishViaRoute('');
    expect(invalid.status).toBe(400);
  });

  it('发布成功：只冻结有效确认行（含定义/向量/视角/模型/阈值/证据/保护对），锚点检查通过', async () => {
    const run = await createStandardRun();
    const labels = await confirmStandardLabels(run);
    const pair = await createStandardProtectedPair(run, labels);

    const effective = getEffectiveLabels(run.id);
    expect(effective.filter((item) => item.labelId === labels.labelA.id).map((item) => item.lineNumber)).toEqual([
      1, 2, 3,
    ]);
    expect(effective.filter((item) => item.labelId === labels.labelB.id).map((item) => item.lineNumber)).toEqual([
      4, 5, 6,
    ]);
    const clusterOfLine = new Map(effective.map((item) => [item.lineNumber, item.clusterId]));
    expect(clusterOfLine.get(1)).not.toBe(clusterOfLine.get(4));

    const published = await publishViaRoute(run.id);
    expect(published.status).toBe(201);
    const predictor = published.body.predictor!;
    expect(predictor.id).toMatch(/^pred_/);
    expect(predictor.createdAt).toBeTruthy();
    expect(predictor.runId).toBe(run.id);
    expect(predictor.snapshotId).toBe(run.snapshot.id);
    expect(predictor.labelCount).toBe(2);
    expect(predictor.trainingRowCount).toBe(6);
    expect(predictor.taxonomy).toHaveLength(2);
    expect(predictor.taxonomy[0]).toMatchObject({
      labelId: labels.labelA.id,
      labelName: '支付产品资料',
      definition: labelA().definition,
      includeWhen: labelA().includeWhen,
      excludeWhen: labelA().excludeWhen,
      sampleCount: 3,
    });
    expect(predictor.taxonomy[1]).toMatchObject({
      labelId: labels.labelB.id,
      labelName: '支付项目开发',
      sampleCount: 3,
    });
    expect(predictor.views).toEqual(run.config.views);
    expect(predictor.model).toEqual(run.model);
    expect(predictor.maxCharsPerView).toBe(500);
    expect(predictor.textRule).toBe('fields-newline-join-v1');
    expect(predictor.vectorFormula).toBe('l2norm(concat_i(weight_i * l2norm(embed_i)))');
    expect(predictor.classifier).toMatchObject({
      method: 'cosine-nearest-neighbor-v1',
      candidateLimit: 3,
      evidenceLimit: 3,
    });
    // 受控向量：同标签留一诊断匹配分 1.0，跨标签 0 → 暂定数值阈值 0.5、最小间隔 0.5；
    // 这些样本都属于训练集，不是独立验证，因此 provisional 必须为 true。
    expect(predictor.thresholds).toMatchObject({
      acceptThreshold: 0.5,
      minGap: 0.5,
      provisional: true,
      source: 'training-loo-diagnostic',
    });
    expect(predictor.thresholds.reason).toContain('不是独立验证');
    expect(predictor.validation).toMatchObject({
      method: 'leave-one-out',
      independent: false,
      evaluatedCount: 6,
      correctTop1Count: 6,
      accuracy: 1,
      separability: 1,
    });
    expect(predictor.protectedPairs).toHaveLength(1);
    expect(predictor.protectedPairs[0]!.pairId).toBe(pair.pairId);
    expect(predictor.protectedPairs[0]!.sides[0]).toMatchObject({
      labelId: labels.labelA.id,
      labelName: '支付产品资料',
      anchors: [1],
    });
    expect(predictor.protectedPairs[0]!.sides[1]).toMatchObject({
      labelId: labels.labelB.id,
      labelName: '支付项目开发',
      anchors: [4],
    });
    expect(predictor.anchorChecks).toHaveLength(2);
    expect(predictor.anchorChecks.every((check) => check.passed)).toBe(true);
    expect(predictor.anchorChecks.map((check) => check.lineNumber).sort()).toEqual([1, 4]);
    expect(predictor.evidenceIndex.map((entry) => entry.lineNumber)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(predictor.evidenceIndex[0]!.preview).toContain('支付产品资料第 1 条');
    expect(predictor.source).toMatchObject({
      combinedCacheKey: run.artifacts.combined!.cacheKey,
      combinedDimension: 8,
      snapshotContentDigest: run.snapshot.contentDigest,
    });
    expect(predictor).not.toHaveProperty('trainingSamples');

    // 详情路由与发布响应一致
    const detail = await getPredictorViaRoute(predictor.id);
    expect(detail.status).toBe(200);
    expect(detail.body.predictor).toEqual(predictor);

    // 列表摘要（最新在前）
    const listed = await listPredictorsViaRoute();
    expect(listed.body.predictors[0]).toMatchObject({
      id: predictor.id,
      runId: run.id,
      labelCount: 2,
      trainingRowCount: 6,
      provisional: true,
      acceptThreshold: 0.5,
      minGap: 0.5,
      labelNames: ['支付产品资料', '支付项目开发'],
    });

    // 本地落盘：冻结完整的加权组合向量与标签（预测时不再读可变复核状态）
    const raw = JSON.parse(
      readFileSync(join(env.dir, 'predictors', `${predictor.id}.json`), 'utf8'),
    ) as {
      trainingSamples: Array<{ lineNumber: number; labelId: string; vector: number[] }>;
    };
    expect(raw.trainingSamples).toHaveLength(6);
    expect(raw.trainingSamples.every((sample) => sample.vector.length === 8)).toBe(true);
    expect(raw.trainingSamples.map((sample) => sample.lineNumber)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(raw.trainingSamples.map((sample) => sample.labelId)).toEqual([
      labels.labelA.id,
      labels.labelA.id,
      labels.labelA.id,
      labels.labelB.id,
      labels.labelB.id,
      labels.labelB.id,
    ]);
  });

  it('未复核簇的标签不进入训练；显式未归类的行也被排除', async () => {
    // 1) 只绑定簇 0 为标签 A，簇 1 完全未复核
    const run = await createStandardRun();
    const created = await actOnReview(run.id, {
      action: 'create-label',
      clusterId: 0,
      label: labelA(),
    });
    expect(created.status).toBe(200);
    const effective = getEffectiveLabels(run.id);
    const confirmedLines = effective
      .filter((item) => item.labelId !== null)
      .map((item) => item.lineNumber);
    expect(confirmedLines.length).toBeLessThan(6);
    expect(confirmedLines.length).toBeGreaterThan(0);

    const single = await publishViaRoute(run.id);
    expect(single.status).toBe(201);
    expect(single.body.predictor!.trainingRowCount).toBe(confirmedLines.length);
    expect(single.body.predictor!.labelCount).toBe(1);
    expect(single.body.predictor!.taxonomy.map((label) => label.labelName)).toEqual(['支付产品资料']);
    // 只有一个标签：无法校准开放集阈值 → 暂定，不需要第二间隔
    expect(single.body.predictor!.thresholds).toMatchObject({
      provisional: true,
      source: 'not-calibrated',
      acceptThreshold: 0.55,
      minGap: null,
    });
    expect(single.body.predictor!.thresholds.reason).toContain('只有一个标签');

    // 2) 两个标签都建立后，把一行显式标为未归类 → 不进入训练
    const second = await createStandardRun();
    const labels = await confirmStandardLabels(second, { explicitUnclassifiedLine: 4 });
    const before = getEffectiveLabels(second.id).find((item) => item.lineNumber === 4)!;
    expect(before.labelId).toBeNull();
    expect(before.explicitlyUnclassified).toBe(true);
    const published = await publishViaRoute(second.id);
    expect(published.status).toBe(201);
    expect(published.body.predictor!.trainingRowCount).toBe(5);
    expect(published.body.predictor!.taxonomy.map((label) => label.sampleCount)).toEqual([3, 2]);
    expect(published.body.predictor!.evidenceIndex.map((entry) => entry.lineNumber)).toEqual([
      1, 2, 3, 5, 6,
    ]);
    expect(published.body.predictor!.evidenceIndex.every((entry) => entry.labelId !== '')).toBe(true);
    expect(labels.labelB.id).toBeTruthy();
  });

  it('受保护对仍有冲突（行覆写矛盾 / 锚点失配）→ 409 protected-pair-conflict；解除后可发布', async () => {
    const run = await createStandardRun();
    const labels = await confirmStandardLabels(run);
    await createStandardProtectedPair(run, labels);

    const conflict = await actOnReview(run.id, {
      action: 'override-row',
      lineNumber: 4,
      labelId: labels.labelA.id,
      note: '制造保护冲突',
    });
    expect(conflict.status).toBe(200);
    const gate = getPublishGate(run.id);
    expect(gate.allowed).toBe(false);

    const blocked = await publishViaRoute(run.id);
    expect(blocked.status).toBe(409);
    const blockers = blocked.body.context?.blockers ?? [];
    expect(blockers.length).toBeGreaterThan(0);
    expect(blockers.every((blocker) => blocker.code === 'protected-pair-conflict')).toBe(true);
    expect(blockers.some((blocker) => blocker.message.includes('锚点'))).toBe(true);
    expect((await listPredictorsViaRoute()).body.predictors).toEqual([]);

    const restored = await actOnReview(run.id, {
      action: 'override-row',
      lineNumber: 4,
      labelId: labels.labelB.id,
      note: '恢复 B 标签',
    });
    expect(restored.status).toBe(200);
    expect(getPublishGate(run.id).allowed).toBe(true);
    const published = await publishViaRoute(run.id);
    expect(published.status).toBe(201);
    expect(published.body.predictor!.anchorChecks.every((check) => check.passed)).toBe(true);
  });

  it('04 门禁通过但锚点被冻结分类器错分 → 409 anchor-mispredicted（带具体锚点与预测），不生成版本', async () => {
    const first = await createMispredictionRun();
    const labels = await confirmMispredictionLabels(first);
    // 第二次运行：新簇未绑定旧标签（旧簇标签不自动沿用），数据集级的行覆写仍按行身份生效。
    const run = await createMispredictionFollowUpRun(first);
    const effective = getEffectiveLabels(run.id);
    const clusterByLine = new Map(effective.map((item) => [item.lineNumber, item.clusterId]));
    // 夹具设计：行 3（A 锚点）与行 6（B 锚点）位于不同簇，且新运行的簇没有旧标签 → 04 门禁通过
    expect(clusterByLine.get(3)).not.toBe(clusterByLine.get(6));
    expect(effective.filter((item) => item.labelName === '支付产品资料').map((item) => item.lineNumber)).toEqual([1, 2, 3]);
    expect(effective.filter((item) => item.labelName === '支付项目开发').map((item) => item.lineNumber)).toEqual([4, 5, 6]);
    const pairResponse = await actOnReview(run.id, {
      action: 'create-protected-pair',
      sides: [
        { labelId: labels.labelA.id, anchors: [3] },
        { labelId: labels.labelB.id, anchors: [6] },
      ],
      note: '错位锚点夹具',
    });
    expect(pairResponse.status).toBe(200);

    const gate = getPublishGate(run.id);
    expect(gate.allowed).toBe(true);
    expect(gate.protection.conflicts).toEqual([]);

    const blocked = await publishViaRoute(run.id);
    expect(blocked.status).toBe(409);
    expect(blocked.body.error).toContain('锚点');
    const blockers = blocked.body.context?.blockers ?? [];
    expect(blockers).toHaveLength(2);
    expect(blockers.every((blocker) => blocker.code === 'anchor-mispredicted')).toBe(true);
    const anchor3 = blockers.find((blocker) => blocker.anchorLineNumber === 3)!;
    expect(anchor3).toMatchObject({
      pairId: pairResponse.body.review!.protectedPairs[0]!.id,
      expectedLabelId: labels.labelA.id,
      predictedLabelId: labels.labelB.id,
      predictedLabelName: '支付项目开发',
      predictedStatus: 'classified',
    });
    expect(anchor3.message).toContain('第 3 行');
    expect(anchor3.message).toContain('留一预测');
    expect(anchor3.message).toContain('已确认样本');
    const anchor6 = blockers.find((blocker) => blocker.anchorLineNumber === 6)!;
    expect(anchor6).toMatchObject({
      expectedLabelId: labels.labelB.id,
      predictedLabelId: labels.labelA.id,
      predictedLabelName: '支付产品资料',
    });
    // 锚点失败时不写入任何版本
    expect((await listPredictorsViaRoute()).body.predictors).toEqual([]);

    // 解决入口：撤回保护对后没有锚点约束，可以发布（分类器本身仍可冻结）
    const review = await getReview(run.id);
    const pairId = review.protectedPairs[0]!.id;
    const removed = await actOnReview(run.id, {
      action: 'remove-protected-pair',
      pairId,
      note: '撤回错位锚点约束',
    });
    expect(removed.status).toBe(200);
    const published = await publishViaRoute(run.id);
    expect(published.status).toBe(201);
    expect(published.body.predictor!.anchorChecks).toEqual([]);
    expect(published.body.predictor!.protectedPairs).toEqual([]);
  });

  it('同一运行可再次发布生成新版本；旧版本文件与详情逐字节/逐字段不变', async () => {
    const run = await createStandardRun();
    const labels = await confirmStandardLabels(run);
    const first = await publishViaRoute(run.id);
    expect(first.status).toBe(201);
    const firstId = first.body.predictor!.id;
    const before = readFileSync(join(env.dir, 'predictors', `${firstId}.json`), 'utf8');

    const second = await publishViaRoute(run.id);
    expect(second.status).toBe(201);
    const secondId = second.body.predictor!.id;
    expect(secondId).not.toBe(firstId);
    expect(readFileSync(join(env.dir, 'predictors', `${firstId}.json`), 'utf8')).toBe(before);
    const oldDetail = await getPredictorViaRoute(firstId);
    expect(oldDetail.status).toBe(200);
    expect(oldDetail.body.predictor).toEqual(first.body.predictor);
    const list = await listPredictorsViaRoute();
    expect(list.body.predictors.map((item) => item.id)).toEqual([secondId, firstId]);
    expect(list.body.predictors.filter((item) => item.runId === run.id)).toHaveLength(2);

    // 后续修改复核状态不影响已发布版本的标签冻结
    await actOnReview(run.id, { action: 'override-row', lineNumber: 1, labelId: null });
    const oldAfterMutation = await getPredictorViaRoute(firstId);
    expect(oldAfterMutation.body.predictor).toEqual(first.body.predictor);
    expect(oldAfterMutation.body.predictor!.taxonomy.map((label) => label.sampleCount)).toEqual([3, 3]);
    expect(labels.labelA.id).toBeTruthy();
  });
});
