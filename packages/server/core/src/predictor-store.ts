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
import { createImmutableJsonCollection } from './immutable-json';
import {
  getCorrectionFile,
  getCorrectionsDir,
  getPredictorFile,
  getPredictorsDir,
  getTestJudgementFile,
  getTestJudgementsDir,
  getTestRecordFile,
  getTestRecordsDir,
} from './paths';

/**
 * 票 05 的本地文件持久化：所有版本、测试记录、人工判定与纠错条目都是「写一次」的不可变 JSON。
 * 四类集合复用同一套 add/list/corruption policy（见 immutable-json.ts）；读取每次都走磁盘，
 * 刷新、重启后仍可回看；写新内容只能生成新 ID。
 */

const predictorCollection = createImmutableJsonCollection<PredictorVersion>({
  schema: PredictorVersionSchema,
  fileFor: getPredictorFile,
  dirFor: getPredictorsDir,
  idOf: (version) => version.id,
  existsMessage: (version) => `预测版本 ${version.id} 已存在，已发布版本不可改写。`,
});

const testRecordCollection = createImmutableJsonCollection<TestRecord>({
  schema: TestRecordSchema,
  fileFor: getTestRecordFile,
  dirFor: getTestRecordsDir,
  idOf: (record) => record.id,
  existsMessage: (record) => `测试记录 ${record.id} 已存在，不可覆盖。`,
});

const testJudgementCollection = createImmutableJsonCollection<TestJudgement>({
  schema: TestJudgementSchema,
  fileFor: getTestJudgementFile,
  dirFor: getTestJudgementsDir,
  // 判定文件按测试记录 ID 存放；判定自身另有 jdg_ 主键。
  idOf: (judgement) => judgement.testRecordId,
  existsMessage: (judgement) =>
    `测试记录 ${judgement.testRecordId} 已有不可变人工判定，不可改写。`,
});

const correctionCollection = createImmutableJsonCollection<CorrectionEntry>({
  schema: CorrectionEntrySchema,
  fileFor: getCorrectionFile,
  dirFor: getCorrectionsDir,
  idOf: (entry) => entry.id,
  existsMessage: (entry) => `纠错条目 ${entry.id} 已存在，不可覆盖。`,
});

/** ---------- 预测版本 ---------- */

export function readPredictorVersion(id: string, dataDir?: string): PredictorVersion | null {
  return predictorCollection.read(id, dataDir);
}

/** 已存在的预测版本不可覆盖；任何修改只能生成新的 pred_ 版本。 */
export function writePredictorVersion(version: PredictorVersion, dataDir?: string): void {
  predictorCollection.write(version, dataDir);
}

export function listPredictorVersions(dataDir?: string): PredictorVersion[] {
  return predictorCollection.list(dataDir);
}

/** ---------- 不可变测试记录 ---------- */

export function readTestRecord(id: string, dataDir?: string): TestRecord | null {
  return testRecordCollection.read(id, dataDir);
}

export function writeTestRecordImmutable(record: TestRecord, dataDir?: string): void {
  testRecordCollection.write(record, dataDir);
}

export function listTestRecordIds(dataDir?: string): string[] {
  return testRecordCollection.listIds(dataDir);
}

/** ---------- 不可变人工判定（每条测试记录至多一条） ---------- */

export function readTestJudgement(testRecordId: string, dataDir?: string): TestJudgement | null {
  return testJudgementCollection.read(testRecordId, dataDir);
}

export function writeTestJudgementImmutable(judgement: TestJudgement, dataDir?: string): void {
  testJudgementCollection.write(judgement, dataDir);
}

export function listTestJudgementIds(dataDir?: string): string[] {
  return testJudgementCollection.listIds(dataDir);
}

/** ---------- 独立纠错池 ---------- */

export function readCorrectionEntry(id: string, dataDir?: string): CorrectionEntry | null {
  return correctionCollection.read(id, dataDir);
}

export function writeCorrectionImmutable(entry: CorrectionEntry, dataDir?: string): void {
  correctionCollection.write(entry, dataDir);
}

export function listCorrectionEntries(dataDir?: string): CorrectionEntry[] {
  return correctionCollection.list(dataDir);
}
