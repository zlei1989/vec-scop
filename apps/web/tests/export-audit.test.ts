import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  createRun,
  getEffectiveLabels,
  getSnapshot,
  predictWithPredictor,
  publishPredictor,
  recordTestFeedback,
  saveLlmSettings,
  waitForRunToFinish,
} from '@vec-scope/api';
import {
  EXPORT_LABEL_STATUS_LABELS,
  EXPORT_NAMESPACE,
  ExportAnnotationsSchema,
  type AuditLogResponse,
  type ExportAnnotations,
  type ExportSummaryResponse,
} from '@vec-scope/contracts';
import { GET as auditRoute } from '../app/api/audit/route';
import { GET as exportRoute } from '../app/api/runs/[id]/export/route';
import { startFakeLlmServer, type FakeLlmServer } from './fake-llm-server';
import { startFakeMlServer, type FakeMlServer } from './fake-ml-server';
import { isolateDataDir } from './helpers';
import { actOnReview, createCompletedRun } from './review-test-helpers';
import { defaultRunRequest, importSampleSnapshot, sampleJsonl } from './run-fixtures';

let env: ReturnType<typeof isolateDataDir>;
let ml: FakeMlServer;
let llm: FakeLlmServer;
let previousMlUrl: string | undefined;

const SECRET_KEY = 'sk-export-audit-secret-0123456789';
const PRODUCT_LABEL = '支付产品资料';
const SUGGESTED_LABEL = '支付项目开发';

function runContext(id: string) {
  return { params: Promise.resolve({ id }) };
}

async function requestExport(id: string, query = '') {
  return exportRoute(
    new Request(`http://localhost/api/runs/${id}/export${query}`),
    runContext(id),
  );
}

async function requestAudit(query = '') {
  return auditRoute(new Request(`http://localhost/api/audit${query}`));
}

function suggestion() {
  return {
    name: SUGGESTED_LABEL,
    definition: '支付项目开发：需求分析、开发排期、接口联调与上线实施。',
    includeWhen: ['需求分析、接口联调、开发排期与上线实施'],
    excludeWhen: ['产品功能介绍、费率与开通使用'],
    confidence: 'high',
    possibleMixed: false,
    basedOnSamples: [1, 2],
  };
}

/**
 * 24 条记录（假 HDBSCAN：簇 0 = 10 条、簇 1 = 11 条、噪声 3 条）：
 * - 簇 0 人工接受标签「支付产品资料」→ confirmed
 * - 簇 1 只拿到一份 LLM 草稿（未接受）→ suggestion-only
 * - 把簇 1 的一条行级覆写为 null → unlabeled（显式未归类）
 * - 3 条噪声 → noise
 */
async function buildExportFixture() {
  const run = await createCompletedRun(24);
  const snapshot = getSnapshot(run.snapshot.id);

  const created = await actOnReview(run.id, {
    action: 'create-label',
    clusterId: 0,
    label: {
      name: PRODUCT_LABEL,
      definition: '支付产品资料：功能介绍、费率、适用场景与开通使用。',
      includeWhen: ['功能介绍、费率与开通使用'],
      excludeWhen: ['项目开发排期与接口联调'],
    },
  });
  expect(created.status).toBe(200);
  const labelId = created.body.review!.labels.find((label) => label.name === PRODUCT_LABEL)!.id;

  saveLlmSettings({ baseUrl: `${llm.url}/v1`, model: 'fake-llm', apiKey: SECRET_KEY });
  llm.enqueue({ content: JSON.stringify(suggestion()) });
  const requested = await actOnReview(run.id, { action: 'request-suggestion', clusterId: 1 });
  expect(requested.status).toBe(200);
  const clusterOne = requested.body.review!.clusters.find((cluster) => cluster.clusterId === 1)!;
  expect(clusterOne.labelId).toBeNull();
  expect(clusterOne.activeSuggestionId).toBeTruthy();

  const assignmentsBefore = getEffectiveLabels(run.id);
  const suggestionLine = assignmentsBefore.find((item) => item.clusterId === 1)!.lineNumber;
  const override = await actOnReview(run.id, {
    action: 'override-row',
    lineNumber: suggestionLine,
    labelId: null,
    note: '导出测试：人工显式未归类（不进入训练）',
  });
  expect(override.status).toBe(200);

  return { run, snapshot, labelId, suggestionLine };
}

beforeEach(async () => {
  env = isolateDataDir();
  previousMlUrl = process.env.LABELING_ML_URL;
  ml = await startFakeMlServer();
  process.env.LABELING_ML_URL = ml.url;
  llm = await startFakeLlmServer();
});

afterEach(async () => {
  await llm.close();
  await ml.close();
  if (previousMlUrl === undefined) delete process.env.LABELING_ML_URL;
  else process.env.LABELING_ML_URL = previousMlUrl;
  env.restore();
});

describe('票 06：标注 JSONL 导出', () => {
  it('逐行对应来源记录：原字段原样保留在顶层，__labeling 里给出最终标签/状态/簇/行号/版本；四个状态都正确', async () => {
    const { run, snapshot, labelId, suggestionLine } = await buildExportFixture();
    const assignments = getEffectiveLabels(run.id);
    const expectedConfirmed = assignments.filter((item) => item.labelId === labelId).length;
    const expectedSuggestionOnly = assignments.filter(
      (item) =>
        item.labelId === null && item.clusterId === 1 && item.lineNumber !== suggestionLine,
    ).length;
    const expectedNoise = assignments.filter((item) => item.clusterId === -1).length;
    expect(expectedConfirmed).toBe(10);
    expect(expectedSuggestionOnly).toBe(10);
    expect(expectedNoise).toBe(3);

    const snapshotBefore = JSON.stringify(snapshot);
    const response = await requestExport(run.id);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('application/x-ndjson');
    expect(response.headers.get('content-disposition')).toContain('attachment');
    expect(response.headers.get('content-disposition')).toContain(`labels-${run.id}.jsonl`);

    const text = await response.text();
    expect(text.endsWith('\n')).toBe(true);
    const lines = text.trimEnd().split('\n');
    expect(lines).toHaveLength(24);
    expect(text).not.toContain(SECRET_KEY);
    expect(text).not.toContain('apiKey');

    const recordsByLine = new Map(snapshot.records.map((record) => [record.lineNumber, record]));
    const seenLineNumbers: number[] = [];
    const counts = { confirmed: 0, 'suggestion-only': 0, unlabeled: 0, noise: 0 };

    for (const line of lines) {
      const row = JSON.parse(line) as Record<string, unknown>;
      const annotations = ExportAnnotationsSchema.parse(row[EXPORT_NAMESPACE]) as ExportAnnotations;
      const record = recordsByLine.get(annotations.sourceLineNumber);
      expect(record).toBeDefined();
      seenLineNumbers.push(annotations.sourceLineNumber);

      // 原有顶层字段与值逐个原样保留（顺序也与来源一致），不多不少。
      const originalKeys = Object.keys(record!.data);
      const exportedKeys = Object.keys(row).filter((key) => key !== EXPORT_NAMESPACE);
      expect(exportedKeys).toEqual(originalKeys);
      for (const key of originalKeys) {
        expect(row[key]).toEqual(record!.data[key]);
      }
      expect(annotations.snapshotId).toBe(snapshot.id);
      expect(annotations.runId).toBe(run.id);
      expect(annotations.runRevision).toBe(run.revision);
      expect(annotations.runStatus).toBe('completed');
      expect(annotations.snapshotContentDigest).toBe(run.snapshot.contentDigest);
      expect(annotations.businessId).toBe(record!.businessId);
      expect(annotations.inRun).toBe(true);
      expect(annotations.model).toMatchObject({
        id: run.model!.id,
        weightsSha256: run.model!.weightsSha256,
        dimension: run.model!.dimension,
      });
      counts[annotations.labelStatus] += 1;

      if (annotations.sourceLineNumber === suggestionLine) {
        expect(annotations.labelStatus).toBe('unlabeled');
        expect(annotations.labelId).toBeNull();
        expect(annotations.labelName).toBeNull();
        expect(annotations.labelSource).toBe('override');
        expect(annotations.overridden).toBe(true);
        expect(annotations.explicitlyUnclassified).toBe(true);
        expect(annotations.suggestion).toBeNull();
      } else if (annotations.clusterId === 0) {
        expect(annotations.labelStatus).toBe('confirmed');
        expect(annotations.labelId).toBe(labelId);
        expect(annotations.labelName).toBe(PRODUCT_LABEL);
        expect(annotations.labelSource).toBe('cluster');
        expect(annotations.overridden).toBe(false);
        expect(annotations.noise).toBe(false);
      } else if (annotations.clusterId === 1) {
        expect(annotations.labelStatus).toBe('suggestion-only');
        expect(annotations.labelId).toBeNull();
        expect(annotations.labelName).toBeNull();
        expect(annotations.labelSource).toBe('none');
        expect(annotations.suggestion).toMatchObject({
          labelName: SUGGESTED_LABEL,
          confidence: 'high',
          possibleMixed: false,
        });
        expect(annotations.suggestion!.attemptId).toMatch(/^sug_/);
      } else {
        expect(annotations.clusterId).toBe(-1);
        expect(annotations.labelStatus).toBe('noise');
        expect(annotations.labelId).toBeNull();
        expect(annotations.labelName).toBeNull();
        expect(annotations.noise).toBe(true);
        expect(annotations.suggestion).toBeNull();
      }
    }

    expect(new Set(seenLineNumbers).size).toBe(24);
    expect([...seenLineNumbers].sort((left, right) => left - right)).toEqual(
      snapshot.records.map((record) => record.lineNumber),
    );
    expect(counts).toEqual({
      confirmed: expectedConfirmed,
      'suggestion-only': expectedSuggestionOnly,
      unlabeled: 1,
      noise: expectedNoise,
    });
    // 状态中文名有稳定映射（供 UI/文档复用）。
    expect(EXPORT_LABEL_STATUS_LABELS).toEqual({
      confirmed: '人工确认',
      'suggestion-only': '仅建议',
      unlabeled: '未标注',
      noise: '噪声',
    });

    // 导出只读：快照内容完全没有被改写；再次读取仍一致。
    const snapshotAfter = getSnapshot(snapshot.id);
    expect(JSON.stringify(snapshotAfter)).toBe(snapshotBefore);
  });

  it('?summary=1 返回统计（四种状态、标签计数、记录数）与预览，SHA-256 与下载内容一致', async () => {
    const { run, labelId, suggestionLine } = await buildExportFixture();
    const download = await requestExport(run.id);
    const text = await download.text();

    const response = await requestExport(run.id, '?summary=1');
    expect(response.status).toBe(200);
    const body = (await response.json()) as ExportSummaryResponse;
    expect(body.summary).toMatchObject({
      namespace: EXPORT_NAMESPACE,
      runId: run.id,
      snapshotId: run.snapshot.id,
      runRevision: run.revision,
      runStatus: 'completed',
      recordCount: 24,
      inRunCount: 24,
      statusCounts: { confirmed: 10, suggestionOnly: 10, unlabeled: 1, noise: 3 },
      previewLimit: 20,
      jsonlBytes: Buffer.byteLength(text, 'utf8'),
      jsonlSha256: createHash('sha256').update(text, 'utf8').digest('hex'),
    });
    expect(body.summary.labels).toEqual([
      { labelId, labelName: PRODUCT_LABEL, count: 10 },
    ]);
    expect(body.preview).toHaveLength(20);
    expect(body.preview[0]!.lineNumber).toBe(1);
    const confirmedPreview = body.preview.find((row) => row.labelStatus === 'confirmed');
    expect(confirmedPreview).toMatchObject({
      labelName: PRODUCT_LABEL,
      labelSource: 'cluster',
    });
    expect(confirmedPreview!.text.length).toBeGreaterThan(0);
    expect(body.preview.find((row) => row.lineNumber === suggestionLine)).toMatchObject({
      labelStatus: 'unlabeled',
      labelSource: 'override',
      labelName: null,
    });
    expect(body.preview.every((row) => row.lineNumber > 0)).toBe(true);
    expect(JSON.stringify(body)).not.toContain(SECRET_KEY);
  });

  it('来源记录已有顶层 __labeling 字段：409 可读错误，拒绝导出而不是覆盖原字段', async () => {
    const records = sampleJsonl(24)
      .split('\n')
      .map((line) => ({ ...(JSON.parse(line) as Record<string, unknown>), [EXPORT_NAMESPACE]: { mine: true } }));
    const snapshot = importSampleSnapshot(24, records.map((record) => JSON.stringify(record)).join('\n'));
    const created = await createRun(defaultRunRequest(snapshot.id));
    const run = await waitForRunToFinish(created.id, { timeoutMs: 15_000 });
    expect(run.status).toBe('completed');

    const response = await requestExport(run.id);
    expect(response.status).toBe(409);
    const body = (await response.json()) as { error?: string; context?: { lineNumbers?: number[] } };
    expect(body.error).toContain(EXPORT_NAMESPACE);
    expect(body.error).toContain('第 1、2、3');
    expect(body.context?.lineNumbers).toHaveLength(24);
    // 原快照完全未被改动。
    expect(getSnapshot(snapshot.id).records[0]!.data[EXPORT_NAMESPACE]).toEqual({ mine: true });
  });

  it('未完成运行 409、不存在的运行 404；summary 与下载共用同一份构建结果', async () => {
    const missing = await requestExport('run_does-not-exist');
    expect(missing.status).toBe(404);

    const snapshot = importSampleSnapshot(24);
    const created = await createRun(defaultRunRequest(snapshot.id));
    try {
      const early = await requestExport(created.id);
      expect(early.status).toBe(409);
      expect((await early.json() as { error?: string }).error).toContain('尚未完成');
    } finally {
      const finished = await waitForRunToFinish(created.id, { timeoutMs: 15_000 });
      expect(finished.status).toBe('completed');
    }
  });
});

describe('票 06：统一审计（设置、发布、测试、判定、纠错 + 既有复核事件）', () => {
  it('设置变更只记录非敏感信息；发布/测试/判定/纠错事件都有时间、对象、原因，且不含 API Key', async () => {
    const { run, labelId } = await buildExportFixture();

    // 已有复核事件：创建标签、请求建议、行覆写。
    const afterReview = await requestAudit(`?snapshotId=${run.snapshot.id}&category=review&limit=2000`);
    expect(afterReview.status).toBe(200);
    const reviewBody = (await afterReview.json()) as AuditLogResponse;
    const reviewActions = reviewBody.events.map((event) => event.action);
    for (const expected of [
      'samples-generated',
      'label-created',
      'suggestion-requested',
      'suggestion-succeeded',
      'row-override-set',
    ]) {
      expect(reviewActions).toContain(expected);
    }
    expect(reviewBody.events.every((event) => event.category === 'review')).toBe(true);
    expect(reviewBody.events.every((event) => event.actionLabel.length > 0)).toBe(true);

    // 设置变更：只有 baseUrl/model 与「密钥是否变化」，绝不记录明文。
    const settingsResponse = await requestAudit('?category=settings');
    const settingsBody = (await settingsResponse.json()) as AuditLogResponse;
    const settingsEvent = settingsBody.events.find((event) => event.action === 'settings-updated');
    expect(settingsEvent).toMatchObject({
      category: 'settings',
      target: 'LLM 设置',
      detail: {
        baseUrl: `${llm.url}/v1`,
        model: 'fake-llm',
        apiKeyConfigured: true,
        apiKeyChanged: true,
      },
    });
    expect(JSON.stringify(settingsBody)).not.toContain(SECRET_KEY);

    // 发布 → 测试 → 人工判定（正确，无纠错）→ 再测试 → 标签不对（进入纠错池）
    const predictor = publishPredictor(run.id);
    expect(predictor.id).toMatch(/^pred_/);
    const fields = { content: '支付产品资料第 2 条：功能介绍、费率、适用场景与开通使用指引。', title: PRODUCT_LABEL };
    const correctRecord = await predictWithPredictor(predictor.id, { fields });
    recordTestFeedback(correctRecord.id, { verdict: 'correct', note: '验收：留出句分类正确' });

    const wrongRecord = await predictWithPredictor(predictor.id, { fields });
    const feedback = recordTestFeedback(wrongRecord.id, {
      verdict: 'wrong-label',
      correctedLabelId: labelId,
      note: '验收：主标签不对，应为支付产品资料',
    });
    expect(feedback.correction).not.toBeNull();
    expect(feedback.correction!.id).toMatch(/^cor_/);

    const all = await requestAudit('?limit=2000');
    expect(all.status).toBe(200);
    const allBody = (await all.json()) as AuditLogResponse;
    expect(allBody.events.length).toBe(allBody.total);
    expect(allBody.events.length).toBeGreaterThanOrEqual(10);

    const byCategory = (category: string) => allBody.events.filter((event) => event.category === category);
    const publishEvents = byCategory('publish');
    expect(publishEvents).toHaveLength(1);
    expect(publishEvents[0]).toMatchObject({
      action: 'predictor-published',
      snapshotId: run.snapshot.id,
      runId: run.id,
      predictorId: predictor.id,
      target: `预测版本 ${predictor.id}`,
      detail: {
        labelCount: predictor.labelCount,
        trainingRowCount: predictor.trainingRowCount,
        provisional: predictor.thresholds.provisional,
      },
    });

    const testEvents = byCategory('test');
    expect(testEvents).toHaveLength(2);
    expect(testEvents.map((event) => event.testRecordId).sort()).toEqual(
      [correctRecord.id, wrongRecord.id].sort(),
    );
    expect(testEvents.every((event) => event.predictorId === predictor.id)).toBe(true);
    expect(testEvents.every((event) => event.action === 'test-recorded')).toBe(true);

    const feedbackEvents = byCategory('feedback');
    expect(feedbackEvents).toHaveLength(2);
    const wrongFeedback = feedbackEvents.find((event) => event.testRecordId === wrongRecord.id)!;
    expect(wrongFeedback).toMatchObject({
      action: 'test-feedback-recorded',
      actionLabel: '记录人工判定',
      predictorId: predictor.id,
      runId: run.id,
      snapshotId: run.snapshot.id,
      correctionId: feedback.correction!.id,
      labelId,
      note: '验收：主标签不对，应为支付产品资料',
      detail: { verdict: 'wrong-label', correctedLabelName: PRODUCT_LABEL },
    });
    expect(wrongFeedback.summary).toContain('标签不对');
    expect(wrongFeedback.summary).toContain(PRODUCT_LABEL);
    const correctFeedback = feedbackEvents.find((event) => event.testRecordId === correctRecord.id)!;
    expect(correctFeedback).toMatchObject({
      action: 'test-feedback-recorded',
      correctionId: null,
      note: '验收：留出句分类正确',
      detail: { verdict: 'correct' },
    });

    const correctionEvents = byCategory('correction');
    expect(correctionEvents).toHaveLength(1);
    expect(correctionEvents[0]).toMatchObject({
      action: 'correction-created',
      correctionId: feedback.correction!.id,
      testRecordId: wrongRecord.id,
      predictorId: predictor.id,
      note: '验收：主标签不对，应为支付产品资料',
      detail: { verdict: 'wrong-label', correctedLabelId: labelId },
    });

    // 合并后的时间倒序；同一毫秒用 id 倒序兜底。
    const ats = allBody.events.map((event) => event.at);
    expect([...ats].sort((left, right) => right.localeCompare(left))).toEqual(ats);
    for (let index = 1; index < allBody.events.length; index += 1) {
      const previous = allBody.events[index - 1]!;
      const current = allBody.events[index]!;
      if (previous.at === current.at) expect(previous.id.localeCompare(current.id)).toBeGreaterThan(0);
    }
    // 不包含任何 API Key 明文。
    expect(JSON.stringify(allBody)).not.toContain(SECRET_KEY);
    expect(JSON.stringify(allBody)).not.toContain('sk-export-audit');
  });

  it('GET /api/audit 支持 category/snapshotId/runId/limit 过滤，未知 category 为 400；重新读取结果持久', async () => {
    const { run, snapshot } = await buildExportFixture();
    const predictor = publishPredictor(run.id);
    const fields = { content: '支付产品资料第 1 条：功能介绍、费率与开通指引。', title: PRODUCT_LABEL };
    const record = await predictWithPredictor(predictor.id, { fields });
    recordTestFeedback(record.id, { verdict: 'wrong-label', newLabelName: '支付产品资讯', note: '新类别' });

    const byRun = await requestAudit(`?runId=${run.id}&limit=2000`);
    const byRunBody = (await byRun.json()) as AuditLogResponse;
    expect(byRunBody.events.length).toBeGreaterThan(0);
    expect(byRunBody.events.every((event) => event.runId === run.id)).toBe(true);
    expect(byRunBody.events.some((event) => event.category === 'publish')).toBe(true);
    expect(byRunBody.events.some((event) => event.category === 'test')).toBe(true);
    expect(byRunBody.events.some((event) => event.category === 'correction')).toBe(true);
    // settings 事件没有 runId，不会出现在按 run 过滤的结果里。
    expect(byRunBody.events.some((event) => event.category === 'settings')).toBe(false);

    const bySnapshot = await requestAudit(`?snapshotId=${snapshot.id}&category=publish`);
    const bySnapshotBody = (await bySnapshot.json()) as AuditLogResponse;
    expect(bySnapshotBody.events).toHaveLength(1);
    expect(bySnapshotBody.events[0]).toMatchObject({ predictorId: predictor.id, snapshotId: snapshot.id });

    const limited = await requestAudit('?limit=2');
    const limitedBody = (await limited.json()) as AuditLogResponse;
    expect(limitedBody.events).toHaveLength(2);
    expect(limitedBody.total).toBeGreaterThan(2);

    const badCategory = await requestAudit('?category=nope');
    expect(badCategory.status).toBe(400);
    expect((await badCategory.json() as { error?: string }).error).toContain('category');

    const badLimit = await requestAudit('?limit=0');
    expect(badLimit.status).toBe(400);

    // 重新读取（新一次请求）仍能读到同样的系统事件 → 持久化。
    const again = (await (await requestAudit('?category=correction')).json()) as AuditLogResponse;
    expect(again.events).toHaveLength(1);
    expect(again.events[0]!.correctionId).toMatch(/^cor_/);
    // newLabelName 纠错没有 correctedLabelId，labelId 就应是 null（不伪造已有标签）。
    expect(again.events[0]!.labelId).toBeNull();
    expect(again.events[0]!.summary).toContain('支付产品资讯');
    expect(again.events[0]!.note).toBe('新类别');
  });
});
