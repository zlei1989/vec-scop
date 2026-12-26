import {
  PREDICTOR_CANDIDATE_LIMIT,
  PREDICTOR_DEFAULT_ACCEPT_THRESHOLD,
  PREDICTOR_DEFAULT_MIN_GAP,
  PREDICTOR_EVIDENCE_LIMIT,
  PREDICTOR_MIN_GAP_SAFETY_FACTOR,
  PREDICTOR_MIN_SAMPLES_PER_LABEL,
  type PredictionCandidate,
  type PredictionEvidence,
  type PredictionStatus,
  type PredictorAnchorCheck,
  type PredictorProtectedPair,
  type PredictorThresholds,
  type PredictorValidation,
  type ProtectedPairWarning,
} from '@vec-scope/contracts';

/**
 * 票 05：冻结在加权组合嵌入空间上的确定性轻量分类器（纯函数，无 IO、无模型调用）。
 *
 * - 每个标签的匹配分 = 输入与该标签全部已冻结训练样本的最大余弦相似度；
 * - 候选按分数降序（同分按标签 ID 升序），最多 3 个；证据是全局最相近的最多 3 条训练样本；
 * - 阈值判定：top1 < 接受阈值 → unknown；否则 top1-top2 < 最小间隔 → ambiguous；否则 classified；
 * - 留一诊断（每条已确认样本轮流排除自身后预测自己）只用于估算暂定阈值，不修改训练索引；
 *   这些样本仍属于训练集，不存在未参与拟合的独立验证集，所以阈值永远标记 provisional；
 * - 保护对锚点检查同样用留一预测（排除锚点自身），避免锚点与训练向量相同导致的平凡命中。
 */

export interface ClassifierLabel {
  labelId: string;
  labelName: string;
}

export interface ClassifierSample {
  lineNumber: number;
  labelId: string;
  vector: readonly number[];
  preview: string;
}

export function roundScore(value: number): number {
  const rounded = Math.round(value * 1_000_000) / 1_000_000;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/** 余弦相似度；维度不一致、空向量或零向量返回 null（该样本不参与打分）。 */
export function cosineSimilarity(a: readonly number[], b: readonly number[]): number | null {
  if (a.length !== b.length || a.length === 0) return null;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let index = 0; index < a.length; index += 1) {
    const left = a[index]!;
    const right = b[index]!;
    dot += left * right;
    normA += left * left;
    normB += right * right;
  }
  if (!(normA > 0) || !(normB > 0)) return null;
  const value = dot / Math.sqrt(normA * normB);
  if (!Number.isFinite(value)) return null;
  return Math.max(-1, Math.min(1, value));
}

/**
 * 逐维算术平均（质心）。空集合、零维向量、任一维度不一致或非有限值都返回 null，
 * 让调用方用同一套「不可平均」契约给出可读错误，而不是带着 NaN 继续算。
 */
export function vectorMean(vectors: readonly (readonly number[])[]): number[] | null {
  if (vectors.length === 0) return null;
  const dimension = vectors[0]?.length ?? 0;
  if (dimension === 0) return null;
  const mean = new Array<number>(dimension).fill(0);
  for (const vector of vectors) {
    if (vector.length !== dimension) return null;
    for (let index = 0; index < dimension; index += 1) {
      const value = vector[index]!;
      if (!Number.isFinite(value)) return null;
      mean[index] = mean[index]! + value;
    }
  }
  for (let index = 0; index < dimension; index += 1) {
    mean[index] = mean[index]! / vectors.length;
  }
  return mean;
}

function compareLabelIds(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

interface IndexScore {
  candidates: PredictionCandidate[];
  evidence: PredictionEvidence[];
}

/** 对给定查询向量打分；excludeLineNumbers 用于留一验证/锚点检查时排除样本自身。 */
function scoreAgainstIndex(
  queryVector: readonly number[],
  samples: readonly ClassifierSample[],
  labels: readonly ClassifierLabel[],
  excludeLineNumbers?: readonly number[],
): IndexScore {
  const excluded = excludeLineNumbers && excludeLineNumbers.length > 0 ? new Set(excludeLineNumbers) : null;
  const nameById = new Map(labels.map((label) => [label.labelId, label.labelName]));
  const bestByLabel = new Map<string, number>();
  const scored: Array<{ sample: ClassifierSample; similarity: number }> = [];
  for (const sample of samples) {
    if (excluded?.has(sample.lineNumber)) continue;
    const similarity = cosineSimilarity(queryVector, sample.vector);
    if (similarity === null) continue;
    const rounded = roundScore(similarity);
    scored.push({ sample, similarity: rounded });
    const current = bestByLabel.get(sample.labelId);
    if (current === undefined || rounded > current) bestByLabel.set(sample.labelId, rounded);
  }
  const candidates: PredictionCandidate[] = [...bestByLabel.entries()]
    .map(([labelId, score]) => ({
      labelId,
      labelName: nameById.get(labelId) ?? labelId,
      score,
    }))
    .sort((left, right) => right.score - left.score || compareLabelIds(left.labelId, right.labelId))
    .slice(0, PREDICTOR_CANDIDATE_LIMIT);
  scored.sort(
    (left, right) => right.similarity - left.similarity || left.sample.lineNumber - right.sample.lineNumber,
  );
  const evidence: PredictionEvidence[] = scored.slice(0, PREDICTOR_EVIDENCE_LIMIT).map(({ sample, similarity }) => ({
    lineNumber: sample.lineNumber,
    labelId: sample.labelId,
    labelName: nameById.get(sample.labelId) ?? sample.labelId,
    similarity,
    preview: sample.preview,
  }));
  return { candidates, evidence };
}

function findProtectedPairWarning(
  candidates: readonly PredictionCandidate[],
  gap: number | null,
  minGap: number | null,
  protectedPairs: readonly PredictorProtectedPair[] | undefined,
): ProtectedPairWarning | null {
  if (candidates.length < 2 || gap === null || minGap === null) return null;
  if (!(gap < minGap)) return null;
  const topA = candidates[0]!;
  const topB = candidates[1]!;
  for (const pair of protectedPairs ?? []) {
    const left = pair.sides[0];
    const right = pair.sides[1];
    const matches =
      (left.labelId === topA.labelId && right.labelId === topB.labelId) ||
      (left.labelId === topB.labelId && right.labelId === topA.labelId);
    if (!matches) continue;
    return {
      pairId: pair.pairId,
      labelIds: [left.labelId, right.labelId],
      labelNames: [left.labelName, right.labelName],
      gap,
      minGap,
      message: `易混标签对：「${left.labelName}」与「${right.labelName}」是受保护标签对；前两名匹配分相差 ${gap.toFixed(3)}，小于最小间隔 ${minGap.toFixed(3)}，当前没有足够把握自动定类。`,
    };
  }
  return null;
}

export interface ClassifyVectorInput {
  queryVector: readonly number[];
  samples: readonly ClassifierSample[];
  labels: readonly ClassifierLabel[];
  acceptThreshold: number;
  minGap: number | null;
  protectedPairs?: readonly PredictorProtectedPair[];
  excludeLineNumbers?: readonly number[];
}

export interface VectorClassification {
  status: PredictionStatus;
  candidates: PredictionCandidate[];
  gap: number | null;
  evidence: PredictionEvidence[];
  protectedPairWarning: ProtectedPairWarning | null;
}

/** 阈值判定与候选/证据/易混对提示（候选与证据来自同一份冻结训练索引）。 */
export function classifyVector(input: ClassifyVectorInput): VectorClassification {
  const { candidates, evidence } = scoreAgainstIndex(
    input.queryVector,
    input.samples,
    input.labels,
    input.excludeLineNumbers,
  );
  const gap =
    candidates.length >= 2 ? roundScore(Math.max(0, candidates[0]!.score - candidates[1]!.score)) : null;
  let status: PredictionStatus;
  if (candidates.length === 0 || candidates[0]!.score < input.acceptThreshold) {
    status = 'unknown';
  } else if (candidates.length >= 2 && input.minGap !== null && gap !== null && gap < input.minGap) {
    status = 'ambiguous';
  } else {
    status = 'classified';
  }
  return {
    status,
    candidates,
    gap,
    evidence,
    protectedPairWarning: findProtectedPairWarning(candidates, gap, input.minGap, input.protectedPairs),
  };
}

export interface CalibrateThresholdsInput {
  samples: readonly ClassifierSample[];
  labels: readonly ClassifierLabel[];
}

export interface CalibrationResult {
  thresholds: PredictorThresholds;
  validation: PredictorValidation;
}

function emptyValidation(): PredictorValidation {
  return {
    method: 'leave-one-out',
    independent: false,
    evaluatedCount: 0,
    correctTop1Count: 0,
    accuracy: null,
    separability: null,
  };
}

/**
 * 训练内留一诊断阈值（不是独立验证校准）：
 * - 只有「至少 2 个标签、每个标签至少 2 条已确认样本」才可校准；
 * - 接受阈值：在留一验证的同标签匹配分（正例）与最高跨标签匹配分（负例）之间，
 *   选 Youden J（TPR − FPR）最大的候选阈值；并列时取并列阈值的中位；
 * - 最小间隔：正确 top1 的留一验证样本中 top1-top2 的最小值 × 0.5（留出余量，避免新输入
 *   只因比验证集略近第二名就被判待确认；
 * - 即使诊断能算出数值，所有样本仍参与拟合，没有独立验证集，因此一律 `provisional=true`，
 *   source 只能是 training-loo-diagnostic 或 not-calibrated；
 * - 无法诊断时返回暂定阈值（默认接受阈值 0.55，多标签最小间隔 0.03，单标签 null）。
 */
export function calibrateThresholds(input: CalibrateThresholdsInput): CalibrationResult {
  const { samples, labels } = input;
  const provisional = (
    reason: string,
    validation: PredictorValidation = emptyValidation(),
  ): CalibrationResult => ({
    thresholds: {
      acceptThreshold: PREDICTOR_DEFAULT_ACCEPT_THRESHOLD,
      minGap: labels.length >= 2 ? PREDICTOR_DEFAULT_MIN_GAP : null,
      provisional: true,
      source: 'not-calibrated',
      reason,
    },
    validation,
  });

  if (labels.length === 0) return provisional('没有任何可训练的已确认标签。');
  if (labels.length === 1) {
    return provisional('只有一个标签：没有其他类别的训练样本可做接受阈值诊断，版本为暂定，需人工确认。');
  }

  const counts = new Map<string, number>();
  for (const sample of samples) counts.set(sample.labelId, (counts.get(sample.labelId) ?? 0) + 1);
  const short = labels.filter((label) => (counts.get(label.labelId) ?? 0) < PREDICTOR_MIN_SAMPLES_PER_LABEL);
  if (short.length > 0) {
    const detail = short
      .map((label) => `「${label.labelName}」仅 ${counts.get(label.labelId) ?? 0} 条`)
      .join('、');
    return provisional(
      `训练内留一诊断要求每个类别至少 ${PREDICTOR_MIN_SAMPLES_PER_LABEL} 条已确认样本：${detail}。`,
    );
  }

  const cases: Array<{
    ownScore: number;
    otherScore: number;
    top1LabelId: string;
    labelId: string;
    gap: number | null;
  }> = [];
  const ordered = [...samples].sort((left, right) => left.lineNumber - right.lineNumber);
  for (const sample of ordered) {
    const { candidates } = scoreAgainstIndex(sample.vector, samples, labels, [sample.lineNumber]);
    const own = candidates.find((candidate) => candidate.labelId === sample.labelId);
    const other = candidates.find((candidate) => candidate.labelId !== sample.labelId);
    if (!own || !other || candidates.length === 0) {
      return provisional(`训练内留一诊断无法为第 ${sample.lineNumber} 行找到同标签与跨标签对照样本。`);
    }
    cases.push({
      ownScore: own.score,
      otherScore: other.score,
      top1LabelId: candidates[0]!.labelId,
      labelId: sample.labelId,
      gap:
        candidates.length >= 2
          ? roundScore(Math.max(0, candidates[0]!.score - candidates[1]!.score))
          : null,
    });
  }

  const uniqueScores = [...new Set(cases.flatMap((item) => [item.ownScore, item.otherScore]))].sort(
    (left, right) => left - right,
  );
  const grid: number[] = [];
  for (let index = 0; index + 1 < uniqueScores.length; index += 1) {
    grid.push(roundScore((uniqueScores[index]! + uniqueScores[index + 1]!) / 2));
  }
  const evaluatedCount = cases.length;
  const correctCases = cases.filter((item) => item.top1LabelId === item.labelId);
  const validationBase: PredictorValidation = {
    method: 'leave-one-out',
    independent: false,
    evaluatedCount,
    correctTop1Count: correctCases.length,
    accuracy: roundScore(correctCases.length / evaluatedCount),
    separability: null,
  };
  if (grid.length === 0) {
    return provisional('训练内留一诊断中同标签与跨标签匹配分完全相同，无法确定接受阈值。', validationBase);
  }

  let bestJ = Number.NEGATIVE_INFINITY;
  let bestThresholds: number[] = [];
  for (const threshold of grid) {
    const tpr = cases.filter((item) => item.ownScore >= threshold).length / evaluatedCount;
    const fpr = cases.filter((item) => item.otherScore >= threshold).length / evaluatedCount;
    const j = tpr - fpr;
    if (j > bestJ + 1e-12) {
      bestJ = j;
      bestThresholds = [threshold];
    } else if (Math.abs(j - bestJ) <= 1e-12) {
      bestThresholds.push(threshold);
    }
  }
  const validation: PredictorValidation = {
    ...validationBase,
    separability: Number.isFinite(bestJ) ? roundScore(bestJ) : null,
  };
  if (!(bestJ > 0)) {
    return provisional(
      '训练内留一诊断中同标签匹配分与跨标签匹配分无法分开（Youden J ≤ 0），无法诊断阈值。',
      validation,
    );
  }

  bestThresholds.sort((left, right) => left - right);
  const acceptThreshold = bestThresholds[Math.floor(bestThresholds.length / 2)]!;
  if (correctCases.length === 0) {
    return provisional('训练内留一诊断中没有 top1 正确命中自身标签的样本，无法确定最小间隔。', validation);
  }
  const gaps = correctCases
    .map((item) => item.gap)
    .filter((gap): gap is number => gap !== null && Number.isFinite(gap));
  if (gaps.length === 0) {
    return provisional('训练内留一诊断中正确样本只有一个候选，无法确定最小间隔。', validation);
  }
  const minGap = roundScore(Math.min(...gaps) * PREDICTOR_MIN_GAP_SAFETY_FACTOR);
  if (!(minGap > 0)) {
    return provisional('训练内留一诊断中正确样本与第二名的差距为 0，无法确定最小间隔。', validation);
  }
  return {
    thresholds: {
      acceptThreshold,
      minGap,
      provisional: true,
      source: 'training-loo-diagnostic',
      reason:
        '接受阈值与最小间隔仅来自全部已确认训练样本的训练内留一拟合诊断；没有样本被排除在拟合之外，这不是独立验证。版本为暂定，每次预测都需人工确认。',
    },
    validation,
  };
}

export interface CheckAnchorPredictionsInput {
  samples: readonly ClassifierSample[];
  labels: readonly ClassifierLabel[];
  protectedPairs: readonly PredictorProtectedPair[];
  acceptThreshold: number;
  minGap: number | null;
}

/**
 * 发布前锚点检查：对每个保护对锚点做「排除自身」的留一预测；若状态不是 classified
 * 或 top1 不是锚点声明的标签，则 passed=false（发布应被阻断）。
 */
export function checkAnchorPredictions(input: CheckAnchorPredictionsInput): PredictorAnchorCheck[] {
  const checks: PredictorAnchorCheck[] = [];
  const byLine = new Map(input.samples.map((sample) => [sample.lineNumber, sample]));
  for (const pair of input.protectedPairs) {
    for (const side of pair.sides) {
      for (const anchorLine of side.anchors) {
        const anchorSample = byLine.get(anchorLine);
        const base = {
          pairId: pair.pairId,
          lineNumber: anchorLine,
          expectedLabelId: side.labelId,
          expectedLabelName: side.labelName,
        };
        if (!anchorSample) {
          checks.push({
            ...base,
            predictedStatus: 'unknown',
            predictedLabelId: null,
            predictedLabelName: null,
            score: null,
            gap: null,
            passed: false,
          });
          continue;
        }
        const result = classifyVector({
          queryVector: anchorSample.vector,
          samples: input.samples,
          labels: input.labels,
          acceptThreshold: input.acceptThreshold,
          minGap: input.minGap,
          excludeLineNumbers: [anchorLine],
        });
        const top = result.candidates[0] ?? null;
        checks.push({
          ...base,
          predictedStatus: result.status,
          predictedLabelId: top?.labelId ?? null,
          predictedLabelName: top?.labelName ?? null,
          score: top?.score ?? null,
          gap: result.gap,
          passed: result.status === 'classified' && top?.labelId === side.labelId,
        });
      }
    }
  }
  return checks;
}
