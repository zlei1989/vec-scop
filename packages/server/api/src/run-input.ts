import type { RunConfig } from '@workbench/contracts';
import { ServiceError } from './errors';

export type RunSnapshotLineSource = { records: Array<{ lineNumber: number }> };

/** 参与运行的有效记录：快照的全部有效行减去显式排除的 valid 行；无效行从不在此列。 */
export function participatingRecords<T extends { lineNumber: number }>(
  snapshot: { records: T[] },
  membership: RunConfig['membership'] | undefined,
): T[] {
  const excluded = new Set(membership?.excludedLineNumbers ?? []);
  return snapshot.records.filter((record) => !excluded.has(record.lineNumber));
}

export function normalizeExcludedLineNumbers(
  snapshot: RunSnapshotLineSource,
  input: readonly number[] | undefined,
): number[] {
  const validLines = new Set(snapshot.records.map((record) => record.lineNumber));
  const excluded = [...new Set(input ?? [])].sort((left, right) => left - right);
  const invalid = excluded.filter((line) => !validLines.has(line));
  if (invalid.length > 0) {
    throw new ServiceError(
      'VALIDATION',
      `排除列表包含不属于该快照有效记录的来源行号：${invalid.join('、')}。无效行本来就不会参与运行；排除列表只能选择有效记录。`,
    );
  }
  return excluded;
}
