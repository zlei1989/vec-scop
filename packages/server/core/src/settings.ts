import { existsSync, readFileSync } from 'node:fs';
import { z } from 'zod';
import { atomicWrite } from './fs-safe';
import { getDataDir, getLlmSettingsFile } from './paths';

/** 仅服务端持久化的 LLM 配置；含完整密钥，永不作为 API 响应形状使用。 */
export const StoredLlmSettingsSchema = z.object({
  baseUrl: z.string(),
  model: z.string(),
  apiKey: z.string(),
  updatedAt: z.string().nullable(),
});
export type StoredLlmSettings = z.infer<typeof StoredLlmSettingsSchema>;

function emptySettings(): StoredLlmSettings {
  return { baseUrl: '', model: '', apiKey: '', updatedAt: null };
}

export function readStoredLlmSettings(dataDir = getDataDir()): StoredLlmSettings {
  const file = getLlmSettingsFile(dataDir);
  if (!existsSync(file)) return emptySettings();
  const raw = readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  return StoredLlmSettingsSchema.parse(JSON.parse(raw));
}

export function writeStoredLlmSettings(
  settings: StoredLlmSettings,
  dataDir = getDataDir(),
): void {
  const parsed = StoredLlmSettingsSchema.parse(settings);
  atomicWrite(getLlmSettingsFile(dataDir), JSON.stringify(parsed, null, 2), { mode: 0o600 });
}

/** 只暴露是否配置和掩码；短密钥整个隐藏，长密钥只保留末 4 位。 */
export function maskApiKey(apiKey: string): string | null {
  if (apiKey.length === 0) return null;
  if (apiKey.length <= 8) return '••••••••';
  return `••••••••${apiKey.slice(-4)}`;
}
