import {
  ImportSnapshotRequestSchema,
  SNAPSHOT_OVERLONG_TEXT_THRESHOLD,
  SnapshotSchema,
  type ImportSnapshotRequest,
  type Snapshot,
  type SnapshotRecord,
  type SnapshotRecordFinding,
  type SnapshotSummary,
  type ValidationReport,
} from '@workbench/contracts';
import {
  SnapshotExistsError,
  discoverFields,
  formatFieldValue,
  isFilledFieldValue,
  listSnapshots as listStoredSnapshots,
  newSnapshotId,
  parseJsonl,
  readFieldPath,
  readSnapshot as readStoredSnapshot,
  writeSnapshot,
} from '@workbench/core';
import { ServiceError } from './errors';

function businessIdOf(data: SnapshotRecord['data'], field: string): string | null {
  const value = readFieldPath(data, field);
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return null;
}

function duplicateGroups(records: SnapshotRecord[]) {
  const linesById = new Map<string, number[]>();
  for (const record of records) {
    if (record.businessId === null) continue;
    const lines = linesById.get(record.businessId);
    if (lines) lines.push(record.lineNumber);
    else linesById.set(record.businessId, [record.lineNumber]);
  }
  return [...linesById.entries()]
    .filter(([, lines]) => lines.length > 1)
    .map(([businessId, lineNumbers]) => ({ businessId, lineNumbers }));
}

function buildValidation(
  invalidLines: ReturnType<typeof parseJsonl>['invalidLines'],
  records: SnapshotRecord[],
): ValidationReport {
  return {
    invalidLines,
    duplicateBusinessIds: duplicateGroups(records),
    recordFindings: records.flatMap((record) => recordFindingsOf(record)),
  };
}

/**
 * 有效对象也可能有质量问题：所有字段都为空/空白（empty-record），或叶子文本超过
 * 单视角最大可配置字符数 2000（overlong-text）。它们只作为记录级发现进入报告，
 * 不把行判为无效，也不自动排除；具体视角的缺字段/空文本/截断在运行预检中判断。
 */
function recordFindingsOf(record: SnapshotRecord): SnapshotRecordFinding[] {
  const findings: SnapshotRecordFinding[] = [];
  let hasFilledValue = false;
  const visit = (value: unknown, path: string): void => {
    if (
      typeof value === 'object' &&
      value !== null &&
      !Array.isArray(value) &&
      Object.keys(value as object).length > 0
    ) {
      for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
        visit(child, path.length > 0 ? `${path}.${key}` : key);
      }
      return;
    }
    if (isFilledFieldValue(value)) hasFilledValue = true;
    if (!isFilledFieldValue(value)) return;
    const formatted = formatFieldValue(value);
    if (
      formatted !== undefined &&
      formatted.length > SNAPSHOT_OVERLONG_TEXT_THRESHOLD
    ) {
      findings.push({
        lineNumber: record.lineNumber,
        kind: 'overlong-text',
        field: path,
        message: `字段「${path}」长度为 ${formatted.length} 字符，超过单视角最大可配置字符数 ${SNAPSHOT_OVERLONG_TEXT_THRESHOLD}；运行时会按 maxCharsPerView 截断并逐行标记。`,
      });
    }
  };
  visit(record.data, '');
  if (!hasFilledValue) {
    findings.unshift({
      lineNumber: record.lineNumber,
      kind: 'empty-record',
      field: null,
      message: '该有效对象的所有字段都为空、仅空白或缺失，无法构造任何非空视角文本。',
    });
  }
  return findings;
}

export function importSnapshot(input: ImportSnapshotRequest): Snapshot {
  const parsed = ImportSnapshotRequestSchema.parse(input);
  const { totalLines, records: parsedRecords, invalidLines } = parseJsonl(parsed.text);
  const businessIdField = parsed.businessIdField?.trim() || null;
  const filename = parsed.filename?.trim() || null;
  const sourceKind = parsed.sourceKind ?? (filename ? 'upload' : 'paste');

  const records: SnapshotRecord[] = parsedRecords.map((record) => ({
    lineNumber: record.lineNumber,
    rawJson: record.rawJson,
    data: record.data,
    businessId: businessIdField ? businessIdOf(record.data, businessIdField) : null,
  }));

  const validation = buildValidation(invalidLines, records);
  const fields = discoverFields(records);
  const duplicateBusinessIdRecords = validation.duplicateBusinessIds.reduce(
    (sum, group) => sum + group.lineNumbers.length,
    0,
  );
  const count = (reason: (line: (typeof invalidLines)[number]) => boolean) =>
    invalidLines.filter(reason).length;
  const recordFindings = validation.recordFindings;
  const emptyRecordCount = recordFindings.filter((finding) => finding.kind === 'empty-record').length;
  const overlongLines = new Set(
    recordFindings
      .filter((finding) => finding.kind === 'overlong-text')
      .map((finding) => finding.lineNumber),
  );
  const flaggedRecordCount = new Set(recordFindings.map((finding) => finding.lineNumber)).size;

  const base = {
    schemaVersion: 1 as const,
    createdAt: new Date().toISOString(),
    sourceKind,
    filename,
    businessIdField,
    stats: {
      totalLines,
      validRecords: records.length,
      invalidLines: invalidLines.length,
      emptyLines: count((line) => line.reason === 'empty'),
      invalidJsonLines: count((line) => line.reason === 'invalid_json'),
      nonObjectLines: count((line) => line.reason === 'not_object'),
      duplicateBusinessIdGroups: validation.duplicateBusinessIds.length,
      duplicateBusinessIdRecords,
      emptyRecordCount,
      overlongRecordCount: overlongLines.size,
      flaggedRecordCount,
      fieldCount: fields.length,
    },
    validation,
    fields,
    records,
  };

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const snapshot = SnapshotSchema.parse({ ...base, id: newSnapshotId() });
    try {
      writeSnapshot(snapshot);
      return snapshot;
    } catch (error) {
      if (!(error instanceof SnapshotExistsError)) throw error;
    }
  }
  throw new ServiceError('INTERNAL', '无法生成唯一快照编号');
}

export function listSnapshots(): SnapshotSummary[] {
  return listStoredSnapshots();
}

export function getSnapshot(id: string): Snapshot {
  const snapshot = readStoredSnapshot(id);
  if (!snapshot) throw new ServiceError('NOT_FOUND', `快照不存在：${id}`);
  return snapshot;
}
