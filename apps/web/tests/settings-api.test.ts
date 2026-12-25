import type { LlmSettingsResponse } from '@workbench/contracts';
import { getLlmConnection } from '@workbench/api';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET as getLlmSettings, PUT as putLlmSettings } from '../app/api/settings/llm/route';
import { isolateDataDir, jsonRequest, readJson } from './helpers';

let env: ReturnType<typeof isolateDataDir>;

const URL = 'https://api.example.test/v1';

beforeEach(() => {
  env = isolateDataDir();
});

afterEach(() => {
  env.restore();
});

function requestGet(): Request {
  return new Request('http://localhost/api/settings/llm');
}

async function save(body: Record<string, unknown>): Promise<Response> {
  return putLlmSettings(jsonRequest('http://localhost/api/settings/llm', body, 'PUT'));
}

describe('LLM 设置', () => {
  it('保存后只返回掩码；读取与重启后仍已配置，完整密钥只在服务端可用', async () => {
    const secret = 'sk-live-super-secret-7890';

    const initial = await getLlmSettings(requestGet());
    expect(initial.status).toBe(200);
    expect((await readJson<LlmSettingsResponse>(initial)).settings).toEqual({
      baseUrl: '',
      model: '',
      configured: false,
      apiKeyConfigured: false,
      apiKeyMask: null,
      updatedAt: null,
    });
    expect(getLlmConnection()).toBeNull();

    const put = await save({ baseUrl: URL, model: 'qwen-max', apiKey: secret });
    expect(put.status).toBe(200);
    const saved = await readJson<LlmSettingsResponse>(put);
    expect(saved.settings).toMatchObject({
      baseUrl: URL,
      model: 'qwen-max',
      configured: true,
      apiKeyConfigured: true,
      apiKeyMask: '••••••••7890',
    });
    expect(saved.settings.updatedAt).toBeTruthy();
    expect(JSON.stringify(saved)).not.toContain(secret);
    expect(JSON.stringify(saved)).not.toContain('super-secret');
    expect(getLlmConnection()).toEqual({ baseUrl: URL, model: 'qwen-max', apiKey: secret });

    const get = await getLlmSettings(requestGet());
    expect(get.status).toBe(200);
    const loaded = await readJson<LlmSettingsResponse>(get);
    expect(loaded).toEqual(saved);
    expect(JSON.stringify(loaded)).not.toContain(secret);

    vi.resetModules();
    const { GET: getAfterRestart } = await import('../app/api/settings/llm/route');
    const afterRestart = await getAfterRestart(requestGet());
    expect(afterRestart.status).toBe(200);
    const reloaded = await readJson<LlmSettingsResponse>(afterRestart);
    expect(reloaded).toEqual(saved);
    expect(JSON.stringify(reloaded)).not.toContain(secret);
  });

  it('省略或留空 apiKey 保留旧密钥；显式清除后不再配置；短密钥也不泄漏片段', async () => {
    const first = await save({ baseUrl: URL, model: 'm1', apiKey: 'sk-old-1234567890' });
    expect(first.status).toBe(200);
    expect(getLlmConnection()?.apiKey).toBe('sk-old-1234567890');

    const withoutKey = await save({ baseUrl: URL, model: 'm2' });
    expect(withoutKey.status).toBe(200);
    const kept = await readJson<LlmSettingsResponse>(withoutKey);
    expect(kept.settings).toMatchObject({
      model: 'm2',
      apiKeyConfigured: true,
      apiKeyMask: '••••••••7890',
    });
    expect(getLlmConnection()).toEqual({
      baseUrl: URL,
      model: 'm2',
      apiKey: 'sk-old-1234567890',
    });

    const blankKey = await save({ baseUrl: URL, model: 'm2', apiKey: '   ' });
    expect(blankKey.status).toBe(200);
    expect((await readJson<LlmSettingsResponse>(blankKey)).settings.apiKeyMask).toBe(
      '••••••••7890',
    );
    expect(getLlmConnection()?.apiKey).toBe('sk-old-1234567890');

    const cleared = await save({ baseUrl: URL, model: 'm2', clearApiKey: true });
    expect(cleared.status).toBe(200);
    expect((await readJson<LlmSettingsResponse>(cleared)).settings).toMatchObject({
      configured: true,
      apiKeyConfigured: false,
      apiKeyMask: null,
    });
    expect(getLlmConnection()).toEqual({ baseUrl: URL, model: 'm2', apiKey: '' });

    const shortKey = await save({ baseUrl: URL, model: 'm2', apiKey: 'short' });
    expect(shortKey.status).toBe(200);
    const shortBody = await readJson<LlmSettingsResponse>(shortKey);
    expect(shortBody.settings.apiKeyMask).toBe('••••••••');
    expect(JSON.stringify(shortBody)).not.toContain('short');
  });

  it('不合法输入返回 400 中文原因，且错误响应不回显密钥', async () => {
    const secret = 'sk-should-not-echo-1234';
    const badUrl = await save({ baseUrl: 'not a url', model: 'm', apiKey: secret });
    expect(badUrl.status).toBe(400);
    const badUrlText = await badUrl.text();
    expect(badUrlText).toContain('请求参数不合法');
    expect(badUrlText).toContain('Base URL');
    expect(badUrlText).not.toContain(secret);

    const missingModel = await save({ baseUrl: URL, model: '   ', apiKey: secret });
    expect(missingModel.status).toBe(400);
    const missingText = await missingModel.text();
    expect(missingText).toContain('请填写模型名');
    expect(missingText).not.toContain(secret);

    const conflicting = await save({
      baseUrl: URL,
      model: 'm',
      apiKey: secret,
      clearApiKey: true,
    });
    expect(conflicting.status).toBe(400);
    expect(await conflicting.text()).not.toContain(secret);
  });
});
