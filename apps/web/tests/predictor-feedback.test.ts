import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { getEffectiveLabels } from '@vec-scope/api';
import { startFakeMlServer, type FakeMlServer } from './fake-ml-server';
import { isolateDataDir } from './helpers';
import { actOnReview } from './review-test-helpers';
import {
  AMBIGUOUS_QUERY,
  PRODUCT_QUERY,
  WEATHER_QUERY,
  confirmStandardLabels,
  controlledEmbed,
  createStandardRun,
} from './predictor-fixtures';
import {
  correctionsViaRoute,
  feedbackViaRoute,
  getPredictorViaRoute,
  getRecordViaRoute,
  listPredictorsViaRoute,
  listRecordsViaRoute,
  predictViaRoute,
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

const HIGH_FIELDS = { body: PRODUCT_QUERY, kind: '支付产品资料' };

async function publishStandard() {
  const run = await createStandardRun();
  const labels = await confirmStandardLabels(run);
  const published = await publishViaRoute(run.id);
  expect(published.status).toBe(201);
  return { run, labels, predictor: published.body.predictor! };
}

async function predictHigh(predictorId: string) {
  const response = await predictViaRoute(predictorId, HIGH_FIELDS);
  expect(response.status).toBe(201);
  return response.body.record!;
}

describe('票 05：人工判定、纠错池与测试历史（公开 API 路由）', () => {
  it('四种人工判定都写入不可变判定；wrong-label / new-category 进入独立纠错池，不改变预测版本', async () => {
    const { predictor } = await publishStandard();
    const detailBefore = (await getPredictorViaRoute(predictor.id)).body.predictor;

    // 1) 正确
    const correctRecord = await predictHigh(predictor.id);
    const correct = await feedbackViaRoute(correctRecord.id, { verdict: 'correct', note: '判断正确' });
    expect(correct.status).toBe(201);
    expect(correct.body.correction).toBeNull();
    expect(correct.body.record!.judgement).toMatchObject({
      testRecordId: correctRecord.id,
      verdict: 'correct',
      correctedLabelId: null,
      correctedLabelName: null,
      newLabelName: null,
      note: '判断正确',
    });
    expect(correct.body.record!.judgement!.id).toMatch(/^jdg_/);
    expect(correct.body.record!.prediction).toEqual(correctRecord.prediction);

    // 2) 标签不对 → 选已有标签
    const wrongRecord = await predictHigh(predictor.id);
    const otherLabel = wrongRecord.labelOptions.find((label) => label.labelName === '支付项目开发')!;
    const wrong = await feedbackViaRoute(wrongRecord.id, {
      verdict: 'wrong-label',
      correctedLabelId: otherLabel.labelId,
      note: '更像项目开发',
    });
    expect(wrong.status).toBe(201);
    expect(wrong.body.record!.judgement).toMatchObject({
      verdict: 'wrong-label',
      correctedLabelId: otherLabel.labelId,
      correctedLabelName: '支付项目开发',
      newLabelName: null,
      note: '更像项目开发',
    });
    expect(wrong.body.correction).not.toBeNull();
    expect(wrong.body.correction).toMatchObject({
      kind: 'correction',
      verdict: 'wrong-label',
      testRecordId: wrongRecord.id,
      judgementId: wrong.body.record!.judgement!.id,
      predictorId: predictor.id,
      predictorCreatedAt: predictor.createdAt,
      inputFields: HIGH_FIELDS,
      predictedStatus: 'classified',
      predictedLabelId: wrongRecord.prediction.candidates[0]!.labelId,
      predictedLabelName: '支付产品资料',
      correctedLabelId: otherLabel.labelId,
      correctedLabelName: '支付项目开发',
      newLabelName: null,
      note: '更像项目开发',
      status: 'pending',
    });
    expect(wrong.body.correction!.id).toMatch(/^cor_/);

    // 3) 标签不对 → 填新标签名（不选已有标签）
    const wrongNewRecord = await predictHigh(predictor.id);
    const wrongNew = await feedbackViaRoute(wrongNewRecord.id, {
      verdict: 'wrong-label',
      newLabelName: '退款争议处理',
      note: '应新增类别',
    });
    expect(wrongNew.status).toBe(201);
    expect(wrongNew.body.record!.judgement).toMatchObject({
      verdict: 'wrong-label',
      correctedLabelId: null,
      correctedLabelName: null,
      newLabelName: '退款争议处理',
    });
    expect(wrongNew.body.correction).toMatchObject({
      verdict: 'wrong-label',
      correctedLabelId: null,
      newLabelName: '退款争议处理',
      status: 'pending',
    });

    // 4) 可能属于新类别 → 纠错池
    const newCategoryRecord = await predictHigh(predictor.id);
    const newCategory = await feedbackViaRoute(newCategoryRecord.id, {
      verdict: 'new-category',
      newLabelName: '商户结算对账',
      note: '可能新类别',
    });
    expect(newCategory.status).toBe(201);
    expect(newCategory.body.correction).toMatchObject({
      verdict: 'new-category',
      newLabelName: '商户结算对账',
      status: 'pending',
    });

    // 5) 无法判断 → 不算人工判错，也不进纠错池
    const uncertainRecord = await predictHigh(predictor.id);
    const uncertainFeedback = await feedbackViaRoute(uncertainRecord.id, {
      verdict: 'uncertain',
      note: '信息不足',
    });
    expect(uncertainFeedback.status).toBe(201);
    expect(uncertainFeedback.body.record!.judgement).toMatchObject({ verdict: 'uncertain', note: '信息不足' });
    expect(uncertainFeedback.body.correction).toBeNull();

    // 纠错池只有 wrong-label/new-category 的三条；按时间倒序
    const corrections = await correctionsViaRoute();
    expect(corrections.status).toBe(200);
    expect(corrections.body.corrections).toHaveLength(3);
    expect(new Set(corrections.body.corrections.map((entry) => entry.testRecordId))).toEqual(
      new Set([wrongRecord.id, wrongNewRecord.id, newCategoryRecord.id]),
    );
    for (let index = 1; index < corrections.body.corrections.length; index += 1) {
      expect(
        corrections.body.corrections[index - 1]!.createdAt.localeCompare(
          corrections.body.corrections[index]!.createdAt,
        ),
      ).toBeGreaterThanOrEqual(0);
    }
    expect(corrections.body.corrections.some((entry) => entry.testRecordId === correctRecord.id)).toBe(false);
    expect(corrections.body.corrections.some((entry) => entry.testRecordId === uncertainRecord.id)).toBe(false);

    // 独立落盘：不可变测试记录 + 独立判定文件 + 纠错池文件
    for (const recordId of [
      correctRecord.id,
      wrongRecord.id,
      wrongNewRecord.id,
      newCategoryRecord.id,
      uncertainRecord.id,
    ]) {
      expect(existsSync(join(env.dir, 'test-records', `${recordId}.json`))).toBe(true);
      expect(existsSync(join(env.dir, 'test-judgements', `${recordId}.json`))).toBe(true);
    }
    expect(existsSync(join(env.dir, 'corrections', `${wrong.body.correction!.id}.json`))).toBe(true);
    expect(existsSync(join(env.dir, 'predictors', `${predictor.id}.json`))).toBe(true);

    // 判定不改变预测版本与当前预测：同一输入再预测仍同结果；版本文件逐字节未变
    const detailAfter = (await getPredictorViaRoute(predictor.id)).body.predictor;
    expect(detailAfter).toEqual(detailBefore);
    const again = await predictHigh(predictor.id);
    expect(again.prediction).toEqual(correctRecord.prediction);
    const rawAfter = JSON.parse(
      readFileSync(join(env.dir, 'predictors', `${predictor.id}.json`), 'utf8'),
    ) as { trainingSamples: unknown[] };
    expect(rawAfter.trainingSamples).toHaveLength(6);

    // 文件中的测试记录本身不包含人工判定字段（判定独立存放，记录不可变）
    const storedRecord = JSON.parse(
      readFileSync(join(env.dir, 'test-records', `${wrongRecord.id}.json`), 'utf8'),
    ) as Record<string, unknown>;
    expect(storedRecord).not.toHaveProperty('judgement');

    // 历史读取时合并判定；筛选：人工判错 = wrong-label/new-category，不确定 = 判定 uncertain 或预测 ambiguous/unknown
    const incorrect = await listRecordsViaRoute('?filter=incorrect');
    expect(new Set(incorrect.body.records.map((record) => record.id))).toEqual(
      new Set([wrongRecord.id, wrongNewRecord.id, newCategoryRecord.id]),
    );
    expect(incorrect.body.records.every((record) => record.judgement !== null)).toBe(true);
    const uncertainList = await listRecordsViaRoute('?filter=uncertain');
    expect(uncertainList.body.records.map((record) => record.id)).toContain(uncertainRecord.id);
    expect(uncertainList.body.records.map((record) => record.id)).not.toContain(correctRecord.id);
    const unjudged = await listRecordsViaRoute('?filter=unjudged');
    // 判定后「同一版本再预测」产生的新记录尚未人工判定
    expect(unjudged.body.records.map((record) => record.id)).toEqual([again.id]);
    expect((await listRecordsViaRoute()).body.records).toHaveLength(6);

    const reread = await getRecordViaRoute(wrongRecord.id);
    expect(reread.body.record!.judgement).toEqual(wrong.body.record!.judgement);
  });

  it('不可变约束与错误矩阵：重复判定 409，标签必须属于该版本，错误请求 400，缺记录 404', async () => {
    const { predictor } = await publishStandard();
    const record = await predictHigh(predictor.id);

    const invalidVerdict = await feedbackViaRoute(record.id, { verdict: 'maybe' });
    expect(invalidVerdict.status).toBe(400);

    const wrongWithoutTarget = await feedbackViaRoute(record.id, { verdict: 'wrong-label' });
    expect(wrongWithoutTarget.status).toBe(400);
    expect(wrongWithoutTarget.body.error).toContain('已有标签');

    const wrongMissingLabel = await feedbackViaRoute(record.id, {
      verdict: 'wrong-label',
      correctedLabelId: 'label_00000000-0000-0000-0000-000000000000',
    });
    expect(wrongMissingLabel.status).toBe(400);
    expect(wrongMissingLabel.body.error).toContain('标签体系');

    const correctWithCorrection = await feedbackViaRoute(record.id, {
      verdict: 'correct',
      correctedLabelId: record.labelOptions[0]!.labelId,
    });
    expect(correctWithCorrection.status).toBe(400);

    const correctWithNewName = await feedbackViaRoute(record.id, {
      verdict: 'correct',
      newLabelName: '不该出现',
    });
    expect(correctWithNewName.status).toBe(400);

    const missingRecord = await feedbackViaRoute('tr_missing', { verdict: 'correct' });
    expect(missingRecord.status).toBe(404);

    // 以上错误都没有写入判定/纠错池
    expect((await getRecordViaRoute(record.id)).body.record!.judgement).toBeNull();
    expect((await correctionsViaRoute()).body.corrections).toEqual([]);

    const ok = await feedbackViaRoute(record.id, { verdict: 'wrong-label', newLabelName: '新类别名' });
    expect(ok.status).toBe(201);
    expect(ok.body.correction).not.toBeNull();

    const duplicate = await feedbackViaRoute(record.id, { verdict: 'correct' });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error).toContain('不可改写');
    // 原判定与纠错池条目保持不变
    expect((await getRecordViaRoute(record.id)).body.record!.judgement).toEqual(
      ok.body.record!.judgement,
    );
    expect((await correctionsViaRoute()).body.corrections).toHaveLength(1);
  });

  it('测试历史筛选：ambiguous/unknown 预测自动归入不确定；判定 uncertain 也归入不确定；默认时间倒序', async () => {
    const { predictor } = await publishStandard();
    const classified = await predictViaRoute(predictor.id, HIGH_FIELDS);
    const ambiguous = await predictViaRoute(predictor.id, {
      body: AMBIGUOUS_QUERY,
      kind: '混合',
    });
    const unknown = await predictViaRoute(predictor.id, { body: WEATHER_QUERY, kind: '天气' });
    expect(classified.status).toBe(201);
    expect(ambiguous.body.record!.prediction.status).toBe('ambiguous');
    expect(unknown.body.record!.prediction.status).toBe('unknown');

    // 给一个 ambiguous 记录判为「正确」→ 仍属于「不确定结果」（预测本身不确定）
    const confirmedAmbig = await feedbackViaRoute(ambiguous.body.record!.id, { verdict: 'correct' });
    expect(confirmedAmbig.status).toBe(201);

    const all = await listRecordsViaRoute();
    expect(all.body.records).toHaveLength(3);
    for (let index = 1; index < all.body.records.length; index += 1) {
      expect(
        all.body.records[index - 1]!.createdAt.localeCompare(all.body.records[index]!.createdAt),
      ).toBeGreaterThanOrEqual(0);
    }

    const uncertain = await listRecordsViaRoute('?filter=uncertain');
    expect(new Set(uncertain.body.records.map((record) => record.id))).toEqual(
      new Set([ambiguous.body.record!.id, unknown.body.record!.id]),
    );
    expect((await listRecordsViaRoute('?filter=incorrect')).body.records).toEqual([]);
    expect((await listRecordsViaRoute('?filter=unjudged')).body.records.map((record) => record.id)).toEqual(
      expect.arrayContaining([unknown.body.record!.id, classified.body.record!.id]),
    );
    expect((await listRecordsViaRoute('?filter=unjudged')).body.records).toHaveLength(2);

    // 给 unknown 记录判为 uncertain → 判定层面也进入不确定（人工判定）
    const uncertainJudgement = await feedbackViaRoute(unknown.body.record!.id, {
      verdict: 'uncertain',
      note: '无法判断',
    });
    expect(uncertainJudgement.status).toBe(201);
    const uncertainAfter = await listRecordsViaRoute('?filter=uncertain');
    expect(new Set(uncertainAfter.body.records.map((record) => record.id))).toEqual(
      new Set([ambiguous.body.record!.id, unknown.body.record!.id]),
    );
    expect((await listRecordsViaRoute('?filter=unjudged')).body.records.map((record) => record.id)).toEqual([
      classified.body.record!.id,
    ]);
  });

  it('新发布版本与旧版本隔离：v2 用更新后的标签，旧测试记录仍指向旧版本且不可改写；版本都保留可查', async () => {
    const { run, labels, predictor: v1 } = await publishStandard();
    const oldRecord = await predictHigh(v1.id);
    const v1Feedback = await feedbackViaRoute(oldRecord.id, { verdict: 'correct', note: '旧版本正确' });
    expect(v1Feedback.status).toBe(201);
    const v1FileBefore = readFileSync(join(env.dir, 'predictors', `${v1.id}.json`), 'utf8');

    // 改变有效标签：把行 1–5 显式标为未归类 → 新版本只剩行 6 的 B 类（1 条）
    for (const lineNumber of [1, 2, 3, 4, 5]) {
      const changed = await actOnReview(run.id, {
        action: 'override-row',
        lineNumber,
        labelId: null,
        note: '为 v2 标为未归类',
      });
      expect(changed.status).toBe(200);
    }
    const effective = getEffectiveLabels(run.id);
    expect(effective.filter((item) => item.labelId !== null).map((item) => item.lineNumber)).toEqual([6]);
    expect(effective.find((item) => item.lineNumber === 6)!.labelName).toBe('支付项目开发');

    const publishedV2 = await publishViaRoute(run.id);
    expect(publishedV2.status).toBe(201);
    const v2 = publishedV2.body.predictor!;
    expect(v2.id).not.toBe(v1.id);
    expect(v2.taxonomy).toMatchObject([{ labelName: '支付项目开发', sampleCount: 1 }]);
    expect(v2.trainingRowCount).toBe(1);
    expect(v2.thresholds.provisional).toBe(true);

    // v1 文件与详情逐字节/逐字段不变
    expect(readFileSync(join(env.dir, 'predictors', `${v1.id}.json`), 'utf8')).toBe(v1FileBefore);
    expect((await getPredictorViaRoute(v1.id)).body.predictor).toEqual(v1);
    expect(v1.taxonomy.map((label) => label.sampleCount)).toEqual([3, 3]);

    // 列表：v2 在前，v1 仍在；都能按 ID 取详情
    const listed = await listPredictorsViaRoute();
    expect(listed.body.predictors.map((item) => item.id)).toEqual([v2.id, v1.id]);
    expect((await getPredictorViaRoute(v2.id)).status).toBe(200);

    // 旧记录仍指向 v1，预测与判定未变
    const oldAfter = await getRecordViaRoute(oldRecord.id);
    expect(oldAfter.body.record!.predictorId).toBe(v1.id);
    expect(oldAfter.body.record!.predictorCreatedAt).toBe(v1.createdAt);
    expect(oldAfter.body.record!.prediction).toEqual(oldRecord.prediction);
    expect(oldAfter.body.record!.judgement).toEqual(v1Feedback.body.record!.judgement);

    // 用 v1 再预测：结果与旧记录相同（旧版本与旧记录隔离）
    const againV1 = await predictViaRoute(v1.id, HIGH_FIELDS);
    expect(againV1.status).toBe(201);
    expect(againV1.body.record!.predictorId).toBe(v1.id);
    expect(againV1.body.record!.prediction).toEqual(oldRecord.prediction);

    // 用 v2 预测同一输入：训练集只剩 1 条 B 向量、与产品输入不相似 → 暂定版本下的 unknown
    const withV2 = await predictViaRoute(v2.id, HIGH_FIELDS);
    expect(withV2.status).toBe(201);
    expect(withV2.body.record!.predictorId).toBe(v2.id);
    expect(withV2.body.record!.predictorCreatedAt).toBe(v2.createdAt);
    expect(withV2.body.record!.prediction.status).toBe('unknown');
    expect(withV2.body.record!.prediction.provisional).toBe(true);
    expect(withV2.body.record!.prediction.candidates.map((candidate) => candidate.labelName)).toEqual([
      '支付项目开发',
    ]);

    // 按版本筛选历史：旧记录仍归属 v1
    const v1Records = await listRecordsViaRoute(`?predictorId=${encodeURIComponent(v1.id)}`);
    expect(v1Records.body.records.map((record) => record.id).sort()).toEqual(
      [oldRecord.id, againV1.body.record!.id].sort(),
    );
    const v2Records = await listRecordsViaRoute(`?predictorId=${encodeURIComponent(v2.id)}`);
    expect(v2Records.body.records.map((record) => record.id)).toEqual([withV2.body.record!.id]);

    // 旧版本重新预测的结果与原旧记录一致（预测版本未被新版本影响）
    expect(againV1.body.record!.prediction).toEqual(oldRecord.prediction);
  });
});
