import { importSnapshot } from '@vec-scope/api';
import type { CreateRunRequest, Snapshot } from '@vec-scope/contracts';

/** 聚类测试用的小型合成 JSONL：每条都有内容与文档形态（title）字段。 */
export function sampleJsonl(count = 24): string {
  return Array.from({ length: count }, (_, index) => {
    const isProject = index % 3 === 2;
    const title = isProject ? '支付项目开发' : '支付产品资料';
    const content = isProject
      ? `支付项目开发方案第 ${index + 1} 条：需求分析、接口联调、开发排期、里程碑、测试验收与上线实施。`
      : `支付产品资料第 ${index + 1} 条：功能介绍、费率、适用场景、开通与使用指引、退款说明。`;
    return JSON.stringify({ id: `row-${index + 1}`, title, content });
  }).join('\n');
}

export function importSampleSnapshot(count = 24, text = sampleJsonl(count)): Snapshot {
  return importSnapshot({
    text,
    filename: 'clustering-fixture.jsonl',
    sourceKind: 'upload',
    businessIdField: 'id',
  });
}

export function defaultViews(): CreateRunRequest['views'] {
  return [
    { name: '内容视角', fields: ['content'], weight: 1 },
    { name: '文档形态视角', fields: ['title'], weight: 0.3 },
  ];
}

/** 24 条记录、轻量参数，便于快速跑通 4 个阶段。 */
export function defaultRunRequest(snapshotId: string): CreateRunRequest {
  return {
    snapshotId,
    views: defaultViews(),
    seed: 7,
    model: { device: 'cuda', batchSize: 5, maxCharsPerView: 500 },
    umap: { nNeighbors: 5, minDist: 0.1, nComponents: 4, metric: 'cosine' },
    visualization: { nNeighbors: 5, minDist: 0.15, metric: 'cosine' },
    hdbscan: {
      minClusterSize: 3,
      minSamples: 2,
      clusterSelectionMethod: 'eom',
      clusterSelectionEpsilon: 0,
      allowSingleCluster: false,
    },
  };
}
