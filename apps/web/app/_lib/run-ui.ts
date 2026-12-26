import type { RunStageName, RunStageStatus, RunStatus } from '@vec-scope/contracts';

export const STAGE_LABELS: Record<RunStageName, string> = {
  embed: '本地嵌入',
  reduce: 'UMAP 聚类降维',
  cluster: 'HDBSCAN 聚类',
  visualize: '二维展示 UMAP',
};

export const STAGE_DESCRIPTIONS: Record<RunStageName, string> = {
  embed: 'Qwen3-Embedding-0.6B 按视角编码并 L2 归一化，再按权重合并、整体归一化',
  reduce: '只在聚类空间降维（默认 10 维）；这些坐标进入 HDBSCAN',
  cluster: '对聚类空间坐标运行 HDBSCAN；-1 是噪声，不是标签',
  visualize: '另做一次独立 2D UMAP，只用于散点展示，不参与聚类',
};

export const RUN_STATUS_LABELS: Record<RunStatus, string> = {
  queued: '排队中',
  running: '运行中',
  completed: '已完成',
  failed: '失败',
  cancelled: '已取消',
};

export const STAGE_STATUS_LABELS: Record<RunStageStatus, string> = {
  pending: '等待执行',
  running: '执行中',
  completed: '完成',
  failed: '失败',
  cancelled: '已取消',
};

export type UiBadgeTone =
  | 'neutral'
  | 'outline'
  | 'primary'
  | 'success'
  | 'warning'
  | 'danger'
  | 'info';

export const RUN_STATUS_TONE: Record<RunStatus, UiBadgeTone> = {
  queued: 'info',
  running: 'primary',
  completed: 'success',
  failed: 'danger',
  cancelled: 'neutral',
};

export const STAGE_STATUS_TONE: Record<RunStageStatus, UiBadgeTone> = {
  pending: 'neutral',
  running: 'primary',
  completed: 'success',
  failed: 'danger',
  cancelled: 'neutral',
};

/** 12 个高对比度簇颜色；噪声固定为灰色，绝不借用簇颜色。 */
export const CLUSTER_PALETTE = [
  '#1d5c43',
  '#2f6f9f',
  '#b4661b',
  '#6d4a9c',
  '#0f766e',
  '#a52a20',
  '#9d3c6b',
  '#6b7f1f',
  '#8b5e3c',
  '#2a7a98',
  '#4f46a5',
  '#8a6d1a',
] as const;
export const NOISE_COLOR = '#87948c';

export function clusterColor(clusterId: number): string {
  if (clusterId < 0) return NOISE_COLOR;
  return CLUSTER_PALETTE[((clusterId % CLUSTER_PALETTE.length) + CLUSTER_PALETTE.length) % CLUSTER_PALETTE.length]!;
}

export function clusterLabel(clusterId: number): string {
  return clusterId < 0 ? '噪声' : `簇 ${clusterId}`;
}

export function shortRunId(id: string): string {
  const body = id.startsWith('run_') ? id.slice(4) : id;
  return body.length > 12 ? `${body.slice(0, 8)}…` : body;
}

export function formatDuration(ms: number | null): string {
  if (ms === null) return '—';
  if (ms < 1000) return `${ms} ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} s`;
  return `${Math.floor(ms / 60_000)} 分 ${Math.round((ms % 60_000) / 1000)} 秒`;
}

export function formatProbability(value: number): string {
  return `${Math.round(value * 100)}%`;
}
