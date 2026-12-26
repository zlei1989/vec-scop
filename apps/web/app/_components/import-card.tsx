'use client';

import { apiImportSnapshot } from '@vec-scope/base';
import type { Snapshot } from '@vec-scope/contracts';
import {
  Alert,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Label,
  Textarea,
  cn,
} from '@vec-scope/ui';
import { ArrowRight, FileText, FolderOpen, Loader2, UploadCloud } from 'lucide-react';
import {
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
} from 'react';
import { formatFileSize, formatNumber } from '../_lib/format';

type ImportMode = 'upload' | 'paste';

interface UploadedFile {
  name: string;
  size: number;
  text: string;
}

export function ImportCard({ onImported }: { onImported: (snapshot: Snapshot) => void }) {
  const [mode, setMode] = useState<ImportMode>('upload');
  const [uploaded, setUploaded] = useState<UploadedFile | null>(null);
  const [pasteText, setPasteText] = useState('');
  const [businessIdField, setBusinessIdField] = useState('');
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const sourceText = mode === 'upload' ? (uploaded?.text ?? '') : pasteText;
  const canSubmit = !busy && sourceText.length > 0;

  function switchMode(next: ImportMode) {
    if (busy || next === mode) return;
    setMode(next);
    setDragging(false);
    setError(null);
  }

  async function readFile(file: File) {
    setError(null);
    try {
      const text = await file.text();
      if (text.length === 0) {
        setUploaded(null);
        setError('所选文件是空的，请选择包含 JSONL 内容的文件。');
        return;
      }
      setUploaded({ name: file.name, size: file.size, text });
      setMode('upload');
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : '未知错误';
      setError(`无法读取文件：${message}`);
    }
  }

  function handleFileInput(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) void readFile(file);
  }

  function handleDragOver(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    if (!busy) setDragging(true);
  }

  function handleDragLeave(event: DragEvent<HTMLDivElement>) {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setDragging(false);
    }
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    if (busy) return;
    const file = event.dataTransfer.files?.[0];
    if (file) void readFile(file);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const text = sourceText;
    if (text.length === 0) {
      setError(mode === 'upload' ? '请先选择 JSONL 文件。' : '请先粘贴 JSONL 文本。');
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const snapshot = await apiImportSnapshot({
        text,
        filename: mode === 'upload' ? (uploaded?.name ?? null) : null,
        businessIdField: businessIdField.trim() || null,
        sourceKind: mode,
      });
      setUploaded(null);
      setPasteText('');
      onImported(snapshot);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '导入失败，请稍后重试。');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>导入 JSONL</CardTitle>
          <CardDescription>
            上传文件或粘贴文本。每次导入都会生成新的不可变快照，不覆盖旧数据。
          </CardDescription>
        </div>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} noValidate>
          <div
            role="group"
            aria-label="导入方式"
            className="inline-flex rounded-lg border border-border bg-background p-0.5"
          >
            {(
              [
                { value: 'upload', label: '上传文件' },
                { value: 'paste', label: '粘贴文本' },
              ] as const
            ).map((option) => (
              <button
                key={option.value}
                type="button"
                aria-pressed={mode === option.value}
                disabled={busy}
                onClick={() => switchMode(option.value)}
                className={cn(
                  'h-8 rounded-md border px-3 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 disabled:cursor-not-allowed',
                  mode === option.value
                    ? 'border-border bg-surface text-foreground'
                    : 'border-transparent text-muted-foreground hover:text-foreground',
                )}
              >
                {option.label}
              </button>
            ))}
          </div>

          <div className="mt-4">
            {mode === 'upload' ? (
              <div
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                className={cn(
                  'rounded-xl border border-dashed px-4 py-6 text-center transition-colors',
                  dragging ? 'border-primary bg-primary-soft' : 'border-border bg-background/60',
                  busy && 'opacity-60',
                )}
              >
                <div className="flex flex-col items-center">
                  {uploaded ? (
                    <>
                      <span className="flex size-10 items-center justify-center rounded-xl border border-border bg-surface text-primary">
                        <FileText className="size-[18px]" strokeWidth={1.8} />
                      </span>
                      <p className="mt-2.5 max-w-full break-all text-sm font-medium text-foreground">
                        {uploaded.name}
                      </p>
                      <p className="mt-0.5 text-[12px] text-muted-foreground">
                        {formatFileSize(uploaded.size)} · 已读取 {formatNumber(uploaded.text.length)} 个字符
                      </p>
                    </>
                  ) : (
                    <>
                      <UploadCloud className="size-6 text-muted-foreground" strokeWidth={1.7} />
                      <p className="mt-2 text-sm font-medium text-foreground">
                        把 JSONL 文件拖到这里
                      </p>
                      <p className="mt-1 text-[12px] leading-5 text-muted-foreground">
                        或选择本地文件；内容只会发送到这台电脑上的服务端解析。
                      </p>
                    </>
                  )}
                  <Button
                    variant="outline"
                    size="default"
                    className="mt-3.5"
                    disabled={busy}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <FolderOpen />
                    {uploaded ? '更换文件' : '选择文件'}
                  </Button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".jsonl,.ndjson,.json,.txt,text/plain"
                    className="sr-only"
                    tabIndex={-1}
                    aria-hidden="true"
                    onChange={handleFileInput}
                  />
                </div>
              </div>
            ) : (
              <div>
                <Label htmlFor="jsonl-text" className="mb-1.5 block">
                  JSONL 内容
                </Label>
                <Textarea
                  id="jsonl-text"
                  value={pasteText}
                  onChange={(event) => {
                    setPasteText(event.target.value);
                    if (error) setError(null);
                  }}
                  placeholder={'{"id":"order-1","content":"支付产品资料…"}\n{"id":"order-2","content":"接口联调与排期…"}'}
                  className="min-h-[156px] font-mono text-[12.5px] leading-5"
                  spellCheck={false}
                  disabled={busy}
                />
                <p className="mt-1.5 text-[12px] leading-5 text-muted-foreground">
                  每行一个 JSON 对象；空行、非 JSON 和非对象行会进入校验报告。
                </p>
              </div>
            )}
          </div>

          {error ? (
            <div className="mt-4">
              <Alert tone="danger" title="导入失败">
                {error}
              </Alert>
            </div>
          ) : null}

          <div className="mt-5 grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
            <div>
              <Label htmlFor="business-id-field">
                业务 ID 字段
                <span className="ml-1 font-normal text-muted-foreground">（可选）</span>
              </Label>
              <Input
                id="business-id-field"
                className="mt-1.5"
                value={businessIdField}
                onChange={(event) => setBusinessIdField(event.target.value)}
                placeholder="例如 id 或 meta.order_id"
                autoComplete="off"
                spellCheck={false}
                maxLength={200}
                disabled={busy}
              />
            </div>
            <Button type="submit" disabled={!canSubmit}>
              {busy ? <Loader2 className="animate-spin" /> : null}
              <span>{busy ? '正在导入…' : '导入并生成快照'}</span>
              {!busy ? <ArrowRight /> : null}
            </Button>
          </div>
          <p className="mt-1.5 text-[12px] leading-5 text-muted-foreground">
            支持点路径；重复 ID 只报警告，不覆盖记录。
          </p>
        </form>
      </CardContent>
    </Card>
  );
}
