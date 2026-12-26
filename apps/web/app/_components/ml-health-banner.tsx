'use client';

import { useMlHealth } from '@vec-scope/base';
import { Alert, Button, cn } from '@vec-scope/ui';
import { Loader2, RefreshCw } from 'lucide-react';

/**
 * 本地计算服务状态提示。默认只在不可用/模型缺失时显示；showHealthy 时在就绪时显示一行紧凑状态。
 * 页面上永不静默挂起：未启动、模型缺失、加载失败都会给出可读原因与处理办法。
 */
export function MlHealthBanner({
  showHealthy = false,
  className,
}: {
  showHealthy?: boolean;
  className?: string;
}) {
  const { data, error, isValidating, mutate } = useMlHealth();

  if (!data && !error) {
    return (
      <div className={cn('flex items-center gap-2 text-[12.5px] text-muted-foreground', className)}>
        <Loader2 className="size-3.5 animate-spin" />
        正在检查本地计算服务…
      </div>
    );
  }

  const retryButton = (
    <Button
      variant="outline"
      className="mt-2 h-8 px-2.5 text-[12px]"
      onClick={() => void mutate()}
      disabled={isValidating}
    >
      <RefreshCw className={cn(isValidating && 'animate-spin')} />
      重新检查
    </Button>
  );

  if (error || !data) {
    return (
      <Alert tone="danger" title="无法检查本地计算服务" className={className}>
        {error instanceof Error ? error.message : '检查本地计算服务失败。'}
        {retryButton}
      </Alert>
    );
  }

  if (!data.reachable) {
    return (
      <Alert tone="danger" title="本地计算服务未启动（页面无法运行聚类）" className={className}>
        <div className="whitespace-pre-line">{data.error ?? '无法连接本地计算服务。'}</div>
        <div className="mt-1.5 text-[12.5px] text-muted-foreground">
          在仓库根目录运行 <code className="rounded bg-background/70 px-1">pnpm dev</code> 会同时启动网页与计算服务；
          也可以单独运行 <code className="rounded bg-background/70 px-1">pnpm dev:ml</code>。当前地址：
          <code className="break-all">{data.url}</code>
        </div>
        {retryButton}
      </Alert>
    );
  }

  const health = data.health;
  if (!health) {
    return (
      <Alert tone="danger" title="本地计算服务返回了空状态" className={className}>
        {retryButton}
      </Alert>
    );
  }

  if (!health.ok) {
    return (
      <Alert tone="danger" title="本地 Qwen 模型或运行环境未就绪" className={className}>
        <ul className="list-disc space-y-0.5 pl-4">
          {health.problems.length > 0 ? (
            health.problems.map((problem) => <li key={problem}>{problem}</li>)
          ) : (
            <li>计算服务健康检查未通过。</li>
          )}
        </ul>
        <div className="mt-1.5 text-[12.5px] text-muted-foreground">
          请检查 <code className="rounded bg-background/70 px-1">LABELING_MODEL_PATH</code>
          是否指向本地 Qwen3-Embedding-0.6B 目录（含 config.json、tokenizer 与权重文件），然后重启
          <code className="mx-1 rounded bg-background/70 px-1">pnpm dev:ml</code>。系统不会联网下载模型或改用远程嵌入。
        </div>
        <div className="mt-1 text-[12px] text-muted-foreground">
          当前模型路径：<code className="break-all">{health.model.path}</code>
        </div>
        {retryButton}
      </Alert>
    );
  }

  if (!showHealthy) return null;

  return (
    <div
      className={cn(
        'flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-border-subtle bg-surface px-3.5 py-2 text-[12.5px] text-muted-foreground',
        className,
      )}
    >
      <span className="inline-block size-2 rounded-full bg-success" aria-hidden="true" />
      <span className="font-medium text-foreground">本地计算服务在线</span>
      <span>·</span>
      <span>
        {health.model.id}（{health.model.dimension} 维，本地文件）
      </span>
      <span>·</span>
      <span>
        CUDA {health.cuda.available ? health.cuda.deviceName ?? '可用' : '不可用（可明确选择 CPU）'}
      </span>
      <span>·</span>
      <span>{health.serviceVersion}</span>
    </div>
  );
}
