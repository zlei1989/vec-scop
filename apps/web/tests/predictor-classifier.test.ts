import { describe, expect, it } from 'vitest';
import {
  calibrateThresholds,
  checkAnchorPredictions,
  classifyVector,
  type ClassifierLabel,
  type ClassifierSample,
} from '@workbench/api';
import type { PredictorProtectedPair } from '@workbench/contracts';

/** 受控向量：四个近似正交的类别，可计算训练内留一诊断；不依赖真实嵌入模型。 */
const LABELS: ClassifierLabel[] = [
  { labelId: 'label_a', labelName: '支付产品资料' },
  { labelId: 'label_b', labelName: '支付项目开发' },
  { labelId: 'label_c', labelName: '天气' },
  { labelId: 'label_d', labelName: '其他' },
];

function sample(lineNumber: number, labelId: string, vector: number[]): ClassifierSample {
  return { lineNumber, labelId, vector, preview: `第 ${lineNumber} 行样本` };
}

const SAMPLES: ClassifierSample[] = [
  sample(1, 'label_a', [1, 0, 0, 0]),
  sample(2, 'label_a', [0.99, 0.14, 0, 0]),
  sample(3, 'label_b', [0, 1, 0, 0]),
  sample(4, 'label_b', [0.14, 0.99, 0, 0]),
  sample(5, 'label_c', [0, 0, 1, 0]),
  sample(6, 'label_c', [0, 0, 0.99, 0.14]),
  sample(7, 'label_d', [0, 0, 0, 1]),
  sample(8, 'label_d', [0, 0, 0.14, 0.99]),
];

const THRESHOLDS = { acceptThreshold: 0.7, minGap: 0.05 };

const PROTECTED_PAIR: PredictorProtectedPair = {
  pairId: 'pair_1',
  sides: [
    { labelId: 'label_a', labelName: '支付产品资料', anchors: [1] },
    { labelId: 'label_b', labelName: '支付项目开发', anchors: [3] },
  ],
};

describe('预测分类器（受控向量、公开纯函数）', () => {
  it('高置信输入 → classified：候选按匹配分降序且最多 3 个，gap 等于 top1−top2，证据最多 3 条', () => {
    const result = classifyVector({
      queryVector: [1, 0.02, 0, 0],
      samples: SAMPLES,
      labels: LABELS,
      ...THRESHOLDS,
      protectedPairs: [PROTECTED_PAIR],
    });
    expect(result.status).toBe('classified');
    expect(result.candidates).toHaveLength(3);
    expect(result.candidates[0]).toMatchObject({ labelId: 'label_a', labelName: '支付产品资料' });
    expect(result.candidates[0]!.score).toBeGreaterThan(0.99);
    for (let index = 1; index < result.candidates.length; index += 1) {
      expect(result.candidates[index - 1]!.score).toBeGreaterThanOrEqual(result.candidates[index]!.score);
    }
    // 四个标签只有三个候选（最多 3 个）
    expect(result.candidates.map((candidate) => candidate.labelId)).not.toContain('label_d');
    expect(result.gap).toBeCloseTo(result.candidates[0]!.score - result.candidates[1]!.score, 6);
    expect(result.gap!).toBeGreaterThanOrEqual(THRESHOLDS.minGap);
    expect(result.evidence).toHaveLength(3);
    expect(result.evidence[0]).toMatchObject({ lineNumber: 1, labelId: 'label_a' });
    expect(result.evidence[0]!.similarity).toBeGreaterThanOrEqual(result.evidence[1]!.similarity);
    expect(result.evidence[1]).toMatchObject({ lineNumber: 2, labelId: 'label_a' });
    expect(result.evidence[0]!.preview).toBe('第 1 行样本');
    expect(result.protectedPairWarning).toBeNull();
  });

  it('接受阈值：top1 低于阈值 → unknown（即使 gap 很大）；等于阈值视为通过', () => {
    const unknown = classifyVector({
      queryVector: [0.5, 0.5, 0.5, 0.5],
      samples: SAMPLES,
      labels: LABELS,
      ...THRESHOLDS,
    });
    expect(unknown.status).toBe('unknown');
    expect(unknown.candidates[0]!.score).toBeLessThan(THRESHOLDS.acceptThreshold);
    expect(unknown.candidates).toHaveLength(3);

    const boundary = classifyVector({
      queryVector: [1, 0, 0, 0],
      samples: SAMPLES,
      labels: LABELS,
      acceptThreshold: 1,
      minGap: 0.05,
    });
    expect(boundary.candidates[0]!.score).toBe(1);
    expect(boundary.status).toBe('classified');
  });

  it('最小间隔：top1−top2 小于 minGap → ambiguous；gap 达标 → classified', () => {
    const ambiguous = classifyVector({
      queryVector: [1, 1, 0, 0],
      samples: SAMPLES,
      labels: LABELS,
      ...THRESHOLDS,
    });
    expect(ambiguous.status).toBe('ambiguous');
    expect(ambiguous.gap).toBeLessThan(THRESHOLDS.minGap);
    expect(ambiguous.gap).toBeGreaterThanOrEqual(0);
    expect(ambiguous.candidates[0]!.score).toBeGreaterThanOrEqual(THRESHOLDS.acceptThreshold);

    const classifiedWithGap = classifyVector({
      queryVector: [1, 1, 0, 0],
      samples: SAMPLES,
      labels: LABELS,
      acceptThreshold: 0.7,
      minGap: 0.01,
    });
    // query [1,1,0,0] 对 A/B 的匹配分完全相同：gap=0，仍 < 0.01 → ambiguous
    expect(classifiedWithGap.status).toBe('ambiguous');

    const classified = classifyVector({
      queryVector: [1, 0.02, 0, 0],
      samples: SAMPLES,
      labels: LABELS,
      ...THRESHOLDS,
    });
    expect(classified.status).toBe('classified');
  });

  it('只有一个标签时不需要第二间隔：单候选、gap=null、没有 minGap 也能 classified', () => {
    const single = SAMPLES.filter((item) => item.labelId === 'label_a');
    const result = classifyVector({
      queryVector: [1, 0, 0, 0],
      samples: single,
      labels: [{ labelId: 'label_a', labelName: '支付产品资料' }],
      acceptThreshold: 0.5,
      minGap: null,
    });
    expect(result.status).toBe('classified');
    expect(result.candidates).toHaveLength(1);
    expect(result.gap).toBeNull();
    expect(result.evidence.length).toBeLessThanOrEqual(2);

    const far = classifyVector({
      queryVector: [-1, 0, 0, 0],
      samples: single,
      labels: [{ labelId: 'label_a', labelName: '支付产品资料' }],
      acceptThreshold: 0.5,
      minGap: null,
    });
    expect(far.status).toBe('unknown');
    expect(far.gap).toBeNull();
  });

  it('前两名恰为受保护标签对且 gap 小于最小间隔 → 易混标签对提示；否则不提示', () => {
    const ambiguous = classifyVector({
      queryVector: [1, 1, 0, 0],
      samples: SAMPLES,
      labels: LABELS,
      ...THRESHOLDS,
      protectedPairs: [PROTECTED_PAIR],
    });
    expect(ambiguous.status).toBe('ambiguous');
    expect(ambiguous.protectedPairWarning).not.toBeNull();
    expect(ambiguous.protectedPairWarning!.pairId).toBe('pair_1');
    expect(ambiguous.protectedPairWarning!.labelIds).toEqual(['label_a', 'label_b']);
    expect(ambiguous.protectedPairWarning!.message).toContain('易混标签对');
    expect(ambiguous.protectedPairWarning!.message).toContain('支付产品资料');
    expect(ambiguous.protectedPairWarning!.gap).toBe(ambiguous.gap);
    expect(ambiguous.protectedPairWarning!.minGap).toBe(THRESHOLDS.minGap);

    const confident = classifyVector({
      queryVector: [1, 0.02, 0, 0],
      samples: SAMPLES,
      labels: LABELS,
      ...THRESHOLDS,
      protectedPairs: [PROTECTED_PAIR],
    });
    expect(confident.status).toBe('classified');
    expect(confident.protectedPairWarning).toBeNull();

    const unprotected = classifyVector({
      queryVector: [1, 1, 0, 0],
      samples: SAMPLES,
      labels: LABELS,
      ...THRESHOLDS,
      protectedPairs: [],
    });
    expect(unprotected.status).toBe('ambiguous');
    expect(unprotected.protectedPairWarning).toBeNull();
  });

  it('训练内留一诊断只给出暂定数值：不是独立验证，provisional 恒为 true 并写明原因', () => {
    const twoLabels = LABELS.slice(0, 2);
    const twoSamples = SAMPLES.filter((item) => item.labelId === 'label_a' || item.labelId === 'label_b');
    const { thresholds, validation } = calibrateThresholds({ samples: twoSamples, labels: twoLabels });
    expect(thresholds.provisional).toBe(true);
    expect(thresholds.source).toBe('training-loo-diagnostic');
    expect(thresholds.reason).toContain('训练内留一');
    expect(thresholds.reason).toContain('不是独立验证');
    // 正例（同标签最近样本）≈0.99，负例（最高跨标签）≈0.28：阈值落在两者之间
    expect(thresholds.acceptThreshold).toBeGreaterThan(0.28);
    expect(thresholds.acceptThreshold).toBeLessThan(0.99);
    expect(thresholds.minGap).not.toBeNull();
    // 最小间隔 = 正确验证样本的最小 top1−top2（约 0.713）× 0.5 的留出余量
    expect(thresholds.minGap!).toBeGreaterThan(0.3);
    expect(thresholds.minGap!).toBeLessThan(0.4);
    expect(validation).toMatchObject({
      method: 'leave-one-out',
      independent: false,
      evaluatedCount: 4,
      correctTop1Count: 4,
      accuracy: 1,
    });
    expect(validation.separability).toBe(1);

    // 两个正交类、每类两条相同向量：正例 1.0、负例 0.0 → 接受阈值 0.5；gap 1.0 → 最小间隔留余量为 0.5
    const clean = calibrateThresholds({
      samples: [
        sample(1, 'label_a', [1, 0, 0, 0]),
        sample(2, 'label_a', [1, 0, 0, 0]),
        sample(3, 'label_b', [0, 1, 0, 0]),
        sample(4, 'label_b', [0, 1, 0, 0]),
      ],
      labels: LABELS.slice(0, 2),
    });
    expect(clean.thresholds.acceptThreshold).toBe(0.5);
    expect(clean.thresholds.minGap).toBe(0.5);
    expect(clean.thresholds.provisional).toBe(true);
    expect(clean.thresholds.source).toBe('training-loo-diagnostic');
  });

  it('样本不足或只有一个标签 → provisional，使用默认阈值并给出原因', () => {
    const oneSampleA = SAMPLES.filter(
      (item) => item.lineNumber === 1 || item.labelId === 'label_b',
    );
    const insufficient = calibrateThresholds({ samples: oneSampleA, labels: LABELS.slice(0, 2) });
    expect(insufficient.thresholds.provisional).toBe(true);
    expect(insufficient.thresholds.source).toBe('not-calibrated');
    expect(insufficient.thresholds.reason).toContain('支付产品资料');
    expect(insufficient.thresholds.acceptThreshold).toBe(0.55);
    expect(insufficient.thresholds.minGap).toBe(0.03);
    expect(insufficient.validation.evaluatedCount).toBe(0);
    expect(insufficient.validation.accuracy).toBeNull();

    const single = calibrateThresholds({
      samples: SAMPLES.filter((item) => item.labelId === 'label_a'),
      labels: [LABELS[0]!],
    });
    expect(single.thresholds.provisional).toBe(true);
    expect(single.thresholds.minGap).toBeNull();
    expect(single.thresholds.acceptThreshold).toBe(0.55);
    expect(single.thresholds.reason).toContain('只有一个标签');
  });

  it('训练内样本无法分开（同标签与跨标签分数完全相同）→ 回退为未诊断的 provisional 默认阈值', () => {
    const identical: ClassifierSample[] = [
      sample(1, 'label_a', [1, 0]),
      sample(2, 'label_a', [1, 0]),
      sample(3, 'label_b', [1, 0]),
      sample(4, 'label_b', [1, 0]),
    ];
    const { thresholds, validation } = calibrateThresholds({
      samples: identical,
      labels: LABELS.slice(0, 2),
    });
    expect(thresholds.provisional).toBe(true);
    expect(thresholds.source).toBe('not-calibrated');
    expect(thresholds.reason).toBeTruthy();
    expect(thresholds.acceptThreshold).toBe(0.55);
    expect(validation.evaluatedCount).toBe(4);
  });

  it('锚点检查：排除锚点自身后预测；错分、不确定、但不是本标签都 passed=false', () => {
    // 正常：锚点各自与同类样本方向一致 → 留一预测命中自身标签
    const passingSamples = SAMPLES.filter(
      (item) => item.labelId === 'label_a' || item.labelId === 'label_b',
    );
    const ok = checkAnchorPredictions({
      samples: passingSamples,
      labels: LABELS.slice(0, 2),
      protectedPairs: [PROTECTED_PAIR],
      acceptThreshold: 0.55,
      minGap: 0.03,
    });
    expect(ok).toHaveLength(2);
    expect(ok.every((check) => check.passed)).toBe(true);
    expect(ok[0]).toMatchObject({
      lineNumber: 1,
      expectedLabelId: 'label_a',
      predictedLabelId: 'label_a',
      predictedStatus: 'classified',
    });

    // 错分：label_a 的锚点（行 9）更接近 label_b 的样本
    const mispredictedSamples: ClassifierSample[] = [
      sample(1, 'label_a', [1, 0, 0]),
      sample(2, 'label_a', [0.95, 0.31, 0]),
      sample(9, 'label_a', [0.2, 0.98, 0]),
      sample(3, 'label_b', [0, 1, 0]),
      sample(4, 'label_b', [0.1, 0.98, 0]),
    ];
    const pair: PredictorProtectedPair = {
      pairId: 'pair_2',
      sides: [
        { labelId: 'label_a', labelName: 'A', anchors: [9] },
        { labelId: 'label_b', labelName: 'B', anchors: [3, 4] },
      ],
    };
    const bad = checkAnchorPredictions({
      samples: mispredictedSamples,
      labels: [
        { labelId: 'label_a', labelName: 'A' },
        { labelId: 'label_b', labelName: 'B' },
      ],
      protectedPairs: [pair],
      acceptThreshold: 0.5,
      minGap: 0.01,
    });
    const anchor9 = bad.find((check) => check.lineNumber === 9);
    expect(anchor9).toBeDefined();
    expect(anchor9!.passed).toBe(false);
    expect(anchor9!.expectedLabelId).toBe('label_a');
    expect(anchor9!.predictedLabelId).toBe('label_b');

    // 锚点不在训练集中 → 无法确认，passed=false
    const missingPair: PredictorProtectedPair = {
      pairId: 'pair_3',
      sides: [
        { labelId: 'label_a', labelName: 'A', anchors: [99] },
        { labelId: 'label_b', labelName: 'B', anchors: [3] },
      ],
    };
    const missing = checkAnchorPredictions({
      samples: passingSamples,
      labels: LABELS.slice(0, 2),
      protectedPairs: [missingPair],
      acceptThreshold: 0.55,
      minGap: 0.03,
    });
    expect(missing.find((check) => check.lineNumber === 99)!.passed).toBe(false);
    expect(missing.find((check) => check.lineNumber === 99)!.predictedStatus).toBe('unknown');
  });
});
