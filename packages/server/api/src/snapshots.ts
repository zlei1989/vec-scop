import {
  ImportSnapshotRequestSchema,
  SnapshotSchema,
  type ImportSnapshotRequest,
  type Snapshot,
  type SnapshotRecord,
  type SnapshotSummary,
  type ValidationReport,
} from '@workbench/contracts';
import {
  SnapshotExistsError,
  discoverFields,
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
  };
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
