import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SystemAuditEventSchema, type SystemAuditEvent } from '@workbench/contracts';
import { atomicWrite } from './fs-safe';
import { getAuditLogDir, getDataDir } from './paths';

/**
 * 票 06：跨对象系统审计的本地不可变存储。
 *
 * `data/audit-log/<aud_id>.json` —— 每个事件写一次，永不改写。
 * 复核/拆分/保护等人工动作仍保存在 `data/reviews/<snapshotId>.json` 的 `audit` 数组。
 * API 层（@workbench/api 的 getAuditLog）会把两者合并成统一视图。
 */

export function writeSystemAuditEvent(
  event: SystemAuditEvent,
  dataDir = getDataDir(),
): void {
  const parsed = SystemAuditEventSchema.parse(event);
  if (!/^aud_[a-zA-Z0-9-]+$/.test(parsed.id)) throw new Error('非法的审计事件 ID');
  const file = join(getAuditLogDir(dataDir), `${parsed.id}.json`);
  if (existsSync(file)) throw new Error(`审计事件 ${parsed.id} 已存在，不可改写。`);
  atomicWrite(file, JSON.stringify(parsed, null, 2));
}

/** 倒序由调用方负责；单个坏文件不会让整个审计列表不可读。 */
export function listSystemAuditEvents(dataDir = getDataDir()): SystemAuditEvent[] {
  const dir = getAuditLogDir(dataDir);
  if (!existsSync(dir)) return [];
  const events: SystemAuditEvent[] = [];
  for (const name of readdirSync(dir)) {
    if (!name.endsWith('.json')) continue;
    try {
      const raw = readFileSync(join(dir, name), 'utf8').replace(/^\uFEFF/, '');
      events.push(SystemAuditEventSchema.parse(JSON.parse(raw)));
    } catch {
      /* 无法解析的单条事件不阻断其余审计记录 */
    }
  }
  return events;
}
