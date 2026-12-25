import { existsSync, readFileSync, readdirSync } from 'node:fs';
import {
  CorrectionEntrySchema,
  PredictorVersionSchema,
  TestJudgementSchema,
  TestRecordSchema,
  type CorrectionEntry,
  type PredictorVersion,
  type TestJudgement,
  type TestRecord,
} from '@workbench/contracts';
import { atomicWrite } from './fs-safe';
import {
  getCorrectionFile,
  getCorrectionsDir,
  getDataDir,
  getPredictorFile,
  getPredictorsDir,
  getTestJudgementFile,
  getTestJudgementsDir,
  getTestRecordFile,
  getTestRecordsDir,
} from './paths';

/**
 * 票 05 的本地文件持久化：所有版本、测试记录、人工判定与纠错条目都是「写一次」的不可变 JSON。
 * 读取每次都走磁盘（不缓存），因此刷新、重启后仍可回看；写新内容只能生成新 ID。
 */

function readJsonFile(file: string): unknown | null {
  if (!existsSync(file)) return null;
  const raw = readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  return JSON.parse(raw) as unknown;
}

function listJsonIds(dir: string): string[] {
  try {
    return readdirSync(dir)
      .filter((name) => name.endsWith('.json'))
      .map((name) => name.slice(0, -'.json'.length));
  } catch {
    return [];
  }
}

function assertAbsent(file: string, message: string): void {
  if (existsSync(file)) throw new Error(message);
}

function byNewest<T extends { createdAt: string; id: string }>(items: T[]): T[] {
  return items.sort(
    (left, right) =>
      right.createdAt.localeCompare(left.createdAt) || right.id.localeCompare(left.id),
  );
}

/** ---------- 预测版本 ---------- */

export function readPredictorVersion(id: string, dataDir = getDataDir()): PredictorVersion | null {
  let file: string;
  try {
    file = getPredictorFile(id, dataDir);
  } catch {
    return null;
  }
  const raw = readJsonFile(file);
  if (raw === null) return null;
  return PredictorVersionSchema.parse(raw);
}

/** 已存在的预测版本不可覆盖；任何修改只能生成新的 pred_ 版本。 */
export function writePredictorVersion(version: PredictorVersion, dataDir = getDataDir()): void {
  const parsed = PredictorVersionSchema.parse(version);
  const file = getPredictorFile(parsed.id, dataDir);
  assertAbsent(file, `预测版本 ${parsed.id} 已存在，已发布版本不可改写。`);
  atomicWrite(file, JSON.stringify(parsed, null, 2));
}

export function listPredictorVersions(dataDir = getDataDir()): PredictorVersion[] {
  const versions: PredictorVersion[] = [];
  for (const id of listJsonIds(getPredictorsDir(dataDir))) {
    try {
      const version = readPredictorVersion(id, dataDir);
      if (version) versions.push(version);
    } catch {
      /* 无法解析的版本文件不出现在列表里，避免一个坏文件阻断整个测试页 */
    }
  }
  return byNewest(versions);
}

/** ---------- 不可变测试记录 ---------- */

export function readTestRecord(id: string, dataDir = getDataDir()): TestRecord | null {
  let file: string;
  try {
    file = getTestRecordFile(id, dataDir);
  } catch {
    return null;
  }
  const raw = readJsonFile(file);
  if (raw === null) return null;
  return TestRecordSchema.parse(raw);
}

export function writeTestRecordImmutable(record: TestRecord, dataDir = getDataDir()): void {
  const parsed = TestRecordSchema.parse(record);
  const file = getTestRecordFile(parsed.id, dataDir);
  assertAbsent(file, `测试记录 ${parsed.id} 已存在，不可覆盖。`);
  atomicWrite(file, JSON.stringify(parsed, null, 2));
}

export function listTestRecordIds(dataDir = getDataDir()): string[] {
  return listJsonIds(getTestRecordsDir(dataDir));
}

/** ---------- 不可变人工判定（每条测试记录至多一条） ---------- */

export function readTestJudgement(testRecordId: string, dataDir = getDataDir()): TestJudgement | null {
  let file: string;
  try {
    file = getTestJudgementFile(testRecordId, dataDir);
  } catch {
    return null;
  }
  const raw = readJsonFile(file);
  if (raw === null) return null;
  return TestJudgementSchema.parse(raw);
}

export function writeTestJudgementImmutable(judgement: TestJudgement, dataDir = getDataDir()): void {
  const parsed = TestJudgementSchema.parse(judgement);
  const file = getTestJudgementFile(parsed.testRecordId, dataDir);
  assertAbsent(file, `测试记录 ${parsed.testRecordId} 已有不可变人工判定，不可改写。`);
  atomicWrite(file, JSON.stringify(parsed, null, 2));
}

export function listTestJudgementIds(dataDir = getDataDir()): string[] {
  return listJsonIds(getTestJudgementsDir(dataDir));
}

/** ---------- 独立纠错池 ---------- */

export function readCorrectionEntry(id: string, dataDir = getDataDir()): CorrectionEntry | null {
  let file: string;
  try {
    file = getCorrectionFile(id, dataDir);
  } catch {
    return null;
  }
  const raw = readJsonFile(file);
  if (raw === null) return null;
  return CorrectionEntrySchema.parse(raw);
}

export function writeCorrectionImmutable(entry: CorrectionEntry, dataDir = getDataDir()): void {
  const parsed = CorrectionEntrySchema.parse(entry);
  const file = getCorrectionFile(parsed.id, dataDir);
  assertAbsent(file, `纠错条目 ${parsed.id} 已存在，不可覆盖。`);
  atomicWrite(file, JSON.stringify(parsed, null, 2));
}

export function listCorrectionEntries(dataDir = getDataDir()): CorrectionEntry[] {
  const entries: CorrectionEntry[] = [];
  for (const id of listJsonIds(getCorrectionsDir(dataDir))) {
    try {
      const entry = readCorrectionEntry(id, dataDir);
      if (entry) entries.push(entry);
    } catch {
      /* 坏文件不阻断纠错池列表 */
    }
  }
  return byNewest(entries);
}
