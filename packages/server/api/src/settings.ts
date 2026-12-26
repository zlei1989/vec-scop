import {
  LlmSettingsUpdateSchema,
  type LlmSettingsUpdate,
  type LlmSettingsView,
} from '@vec-scope/contracts';
import {
  maskApiKey,
  readStoredLlmSettings,
  writeStoredLlmSettings,
  type StoredLlmSettings,
} from '@vec-scope/core';
import { appendSystemAudit } from './audit';

/** 服务端调用 LLM 时使用的真实连接信息；不要序列化到响应、日志或导出。 */
export interface LlmConnection {
  baseUrl: string;
  model: string;
  apiKey: string;
}

function toView(stored: StoredLlmSettings): LlmSettingsView {
  return {
    baseUrl: stored.baseUrl,
    model: stored.model,
    configured: stored.baseUrl.length > 0 && stored.model.length > 0,
    apiKeyConfigured: stored.apiKey.length > 0,
    apiKeyMask: maskApiKey(stored.apiKey),
    updatedAt: stored.updatedAt,
  };
}

/** 公开设置视图（安全，可回传浏览器）。 */
export function getLlmSettings(): LlmSettingsView {
  return toView(readStoredLlmSettings());
}

/**
 * 保存设置并返回安全视图。apiKey 省略或为空时沿用旧密钥；
 * clearApiKey 为 true 时清空密钥（与 apiKey 同时出现会被契约拒绝）。
 */
export function saveLlmSettings(input: LlmSettingsUpdate): LlmSettingsView {
  const parsed = LlmSettingsUpdateSchema.parse(input);
  const current = readStoredLlmSettings();
  const submittedKey = parsed.apiKey?.trim();
  const nextKey = parsed.clearApiKey
    ? ''
    : submittedKey && submittedKey.length > 0
      ? submittedKey
      : current.apiKey;
  const next: StoredLlmSettings = {
    baseUrl: parsed.baseUrl,
    model: parsed.model,
    apiKey: nextKey,
    updatedAt: new Date().toISOString(),
  };
  writeStoredLlmSettings(next);
  const apiKeyChanged = next.apiKey !== current.apiKey;
  // 审计只记录配置的非敏感部分与「密钥是否发生变化」，绝不记录明文 Key。
  appendSystemAudit({
    category: 'settings',
    action: 'settings-updated',
    target: 'LLM 设置',
    summary:
      `LLM 设置已更新：模型「${next.model || '（空）'}」，Base URL ${next.baseUrl || '（空）'}，` +
      `API Key ${apiKeyChanged ? (next.apiKey.length > 0 ? '已更换' : '已清空') : '未变'}。`,
    detail: {
      baseUrl: next.baseUrl,
      model: next.model,
      previousBaseUrl: current.baseUrl,
      previousModel: current.model,
      apiKeyConfigured: next.apiKey.length > 0,
      apiKeyChanged,
      apiKeyCleared: Boolean(parsed.clearApiKey),
    },
  });
  return toView(next);
}

/**
 * 给后续票的服务端 LLM 调用入口：返回完整连接（含密钥），未配置 baseUrl/model 时为 null。
 * 密钥可能为空字符串（兼容不需要鉴权的本地端点）。
 */
export function getLlmConnection(): LlmConnection | null {
  const stored = readStoredLlmSettings();
  if (stored.baseUrl.length === 0 || stored.model.length === 0) return null;
  return { baseUrl: stored.baseUrl, model: stored.model, apiKey: stored.apiKey };
}
