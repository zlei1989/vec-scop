import { randomUUID } from 'node:crypto';
import {
  ClusterCoordinatesArtifactSchema,
  EffectiveLabelsResponseSchema,
  HdbscanAssignmentsArtifactSchema,
  LlmSuggestionSchema,
  REVIEW_SAMPLE_LIMIT,
  ReviewActionSchema,
  RunReviewViewSchema,
  type AuditAction,
  type AuditEvent,
  type ClusterReviewState,
  type ClusterReviewView,
  type EffectiveLabelAssignment,
  type LabelDefinition,
  type LabelDraft,
  type LlmRequestBody,
  type LlmSuggestion,
  type NoiseReviewRow,
  type ReviewAction,
  type ReviewSample,
  type ReviewState,
  type RunReviewView,
  type RunReviewState,
  LabelDraftSchema,
  type SampleHistoryEntry,
  type SampleReason,
  type SampleSet,
  type SuggestionAttempt,
  type SuggestionSample,
} from '@workbench/contracts';
import {
  buildViewText,
  getDataDir,
  readCacheArtifact,
  readReviewState,
  readRun,
  readSnapshot,
  writeReviewState,
  createEmptyReviewState,
  type BuiltViewText,
} from '@workbench/core';
import type {
  ClusterCoordinatesArtifact,
  HdbscanAssignmentsArtifact,
  RunRecord,
  Snapshot,
  SnapshotRecord,
} from '@workbench/contracts';
import { ServiceError } from './errors';
import { getLlmConnection, getLlmSettings } from './settings';

/**
 * 票 03 服务端复核编排：
 * - 读：懒生成每簇样本，组装带当前标签/样本/建议/审计的复核视图；
 * - 写：一个带判别联合的复核动作入口，全部落盘到 data/reviews/<snapshotId>.json；
 * - 标签体系、行级覆写、审计是数据集级（按快照）；簇绑定/样本/建议是运行级；
 * - LLM 建议永远只是草稿，接受/手工命名才写入簇绑定；最终标签由 override > cluster 解析。
 */

const nowIso = (): string => new Date().toISOString();
const PREVIEW_LENGTH = 180;

/** ---------- 运行 + 快照 + 聚类制品的读取上下文 ---------- */

interface ReviewContext {
  run: RunRecord;
  snapshot: Snapshot;
  clustering: HdbscanAssignmentsArtifact | null;
  coordinates: ClusterCoordinatesArtifact | null;
  recordsByLine: Map<number, SnapshotRecord>;
  probabilityByLine: Map<number, number>;
  coordinatesByLine: Map<number, number[]>;
  /** 非噪声簇 ID -> 成员行号（簇内按聚类制品顺序）。 */
  clusterMembers: Map<number, number[]>;
  clusterIds: number[];
  allLineNumbers: number[];
}

function loadContext(runId: string): ReviewContext {
  const run = readRun(runId);
  if (!run) throw new ServiceError('NOT_FOUND', `运行不存在：${runId}`);
  const snapshot = readSnapshot(run.snapshot.id);
  if (!snapshot) throw new ServiceError('NOT_FOUND', `数据快照不存在：${run.snapshot.id}`);

  let clustering: HdbscanAssignmentsArtifact | null = null;
  if (run.artifacts.clustering) {
    try {
      clustering = HdbscanAssignmentsArtifactSchema.parse(
        readCacheArtifact(run.artifacts.clustering.cacheKey, 'hdbscan-assignments'),
      );
    } catch {
      clustering = null;
    }
  }
  let coordinates: ClusterCoordinatesArtifact | null = null;
  if (run.artifacts.reduction) {
    try {
      coordinates = ClusterCoordinatesArtifactSchema.parse(
        readCacheArtifact(run.artifacts.reduction.cacheKey, 'cluster-coordinates'),
      );
    } catch {
      coordinates = null;
    }
  }

  const recordsByLine = new Map(snapshot.records.map((record) => [record.lineNumber, record]));
  const probabilityByLine = new Map<number, number>();
  const coordinatesByLine = new Map<number, number[]>();
  const clusterMembers = new Map<number, number[]>();
  const clusterIds: number[] = [];
  const allLineNumbers: number[] = [];
  if (clustering) {
    clustering.lineNumbers.forEach((lineNumber, index) => {
      allLineNumbers.push(lineNumber);
      probabilityByLine.set(lineNumber, clustering.probabilities[index] ?? 0);
      const label = clustering.labels[index] ?? -1;
      if (label >= 0) {
        const members = clusterMembers.get(label);
        if (members) members.push(lineNumber);
        else clusterMembers.set(label, [lineNumber]);
      }
    });
    clusterIds.push(...[...clusterMembers.keys()].sort((left, right) => left - right));
  }
  if (coordinates) {
    coordinates.lineNumbers.forEach((lineNumber, index) => {
      const row = coordinates.coordinates[index];
      if (row) coordinatesByLine.set(lineNumber, row);
    });
  }

  return {
    run,
    snapshot,
    clustering,
    coordinates,
    recordsByLine,
    probabilityByLine,
    coordinatesByLine,
    clusterMembers,
    clusterIds,
    allLineNumbers,
  };
}

function requireClustering(ctx: ReviewContext): HdbscanAssignmentsArtifact {
  if (!ctx.clustering) {
    throw new ServiceError(
      'CONFLICT',
      '运行尚未完成聚类（缺少 HDBSCAN 制品），暂时不能抽样或复核标签。请等待运行完成或先重试失败阶段。',
    );
  }
  return ctx.clustering;
}

function requireCluster(ctx: ReviewContext, clusterId: number): number[] {
  requireClustering(ctx);
  const members = ctx.clusterMembers.get(clusterId);
  if (!members) {
    throw new ServiceError('NOT_FOUND', `当前运行中不存在非噪声簇 ${clusterId}。`);
  }
  return members;
}

/** ---------- 文本与样本构造（与运行详情相同视角构造，只用于本簇样本） ---------- */

function buildSampleText(run: RunRecord, record: SnapshotRecord): string {
  const parts: string[] = [];
  for (const view of run.config.views) {
    if (view.weight <= 0) continue;
    const built: BuiltViewText = buildViewText(
      record,
      view.fields,
      run.config.model.maxCharsPerView,
    );
    if (built.text.length > 0 && !parts.includes(built.text)) parts.push(built.text);
  }
  return parts.join('\n\n');
}

function previewOf(text: string): string {
  const collapsed = text.replace(/\s+/g, ' ').trim();
  if (collapsed.length === 0) return '（空文本）';
  return collapsed.length > PREVIEW_LENGTH ? `${collapsed.slice(0, PREVIEW_LENGTH - 1)}…` : collapsed;
}

function meanDistance(values: number[][]): number[] | null {
  if (values.length === 0) return null;
  const dimension = values[0]?.length ?? 0;
  if (dimension === 0) return null;
  const centroid = new Array<number>(dimension).fill(0);
  for (const row of values) {
    if (row.length !== dimension) return null;
    for (let i = 0; i < dimension; i += 1) centroid[i] = centroid[i]! + row[i]!;
  }
  for (let i = 0; i < dimension; i += 1) centroid[i] = centroid[i]! / values.length;
  return centroid;
}

function distance(a: readonly number[], b: readonly number[]): number {
  if (a.length !== b.length) return Number.NaN;
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) sum += (a[i]! - b[i]!) ** 2;
  return Math.sqrt(sum);
}

function clusterDistances(ctx: ReviewContext, clusterId: number): Map<number, number | null> {
  const members = ctx.clusterMembers.get(clusterId) ?? [];
  const result = new Map<number, number | null>();
  const rows: number[][] = [];
  const linesWithCoords: number[] = [];
  for (const lineNumber of members) {
    const coordinate = ctx.coordinatesByLine.get(lineNumber);
    if (coordinate) {
      rows.push(coordinate);
      linesWithCoords.push(lineNumber);
    }
  }
  const centroid = meanDistance(rows);
  for (const lineNumber of members) {
    if (!centroid) {
      result.set(lineNumber, null);
      continue;
    }
    const coordinate = ctx.coordinatesByLine.get(lineNumber);
    result.set(lineNumber, coordinate ? distance(coordinate, centroid) : null);
  }
  return result;
}

/** ---------- 确定性抽样：随机 + 代表（高成员强度/靠中心）+ 差异（低成员强度/远离中心） ---------- */

function makeRng(seed: number): () => number {
  let state = (seed >>> 0) || 0x9e3779b9;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled<T>(items: readonly T[], rng: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const left = copy[i]!;
    copy[i] = copy[j]!;
    copy[j] = left;
  }
  return copy;
}

function selectedClusterLines(
  ctx: ReviewContext,
  clusterId: number,
  seed: number,
): Array<{ lineNumber: number; reasons: SampleReason[] }> {
  const members = [...(ctx.clusterMembers.get(clusterId) ?? [])];
  const target = Math.min(REVIEW_SAMPLE_LIMIT, members.length);
  if (target === 0) return [];
  const distances = clusterDistances(ctx, clusterId);
  const probability = (lineNumber: number): number => ctx.probabilityByLine.get(lineNumber) ?? 0;
  const distanceOf = (lineNumber: number): number | null => distances.get(lineNumber) ?? null;

  const representativeRank = [...members].sort((left, right) => {
    const byProbability = probability(right) - probability(left);
    if (byProbability !== 0) return byProbability;
    const dl = distanceOf(left);
    const dr = distanceOf(right);
    if (dl !== null && dr !== null && dl !== dr) return dl - dr;
    if (dl === null && dr !== null) return 1;
    if (dl !== null && dr === null) return -1;
    return left - right;
  });
  const diverseRank = [...members].sort((left, right) => {
    const dl = distanceOf(left);
    const dr = distanceOf(right);
    if (dl !== null && dr !== null && dl !== dr) return dr - dl;
    if (dl === null && dr !== null) return 1;
    if (dl !== null && dr === null) return -1;
    const byProbability = probability(left) - probability(right);
    if (byProbability !== 0) return byProbability;
    return left - right;
  });

  const representativeQuota =
    target >= 3 ? Math.max(1, Math.min(3, Math.floor(target * 0.3))) : Math.min(1, target);
  const diverseQuota = target >= 3 ? Math.max(1, Math.min(2, Math.floor(target * 0.2))) : 0;
  const picked = new Map<number, SampleReason[]>();
  let representativeCount = 0;
  for (const lineNumber of representativeRank) {
    if (representativeCount >= representativeQuota) break;
    if (picked.has(lineNumber)) continue;
    picked.set(lineNumber, ['representative']);
    representativeCount += 1;
  }
  let diverseCount = 0;
  for (const lineNumber of diverseRank) {
    if (diverseCount >= diverseQuota) break;
    if (picked.has(lineNumber)) continue;
    picked.set(lineNumber, ['diverse']);
    diverseCount += 1;
  }
  const randomOrder = shuffled(members, makeRng(seed ^ Math.imul(clusterId + 1, 0x9e3779b1)));
  for (const lineNumber of randomOrder) {
    if (picked.size >= target) break;
    if (!picked.has(lineNumber)) picked.set(lineNumber, ['random']);
  }
  for (const lineNumber of randomOrder) {
    if (picked.size >= target) break;
    if (!picked.has(lineNumber)) picked.set(lineNumber, ['random']);
  }
  return [...picked.entries()].map(([lineNumber, reasons]) => ({ lineNumber, reasons }));
}

function makeReviewSample(
  ctx: ReviewContext,
  clusterId: number,
  lineNumber: number,
  sampleNo: number,
  reasons: SampleReason[],
  distances: Map<number, number | null>,
): ReviewSample {
  const record = ctx.recordsByLine.get(lineNumber);
  const text = record ? buildSampleText(ctx.run, record) : '';
  return {
    sampleNo,
    lineNumber,
    preview: previewOf(text),
    text,
    probability: ctx.probabilityByLine.get(lineNumber) ?? 0,
    distanceToCentroid: distances.get(lineNumber) ?? null,
    reasons,
  };
}

function generatedSampleItems(
  ctx: ReviewContext,
  clusterId: number,
  seed: number,
): ReviewSample[] {
  const distances = clusterDistances(ctx, clusterId);
  return selectedClusterLines(ctx, clusterId, seed).map((picked, index) =>
    makeReviewSample(ctx, clusterId, picked.lineNumber, index + 1, picked.reasons, distances),
  );
}

function newSampleHistoryEntry(
  action: SampleHistoryEntry['action'],
  seed: number,
  lineNumbers: number[],
  note: string | null,
  detail: string | null,
  at: string,
): SampleHistoryEntry {
  return {
    id: `smh_${randomUUID()}`,
    at,
    action,
    seed,
    lineNumbers,
    note,
    detail,
  };
}

function freshSampleSet(
  ctx: ReviewContext,
  clusterId: number,
  seed: number,
  action: 'generate' | 'regenerate',
  note: string | null,
  previous: SampleSet | null,
): SampleSet {
  const at = nowIso();
  const items = generatedSampleItems(ctx, clusterId, seed);
  const history = previous ? [...previous.history] : [];
  history.push(
    newSampleHistoryEntry(
      action,
      seed,
      items.map((item) => item.lineNumber),
      note,
      null,
      at,
    ),
  );
  return {
    clusterId,
    seed,
    createdAt: previous?.createdAt ?? at,
    updatedAt: at,
    items,
    history,
  };
}

/** ---------- 审计与状态保存 ---------- */

interface AuditInput {
  snapshotId: string;
  runId: string | null;
  clusterId: number | null;
  lineNumber: number | null;
  action: AuditAction;
  labelId?: string | null;
  note?: string | null;
  summary: string;
  at: string;
}

function appendAudit(state: ReviewState, input: AuditInput): AuditEvent {
  const event: AuditEvent = {
    id: `aud_${randomUUID()}`,
    at: input.at,
    snapshotId: input.snapshotId,
    runId: input.runId,
    clusterId: input.clusterId,
    lineNumber: input.lineNumber,
    action: input.action,
    labelId: input.labelId ?? null,
    note: input.note ?? null,
    summary: input.summary,
  };
  state.audit.push(event);
  return event;
}

function normalizeNote(note: string | undefined | null): string | null {
  const trimmed = note?.trim() ?? '';
  return trimmed.length > 0 ? trimmed : null;
}

function persistState(state: ReviewState): void {
  state.revision += 1;
  state.updatedAt = new Date().toISOString();
  writeReviewState(state, getDataDir());
}

function readOrCreateState(ctx: ReviewContext): { state: ReviewState; created: boolean } {
  const existing = readReviewState(ctx.run.snapshot.id);
  if (existing) return { state: existing, created: false };
  return { state: createEmptyReviewState(ctx.run.snapshot.id), created: true };
}

function ensureRunReview(
  ctx: ReviewContext,
  state: ReviewState,
  now: string,
): boolean {
  const clustering = ctx.clustering;
  if (!clustering) return false;
  let changed = false;
  let runState: RunReviewState | undefined = state.runs[ctx.run.id];
  if (!runState) {
    runState = { runId: ctx.run.id, createdAt: now, updatedAt: now, clusters: {} };
    state.runs[ctx.run.id] = runState;
    changed = true;
  }
  for (const clusterId of ctx.clusterIds) {
    const key = String(clusterId);
    let cluster: ClusterReviewState | undefined = runState.clusters[key];
    if (!cluster) {
      cluster = {
        clusterId,
        labelId: null,
        acceptedAt: null,
        acceptedSource: null,
        samples: null,
        attempts: [],
        activeSuggestionId: null,
      };
      runState.clusters[key] = cluster;
      changed = true;
    }
    if (!cluster.samples) {
      const sampleSet = freshSampleSet(
        ctx,
        clusterId,
        ctx.run.config.seed,
        'generate',
        null,
        null,
      );
      cluster.samples = sampleSet;
      runState.updatedAt = now;
      appendAudit(state, {
        snapshotId: ctx.run.snapshot.id,
        runId: ctx.run.id,
        clusterId,
        lineNumber: null,
        action: 'samples-generated',
        note: null,
        summary: `簇 ${clusterId} 懒生成 ${sampleSet.items.length} 条样本（种子 ${sampleSet.seed}）`,
        at: now,
      });
      changed = true;
    }
  }
  return changed;
}

function clusterStateOf(runState: RunReviewState | undefined, clusterId: number): ClusterReviewState | null {
  return runState?.clusters[String(clusterId)] ?? null;
}

/** ---------- LLM 结构化建议：提示词、请求构造与严格解析 ---------- */

const SUGGESTION_SYSTEM_PROMPT = [
  '你是 JSONL 分类工作台的聚类标签命名助手。用户会给出同一候选簇中最多 10 条样本，每条包含 sampleNo（样本编号）与 text（样本内容）。',
  '请只依据这些样本给出一个简洁、可复核的标签建议。只输出一个合法的 JSON 对象，不要输出 Markdown 代码块、解释或任何额外文字。',
  'JSON 必须严格包含且只包含以下字段：',
  '{',
  '  "name": "标签名（简短名称）",',
  '  "definition": "标签定义",',
  '  "includeWhen": ["包含条件，至少 1 条"],',
  '  "excludeWhen": ["排除条件，至少 1 条"],',
  '  "confidence": "high | medium | low",',
  '  "possibleMixed": false,',
  '  "basedOnSamples": [1, 2]',
  '}',
  '要求：',
  '- name 1–80 字；definition 1–1000 字；includeWhen/excludeWhen 各 1–10 条（每条 1–300 字）。',
  '- confidence 表示置信程度，只能是 high、medium、low 之一；possibleMixed 是布尔值，表示是否可能混合，样本看起来涉及多个主题时为 true。',
  '- basedOnSamples 是所依据的样本编号（sampleNo）数组，至少 1 个、不重复且必须存在于本次样本中。',
  '- 不要输出未列出的字段；不要编造样本中没有依据的信息。',
].join('\n');

/** 预览与真实请求共用同一构造函数，保证发送前看到的内容就是实际发送的内容。 */
function buildSuggestionRequest(
  model: string,
  samples: ReadonlyArray<{ sampleNo: number; text: string }>,
): LlmRequestBody {
  const payload = samples.map((sample) => ({ sampleNo: sample.sampleNo, text: sample.text }));
  return {
    model,
    messages: [
      { role: 'system', content: SUGGESTION_SYSTEM_PROMPT },
      {
        role: 'user',
        content: [
          `以下是来自同一候选簇的 ${payload.length} 条样本（sampleNo 为样本编号，text 为样本内容）：`,
          JSON.stringify({ samples: payload }, null, 2),
          '请只依据这些样本，按系统要求输出一个 JSON 对象。',
        ].join('\n'),
      },
    ],
    temperature: 0.2,
    stream: false,
  };
}

function chatCompletionsUrl(baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, '');
  if (/\/chat\/completions$/i.test(trimmed)) return trimmed;
  return `${trimmed}/chat/completions`;
}

function stripCodeFence(content: string): string {
  const trimmed = content.trim();
  if (!trimmed.startsWith('```') || !trimmed.endsWith('```')) return trimmed;
  const firstLineEnd = trimmed.indexOf('\n');
  if (firstLineEnd < 0) return trimmed;
  return trimmed.slice(firstLineEnd + 1, trimmed.length - 3).trim();
}

function parseSuggestionContent(content: string, validSampleNos: Set<number>): LlmSuggestion {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stripCodeFence(content));
  } catch (error) {
    throw new Error(
      `无法解析大模型返回的 JSON：${error instanceof Error ? error.message : String(error)}`,
    );
  }
  const result = LlmSuggestionSchema.safeParse(parsed);
  if (!result.success) {
    const issue = result.error.issues[0];
    const where = issue && issue.path.length > 0 ? `（${issue.path.join('.')}）` : '';
    throw new Error(`大模型 suggestion 结构化校验失败${where}：${issue?.message ?? '格式错误'}`);
  }
  const suggestion = result.data;
  if (new Set(suggestion.basedOnSamples).size !== suggestion.basedOnSamples.length) {
    throw new Error('大模型 suggestion 校验失败：basedOnSamples 中的样本编号不能重复。');
  }
  const unknownSamples = suggestion.basedOnSamples.filter(
    (sampleNo) => !validSampleNos.has(sampleNo),
  );
  if (unknownSamples.length > 0) {
    throw new Error(
      `大模型 suggestion 校验失败：basedOnSamples 引用了本次样本中不存在的样本编号 ${unknownSamples.join(', ')}。`,
    );
  }
  return suggestion;
}

function extractAssistantContent(envelope: unknown): string {
  const choices = (envelope as { choices?: unknown } | null)?.choices;
  if (!Array.isArray(choices) || choices.length === 0) {
    throw new Error('大模型响应不符合聊天补全协议：缺少 choices。');
  }
  const first = choices[0] as { message?: { content?: unknown } } | null;
  const content = first?.message?.content;
  if (typeof content !== 'string') {
    throw new Error(
      '大模型响应不符合聊天补全协议：缺少 choices[0].message.content 文本。',
    );
  }
  return content;
}

async function postChatCompletion(
  connection: { baseUrl: string; model: string; apiKey: string },
  request: LlmRequestBody,
): Promise<string> {
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    accept: 'application/json',
  };
  if (connection.apiKey.length > 0) headers.authorization = `Bearer ${connection.apiKey}`;
  let response: Response;
  try {
    response = await fetch(chatCompletionsUrl(connection.baseUrl), {
      method: 'POST',
      headers,
      body: JSON.stringify(request),
      signal: AbortSignal.timeout(60_000),
    });
  } catch (error) {
    throw new Error(
      `无法连接大语言模型服务：${error instanceof Error ? error.message : String(error)}`,
    );
  }
  let text: string;
  try {
    text = await response.text();
  } catch (error) {
    throw new Error(
      `读取大语言模型响应失败：${error instanceof Error ? error.message : String(error)}`,
    );
  }
  if (!response.ok) {
    const snippet = text.replace(/\s+/g, ' ').trim().slice(0, 300);
    throw new Error(`大模型服务返回 HTTP ${response.status}${snippet ? `：${snippet}` : ''}`);
  }
  return text;
}

/** ---------- 浏览器视图 ---------- */

function buildClusterView(
  cluster: ClusterReviewState,
): ClusterReviewView {
  let pendingRequest: LlmRequestBody | null = null;
  let pendingUnavailableReason: string | null = null;
  if (!cluster.samples || cluster.samples.items.length === 0) {
    pendingUnavailableReason = '该簇尚无可用样本。';
  } else {
    const connection = getLlmConnection();
    if (!connection) {
      pendingUnavailableReason =
        '尚未配置大语言模型，请到设置页配置；也可以直接使用下方的人工命名。';
    } else {
      pendingRequest = buildSuggestionRequest(connection.model, cluster.samples.items);
    }
  }
  return {
    ...cluster,
    pendingRequest,
    pendingUnavailableReason,
  };
}

function buildNoiseRows(
  ctx: ReviewContext,
  state: ReviewState,
): NoiseReviewRow[] {
  const clustering = ctx.clustering;
  if (!clustering) return [];
  const labelName = new Map(state.labels.map((label) => [label.id, label.name]));
  const overrides = new Map(state.rowOverrides.map((override) => [override.lineNumber, override]));
  const rows: Array<{ row: NoiseReviewRow; probability: number }> = [];
  clustering.lineNumbers.forEach((lineNumber, index) => {
    if (clustering.labels[index] !== -1) return;
    const override = overrides.get(lineNumber);
    const effectiveLabelId = override ? override.labelId : null;
    const record = ctx.recordsByLine.get(lineNumber);
    rows.push({
      probability: clustering.probabilities[index] ?? 0,
      row: {
        lineNumber,
        preview: record ? previewOf(buildSampleText(ctx.run, record)) : '（数据快照缺少该行）',
        probability: clustering.probabilities[index] ?? 0,
        overridden: Boolean(override),
        effectiveLabelId,
        effectiveLabelName: effectiveLabelId ? labelName.get(effectiveLabelId) ?? null : null,
      },
    });
  });
  rows.sort((left, right) => right.probability - left.probability || left.row.lineNumber - right.row.lineNumber);
  return rows.map((item) => item.row);
}

function buildReviewView(ctx: ReviewContext, state: ReviewState): RunReviewView {
  const runState = state.runs[ctx.run.id];
  const clusters: ClusterReviewView[] = [];
  if (ctx.clustering) {
    for (const clusterId of ctx.clusterIds) {
      const cluster = clusterStateOf(runState, clusterId);
      if (!cluster) continue;
      clusters.push(buildClusterView(cluster));
    }
  }
  const llm = getLlmSettings();
  const view: RunReviewView = {
    runId: ctx.run.id,
    snapshotId: ctx.run.snapshot.id,
    revision: state.revision,
    labels: state.labels,
    clusters,
    overrides: [...state.rowOverrides].sort((left, right) => left.lineNumber - right.lineNumber),
    noise: buildNoiseRows(ctx, state),
    llm: {
      configured: llm.configured,
      baseUrl: llm.baseUrl,
      model: llm.model,
      apiKeyConfigured: llm.apiKeyConfigured,
    },
    audit: [...state.audit].reverse(),
  };
  return RunReviewViewSchema.parse(view);
}

export function getRunReview(runId: string): RunReviewView {
  const ctx = loadContext(runId);
  const { state } = readOrCreateState(ctx);
  const now = nowIso();
  const changed = ensureRunReview(ctx, state, now);
  if (changed) persistState(state);
  return buildReviewView(ctx, state);
}

export function getRunAudit(runId: string) {
  const ctx = loadContext(runId);
  const { state } = readOrCreateState(ctx);
  return {
    snapshotId: ctx.run.snapshot.id,
    events: [...state.audit].reverse(),
  };
}

/** ---------- 最终标签解析（04/05 复用；override 优先于已接受簇标签，噪声不自动得到标签） ---------- */

export function getEffectiveLabels(runId: string): EffectiveLabelAssignment[] {
  const ctx = loadContext(runId);
  const clustering = requireClustering(ctx);
  const { state } = readOrCreateState(ctx);
  const labelById = new Map(state.labels.map((label) => [label.id, label]));
  const overrides = new Map(state.rowOverrides.map((override) => [override.lineNumber, override]));
  const runState = state.runs[runId];
  const assignments: EffectiveLabelAssignment[] = clustering.lineNumbers.map((lineNumber, index) => {
    const clusterId = clustering.labels[index] ?? -1;
    const override = overrides.get(lineNumber);
    if (override) {
      const label = override.labelId ? labelById.get(override.labelId) : null;
      return {
        lineNumber,
        clusterId,
        labelId: label?.id ?? null,
        labelName: label?.name ?? null,
        source: 'override' as const,
        overridden: true,
        explicitlyUnclassified: override.labelId === null,
      };
    }
    if (clusterId >= 0) {
      const cluster = clusterStateOf(runState, clusterId);
      const label = cluster?.labelId ? labelById.get(cluster.labelId) : null;
      if (label) {
        return {
          lineNumber,
          clusterId,
          labelId: label.id,
          labelName: label.name,
          source: 'cluster' as const,
          overridden: false,
          explicitlyUnclassified: false,
        };
      }
    }
    return {
      lineNumber,
      clusterId,
      labelId: null,
      labelName: null,
      source: 'none' as const,
      overridden: false,
      explicitlyUnclassified: false,
    };
  });
  const response = EffectiveLabelsResponseSchema.parse({ runId, assignments });
  return response.assignments;
}

/** ---------- 复核动作 ---------- */

function nextSeed(current: number): number {
  return current >= 2_147_483_647 ? 0 : current + 1;
}

function clipped(text: string, length: number): string {
  return text.length > length ? `${text.slice(0, length - 1)}…` : text;
}

/**
 * 服务端调用已配置的聊天补全端点。成功或失败都落一条 SuggestionAttempt：
 * - 失败不抛出 HTTP 错误（除未配置/无样本外），复核视图直接显示失败状态、可重试；
 * - 成功仅设为 draft，不会产生标签，直到人工接受。
 */
async function requestSuggestionAction(
  ctx: ReviewContext,
  state: ReviewState,
  runState: RunReviewState,
  cluster: ClusterReviewState,
): Promise<void> {
  const connection = getLlmConnection();
  if (!connection) {
    throw new ServiceError(
      'CONFLICT',
      '尚未配置大语言模型，无法请求建议。请先到设置页配置兼容聊天补全的服务；也可以直接人工命名并接受标签。',
    );
  }
  const sampleSet = cluster.samples;
  if (!sampleSet || sampleSet.items.length === 0) {
    throw new ServiceError('CONFLICT', '该簇尚无可用样本，无法请求大语言模型建议。');
  }
  const request = buildSuggestionRequest(connection.model, sampleSet.items);
  const requestSamples: SuggestionSample[] = sampleSet.items.map((item) => ({
    sampleNo: item.sampleNo,
    lineNumber: item.lineNumber,
    text: item.text,
  }));
  const at = nowIso();
  appendAudit(state, {
    snapshotId: ctx.run.snapshot.id,
    runId: ctx.run.id,
    clusterId: cluster.clusterId,
    lineNumber: null,
    action: 'suggestion-requested',
    labelId: null,
    note: null,
    summary: `请求簇 ${cluster.clusterId} 的 LLM 建议（模型 ${connection.model}，${requestSamples.length} 条样本）`,
    at,
  });

  let status: 'succeeded' | 'failed' = 'failed';
  let suggestion: LlmSuggestion | null = null;
  let rawContent: string | null = null;
  let error: string | null = null;
  try {
    const responseText = await postChatCompletion(connection, request);
    let envelope: unknown;
    try {
      envelope = JSON.parse(responseText);
    } catch {
      throw new Error('大模型响应不是合法 JSON（聊天补全协议解析失败）。');
    }
    const content = extractAssistantContent(envelope);
    rawContent = clipped(content, 20_000);
    suggestion = parseSuggestionContent(
      content,
      new Set(requestSamples.map((sample) => sample.sampleNo)),
    );
    status = 'succeeded';
  } catch (caught) {
    error = caught instanceof Error ? caught.message : String(caught);
  }

  const attempt: SuggestionAttempt = {
    id: `sug_${randomUUID()}`,
    clusterId: cluster.clusterId,
    createdAt: nowIso(),
    provider: { baseUrl: connection.baseUrl, model: connection.model },
    request,
    samples: requestSamples,
    status,
    suggestion: status === 'succeeded' ? suggestion : null,
    rawContent,
    error,
    reviewStatus: status === 'succeeded' ? 'draft' : null,
    acceptedLabelId: null,
    note: null,
  };

  if (status === 'succeeded' && suggestion) {
    supersedeActiveDraft(cluster);
    cluster.attempts.push(attempt);
    cluster.activeSuggestionId = attempt.id;
    runState.updatedAt = at;
    appendAudit(state, {
      snapshotId: ctx.run.snapshot.id,
      runId: ctx.run.id,
      clusterId: cluster.clusterId,
      lineNumber: null,
      action: 'suggestion-succeeded',
      labelId: null,
      note: null,
      summary: `簇 ${cluster.clusterId} 的 LLM 建议成功：标签「${suggestion.name}」${
        suggestion.possibleMixed ? '（可能混合）' : ''
      }；仍为草稿，等待人工复核`,
      at,
    });
  } else {
    cluster.attempts.push(attempt);
    runState.updatedAt = at;
    appendAudit(state, {
      snapshotId: ctx.run.snapshot.id,
      runId: ctx.run.id,
      clusterId: cluster.clusterId,
      lineNumber: null,
      action: 'suggestion-failed',
      labelId: null,
      note: null,
      summary: `簇 ${cluster.clusterId} 的 LLM 建议失败：${clipped(error ?? '未知错误', 200)}`,
      at,
    });
  }
}

const ACCEPT_SOURCE_TEXT: Record<NonNullable<ClusterReviewState['acceptedSource']>, string> = {
  suggestion: '接受 LLM 建议',
  'existing-label': '使用已有标签',
  'manual-label': '手工命名',
};

function normalizeLabelName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

function sameStringList(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

interface LabelUpsertResult {
  label: LabelDefinition;
  created: boolean;
  updated: boolean;
}

/**
 * 按规范化名称 upsert 标签体系：
 * - 没有同名标签 → 新建并写 label-created；
 * - 有同名标签且 applyDraftFields → 用草稿字段更新定义/条件（写 label-updated）；
 * - 有同名标签且 !applyDraftFields → 原样复用（不悄悄改写已有标签定义）。
 * 这样多个簇可指向同一个标签，也不会把同名标签拆成两个。
 */
function upsertLabel(
  ctx: ReviewContext,
  state: ReviewState,
  draft: LabelDraft,
  at: string,
  note: string | null,
  applyDraftFields: boolean,
): LabelUpsertResult {
  const existing = state.labels.find(
    (label) => normalizeLabelName(label.name) === normalizeLabelName(draft.name),
  );
  if (!existing) {
    const label: LabelDefinition = {
      id: `label_${randomUUID()}`,
      name: draft.name,
      definition: draft.definition,
      includeWhen: [...draft.includeWhen],
      excludeWhen: [...draft.excludeWhen],
      createdAt: at,
      updatedAt: at,
    };
    state.labels.push(label);
    appendAudit(state, {
      snapshotId: ctx.run.snapshot.id,
      runId: ctx.run.id,
      clusterId: null,
      lineNumber: null,
      action: 'label-created',
      labelId: label.id,
      note,
      summary: `创建标签「${label.name}」`,
      at,
    });
    return { label, created: true, updated: false };
  }
  if (!applyDraftFields) return { label: existing, created: false, updated: false };
  const changed =
    existing.name !== draft.name ||
    existing.definition !== draft.definition ||
    !sameStringList(existing.includeWhen, draft.includeWhen) ||
    !sameStringList(existing.excludeWhen, draft.excludeWhen);
  if (changed) {
    existing.name = draft.name;
    existing.definition = draft.definition;
    existing.includeWhen = [...draft.includeWhen];
    existing.excludeWhen = [...draft.excludeWhen];
    existing.updatedAt = at;
    appendAudit(state, {
      snapshotId: ctx.run.snapshot.id,
      runId: ctx.run.id,
      clusterId: null,
      lineNumber: null,
      action: 'label-updated',
      labelId: existing.id,
      note,
      summary: `更新标签「${existing.name}」的定义/条件`,
      at,
    });
  }
  return { label: existing, created: false, updated: changed };
}

function bindClusterLabel(
  ctx: ReviewContext,
  state: ReviewState,
  runState: RunReviewState,
  cluster: ClusterReviewState,
  label: LabelDefinition,
  source: NonNullable<ClusterReviewState['acceptedSource']>,
  note: string | null,
  at: string,
  summaryPrefix: string,
): void {
  supersedeActiveDraft(cluster);
  cluster.labelId = label.id;
  cluster.acceptedAt = at;
  cluster.acceptedSource = source;
  runState.updatedAt = at;
  appendAudit(state, {
    snapshotId: ctx.run.snapshot.id,
    runId: ctx.run.id,
    clusterId: cluster.clusterId,
    lineNumber: null,
    action: 'cluster-label-accepted',
    labelId: label.id,
    note,
    summary: `${summaryPrefix}：簇 ${cluster.clusterId} 绑定标签「${label.name}」（${ACCEPT_SOURCE_TEXT[source]}）`,
    at,
  });
}

function rejectSuggestionAction(
  ctx: ReviewContext,
  state: ReviewState,
  runState: RunReviewState,
  cluster: ClusterReviewState,
  action: { suggestionId: string; note?: string },
): void {
  const attempt = cluster.attempts.find((candidate) => candidate.id === action.suggestionId);
  if (!attempt) {
    throw new ServiceError('NOT_FOUND', `该簇中没有建议 ${action.suggestionId}。`);
  }
  if (
    attempt.reviewStatus !== 'draft' ||
    cluster.activeSuggestionId !== attempt.id ||
    attempt.status !== 'succeeded'
  ) {
    throw new ServiceError('CONFLICT', '该建议不是当前待复核的草稿，可能已被接受、拒绝或替换。');
  }
  const at = nowIso();
  const note = normalizeNote(action.note);
  attempt.reviewStatus = 'rejected';
  attempt.note = note;
  cluster.activeSuggestionId = null;
  runState.updatedAt = at;
  appendAudit(state, {
    snapshotId: ctx.run.snapshot.id,
    runId: ctx.run.id,
    clusterId: cluster.clusterId,
    lineNumber: null,
    action: 'suggestion-rejected',
    labelId: null,
    note,
    summary: `拒绝簇 ${cluster.clusterId} 的 LLM 建议${attempt.suggestion ? `「${attempt.suggestion.name}」` : ''}`,
    at,
  });
}

function acceptSuggestionAction(
  ctx: ReviewContext,
  state: ReviewState,
  runState: RunReviewState,
  cluster: ClusterReviewState,
  action: { suggestionId: string; edits?: LabelDraft; note?: string },
): void {
  const attempt = cluster.attempts.find((candidate) => candidate.id === action.suggestionId);
  if (!attempt) {
    throw new ServiceError('NOT_FOUND', `该簇中没有建议 ${action.suggestionId}。`);
  }
  if (
    attempt.reviewStatus !== 'draft' ||
    cluster.activeSuggestionId !== attempt.id ||
    attempt.status !== 'succeeded' ||
    !attempt.suggestion
  ) {
    throw new ServiceError('CONFLICT', '该建议不是当前待复核的草稿，可能已被接受、拒绝或替换。');
  }
  const at = nowIso();
  const note = normalizeNote(action.note);
  const suggestion = attempt.suggestion;
  let draft: LabelDraft;
  if (action.edits) {
    draft = LabelDraftSchema.parse(action.edits);
  } else {
    draft = {
      name: suggestion.name,
      definition: suggestion.definition,
      includeWhen: [...suggestion.includeWhen],
      excludeWhen: [...suggestion.excludeWhen],
    };
  }
  const { label } = upsertLabel(ctx, state, draft, at, note, Boolean(action.edits));
  attempt.reviewStatus = 'accepted';
  attempt.acceptedLabelId = label.id;
  attempt.note = note;
  cluster.activeSuggestionId = null;
  bindClusterLabel(
    ctx,
    state,
    runState,
    cluster,
    label,
    'suggestion',
    note,
    at,
    action.edits ? '编辑建议后接受' : '接受 LLM 建议',
  );
}

function bindExistingLabelAction(
  ctx: ReviewContext,
  state: ReviewState,
  runState: RunReviewState,
  cluster: ClusterReviewState,
  action: { labelId: string; note?: string },
): void {
  const label = state.labels.find((candidate) => candidate.id === action.labelId);
  if (!label) {
    throw new ServiceError('NOT_FOUND', `标签不存在：${action.labelId}`);
  }
  const at = nowIso();
  bindClusterLabel(
    ctx,
    state,
    runState,
    cluster,
    label,
    'existing-label',
    normalizeNote(action.note),
    at,
    '使用已有标签',
  );
}

function createLabelAndAcceptAction(
  ctx: ReviewContext,
  state: ReviewState,
  runState: RunReviewState,
  cluster: ClusterReviewState,
  action: { label: LabelDraft; note?: string },
): void {
  const at = nowIso();
  const note = normalizeNote(action.note);
  const { label } = upsertLabel(ctx, state, action.label, at, note, true);
  bindClusterLabel(
    ctx,
    state,
    runState,
    cluster,
    label,
    'manual-label',
    note,
    at,
    '手工命名并接受',
  );
}

function lineRecordCluster(ctx: ReviewContext, lineNumber: number): number | null {
  const index = ctx.allLineNumbers.indexOf(lineNumber);
  if (index < 0) {
    throw new ServiceError('NOT_FOUND', `当前运行中没有来源行 ${lineNumber}。`);
  }
  const clusterId = ctx.clustering?.labels[index] ?? -1;
  return clusterId >= 0 ? clusterId : null;
}

function overrideRowAction(
  ctx: ReviewContext,
  state: ReviewState,
  action: { lineNumber: number; labelId: string | null; note?: string },
): void {
  const clusterId = lineRecordCluster(ctx, action.lineNumber);
  let label: LabelDefinition | undefined;
  if (action.labelId !== null) {
    label = state.labels.find((candidate) => candidate.id === action.labelId);
    if (!label) {
      throw new ServiceError('NOT_FOUND', `标签不存在：${action.labelId}`);
    }
  }
  const at = nowIso();
  const note = normalizeNote(action.note);
  const existing = state.rowOverrides.find((override) => override.lineNumber === action.lineNumber);
  if (existing) {
    existing.labelId = action.labelId;
    existing.note = note;
    existing.updatedAt = at;
  } else {
    state.rowOverrides.push({
      lineNumber: action.lineNumber,
      labelId: action.labelId,
      note,
      createdAt: at,
      updatedAt: at,
    });
  }
  state.rowOverrides.sort((left, right) => left.lineNumber - right.lineNumber);
  appendAudit(state, {
    snapshotId: ctx.run.snapshot.id,
    runId: ctx.run.id,
    clusterId,
    lineNumber: action.lineNumber,
    action: 'row-override-set',
    labelId: label?.id ?? null,
    note,
    summary: label
      ? `行 ${action.lineNumber} 覆写为标签「${label.name}」`
      : `行 ${action.lineNumber} 显式标为未归类`,
    at,
  });
}

function clearRowOverrideAction(
  ctx: ReviewContext,
  state: ReviewState,
  action: { lineNumber: number; note?: string },
): void {
  const clusterId = lineRecordCluster(ctx, action.lineNumber);
  const index = state.rowOverrides.findIndex(
    (override) => override.lineNumber === action.lineNumber,
  );
  if (index < 0) {
    throw new ServiceError('VALIDATION', `行 ${action.lineNumber} 当前没有覆写。`);
  }
  const previous = state.rowOverrides[index]!;
  state.rowOverrides.splice(index, 1);
  const at = nowIso();
  appendAudit(state, {
    snapshotId: ctx.run.snapshot.id,
    runId: ctx.run.id,
    clusterId,
    lineNumber: action.lineNumber,
    action: 'row-override-cleared',
    labelId: previous.labelId,
    note: normalizeNote(action.note),
    summary: `清除行 ${action.lineNumber} 的人工覆写`,
    at,
  });
}

function supersedeActiveDraft(cluster: ClusterReviewState): void {
  if (!cluster.activeSuggestionId) return;
  const attempt = cluster.attempts.find((candidate) => candidate.id === cluster.activeSuggestionId);
  if (attempt && attempt.reviewStatus === 'draft') {
    attempt.reviewStatus = 'superseded';
  }
  cluster.activeSuggestionId = null;
}

function replaceSampleAction(
  ctx: ReviewContext,
  state: ReviewState,
  runState: RunReviewState,
  cluster: ClusterReviewState,
  action: { removeLineNumber: number; addLineNumber?: number; note?: string },
  clusterId: number,
): void {
  const sampleSet = cluster.samples;
  if (!sampleSet) throw new ServiceError('CONFLICT', '该簇尚未生成样本。');
  if (sampleSet.items.length === 0) {
    throw new ServiceError('VALIDATION', '该簇当前没有样本可调整。');
  }
  const removeIndex = sampleSet.items.findIndex(
    (item) => item.lineNumber === action.removeLineNumber,
  );
  if (removeIndex < 0) {
    throw new ServiceError(
      'VALIDATION',
      `行 ${action.removeLineNumber} 不在当前簇 ${clusterId} 的样本中，无法移除。`,
    );
  }
  const addLineNumber = action.addLineNumber;
  if (addLineNumber !== undefined) {
    const members = ctx.clusterMembers.get(clusterId) ?? [];
    if (!members.includes(addLineNumber)) {
      throw new ServiceError('VALIDATION', `行 ${addLineNumber} 不属于簇 ${clusterId}，不能加入该簇样本。`);
    }
    if (sampleSet.items.some((item) => item.lineNumber === addLineNumber)) {
      throw new ServiceError('VALIDATION', `行 ${addLineNumber} 已在当前样本中，无需重复加入。`);
    }
  }
  const at = nowIso();
  const distances = clusterDistances(ctx, clusterId);
  const remaining = sampleSet.items.filter((_, index) => index !== removeIndex);
  const nextItems: ReviewSample[] = remaining.map((item) => ({ ...item }));
  if (addLineNumber !== undefined) {
    nextItems.push(
      makeReviewSample(ctx, clusterId, addLineNumber, nextItems.length + 1, ['manual'], distances),
    );
  }
  const renumbered = nextItems.map((item, index) => ({ ...item, sampleNo: index + 1 }));
  if (renumbered.length > REVIEW_SAMPLE_LIMIT) {
    throw new ServiceError('VALIDATION', `每簇样本最多 ${REVIEW_SAMPLE_LIMIT} 条。`);
  }
  const detail =
    addLineNumber !== undefined
      ? `移出行 ${action.removeLineNumber}，加入行 ${addLineNumber}`
      : `移出行 ${action.removeLineNumber}`;
  const note = normalizeNote(action.note);
  sampleSet.items = renumbered;
  sampleSet.updatedAt = at;
  sampleSet.history.push(
    newSampleHistoryEntry(
      'replace',
      sampleSet.seed,
      renumbered.map((item) => item.lineNumber),
      note,
      detail,
      at,
    ),
  );
  cluster.samples = { ...sampleSet };
  runState.updatedAt = at;
  supersedeActiveDraft(cluster);
  appendAudit(state, {
    snapshotId: ctx.run.snapshot.id,
    runId: ctx.run.id,
    clusterId,
    lineNumber: addLineNumber ?? action.removeLineNumber,
    action: 'sample-replaced',
    note,
    summary: `簇 ${clusterId} 样本调整：${detail}（现有 ${renumbered.length} 条）`,
    at,
  });
}

function regenerateSamplesAction(
  ctx: ReviewContext,
  state: ReviewState,
  runState: RunReviewState,
  cluster: ClusterReviewState,
  clusterId: number,
  action: { seed?: number; note?: string },
): void {
  if (!cluster.samples) throw new ServiceError('CONFLICT', '该簇尚未生成样本。');
  const at = nowIso();
  const seed = action.seed ?? nextSeed(cluster.samples.seed);
  const note = normalizeNote(action.note);
  const next = freshSampleSet(ctx, clusterId, seed, 'regenerate', note, cluster.samples);
  cluster.samples = next;
  supersedeActiveDraft(cluster);
  runState.updatedAt = at;
  appendAudit(state, {
    snapshotId: ctx.run.snapshot.id,
    runId: ctx.run.id,
    clusterId,
    lineNumber: null,
    action: 'samples-regenerated',
    note,
    summary: `簇 ${clusterId} 重新生成 ${next.items.length} 条样本（种子 ${seed}）`,
    at,
  });
}

export async function applyReviewAction(
  runId: string,
  input: ReviewAction | unknown,
): Promise<RunReviewView> {
  const action = ReviewActionSchema.parse(input);
  const ctx = loadContext(runId);
  const { state } = readOrCreateState(ctx);
  const now = nowIso();
  ensureRunReview(ctx, state, now);
  const runState = state.runs[runId];
  if (!runState) {
    requireClustering(ctx);
    throw new ServiceError('INTERNAL', '无法初始化该运行的复核状态。');
  }

  let changed = false;
  switch (action.action) {
    case 'regenerate-samples': {
      requireCluster(ctx, action.clusterId);
      const cluster = clusterStateOf(runState, action.clusterId);
      if (!cluster) throw new ServiceError('NOT_FOUND', `当前运行中不存在非噪声簇 ${action.clusterId}。`);
      regenerateSamplesAction(ctx, state, runState, cluster, action.clusterId, action);
      changed = true;
      break;
    }
    case 'replace-sample': {
      requireCluster(ctx, action.clusterId);
      const cluster = clusterStateOf(runState, action.clusterId);
      if (!cluster) throw new ServiceError('NOT_FOUND', `当前运行中不存在非噪声簇 ${action.clusterId}。`);
      replaceSampleAction(ctx, state, runState, cluster, action, action.clusterId);
      changed = true;
      break;
    }
    case 'accept-suggestion': {
      requireCluster(ctx, action.clusterId);
      const cluster = clusterStateOf(runState, action.clusterId);
      if (!cluster) throw new ServiceError('NOT_FOUND', `当前运行中不存在非噪声簇 ${action.clusterId}。`);
      acceptSuggestionAction(ctx, state, runState, cluster, action);
      changed = true;
      break;
    }
    case 'reject-suggestion': {
      requireCluster(ctx, action.clusterId);
      const cluster = clusterStateOf(runState, action.clusterId);
      if (!cluster) throw new ServiceError('NOT_FOUND', `当前运行中不存在非噪声簇 ${action.clusterId}。`);
      rejectSuggestionAction(ctx, state, runState, cluster, action);
      changed = true;
      break;
    }
    case 'bind-label': {
      requireCluster(ctx, action.clusterId);
      const cluster = clusterStateOf(runState, action.clusterId);
      if (!cluster) throw new ServiceError('NOT_FOUND', `当前运行中不存在非噪声簇 ${action.clusterId}。`);
      bindExistingLabelAction(ctx, state, runState, cluster, action);
      changed = true;
      break;
    }
    case 'create-label': {
      requireCluster(ctx, action.clusterId);
      const cluster = clusterStateOf(runState, action.clusterId);
      if (!cluster) throw new ServiceError('NOT_FOUND', `当前运行中不存在非噪声簇 ${action.clusterId}。`);
      createLabelAndAcceptAction(ctx, state, runState, cluster, action);
      changed = true;
      break;
    }
    case 'override-row': {
      requireClustering(ctx);
      overrideRowAction(ctx, state, action);
      changed = true;
      break;
    }
    case 'clear-row-override': {
      requireClustering(ctx);
      clearRowOverrideAction(ctx, state, action);
      changed = true;
      break;
    }
    case 'request-suggestion': {
      requireCluster(ctx, action.clusterId);
      const cluster = clusterStateOf(runState, action.clusterId);
      if (!cluster) {
        throw new ServiceError('NOT_FOUND', `当前运行中不存在非噪声簇 ${action.clusterId}。`);
      }
      await requestSuggestionAction(ctx, state, runState, cluster);
      changed = true;
      break;
    }
    default:
      throw new ServiceError('VALIDATION', '不支持的复核动作。');
  }

  if (changed) persistState(state);
  return getRunReview(runId);
}
