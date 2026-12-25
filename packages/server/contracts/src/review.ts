import { z } from 'zod';

/**
 * 票 03：簇样本、LLM 标签草稿、人工复核、标签体系、行级覆写与审计。
 *
 * 数据按「数据集（快照）」持久化：标签体系、行级覆写与审计是数据集级的，
 * 会随同一快照的新运行保留；簇绑定、样本、建议是运行级的（簇 ID 只在运行内有效）。
 * 所有 LLM 建议只是草稿；只有人工接受后的 cluster.labelId 或 rowOverride 才产生最终标签。
 */

export const REVIEW_SCHEMA_VERSION = 1 as const;
export const REVIEW_SAMPLE_LIMIT = 10 as const;
export const REVIEW_NOTE_MAX = 500;
export const REVIEW_TEXT_MAX = 1000;

export const REVIEW_SAMPLE_REASONS = ['random', 'representative', 'diverse', 'manual'] as const;
export const SampleReasonSchema = z.enum(REVIEW_SAMPLE_REASONS);
export type SampleReason = z.infer<typeof SampleReasonSchema>;

export const REVIEW_CONFIDENCE_VALUES = ['high', 'medium', 'low'] as const;
export const SuggestionConfidenceSchema = z.enum(REVIEW_CONFIDENCE_VALUES);
export type SuggestionConfidence = z.infer<typeof SuggestionConfidenceSchema>;

/** 单条抽样：reasons 至少一个，标明随机 / 代表（高成员强度或靠中心）/ 差异 / 人工加入。 */
export const ReviewSampleSchema = z.object({
  sampleNo: z.number().int().positive(),
  lineNumber: z.number().int().positive(),
  /** 构造后的样本文本的短预览（给卡片展示）。 */
  preview: z.string(),
  /** 实际随请求发送的完整样本文本（与运行视角构造一致）。 */
  text: z.string(),
  probability: z.number(),
  /** 到簇中心（聚类 UMAP 坐标）的欧氏距离；坐标制品缺失时为 null。 */
  distanceToCentroid: z.number().nullable(),
  reasons: z.array(SampleReasonSchema).min(1),
});
export type ReviewSample = z.infer<typeof ReviewSampleSchema>;

export const SampleHistoryEntrySchema = z.object({
  id: z.string().regex(/^smh_[a-zA-Z0-9-]+$/),
  at: z.string(),
  action: z.enum(['generate', 'regenerate', 'replace']),
  seed: z.number().int(),
  lineNumbers: z.array(z.number().int().positive()),
  note: z.string().nullable(),
  detail: z.string().nullable(),
});
export type SampleHistoryEntry = z.infer<typeof SampleHistoryEntrySchema>;

export const SampleSetSchema = z.object({
  clusterId: z.number().int().nonnegative(),
  seed: z.number().int(),
  createdAt: z.string(),
  updatedAt: z.string(),
  items: z.array(ReviewSampleSchema).max(REVIEW_SAMPLE_LIMIT),
  history: z.array(SampleHistoryEntrySchema),
});
export type SampleSet = z.infer<typeof SampleSetSchema>;

/** 手工标签草稿（创建 / 编辑后再接受）。定义与条件可为空，名称必填。 */
export const LabelDraftSchema = z.object({
  name: z.string().trim().min(1, '请填写标签名称').max(80, '标签名称最多 80 字'),
  definition: z.string().trim().max(REVIEW_TEXT_MAX, `标签定义最多 ${REVIEW_TEXT_MAX} 字`).default(''),
  includeWhen: z
    .array(z.string().trim().min(1, '包含条件不能为空').max(300, '单条包含条件最多 300 字'))
    .max(10, '包含条件最多 10 条')
    .default([]),
  excludeWhen: z
    .array(z.string().trim().min(1, '排除条件不能为空').max(300, '单条排除条件最多 300 字'))
    .max(10, '排除条件最多 10 条')
    .default([]),
});
export type LabelDraft = z.infer<typeof LabelDraftSchema>;

/** 数据集标签体系里的一个标签；同一数据集内按规范化名称唯一。 */
export const LabelSchema = LabelDraftSchema.extend({
  id: z.string().regex(/^label_[a-zA-Z0-9-]+$/),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type LabelDefinition = z.infer<typeof LabelSchema>;

/**
 * 大模型返回的结构化建议（严格校验，不允许多余字段）。
 * basedOnSamples 是本次请求中的 sampleNo 列表。
 */
export const LlmSuggestionSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    definition: z.string().trim().min(1).max(REVIEW_TEXT_MAX),
    includeWhen: z.array(z.string().trim().min(1).max(300)).min(1).max(10),
    excludeWhen: z.array(z.string().trim().min(1).max(300)).min(1).max(10),
    confidence: SuggestionConfidenceSchema,
    possibleMixed: z.boolean(),
    basedOnSamples: z.array(z.number().int().positive()).min(1).max(REVIEW_SAMPLE_LIMIT),
  })
  .strict();
export type LlmSuggestion = z.infer<typeof LlmSuggestionSchema>;

export const LlmMessageSchema = z.object({
  role: z.enum(['system', 'user']),
  content: z.string(),
});
export type LlmMessage = z.infer<typeof LlmMessageSchema>;

/** 真正发送给聊天补全端点的 JSON 请求体（不含密钥）；预览与实际请求是同一个对象。 */
export const LlmRequestBodySchema = z.object({
  model: z.string().min(1),
  messages: z.array(LlmMessageSchema).min(2),
  temperature: z.number(),
  stream: z.boolean(),
});
export type LlmRequestBody = z.infer<typeof LlmRequestBodySchema>;

/** 请求时发送的样本快照：sampleNo 与 body 中样本编号一致；lineNumber 仅本地留档，不发送。 */
export const SuggestionSampleSchema = z.object({
  sampleNo: z.number().int().positive(),
  lineNumber: z.number().int().positive(),
  text: z.string(),
});
export type SuggestionSample = z.infer<typeof SuggestionSampleSchema>;

export const SuggestionReviewStatusSchema = z.enum(['draft', 'accepted', 'rejected', 'superseded']);
export type SuggestionReviewStatus = z.infer<typeof SuggestionReviewStatusSchema>;

export const SuggestionAttemptSchema = z.object({
  id: z.string().regex(/^sug_[a-zA-Z0-9-]+$/),
  clusterId: z.number().int().nonnegative(),
  createdAt: z.string(),
  /** 仅记录非敏感的服务端配置：Base URL 与模型名；绝不保存 API Key。 */
  provider: z.object({ baseUrl: z.string(), model: z.string() }),
  request: LlmRequestBodySchema,
  samples: z.array(SuggestionSampleSchema),
  status: z.enum(['succeeded', 'failed']),
  suggestion: LlmSuggestionSchema.nullable(),
  /** 助手返回的原始 content（过长时截断）；失败时为可用的诊断内容。 */
  rawContent: z.string().nullable(),
  error: z.string().nullable(),
  reviewStatus: SuggestionReviewStatusSchema.nullable(),
  acceptedLabelId: z.string().nullable(),
  note: z.string().nullable(),
});
export type SuggestionAttempt = z.infer<typeof SuggestionAttemptSchema>;

export const ClusterReviewStateSchema = z.object({
  clusterId: z.number().int().nonnegative(),
  /** 人工接受并绑定到该簇的标签；null 表示尚未复核确认。 */
  labelId: z.string().nullable(),
  acceptedAt: z.string().nullable(),
  acceptedSource: z.enum(['suggestion', 'existing-label', 'manual-label']).nullable(),
  samples: SampleSetSchema.nullable(),
  attempts: z.array(SuggestionAttemptSchema),
  /** 当前仍为草稿（尚未接受/拒绝/替换）的建议 ID。 */
  activeSuggestionId: z.string().nullable(),
});
export type ClusterReviewState = z.infer<typeof ClusterReviewStateSchema>;

export const ReviewNoteSchema = z.string().trim().max(REVIEW_NOTE_MAX, `备注最多 ${REVIEW_NOTE_MAX} 字`);
export const ReviewSuggestionIdSchema = z.string().regex(/^sug_[a-zA-Z0-9-]+$/, '建议 ID 格式不正确');
export const ReviewLabelIdSchema = z.string().regex(/^label_[a-zA-Z0-9-]+$/, '标签 ID 格式不正确');

/**
 * 票 04：按种子拆分出的复核子组。
 *
 * 子组按「快照行身份」保留（lineNumbers），不伪造新的 HDBSCAN 簇，也不改写原簇归属。
 * 子组标签的优先级高于簇标签；`originRunId` / `originClusterId` 只记录来源，
 * 是否在某次运行中生效由该运行的 `RunReviewState.subgroupIds` 决定（旧运行不受后来拆分影响）。
 */
export const ReviewSubgroupSchema = z.object({
  id: z.string().regex(/^grp_[a-zA-Z0-9-]+$/),
  labelId: ReviewLabelIdSchema,
  seedLineNumbers: z.array(z.number().int().positive()).min(1),
  lineNumbers: z.array(z.number().int().positive()).min(1),
  originRunId: z.string(),
  originClusterId: z.number().int().nonnegative(),
  createdAt: z.string(),
  updatedAt: z.string(),
  note: z.string().nullable(),
});
export type ReviewSubgroup = z.infer<typeof ReviewSubgroupSchema>;

/** 保护对的一侧：标签 + 该标签已确认的锚点行。锚点按快照行身份保留。 */
export const ProtectedPairSideSchema = z.object({
  labelId: ReviewLabelIdSchema,
  anchors: z.array(z.number().int().positive()).min(1).max(20),
});
export type ProtectedPairSide = z.infer<typeof ProtectedPairSideSchema>;

/** 受保护（不可合并）的标签对：两侧各至少一个已确认锚点。 */
export const ProtectedPairSchema = z.object({
  id: z.string().regex(/^pair_[a-zA-Z0-9-]+$/),
  sides: z.tuple([ProtectedPairSideSchema, ProtectedPairSideSchema]),
  createdAt: z.string(),
  updatedAt: z.string(),
  note: z.string().nullable(),
});
export type ProtectedPair = z.infer<typeof ProtectedPairSchema>;

export const RunReviewStateSchema = z.object({
  runId: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  /** key 为簇 ID 的十进制字符串。 */
  clusters: z.record(z.string(), ClusterReviewStateSchema),
  /** 本运行生效的子组 ID（按该运行初始化时确认的分区快照；旧运行不会被后来的拆分改写）。 */
  subgroupIds: z.array(z.string()).default([]),
  /** 初始化时是否已按同一快照的既有复核结果做过子组继承。 */
  subgroupsCarried: z.boolean().default(false),
});
export type RunReviewState = z.infer<typeof RunReviewStateSchema>;

/** 行级覆写（优先级高于已接受簇标签）；labelId=null 表示显式标为未归类。 */
export const RowOverrideSchema = z.object({
  lineNumber: z.number().int().positive(),
  labelId: z.string().nullable(),
  note: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type RowOverride = z.infer<typeof RowOverrideSchema>;

export const AUDIT_ACTIONS = [
  'samples-generated',
  'samples-regenerated',
  'sample-replaced',
  'suggestion-requested',
  'suggestion-succeeded',
  'suggestion-failed',
  'suggestion-rejected',
  'label-created',
  'label-updated',
  'subgroup-label-updated',
  'cluster-label-accepted',
  'row-override-set',
  'row-override-cleared',
  'split-applied',
  'protected-pair-created',
  'protected-pair-updated',
  'protected-pair-removed',
  'subgroups-carried',
] as const;
export const AuditActionSchema = z.enum(AUDIT_ACTIONS);
export type AuditAction = z.infer<typeof AuditActionSchema>;

export const AuditEventSchema = z.object({
  id: z.string().regex(/^aud_[a-zA-Z0-9-]+$/),
  at: z.string(),
  snapshotId: z.string(),
  runId: z.string().nullable(),
  clusterId: z.number().int().nonnegative().nullable(),
  lineNumber: z.number().int().positive().nullable(),
  action: AuditActionSchema,
  labelId: z.string().nullable(),
  note: z.string().nullable(),
  summary: z.string(),
});
export type AuditEvent = z.infer<typeof AuditEventSchema>;

/** 落盘的复核状态：data/reviews/<snapshotId>.json。 */
export const ReviewStateSchema = z.object({
  schemaVersion: z.literal(REVIEW_SCHEMA_VERSION),
  snapshotId: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  revision: z.number().int().nonnegative(),
  labels: z.array(LabelSchema),
  rowOverrides: z.array(RowOverrideSchema),
  /** 数据集级子组定义；每个运行通过 RunReviewState.subgroupIds 选择其中生效的划分。 */
  subgroups: z.array(ReviewSubgroupSchema).default([]),
  /** 数据集级受保护标签对（按快照保留，供发布前硬校验）。 */
  protectedPairs: z.array(ProtectedPairSchema).default([]),
  runs: z.record(z.string(), RunReviewStateSchema),
  audit: z.array(AuditEventSchema),
});
export type ReviewState = z.infer<typeof ReviewStateSchema>;

/** ---------- 票 04：保护对、锚点与硬冲突检查 ---------- */

export const ProtectedPairSidesInputSchema = z.tuple([
  ProtectedPairSideSchema,
  ProtectedPairSideSchema,
]);
export type ProtectedPairSidesInput = z.infer<typeof ProtectedPairSidesInputSchema>;

export const CreateProtectedPairActionSchema = z.object({
  action: z.literal('create-protected-pair'),
  sides: ProtectedPairSidesInputSchema,
  note: ReviewNoteSchema.optional(),
});

export const UpdateProtectedPairActionSchema = z.object({
  action: z.literal('update-protected-pair'),
  pairId: z.string().regex(/^pair_[a-zA-Z0-9-]+$/, '保护对 ID 格式不正确'),
  sides: ProtectedPairSidesInputSchema,
  note: ReviewNoteSchema.optional(),
});

export const RemoveProtectedPairActionSchema = z.object({
  action: z.literal('remove-protected-pair'),
  pairId: z.string().regex(/^pair_[a-zA-Z0-9-]+$/, '保护对 ID 格式不正确'),
  note: ReviewNoteSchema.optional(),
});

export const PROTECTION_CONFLICT_KINDS = [
  'cluster-mixed',
  'subgroup-mixed',
  'row-contradiction',
  'anchor-mismatch',
] as const;
export const ProtectionConflictKindSchema = z.enum(PROTECTION_CONFLICT_KINDS);
export type ProtectionConflictKind = z.infer<typeof ProtectionConflictKindSchema>;

/**
 * 只有规格里列出的硬约束会阻断发布：未拆分的簇 / 生效子组混入两侧锚点，
 * 或锚点本身已不再确认属于对应标签（保护对失效）。非锚点的行级覆写矛盾要报告，
 * 但只是 warning，不作为额外的无条件发布阻断。
 */
export const PROTECTION_BLOCKING_CONFLICT_KINDS = [
  'cluster-mixed',
  'subgroup-mixed',
  'anchor-mismatch',
] as const;
export const ProtectionConflictSeveritySchema = z.enum(['blocking', 'warning']);
export type ProtectionConflictSeverity = z.infer<typeof ProtectionConflictSeveritySchema>;

export const PROTECTION_RESOLUTIONS = [
  'split-cluster',
  'override-row',
  'rebind-cluster',
  'remove-pair',
] as const;
export const ProtectionResolutionSchema = z.enum(PROTECTION_RESOLUTIONS);
export type ProtectionResolution = z.infer<typeof ProtectionResolutionSchema>;

/** 一条可读的阻断冲突：具体到簇 / 子组 / 行，以及可用的解决入口。 */
export const ProtectionConflictSchema = z.object({
  id: z.string(),
  pairId: z.string(),
  kind: ProtectionConflictKindSchema,
  severity: ProtectionConflictSeveritySchema,
  message: z.string(),
  clusterId: z.number().int().min(-1).nullable(),
  subgroupId: z.string().nullable(),
  /** 保护对两侧标签（顺序与 pair.sides 一致）。 */
  labelIds: z.tuple([z.string(), z.string()]),
  /** 冲突涉及的具体行（锚点行或与所属组标签相反的人工覆写行）。 */
  lineNumbers: z.array(z.number().int().positive()),
  sideAAnchors: z.array(z.number().int().positive()),
  sideBAnchors: z.array(z.number().int().positive()),
  resolutions: z.array(ProtectionResolutionSchema),
});
export type ProtectionConflict = z.infer<typeof ProtectionConflictSchema>;

export const ProtectedPairViewSchema = z.object({
  id: z.string(),
  sides: z.tuple([
    z.object({
      labelId: z.string(),
      labelName: z.string(),
      anchors: z.array(z.number().int().positive()),
    }),
    z.object({
      labelId: z.string(),
      labelName: z.string(),
      anchors: z.array(z.number().int().positive()),
    }),
  ]),
  createdAt: z.string(),
  updatedAt: z.string(),
  note: z.string().nullable(),
  conflictIds: z.array(z.string()),
  blockingConflictIds: z.array(z.string()),
  warningIds: z.array(z.string()),
});
export type ProtectedPairView = z.infer<typeof ProtectedPairViewSchema>;

/** 供 UI 自动建议锚点的已确认行（按标签分组；优先来自本运行簇样本）。 */
export const AnchorSuggestionSchema = z.object({
  labelId: z.string(),
  labelName: z.string(),
  lineNumbers: z.array(z.number().int().positive()),
});
export type AnchorSuggestion = z.infer<typeof AnchorSuggestionSchema>;

export const ProtectionReportSchema = z.object({
  runId: z.string(),
  snapshotId: z.string(),
  checkedAt: z.string(),
  pairs: z.array(ProtectedPairViewSchema),
  conflicts: z.array(ProtectionConflictSchema),
  /** 存在任一冲突即阻断（发布前硬校验的输入）。 */
  blocking: z.boolean(),
  confirmedRowCount: z.number().int().nonnegative(),
  confirmedLabelCount: z.number().int().nonnegative(),
  anchorSuggestions: z.array(AnchorSuggestionSchema),
});
export type ProtectionReport = z.infer<typeof ProtectionReportSchema>;

export const ProtectionResponseSchema = z.object({ protection: ProtectionReportSchema });
export type ProtectionResponse = z.infer<typeof ProtectionResponseSchema>;

export const PUBLISH_BLOCKER_CODES = ['no-confirmed-labels', 'protected-pair-conflict'] as const;
export const PublishBlockerCodeSchema = z.enum(PUBLISH_BLOCKER_CODES);
export type PublishBlockerCode = z.infer<typeof PublishBlockerCodeSchema>;

export const PublishBlockerSchema = z.object({
  code: PublishBlockerCodeSchema,
  message: z.string(),
  pairId: z.string().nullable(),
  conflictId: z.string().nullable(),
});
export type PublishBlocker = z.infer<typeof PublishBlockerSchema>;

/** 票 04 对 05 的共享发布门禁：无确认标签或任一保护冲突即 allowed=false。 */
export const PublishGateSchema = z.object({
  runId: z.string(),
  snapshotId: z.string(),
  checkedAt: z.string(),
  allowed: z.boolean(),
  blockers: z.array(PublishBlockerSchema),
  protection: ProtectionReportSchema,
});
export type PublishGate = z.infer<typeof PublishGateSchema>;

/** ---------- 浏览器视图 ---------- */

export const LlmAvailabilitySchema = z.object({
  configured: z.boolean(),
  baseUrl: z.string(),
  model: z.string(),
  apiKeyConfigured: z.boolean(),
});
export type LlmAvailability = z.infer<typeof LlmAvailabilitySchema>;

export const ClusterReviewViewSchema = ClusterReviewStateSchema.extend({
  /** 若此刻请求建议，将发送的完整请求体；未配置 LLM 或没有样本时为 null。 */
  pendingRequest: LlmRequestBodySchema.nullable(),
  pendingUnavailableReason: z.string().nullable(),
});
export type ClusterReviewView = z.infer<typeof ClusterReviewViewSchema>;

export const NoiseReviewRowSchema = z.object({
  lineNumber: z.number().int().positive(),
  preview: z.string(),
  probability: z.number(),
  overridden: z.boolean(),
  effectiveLabelId: z.string().nullable(),
  effectiveLabelName: z.string().nullable(),
});
export type NoiseReviewRow = z.infer<typeof NoiseReviewRowSchema>;

export const RunReviewViewSchema = z.object({
  runId: z.string(),
  snapshotId: z.string(),
  revision: z.number().int().nonnegative(),
  labels: z.array(LabelSchema),
  clusters: z.array(ClusterReviewViewSchema),
  overrides: z.array(RowOverrideSchema),
  /** 本运行生效的复核子组（override > subgroup > cluster > none）。 */
  subgroups: z.array(ReviewSubgroupSchema),
  /** 数据集级受保护标签对（锚点为已确认行）。 */
  protectedPairs: z.array(ProtectedPairSchema),
  /** 当前运行的硬冲突检查结果；尚未完成聚类时为 null。 */
  protection: ProtectionReportSchema.nullable(),
  noise: z.array(NoiseReviewRowSchema),
  llm: LlmAvailabilitySchema,
  audit: z.array(AuditEventSchema),
});
export type RunReviewView = z.infer<typeof RunReviewViewSchema>;

export const EffectiveLabelAssignmentSchema = z.object({
  lineNumber: z.number().int().positive(),
  /** -1 为噪声（永远不会自动获得簇标签）。 */
  clusterId: z.number().int().min(-1),
  labelId: z.string().nullable(),
  labelName: z.string().nullable(),
  /** 优先级：override > subgroup > cluster > none。 */
  source: z.enum(['override', 'subgroup', 'cluster', 'none']),
  overridden: z.boolean(),
  explicitlyUnclassified: z.boolean(),
  /** 该行在本运行生效的复核子组 ID；未归属任何子组时为 null（与 source 独立）。 */
  subgroupId: z.string().nullable(),
});
export type EffectiveLabelAssignment = z.infer<typeof EffectiveLabelAssignmentSchema>;

/** ---------- 复核动作（POST /api/runs/[id]/review） ---------- */

export const RegenerateSamplesActionSchema = z.object({
  action: z.literal('regenerate-samples'),
  clusterId: z.number().int().nonnegative(),
  seed: z.number().int().min(0).max(2_147_483_647).optional(),
  note: ReviewNoteSchema.optional(),
});

export const ReplaceSampleActionSchema = z.object({
  action: z.literal('replace-sample'),
  clusterId: z.number().int().nonnegative(),
  removeLineNumber: z.number().int().positive(),
  addLineNumber: z.number().int().positive().optional(),
  note: ReviewNoteSchema.optional(),
});

export const RequestSuggestionActionSchema = z.object({
  action: z.literal('request-suggestion'),
  clusterId: z.number().int().nonnegative(),
});

export const RejectSuggestionActionSchema = z.object({
  action: z.literal('reject-suggestion'),
  clusterId: z.number().int().nonnegative(),
  suggestionId: ReviewSuggestionIdSchema,
  note: ReviewNoteSchema.optional(),
});

export const AcceptSuggestionActionSchema = z.object({
  action: z.literal('accept-suggestion'),
  clusterId: z.number().int().nonnegative(),
  suggestionId: ReviewSuggestionIdSchema,
  edits: LabelDraftSchema.optional(),
  note: ReviewNoteSchema.optional(),
});

export const BindLabelActionSchema = z.object({
  action: z.literal('bind-label'),
  clusterId: z.number().int().nonnegative(),
  labelId: ReviewLabelIdSchema,
  note: ReviewNoteSchema.optional(),
});

export const CreateLabelActionSchema = z.object({
  action: z.literal('create-label'),
  clusterId: z.number().int().nonnegative(),
  label: LabelDraftSchema,
  note: ReviewNoteSchema.optional(),
});

/** 按稳定标签 ID 编辑名称/定义/条件；引用该 ID 的簇、子组、覆写、保护对与锚点会同步显示新名称。 */
export const UpdateLabelActionSchema = z.object({
  action: z.literal('update-label'),
  labelId: ReviewLabelIdSchema,
  label: LabelDraftSchema,
  note: ReviewNoteSchema.optional(),
});

export const OverrideRowActionSchema = z.object({
  action: z.literal('override-row'),
  lineNumber: z.number().int().positive(),
  labelId: ReviewLabelIdSchema.nullable(),
  note: ReviewNoteSchema.optional(),
});

export const ClearRowOverrideActionSchema = z.object({
  action: z.literal('clear-row-override'),
  lineNumber: z.number().int().positive(),
  note: ReviewNoteSchema.optional(),
});

/** ---------- 票 04：种子拆分 ---------- */

/** 拆分的一侧：种子行 + 已有标签 ID 或一个新建/更新的标签草稿（二选一）。 */
export const SplitSideInputSchema = z
  .object({
    seedLineNumbers: z
      .array(z.number().int().positive())
      .min(1, '每一侧至少选择 1 个种子样本')
      .max(10, '每一侧最多选择 10 个种子样本'),
    labelId: ReviewLabelIdSchema.optional(),
    label: LabelDraftSchema.optional(),
  })
  .superRefine((value, ctx) => {
    const hasId = value.labelId !== undefined;
    const hasDraft = value.label !== undefined;
    if (hasId === hasDraft) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['labelId'],
        message: '每一侧必须且只能指定已有标签（labelId）或新标签草稿（label）之一',
      });
    }
  });
export type SplitSideInput = z.infer<typeof SplitSideInputSchema>;

export const SplitSidesSchema = z.tuple([SplitSideInputSchema, SplitSideInputSchema]);
export type SplitSides = z.infer<typeof SplitSidesSchema>;

/** 预览拆分（无副作用）与确认拆分共用的入参。 */
export const SplitPreviewRequestSchema = z.object({
  clusterId: z.number().int().nonnegative(),
  sides: SplitSidesSchema,
});
export type SplitPreviewRequest = z.infer<typeof SplitPreviewRequestSchema>;

export const SPLIT_METHOD = 'nearest-seed-centroid-cosine-v1' as const;

export const SplitPreviewGroupSchema = z.object({
  side: z.number().int().min(0).max(1),
  /** 已有标签 ID；草稿尚未落盘时为 null。 */
  labelId: z.string().nullable(),
  labelName: z.string(),
  seedLineNumbers: z.array(z.number().int().positive()),
  /** 该子组的全部成员行（含种子），按聚类制品行顺序。 */
  lineNumbers: z.array(z.number().int().positive()),
  count: z.number().int().positive(),
  /** 最靠近该侧种子质心的最多 3 条代表记录。 */
  representatives: z.array(
    z.object({
      lineNumber: z.number().int().positive(),
      preview: z.string(),
      similarity: z.number(),
    }),
  ),
});
export type SplitPreviewGroup = z.infer<typeof SplitPreviewGroupSchema>;

export const SplitPreviewSchema = z.object({
  clusterId: z.number().int().nonnegative(),
  clusterSize: z.number().int().positive(),
  groups: z.tuple([SplitPreviewGroupSchema, SplitPreviewGroupSchema]),
  method: z.literal(SPLIT_METHOD),
  embedding: z.object({
    source: z.literal('combined-embeddings'),
    cacheKey: z.string(),
    dimension: z.number().int().positive(),
  }),
  generatedAt: z.string(),
});
export type SplitPreview = z.infer<typeof SplitPreviewSchema>;

export const SplitPreviewResponseSchema = z.object({ preview: SplitPreviewSchema });
export type SplitPreviewResponse = z.infer<typeof SplitPreviewResponseSchema>;

export const ApplySplitActionSchema = SplitPreviewRequestSchema.extend({
  action: z.literal('apply-split'),
  note: ReviewNoteSchema.optional(),
});

/** 更改当前运行中某个生效复核子组的标签；优先级仍为 override > subgroup > cluster。 */
export const UpdateSubgroupLabelActionSchema = z.object({
  action: z.literal('update-subgroup-label'),
  subgroupId: z.string().regex(/^grp_[a-zA-Z0-9-]+$/, '子组 ID 格式不正确'),
  labelId: ReviewLabelIdSchema,
  note: ReviewNoteSchema.optional(),
});

export const ReviewActionSchema = z.discriminatedUnion('action', [
  RegenerateSamplesActionSchema,
  ReplaceSampleActionSchema,
  RequestSuggestionActionSchema,
  RejectSuggestionActionSchema,
  AcceptSuggestionActionSchema,
  BindLabelActionSchema,
  CreateLabelActionSchema,
  UpdateLabelActionSchema,
  OverrideRowActionSchema,
  ClearRowOverrideActionSchema,
  ApplySplitActionSchema,
  UpdateSubgroupLabelActionSchema,
  CreateProtectedPairActionSchema,
  UpdateProtectedPairActionSchema,
  RemoveProtectedPairActionSchema,
]);
export type ReviewAction = z.infer<typeof ReviewActionSchema>;

export const RunReviewResponseSchema = z.object({ review: RunReviewViewSchema });
export type RunReviewResponse = z.infer<typeof RunReviewResponseSchema>;

export const AuditEventsResponseSchema = z.object({
  snapshotId: z.string(),
  events: z.array(AuditEventSchema),
});
export type AuditEventsResponse = z.infer<typeof AuditEventsResponseSchema>;

export const EffectiveLabelsResponseSchema = z.object({
  runId: z.string(),
  assignments: z.array(EffectiveLabelAssignmentSchema),
});
export type EffectiveLabelsResponse = z.infer<typeof EffectiveLabelsResponseSchema>;
