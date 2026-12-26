import {
  applyReviewAction,
  classifyVector,
  createRun,
  getEffectiveLabels,
  getPublishGate,
  predictWithPredictor,
  publishPredictor,
  recordTestFeedback,
  waitForRunToFinish,
} from '@vec-scope/api';
import type { RunDetail } from '@vec-scope/contracts';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { isolateDataDir } from './helpers';
import { importSampleSnapshot } from './run-fixtures';

/**
 * 真实本地 Qwen 的「发布预测版本 → 测试结果 → 人工判定」烟雾（可选、较慢）。
 *
 *   # 终端 1：真实本地计算服务（worktree 指向主仓库 apps/model 的运行时与模型）
 *   $env:LABELING_PYTHON = 'D:\Github\数据打标\apps\model\.venv\Scripts\python.exe'
 *   $env:LABELING_MODEL_PATH = 'D:\Github\数据打标\apps\model\models\Qwen3-Embedding-0.6B'
 *   $env:LABELING_ML_PORT = '18766'
 *   pnpm dev:ml
 *
 *   # 终端 2：运行本文件（默认 pnpm test 跳过）
 *   $env:LABELING_REAL_ML_SMOKE = '1'
 *   $env:LABELING_ML_URL = 'http://127.0.0.1:18766'
 *   pnpm exec vitest run apps/web/tests/real-predictor.smoke.test.ts
 *
 * 全程使用真实 Qwen3-Embedding-0.6B（同一模型、同一权重指纹），不依赖任何假向量；
 * 数据目录是隔离的临时目录，结束后自动清理。聚类结果里的簇边界不保证与人工标签一致：
 * 这里按「簇多数类绑定标签 + 另一类行显式未归类（不进入训练）」确认人工标签，
 * 再验证真实 Qwen 下的发布、留出句分类、无关句不确定与人工判定。
 */
const enabled = process.env.LABELING_REAL_ML_SMOKE === '1';

const PRODUCT_QUERY_FIELDS = {
  content: '本文档介绍支付产品的功能、费率、适用场景和开通使用步骤。',
  title: '支付产品资料',
};
const PROJECT_QUERY_FIELDS = {
  content: '本项目开发方案包含需求分析、接口联调、开发排期、里程碑、测试验收和上线实施。',
  title: '支付项目开发',
};
const UNRELATED_QUERY_FIELDS = {
  content: '今天上海天气晴朗，最高气温二十六度。',
  title: '其他',
};

function isProjectLine(lineNumber: number): boolean {
  // 与 run-fixtures.sampleJsonl 的夹具一致：每 3 条中第 3 条是「支付项目开发」。
  return (lineNumber - 1) % 3 === 2;
}

function describeRunFailure(run: RunDetail): string {
  return `真实本地 Qwen 运行失败（failedStage=${run.failedStage ?? 'null'}）：\n${run.error ?? '未知错误'}`;
}

describe.skipIf(!enabled)('真实本地 Qwen：发布预测版本并从测试结果页的 API 路径预测', () => {
  it(
    '真实 Qwen 发布不可变预测版本：留出句已分类且标签正确，无关句不自信归类；判定不改变版本与预测',
    async () => {
      const env = isolateDataDir();
      const previousMlUrl = process.env.LABELING_ML_URL;
      process.env.LABELING_ML_URL = previousMlUrl?.trim() || 'http://127.0.0.1:8765';
      try {
        const snapshot = importSampleSnapshot(24);
        const created = await createRun({
          snapshotId: snapshot.id,
          views: [
            { name: '内容视角', fields: ['content'], weight: 1 },
            { name: '文档形态视角', fields: ['title'], weight: 0.5 },
          ],
          seed: 42,
          model: { device: 'cuda', batchSize: 4, maxCharsPerView: 500 },
          umap: { nNeighbors: 15, minDist: 0.1, nComponents: 10, metric: 'cosine' },
          visualization: { nNeighbors: 15, minDist: 0.15, metric: 'cosine' },
          hdbscan: {
            minClusterSize: 4,
            minSamples: 2,
            clusterSelectionMethod: 'eom',
            clusterSelectionEpsilon: 0,
            allowSingleCluster: false,
          },
        });
        const completed = await waitForRunToFinish(created.id, { timeoutMs: 280_000 });
        if (completed.status !== 'completed') throw new Error(describeRunFailure(completed));

        // 真实聚类：按簇里的多数类决定该簇绑定的标签；少数类行显式未归类，不进入训练。
        const points = completed.points;
        const clusterStats = completed.clusters.map((cluster) => {
          const members = points.filter((point) => point.cluster === cluster.id);
          const projectCount = members.filter((point) => isProjectLine(point.lineNumber)).length;
          return {
            id: cluster.id,
            size: members.length,
            projectCount,
            productCount: members.length - projectCount,
          };
        });
        if (clusterStats.length < 2) {
          throw new Error(
            `真实聚类只得到 ${clusterStats.length} 个非噪声簇，无法按夹具确认两类标签；请检查真实嵌入/聚类结果：${JSON.stringify(
              clusterStats,
            )}`,
          );
        }
        const clusterB = [...clusterStats].sort(
          (left, right) =>
            right.projectCount - left.projectCount || right.size - left.size || left.id - right.id,
        )[0]!;
        const clusterA = [...clusterStats]
          .filter((item) => item.id !== clusterB.id)
          .sort(
            (left, right) =>
              right.productCount - left.productCount || right.size - left.size || left.id - right.id,
          )[0]!;
        if (clusterB.projectCount < 2 || clusterA.productCount < 2) {
          throw new Error(
            `真实聚类的簇没有足够的两类确认样本（A 簇产品 ${clusterA.productCount} 条，B 簇项目 ${clusterB.projectCount} 条）；` +
              `簇统计：${JSON.stringify(clusterStats)}`,
          );
        }

        const afterA = await applyReviewAction(completed.id, {
          action: 'create-label',
          clusterId: clusterA.id,
          label: {
            name: '支付产品资料',
            definition: '支付产品资料：功能介绍、费率、适用场景、开通与使用指引。',
            includeWhen: ['功能介绍、费率、适用场景与开通使用指引'],
            excludeWhen: ['开发排期、接口联调与上线实施'],
          },
        });
        const labelA = afterA.labels.find((label) => label.name === '支付产品资料');
        expect(labelA).toBeDefined();
        const afterB = await applyReviewAction(completed.id, {
          action: 'create-label',
          clusterId: clusterB.id,
          label: {
            name: '支付项目开发',
            definition: '支付项目开发方案：需求分析、接口联调、开发排期与上线实施。',
            includeWhen: ['需求分析、接口联调、开发排期与上线实施'],
            excludeWhen: ['产品功能介绍与费率说明'],
          },
        });
        const labelB = afterB.labels.find((label) => label.name === '支付项目开发');
        expect(labelB).toBeDefined();

        for (const point of points) {
          const cluster = point.cluster;
          if (cluster === clusterA.id && isProjectLine(point.lineNumber)) {
            await applyReviewAction(completed.id, {
              action: 'override-row',
              lineNumber: point.lineNumber,
              labelId: null,
              note: '真实 smoke：非本簇主类，显式未归类（不进入训练）',
            });
          } else if (cluster === clusterB.id && !isProjectLine(point.lineNumber)) {
            await applyReviewAction(completed.id, {
              action: 'override-row',
              lineNumber: point.lineNumber,
              labelId: null,
              note: '真实 smoke：非本簇主类，显式未归类（不进入训练）',
            });
          }
        }

        const assignments = getEffectiveLabels(completed.id);
        const confirmedA = assignments.filter((item) => item.labelId === labelA!.id);
        const confirmedB = assignments.filter((item) => item.labelId === labelB!.id);
        expect(confirmedA.length).toBeGreaterThanOrEqual(2);
        expect(confirmedB.length).toBeGreaterThanOrEqual(2);
        expect(confirmedA.every((item) => !isProjectLine(item.lineNumber))).toBe(true);
        expect(confirmedB.every((item) => isProjectLine(item.lineNumber))).toBe(true);
        // 确认行来自不同簇 → 04 的 cluster-mixed 不阻断（也没有把行覆写成另一侧标签）
        expect(confirmedA[0]!.clusterId).not.toBe(confirmedB[0]!.clusterId);

        const pairResponse = await applyReviewAction(completed.id, {
          action: 'create-protected-pair',
          sides: [
            { labelId: labelA!.id, anchors: [confirmedA[0]!.lineNumber] },
            { labelId: labelB!.id, anchors: [confirmedB[0]!.lineNumber] },
          ],
          note: '真实 smoke：支付产品资料 × 支付项目开发',
        });
        expect(pairResponse.protectedPairs).toHaveLength(1);

        const gate = getPublishGate(completed.id);
        if (!gate.allowed) {
          throw new Error(
            `真实 smoke 的 04 发布门禁未通过：${JSON.stringify(gate.blockers.map((blocker) => blocker.message))}`,
          );
        }
        expect(gate.allowed).toBe(true);

        const predictor = publishPredictor(completed.id);
        expect(predictor.taxonomy.map((label) => label.labelName).sort()).toEqual([
          '支付产品资料',
          '支付项目开发',
        ]);
        expect(predictor.labelCount).toBe(2);
        expect(predictor.trainingRowCount).toBe(confirmedA.length + confirmedB.length);
        expect(predictor.taxonomy.find((label) => label.labelId === labelA!.id)!.sampleCount).toBe(
          confirmedA.length,
        );
        expect(predictor.taxonomy.find((label) => label.labelId === labelB!.id)!.sampleCount).toBe(
          confirmedB.length,
        );
        expect(predictor.classifier.method).toBe('cosine-nearest-neighbor-v1');
        expect(predictor.anchorChecks).toHaveLength(2);
        expect(predictor.anchorChecks.every((check) => check.passed)).toBe(true);
        expect(predictor.model.weightsSha256).toMatch(/^[a-f0-9]{64}$/);
        expect(predictor.source.combinedDimension).toBeGreaterThan(0);

        // 诊断（供验收/调参参考）：真实留一验证的 gap 分布
        const storedVersion = JSON.parse(
          readFileSync(join(env.dir, 'predictors', `${predictor.id}.json`), 'utf8'),
        ) as {
          trainingSamples: Array<{
            lineNumber: number;
            labelId: string;
            vector: number[];
            preview: string;
          }>;
        };
        const looGaps = storedVersion.trainingSamples
          .map((sample) => {
            const result = classifyVector({
              queryVector: sample.vector,
              samples: storedVersion.trainingSamples,
              labels: predictor.taxonomy.map((label) => ({
                labelId: label.labelId,
                labelName: label.labelName,
              })),
              acceptThreshold: 0,
              minGap: 0,
              excludeLineNumbers: [sample.lineNumber],
            });
            return result.candidates[0]?.labelId === sample.labelId ? (result.gap ?? 0) : null;
          })
          .filter((gap): gap is number => gap !== null)
          .sort((left, right) => left - right);
        console.log(
          JSON.stringify({
            smoke: 'real-local-qwen-gap-diagnostics',
            looGapCount: looGaps.length,
            looGapMin: looGaps[0],
            looGapP10: looGaps[Math.floor(looGaps.length * 0.1)],
            looGapP25: looGaps[Math.floor(looGaps.length * 0.25)],
            looGapMedian: looGaps[Math.floor(looGaps.length * 0.5)],
          }),
        );

        const productRecord = await predictWithPredictor(predictor.id, {
          fields: PRODUCT_QUERY_FIELDS,
        });
        const projectRecord = await predictWithPredictor(predictor.id, {
          fields: PROJECT_QUERY_FIELDS,
        });
        const unrelatedRecord = await predictWithPredictor(predictor.id, {
          fields: UNRELATED_QUERY_FIELDS,
        });

        console.log(
          JSON.stringify({
            smoke: 'real-local-qwen-predictor',
            runId: completed.id,
            predictorId: predictor.id,
            clusterCount: completed.stats.clusterCount,
            noiseCount: completed.stats.noiseCount,
            trainingRows: predictor.trainingRowCount,
            perLabel: predictor.taxonomy.map((label) => [label.labelName, label.sampleCount]),
            thresholds: predictor.thresholds,
            validation: predictor.validation,
            predictions: {
              product: {
                status: productRecord.prediction.status,
                candidates: productRecord.prediction.candidates,
                gap: productRecord.prediction.gap,
                evidence: productRecord.prediction.evidence.map((item) => [
                  item.labelName,
                  item.similarity,
                ]),
              },
              project: {
                status: projectRecord.prediction.status,
                candidates: projectRecord.prediction.candidates,
                gap: projectRecord.prediction.gap,
                evidence: projectRecord.prediction.evidence.map((item) => [
                  item.labelName,
                  item.similarity,
                ]),
              },
              unrelated: {
                status: unrelatedRecord.prediction.status,
                candidates: unrelatedRecord.prediction.candidates,
                gap: unrelatedRecord.prediction.gap,
              },
            },
          }),
        );

        // 留出句：必须「已分类」且主标签是复核对的那一类，证据来自冻结训练记录
        expect(productRecord.prediction.status).toBe('classified');
        expect(productRecord.prediction.candidates[0]?.labelName).toBe('支付产品资料');
        expect(productRecord.prediction.evidence.length).toBeGreaterThan(0);
        expect(productRecord.prediction.evidence[0]!.labelName).toBe('支付产品资料');
        expect(projectRecord.prediction.status).toBe('classified');
        expect(projectRecord.prediction.candidates[0]?.labelName).toBe('支付项目开发');
        expect(projectRecord.prediction.evidence.length).toBeGreaterThan(0);
        expect(projectRecord.prediction.evidence[0]!.labelName).toBe('支付项目开发');

        // 无关句：不能自信归入两个支付标签
        expect(['ambiguous', 'unknown']).toContain(unrelatedRecord.prediction.status);
        expect(unrelatedRecord.prediction.provisional).toBe(predictor.thresholds.provisional);

        // 人工判定：仅追加不可变记录/纠错池，不改变版本与预测
        const feedback = recordTestFeedback(productRecord.id, {
          verdict: 'correct',
          note: '真实 smoke：留出句分类正确',
        });
        expect(feedback.record.judgement?.verdict).toBe('correct');
        expect(feedback.correction).toBeNull();
        const again = await predictWithPredictor(predictor.id, { fields: PRODUCT_QUERY_FIELDS });
        expect(again.prediction).toEqual(productRecord.prediction);
        expect(again.predictorId).toBe(predictor.id);
      } finally {
        if (previousMlUrl === undefined) delete process.env.LABELING_ML_URL;
        else process.env.LABELING_ML_URL = previousMlUrl;
        env.restore();
      }
    },
    420_000,
  );
});
