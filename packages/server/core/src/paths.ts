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
