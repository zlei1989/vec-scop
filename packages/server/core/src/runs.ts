import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { RunRecordSchema, type CacheArtifactKind, type RunRecord } from '@vec-scope/contracts';
import { atomicWrite } from './fs-safe';
import { getCacheArtifactFile, getDataDir, getRunFile, getRunsDir } from './paths';

export const RUN_ID_PATTERN = /^run_[a-zA-Z0-9-]+$/;

export class RunExistsError extends Error {
  constructor(id: string) {
    super(`运行已存在且不可覆盖：${id}`);
    this.name = 'RunExistsError';
  }
}

export function newRunId(): string {
  return `run_${randomUUID()}`;
}

export function isRunId(value: string): boolean {
  return RUN_ID_PATTERN.test(value);
}

/** 运行记录是不可变配置的当前状态快照；允许更新状态，但配置不提供修改入口。 */
export function writeRun(run: RunRecord, dataDir = getDataDir()): void {
  const parsed = RunRecordSchema.parse(run);
  atomicWrite(getRunFile(parsed.id, dataDir), JSON.stringify(parsed, null, 2));
}

export function readRun(id: string, dataDir = getDataDir()): RunRecord | null {
  if (!isRunId(id)) return null;
  const file = getRunFile(id, dataDir);
  if (!existsSync(file)) return null;
  try {
    const raw = readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
    return RunRecordSchema.parse(JSON.parse(raw));
  } catch {
    return null;
  }
}

/** 最新的运行排在最前；同一毫秒内以 ID 倒序稳定排序。 */
export function listRunRecords(dataDir = getDataDir()): RunRecord[] {
  const dir = getRunsDir(dataDir);
  if (!existsSync(dir)) return [];
  const runs: RunRecord[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory() || !isRunId(entry.name)) continue;
    const run = readRun(entry.name, dataDir);
    if (run) runs.push(run);
  }
  runs.sort((left, right) => right.createdAt.localeCompare(left.createdAt) || right.id.localeCompare(left.id));
  return runs;
}

/** 读取本地缓存制品的原始 JSON（尚未按契约校验，由调用方选择 schema）。 */
export function readCacheArtifact(
  cacheKey: string,
  kind: CacheArtifactKind,
  dataDir = getDataDir(),
): unknown | null {
  const file = getCacheArtifactFile(kind, cacheKey, dataDir);
  if (!existsSync(file)) return null;
  const raw = readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  return JSON.parse(raw) as unknown;
}

export function writeCacheArtifact(
  cacheKey: string,
  kind: CacheArtifactKind,
  artifact: unknown,
  dataDir = getDataDir(),
): { path: string; byteSize: number } {
  const file = getCacheArtifactFile(kind, cacheKey, dataDir);
  const data = JSON.stringify(artifact);
  // 内容寻址：同键应得同内容；仍允许重写，便于修复损坏/旧版本的缓存文件。
  atomicWrite(file, data);
  return { path: `cache/${kind}/${cacheKey}.json`, byteSize: Buffer.byteLength(data, 'utf8') };
}

export function cacheArtifactExists(
  cacheKey: string,
  kind: CacheArtifactKind,
  dataDir = getDataDir(),
): boolean {
  return existsSync(getCacheArtifactFile(kind, cacheKey, dataDir));
}
