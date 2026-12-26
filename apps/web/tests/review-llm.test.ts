import { saveLlmSettings } from '@vec-scope/api';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { startFakeLlmServer, type FakeLlmServer } from './fake-llm-server';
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
let llm: FakeLlmServer;
let previousMlUrl: string | undefined;

const SECRET_KEY = 'sk-test-secret-0123456789';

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

function configureLlm() {
  saveLlmSettings({
    baseUrl: `${llm.url}/v1`,
    model: 'fake-llm',
    apiKey: SECRET_KEY,
  });
}

function suggestion(overrides: Record<string, unknown> = {}) {
  return {
    name: '支付产品资料',
    definition: '介绍支付产品的功能、费率与使用方式。',
    includeWhen: ['讨论支付产品功能、费率或开通使用'],
    excludeWhen: ['讨论项目开发排期或接口联调'],
    confidence: 'high',
    possibleMixed: false,
    basedOnSamples: [1, 2],
    ...overrides,
  };
}

describe('LLM 结构化标签建议（真实本地 HTTP 假端点）', () => {
  it('未配置 LLM：提示可人工命名，请求建议返回 409，不产生建议或标签；人工命名仍可用', async () => {
    const run = await createCompletedRun(24);
    const review = await getReview(run.id);
    expect(review.llm).toEqual({
      configured: false,
      baseUrl: '',
      model: '',
      apiKeyConfigured: false,
    });
    for (const cluster of review.clusters) {
      expect(cluster.pendingRequest).toBeNull();
      expect(cluster.pendingUnavailableReason).toContain('大语言模型');
    }

    const requested = await actOnReview(run.id, { action: 'request-suggestion', clusterId: 0 });
    expect(requested.status).toBe(409);
    expect(requested.body.error).toContain('大语言模型');
    expect(requested.body.error).toContain('人工命名');
    expect(llm.requests).toHaveLength(0);

    const after = await getReview(run.id);
    expect(after.labels).toEqual([]);
    expect(after.clusters.every((cluster) => cluster.attempts.length === 0)).toBe(true);

    const manual = await actOnReview(run.id, {
      action: 'create-label',
      clusterId: 0,
      label: { name: '人工标签', definition: '没有 LLM 也可以命名', includeWhen: [], excludeWhen: [] },
    });
    expect(manual.status).toBe(200);
    expect(manual.body.review?.labels).toHaveLength(1);
    expect(manual.body.review?.clusters.find((cluster) => cluster.clusterId === 0)?.labelId).toBe(
      manual.body.review?.labels[0]?.id,
    );
  });

  it('配置 LLM：发送预览与实际请求一致、只含所选样本；成功只是草稿；编辑后接受成为确认标签；同名合并到同一标签', async () => {
    configureLlm();
    const run = await createCompletedRun(24);
    const review = await getReview(run.id);
    expect(review.llm).toMatchObject({
      configured: true,
      baseUrl: `${llm.url}/v1`,
      model: 'fake-llm',
      apiKeyConfigured: true,
    });
    expect(JSON.stringify(review)).not.toContain(SECRET_KEY);

    const cluster0 = review.clusters.find((cluster) => cluster.clusterId === 0);
    expect(cluster0?.samples?.items.length).toBe(10);
    const pending = cluster0?.pendingRequest;
    expect(pending).not.toBeNull();
    if (!pending || !cluster0?.samples) return;
    expect(pending.model).toBe('fake-llm');
    expect(pending.messages).toHaveLength(2);
    expect(cluster0.pendingUnavailableReason).toBeNull();
    const system = pending.messages.find((message) => message.role === 'system')?.content ?? '';
    const user = pending.messages.find((message) => message.role === 'user')?.content ?? '';
    for (const requiredTerm of ['标签名', '定义', '包含条件', '排除条件', '置信程度', '可能混合', '依据']) {
      expect(system).toContain(requiredTerm);
    }
    const selectedLines = new Set(cluster0.samples.items.map((item) => item.lineNumber));
    expect(selectedLines.size).toBe(10);
    for (const lineNumber of selectedLines) {
      expect(user).toContain(`第 ${lineNumber} 条`);
    }
    for (let lineNumber = 1; lineNumber <= 24; lineNumber += 1) {
      if (selectedLines.has(lineNumber)) continue;
      expect(user).not.toContain(`第 ${lineNumber} 条`);
    }
    expect(JSON.stringify(pending)).not.toContain(SECRET_KEY);

    llm.enqueue({ content: JSON.stringify(suggestion()) });
    const requested = await actOnReview(run.id, { action: 'request-suggestion', clusterId: 0 });
    expect(requested.status).toBe(200);
    expect(llm.requests).toHaveLength(1);
    const sent = llm.requests[0]!;
    expect(sent.method).toBe('POST');
    expect(sent.path).toBe('/v1/chat/completions');
    expect(sent.body).toEqual(pending);
    expect(sent.headers.authorization).toBe(`Bearer ${SECRET_KEY}`);
    expect(sent.text).not.toContain(SECRET_KEY);

    const drafted = requested.body.review?.clusters.find((cluster) => cluster.clusterId === 0);
    expect(drafted?.activeSuggestionId).toBeTruthy();
    expect(drafted?.attempts).toHaveLength(1);
    const attempt = drafted?.attempts[0];
    expect(attempt).toMatchObject({
      status: 'succeeded',
      reviewStatus: 'draft',
      error: null,
    });
    expect(attempt?.suggestion).toMatchObject(suggestion());
    expect(attempt?.samples.map((sample) => sample.lineNumber)).toEqual(
      cluster0.samples.items.map((item) => item.lineNumber),
    );
    expect(attempt?.request).toEqual(pending);
    expect(JSON.stringify(requested.body.review)).not.toContain(SECRET_KEY);

    // 草稿不进入确认标签体系，也不影响最终标签。
    expect(requested.body.review?.labels).toEqual([]);
    expect(requested.body.review?.clusters.find((cluster) => cluster.clusterId === 0)?.labelId).toBeNull();
    const effectiveBeforeAccept = await getEffectiveLabels(run.id);
    expect(effectiveBeforeAccept.assignments.every((item) => item.labelId === null)).toBe(true);
    expect(
      requested.body.review?.audit.some((event) => event.action === 'suggestion-succeeded'),
    ).toBe(true);

    // 编辑后接受：名称/定义/包含/排除按人工编辑进入标签体系与簇绑定。
    const editable = {
      name: '支付产品资料（人工）',
      definition: '人工修订后的定义。',
      includeWhen: ['产品功能、费率、开通使用'],
      excludeWhen: ['开发排期与接口联调'],
    };
    const accepted = await actOnReview(run.id, {
      action: 'accept-suggestion',
      clusterId: 0,
      suggestionId: attempt?.id,
      edits: editable,
      note: '人工修订后接受',
    });
    expect(accepted.status).toBe(200);
    const acceptedReview = accepted.body.review;
    const acceptedLabel = acceptedReview?.labels[0];
    expect(acceptedReview?.labels).toHaveLength(1);
    expect(acceptedLabel).toMatchObject(editable);
    expect(acceptedReview?.clusters.find((cluster) => cluster.clusterId === 0)?.labelId).toBe(
      acceptedLabel?.id,
    );
    expect(
      acceptedReview?.clusters.find((cluster) => cluster.clusterId === 0)?.attempts[0],
    ).toMatchObject({ reviewStatus: 'accepted', acceptedLabelId: acceptedLabel?.id });
    const effectiveAfterAccept = await getEffectiveLabels(run.id);
    const cluster0Assignments = effectiveAfterAccept.assignments.filter(
      (item) => item.clusterId === 0,
    );
    expect(cluster0Assignments.length).toBeGreaterThan(0);
    expect(
      cluster0Assignments.every(
        (item) => item.labelId === acceptedLabel?.id && item.source === 'cluster',
      ),
    ).toBe(true);

    // 第二个簇请求同名建议并直接接受：复用同一标签（不改写已有定义），不会产生第二个标签。
    llm.enqueue({
      content: JSON.stringify(
        suggestion({ name: '支付产品资料（人工）', definition: 'LLM 第二次的不同定义。' }),
      ),
    });
    const secondRequested = await actOnReview(run.id, {
      action: 'request-suggestion',
      clusterId: 1,
    });
    const secondCluster = secondRequested.body.review?.clusters.find(
      (cluster) => cluster.clusterId === 1,
    );
    const secondAttempt = secondCluster?.attempts.at(-1);
    expect(secondAttempt?.status).toBe('succeeded');
    expect(secondAttempt?.reviewStatus).toBe('draft');
    const secondAccepted = await actOnReview(run.id, {
      action: 'accept-suggestion',
      clusterId: 1,
      suggestionId: secondAttempt?.id,
    });
    expect(secondAccepted.status).toBe(200);
    expect(secondAccepted.body.review?.labels).toHaveLength(1);
    expect(secondAccepted.body.review?.labels[0]).toMatchObject({
      id: acceptedLabel?.id,
      definition: '人工修订后的定义。',
    });
    expect(secondAccepted.body.review?.clusters.every((cluster) => cluster.labelId === acceptedLabel?.id)).toBe(
      true,
    );
    const effectiveFinal = await getEffectiveLabels(run.id);
    expect(
      effectiveFinal.assignments
        .filter((item) => item.clusterId >= 0)
        .every((item) => item.labelId === acceptedLabel?.id),
    ).toBe(true);

    const audit = await getAudit(run.id);
    expect(audit.events.some((event) => event.action === 'suggestion-requested')).toBe(true);
    expect(audit.events.some((event) => event.action === 'suggestion-succeeded')).toBe(true);
    expect(audit.events.some((event) => event.action === 'label-updated')).toBe(false);
  });

  it('拒绝建议：草稿作废仍无标签；样本变更会作废旧草稿；可重新请求并接受', async () => {
    configureLlm();
    const run = await createCompletedRun(24);
    await getReview(run.id);

    llm.enqueue({ content: JSON.stringify(suggestion()) });
    const firstRequest = await actOnReview(run.id, { action: 'request-suggestion', clusterId: 0 });
    const firstAttempt = firstRequest.body.review?.clusters.find(
      (cluster) => cluster.clusterId === 0,
    )?.attempts[0];
    expect(firstAttempt?.reviewStatus).toBe('draft');

    const rejected = await actOnReview(run.id, {
      action: 'reject-suggestion',
      clusterId: 0,
      suggestionId: firstAttempt?.id,
      note: '定义不够准确',
    });
    expect(rejected.status).toBe(200);
    const rejectedCluster = rejected.body.review?.clusters.find((cluster) => cluster.clusterId === 0);
    expect(rejectedCluster?.activeSuggestionId).toBeNull();
    expect(rejectedCluster?.attempts[0]).toMatchObject({ reviewStatus: 'rejected', note: '定义不够准确' });
    expect(rejectedCluster?.labelId).toBeNull();
    expect(rejected.body.review?.labels).toEqual([]);
    expect(
      rejected.body.review?.audit.some(
        (event) => event.action === 'suggestion-rejected' && event.note === '定义不够准确',
      ),
    ).toBe(true);

    // 再次请求成功 → 新草稿；改变样本会把草稿标记为 superseded，不产生标签。
    llm.enqueue({ content: JSON.stringify(suggestion({ name: '另一份草稿' })) });
    const secondRequest = await actOnReview(run.id, { action: 'request-suggestion', clusterId: 0 });
    expect(
      secondRequest.body.review?.clusters.find((cluster) => cluster.clusterId === 0)?.attempts.at(-1)
        ?.reviewStatus,
    ).toBe('draft');
    const regenerated = await actOnReview(run.id, {
      action: 'regenerate-samples',
      clusterId: 0,
      seed: 123,
    });
    const afterRegenerate = regenerated.body.review?.clusters.find(
      (cluster) => cluster.clusterId === 0,
    );
    expect(afterRegenerate?.activeSuggestionId).toBeNull();
    expect(afterRegenerate?.attempts.at(-1)?.reviewStatus).toBe('superseded');
    expect(regenerated.body.review?.labels).toEqual([]);

    // 重新请求并接受。
    llm.enqueue({ content: JSON.stringify(suggestion({ name: '最终标签' })) });
    const thirdRequest = await actOnReview(run.id, { action: 'request-suggestion', clusterId: 0 });
    const latest = thirdRequest.body.review?.clusters.find((cluster) => cluster.clusterId === 0)?.attempts.at(-1);
    expect(latest?.reviewStatus).toBe('draft');
    const accepted = await actOnReview(run.id, {
      action: 'accept-suggestion',
      clusterId: 0,
      suggestionId: latest?.id,
    });
    expect(accepted.status).toBe(200);
    expect(accepted.body.review?.labels.map((label) => label.name)).toEqual(['最终标签']);
    expect(accepted.body.review?.clusters[0]?.labelId).toBe(accepted.body.review?.labels[0]?.id);
  });

  it('非法 JSON、结构校验失败、越界样本编号与 HTTP 错误都记为失败草稿，不生成标签；之后可重试成功', async () => {
    configureLlm();
    const run = await createCompletedRun(24);
    await getReview(run.id);

    llm.enqueue({ content: '这不是 JSON，只是一段普通文本' });
    const invalidJson = await actOnReview(run.id, { action: 'request-suggestion', clusterId: 0 });
    expect(invalidJson.status).toBe(200);
    let cluster = invalidJson.body.review?.clusters.find((item) => item.clusterId === 0);
    expect(cluster?.attempts).toHaveLength(1);
    expect(cluster?.attempts[0]).toMatchObject({
      status: 'failed',
      suggestion: null,
      reviewStatus: null,
    });
    expect(cluster?.attempts[0]?.error).toContain('JSON');
    expect(cluster?.attempts[0]?.rawContent).toContain('这不是 JSON');
    expect(invalidJson.body.review?.labels).toEqual([]);
    expect(cluster?.activeSuggestionId).toBeNull();

    llm.enqueue({ content: JSON.stringify({ name: '缺字段的标签', confidence: 'high' }) });
    const invalidShape = await actOnReview(run.id, { action: 'request-suggestion', clusterId: 0 });
    cluster = invalidShape.body.review?.clusters.find((item) => item.clusterId === 0);
    expect(cluster?.attempts.at(-1)?.status).toBe('failed');
    expect(cluster?.attempts.at(-1)?.error).toContain('结构化校验');
    expect(invalidShape.body.review?.labels).toEqual([]);

    llm.enqueue({
      content: JSON.stringify(suggestion({ basedOnSamples: [99] })),
    });
    const invalidSampleNo = await actOnReview(run.id, { action: 'request-suggestion', clusterId: 0 });
    cluster = invalidSampleNo.body.review?.clusters.find((item) => item.clusterId === 0);
    expect(cluster?.attempts.at(-1)?.status).toBe('failed');
    expect(cluster?.attempts.at(-1)?.error).toContain('样本编号');
    expect(invalidSampleNo.body.review?.labels).toEqual([]);

    llm.enqueue({ status: 500, body: { error: { message: 'fake upstream exploded' } } });
    const httpError = await actOnReview(run.id, { action: 'request-suggestion', clusterId: 0 });
    cluster = httpError.body.review?.clusters.find((item) => item.clusterId === 0);
    expect(httpError.status).toBe(200);
    expect(cluster?.attempts.at(-1)?.status).toBe('failed');
    expect(cluster?.attempts.at(-1)?.error).toContain('HTTP 500');
    expect(httpError.body.review?.labels).toEqual([]);
    expect(cluster?.activeSuggestionId).toBeNull();

    // 所有失败尝试都被保留并写审计（尚无任何确认标签）。
    expect(cluster?.attempts.filter((attempt) => attempt.status === 'failed')).toHaveLength(4);
    const audit = await getAudit(run.id);
    expect(audit.events.filter((event) => event.action === 'suggestion-failed')).toHaveLength(4);
    expect(audit.events.filter((event) => event.action === 'label-created')).toHaveLength(0);

    // 重试成功：仍是草稿，直到人工接受。
    llm.enqueue({ content: JSON.stringify(suggestion({ name: '重试成功标签' })) });
    const retried = await actOnReview(run.id, { action: 'request-suggestion', clusterId: 0 });
    cluster = retried.body.review?.clusters.find((item) => item.clusterId === 0);
    expect(cluster?.attempts.at(-1)?.status).toBe('succeeded');
    expect(cluster?.attempts.at(-1)?.reviewStatus).toBe('draft');
    expect(cluster?.activeSuggestionId).toBe(cluster?.attempts.at(-1)?.id);
    expect(retried.body.review?.labels).toEqual([]);
    const accepted = await actOnReview(run.id, {
      action: 'accept-suggestion',
      clusterId: 0,
      suggestionId: cluster?.attempts.at(-1)?.id,
    });
    expect(accepted.status).toBe(200);
    expect(accepted.body.review?.labels.map((label) => label.name)).toEqual(['重试成功标签']);
  });
});
