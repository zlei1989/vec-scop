import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  applyReviewAction,
  createRun,
  getEffectiveLabels,
  importSnapshot,
  predictWithPredictor,
  publishPredictor,
  waitForRunToFinish,
} from '@workbench/api';
import { isolateDataDir } from './helpers';

/**
 * 票 06：用真实本地 Qwen 在 API 层复跑 fixtures/acceptance.jsonl 的验收路径（可选、较慢）。
 * 这只是浏览器验收的补充烟雾；最终验收证据见 docs/e2e-acceptance.md（真实浏览器 + 真实 Qwen）。
 *
 *   # 终端 1：真实本地计算服务（worktree 复用主仓库 apps/model 的运行时与模型）
 *   $env:LABELING_PYTHON = 'D:\Github\数据打标\apps\model\.venv\Scripts\python.exe'
 *   $env:LABELING_MODEL_PATH = 'D:\Github\数据打标\apps\model\models\Qwen3-Embedding-0.6B'
 *   $env:LABELING_ML_PORT = '8765'
 *   pnpm dev:ml
 *
 *   # 终端 2：运行本文件（默认 pnpm test 跳过）
 *   $env:LABELING_REAL_ML_SMOKE = '1'
 *   $env:LABELING_ML_URL = 'http://127.0.0.1:8765'
 *   pnpm exec vitest run apps/web/tests/real-acceptance.smoke.test.ts
 *
 * 数据目录为隔离临时目录，结束自动清理。夹具含 12 条产品资料、12 条项目开发、2 条无关文本。
 * 与浏览器验收一致：内容视角 ×1 + 文档类型视角 ×1、seed 42、HDBSCAN 4/2。
 * 实测聚类 0 = 12 产品 + 2 无关（README/docs 记录），这里对 2 条无关行做显式未归类后再发布。
 */

const enabled = process.env.LABELING_REAL_ML_SMOKE === '1';

function fixturePath(): string {
  return fileURLToPath(new URL('../../../fixtures/acceptance.jsonl', import.meta.url));
}

const PRODUCT_QUERY = '本文档介绍支付产品的功能、费率、适用场景和开通使用步骤。';
const PROJECT_QUERY = '本项目开发方案包含需求分析、接口联调、开发排期、里程碑、测试验收和上线实施。';
const WEATHER_QUERY = '今天上海天气晴朗，最高气温二十六度。';

function expectCompleted(status: string, error: string | null): void {
  if (status !== 'completed') {
    throw new Error(`真实本地 Qwen 运行未完成（status=${status}）：${error ?? '未知错误'}`);
  }
}

describe.skipIf(!enabled)('真实本地 Qwen：acceptance.jsonl 全流程烟雾（API 级）', () => {
  it(
    '真实聚类两个支付标签，保护对生效后发布：产品/项目留出句已分类，无关句不自信归类',
    async () => {
      isolateDataDir();
      const text = readFileSync(fixturePath(), 'utf8');
      const rows = text
        .trimEnd()
        .split('\n')
        .map((line) => JSON.parse(line) as Record<string, unknown>);
      const snapshot = importSnapshot({
        text,
        filename: 'acceptance.jsonl',
        sourceKind: 'upload',
        businessIdField: 'id',
      });
      const created = await createRun({
        snapshotId: snapshot.id,
        views: [
          { name: '内容视角', fields: ['content'], weight: 1 },
          { name: '文档形态视角', fields: ['docType'], weight: 1 },
        ],
        seed: 42,
        model: { device: 'cuda', batchSize: 4, maxCharsPerView: 600 },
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
      const run = await waitForRunToFinish(created.id, { timeoutMs: 300_000 });
      expectCompleted(run.status, run.error);
      expect(run.points).toHaveLength(26);

      const docByLine = new Map(rows.map((row, index) => [index + 1, String(row.docType)]));
      const stats = run.clusters.map((cluster) => {
        const members = run.points.filter((point) => point.cluster === cluster.id);
        const counts: Record<string, number> = {};
        for (const point of members) {
          const docType = docByLine.get(point.lineNumber) ?? '?';
          counts[docType] = (counts[docType] ?? 0) + 1;
        }
        return { id: cluster.id, size: cluster.size, counts };
      });

      // 这个夹具在真实 Qwen + seed 42 下的期望：两个非噪声簇，两个无关行落在产品簇里（需要人工显式未归类）。
      expect(stats).toHaveLength(2);
      const projectCluster = stats.find((item) => (item.counts['项目开发'] ?? 0) > 0)!;
      const productCluster = stats.find((item) => item.id !== projectCluster.id)!;
      expect(projectCluster.counts['项目开发']).toBe(12);
      expect(productCluster.counts['产品资料']).toBe(12);
      expect(productCluster.counts['其他']).toBe(2);
      expect(projectCluster.counts['产品资料'] ?? 0).toBe(0);

      let review = await applyReviewAction(run.id, {
        action: 'create-label',
        clusterId: productCluster.id,
        label: {
          name: '支付产品资料',
          definition: '支付产品资料：功能介绍、费率、适用场景、开通与使用指引。',
          includeWhen: ['产品功能、费率、适用场景与开通使用指引'],
          excludeWhen: ['开发排期、接口联调与上线实施'],
        },
      });
      const labelProduct = review.labels.find((label) => label.name === '支付产品资料')!;
      review = await applyReviewAction(run.id, {
        action: 'create-label',
        clusterId: projectCluster.id,
        label: {
          name: '支付项目开发',
          definition: '支付项目开发：需求分析、接口联调、开发排期、里程碑、测试验收与上线实施。',
          includeWhen: ['需求分析、接口联调、开发排期、里程碑、测试验收与上线实施'],
          excludeWhen: ['产品功能介绍、费率与开通指引'],
        },
      });
      const labelProject = review.labels.find((label) => label.name === '支付项目开发')!;

      // 与浏览器验收相同的复核动作：把簇里混入的 2 条无关文本显式未归类（不进入训练）。
      for (const point of run.points) {
        if (point.cluster >= 0 && docByLine.get(point.lineNumber) === '其他') {
          await applyReviewAction(run.id, {
            action: 'override-row',
            lineNumber: point.lineNumber,
            labelId: null,
            note: '真实烟雾：无关文本，显式未归类（不进入训练）',
          });
        }
      }
      const assignments = getEffectiveLabels(run.id);
      const productLines = assignments
        .filter((item) => item.labelId === labelProduct.id)
        .map((item) => item.lineNumber);
      const projectLines = assignments
        .filter((item) => item.labelId === labelProject.id)
        .map((item) => item.lineNumber);
      expect(productLines).toHaveLength(12);
      expect(projectLines).toHaveLength(12);
      expect(productLines.every((line) => docByLine.get(line) === '产品资料')).toBe(true);
      expect(projectLines.every((line) => docByLine.get(line) === '项目开发')).toBe(true);

      review = await applyReviewAction(run.id, {
        action: 'create-protected-pair',
        sides: [
          { labelId: labelProduct.id, anchors: [productLines[0]!] },
          { labelId: labelProject.id, anchors: [projectLines[0]!] },
        ],
        note: '真实烟雾：支付产品资料 × 支付项目开发 不可合并',
      });
      expect(review.protection?.blocking).toBe(false);
      expect(review.protection?.pairs).toHaveLength(1);
      expect(review.protection?.conflicts).toEqual([]);

      const predictor = publishPredictor(run.id);
      expect(predictor.labelCount).toBe(2);
      expect(predictor.trainingRowCount).toBe(24);
      expect(predictor.taxonomy.map((label) => label.labelName).sort()).toEqual([
        '支付产品资料',
        '支付项目开发',
      ]);
      expect(predictor.anchorChecks.every((check) => check.passed)).toBe(true);
      // 全部确认样本都参与训练；这里只是训练内留一诊断的暂定阈值，不是独立验证。
      expect(predictor.thresholds.provisional).toBe(true);
      expect(predictor.thresholds.source).toBe('training-loo-diagnostic');
      expect(predictor.validation.independent).toBe(false);

      const productRecord = await predictWithPredictor(predictor.id, {
        fields: { content: PRODUCT_QUERY, docType: '产品资料' },
      });
      const projectRecord = await predictWithPredictor(predictor.id, {
        fields: { content: PROJECT_QUERY, docType: '项目开发' },
      });
      const weatherRecord = await predictWithPredictor(predictor.id, {
        fields: { content: WEATHER_QUERY, docType: '其他' },
      });

      expect(productRecord.prediction.status).toBe('classified');
      expect(productRecord.prediction.candidates[0]?.labelName).toBe('支付产品资料');
      expect(productRecord.prediction.evidence[0]?.labelName).toBe('支付产品资料');
      expect(projectRecord.prediction.status).toBe('classified');
      expect(projectRecord.prediction.candidates[0]?.labelName).toBe('支付项目开发');
      expect(projectRecord.prediction.evidence[0]?.labelName).toBe('支付项目开发');
      expect(['ambiguous', 'unknown']).toContain(weatherRecord.prediction.status);

      console.log(
        JSON.stringify({
          smoke: 'real-local-qwen-t06-acceptance',
          runId: run.id,
          snapshotId: snapshot.id,
          clusterCount: run.stats.clusterCount,
          noiseCount: run.stats.noiseCount,
          stats,
          thresholds: predictor.thresholds,
          validation: predictor.validation,
          product: {
            status: productRecord.prediction.status,
            candidates: productRecord.prediction.candidates,
            gap: productRecord.prediction.gap,
          },
          project: {
            status: projectRecord.prediction.status,
            candidates: projectRecord.prediction.candidates,
            gap: projectRecord.prediction.gap,
          },
          weather: {
            status: weatherRecord.prediction.status,
            candidates: weatherRecord.prediction.candidates,
            gap: weatherRecord.prediction.gap,
          },
        }),
      );
    },
    330_000,
  );
});
