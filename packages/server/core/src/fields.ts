import type { FieldProfile, JsonObject } from '@workbench/contracts';

export const FIELD_EXAMPLE_MAX_LENGTH = 80;

/**
 * 读取点路径。先尝试把剩余路径当作当前对象上的完整键（因此键名里带点也能取到），
 * 再按第一个点分段向下；数组下标就是普通属性名。缺失返回 undefined。
 */
export function readFieldPath(record: JsonObject, path: string): unknown {
  return walk(record, path);
}

function walk(value: unknown, remaining: string): unknown {
  if (typeof value !== 'object' || value === null) return undefined;
  if (Object.prototype.hasOwnProperty.call(value, remaining)) {
    return (value as Record<string, unknown>)[remaining];
  }
  const dot = remaining.indexOf('.');
  if (dot < 0) return undefined;
  return walk((value as Record<string, unknown>)[remaining.slice(0, dot)], remaining.slice(dot + 1));
}

/** 把字段值转成文本；null / undefined 一律返回 undefined，绝不产出字符串 "undefined"。 */
export function formatFieldValue(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') {
    return String(value);
  }
  try {
    return JSON.stringify(value);
  } catch {
    return undefined;
  }
}

/** 稳定的字段取值入口：缺失返回 undefined，调用方自行决定是否回退。 */
export function getFieldText(record: JsonObject, path: string): string | undefined {
  return formatFieldValue(readFieldPath(record, path));
}

/** 是否算「已填充」：非空白字符串、非空数组、非 null 的其他值；仅空白与 null 不算。 */
export function isFilledFieldValue(value: unknown): boolean {
  if (value === undefined || value === null) return false;
  if (typeof value === 'string') return value.trim().length > 0;
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === 'object') return Object.keys(value as object).length > 0;
  return true;
}

function isPlainRecord(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function collectFieldLeaves(
  value: JsonObject,
  prefix: string,
  visit: (path: string, child: unknown) => void,
): void {
  for (const [key, child] of Object.entries(value)) {
    const path = prefix.length > 0 ? `${prefix}.${key}` : key;
    if (isPlainRecord(child)) {
      if (Object.keys(child).length > 0) collectFieldLeaves(child, path, visit);
      continue;
    }
    visit(path, child);
  }
}

function toExample(value: unknown): string | null {
  const formatted = formatFieldValue(value);
  if (formatted === undefined) return null;
  const normalized = formatted.replace(/\s+/g, ' ').trim();
  if (normalized.length === 0) return null;
  if (normalized.length <= FIELD_EXAMPLE_MAX_LENGTH) return normalized;
  return `${normalized.slice(0, FIELD_EXAMPLE_MAX_LENGTH - 1)}…`;
}

/**
 * 从有效记录中发现叶子字段（对象继续向下展开为点路径，数组与标量作为叶子）。
 * 填充率 = 填充记录数 / 有效记录数；示例取第一条填充值，折叠空白并截断到 80 字符。
 * 字段按首次出现顺序返回，便于界面和后续视角配置稳定展示。
 */
export function discoverFields(records: ReadonlyArray<{ data: JsonObject }>): FieldProfile[] {
  const found = new Map<string, { fillCount: number; example: string | null }>();
  for (const record of records) {
    collectFieldLeaves(record.data, '', (path, value) => {
      let entry = found.get(path);
      if (!entry) {
        entry = { fillCount: 0, example: null };
        found.set(path, entry);
      }
      if (!isFilledFieldValue(value)) return;
      entry.fillCount += 1;
      if (entry.example === null) entry.example = toExample(value);
    });
  }

  const total = records.length;
  return [...found.entries()].map(([path, entry]) => ({
    path,
    fillCount: entry.fillCount,
    fillRate: total === 0 ? 0 : entry.fillCount / total,
    example: entry.example,
  }));
}
