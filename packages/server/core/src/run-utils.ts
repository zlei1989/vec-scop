import { createHash } from 'node:crypto';
import {
  COMBINED_VECTOR_FORMULA,
  RUN_TEXT_RULE,
  type HdbscanConfig,
  type RunMetric,
  type Snapshot,
  type SnapshotRecord,
} from '@workbench/contracts';
import { formatFieldValue, readFieldPath } from './fields';

/**
 * 纯计算的运行辅助：文本构造、内容/缓存键、加权向量合并。
 * 这些规则同时也是 04/05 票构造新输入嵌入时必须复用的同一套规则。
 */

/** 稳定 JSON：对象键排序，数组保序；undefined 字段按 JSON 规则省略。 */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value) ?? 'null';
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item === undefined ? null : item)).join(',')}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, item]) => item !== undefined)
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0));
  return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`).join(',')}}`;
}

export function sha256Hex(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

/** 运行缓存键统一取 SHA-256 的前 32 位十六进制。 */
export function cacheKeyOf(value: unknown): string {
  return sha256Hex(canonicalJson(value)).slice(0, 32);
}

/**
 * 输入内容哈希：快照参与运行的记录（行身份 + 原始 JSON 文本）。
 * 它决定运行记录里的 snapshot.contentDigest，也可供后续票判断输入是否相同。
 */
export function snapshotContentDigest(snapshot: Pick<Snapshot, 'records'>): string {
  return cacheKeyOf({
    version: 1,
    records: snapshot.records.map((record) => [record.lineNumber, record.rawJson]),
  });
}

export interface BuiltViewText {
  /** 实际送入模型的文本（已完成确定性截断）。 */
  text: string;
  /** 截断前的长度（UTF-16 code unit 数）。 */
  rawLength: number;
  truncated: boolean;
  missing: boolean;
  missingFields: string[];
}

/**
 * 视角文本规则 fields-newline-join-v1：
 * 按配置的字段顺序读取，跳过空白/缺失值，非空值 trim 后以换行符连接，不额外添加字段名；
 * 整体超过 maxCharsPerView 个字符时保留前 maxCharsPerView 个字符并标记 truncated。
 */
export function buildViewText(
  record: Pick<SnapshotRecord, 'data'>,
  fields: readonly string[],
  maxCharsPerView: number,
): BuiltViewText {
  const values: string[] = [];
  const missingFields: string[] = [];
  for (const field of fields) {
    const formatted = formatFieldValue(readFieldPath(record.data, field));
    const trimmed = formatted?.trim() ?? '';
    if (trimmed.length > 0) values.push(trimmed);
    else missingFields.push(field);
  }
  const raw = values.join('\n');
  const truncated = raw.length > maxCharsPerView;
  const text = truncated ? raw.slice(0, maxCharsPerView) : raw;
  return {
    text,
    rawLength: raw.length,
    truncated,
    missing: text.length === 0,
    missingFields,
  };
}

export function l2Norm(vector: readonly number[]): number {
  let sum = 0;
  for (const value of vector) sum += value * value;
  return Math.sqrt(sum);
}

/** 返回新的 L2 归一化向量；零向量或非有限值直接抛错。 */
export function normalizeVector(vector: readonly number[]): number[] {
  let sum = 0;
  for (const value of vector) {
    if (!Number.isFinite(value)) throw new Error('向量包含非有限数值');
    sum += value * value;
  }
  const norm = Math.sqrt(sum);
  if (!(norm > 1e-12)) throw new Error('向量范数为 0，无法归一化');
  return Array.from(vector, (value) => value / norm);
}

export interface WeightedViewVectors {
  vectors: number[][];
  weight: number;
}

/**
 * 组合向量公式（规格要求）：
 *   C = l2norm(concat_i(weight_i * l2norm(embed_i)))，仅包含 weight_i > 0 的视角。
 * 视角顺序按传入顺序（即运行配置里的视角顺序）；零权重视角不贡献任何维度。
 * 返回的合并向量行数与每个视角一致，并再次整体 L2 归一化。
 */
export function combineWeightedVectors(
  parts: readonly WeightedViewVectors[],
): { vectors: number[][]; dimension: number; sourceWeights: number[] } {
  const active = parts.filter((part) => part.weight > 0);
  if (active.length === 0) throw new Error('至少一个视角的权重大于 0 才能合并向量');
  const first = active[0]!;
  const rowCount = first.vectors.length;
  const sourceWeights: number[] = [];
  const dimensions: number[] = [];
  for (const part of active) {
    if (!Number.isFinite(part.weight) || part.weight < 0) throw new Error('视角权重必须是非负有限数字');
    if (part.vectors.length !== rowCount) throw new Error('各视角的向量行数不一致');
    const dimension = part.vectors[0]?.length ?? 0;
    if (dimension === 0) throw new Error('视角向量为空，无法合并');
    for (const row of part.vectors) {
      if (row.length !== dimension) throw new Error('视角向量维度不一致');
    }
    sourceWeights.push(part.weight);
    dimensions.push(dimension);
  }
  const dimension = dimensions.reduce((sum, value) => sum + value, 0);
  const vectors: number[][] = [];
  for (let row = 0; row < rowCount; row += 1) {
    const concat: number[] = [];
    let normSq = 0;
    for (let partIndex = 0; partIndex < active.length; partIndex += 1) {
      const part = active[partIndex]!;
      const normalized = normalizeVector(part.vectors[row]!);
      for (const value of normalized) {
        const scaled = value * part.weight;
        concat.push(scaled);
        normSq += scaled * scaled;
      }
    }
    if (!(normSq > 1e-24) || !Number.isFinite(normSq)) {
      throw new Error('组合向量的范数为 0，无法归一化');
    }
    const norm = Math.sqrt(normSq);
    vectors.push(concat.map((value) => value / norm));
  }
  return { vectors, dimension, sourceWeights };
}

export interface ViewEmbeddingCacheKeyInput {
  serviceVersion: string;
  modelId: string;
  weightsSha256: string;
  dimension: number;
  device: string;
  dtype: string;
  batchSize: number;
  maxCharsPerView: number;
  texts: readonly string[];
}

/**
 * 单个视角嵌入的缓存键：输入文本哈希 + 文本构造规则 + 模型/运行时版本 + 批量配置。
 * 权重与视角名称不参与（它们不改变该视角的嵌入向量）；修改权重只使合并之后的阶段失效。
 */
export function viewEmbeddingCacheKey(input: ViewEmbeddingCacheKeyInput): string {
  return cacheKeyOf({
    kind: 'view-embeddings',
    version: 1,
    serviceVersion: input.serviceVersion,
    model: {
      id: input.modelId,
      weightsSha256: input.weightsSha256,
      dimension: input.dimension,
      device: input.device,
      dtype: input.dtype,
      batchSize: input.batchSize,
    },
    textRule: RUN_TEXT_RULE,
    maxCharsPerView: input.maxCharsPerView,
    textsDigest: sha256Hex(canonicalJson(input.texts)),
  });
}

export function combinedEmbeddingCacheKey(input: {
  sourceKeys: readonly string[];
  weights: readonly number[];
  lineNumbers: readonly number[];
}): string {
  return cacheKeyOf({
    kind: 'combined-embeddings',
    version: 1,
    vectorFormula: COMBINED_VECTOR_FORMULA,
    sourceKeys: input.sourceKeys,
    weights: input.weights,
    lineNumbers: input.lineNumbers,
  });
}

export interface UmapParams {
  nNeighbors: number;
  minDist: number;
  nComponents: number;
  metric: RunMetric;
  seed: number;
}

export function reductionCacheKey(input: {
  combinedKey: string;
  umap: UmapParams;
  umapVersion: string;
  serviceVersion: string;
}): string {
  return cacheKeyOf({
    kind: 'cluster-coordinates',
    version: 1,
    combinedKey: input.combinedKey,
    umap: input.umap,
    umapVersion: input.umapVersion,
    serviceVersion: input.serviceVersion,
  });
}

export function clusteringCacheKey(input: {
  reductionKey: string;
  hdbscan: HdbscanConfig;
  sklearnVersion: string;
  serviceVersion: string;
}): string {
  return cacheKeyOf({
    kind: 'hdbscan-assignments',
    version: 1,
    reductionKey: input.reductionKey,
    hdbscan: input.hdbscan,
    sklearnVersion: input.sklearnVersion,
    serviceVersion: input.serviceVersion,
  });
}

export function visualizationCacheKey(input: {
  combinedKey: string;
  nNeighbors: number;
  minDist: number;
  metric: RunMetric;
  seed: number;
  umapVersion: string;
  serviceVersion: string;
}): string {
  return cacheKeyOf({
    kind: 'visualization-coordinates',
    version: 1,
    combinedKey: input.combinedKey,
    umap: {
      nNeighbors: input.nNeighbors,
      nComponents: 2,
      minDist: input.minDist,
      metric: input.metric,
      seed: input.seed,
    },
    umapVersion: input.umapVersion,
    serviceVersion: input.serviceVersion,
  });
}
