import { existsSync, readdirSync, readFileSync } from 'node:fs';
import {
  REVIEW_SCHEMA_VERSION,
  ReviewStateSchema,
  type ReviewState,
} from '@workbench/contracts';
import { atomicWrite } from './fs-safe';
import { getDataDir, getReviewFile, getReviewsDir } from './paths';
import { isSnapshotId } from './snapshots';

/** 数据集（快照）级复核状态：标签体系、行级覆写、审计 + 各运行级簇复核。 */
export function createEmptyReviewState(
  snapshotId: string,
  now = new Date().toISOString(),
): ReviewState {
  return {
    schemaVersion: REVIEW_SCHEMA_VERSION,
    snapshotId,
    createdAt: now,
    updatedAt: now,
    revision: 0,
    labels: [],
    rowOverrides: [],
    subgroups: [],
    protectedPairs: [],
    runs: {},
    audit: [],
  };
}

export function readReviewState(
  snapshotId: string,
  dataDir = getDataDir(),
): ReviewState | null {
  if (!isSnapshotId(snapshotId)) return null;
  const file = getReviewFile(snapshotId, dataDir);
  if (!existsSync(file)) return null;
  const raw = readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  return ReviewStateSchema.parse(JSON.parse(raw));
}

/** 票 06：统一审计需要读取所有快照的复核事件；坏文件不阻断列表。 */
export function listReviewStates(dataDir = getDataDir()): ReviewState[] {
  const dir = getReviewsDir(dataDir);
  if (!existsSync(dir)) return [];
  const states: ReviewState[] = [];
  for (const name of readdirSync(dir)) {
    if (!name.endsWith('.json')) continue;
    const snapshotId = name.slice(0, -'.json'.length);
    try {
      const state = readReviewState(snapshotId, dataDir);
      if (state) states.push(state);
    } catch {
      /* 单个损坏的复核状态不阻断其他快照的审计事件 */
    }
  }
  return states;
}

export function writeReviewState(state: ReviewState, dataDir = getDataDir()): void {
  const parsed = ReviewStateSchema.parse(state);
  atomicWrite(getReviewFile(parsed.snapshotId, dataDir), JSON.stringify(parsed, null, 2));
}
