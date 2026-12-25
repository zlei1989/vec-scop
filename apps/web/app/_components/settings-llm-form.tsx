'use client';

import { apiSaveLlmSettings, useLlmSettings } from '@workbench/base';
import type { LlmSettingsUpdate, LlmSettingsView } from '@workbench/contracts';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Label,
} from '@workbench/ui';
import { KeyRound, Loader2, RotateCcw, Save, ShieldCheck, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { formatDateTime } from '../_lib/format';

function SettingsSkeleton() {
  return (
    <Card aria-hidden="true">
      <CardHeader>
        <div className="w-full space-y-2">
          <div className="h-4 w-36 animate-pulse rounded bg-border-subtle" />
          <div className="h-3 w-72 max-w-full animate-pulse rounded bg-border-subtle" />
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="h-16 animate-pulse rounded-lg bg-background" />
          <div className="h-16 animate-pulse rounded-lg bg-background" />
        </div>
        <div className="h-16 animate-pulse rounded-lg bg-background" />
        <div className="h-9 w-28 animate-pulse rounded-lg bg-background sm:ml-auto" />
      </CardContent>
    </Card>
  );
}

function PrivacyCard() {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ShieldCheck className="size-4 text-primary" strokeWidth={1.9} />
          密钥与隐私
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-[13px] leading-6 text-muted-foreground">
        <p>
          完整 API Key 只保存在本机数据目录的{' '}
          <code className="whitespace-nowrap rounded bg-background px-1.5 py-0.5 font-mono text-[12px] text-foreground">
            llm-settings.json
          </code>
          ，仅由 Next.js 服务端在调用模型时读取。
        </p>
        <p>
          设置接口只返回「是否已配置」和掩码。页面不会把密钥写入浏览器存储；本应用也不会将它写入日志或导出文件。
        </p>
        <p>
          数据目录默认在仓库根目录的{' '}
          <code className="whitespace-nowrap rounded bg-background px-1.5 py-0.5 font-mono text-[12px] text-foreground">
            data/
          </code>
          ，可用环境变量{' '}
          <code className="whitespace-nowrap rounded bg-background px-1.5 py-0.5 font-mono text-[12px] text-foreground">
            LABELING_DATA_DIR
          </code>{' '}
          覆盖。
        </p>
      </CardContent>
    </Card>
  );
}

function LlmSettingsForm({
  initial,
  onSaved,
}: {
  initial: LlmSettingsView;
  onSaved: (settings: LlmSettingsView) => void;
}) {
  const [settings, setSettings] = useState(initial);
  const [baseUrl, setBaseUrl] = useState(initial.baseUrl);
  const [model, setModel] = useState(initial.model);
  const [apiKey, setApiKey] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  function touch() {
    if (notice) setNotice(null);
    if (error) setError(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setError(null);
    setNotice(null);

    const nextBaseUrl = baseUrl.trim();
    const nextModel = model.trim();
    if (!nextBaseUrl) {
      setError('请填写 Base URL。');
      return;
    }
    if (!/^https?:\/\//i.test(nextBaseUrl)) {
      setError('Base URL 需以 http:// 或 https:// 开头。');
      return;
    }
    if (!nextModel) {
      setError('请填写模型名。');
      return;
    }

    setSaving(true);
    try {
      const payload: LlmSettingsUpdate = { baseUrl: nextBaseUrl, model: nextModel };
      const nextKey = apiKey.trim();
      if (nextKey.length > 0) payload.apiKey = nextKey;
      const saved = await apiSaveLlmSettings(payload);
      setSettings(saved);
      setApiKey('');
      setConfirmClear(false);
      onSaved(saved);
      setNotice('设置已保存。密钥只保留在本机服务端。');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '保存失败，请稍后重试。');
    } finally {
      setSaving(false);
    }
  }

  async function handleClearKey() {
    if (saving) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const saved = await apiSaveLlmSettings({
        baseUrl: settings.baseUrl,
        model: settings.model,
        clearApiKey: true,
      });
      setSettings(saved);
      setConfirmClear(false);
      onSaved(saved);
      setNotice('已清除保存的 API Key。');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '清除失败，请稍后重试。');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px] xl:items-start">
      <Card className="min-w-0">
        <CardHeader className="items-center">
          <div>
            <CardTitle>大语言模型</CardTitle>
            <CardDescription>
              用于为簇生成结构化标签建议。没有配置时，后续流程仍可人工命名。
            </CardDescription>
          </div>
          <Badge tone={settings.configured ? 'success' : 'neutral'}>
            {settings.configured ? '已配置' : '未配置'}
          </Badge>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} noValidate>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="llm-base-url">Base URL</Label>
                <Input
                  id="llm-base-url"
                  type="url"
                  inputMode="url"
                  className="mt-1.5 font-mono text-[12.5px]"
                  value={baseUrl}
                  onChange={(event) => {
                    setBaseUrl(event.target.value);
                    touch();
                  }}
                  placeholder="https://api.example.com/v1"
                  autoComplete="off"
                  spellCheck={false}
                  disabled={saving}
                  aria-describedby="llm-base-url-hint"
                />
                <p
                  id="llm-base-url-hint"
                  className="mt-1.5 text-[12px] leading-5 text-muted-foreground"
                >
                  兼容聊天补全协议的地址，通常以 /v1 结尾。
                </p>
              </div>
              <div>
                <Label htmlFor="llm-model">模型名</Label>
                <Input
                  id="llm-model"
                  className="mt-1.5 font-mono text-[12.5px]"
                  value={model}
                  onChange={(event) => {
                    setModel(event.target.value);
                    touch();
                  }}
                  placeholder="例如 qwen-max"
                  autoComplete="off"
                  spellCheck={false}
                  maxLength={200}
                  disabled={saving}
                  aria-describedby="llm-model-hint"
                />
                <p
                  id="llm-model-hint"
                  className="mt-1.5 text-[12px] leading-5 text-muted-foreground"
                >
                  服务端请求时使用的模型标识。
                </p>
              </div>
            </div>

            <div className="mt-4">
              <div className="flex items-center justify-between gap-3">
                <Label htmlFor="llm-api-key">API Key</Label>
                <Badge tone={settings.apiKeyConfigured ? 'success' : 'neutral'}>
                  {settings.apiKeyConfigured ? '已配置' : '未配置'}
                </Badge>
              </div>
              <Input
                id="llm-api-key"
                type="password"
                className="mt-1.5 font-mono text-[12.5px]"
                value={apiKey}
                onChange={(event) => {
                  setApiKey(event.target.value);
                  touch();
                }}
                placeholder={
                  settings.apiKeyConfigured
                    ? '留空表示沿用已保存的密钥'
                    : '输入 API Key（本地端点可留空）'
                }
                autoComplete="new-password"
                spellCheck={false}
                maxLength={4096}
                disabled={saving}
                aria-describedby="llm-api-key-hint"
              />
              <div
                id="llm-api-key-hint"
                className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] leading-5 text-muted-foreground"
              >
                <KeyRound className="size-3.5 shrink-0" strokeWidth={1.8} />
                {settings.apiKeyConfigured ? (
                  <span>
                    已保存：<code className="font-mono text-foreground/80">{settings.apiKeyMask}</code>
                    {' '}· 留空不修改
                  </span>
                ) : (
                  <span>密钥只保存在本机服务端，接口只返回掩码。</span>
                )}
              </div>
            </div>

            {settings.apiKeyConfigured ? (
              confirmClear ? (
                <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-danger/20 bg-danger-soft px-3 py-2">
                  <span className="text-[12.5px] text-foreground">
                    清除后服务端将不再保存 API Key。
                  </span>
                  <div className="ml-auto flex flex-wrap items-center gap-1.5">
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => setConfirmClear(false)}
                      disabled={saving}
                    >
                      取消
                    </Button>
                    <Button
                      type="button"
                      variant="destructive"
                      onClick={() => void handleClearKey()}
                      disabled={saving}
                    >
                      <Trash2 />
                      确认清除
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="mt-3">
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => setConfirmClear(true)}
                    disabled={saving}
                    className="px-2 text-danger hover:bg-danger-soft hover:text-danger"
                  >
                    <Trash2 />
                    清除已保存的密钥
                  </Button>
                </div>
              )
            ) : null}

            {error ? (
              <div className="mt-4">
                <Alert tone="danger" title="保存失败">
                  {error}
                </Alert>
              </div>
            ) : null}
            {notice ? (
              <div className="mt-4">
                <Alert tone="success">{notice}</Alert>
              </div>
            ) : null}

            <div className="mt-5 flex items-center justify-end">
              <Button type="submit" disabled={saving}>
                {saving ? <Loader2 className="animate-spin" /> : <Save />}
                {saving ? '保存中…' : '保存设置'}
              </Button>
            </div>
            {settings.updatedAt ? (
              <p className="mt-3 text-right text-[12px] tabular-nums text-muted-foreground">
                上次保存：
                <time dateTime={settings.updatedAt} suppressHydrationWarning>
                  {formatDateTime(settings.updatedAt)}
                </time>
              </p>
            ) : null}
          </form>
        </CardContent>
      </Card>
      <aside className="min-w-0">
        <PrivacyCard />
      </aside>
    </div>
  );
}

export function SettingsLlmForm() {
  const { data, error, isLoading, mutate } = useLlmSettings();

  if (isLoading && !data) {
    return (
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px] xl:items-start">
        <SettingsSkeleton />
        <PrivacyCard />
      </div>
    );
  }

  if (!data) {
    return (
      <Card>
        <CardContent>
          <Alert tone="danger" title="读取设置失败">
            {error instanceof Error ? error.message : '请稍后重试。'}
            <div className="mt-2">
              <Button variant="outline" onClick={() => void mutate()}>
                <RotateCcw />
                重试
              </Button>
            </div>
          </Alert>
        </CardContent>
      </Card>
    );
  }

  return (
    <LlmSettingsForm
      initial={data}
      onSaved={(settings) => {
        void mutate(settings, { revalidate: false });
      }}
    />
  );
}
