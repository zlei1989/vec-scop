import { z } from 'zod';

/**
 * 本地 Python 计算服务的 HTTP 协议（仅 Next 服务端使用，浏览器绝不直接访问）。
 * 所有字段使用 camelCase，与 services/ml/app.py 的 Pydantic 模型保持一致。
 */

export const ML_SERVICE_NAME = 'labeling-ml' as const;
export const ML_PROTOCOL_VERSION = 1 as const;
export const ML_DEFAULT_PORT = 8765;
export const ML_DEFAULT_URL = `http://127.0.0.1:${ML_DEFAULT_PORT}`;
export const ML_MODEL_ID = 'Qwen/Qwen3-Embedding-0.6B' as const;
/** 两种设备配置都是同一份本地权重；CPU 必须由用户明确选择，不存在静默降级。 */
export const ML_DEVICE_DTYPE = { cuda: 'bfloat16', cpu: 'float32' } as const;

export const RunDeviceSchema = z.enum(['cuda', 'cpu']);
export type RunDevice = z.infer<typeof RunDeviceSchema>;
export const RunDtypeSchema = z.enum(['bfloat16', 'float32']);
export type RunDtype = z.infer<typeof RunDtypeSchema>;
export const RunMetricSchema = z.enum(['cosine', 'euclidean']);
export type RunMetric = z.infer<typeof RunMetricSchema>;

export const MlLibrariesSchema = z.object({
  torch: z.string(),
  sentenceTransformers: z.string(),
  umap: z.string(),
  scikitLearn: z.string(),
  numpy: z.string(),
});
export type MlLibraries = z.infer<typeof MlLibrariesSchema>;

export const MlModelStatusSchema = z.object({
  id: z.string(),
  path: z.string(),
  exists: z.boolean(),
  localOnly: z.literal(true),
  dimension: z.number().int().positive(),
  maxSeqLength: z.number().int().positive(),
  weightsSha256: z.string().nullable(),
  loaded: z.boolean(),
  loadedDevice: z.string().nullable(),
  loadedDtype: z.string().nullable(),
  loadError: z.string().nullable(),
});
export type MlModelStatus = z.infer<typeof MlModelStatusSchema>;

export const MlCudaStatusSchema = z.object({
  available: z.boolean(),
  deviceName: z.string().nullable(),
  totalMemoryBytes: z.number().int().nonnegative().nullable(),
  torchVersion: z.string(),
});
export type MlCudaStatus = z.infer<typeof MlCudaStatusSchema>;

export const MlHealthSchema = z.object({
  ok: z.boolean(),
  service: z.literal(ML_SERVICE_NAME),
  serviceVersion: z.string(),
  protocolVersion: z.number().int(),
  model: MlModelStatusSchema,
  cuda: MlCudaStatusSchema,
  libraries: MlLibrariesSchema,
  problems: z.array(z.string()),
});
export type MlHealth = z.infer<typeof MlHealthSchema>;

/** 返回给浏览器的健康状态：永远不抛错，不可达时 reachable=false 并给出可读原因。 */
export const MlHealthViewSchema = z.object({
  reachable: z.boolean(),
  url: z.string(),
  checkedAt: z.string(),
  health: MlHealthSchema.nullable(),
  error: z.string().nullable(),
});
export type MlHealthView = z.infer<typeof MlHealthViewSchema>;
export const MlHealthResponseSchema = z.object({ health: MlHealthViewSchema });
export type MlHealthResponse = z.infer<typeof MlHealthResponseSchema>;

export const MlLoadModelRequestSchema = z.object({
  device: RunDeviceSchema,
  dtype: RunDtypeSchema,
});
export type MlLoadModelRequest = z.infer<typeof MlLoadModelRequestSchema>;
export const MlLoadModelResponseSchema = z.object({
  model: MlModelStatusSchema,
  cuda: MlCudaStatusSchema,
  libraries: MlLibrariesSchema,
});
export type MlLoadModelResponse = z.infer<typeof MlLoadModelResponseSchema>;

export const MlEmbedRequestSchema = z.object({
  texts: z.array(z.string()).min(1).max(512),
  batchSize: z.number().int().min(1).max(64).optional(),
  device: RunDeviceSchema.optional(),
  dtype: RunDtypeSchema.optional(),
});
export type MlEmbedRequest = z.infer<typeof MlEmbedRequestSchema>;
export const MlEmbedResponseSchema = z.object({
  vectors: z.array(z.array(z.number())).min(1),
  dimension: z.number().int().positive(),
  count: z.number().int().nonnegative(),
  tokenCounts: z.array(z.number().int().nonnegative()),
  tokenTruncated: z.array(z.boolean()),
  model: MlModelStatusSchema,
});
export type MlEmbedResponse = z.infer<typeof MlEmbedResponseSchema>;

export const MlUmapEffectiveSchema = z.object({
  nNeighbors: z.number().int().min(2),
  nComponents: z.number().int().min(1),
  minDist: z.number().min(0),
  metric: RunMetricSchema,
  seed: z.number().int(),
  init: z.enum(['spectral', 'random']),
});
export type MlUmapEffective = z.infer<typeof MlUmapEffectiveSchema>;

export const MlUmapRequestSchema = z.object({
  vectors: z.array(z.array(z.number())).min(3),
  nNeighbors: z.number().int().min(2).max(1000),
  minDist: z.number().min(0).max(1),
  nComponents: z.number().int().min(1).max(200),
  metric: RunMetricSchema,
  seed: z.number().int().min(0).max(2_147_483_647),
});
export type MlUmapRequest = z.infer<typeof MlUmapRequestSchema>;
export const MlUmapResponseSchema = z.object({
  coordinates: z.array(z.array(z.number())).min(3),
  effective: MlUmapEffectiveSchema,
  umapVersion: z.string(),
  fallback: z.string().nullable(),
});
export type MlUmapResponse = z.infer<typeof MlUmapResponseSchema>;

export const MlHdbscanRequestSchema = z.object({
  coordinates: z.array(z.array(z.number())).min(2),
  minClusterSize: z.number().int().min(2),
  minSamples: z.number().int().min(1).nullable().optional(),
  clusterSelectionMethod: z.enum(['eom', 'leaf']),
  clusterSelectionEpsilon: z.number().min(0),
  allowSingleCluster: z.boolean(),
});
export type MlHdbscanRequest = z.infer<typeof MlHdbscanRequestSchema>;
export const MlHdbscanResponseSchema = z.object({
  labels: z.array(z.number().int()),
  probabilities: z.array(z.number().min(0).max(1)),
  clusterCount: z.number().int().nonnegative(),
  noiseCount: z.number().int().nonnegative(),
  sklearnVersion: z.string(),
});
export type MlHdbscanResponse = z.infer<typeof MlHdbscanResponseSchema>;

/** 错误响应的固定形状；FastAPI 的校验错误也会被映射到这里。 */
export const MlErrorBodySchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    hint: z.string().nullable().optional(),
  }),
});
