import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getLlmSettings, saveLlmSettings } from '@workbench/api';
import { startFakeMlServer, type FakeMlServer } from './fake-ml-server';
import { isolateDataDir } from './helpers';
import { actOnReview } from './review-test-helpers';
import {
  AMBIGUOUS_QUERY,
  PRODUCT_QUERY,
  WEATHER_QUERY,
  confirmStandardLabels,
  controlledEmbed,
  createStandardProtectedPair,
  createStandardRun,
  labelA,
} from './predictor-fixtures';
import {
  getPredictorViaRoute,
  getRecordViaRoute,
  listRecordsViaRoute,
  listPredictorsViaRoute,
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

async function publishStandard(options: { withPair?: boolean } = {}) {
  const run = await createStandardRun();
  const labels = await confirmStandardLabels(run);
  let pairId: string | null = null;
  if (options.withPair) {
    pairId = (await createStandardProtectedPair(run, labels)).pairId;
  }
  const published = await publishViaRoute(run.id);
  expect(published.status).toBe(201);
  return { run, labels, pairId, predictor: published.body.predictor! };
}

const HIGH_FIELDS = { body: PRODUCT_QUERY, kind: '支付产品资料' };
const AMBIGUOUS_FIELDS = { body: AMBIGUOUS_QUERY, kind: '混合' };
const WEATHER_FIELDS = { body: WEATHER_QUERY, kind: '天气' };

describe('票 05：在线预测（冻结分类器 + 同一文本视角/嵌入/权重）', () => {
  it('三状态：classified / ambiguous / unknown；候选排序、匹配分、gap、最多 3 条证据、版本与时间', async () => {
    const { predictor } = await publishStandard();
    expect(predictor.thresholds).toMatchObject({
      acceptThreshold: 0.5,
      minGap: 0.5,
      provisional: true,
      source: 'training-loo-diagnostic',
    });

    const high = await predictViaRoute(predictor.id, HIGH_FIELDS);
    expect(high.status).toBe(201);
    const highRecord = high.body.record!;
    expect(highRecord.id).toMatch(/^tr_/);
    expect(highRecord.kind).toBe('test-record');
    expect(highRecord.predictorId).toBe(predictor.id);
    expect(highRecord.predictorCreatedAt).toBe(predictor.createdAt);
    expect(highRecord.createdAt).toBeTruthy();
    expect(highRecord.judgement).toBeNull();
    expect(highRecord.input.fields).toEqual(HIGH_FIELDS);
    expect(highRecord.input.views).toHaveLength(2);
    expect(highRecord.input.views[0]).toMatchObject({
      viewName: '正文视角',
      weight: 1,
      text: PRODUCT_QUERY,
      truncated: false,
    });
    expect(highRecord.input.views[1]).toMatchObject({
      viewName: '形态视角',
      weight: 0.5,
      text: '支付产品资料',
      truncated: false,
    });
    expect(highRecord.input).toMatchObject({
      charTruncated: false,
      tokenTruncated: false,
      truncated: false,
    });
    expect(highRecord.prediction.status).toBe('classified');
    expect(highRecord.prediction.notice).toBeNull();
    expect(highRecord.prediction.candidates).toHaveLength(2);
    expect(highRecord.prediction.candidates[0]).toMatchObject({ labelName: '支付产品资料' });
    expect(highRecord.prediction.candidates[0]!.score).toBeCloseTo(1, 5);
    expect(highRecord.prediction.candidates[1]).toMatchObject({ labelName: '支付项目开发' });
    expect(highRecord.prediction.candidates[1]!.score).toBeCloseTo(0, 5);
    expect(highRecord.prediction.gap).toBeCloseTo(1, 5);
    expect(highRecord.prediction).toMatchObject({
      acceptThreshold: 0.5,
      minGap: 0.5,
      provisional: true,
      protectedPairWarning: null,
    });
    expect(highRecord.prediction.evidence).toHaveLength(3);
    expect(highRecord.prediction.evidence.map((item) => item.lineNumber)).toEqual([1, 2, 3]);
    expect(highRecord.prediction.evidence[0]).toMatchObject({
      labelName: '支付产品资料',
      similarity: 1,
    });
    expect(highRecord.prediction.evidence[0]!.preview).toContain('支付产品资料第 1 条');
    expect(highRecord.labelOptions.map((label) => label.labelName).sort()).toEqual([
      '支付产品资料',
      '支付项目开发',
    ]);

    const ambiguous = await predictViaRoute(predictor.id, AMBIGUOUS_FIELDS);
    expect(ambiguous.status).toBe(201);
    const ambiguousRecord = ambiguous.body.record!;
    expect(ambiguousRecord.prediction.status).toBe('ambiguous');
    expect(ambiguousRecord.prediction.gap).toBeCloseTo(0, 5);
    expect(ambiguousRecord.prediction.gap!).toBeLessThan(0.5);
    expect(ambiguousRecord.prediction.candidates).toHaveLength(2);
    expect(
      ambiguousRecord.prediction.candidates.map((candidate) => candidate.labelName).sort(),
    ).toEqual(['支付产品资料', '支付项目开发']);
    expect(ambiguousRecord.prediction.candidates[0]!.score).toBeCloseTo(0.5657, 3);
    expect(ambiguousRecord.prediction.candidates[0]!.score).toBe(
      ambiguousRecord.prediction.candidates[1]!.score,
    );
    // 未配置保护对时没有易混提示
    expect(ambiguousRecord.prediction.protectedPairWarning).toBeNull();
    expect(ambiguousRecord.prediction.evidence).toHaveLength(3);

    const unknown = await predictViaRoute(predictor.id, WEATHER_FIELDS);
    expect(unknown.status).toBe(201);
    const unknownRecord = unknown.body.record!;
    expect(unknownRecord.prediction.status).toBe('unknown');
    expect(unknownRecord.prediction.candidates[0]!.score).toBeCloseTo(0.2, 5);
    expect(unknownRecord.prediction.candidates[0]!.score).toBeLessThan(
      unknownRecord.prediction.acceptThreshold,
    );
    expect(unknownRecord.prediction.protectedPairWarning).toBeNull();

    // 每条测试记录不可变且可单独读取
    const reread = await getRecordViaRoute(highRecord.id);
    expect(reread.status).toBe(200);
    expect(reread.body.record).toEqual(highRecord);

    // 历史：时间倒序，默认全部；不确定结果 = 预测 ambiguous/unknown
    const all = await listRecordsViaRoute();
    expect(all.status).toBe(200);
    expect(all.body.records).toHaveLength(3);
    expect(new Set(all.body.records.map((record) => record.id))).toEqual(
      new Set([highRecord.id, ambiguousRecord.id, unknownRecord.id]),
    );
    const uncertain = await listRecordsViaRoute('?filter=uncertain');
    expect(new Set(uncertain.body.records.map((record) => record.id))).toEqual(
      new Set([ambiguousRecord.id, unknownRecord.id]),
    );
    expect((await listRecordsViaRoute('?filter=incorrect')).body.records).toEqual([]);
    expect((await listRecordsViaRoute('?filter=unjudged')).body.records).toHaveLength(3);
    const perPredictor = await listRecordsViaRoute(
      `?predictorId=${encodeURIComponent(predictor.id)}`,
    );
    expect(perPredictor.body.records).toHaveLength(3);
    expect((await listRecordsViaRoute('?filter=bogus')).status).toBe(400);

    // 同一版本再次预测同样输入 → 新记录、同一预测（历史不改变旧记录）
    const highAgain = await predictViaRoute(predictor.id, HIGH_FIELDS);
    expect(highAgain.status).toBe(201);
    expect(highAgain.body.record!.id).not.toBe(highRecord.id);
    expect(highAgain.body.record!.prediction).toEqual(highRecord.prediction);
    expect((await listRecordsViaRoute()).body.records).toHaveLength(4);
    expect((await getRecordViaRoute(highRecord.id)).body.record).toEqual(highRecord);
  });

  it('缺必需字段 / 空输入 → 400 VALIDATION 且不产生预测记录或测试记录', async () => {
    const { predictor } = await publishStandard();

    const missingKind = await predictViaRoute(predictor.id, { body: PRODUCT_QUERY });
    expect(missingKind.status).toBe(400);
    expect(missingKind.body.error).toContain('必需字段');
    expect(missingKind.body.error).toContain('kind');

    const missingBody = await predictViaRoute(predictor.id, { kind: '支付产品资料' });
    expect(missingBody.status).toBe(400);
    expect(missingBody.body.error).toContain('body');

    const emptyMain = await predictViaRoute(predictor.id, {
      body: '   \n\t ',
      kind: '支付产品资料',
    });
    expect(emptyMain.status).toBe(400);
    expect(emptyMain.body.error).toContain('body');

    const blankAll = await predictViaRoute(predictor.id, {});
    expect(blankAll.status).toBe(400);
    expect(blankAll.body.error).toContain('body');
    expect(blankAll.body.error).toContain('kind');

    const wrongType = await predictViaRoute(predictor.id, {
      body: 123 as unknown as string,
      kind: '支付产品资料',
    });
    expect(wrongType.status).toBe(400);

    const missingPredictor = await predictViaRoute('pred_missing', HIGH_FIELDS);
    expect(missingPredictor.status).toBe(404);

    expect((await listRecordsViaRoute()).body.records).toEqual([]);
  });

  it('截断：按与训练相同的 fields-newline-join-v1 字符上限截断，记录标记并给出提示', async () => {
    const { predictor } = await publishStandard();
    const longBody = `${PRODUCT_QUERY}支付产品资料补充内容。`.repeat(40);
    expect(longBody.length).toBeGreaterThan(500);
    const result = await predictViaRoute(predictor.id, {
      body: longBody,
      kind: '支付产品资料',
    });
    expect(result.status).toBe(201);
    const record = result.body.record!;
    expect(record.input.charTruncated).toBe(true);
    expect(record.input.tokenTruncated).toBe(false);
    expect(record.input.truncated).toBe(true);
    const bodyView = record.input.views.find((view) => view.viewName === '正文视角')!;
    expect(bodyView.truncated).toBe(true);
    expect(bodyView.rawLength).toBe(longBody.length);
    expect(bodyView.text.length).toBe(500);
    expect(bodyView.text).toBe(longBody.slice(0, 500));
    expect(record.prediction.notice).toContain('截断');
    expect(record.prediction.notice).toContain('500');
    // 仍然有正常预测结果（不是错误状态）
    expect(['classified', 'ambiguous', 'unknown']).toContain(record.prediction.status);
  });

  it('受保护标签对同时出现在前两名且 gap 小于最小间隔 → 易混标签对提示；提示不替代状态判定', async () => {
    const { predictor, pairId } = await publishStandard({ withPair: true });

    const ambiguous = await predictViaRoute(predictor.id, AMBIGUOUS_FIELDS);
    expect(ambiguous.status).toBe(201);
    const ambiguousRecord = ambiguous.body.record!;
    expect(ambiguousRecord.prediction.status).toBe('ambiguous');
    const warning = ambiguousRecord.prediction.protectedPairWarning;
    expect(warning).not.toBeNull();
    expect(warning!.pairId).toBe(pairId);
    expect([...warning!.labelNames].sort()).toEqual(['支付产品资料', '支付项目开发']);
    expect([...warning!.labelIds].sort()).toEqual(
      ambiguousRecord.prediction.candidates
        .slice(0, 2)
        .map((candidate) => candidate.labelId)
        .sort(),
    );
    expect(warning!.gap).toBe(ambiguousRecord.prediction.gap);
    expect(warning!.minGap).toBe(0.5);
    expect(warning!.message).toContain('易混标签对');
    expect(warning!.message).toContain('支付产品资料');
    expect(warning!.message).toContain('没有足够把握');

    const confident = await predictViaRoute(predictor.id, HIGH_FIELDS);
    expect(confident.body.record!.prediction.status).toBe('classified');
    expect(confident.body.record!.prediction.protectedPairWarning).toBeNull();

    // top1 低于接受阈值仍是 unknown；但前两名恰好是保护对且 gap 小 → 仍提示易混对（提示不替代状态）
    const unknown = await predictViaRoute(predictor.id, WEATHER_FIELDS);
    const unknownRecord = unknown.body.record!;
    expect(unknownRecord.prediction.status).toBe('unknown');
    expect(unknownRecord.prediction.protectedPairWarning).not.toBeNull();
    expect(unknownRecord.prediction.protectedPairWarning!.message).toContain('易混标签对');
  });

  it('暂定版本（只有一个标签/无法校准）：provisional=true、默认阈值、max 1 候选且 gap=null', async () => {
    const run = await createStandardRun();
    const created = await actOnReview(run.id, {
      action: 'create-label',
      clusterId: 0,
      label: labelA(),
    });
    expect(created.status).toBe(200);
    const published = await publishViaRoute(run.id);
    expect(published.status).toBe(201);
    const predictor = published.body.predictor!;
    expect(predictor.labelCount).toBe(1);
    expect(predictor.thresholds).toMatchObject({
      provisional: true,
      source: 'not-calibrated',
      acceptThreshold: 0.55,
      minGap: null,
    });

    const high = await predictViaRoute(predictor.id, {
      body: PRODUCT_QUERY,
      kind: '支付产品资料',
    });
    expect(high.status).toBe(201);
    const record = high.body.record!;
    expect(record.prediction).toMatchObject({
      status: 'classified',
      provisional: true,
      acceptThreshold: 0.55,
      minGap: null,
      gap: null,
      protectedPairWarning: null,
    });
    expect(record.prediction.candidates).toHaveLength(1);
    expect(record.prediction.candidates[0]).toMatchObject({ labelName: '支付产品资料' });
    expect(record.prediction.candidates[0]!.score).toBeCloseTo(1, 5);
    expect(record.prediction.evidence.length).toBeLessThanOrEqual(3);

    const unknown = await predictViaRoute(predictor.id, WEATHER_FIELDS);
    expect(unknown.body.record!.prediction.status).toBe('unknown');
    expect(unknown.body.record!.prediction.provisional).toBe(true);
  });

  it('预测只读冻结版本：发布后改行覆写不影响预测；不调用 LLM、不泄露/破坏已保存的 API Key', async () => {
    const secret = 'sk-ticket05-secret-0123456789abcdef';
    const saved = saveLlmSettings({
      baseUrl: 'http://127.0.0.1:9/v1',
      model: 'unreachable-llm',
      apiKey: secret,
    });
    expect(saved.apiKeyConfigured).toBe(true);

    const { run, predictor } = await publishStandard();
    const before = await predictViaRoute(predictor.id, HIGH_FIELDS);
    expect(before.status).toBe(201);
    const beforeRecord = before.body.record!;

    // 改变复核状态：把第 1 行显式未归类、把第 2 行改标为 B
    const otherLabel = beforeRecord.labelOptions.find(
      (label) => label.labelName === '支付项目开发',
    )!;
    const cleared = await actOnReview(run.id, {
      action: 'override-row',
      lineNumber: 1,
      labelId: null,
    });
    expect(cleared.status).toBe(200);
    const changed = await actOnReview(run.id, {
      action: 'override-row',
      lineNumber: 2,
      labelId: otherLabel.labelId,
    });
    expect(changed.status).toBe(200);

    const after = await predictViaRoute(predictor.id, HIGH_FIELDS);
    expect(after.status).toBe(201);
    const afterRecord = after.body.record!;
    expect(afterRecord.prediction).toEqual(beforeRecord.prediction);
    expect(afterRecord.input).toEqual(beforeRecord.input);
    expect(afterRecord.labelOptions).toEqual(beforeRecord.labelOptions);
    expect(afterRecord.predictorCreatedAt).toBe(predictor.createdAt);
    // 旧测试记录一字未变
    expect((await getRecordViaRoute(beforeRecord.id)).body.record).toEqual(beforeRecord);

    // 预测未经由（不可达的）LLM：如果调用了，上面的 201 不会发生；响应里也没有密钥
    const detail = await getPredictorViaRoute(predictor.id);
    expect(JSON.stringify(afterRecord)).not.toContain(secret);
    expect(JSON.stringify(detail.body)).not.toContain(secret);
    expect(JSON.stringify((await listPredictorsViaRoute()).body)).not.toContain(secret);
    const settings = getLlmSettings();
    expect(settings.apiKeyConfigured).toBe(true);
    expect(settings.apiKeyMask ?? '').not.toContain(secret);
  });

  it('本地计算服务模型与冻结模型不一致 → 409 可读错误，不悄悄换模型、不写测试记录', async () => {
    const { predictor } = await publishStandard();
    await ml.close();
    ml = await startFakeMlServer({
      dimension: 4,
      embedOverride: controlledEmbed,
      weightsSha256: 'e'.repeat(64),
    });
    process.env.LABELING_ML_URL = ml.url;

    const result = await predictViaRoute(predictor.id, HIGH_FIELDS);
    expect(result.status).toBe(409);
    expect(result.body.error).toContain('不一致');
    expect(result.body.error).toContain('不会改用其他模型');
    expect((await listRecordsViaRoute()).body.records).toEqual([]);
  });
});
