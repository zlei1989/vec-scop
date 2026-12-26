import { randomUUID } from 'node:crypto';
import {
  ClusterCoordinatesArtifactSchema,
  CombinedEmbeddingsArtifactSchema,
  EffectiveLabelsResponseSchema,
  HdbscanAssignmentsArtifactSchema,
  LlmSuggestionSchema,
  ProtectionReportSchema,
  PublishGateSchema,
  REVIEW_SAMPLE_LIMIT,
  ReviewActionSchema,
  RunReviewViewSchema,
  SPLIT_METHOD,
  SplitPreviewRequestSchema,
  SplitPreviewSchema,
  type AuditAction,
  type AuditEvent,
  type ClusterReviewState,
  type ClusterReviewView,
  type CombinedEmbeddingsArtifact,
  type EffectiveLabelAssignment,
  type LabelDefinition,
  type LabelDraft,
  type LlmRequestBody,
  type LlmSuggestion,
  type NoiseReviewRow,
  type ProtectedPair,
  type ProtectedPairView,
  type ProtectionConflict,
  type ProtectionReport,
  type ProtectionResolution,
  type PublishBlocker,
  type PublishGate,
  type ReviewAction,
  type ReviewSample,
  type ReviewState,
  type ReviewSubgroup,
  type RunReviewView,
  type RunReviewState,
  LabelDraftSchema,
  type SampleHistoryEntry,
  type SampleReason,
  type SampleSet,
  type SplitPreview,
  type SplitPreviewGroup,
  type SplitPreviewRequest,
  type SuggestionAttempt,
  type SuggestionSample,
} from '@vec-scope/contracts';
import {
  buildViewText,
  cosineSimilarity,
  getDataDir,
  normalizeVector,
  readCacheArtifact,
  readReviewState,
  readRun,
  readSnapshot,
  writeReviewState,
  createEmptyReviewState,
  vectorMean,
  type BuiltViewText,
} from '@vec-scope/core';
import type {
  ClusterCoordinatesArtifact,
  HdbscanAssignmentsArtifact,
  RunRecord,
  Snapshot,
  SnapshotRecord,
} from '@vec-scope/contracts';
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
  const centroid = vectorMean(rows);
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

/** ---------- 票 04：加权嵌入、种子拆分、子组与保护对 ---------- */

interface CombinedVectorIndex {
  cacheKey: string;
  dimension: number;
  vectorByLine: Map<number, number[]>;
}

/** 种子拆分与发布都使用运行自己的加权组合嵌入（combined-embeddings），不用 UMAP 坐标。 */
function loadCombinedVectors(ctx: ReviewContext): CombinedVectorIndex {
  const ref = ctx.run.artifacts.combined;
  if (!ref) {
    throw new ServiceError(
      'CONFLICT',
      '运行还没有加权嵌入制品（combined-embeddings），无法按种子拆分；请等待运行完成或重试失败阶段。',
    );
  }
  let artifact: CombinedEmbeddingsArtifact;
  try {
    const parsed = CombinedEmbeddingsArtifactSchema.safeParse(
      readCacheArtifact(ref.cacheKey, 'combined-embeddings'),
    );
    if (!parsed.success) {
      throw new Error(parsed.error.issues[0]?.message ?? '格式错误');
    }
    artifact = parsed.data;
  } catch (error) {
    throw new ServiceError(
      'CONFLICT',
      `无法读取本次运行的加权嵌入制品（${ref.cacheKey}）：${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }
  const vectorByLine = new Map<number, number[]>();
  artifact.lineNumbers.forEach((lineNumber, index) => {
    const vector = artifact.vectors[index];
    if (vector) vectorByLine.set(lineNumber, vector);
  });
  return { cacheKey: artifact.cacheKey, dimension: artifact.dimension, vectorByLine };
}

interface ResolvedSplitSide {
  seeds: number[];
  /** 已有标签 ID；草稿且没有同名标签时为 null（确认时才会新建）。 */
  labelId: string | null;
  labelName: string;
  draft: LabelDraft | null;
}

function resolveSplitSides(
  ctx: ReviewContext,
  state: ReviewState,
  clusterId: number,
  sides: SplitPreviewRequest['sides'],
): { resolved: [ResolvedSplitSide, ResolvedSplitSide]; members: number[] } {
  const members = requireCluster(ctx, clusterId);
  const memberSet = new Set(members);
  const resolved = sides.map((side) => {
    let labelId: string | null = null;
    let labelName = '';
    let draft: LabelDraft | null = null;
    if (side.labelId !== undefined) {
      const label = state.labels.find((candidate) => candidate.id === side.labelId);
      if (!label) throw new ServiceError('NOT_FOUND', `标签不存在：${side.labelId}`);
      labelId = label.id;
      labelName = label.name;
    } else {
      draft = LabelDraftSchema.parse(side.label);
      const existing = state.labels.find(
        (candidate) => normalizeLabelName(candidate.name) === normalizeLabelName(draft!.name),
      );
      // 同名标签已存在：预览就显示已有 ID（确认时会按草稿更新定义，不会新建同名副本）。
      labelId = existing?.id ?? null;
      labelName = existing?.name ?? draft.name;
    }
    const seeds = [...new Set(side.seedLineNumbers)].sort((left, right) => left - right);
    for (const line of seeds) {
      if (memberSet.has(line)) continue;
      if (ctx.allLineNumbers.includes(line)) {
        const index = ctx.allLineNumbers.indexOf(line);
        const owner = ctx.clustering?.labels[index] ?? -1;
        throw new ServiceError(
          'VALIDATION',
          `种子行 ${line} 不属于簇 ${clusterId}（当前属于${owner >= 0 ? `簇 ${owner}` : '噪声'}）。种子必须取自同一个待拆分的簇。`,
        );
      }
      throw new ServiceError('NOT_FOUND', `当前运行中没有来源行 ${line}，不能作为种子。`);
    }
    return { seeds, labelId, labelName, draft };
  }) as [ResolvedSplitSide, ResolvedSplitSide];

  const sameLabel =
    normalizeLabelName(resolved[0].labelName) === normalizeLabelName(resolved[1].labelName) ||
    (resolved[0].labelId !== null &&
      resolved[1].labelId !== null &&
      resolved[0].labelId === resolved[1].labelId);
  if (sameLabel) {
    throw new ServiceError(
      'VALIDATION',
      '拆分两侧必须使用不同的标签：不能把一个簇的两部分标成同一个标签。',
    );
  }
  const overlap = resolved[0].seeds.filter((line) => resolved[1].seeds.includes(line));
  if (overlap.length > 0) {
    throw new ServiceError(
      'VALIDATION',
      `种子行 ${overlap.join(', ')} 不能同时出现在两侧；每个种子只能标一个标签。`,
    );
  }
  const seedCount = resolved[0].seeds.length + resolved[1].seeds.length;
  if (seedCount >= members.length) {
    throw new ServiceError(
      'VALIDATION',
      '簇内除了种子之外没有其他成员，无法再按种子分组；请至少保留一条未标种子的簇成员。',
    );
  }
  return { resolved, members };
}

interface SplitComputation {
  preview: SplitPreview;
  resolved: [ResolvedSplitSide, ResolvedSplitSide];
  members: number[];
}

function computeSplit(
  ctx: ReviewContext,
  state: ReviewState,
  input: SplitPreviewRequest,
): SplitComputation {
  const parsed = SplitPreviewRequestSchema.parse(input);
  const { resolved, members } = resolveSplitSides(ctx, state, parsed.clusterId, parsed.sides);
  const index = loadCombinedVectors(ctx);
  const centroids: [number[], number[]] = [0, 1].map((side) => {
    const vectors = resolved[side as 0 | 1].seeds.map((line) => {
      const vector = index.vectorByLine.get(line);
      if (!vector) {
        throw new ServiceError(
          'CONFLICT',
          `种子行 ${line} 缺少本次运行的加权嵌入向量，无法拆分；请重试运行并确保嵌入阶段完成。`,
        );
      }
      return vector;
    });
    const mean = vectorMean(vectors);
    if (!mean) {
      throw new ServiceError('VALIDATION', '种子样本的加权嵌入维度不一致或为空，无法拆分。');
    }
    try {
      return normalizeVector(mean);
    } catch {
      throw new ServiceError(
        'VALIDATION',
        '两侧种子样本的加权嵌入范数为 0（例如种子文本为空），无法计算分组；请改选有内容的种子。',
      );
    }
  }) as [number[], number[]];

  const separation = cosineSimilarity(centroids[0], centroids[1]);
  if (separation === null || separation >= 1 - 1e-9) {
    throw new ServiceError(
      'VALIDATION',
      '两侧种子的加权嵌入几乎相同，无法给出可区分的分组；请改选种子，或调整文本视角权重后重新运行。',
    );
  }

  const seedSide = new Map<number, 0 | 1>();
  for (const line of resolved[0].seeds) seedSide.set(line, 0);
  for (const line of resolved[1].seeds) seedSide.set(line, 1);
  const similarityCache = new Map<number, [number, number]>();
  for (const line of members) {
    const vector = index.vectorByLine.get(line);
    if (!vector) {
      throw new ServiceError(
        'CONFLICT',
        `簇 ${parsed.clusterId} 的成员行 ${line} 缺少加权嵌入向量，无法按种子分组；请重试运行并确保嵌入阶段完成。`,
      );
    }
    const similarity0 = cosineSimilarity(centroids[0], vector);
    const similarity1 = cosineSimilarity(centroids[1], vector);
    if (similarity0 === null || similarity1 === null) {
      throw new ServiceError(
        'CONFLICT',
        `簇 ${parsed.clusterId} 的成员行 ${line} 的加权嵌入无效（范数为 0 或非有限值），无法分组。`,
      );
    }
    const pair: [number, number] = [similarity0, similarity1];
    similarityCache.set(line, pair);
  }
  const sideOf = new Map<number, 0 | 1>();
  for (const line of members) {
    const forced = seedSide.get(line);
    if (forced !== undefined) {
      sideOf.set(line, forced);
      continue;
    }
    const [similarity0, similarity1] = similarityCache.get(line)!;
    sideOf.set(line, similarity0 >= similarity1 ? 0 : 1);
  }

  const groups = [0, 1].map((side) => {
    const sideIndex = side as 0 | 1;
    const lineNumbers = members.filter((line) => sideOf.get(line) === sideIndex);
    const representativeRows = lineNumbers
      .map((line) => ({
        lineNumber: line,
        similarity: similarityCache.get(line)![sideIndex],
      }))
      .sort(
        (left, right) => right.similarity - left.similarity || left.lineNumber - right.lineNumber,
      )
      .slice(0, 3)
      .map((row) => {
        const record = ctx.recordsByLine.get(row.lineNumber);
        return {
          lineNumber: row.lineNumber,
          preview: record ? previewOf(buildSampleText(ctx.run, record)) : '（数据快照缺少该行）',
          similarity: Number(row.similarity.toFixed(6)),
        };
      });
    const group: SplitPreviewGroup = {
      side: sideIndex,
      labelId: resolved[sideIndex].labelId,
      labelName: resolved[sideIndex].labelName,
      seedLineNumbers: [...resolved[sideIndex].seeds],
      lineNumbers,
      count: lineNumbers.length,
      representatives: representativeRows,
    };
    return group;
  }) as [SplitPreviewGroup, SplitPreviewGroup];

  const preview = SplitPreviewSchema.parse({
    clusterId: parsed.clusterId,
    clusterSize: members.length,
    groups,
    method: SPLIT_METHOD,
    embedding: {
      source: 'combined-embeddings',
      cacheKey: index.cacheKey,
      dimension: index.dimension,
    },
    generatedAt: nowIso(),
  });
  return { preview, resolved, members };
}

/** 预览拆分：只读计算，不创建标签/子组，也不写审计。 */
export function previewRunSplit(
  runId: string,
  input: SplitPreviewRequest | unknown,
): SplitPreview {
  const ctx = loadContext(runId);
  requireClustering(ctx);
  const parsed = SplitPreviewRequestSchema.parse(input);
  const { state } = readOrCreateState(ctx);
  return computeSplit(ctx, state, parsed).preview;
}

function applicableSubgroups(
  state: ReviewState,
  runState: RunReviewState | undefined,
): ReviewSubgroup[] {
  if (!runState) return [];
  const ids = new Set(runState.subgroupIds);
  return state.subgroups.filter((subgroup) => ids.has(subgroup.id));
}

function subgroupByLine(subgroups: readonly ReviewSubgroup[]): Map<number, ReviewSubgroup> {
  const result = new Map<number, ReviewSubgroup>();
  for (const subgroup of subgroups) {
    for (const line of subgroup.lineNumbers) {
      if (!result.has(line)) result.set(line, subgroup);
    }
  }
  return result;
}

/** 最终标签解析的纯计算：override > subgroup > cluster > none（噪声不自动获得簇标签）。 */
function computeEffectiveAssignments(
  ctx: ReviewContext,
  state: ReviewState,
  runState: RunReviewState | undefined,
): EffectiveLabelAssignment[] {
  const clustering = requireClustering(ctx);
  const labelById = new Map(state.labels.map((label) => [label.id, label]));
  const overrides = new Map(state.rowOverrides.map((override) => [override.lineNumber, override]));
  const subgroups = applicableSubgroups(state, runState);
  const subgroupOfLine = subgroupByLine(subgroups);
  return clustering.lineNumbers.map((lineNumber, index) => {
    const clusterId = clustering.labels[index] ?? -1;
    const subgroup = subgroupOfLine.get(lineNumber) ?? null;
    const subgroupId = subgroup?.id ?? null;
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
        subgroupId,
      };
    }
    if (subgroup) {
      const label = labelById.get(subgroup.labelId) ?? null;
      if (label) {
        return {
          lineNumber,
          clusterId,
          labelId: label.id,
          labelName: label.name,
          source: 'subgroup' as const,
          overridden: false,
          explicitlyUnclassified: false,
          subgroupId,
        };
      }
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
          subgroupId,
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
      subgroupId,
    };
  });
}

/**
 * 共享的硬冲突检查（05 发布前调用）。
 *
 * 对每个保护对（A × B）：
 * 1. `anchor-mismatch`：锚点行不再是其声明的已确认标签（或不在本次运行里）；
 * 2. `subgroup-mixed`：某个生效子组同时包含 A、B 两侧的锚点；
 * 3. `cluster-mixed`：某个簇中未被任何生效子组覆盖的成员同时包含 A、B 两侧的锚点（未拆分）；
 * 4. `row-contradiction`：某行被人工覆写为 A（或 B），但它所属的簇/子组标签是另一边；
 *    这是非锚点的行级警告（severity='warning'），不单独增加发布阻断。
 *
 * 只有 `cluster-mixed`、`subgroup-mixed`、`anchor-mismatch` 是 blocking。
 * 没有 blocking 冲突才是「保护约束已生效」。
 */
function buildProtectionReport(ctx: ReviewContext, state: ReviewState): ProtectionReport {
  const runState = state.runs[ctx.run.id];
  const assignments = computeEffectiveAssignments(ctx, state, runState);
  const assignmentByLine = new Map(assignments.map((item) => [item.lineNumber, item]));
  const labelById = new Map(state.labels.map((label) => [label.id, label]));
  const labelNameOf = (labelId: string | null | undefined): string =>
    labelId ? labelById.get(labelId)?.name ?? labelId : '未标注';
  const runLines = new Set(ctx.allLineNumbers);
  const subgroups = applicableSubgroups(state, runState);
  const subgroupOfLine = subgroupByLine(subgroups);
  const clusterLabel = new Map<number, string | null>();
  for (const clusterId of ctx.clusterIds) {
    clusterLabel.set(clusterId, runState?.clusters[String(clusterId)]?.labelId ?? null);
  }

  const conflicts: ProtectionConflict[] = [];
  const pairs: ProtectedPairView[] = [];
  for (const pair of state.protectedPairs) {
    const [sideA, sideB] = pair.sides;
    const nameA = labelNameOf(sideA.labelId);
    const nameB = labelNameOf(sideB.labelId);
    const pairConflicts: ProtectionConflict[] = [];
    const pushConflict = (input: {
      kind: ProtectionConflict['kind'];
      message: string;
      clusterId: number | null;
      subgroupId: string | null;
      lineNumbers: number[];
      sideAAnchors: number[];
      sideBAnchors: number[];
      resolutions: ProtectionResolution[];
    }): void => {
      const lineNumbers = [...new Set(input.lineNumbers)].sort((left, right) => left - right);
      const severity: ProtectionConflict['severity'] =
        input.kind === 'cluster-mixed' ||
        input.kind === 'subgroup-mixed' ||
        input.kind === 'anchor-mismatch'
          ? 'blocking'
          : 'warning';
      const conflict: ProtectionConflict = {
        id: `conf_${pair.id}_${input.kind}_${input.clusterId ?? 'x'}_${
          input.subgroupId ?? 'x'
        }_${lineNumbers.join('_')}`,
        pairId: pair.id,
        kind: input.kind,
        severity,
        message: input.message,
        clusterId: input.clusterId,
        subgroupId: input.subgroupId,
        labelIds: [sideA.labelId, sideB.labelId],
        lineNumbers,
        sideAAnchors: input.sideAAnchors,
        sideBAnchors: input.sideBAnchors,
        resolutions: input.resolutions,
      };
      pairConflicts.push(conflict);
      conflicts.push(conflict);
    };

    // 1) 锚点完整性：锚点必须仍是该标签的已确认记录。
    for (const sideIndex of [0, 1] as const) {
      const side = pair.sides[sideIndex];
      const declaredName = labelNameOf(side.labelId);
      for (const line of side.anchors) {
        const assignment = assignmentByLine.get(line);
        if (!assignment) {
          pushConflict({
            kind: 'anchor-mismatch',
            message: `保护对「${nameA}」×「${nameB}」的锚点行 ${line} 不在当前运行的聚类结果中，无法确认它仍属于「${declaredName}」。请更换锚点或撤回保护对。`,
            clusterId: null,
            subgroupId: null,
            lineNumbers: [line],
            sideAAnchors: sideIndex === 0 ? [line] : [],
            sideBAnchors: sideIndex === 1 ? [line] : [],
            resolutions: ['override-row', 'remove-pair'],
          });
          continue;
        }
        if (assignment.labelId !== side.labelId) {
          pushConflict({
            kind: 'anchor-mismatch',
            message: `锚点行 ${line} 当前最终标签为「${labelNameOf(assignment.labelId)}」，不再是保护标签「${declaredName}」。请把该行改回/重新确认标签、更换锚点或撤回保护对。`,
            clusterId: assignment.clusterId,
            subgroupId: assignment.subgroupId,
            lineNumbers: [line],
            sideAAnchors: sideIndex === 0 ? [line] : [],
            sideBAnchors: sideIndex === 1 ? [line] : [],
            resolutions: ['override-row', 'rebind-cluster', 'remove-pair'],
          });
        }
      }
    }

    // 2) 子组混入两侧锚点。
    for (const subgroup of subgroups) {
      const memberSet = new Set(subgroup.lineNumbers.filter((line) => runLines.has(line)));
      const anchorsA = sideA.anchors.filter((line) => memberSet.has(line));
      const anchorsB = sideB.anchors.filter((line) => memberSet.has(line));
      if (anchorsA.length === 0 || anchorsB.length === 0) continue;
      pushConflict({
        kind: 'subgroup-mixed',
        message: `复核子组 ${subgroup.id}（标签「${labelNameOf(subgroup.labelId)}」）同时包含保护对「${nameA}」×「${nameB}」两侧的锚点（行 ${anchorsA.join(', ')} 与 ${anchorsB.join(', ')}）。请用行覆写改标这些行、重新拆分或撤回保护对。`,
        clusterId: assignmentByLine.get(anchorsA[0]!)?.clusterId ?? null,
        subgroupId: subgroup.id,
        lineNumbers: [...anchorsA, ...anchorsB],
        sideAAnchors: anchorsA,
        sideBAnchors: anchorsB,
        resolutions: ['override-row', 'remove-pair'],
      });
    }

    // 3) 未拆分的簇（未被生效子组覆盖的成员）同时包含两侧锚点。
    for (const clusterId of ctx.clusterIds) {
      const leftover = (ctx.clusterMembers.get(clusterId) ?? []).filter(
        (line) => !subgroupOfLine.has(line),
      );
      const leftoverSet = new Set(leftover);
      const anchorsA = sideA.anchors.filter((line) => leftoverSet.has(line));
      const anchorsB = sideB.anchors.filter((line) => leftoverSet.has(line));
      if (anchorsA.length === 0 || anchorsB.length === 0) continue;
      pushConflict({
        kind: 'cluster-mixed',
        message: `簇 ${clusterId} 还没有按种子拆分，却同时包含保护对「${nameA}」×「${nameB}」两侧的已确认锚点（行 ${anchorsA.join(', ')} 与 ${anchorsB.join(', ')}）。请在簇 ${clusterId} 内按种子拆成两个子组，或调整锚点/撤回保护对。`,
        clusterId,
        subgroupId: null,
        lineNumbers: [...anchorsA, ...anchorsB],
        sideAAnchors: anchorsA,
        sideBAnchors: anchorsB,
        resolutions: ['split-cluster', 'override-row', 'remove-pair'],
      });
    }

    // 4) 人工覆写与所属簇/子组标签落在保护对两边。
    for (const assignment of assignments) {
      if (assignment.source !== 'override' || assignment.labelId === null) continue;
      if (assignment.labelId !== sideA.labelId && assignment.labelId !== sideB.labelId) continue;
      const subgroup = subgroupOfLine.get(assignment.lineNumber) ?? null;
      const groupLabelId = subgroup
        ? subgroup.labelId
        : assignment.clusterId >= 0
          ? clusterLabel.get(assignment.clusterId) ?? null
          : null;
      const otherLabelId =
        assignment.labelId === sideA.labelId ? sideB.labelId : sideA.labelId;
      if (groupLabelId !== otherLabelId) continue;
      const groupText = subgroup
        ? `复核子组 ${subgroup.id}`
        : `簇 ${assignment.clusterId}`;
      pushConflict({
        kind: 'row-contradiction',
        message: `行 ${assignment.lineNumber} 被人工覆写为「${labelNameOf(assignment.labelId)}」，但它所属的${groupText} 的标签为「${labelNameOf(groupLabelId)}」，同时落在保护对「${nameA}」×「${nameB}」的两边。请把该行改回所属组标签、移出该子组/改绑簇标签，或撤回保护对。`,
        clusterId: assignment.clusterId,
        subgroupId: subgroup?.id ?? null,
        lineNumbers: [assignment.lineNumber],
        sideAAnchors: [],
        sideBAnchors: [],
        resolutions: ['override-row', 'rebind-cluster', 'remove-pair'],
      });
    }

    pairs.push({
      id: pair.id,
      sides: [
        { labelId: sideA.labelId, labelName: nameA, anchors: [...sideA.anchors] },
        { labelId: sideB.labelId, labelName: nameB, anchors: [...sideB.anchors] },
      ],
      createdAt: pair.createdAt,
      updatedAt: pair.updatedAt,
      note: pair.note,
      conflictIds: pairConflicts.map((conflict) => conflict.id),
      blockingConflictIds: pairConflicts
        .filter((conflict) => conflict.severity === 'blocking')
        .map((conflict) => conflict.id),
      warningIds: pairConflicts
        .filter((conflict) => conflict.severity === 'warning')
        .map((conflict) => conflict.id),
    });
  }

  const confirmed = assignments.filter((item) => item.labelId !== null);
  const confirmedLabelIds = new Set(confirmed.map((item) => item.labelId!));
  // 自动建议锚点：优先使用本运行各簇当前样本（人工看得到的卡片），再补其他已确认行。
  const anchorSuggestions = state.labels
    .map((label) => {
      const confirmedLines = confirmed
        .filter((item) => item.labelId === label.id)
        .map((item) => item.lineNumber);
      if (confirmedLines.length === 0) return null;
      const preferred: number[] = [];
      for (const clusterId of ctx.clusterIds) {
        const cluster = runState?.clusters[String(clusterId)];
        if (!cluster || cluster.labelId !== label.id) continue;
        for (const item of cluster.samples?.items ?? []) {
          if (confirmedLines.includes(item.lineNumber)) preferred.push(item.lineNumber);
        }
      }
      for (const subgroup of subgroups) {
        if (subgroup.labelId !== label.id) continue;
        for (const seed of subgroup.seedLineNumbers) {
          if (confirmedLines.includes(seed)) preferred.push(seed);
        }
      }
      const lineNumbers = [...new Set([...preferred, ...confirmedLines])].slice(0, 3);
      return { labelId: label.id, labelName: label.name, lineNumbers };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  return ProtectionReportSchema.parse({
    runId: ctx.run.id,
    snapshotId: ctx.run.snapshot.id,
    checkedAt: nowIso(),
    pairs,
    conflicts,
    blocking: conflicts.some((conflict) => conflict.severity === 'blocking'),
    confirmedRowCount: confirmed.length,
    confirmedLabelCount: confirmedLabelIds.size,
    anchorSuggestions,
  });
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
    runState = {
      runId: ctx.run.id,
      createdAt: now,
      updatedAt: now,
      clusters: {},
      subgroupIds: [],
      subgroupsCarried: true,
    };
    state.runs[ctx.run.id] = runState;
    changed = true;
    if (carryForwardSubgroups(ctx, state, runState, now)) {
      runState.updatedAt = now;
    }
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

/**
 * 票 04 的重跑保留：新运行初始化时按「快照行身份」继承最近一个有子组划分的运行的子组 ID。
 * 只复制子组引用（子组定义在 state.subgroups 里按行号保存），不复制旧簇的标签绑定；
 * 旧运行自己的 subgroupIds 不变，所以后来在新运行里的拆分 / 改标签不会改写旧运行的最终标签。
 */
function carryForwardSubgroups(
  ctx: ReviewContext,
  state: ReviewState,
  runState: RunReviewState,
  now: string,
): boolean {
  const source = Object.values(state.runs)
    .filter((candidate) => candidate.runId !== runState.runId && candidate.subgroupIds.length > 0)
    .sort(
      (left, right) =>
        right.createdAt.localeCompare(left.createdAt) || right.runId.localeCompare(left.runId),
    )[0];
  if (!source) return false;
  const runLines = new Set(ctx.allLineNumbers);
  const carried: ReviewSubgroup[] = [];
  for (const subgroupId of source.subgroupIds) {
    const subgroup = state.subgroups.find((candidate) => candidate.id === subgroupId);
    if (!subgroup) continue;
    if (!subgroup.lineNumbers.some((line) => runLines.has(line))) continue;
    if (runState.subgroupIds.includes(subgroupId)) continue;
    runState.subgroupIds.push(subgroupId);
    carried.push(subgroup);
  }
  if (carried.length === 0) return false;
  appendAudit(state, {
    snapshotId: ctx.run.snapshot.id,
    runId: ctx.run.id,
    clusterId: null,
    lineNumber: null,
    action: 'subgroups-carried',
    note: null,
    summary: `从运行 ${source.runId} 按行身份继承 ${carried.length} 个复核子组划分（共 ${carried.reduce(
      (sum, subgroup) => sum + subgroup.lineNumbers.length,
      0,
    )} 行）；旧簇标签不自动沿用，需在新簇上重新复核。`,
    at: now,
  });
  return true;
}

function clusterStateOf(runState: RunReviewState | undefined, clusterId: number): ClusterReviewState | null {
  return runState?.clusters[String(clusterId)] ?? null;
}

/** ---------- LLM 结构化建议：提示词、请求构造与严格解析 ---------- */

const SUGGESTION_SYSTEM_PROMPT = [
  '你是 VecScope 向量观测台的聚类标签命名助手。用户会给出同一候选簇中最多 10 条样本，每条包含 sampleNo（样本编号）与 text（样本内容）。',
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
    subgroups: applicableSubgroups(state, runState),
    protectedPairs: state.protectedPairs,
    protection: ctx.clustering ? buildProtectionReport(ctx, state) : null,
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

/**
 * 最终标签解析（05/06 复用）：override > subgroup > cluster > none。
 * 噪声不自动获得簇标签；被人工覆写、或被人工拆入复核子组的噪声行属于显式人工确认。
 * 首次读取时会懒初始化该运行的复核状态（含重跑的保留规则与样本），与 GET review 一致。
 */
export function getEffectiveLabels(runId: string): EffectiveLabelAssignment[] {
  const ctx = loadContext(runId);
  requireClustering(ctx);
  const { state } = readOrCreateState(ctx);
  if (ensureRunReview(ctx, state, nowIso())) persistState(state);
  const assignments = computeEffectiveAssignments(ctx, state, state.runs[runId]);
  const response = EffectiveLabelsResponseSchema.parse({ runId, assignments });
  return response.assignments;
}

/** 当前运行的保护对、锚点、冲突与可作锚点的已确认行（共享校验入口，05 发布前调用）。 */
export function getProtectionReport(runId: string): ProtectionReport {
  const ctx = loadContext(runId);
  requireClustering(ctx);
  const { state } = readOrCreateState(ctx);
  if (ensureRunReview(ctx, state, nowIso())) persistState(state);
  return buildProtectionReport(ctx, state);
}

/**
 * 票 04 给 05 的发布门禁：没有已确认标签，或存在 blocking 保护冲突
 * （混簇 / 混子组 / 锚点失配）时 allowed=false。row-contradiction 只作为警告，
 * 不额外阻断发布。05 还需在此之后追加自己的「分类器对锚点的预测是否正确」检查。
 */
export function getPublishGate(runId: string): PublishGate {
  const protection = getProtectionReport(runId);
  const blockers: PublishBlocker[] = [];
  if (protection.confirmedLabelCount === 0) {
    blockers.push({
      code: 'no-confirmed-labels',
      message:
        '还没有任何已确认标签（已接受簇标签、复核子组或被覆写的行）。请先完成人工复核再发布预测版本。',
      pairId: null,
      conflictId: null,
    });
  }
  for (const conflict of protection.conflicts) {
    if (conflict.severity !== 'blocking') continue;
    blockers.push({
      code: 'protected-pair-conflict',
      message: conflict.message,
      pairId: conflict.pairId,
      conflictId: conflict.id,
    });
  }
  return PublishGateSchema.parse({
    runId,
    snapshotId: protection.snapshotId,
    checkedAt: protection.checkedAt,
    allowed: blockers.length === 0,
    blockers,
    protection,
  });
}

/** 05 可直接调用：不通过时抛 409（error.context.blockers 里是结构化阻断原因）。 */
export function assertPublishAllowed(runId: string): PublishGate {
  const gate = getPublishGate(runId);
  if (!gate.allowed) {
    throw new ServiceError(
      'CONFLICT',
      `当前运行还不能发布预测版本：${gate.blockers.map((blocker) => blocker.message).join('；')}`,
      { blockers: gate.blockers },
    );
  }
  return gate;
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

/**
 * 编辑已有标签必须按稳定 ID 定位。名称只用于「创建/接受一个新名称」时的复用判断；
 * 改名不能变成新建另一个标签，否则其他簇、子组、覆写和保护对锚点会被分叉到旧 ID。
 */
function updateLabelAction(
  ctx: ReviewContext,
  state: ReviewState,
  action: { labelId: string; label: LabelDraft; note?: string },
): void {
  const label = state.labels.find((candidate) => candidate.id === action.labelId);
  if (!label) throw new ServiceError('NOT_FOUND', `标签不存在：${action.labelId}`);
  const draft = LabelDraftSchema.parse(action.label);
  const collision = state.labels.find(
    (candidate) =>
      candidate.id !== label.id &&
      normalizeLabelName(candidate.name) === normalizeLabelName(draft.name),
  );
  if (collision) {
    throw new ServiceError(
      'CONFLICT',
      `已存在同名标签「${collision.name}」（${collision.id}）。改名会与现有标签冲突；请先给其中一个标签使用不同名称。`,
    );
  }
  const changed =
    label.name !== draft.name ||
    label.definition !== draft.definition ||
    !sameStringList(label.includeWhen, draft.includeWhen) ||
    !sameStringList(label.excludeWhen, draft.excludeWhen);
  if (!changed) return;
  const previousName = label.name;
  const at = nowIso();
  const note = normalizeNote(action.note);
  label.name = draft.name;
  label.definition = draft.definition;
  label.includeWhen = [...draft.includeWhen];
  label.excludeWhen = [...draft.excludeWhen];
  label.updatedAt = at;
  appendAudit(state, {
    snapshotId: ctx.run.snapshot.id,
    runId: ctx.run.id,
    clusterId: null,
    lineNumber: null,
    action: 'label-updated',
    labelId: label.id,
    note,
    summary:
      previousName === label.name
        ? `更新标签「${label.name}」的定义/条件（标签 ID 与所有引用保持不变）`
        : `将标签「${previousName}」改名为「${label.name}」，并更新定义/条件（标签 ID 与所有引用保持不变）`,
    at,
  });
}

function updateSubgroupLabelAction(
  ctx: ReviewContext,
  state: ReviewState,
  runState: RunReviewState,
  action: { subgroupId: string; labelId: string; note?: string },
): void {
  const subgroup = state.subgroups.find((candidate) => candidate.id === action.subgroupId);
  if (!subgroup) throw new ServiceError('NOT_FOUND', `复核子组不存在：${action.subgroupId}`);
  if (!runState.subgroupIds.includes(subgroup.id)) {
    throw new ServiceError(
      'CONFLICT',
      `复核子组 ${subgroup.id} 不在当前运行生效的划分中，不能在这里改标签。`,
    );
  }
  const label = state.labels.find((candidate) => candidate.id === action.labelId);
  if (!label) throw new ServiceError('NOT_FOUND', `标签不存在：${action.labelId}`);
  if (subgroup.labelId === label.id) {
    throw new ServiceError('VALIDATION', `复核子组 ${subgroup.id} 已经绑定了标签「${label.name}」。`);
  }
  const at = nowIso();
  const note = normalizeNote(action.note);
  const previousName = labelNameInState(state, subgroup.labelId);
  subgroup.labelId = label.id;
  subgroup.updatedAt = at;
  runState.updatedAt = at;
  appendAudit(state, {
    snapshotId: ctx.run.snapshot.id,
    runId: ctx.run.id,
    clusterId: subgroup.originClusterId,
    lineNumber: null,
    action: 'subgroup-label-updated',
    labelId: label.id,
    note,
    summary: `将复核子组 ${subgroup.id}（${subgroup.lineNumbers.length} 条）的标签从「${previousName}」改为「${label.name}」；行级覆写仍优先于子组标签。`,
    at,
  });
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

/** ---------- 票 04：应用拆分与保护对动作 ---------- */

function labelNameInState(state: ReviewState, labelId: string | null): string {
  return labelId ? state.labels.find((label) => label.id === labelId)?.name ?? labelId : '未标注';
}

function applySplitAction(
  ctx: ReviewContext,
  state: ReviewState,
  runState: RunReviewState,
  clusterId: number,
  action: { sides: SplitPreviewRequest['sides']; note?: string },
): void {
  // 确认时重新计算同一份分区（与预览同源同输入，结果确定）。
  const computation = computeSplit(ctx, state, { clusterId, sides: action.sides });
  const at = nowIso();
  const note = normalizeNote(action.note);
  const labelIds: string[] = [];
  for (const side of computation.resolved) {
    if (side.draft) {
      const { label } = upsertLabel(ctx, state, side.draft, at, note, true);
      labelIds.push(label.id);
    } else if (side.labelId) {
      const label = state.labels.find((candidate) => candidate.id === side.labelId);
      if (!label) throw new ServiceError('NOT_FOUND', `标签不存在：${side.labelId}`);
      labelIds.push(label.id);
    } else {
      throw new ServiceError('INTERNAL', '拆分侧的标签无法解析。');
    }
  }
  if (labelIds[0] === labelIds[1]) {
    throw new ServiceError('VALIDATION', '拆分两侧必须使用不同的标签。');
  }
  const memberSet = new Set(computation.members);
  // 只替换「本运行」中与待拆簇重叠的子组（继承来的旧划分或再拆分）；旧运行的 subgroupIds 不受影响。
  const replacedIds = runState.subgroupIds.filter((subgroupId) => {
    const subgroup = state.subgroups.find((candidate) => candidate.id === subgroupId);
    return subgroup ? subgroup.lineNumbers.some((line) => memberSet.has(line)) : false;
  });
  runState.subgroupIds = runState.subgroupIds.filter((subgroupId) => !replacedIds.includes(subgroupId));

  const created: ReviewSubgroup[] = [];
  for (const group of computation.preview.groups) {
    const subgroup: ReviewSubgroup = {
      id: `grp_${randomUUID()}`,
      labelId: labelIds[group.side]!,
      seedLineNumbers: [...group.seedLineNumbers],
      lineNumbers: [...group.lineNumbers],
      originRunId: ctx.run.id,
      originClusterId: clusterId,
      createdAt: at,
      updatedAt: at,
      note,
    };
    state.subgroups.push(subgroup);
    runState.subgroupIds.push(subgroup.id);
    created.push(subgroup);
  }
  runState.updatedAt = at;
  appendAudit(state, {
    snapshotId: ctx.run.snapshot.id,
    runId: ctx.run.id,
    clusterId,
    lineNumber: null,
    action: 'split-applied',
    labelId: null,
    note,
    summary: `按种子拆分簇 ${clusterId}：${created
      .map(
        (subgroup) =>
          `「${labelNameInState(state, subgroup.labelId)}」${subgroup.lineNumbers.length} 条（种子 ${subgroup.seedLineNumbers.join(', ')}）`,
      )
      .join(' / ')}${replacedIds.length > 0 ? `；替换本运行中 ${replacedIds.length} 个重叠子组` : ''}`,
    at,
  });
}

function normalizeProtectedSides(
  sides: ProtectedPair['sides'],
): ProtectedPair['sides'] {
  return [
    {
      labelId: sides[0].labelId,
      anchors: [...new Set(sides[0].anchors)].sort((left, right) => left - right),
    },
    {
      labelId: sides[1].labelId,
      anchors: [...new Set(sides[1].anchors)].sort((left, right) => left - right),
    },
  ];
}

function protectedPairKey(sides: ProtectedPair['sides']): string {
  return [sides[0].labelId, sides[1].labelId].sort().join('|');
}

/**
 * 保护对与锚点的硬约束：两侧标签必须存在且不同；每个锚点行必须是「当前运行里已确认属于该标签」的记录，
 * 否则给出可读错误（不能把未确认行当锚点）。两侧各至少一个锚点由契约保证。
 */
function validateProtectedSides(
  ctx: ReviewContext,
  state: ReviewState,
  runState: RunReviewState,
  sides: ProtectedPair['sides'],
): void {
  const labelById = new Map(state.labels.map((label) => [label.id, label]));
  for (const side of sides) {
    if (!labelById.has(side.labelId)) {
      throw new ServiceError('NOT_FOUND', `标签不存在：${side.labelId}`);
    }
  }
  if (sides[0].labelId === sides[1].labelId) {
    throw new ServiceError('VALIDATION', '保护对的两侧必须是两个不同的标签。');
  }
  for (const side of sides) {
    if (new Set(side.anchors).size !== side.anchors.length) {
      throw new ServiceError('VALIDATION', '同一标签的锚点行不能重复。');
    }
  }
  const overlap = sides[0].anchors.filter((line) => sides[1].anchors.includes(line));
  if (overlap.length > 0) {
    throw new ServiceError('VALIDATION', `行 ${overlap.join(', ')} 不能同时作为保护对两侧的锚点。`);
  }
  const assignments = computeEffectiveAssignments(ctx, state, runState);
  const byLine = new Map(assignments.map((item) => [item.lineNumber, item]));
  for (const side of sides) {
    const name = labelById.get(side.labelId)!.name;
    for (const line of side.anchors) {
      const assignment = byLine.get(line);
      if (!assignment) {
        throw new ServiceError('VALIDATION', `行 ${line} 不在当前运行的聚类结果中，不能作为锚点。`);
      }
      if (assignment.labelId !== side.labelId) {
        const current = assignment.labelId
          ? `当前最终标签为「${labelById.get(assignment.labelId)?.name ?? assignment.labelId}」`
          : '当前未标注';
        throw new ServiceError(
          'VALIDATION',
          `锚点行 ${line} ${current}，不是标签「${name}」的已确认记录。请先接受簇标签、拆入对应子组或人工覆写该行并确认标签，再设为锚点。`,
        );
      }
    }
  }
}

function createProtectedPairAction(
  ctx: ReviewContext,
  state: ReviewState,
  runState: RunReviewState,
  action: { sides: ProtectedPair['sides']; note?: string },
): void {
  validateProtectedSides(ctx, state, runState, action.sides);
  const key = protectedPairKey(action.sides);
  if (state.protectedPairs.some((pair) => protectedPairKey(pair.sides) === key)) {
    throw new ServiceError(
      'CONFLICT',
      `标签「${labelNameInState(state, action.sides[0].labelId)}」与「${labelNameInState(
        state,
        action.sides[1].labelId,
      )}」已经建立了保护对；可更换锚点或先撤回原保护对。`,
    );
  }
  const at = nowIso();
  const note = normalizeNote(action.note);
  const sides = normalizeProtectedSides(action.sides);
  const pair: ProtectedPair = {
    id: `pair_${randomUUID()}`,
    sides,
    createdAt: at,
    updatedAt: at,
    note,
  };
  state.protectedPairs.push(pair);
  appendAudit(state, {
    snapshotId: ctx.run.snapshot.id,
    runId: ctx.run.id,
    clusterId: null,
    lineNumber: null,
    action: 'protected-pair-created',
    labelId: null,
    note,
    summary: `建立不可合并保护对「${labelNameInState(state, sides[0].labelId)}」×「${labelNameInState(
      state,
      sides[1].labelId,
    )}」：锚点行 ${sides[0].anchors.join(', ')} / ${sides[1].anchors.join(', ')}`,
    at,
  });
}

function updateProtectedPairAction(
  ctx: ReviewContext,
  state: ReviewState,
  runState: RunReviewState,
  action: { pairId: string; sides: ProtectedPair['sides']; note?: string },
): void {
  const pair = state.protectedPairs.find((candidate) => candidate.id === action.pairId);
  if (!pair) throw new ServiceError('NOT_FOUND', `保护对不存在：${action.pairId}`);
  validateProtectedSides(ctx, state, runState, action.sides);
  const key = protectedPairKey(action.sides);
  if (
    state.protectedPairs.some(
      (candidate) => candidate.id !== pair.id && protectedPairKey(candidate.sides) === key,
    )
  ) {
    throw new ServiceError('CONFLICT', '这两个标签已经由另一个保护对保护；请直接更新那个保护对。');
  }
  const at = nowIso();
  const note = action.note !== undefined ? normalizeNote(action.note) : pair.note;
  const previous = normalizeProtectedSides(pair.sides);
  const next = normalizeProtectedSides(action.sides);
  pair.sides = next;
  pair.updatedAt = at;
  pair.note = note;
  appendAudit(state, {
    snapshotId: ctx.run.snapshot.id,
    runId: ctx.run.id,
    clusterId: null,
    lineNumber: null,
    action: 'protected-pair-updated',
    labelId: null,
    note,
    summary: `更新保护对「${labelNameInState(state, next[0].labelId)}」×「${labelNameInState(
      state,
      next[1].labelId,
    )}」的锚点：${next
      .map((side, index) => {
        const before = previous[index]?.anchors.join(', ') ?? '';
        const after = side.anchors.join(', ');
        return `「${labelNameInState(state, side.labelId)}」[${before}] → [${after}]`;
      })
      .join('；')}`,
    at,
  });
}

function removeProtectedPairAction(
  ctx: ReviewContext,
  state: ReviewState,
  action: { pairId: string; note?: string },
): void {
  const index = state.protectedPairs.findIndex((candidate) => candidate.id === action.pairId);
  if (index < 0) throw new ServiceError('NOT_FOUND', `保护对不存在：${action.pairId}`);
  const [pair] = state.protectedPairs.splice(index, 1);
  const at = nowIso();
  const note = normalizeNote(action.note);
  appendAudit(state, {
    snapshotId: ctx.run.snapshot.id,
    runId: ctx.run.id,
    clusterId: null,
    lineNumber: null,
    action: 'protected-pair-removed',
    labelId: null,
    note,
    summary: pair
      ? `撤回保护对「${labelNameInState(state, pair.sides[0].labelId)}」×「${labelNameInState(
          state,
          pair.sides[1].labelId,
        )}」（锚点行 ${pair.sides[0].anchors.join(', ')} / ${pair.sides[1].anchors.join(', ')}）`
      : `撤回保护对 ${action.pairId}`,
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
    case 'update-label': {
      requireClustering(ctx);
      updateLabelAction(ctx, state, action);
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
    case 'apply-split': {
      requireCluster(ctx, action.clusterId);
      const cluster = clusterStateOf(runState, action.clusterId);
      if (!cluster) {
        throw new ServiceError('NOT_FOUND', `当前运行中不存在非噪声簇 ${action.clusterId}。`);
      }
      applySplitAction(ctx, state, runState, action.clusterId, action);
      changed = true;
      break;
    }
    case 'update-subgroup-label': {
      requireClustering(ctx);
      updateSubgroupLabelAction(ctx, state, runState, action);
      changed = true;
      break;
    }
    case 'create-protected-pair': {
      requireClustering(ctx);
      createProtectedPairAction(ctx, state, runState, action);
      changed = true;
      break;
    }
    case 'update-protected-pair': {
      requireClustering(ctx);
      updateProtectedPairAction(ctx, state, runState, action);
      changed = true;
      break;
    }
    case 'remove-protected-pair': {
      requireClustering(ctx);
      removeProtectedPairAction(ctx, state, action);
      changed = true;
      break;
    }
    default:
      throw new ServiceError('VALIDATION', '不支持的复核动作。');
  }

  if (changed) persistState(state);
  return getRunReview(runId);
}
