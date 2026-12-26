import { waitForRunToFinish } from '@workbench/api';
import {
  RUN_MODEL_ID,
  type HdbscanAssignmentsArtifact,
  type RunDetail,
  type ViewEmbeddingsArtifact,
} from '@workbench/contracts';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { isolateDataDir } from './helpers';
import { importSampleSnapshot } from './run-fixtures';

/**
 * 真实本地 Qwen 烟雾测试（可选、较慢）：
 *
 *   # 终端 1：真实本地计算服务（worktree 指向主仓库的 apps/model 运行时与模型即可）
 *   $env:LABELING_PYTHON = 'D:\Github\数据打标\apps\model\.venv\Scripts\python.exe'
 *   $env:LABELING_MODEL_PATH = 'D:\Github\数据打标\apps\model\models\Qwen3-Embedding-0.6B'
 *   pnpm dev:ml
 *
 *   # 终端 2：运行本测试（默认 pnpm test 会跳过）
 *   $env:LABELING_REAL_ML_SMOKE = '1'
 *   pnpm vitest run apps/web/tests/real-ml.smoke.test.ts
 *
 * 它通过真实 FastAPI 服务完成 视角 → Qwen 嵌入 → UMAP 聚类降维 → HDBSCAN → 2D UMAP 全链路。
 * 不使用任何假向量；数据目录是隔离的临时目录，结束后自动清理。
 */
const enabled = process.env.LABELING_REAL_ML_SMOKE === '1';

describe.skipIf(!enabled)('真实本地 Qwen3-Embedding-0.6B 烟雾测试', () => {
  it(
    '真实 FastAPI 计算服务走通 embed → reduce → cluster → visualize，并写出可复用的本地制品',
    async () => {
      const env = isolateDataDir();
      const previousMlUrl = process.env.LABELING_ML_URL;
      process.env.LABELING_ML_URL = previousMlUrl?.trim() || 'http://127.0.0.1:8765';
      try {
        const snapshot = importSampleSnapshot(24);
        const { createRun } = await import('@workbench/api');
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
        expect(created.status).toMatch(/queued|running|completed/);
        const run: RunDetail = await waitForRunToFinish(created.id, { timeoutMs: 280_000 });
        if (run.status !== 'completed') {
          throw new Error(
            `真实本地 Qwen 运行失败（failedStage=${run.failedStage ?? 'null'}）：\n${run.error ?? '未知错误'}`,
          );
        }
        expect(run.error).toBeNull();
        expect(run.failedStage).toBeNull();
        expect(run.stages.map((stage) => stage.status)).toEqual([
          'completed',
          'completed',
          'completed',
          'completed',
        ]);
        expect(run.model).not.toBeNull();
        expect(run.model?.id).toBe(RUN_MODEL_ID);
        expect(run.model?.device).toBe('cuda');
        expect(run.model?.dtype).toBe('bfloat16');
        expect(run.model?.dimension).toBe(1024);
        expect(run.model?.weightsSha256).toMatch(/^[a-f0-9]{64}$/);
        // docs/qwen-local-runtime.md 记录的本地权重 SHA-256；指纹不符说明不是调查过的模型文件。
        expect(run.model?.weightsSha256.startsWith('0437e45c')).toBe(true);
        expect(run.artifacts.views).toHaveLength(2);
        expect(run.artifacts.views.every((view) => view.dimension === 1024)).toBe(true);
        expect(run.stats.combinedDimension).toBe(2048);
        expect(run.artifacts.clustering).not.toBeNull();
        expect(run.artifacts.visualization).not.toBeNull();
        expect(run.detailError).toBeNull();
        expect(run.points).toHaveLength(24);
        expect(run.stats.clusterCount! + (run.stats.noiseCount ?? 0)).toBeGreaterThan(0);
        expect(
          run.clusters.reduce((sum, cluster) => sum + cluster.size, 0) + (run.stats.noiseCount ?? 0),
        ).toBe(24);
        expect(run.points.filter((point) => point.cluster === -1)).toHaveLength(
          run.stats.noiseCount ?? 0,
        );

        const dataDir = process.env.LABELING_DATA_DIR as string;
        const readArtifact = <T,>(path: string | null | undefined): T => {
          expect(path).toBeTruthy();
          return JSON.parse(readFileSync(join(dataDir, path as string), 'utf8')) as T;
        };
        const viewArtifact = readArtifact<ViewEmbeddingsArtifact>(run.artifacts.views[0]!.path);
        expect(viewArtifact.vectors).toHaveLength(24);
        expect(viewArtifact.vectors.every((vector) => vector.length === 1024)).toBe(true);
        for (const vector of viewArtifact.vectors) {
          const norm = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
          expect(Math.abs(norm - 1)).toBeLessThan(1e-3);
        }
        const assignments = readArtifact<HdbscanAssignmentsArtifact>(run.artifacts.clustering?.path);
        expect(assignments.labels).toHaveLength(24);
        expect(assignments.probabilities).toHaveLength(24);
        expect(assignments.clusterCount).toBe(run.stats.clusterCount);

        console.log(
          JSON.stringify({
            smoke: 'real-local-qwen',
            runId: run.id,
            status: run.status,
            model: run.model?.id,
            device: run.model?.device,
            dtype: run.model?.dtype,
            dimension: run.model?.dimension,
            weightsSha256: run.model?.weightsSha256,
            combinedDimension: run.stats.combinedDimension,
            clusterCount: run.stats.clusterCount,
            noiseCount: run.stats.noiseCount,
            stageDurationsMs: Object.fromEntries(
              run.stages.map((stage) => [stage.name, stage.durationMs]),
            ),
          }),
        );
      } finally {
        if (previousMlUrl === undefined) delete process.env.LABELING_ML_URL;
        else process.env.LABELING_ML_URL = previousMlUrl;
        env.restore();
      }
    },
    300_000,
  );
});
