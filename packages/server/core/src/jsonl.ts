import type { InvalidLine, JsonObject } from '@workbench/contracts';

export interface ParsedJsonlRecord {
  lineNumber: number;
  rawJson: string;
  data: JsonObject;
}

export interface ParsedJsonl {
  totalLines: number;
  records: ParsedJsonlRecord[];
  invalidLines: InvalidLine[];
}

function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * 按来源行拆分：兼容 CRLF / LF / CR 与 UTF-8 BOM；文本末尾的换行不额外算一行。
 * 行内原始文本保持不变（BOM 与换行符除外）。
 */
export function splitJsonlLines(text: string): string[] {
  const withoutBom = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  if (withoutBom.length === 0) return [];
  const lines = withoutBom.split(/\r\n|\n|\r/);
  if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
  return lines;
}

/** 解析 JSONL 文本；只有顶层为对象的行会成为有效记录，行号始终按原始来源计数。 */
export function parseJsonl(text: string): ParsedJsonl {
  const lines = splitJsonlLines(text);
  const records: ParsedJsonlRecord[] = [];
  const invalidLines: InvalidLine[] = [];

  lines.forEach((raw, index) => {
    const lineNumber = index + 1;
    if (raw.trim().length === 0) {
      invalidLines.push({ lineNumber, reason: 'empty', message: '空行或只有空白字符', raw });
      return;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      invalidLines.push({ lineNumber, reason: 'invalid_json', message: '不是合法的 JSON', raw });
      return;
    }

    if (!isJsonObject(parsed)) {
      invalidLines.push({ lineNumber, reason: 'not_object', message: 'JSON 顶层必须是对象', raw });
      return;
    }

    records.push({ lineNumber, rawJson: raw, data: parsed });
  });

  return { totalLines: lines.length, records, invalidLines };
}
