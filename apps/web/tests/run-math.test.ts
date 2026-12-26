import {
  buildViewText,
  cacheKeyOf,
  combineWeightedVectors,
  cosineSimilarity,
  normalizeVector,
  snapshotContentDigest,
  vectorMean,
  viewEmbeddingCacheKey,
} from '@vec-scope/api';
import { describe, expect, it } from 'vitest';

describe('文本视角构造', () => {
  it('按字段顺序拼接非空值并标记缺失字段与截断', () => {
    const record = {
      data: {
        title: '  支付产品资料  ',
        content: '支持多种支付方式',
        empty: '   ',
        nested: { type: '产品资料' },
      },
    };
    const built = buildViewText(record, ['empty', 'content', 'missing', 'title', 'nested'], 200);
    expect(built.text).toBe('支持多种支付方式\n支付产品资料\n{"type":"产品资料"}');
    expect(built.missingFields).toEqual(['empty', 'missing']);
    expect(built.missing).toBe(false);
    expect(built.truncated).toBe(false);
    expect(built.rawLength).toBe(built.text.length);

    const cut = buildViewText(record, ['content', 'title'], 5);
    expect(cut.text).toBe('支持多种支');
    expect(cut.truncated).toBe(true);
    expect(cut.rawLength).toBeGreaterThan(5);
  });

  it('没有任何可用字段文本时标记 missing', () => {
    const built = buildViewText({ data: { title: null, content: '  ' } }, ['title', 'content'], 200);
    expect(built.text).toBe('');
    expect(built.missing).toBe(true);
    expect(built.missingFields).toEqual(['title', 'content']);
  });
});

describe('视角加权组合向量', () => {
  it('先归一化每个视角，再乘权重、拼接并整体归一化（与规格里的公式一致）', () => {
    const result = combineWeightedVectors([
      { vectors: [[1, 0], [0, 1]], weight: 3 },
      { vectors: [[0, 1], [1, 0]], weight: 4 },
    ]);
    expect(result.dimension).toBe(4);
    // [3,0] || [0,4] = [3,0,0,4] -> /5 = [0.6,0,0,0.8]
    expect(result.vectors[0]).toEqual([0.6, 0, 0, 0.8]);
    // [0,3] || [4,0] = [0,3,4,0] -> /5 = [0,0.6,0.8,0]
    expect(result.vectors[1]).toEqual([0, 0.6, 0.8, 0]);
    expect(result.sourceWeights).toEqual([3, 4]);
    for (const row of result.vectors) {
      const norm = Math.sqrt(row.reduce((sum, value) => sum + value * value, 0));
      expect(norm).toBeCloseTo(1, 12);
    }
  });

  it('对未归一化的视角向量先做 L2 归一化，且权重确实改变合并向量', () => {
    const parts = [
      { vectors: [[2, 0]], weight: 1 },
      { vectors: [[0, 0, 5]], weight: 2 },
    ];
    const equal = combineWeightedVectors([
      { vectors: [[2, 0]], weight: 1 },
      { vectors: [[0, 0, 5]], weight: 1 },
    ]);
    const weighted = combineWeightedVectors(parts);
    expect(equal.vectors[0]).toHaveLength(5);
    equal.vectors[0]!.forEach((value, index) => {
      expect(value).toBeCloseTo(index === 0 || index === 4 ? Math.SQRT1_2 : 0, 12);
    });
    expect(weighted.vectors[0]).toHaveLength(5);
    weighted.vectors[0]!.forEach((value, index) => {
      const expected = index === 0 ? 1 / Math.sqrt(5) : index === 4 ? 2 / Math.sqrt(5) : 0;
      expect(value).toBeCloseTo(expected, 12);
    });
    expect(weighted.vectors[0]).not.toEqual(equal.vectors[0]);
    expect(weighted.dimension).toBe(5);
  });

  it('零权重视角不贡献维度；没有正权重或零向量时报错', () => {
    const result = combineWeightedVectors([
      { vectors: [[1, 0], [0, 1]], weight: 1 },
      { vectors: [[0, 1], [1, 0]], weight: 0 },
    ]);
    expect(result.dimension).toBe(2);
    expect(result.vectors).toEqual([[1, 0], [0, 1]]);
    expect(() => combineWeightedVectors([{ vectors: [[1, 0]], weight: 0 }])).toThrow(/至少一个视角/);
    expect(() => combineWeightedVectors([{ vectors: [[0, 0]], weight: 1 }])).toThrow(/范数/);
  });

  it('normalizeVector 输出单位向量并拒绝零向量', () => {
    expect(normalizeVector([3, 4])).toEqual([0.6, 0.8]);
    expect(() => normalizeVector([0, 0])).toThrow(/范数/);
  });
});

describe('共享向量数学（预测打分与种子拆分共用）', () => {
  it('余弦相似度对空、维度不一致、零向量与非有限输入统一返回 null', () => {
    expect(cosineSimilarity([1, 0], [1, 0])).toBe(1);
    expect(cosineSimilarity([1, 0], [0, 1])).toBe(0);
    expect(cosineSimilarity([1, 0], [-1, 0])).toBe(-1);
    expect(cosineSimilarity([], [])).toBeNull();
    expect(cosineSimilarity([1, 0], [1, 0, 0])).toBeNull();
    expect(cosineSimilarity([0, 0], [1, 0])).toBeNull();
    expect(cosineSimilarity([1, Number.NaN], [1, 0])).toBeNull();
    expect(cosineSimilarity([1, Number.POSITIVE_INFINITY], [1, 0])).toBeNull();
  });

  it('质心平均保持维度；空、零维、维度不一致或非有限向量统一返回 null', () => {
    expect(vectorMean([[1, 2], [3, 4]])).toEqual([2, 3]);
    expect(vectorMean([[1, 2]])).toEqual([1, 2]);
    expect(vectorMean([])).toBeNull();
    expect(vectorMean([[]])).toBeNull();
    expect(vectorMean([[1, 2], [3]])).toBeNull();
    expect(vectorMean([[1, Number.NaN], [3, 4]])).toBeNull();
    expect(vectorMean([[1, Number.POSITIVE_INFINITY]])).toBeNull();
  });
});

describe('缓存键与内容哈希', () => {
  it('对同一输入的键稳定、对输入文本/模型指纹敏感', () => {
    const base = {
      serviceVersion: '1.0.0',
      modelId: 'Qwen/Qwen3-Embedding-0.6B',
      weightsSha256: 'abc',
      dimension: 1024,
      device: 'cuda',
      dtype: 'bfloat16',
      batchSize: 4,
      maxCharsPerView: 1200,
    };
    const left = viewEmbeddingCacheKey({ ...base, texts: ['同一个文本', '第二条'] });
    const again = viewEmbeddingCacheKey({ ...base, texts: ['同一个文本', '第二条'] });
    const otherText = viewEmbeddingCacheKey({ ...base, texts: ['同一个文本', '改过的文本'] });
    const otherModel = viewEmbeddingCacheKey({ ...base, weightsSha256: 'def', texts: ['同一个文本', '第二条'] });
    expect(left).toMatch(/^[a-f0-9]{32}$/);
    expect(again).toBe(left);
    expect(otherText).not.toBe(left);
    expect(otherModel).not.toBe(left);
    expect(cacheKeyOf({ b: 1, a: [2, 3] })).toBe(cacheKeyOf({ a: [2, 3], b: 1 }));
  });

  it('快照内容哈希随原始行变化，行顺序与行号参与', () => {
    const records = [
      { lineNumber: 1, rawJson: '{"content":"甲"}', data: { content: '甲' }, businessId: null },
      { lineNumber: 2, rawJson: '{"content":"乙"}', data: { content: '乙' }, businessId: null },
    ];
    const digest = snapshotContentDigest({ records });
    expect(snapshotContentDigest({ records: [...records] })).toBe(digest);
    expect(
      snapshotContentDigest({ records: [records[0]!, { ...records[1]!, rawJson: '{"content":"丙"}' }] }),
    ).not.toBe(digest);
  });
});
