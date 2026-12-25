import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { SnapshotSchema, type Snapshot, type SnapshotSummary } from '@workbench/contracts';
import { atomicWrite } from './fs-safe';
import { getDataDir, getSnapshotFile, getSnapshotsDir } from './paths';

export const SNAPSHOT_ID_PATTERN = /^snap_[a-zA-Z0-9-]+$/;

export class SnapshotExistsError extends Error {
  constructor(id: string) {
    super(`快照已存在且不可覆盖：${id}`);
    this.name = 'SnapshotExistsError';
  }
}

export function newSnapshotId(): string {
  return `snap_${randomUUID()}`;
}

export function isSnapshotId(value: string): boolean {
  return SNAPSHOT_ID_PATTERN.test(value);
}

export function toSnapshotSummary(snapshot: Snapshot): SnapshotSummary {
  return {
    schemaVersion: snapshot.schemaVersion,
    id: snapshot.id,
    createdAt: snapshot.createdAt,
    sourceKind: snapshot.sourceKind,
    filename: snapshot.filename,
    businessIdField: snapshot.businessIdField,
    stats: snapshot.stats,
  };
}

/** 创建新快照；目标已存在时拒绝覆盖，保证已存在的快照不可变。 */
export function writeSnapshot(snapshot: Snapshot, dataDir = getDataDir()): void {
  const parsed = SnapshotSchema.parse(snapshot);
  const file = getSnapshotFile(parsed.id, dataDir);
  if (existsSync(file)) throw new SnapshotExistsError(parsed.id);
  atomicWrite(file, JSON.stringify(parsed));
}

export function readSnapshot(id: string, dataDir = getDataDir()): Snapshot | null {
  if (!isSnapshotId(id)) return null;
  const file = getSnapshotFile(id, dataDir);
  if (!existsSync(file)) return null;
  const raw = readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  return SnapshotSchema.parse(JSON.parse(raw));
}

/** 最新导入排在最前；同一毫秒的导入以快照 ID 倒序稳定排序。 */
export function listSnapshots(dataDir = getDataDir()): SnapshotSummary[] {
  const dir = getSnapshotsDir(dataDir);
  if (!existsSync(dir)) return [];
  const summaries: SnapshotSummary[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory() || !isSnapshotId(entry.name)) continue;
    const snapshot = readSnapshot(entry.name, dataDir);
    if (snapshot) summaries.push(toSnapshotSummary(snapshot));
  }
  summaries.sort(
    (left, right) =>
      right.createdAt.localeCompare(left.createdAt) || right.id.localeCompare(left.id),
  );
  return summaries;
}
