import { z } from 'zod';
import {
  MlLibrariesSchema,
  MlUmapEffectiveSchema,
  RunDeviceSchema,
  RunDtypeSchema,
  RunMetricSchema,
} from './ml';

/**
 * 聚类运行契约：配置、阶段、本地制品引用与浏览器可见的运行详情。
 * 大数组（嵌入、坐标、标签）只存在本地缓存文件里，浏览器拿到的是引用与摘要。
 */

export const RUN_MODEL_ID = 'Qwen/Qwen3-Embedding-0.6B' as const;
export const RUN_TEXT_RULE = 'fields-newline-join-v1' as const;
export const COMBINED_VECTOR_FORMULA =
  'l2norm(concat_i(weight_i * l2norm(embed_i)))' as const;
export const RUN_STAGE_ORDER = ['embed', 'reduce', 'cluster', 'visualize'] as const;
export const RUN_VIEW_WEIGHT_MAX = 100;
export const RUN_MAX_CHARS_VIEW_MIN = 200;
export const RUN_MAX_CHARS_VIEW_MAX = 2000;
export const RUN_MAX_CHARS_VIEW_DEFAULT = 1200;
export const RUN_MODEL_MAX_SEQ_LENGTH = 2048;

export const SNAPSHOT_OVERLONG_TEXT_THRESHOLD = 2000 as const;
export const SNAPSHOT_RECORD_FINDING_KINDS = ['empty-record', 'overlong-text'] as const;
export const SnapshotRecordFindingKindSchema = z.enum(SNAPSHOT_RECORD_FINDING_KINDS);
export type SnapshotRecordFindingKind = z.infer<typeof SnapshotRecordFindingKindSchema>;

/** 有效对象的记录级校验发现；不会把该对象判成无效行，也不自动排除。 */
export const SnapshotRecordFindingSchema = z.object({
  lineNumber: z.number().int().positive(),
  kind: SnapshotRecordFindingKindSchema,
  /** overlong-text 的叶子字段路径；empty-record 为 null。 */
  field: z.string().nullable(),
  message: z.string(),
});
export type SnapshotRecordFinding = z.infer<typeof SnapshotRecordFindingSchema>;

export const RUN_DEFAULTS = {
  seed: 42,
  model: {
    id: RUN_MODEL_ID,
    device: 'cuda',
    dtype: 'bfloat16',
    batchSize: 4,
    maxCharsPerView: RUN_MAX_CHARS_VIEW_DEFAULT,
  },
  umap: { nNeighbors: 15, minDist: 0.1, nComponents: 10, metric: 'cosine' },
  visualization: { nNeighbors: 15, minDist: 0.15, metric: 'cosine' },
  hdbscan: {
    minClusterSize: 5,
    minSamples: null,
    clusterSelectionMethod: 'eom',
    clusterSelectionEpsilon: 0,
    allowSingleCluster: false,
  },
} as const;

export const CacheKeySchema = z.string().regex(/^[a-f0-9]{32}$/, '缓存键格式不正确');
export type CacheKey = z.infer<typeof CacheKeySchema>;

export const CacheArtifactKindSchema = z.enum([
  'view-embeddings',
  'combined-embeddings',
  'cluster-coordinates',
  'hdbscan-assignments',
  'visualization-coordinates',
]);
export type CacheArtifactKind = z.infer<typeof CacheArtifactKindSchema>;

/** ---------- 文本视角与配置 ---------- */

export const RunViewDraftSchema = z.object({
  name: z.string().trim().min(1, '请填写视角名称').max(60, '视角名称最多 60 字'),
  fields: z
    .array(z.string().trim().min(1, '字段名不能为空').max(200, '字段名过长'))
    .min(1, '每个视角至少选择一个字段')
    .max(32, '每个视角最多选择 32 个字段')
    .refine((fields) => new Set(fields).size === fields.length, '同一视角内字段不能重复'),
  weight: z
    .number()
    .finite('视角权重必须是有限数字')
    .min(0, '视角权重必须为非负数')
    .max(RUN_VIEW_WEIGHT_MAX, `视角权重最多 ${RUN_VIEW_WEIGHT_MAX}`),
});
export type RunViewDraft = z.infer<typeof RunViewDraftSchema>;

export const RunViewSchema = RunViewDraftSchema.extend({
  id: z.string().regex(/^view_[a-z0-9]+$/),
});
export type RunView = z.infer<typeof RunViewSchema>;

export const RunViewsPreviewSchema = z.array(RunViewDraftSchema).min(1, '至少保留一个文本视角').max(12);

export const RunViewsDraftSchema = RunViewsPreviewSchema.superRefine((views, ctx) => {
  const seen = new Map<string, number>();
  views.forEach((view, index) => {
    const key = view.name.trim().toLowerCase();
    const first = seen.get(key);
    if (first !== undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [index, 'name'],
        message: `视角名称不能重复：「${view.name}」`,
      });
    } else {
      seen.set(key, index);
    }
  });
  if (!views.some((view) => view.weight > 0)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: [],
      message: '至少一个视角的权重要大于 0',
    });
  }
});

export const RunModelConfigSchema = z
  .object({
    id: z.literal(RUN_MODEL_ID),
    device: RunDeviceSchema,
    dtype: RunDtypeSchema,
    batchSize: z.number().int().min(1, '批量至少为 1').max(64, '批量最多为 64'),
    maxCharsPerView: z
      .number()
      .int()
      .min(RUN_MAX_CHARS_VIEW_MIN, `每个视角至少保留 ${RUN_MAX_CHARS_VIEW_MIN} 字符`)
      .max(RUN_MAX_CHARS_VIEW_MAX, `每个视角最多 ${RUN_MAX_CHARS_VIEW_MAX} 字符`),
  })
  .superRefine((value, ctx) => {
    if (value.device === 'cuda' && value.dtype !== 'bfloat16') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['dtype'],
        message: 'CUDA 运行固定使用 bfloat16',
      });
    }
    if (value.device === 'cpu' && value.dtype !== 'float32') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['dtype'],
        message: 'CPU 运行固定使用 float32',
      });
    }
  });
export type RunModelConfig = z.infer<typeof RunModelConfigSchema>;

export const RunModelConfigInputSchema = z
  .object({
    id: z.literal(RUN_MODEL_ID).optional(),
    device: RunDeviceSchema.optional(),
    dtype: RunDtypeSchema.optional(),
    batchSize: z.number().int().min(1).max(64).optional(),
    maxCharsPerView: z.number().int().min(RUN_MAX_CHARS_VIEW_MIN).max(RUN_MAX_CHARS_VIEW_MAX).optional(),
  })
  .superRefine((value, ctx) => {
    if (value.device && value.dtype) {
      const expected = value.device === 'cuda' ? 'bfloat16' : 'float32';
      if (value.dtype !== expected) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['dtype'],
          message: value.device === 'cuda' ? 'CUDA 运行固定使用 bfloat16' : 'CPU 运行固定使用 float32',
        });
      }
    }
  });
export type RunModelConfigInput = z.infer<typeof RunModelConfigInputSchema>;

export const UmapConfigSchema = z.object({
  nNeighbors: z.number().int().min(2, 'n_neighbors 至少为 2').max(200, 'n_neighbors 最多为 200'),
  minDist: z.number().min(0, 'min_dist 不能为负').max(1, 'min_dist 最多为 1'),
  nComponents: z.number().int().min(2, '聚类维至少为 2').max(50, '聚类维最多为 50'),
  metric: RunMetricSchema,
});
export type UmapConfig = z.infer<typeof UmapConfigSchema>;

export const UmapConfigInputSchema = z.object({
  nNeighbors: z.number().int().min(2).max(200).optional(),
  minDist: z.number().min(0).max(1).optional(),
  nComponents: z.number().int().min(2).max(50).optional(),
  metric: RunMetricSchema.optional(),
});
export type UmapConfigInput = z.infer<typeof UmapConfigInputSchema>;

export const VisualizationConfigSchema = z.object({
  nNeighbors: z.number().int().min(2, 'n_neighbors 至少为 2').max(200, 'n_neighbors 最多为 200'),
  minDist: z.number().min(0, 'min_dist 不能为负').max(1, 'min_dist 最多为 1'),
  metric: RunMetricSchema,
});
export type VisualizationConfig = z.infer<typeof VisualizationConfigSchema>;

export const VisualizationConfigInputSchema = z.object({
  nNeighbors: z.number().int().min(2).max(200).optional(),
  minDist: z.number().min(0).max(1).optional(),
  metric: RunMetricSchema.optional(),
});
export type VisualizationConfigInput = z.infer<typeof VisualizationConfigInputSchema>;

export const HdbscanConfigSchema = z.object({
  minClusterSize: z.number().int().min(2, 'min_cluster_size 至少为 2').max(100_000),
  minSamples: z.number().int().min(1, 'min_samples 至少为 1').nullable(),
  clusterSelectionMethod: z.enum(['eom', 'leaf']),
  clusterSelectionEpsilon: z.number().min(0, 'cluster_selection_epsilon 不能为负').max(1),
  allowSingleCluster: z.boolean(),
});
export type HdbscanConfig = z.infer<typeof HdbscanConfigSchema>;

export const HdbscanConfigInputSchema = z.object({
  minClusterSize: z.number().int().min(2).max(100_000).optional(),
  minSamples: z.number().int().min(1).nullable().optional(),
  clusterSelectionMethod: z.enum(['eom', 'leaf']).optional(),
  clusterSelectionEpsilon: z.number().min(0).max(1).optional(),
  allowSingleCluster: z.boolean().optional(),
});
export type HdbscanConfigInput = z.infer<typeof HdbscanConfigInputSchema>;

export const RunMembershipSchema = z.object({
  /** 本次运行明确排除的有效来源行号；无效行永远不参与，不会出现在这里。 */
  excludedLineNumbers: z
    .array(z.number().int().positive())
    .max(1_000_000, '排除行号列表过长')
    .default([]),
});
export type RunMembership = z.infer<typeof RunMembershipSchema>;

export const RunConfigSchema = z.object({
  snapshotId: z.string().min(1),
  views: z.array(RunViewSchema).min(1),
  membership: RunMembershipSchema.default({ excludedLineNumbers: [] }),
  seed: z.number().int().min(0).max(2_147_483_647),
  model: RunModelConfigSchema,
  umap: UmapConfigSchema,
  visualization: VisualizationConfigSchema,
  hdbscan: HdbscanConfigSchema,
});
export type RunConfig = z.infer<typeof RunConfigSchema>;

/**
 * 创建运行请求：只有 snapshotId 与 views 必填，其余参数缺省时使用 RUN_DEFAULTS。
 * dtype 由 device 决定（CUDA→bfloat16，CPU→float32）。
 */
export const CreateRunRequestSchema = z.object({
  snapshotId: z.string().trim().min(1, '请选择数据快照'),
  views: RunViewsDraftSchema,
  /**
   * 是否排除带校验发现的有效行由运行请求显式携带。只要快照/所选视角有 flagged 行，
   * 缺少该字段会被拒绝；空数组表示明确选择包含全部有效行。
   */
  membership: z
    .object({
      excludedLineNumbers: z
        .array(z.number().int().positive())
        .max(1_000_000, '排除行号列表过长')
        .default([]),
    })
    .optional(),
  seed: z.number().int().min(0).max(2_147_483_647).optional(),
  model: RunModelConfigInputSchema.optional(),
  umap: UmapConfigInputSchema.optional(),
  visualization: VisualizationConfigInputSchema.optional(),
  hdbscan: HdbscanConfigInputSchema.optional(),
});
export type CreateRunRequest = z.infer<typeof CreateRunRequestSchema>;

export const RunPreflightRequestSchema = z.object({
  snapshotId: z.string().trim().min(1, '请选择数据快照'),
  views: RunViewsDraftSchema,
  maxCharsPerView: z
    .number()
    .int()
    .min(RUN_MAX_CHARS_VIEW_MIN)
    .max(RUN_MAX_CHARS_VIEW_MAX)
    .optional(),
  excludedLineNumbers: z.array(z.number().int().positive()).optional(),
});
export type RunPreflightRequest = z.infer<typeof RunPreflightRequestSchema>;

export const RUN_PREFLIGHT_FINDING_KINDS = [
  'missing-field',
  'empty-view-text',
  'char-truncated',
] as const;
export const RunPreflightFindingKindSchema = z.enum(RUN_PREFLIGHT_FINDING_KINDS);
export type RunPreflightFindingKind = z.infer<typeof RunPreflightFindingKindSchema>;

export const RunPreflightFindingSchema = z.object({
  lineNumber: z.number().int().positive(),
  viewIndex: z.number().int().nonnegative(),
  viewName: z.string(),
  field: z.string().nullable(),
  kind: RunPreflightFindingKindSchema,
  message: z.string(),
  rawLength: z.number().int().nonnegative().nullable(),
  maxCharsPerView: z.number().int().positive().nullable(),
});
export type RunPreflightFinding = z.infer<typeof RunPreflightFindingSchema>;

export const RunPreflightViewSchema = z.object({
  index: z.number().int().nonnegative(),
  name: z.string(),
  fields: z.array(z.string()),
  weight: z.number(),
  active: z.boolean(),
  recordCount: z.number().int().nonnegative(),
  missingCount: z.number().int().nonnegative(),
  emptyCount: z.number().int().nonnegative(),
  truncatedCount: z.number().int().nonnegative(),
  missingByField: z.array(
    z.object({
      field: z.string(),
      missingCount: z.number().int().nonnegative(),
      lineNumbers: z.array(z.number().int().positive()),
    }),
  ),
  findings: z.array(RunPreflightFindingSchema),
});
export type RunPreflightView = z.infer<typeof RunPreflightViewSchema>;

export const RunPreflightReportSchema = z.object({
  snapshotId: z.string(),
  maxCharsPerView: z.number().int().positive(),
  recordCount: z.number().int().nonnegative(),
  includedLineNumbers: z.array(z.number().int().positive()),
  excludedLineNumbers: z.array(z.number().int().positive()),
  snapshotFindings: z.array(SnapshotRecordFindingSchema),
  views: z.array(RunPreflightViewSchema),
  /** 记录级发现或所选视角字段级发现涉及的所有有效行；成员选择必须明确保留或排除。 */
  flaggedLineNumbers: z.array(z.number().int().positive()),
});
export type RunPreflightReport = z.infer<typeof RunPreflightReportSchema>;

/** ---------- 视角文本预览 ---------- */

export const ViewPreviewRequestSchema = z.object({
  snapshotId: z.string().trim().min(1, '请选择数据快照'),
  views: RunViewsPreviewSchema,
  maxCharsPerView: z.number().int().min(RUN_MAX_CHARS_VIEW_MIN).max(RUN_MAX_CHARS_VIEW_MAX).optional(),
  previewCount: z.number().int().min(1).max(10).optional(),
});
export type ViewPreviewRequest = z.infer<typeof ViewPreviewRequestSchema>;

export const ViewPreviewSampleSchema = z.object({
  lineNumber: z.number().int().positive(),
  text: z.string(),
  rawLength: z.number().int().nonnegative(),
  missing: z.boolean(),
  truncated: z.boolean(),
  missingFields: z.array(z.string()),
});
export type ViewPreviewSample = z.infer<typeof ViewPreviewSampleSchema>;

export const ViewPreviewSchema = z.object({
  index: z.number().int().nonnegative(),
  name: z.string(),
  fields: z.array(z.string()),
  weight: z.number(),
  active: z.boolean(),
  recordCount: z.number().int().nonnegative(),
  missingCount: z.number().int().nonnegative(),
  truncatedCount: z.number().int().nonnegative(),
  usable: z.boolean(),
  missingByField: z.array(
    z.object({ field: z.string(), missingCount: z.number().int().nonnegative() }),
  ),
  previews: z.array(ViewPreviewSampleSchema),
});
export type ViewPreview = z.infer<typeof ViewPreviewSchema>;

export const ViewPreviewResponseSchema = z.object({
  snapshotId: z.string(),
  recordCount: z.number().int().nonnegative(),
  maxCharsPerView: z.number().int().positive(),
  textRule: z.literal(RUN_TEXT_RULE),
  views: z.array(ViewPreviewSchema),
});
export type ViewPreviewResponse = z.infer<typeof ViewPreviewResponseSchema>;

/** ---------- 阶段与运行记录 ---------- */

export const RunStageNameSchema = z.enum(RUN_STAGE_ORDER);
export type RunStageName = z.infer<typeof RunStageNameSchema>;

export const RunStageStatusSchema = z.enum([
  'pending',
  'running',
  'completed',
  'failed',
  'cancelled',
]);
export type RunStageStatus = z.infer<typeof RunStageStatusSchema>;

export const RunStageSchema = z.object({
  name: RunStageNameSchema,
  status: RunStageStatusSchema,
  /** 0..1；仅在 running 时有部分进度。 */
  progress: z.number().min(0).max(1),
  detail: z.string().nullable(),
  error: z.string().nullable(),
  startedAt: z.string().nullable(),
  finishedAt: z.string().nullable(),
  durationMs: z.number().int().nonnegative().nullable(),
  cacheHit: z.boolean(),
  cacheKey: CacheKeySchema.nullable(),
});
export type RunStage = z.infer<typeof RunStageSchema>;

export const RunStatusSchema = z.enum([
  'queued',
  'running',
  'completed',
  'failed',
  'cancelled',
]);
export type RunStatus = z.infer<typeof RunStatusSchema>;

export const RunModelInfoSchema = z.object({
  id: z.literal(RUN_MODEL_ID),
  device: RunDeviceSchema,
  dtype: RunDtypeSchema,
  dimension: z.number().int().positive(),
  maxSeqLength: z.number().int().positive(),
  weightsSha256: z.string().min(16),
  batchSize: z.number().int().positive(),
  maxCharsPerView: z.number().int().positive(),
  serviceVersion: z.string(),
});
export type RunModelInfo = z.infer<typeof RunModelInfoSchema>;

export const RunRuntimeSchema = z.object({
  serviceVersion: z.string(),
  libraries: MlLibrariesSchema,
});
export type RunRuntime = z.infer<typeof RunRuntimeSchema>;

export const RunSnapshotMetaSchema = z.object({
  id: z.string(),
  filename: z.string().nullable(),
  recordCount: z.number().int().nonnegative(),
  contentDigest: z.string(),
});
export type RunSnapshotMeta = z.infer<typeof RunSnapshotMetaSchema>;

/** ---------- 本地缓存制品（大数组只存在这里） ---------- */

export const ViewEmbeddingsArtifactSchema = z.object({
  schemaVersion: z.literal(1),
  kind: z.literal('view-embeddings'),
  cacheKey: CacheKeySchema,
  createdAt: z.string(),
  textRule: z.literal(RUN_TEXT_RULE),
  maxCharsPerView: z.number().int().positive(),
  model: z.object({
    id: z.literal(RUN_MODEL_ID),
    weightsSha256: z.string(),
    dimension: z.number().int().positive(),
    device: RunDeviceSchema,
    dtype: RunDtypeSchema,
    batchSize: z.number().int().positive(),
    serviceVersion: z.string(),
  }),
  lineNumbers: z.array(z.number().int().positive()),
  dimension: z.number().int().positive(),
  normalized: z.literal(true),
  vectors: z.array(z.array(z.number())),
  missing: z.array(z.boolean()),
  charTruncated: z.array(z.boolean()),
  tokenTruncated: z.array(z.boolean()),
  tokenCounts: z.array(z.number().int().nonnegative()),
});
export type ViewEmbeddingsArtifact = z.infer<typeof ViewEmbeddingsArtifactSchema>;

export const CombinedEmbeddingsArtifactSchema = z.object({
  schemaVersion: z.literal(1),
  kind: z.literal('combined-embeddings'),
  cacheKey: CacheKeySchema,
  createdAt: z.string(),
  lineNumbers: z.array(z.number().int().positive()),
  dimension: z.number().int().positive(),
  normalized: z.literal(true),
  vectorFormula: z.literal(COMBINED_VECTOR_FORMULA),
  sourceKeys: z.array(CacheKeySchema),
  weights: z.array(z.number()),
  partDimensions: z.array(z.number().int().positive()),
  vectors: z.array(z.array(z.number())),
});
export type CombinedEmbeddingsArtifact = z.infer<typeof CombinedEmbeddingsArtifactSchema>;

export const ClusterCoordinatesArtifactSchema = z.object({
  schemaVersion: z.literal(1),
  kind: z.literal('cluster-coordinates'),
  cacheKey: CacheKeySchema,
  createdAt: z.string(),
  lineNumbers: z.array(z.number().int().positive()),
  dimensions: z.number().int().positive(),
  coordinates: z.array(z.array(z.number())),
  requested: UmapConfigSchema,
  effective: MlUmapEffectiveSchema,
  umapVersion: z.string(),
});
export type ClusterCoordinatesArtifact = z.infer<typeof ClusterCoordinatesArtifactSchema>;

export const HdbscanAssignmentsArtifactSchema = z.object({
  schemaVersion: z.literal(1),
  kind: z.literal('hdbscan-assignments'),
  cacheKey: CacheKeySchema,
  createdAt: z.string(),
  lineNumbers: z.array(z.number().int().positive()),
  labels: z.array(z.number().int()),
  /** 成员强度（sklearn HDBSCAN 的 probabilities_，0..1），噪声行为 -1。 */
  probabilities: z.array(z.number().min(0).max(1)),
  clusterCount: z.number().int().nonnegative(),
  noiseCount: z.number().int().nonnegative(),
  params: HdbscanConfigSchema,
  sklearnVersion: z.string(),
});
export type HdbscanAssignmentsArtifact = z.infer<typeof HdbscanAssignmentsArtifactSchema>;

export const VisualizationCoordinatesArtifactSchema = z.object({
  schemaVersion: z.literal(1),
  kind: z.literal('visualization-coordinates'),
  cacheKey: CacheKeySchema,
  createdAt: z.string(),
  lineNumbers: z.array(z.number().int().positive()),
  dimensions: z.literal(2),
  coordinates: z.array(z.array(z.number())),
  requested: VisualizationConfigSchema,
  effective: MlUmapEffectiveSchema,
  umapVersion: z.string(),
});
export type VisualizationCoordinatesArtifact = z.infer<
  typeof VisualizationCoordinatesArtifactSchema
>;

/** ---------- 运行记录里的制品引用 ---------- */

export const RunArtifactRefSchema = z.object({
  cacheKey: CacheKeySchema,
  /** 相对数据目录的 POSIX 路径，例如 cache/cluster-coordinates/<key>.json */
  path: z.string().min(1),
  recordCount: z.number().int().nonnegative(),
  byteSize: z.number().int().nonnegative(),
});
export type RunArtifactRef = z.infer<typeof RunArtifactRefSchema>;

export const RunViewArtifactSchema = z.object({
  viewId: z.string(),
  skipped: z.boolean(),
  cacheKey: CacheKeySchema.nullable(),
  path: z.string().nullable(),
  dimension: z.number().int().positive().nullable(),
  recordCount: z.number().int().nonnegative(),
  missingCount: z.number().int().nonnegative(),
  truncatedCount: z.number().int().nonnegative(),
});
export type RunViewArtifact = z.infer<typeof RunViewArtifactSchema>;

export const RunCombinedArtifactSchema = RunArtifactRefSchema.extend({
  dimension: z.number().int().positive(),
  viewIds: z.array(z.string()),
  weights: z.array(z.number()),
  vectorFormula: z.literal(COMBINED_VECTOR_FORMULA),
});
export type RunCombinedArtifact = z.infer<typeof RunCombinedArtifactSchema>;

export const RunReductionArtifactSchema = RunArtifactRefSchema.extend({
  dimensions: z.number().int().positive(),
  requested: UmapConfigSchema,
  effective: MlUmapEffectiveSchema,
});
export type RunReductionArtifact = z.infer<typeof RunReductionArtifactSchema>;

export const RunClusteringArtifactSchema = RunArtifactRefSchema.extend({
  clusterCount: z.number().int().nonnegative(),
  noiseCount: z.number().int().nonnegative(),
});
export type RunClusteringArtifact = z.infer<typeof RunClusteringArtifactSchema>;

export const RunVisualizationArtifactSchema = RunArtifactRefSchema.extend({
  dimensions: z.literal(2),
  requested: VisualizationConfigSchema,
  effective: MlUmapEffectiveSchema,
});
export type RunVisualizationArtifact = z.infer<typeof RunVisualizationArtifactSchema>;

export const RunArtifactsSchema = z.object({
  views: z.array(RunViewArtifactSchema),
  combined: RunCombinedArtifactSchema.nullable(),
  reduction: RunReductionArtifactSchema.nullable(),
  clustering: RunClusteringArtifactSchema.nullable(),
  visualization: RunVisualizationArtifactSchema.nullable(),
});
export type RunArtifacts = z.infer<typeof RunArtifactsSchema>;

export const RunStatsSchema = z.object({
  recordCount: z.number().int().nonnegative(),
  combinedDimension: z.number().int().positive().nullable(),
  clusterCount: z.number().int().nonnegative().nullable(),
  noiseCount: z.number().int().nonnegative().nullable(),
  noiseRatio: z.number().min(0).max(1).nullable(),
});
export type RunStats = z.infer<typeof RunStatsSchema>;

export const RunRecordSchema = z.object({
  schemaVersion: z.literal(1),
  id: z.string().regex(/^run_[a-zA-Z0-9-]+$/),
  createdAt: z.string(),
  updatedAt: z.string(),
  /** 每次持久化递增，SSE 用来判断是否有变化。 */
  revision: z.number().int().nonnegative(),
  snapshot: RunSnapshotMetaSchema,
  config: RunConfigSchema,
  status: RunStatusSchema,
  stages: z.array(RunStageSchema).length(RUN_STAGE_ORDER.length),
  failedStage: RunStageNameSchema.nullable(),
  error: z.string().nullable(),
  /** 非空表示已接受协作式取消请求，将在当前阶段边界生效；完成后不回退此标记。 */
  cancelRequestedAt: z.string().nullable().default(null),
  warnings: z.array(z.string()),
  stats: RunStatsSchema,
  artifacts: RunArtifactsSchema,
  model: RunModelInfoSchema.nullable(),
  runtime: RunRuntimeSchema.nullable(),
});
export type RunRecord = z.infer<typeof RunRecordSchema>;

/** ---------- 浏览器运行详情（不含嵌入向量） ---------- */

export const RunMemberPreviewSchema = z.object({
  lineNumber: z.number().int().positive(),
  preview: z.string(),
  probability: z.number(),
});
export type RunMemberPreview = z.infer<typeof RunMemberPreviewSchema>;

export const RunClusterSchema = z.object({
  id: z.number().int().nonnegative(),
  size: z.number().int().nonnegative(),
  meanProbability: z.number(),
  representatives: z.array(RunMemberPreviewSchema),
});
export type RunCluster = z.infer<typeof RunClusterSchema>;

export const RunPointSchema = z.object({
  lineNumber: z.number().int().positive(),
  x: z.number(),
  y: z.number(),
  /** -1 表示 HDBSCAN 噪声；噪声不是标签。 */
  cluster: z.number().int().min(-1),
  probability: z.number(),
  preview: z.string(),
});
export type RunPoint = z.infer<typeof RunPointSchema>;

export const RunViewTruncationSchema = z.object({
  viewId: z.string(),
  viewName: z.string(),
  charTruncated: z.boolean(),
  tokenTruncated: z.boolean(),
});
export type RunViewTruncation = z.infer<typeof RunViewTruncationSchema>;

/** 实际参与运行的每个被截断来源行；同时给出字符与 token 两种标记。 */
export const RunRowTruncationSchema = z.object({
  lineNumber: z.number().int().positive(),
  charTruncated: z.boolean(),
  tokenTruncated: z.boolean(),
  views: z.array(RunViewTruncationSchema),
});
export type RunRowTruncation = z.infer<typeof RunRowTruncationSchema>;

export const RunTruncationReportSchema = z.object({
  evaluatedRowCount: z.number().int().nonnegative(),
  truncatedRowCount: z.number().int().nonnegative(),
  rows: z.array(RunRowTruncationSchema),
});
export type RunTruncationReport = z.infer<typeof RunTruncationReportSchema>;

export const RunDetailSchema = RunRecordSchema.extend({
  points: z.array(RunPointSchema),
  clusters: z.array(RunClusterSchema),
  noiseMembers: z.array(RunMemberPreviewSchema),
  truncation: RunTruncationReportSchema,
  detailError: z.string().nullable(),
});
export type RunDetail = z.infer<typeof RunDetailSchema>;

export const RunListResponseSchema = z.object({ runs: z.array(RunRecordSchema) });
export type RunListResponse = z.infer<typeof RunListResponseSchema>;
export const RunResponseSchema = z.object({ run: RunDetailSchema });
export type RunResponse = z.infer<typeof RunResponseSchema>;
export const RetryRunResponseSchema = RunResponseSchema;
export type RetryRunResponse = z.infer<typeof RetryRunResponseSchema>;

/** SSE 事件负载：`event: run`，data 为 { run: RunDetail }。 */
export const RunStreamPayloadSchema = z.object({ run: RunDetailSchema });
export type RunStreamPayload = z.infer<typeof RunStreamPayloadSchema>;
