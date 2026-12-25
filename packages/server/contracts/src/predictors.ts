import { z } from 'zod';
import { ReviewLabelIdSchema } from './review';
import {
  COMBINED_VECTOR_FORMULA,
  CacheKeySchema,
  RUN_TEXT_RULE,
  RunModelInfoSchema,
  RunViewSchema,
} from './runs';

/**
 * 票 05：不可变预测版本、在线预测结果、不可变测试记录、人工判定与纠错池。
 *
 * 预测版本冻结了训练样本的加权组合向量、标签体系（含定义）、文本视角与权重、
 * 嵌入模型信息、分类器参数、分数阈值、保护对与证据索引。在线预测只读取版本文件，
 * 不回读可变复核状态，也不调用 LLM；判定只追加独立记录，不改写预测版本或复核状态。
 */

export const PREDICTOR_SCHEMA_VERSION = 1 as const;
export const PREDICTOR_KIND = 'predictor-version' as const;
export const PREDICTOR_CLASSIFIER_METHOD = 'cosine-nearest-neighbor-v1' as const;
export const PREDICTOR_CANDIDATE_LIMIT = 3 as const;
export const PREDICTOR_EVIDENCE_LIMIT = 3 as const;
/** 暂定版本（阈值未由独立验证校准）使用的保守默认值，单位是余弦相似度。 */
export const PREDICTOR_DEFAULT_ACCEPT_THRESHOLD = 0.55;
export const PREDICTOR_DEFAULT_MIN_GAP = 0.03;
/** 留一验证至少要求每个类别有 2 条已确认样本（排除自身后仍能代表本类）。 */
export const PREDICTOR_MIN_SAMPLES_PER_LABEL = 2;
/**
 * 最小间隔校准的留出余量：取「正确 top1 的留一验证样本中最小的 top1−top2」的一半。
 * 新输入通常比验证集样本离训练索引稍远，若直接用验证最小值，会把略近第二名但仍有把握的输入判成待确认。
 */
export const PREDICTOR_MIN_GAP_SAFETY_FACTOR = 0.5;
export const PREDICTOR_MAX_INPUT_FIELD_LENGTH = 50_000;

export const PREDICTION_STATUSES = ['classified', 'ambiguous', 'unknown'] as const;
export const PredictionStatusSchema = z.enum(PREDICTION_STATUSES);
export type PredictionStatus = z.infer<typeof PredictionStatusSchema>;

export const PredictionStatusTextSchema = z.object({
  classified: z.string(),
  ambiguous: z.string(),
  unknown: z.string(),
});

/** 展示用的固定中文状态（规格要求的状态文案）。 */
export const PREDICTION_STATUS_LABELS: Record<PredictionStatus, string> = {
  classified: '已分类',
  ambiguous: '多个标签接近，待确认',
  unknown: '可能不属于现有类别',
};

/** ---------- 分类结果 ---------- */

export const PredictionCandidateSchema = z.object({
  labelId: z.string(),
  labelName: z.string(),
  /** 匹配分 = 输入与该标签全部已确认训练样本的最大余弦相似度（不是概率）。 */
  score: z.number().finite(),
});
export type PredictionCandidate = z.infer<typeof PredictionCandidateSchema>;

export const PredictionEvidenceSchema = z.object({
  lineNumber: z.number().int().positive(),
  labelId: z.string(),
  labelName: z.string(),
  /** 输入与这条已确认训练样本的余弦相似度。 */
  similarity: z.number().finite(),
  /** 冻结训练文本的短片段（折叠空白，最多 180 字符）。 */
  preview: z.string(),
});
export type PredictionEvidence = z.infer<typeof PredictionEvidenceSchema>;

export const ProtectedPairWarningSchema = z.object({
  pairId: z.string(),
  labelIds: z.tuple([z.string(), z.string()]),
  labelNames: z.tuple([z.string(), z.string()]),
  gap: z.number().finite(),
  minGap: z.number().finite(),
  message: z.string(),
});
export type ProtectedPairWarning = z.infer<typeof ProtectedPairWarningSchema>;

export const PredictionInputViewSchema = z.object({
  viewId: z.string(),
  viewName: z.string(),
  weight: z.number().finite(),
  /** 实际送入同一本地嵌入模型的（截断后）文本。 */
  text: z.string(),
  rawLength: z.number().int().nonnegative(),
  truncated: z.boolean(),
  missingFields: z.array(z.string()),
});
export type PredictionInputView = z.infer<typeof PredictionInputViewSchema>;

export const PredictionInputSchema = z.object({
  /** 自由输入的各字段（键即视角字段路径）。 */
  fields: z.record(z.string(), z.string()),
  views: z.array(PredictionInputViewSchema),
  charTruncated: z.boolean(),
  tokenTruncated: z.boolean(),
  truncated: z.boolean(),
});
export type PredictionInput = z.infer<typeof PredictionInputSchema>;

export const PredictionOutcomeSchema = z.object({
  status: PredictionStatusSchema,
  /** 按匹配分降序的最多 3 个候选。 */
  candidates: z.array(PredictionCandidateSchema).max(PREDICTOR_CANDIDATE_LIMIT),
  /** top1 − top2；只有一个候选时为 null。 */
  gap: z.number().finite().nullable(),
  acceptThreshold: z.number().finite(),
  minGap: z.number().finite().nullable(),
  provisional: z.boolean(),
  protectedPairWarning: ProtectedPairWarningSchema.nullable(),
  /** 最多 3 条最相近的冻结已确认训练记录。 */
  evidence: z.array(PredictionEvidenceSchema).max(PREDICTOR_EVIDENCE_LIMIT),
  /** 输入触发截断时的提示；没有截断为 null。 */
  notice: z.string().nullable(),
});
export type PredictionOutcome = z.infer<typeof PredictionOutcomeSchema>;

/** ---------- 不可变测试记录与人工判定 ---------- */

export const TEST_RECORD_SCHEMA_VERSION = 1 as const;
export const TEST_RECORD_KIND = 'test-record' as const;
export const TEST_VERDICTS = ['correct', 'wrong-label', 'new-category', 'uncertain'] as const;
export const TestVerdictSchema = z.enum(TEST_VERDICTS);
export type TestVerdict = z.infer<typeof TestVerdictSchema>;

export const TEST_VERDICT_LABELS: Record<TestVerdict, string> = {
  correct: '正确',
  'wrong-label': '标签不对',
  'new-category': '可能属于新类别',
  uncertain: '无法判断',
};

export const TestRecordSchema = z.object({
  schemaVersion: z.literal(TEST_RECORD_SCHEMA_VERSION),
  kind: z.literal(TEST_RECORD_KIND),
  id: z.string().regex(/^tr_[a-zA-Z0-9-]+$/, '测试记录 ID 格式不正确'),
  createdAt: z.string(),
  predictorId: z.string().regex(/^pred_[a-zA-Z0-9-]+$/, '预测版本 ID 格式不正确'),
  predictorCreatedAt: z.string(),
  runId: z.string(),
  snapshotId: z.string(),
  /** 该版本冻结的标签清单，供旧记录的人工判定仍能选择「已有标签」。 */
  labelOptions: z.array(z.object({ labelId: z.string(), labelName: z.string() })),
  input: PredictionInputSchema,
  prediction: PredictionOutcomeSchema,
});
export type TestRecord = z.infer<typeof TestRecordSchema>;

export const TEST_JUDGEMENT_KIND = 'test-judgement' as const;
export const TestJudgementSchema = z.object({
  schemaVersion: z.literal(1),
  kind: z.literal(TEST_JUDGEMENT_KIND),
  id: z.string().regex(/^jdg_[a-zA-Z0-9-]+$/, '判定 ID 格式不正确'),
  createdAt: z.string(),
  testRecordId: z.string().regex(/^tr_[a-zA-Z0-9-]+$/),
  verdict: TestVerdictSchema,
  /** 「标签不对」选择的已有标签（已冻结在预测版本标签体系内）。 */
  correctedLabelId: z.string().nullable(),
  correctedLabelName: z.string().nullable(),
  /** 「标签不对」填写的新标签名或「可能属于新类别」的补充名称。 */
  newLabelName: z.string().nullable(),
  note: z.string().nullable(),
});
export type TestJudgement = z.infer<typeof TestJudgementSchema>;

/** 浏览器视图：测试记录 + 至多一条不可变人工判定。 */
export const TestRecordViewSchema = TestRecordSchema.extend({
  judgement: TestJudgementSchema.nullable(),
});
export type TestRecordView = z.infer<typeof TestRecordViewSchema>;

export const TestFeedbackSchema = z
  .object({
    verdict: TestVerdictSchema,
    correctedLabelId: ReviewLabelIdSchema.optional(),
    newLabelName: z.string().trim().min(1, '新标签名不能为空').max(80, '新标签名最多 80 字').optional(),
    note: z.string().trim().max(500, '备注最多 500 字').optional(),
  })
  .superRefine((value, ctx) => {
    if (value.verdict === 'wrong-label' && !value.correctedLabelId && !value.newLabelName) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['correctedLabelId'],
        message: '选择「标签不对」时，请指定一个已有标签或填写新标签名',
      });
    }
    if (value.verdict !== 'wrong-label' && value.correctedLabelId !== undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['correctedLabelId'],
        message: '只有「标签不对」可以指定已有标签',
      });
    }
    if (value.verdict !== 'wrong-label' && value.verdict !== 'new-category' && value.newLabelName !== undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['newLabelName'],
        message: '只有「标签不对」或「可能属于新类别」可以填写新标签名',
      });
    }
  });
export type TestFeedback = z.infer<typeof TestFeedbackSchema>;

/** ---------- 独立纠错池 ---------- */

export const CORRECTION_KIND = 'correction' as const;
export const CORRECTION_VERDICTS = ['wrong-label', 'new-category'] as const;
export const CorrectionVerdictSchema = z.enum(CORRECTION_VERDICTS);
export type CorrectionVerdict = z.infer<typeof CorrectionVerdictSchema>;

export const CorrectionEntrySchema = z.object({
  schemaVersion: z.literal(1),
  kind: z.literal(CORRECTION_KIND),
  id: z.string().regex(/^cor_[a-zA-Z0-9-]+$/, '纠错条目 ID 格式不正确'),
  createdAt: z.string(),
  testRecordId: z.string(),
  judgementId: z.string(),
  predictorId: z.string(),
  predictorCreatedAt: z.string(),
  verdict: CorrectionVerdictSchema,
  inputFields: z.record(z.string(), z.string()),
  predictedStatus: PredictionStatusSchema,
  predictedLabelId: z.string().nullable(),
  predictedLabelName: z.string().nullable(),
  correctedLabelId: z.string().nullable(),
  correctedLabelName: z.string().nullable(),
  newLabelName: z.string().nullable(),
  note: z.string().nullable(),
  /** 纠错只进入待复核池，不会自动改写任何预测版本或复核状态。 */
  status: z.literal('pending'),
});
export type CorrectionEntry = z.infer<typeof CorrectionEntrySchema>;

/** ---------- 预测版本（冻结数据） ---------- */

export const PredictorLabelSchema = z.object({
  labelId: z.string(),
  labelName: z.string(),
  definition: z.string(),
  includeWhen: z.array(z.string()),
  excludeWhen: z.array(z.string()),
  /** 进入训练集（并被冻结为证据）的已确认样本数。 */
  sampleCount: z.number().int().positive(),
});
export type PredictorLabel = z.infer<typeof PredictorLabelSchema>;

export const PredictorClassifierSchema = z.object({
  method: z.literal(PREDICTOR_CLASSIFIER_METHOD),
  version: z.literal(1),
  candidateLimit: z.literal(PREDICTOR_CANDIDATE_LIMIT),
  evidenceLimit: z.literal(PREDICTOR_EVIDENCE_LIMIT),
  /** 每个标签的匹配分 = 与该标签全部训练样本的最大余弦相似度。 */
  labelScore: z.literal('max-cosine-similarity'),
});
export type PredictorClassifier = z.infer<typeof PredictorClassifierSchema>;

export const PredictorThresholdsSchema = z.object({
  acceptThreshold: z.number().finite(),
  minGap: z.number().finite().nonnegative().nullable(),
  provisional: z.boolean(),
  /**
   * training-loo-diagnostic：阈值只来自全部训练样本的留一拟合诊断（训练样本没有留出）；
   * not-calibrated：连诊断都无法给出可用阈值，使用默认暂定值。两者都必须 provisional=true。
   */
  source: z.enum(['training-loo-diagnostic', 'not-calibrated']),
  reason: z.string().nullable(),
});
export type PredictorThresholds = z.infer<typeof PredictorThresholdsSchema>;

export const PredictorValidationSchema = z.object({
  method: z.literal('leave-one-out'),
  /** 明确不是独立验证集：留一样本仍属于训练集。 */
  independent: z.literal(false),
  /** 参与留一验证的样本数；样本不足/单标签时为 0。 */
  evaluatedCount: z.number().int().nonnegative(),
  correctTop1Count: z.number().int().nonnegative(),
  accuracy: z.number().min(0).max(1).nullable(),
  /** 留一验证中选择接受阈值时的最佳 Youden J（TPR − FPR）；不可校准为 null。 */
  separability: z.number().min(-1).max(1).nullable(),
});
export type PredictorValidation = z.infer<typeof PredictorValidationSchema>;

export const PredictorAnchorCheckSchema = z.object({
  pairId: z.string(),
  lineNumber: z.number().int().positive(),
  expectedLabelId: z.string(),
  expectedLabelName: z.string(),
  predictedStatus: PredictionStatusSchema,
  predictedLabelId: z.string().nullable(),
  predictedLabelName: z.string().nullable(),
  score: z.number().finite().nullable(),
  gap: z.number().finite().nullable(),
  passed: z.boolean(),
});
export type PredictorAnchorCheck = z.infer<typeof PredictorAnchorCheckSchema>;

export const PredictorProtectedPairSideSchema = z.object({
  labelId: z.string(),
  labelName: z.string(),
  anchors: z.array(z.number().int().positive()).min(1),
});

export const PredictorProtectedPairSchema = z.object({
  pairId: z.string(),
  sides: z.tuple([PredictorProtectedPairSideSchema, PredictorProtectedPairSideSchema]),
});
export type PredictorProtectedPair = z.infer<typeof PredictorProtectedPairSchema>;

export const PredictorEvidenceIndexEntrySchema = z.object({
  lineNumber: z.number().int().positive(),
  labelId: z.string(),
  preview: z.string(),
});
export type PredictorEvidenceIndexEntry = z.infer<typeof PredictorEvidenceIndexEntrySchema>;

export const PredictorTrainingSampleSchema = z.object({
  lineNumber: z.number().int().positive(),
  labelId: z.string(),
  preview: z.string(),
  /** 冻结的加权组合向量（同一 l2norm(concat_i(weight_i * l2norm(embed_i))) 公式）。 */
  vector: z.array(z.number().finite()).min(1),
});
export type PredictorTrainingSample = z.infer<typeof PredictorTrainingSampleSchema>;

export const PredictorSourceSchema = z.object({
  combinedCacheKey: CacheKeySchema,
  combinedDimension: z.number().int().positive(),
  snapshotContentDigest: z.string(),
});

const predictorDetailFields = {
  schemaVersion: z.literal(PREDICTOR_SCHEMA_VERSION),
  kind: z.literal(PREDICTOR_KIND),
  id: z.string().regex(/^pred_[a-zA-Z0-9-]+$/, '预测版本 ID 格式不正确'),
  createdAt: z.string(),
  runId: z.string(),
  snapshotId: z.string(),
  snapshotFilename: z.string().nullable(),
  taxonomy: z.array(PredictorLabelSchema).min(1),
  /** 完整视角定义（含权重为 0 的视角，便于追溯冻结配置）。 */
  views: z.array(RunViewSchema).min(1),
  textRule: z.literal(RUN_TEXT_RULE),
  vectorFormula: z.literal(COMBINED_VECTOR_FORMULA),
  maxCharsPerView: z.number().int().positive(),
  model: RunModelInfoSchema,
  classifier: PredictorClassifierSchema,
  thresholds: PredictorThresholdsSchema,
  validation: PredictorValidationSchema,
  protectedPairs: z.array(PredictorProtectedPairSchema),
  anchorChecks: z.array(PredictorAnchorCheckSchema),
  source: PredictorSourceSchema,
  trainingRowCount: z.number().int().positive(),
  labelCount: z.number().int().positive(),
  evidenceIndex: z.array(PredictorEvidenceIndexEntrySchema),
};

/** 浏览器/列表可见的版本详情（不含大向量数组）。 */
export const PredictorDetailSchema = z.object(predictorDetailFields);
export type PredictorDetail = z.infer<typeof PredictorDetailSchema>;

/** 落盘的完整不可变版本：详情 + 冻结训练样本（含加权向量）。 */
export const PredictorVersionSchema = PredictorDetailSchema.extend({
  trainingSamples: z.array(PredictorTrainingSampleSchema).min(1),
});
export type PredictorVersion = z.infer<typeof PredictorVersionSchema>;

export const PredictorSummarySchema = z.object({
  id: z.string(),
  createdAt: z.string(),
  runId: z.string(),
  snapshotId: z.string(),
  snapshotFilename: z.string().nullable(),
  labelCount: z.number().int().positive(),
  trainingRowCount: z.number().int().positive(),
  provisional: z.boolean(),
  acceptThreshold: z.number().finite(),
  minGap: z.number().finite().nullable(),
  labelNames: z.array(z.string()),
});
export type PredictorSummary = z.infer<typeof PredictorSummarySchema>;

/** ---------- 发布请求 / 阻断 ---------- */

export const PublishPredictorRequestSchema = z.object({
  runId: z.string().trim().min(1, '缺少运行 ID').max(200),
});
export type PublishPredictorRequest = z.infer<typeof PublishPredictorRequestSchema>;

export const PREDICTOR_PUBLISH_BLOCKER_CODES = [
  'no-confirmed-labels',
  'protected-pair-conflict',
  'anchor-mispredicted',
] as const;
export const PredictorPublishBlockerCodeSchema = z.enum(PREDICTOR_PUBLISH_BLOCKER_CODES);
export type PredictorPublishBlockerCode = z.infer<typeof PredictorPublishBlockerCodeSchema>;

export const PredictorPublishBlockerSchema = z.object({
  code: PredictorPublishBlockerCodeSchema,
  message: z.string(),
  pairId: z.string().nullable(),
  conflictId: z.string().nullable(),
  anchorLineNumber: z.number().int().positive().nullable(),
  expectedLabelId: z.string().nullable(),
  predictedLabelId: z.string().nullable(),
  predictedLabelName: z.string().nullable(),
  predictedStatus: PredictionStatusSchema.nullable(),
});
export type PredictorPublishBlocker = z.infer<typeof PredictorPublishBlockerSchema>;

/** ---------- 预测输入 / 历史筛选 ---------- */

export const PredictRequestSchema = z.object({
  fields: z.record(
    z.string(),
    z.string().max(PREDICTOR_MAX_INPUT_FIELD_LENGTH, `单个字段最多 ${PREDICTOR_MAX_INPUT_FIELD_LENGTH} 字符`),
  ),
});
export type PredictRequest = z.infer<typeof PredictRequestSchema>;

export const TEST_HISTORY_FILTERS = ['all', 'incorrect', 'uncertain', 'unjudged'] as const;
export const TestHistoryFilterSchema = z.enum(TEST_HISTORY_FILTERS);
export type TestHistoryFilter = z.infer<typeof TestHistoryFilterSchema>;

export const TEST_HISTORY_FILTER_LABELS: Record<TestHistoryFilter, string> = {
  all: '全部',
  incorrect: '人工判错',
  uncertain: '不确定结果',
  unjudged: '待判定',
};

/** ---------- HTTP 响应 ---------- */

export const PredictorListResponseSchema = z.object({ predictors: z.array(PredictorSummarySchema) });
export type PredictorListResponse = z.infer<typeof PredictorListResponseSchema>;

export const PredictorResponseSchema = z.object({ predictor: PredictorDetailSchema });
export type PredictorResponse = z.infer<typeof PredictorResponseSchema>;

export const PredictResponseSchema = z.object({ record: TestRecordViewSchema });
export type PredictResponse = z.infer<typeof PredictResponseSchema>;

export const TestRecordListResponseSchema = z.object({ records: z.array(TestRecordViewSchema) });
export type TestRecordListResponse = z.infer<typeof TestRecordListResponseSchema>;

export const TestRecordResponseSchema = z.object({ record: TestRecordViewSchema });
export type TestRecordResponse = z.infer<typeof TestRecordResponseSchema>;

export const TestFeedbackResponseSchema = z.object({
  record: TestRecordViewSchema,
  correction: CorrectionEntrySchema.nullable(),
});
export type TestFeedbackResponse = z.infer<typeof TestFeedbackResponseSchema>;

export const CorrectionListResponseSchema = z.object({ corrections: z.array(CorrectionEntrySchema) });
export type CorrectionListResponse = z.infer<typeof CorrectionListResponseSchema>;
