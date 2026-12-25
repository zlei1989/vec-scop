import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

/** 覆盖默认数据目录（仓库根 `data/`）的环境变量。 */
export const DATA_DIR_ENV = 'LABELING_DATA_DIR';

/** 从当前目录向上找 pnpm-workspace.yaml，保证从 apps/web 启动时数据仍落在仓库根。 */
export function findRepoRoot(start = process.cwd()): string {
  let current = resolve(/* turbopackIgnore: true */ start);
  for (;;) {
    if (existsSync(join(current, 'pnpm-workspace.yaml'))) return current;
    const parent = resolve(/* turbopackIgnore: true */ current, '..');
    if (parent === current) return resolve(/* turbopackIgnore: true */ start);
    current = parent;
  }
}

/** 每次调用都重新读取环境变量，测试可用临时目录隔离数据。 */
export function getDataDir(): string {
  const fromEnv = process.env[DATA_DIR_ENV]?.trim();
  if (fromEnv) return resolve(fromEnv);
  return join(findRepoRoot(), 'data');
}

export function getSnapshotsDir(dataDir = getDataDir()): string {
  return join(dataDir, 'snapshots');
}

export function getSnapshotDir(id: string, dataDir = getDataDir()): string {
  return join(getSnapshotsDir(dataDir), id);
}

export function getSnapshotFile(id: string, dataDir = getDataDir()): string {
  return join(getSnapshotDir(id, dataDir), 'snapshot.json');
}

export function getLlmSettingsFile(dataDir = getDataDir()): string {
  return join(dataDir, 'llm-settings.json');
}

export function getRunsDir(dataDir = getDataDir()): string {
  return join(dataDir, 'runs');
}

/** 数据集级复核状态（标签体系、覆写、审计）按快照 ID 存放。 */
export function getReviewsDir(dataDir = getDataDir()): string {
  return join(dataDir, 'reviews');
}

export function getReviewFile(snapshotId: string, dataDir = getDataDir()): string {
  if (!/^snap_[a-zA-Z0-9-]+$/.test(snapshotId)) throw new Error('非法的快照 ID');
  return join(getReviewsDir(dataDir), `${snapshotId}.json`);
}

export function getRunDir(id: string, dataDir = getDataDir()): string {
  return join(getRunsDir(dataDir), id);
}

export function getRunFile(id: string, dataDir = getDataDir()): string {
  return join(getRunDir(id, dataDir), 'run.json');
}

/** 票 06：跨对象的系统审计事件（设置、发布、测试、判定、纠错），每个事件一个不可变 JSON 文件。 */
export function getAuditLogDir(dataDir = getDataDir()): string {
  return join(dataDir, 'audit-log');
}

/** 票 05：不可变预测版本、测试记录、人工判定与独立纠错池（每项一个 JSON 文件）。 */
export function getPredictorsDir(dataDir = getDataDir()): string {
  return join(dataDir, 'predictors');
}

export function getPredictorFile(id: string, dataDir = getDataDir()): string {
  if (!/^pred_[a-zA-Z0-9-]+$/.test(id)) throw new Error('非法的预测版本 ID');
  return join(getPredictorsDir(dataDir), `${id}.json`);
}

export function getTestRecordsDir(dataDir = getDataDir()): string {
  return join(dataDir, 'test-records');
}

export function getTestRecordFile(id: string, dataDir = getDataDir()): string {
  if (!/^tr_[a-zA-Z0-9-]+$/.test(id)) throw new Error('非法的测试记录 ID');
  return join(getTestRecordsDir(dataDir), `${id}.json`);
}

export function getTestJudgementsDir(dataDir = getDataDir()): string {
  return join(dataDir, 'test-judgements');
}

/** 每条测试记录至多一条不可变人工判定，按测试记录 ID 存放。 */
export function getTestJudgementFile(testRecordId: string, dataDir = getDataDir()): string {
  if (!/^tr_[a-zA-Z0-9-]+$/.test(testRecordId)) throw new Error('非法的测试记录 ID');
  return join(getTestJudgementsDir(dataDir), `${testRecordId}.json`);
}

export function getCorrectionsDir(dataDir = getDataDir()): string {
  return join(dataDir, 'corrections');
}

export function getCorrectionFile(id: string, dataDir = getDataDir()): string {
  if (!/^cor_[a-zA-Z0-9-]+$/.test(id)) throw new Error('非法的纠错条目 ID');
  return join(getCorrectionsDir(dataDir), `${id}.json`);
}

/** 内容寻址缓存：data/cache/<制品类型>/<cacheKey>.json。 */
export function getCacheDir(dataDir = getDataDir()): string {
  return join(dataDir, 'cache');
}

export function getCacheArtifactFile(
  kind: string,
  cacheKey: string,
  dataDir = getDataDir(),
): string {
  if (!/^[a-z-]+$/.test(kind) || !/^[a-f0-9]{32}$/.test(cacheKey)) {
    throw new Error('非法的缓存制品路径参数');
  }
  return join(getCacheDir(dataDir), kind, `${cacheKey}.json`);
}

/** 相对数据目录的 POSIX 路径，持久化到运行记录中供后续票定位。 */
export function cacheArtifactRelativePath(kind: string, cacheKey: string): string {
  if (!/^[a-z-]+$/.test(kind) || !/^[a-f0-9]{32}$/.test(cacheKey)) {
    throw new Error('非法的缓存制品路径参数');
  }
  return `cache/${kind}/${cacheKey}.json`;
}
