'use client';

import { useState } from 'react';
import Link from 'next/link';
import type {
  PredictorDetail,
  PredictorPublishBlocker,
  RunReviewView,
} from '@vec-scope/contracts';
import {
  apiPublishPredictor,
  HttpError,
  usePredictors,
} from '@vec-scope/base';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  buttonVariants,
} from '@vec-scope/ui';
import { ArrowRight, FlaskConical, Loader2, Rocket } from 'lucide-react';
import { formatDateTime } from '../_lib/format';

/**
 * 票 05：把当前运行的有效确认标签发布成不可变预测版本（POST /api/predictors）。
 * 服务端先过 04 共享门禁，再追加分类器锚点留一预测检查；失败时返回结构化 blockers。
 */
export function PredictorPublishPanel({
  runId,
  review,
}: {
  runId: string;
  review: RunReviewView;
}) {
  const { data: predictors, mutate: mutatePredictors } = usePredictors();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [blockers, setBlockers] = useState<PredictorPublishBlocker[]>([]);
  const [published, setPublished] = useState<PredictorDetail | null>(null);

  const versions = (predictors ?? []).filter((predictor) => predictor.runId === runId);
  const protection = review.protection;
  const confirmedRows = protection?.confirmedRowCount ?? 0;
  const confirmedLabels = protection?.confirmedLabelCount ?? 0;
  const conflicts = protection?.conflicts.filter((conflict) => conflict.severity === 'blocking').length ?? 0;

  async function publish() {
    setBusy(true);
    setError(null);
    setBlockers([]);
    try {
      const detail = await apiPublishPredictor(runId);
      setPublished(detail);
      await mutatePredictors();
    } catch (caught) {
      if (caught instanceof HttpError) {
        const context = caught.context as { blockers?: PredictorPublishBlocker[] } | undefined;
        if (context && Array.isArray(context.blockers)) setBlockers(context.blockers);
      }
      setError(caught instanceof Error ? caught.message : '发布失败，请稍后再试。');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card aria-labelledby="predictor-publish-title">
      <CardHeader>
        <div>
          <CardTitle id="predictor-publish-title">发布预测版本</CardTitle>
          <CardDescription>
            只把已人工确认且非噪声的有效标签记录冻结为训练样本；同时冻结标签定义、文本视角与权重、嵌入模型信息、
            分类器参数、阈值与证据索引。发布后版本不可改写；测试与人工纠错不会自动改变它。
          </CardDescription>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-center gap-1.5 text-[12px] text-muted-foreground">
          <Badge tone="outline">已确认 {confirmedRows} 行</Badge>
          <Badge tone="outline">{confirmedLabels} 个标签</Badge>
          <Badge tone={conflicts > 0 ? 'danger' : 'outline'}>
            保护对冲突 {conflicts}
          </Badge>
          <span>
            阈值只来自训练内留一拟合诊断（排除自身后预测自己，但仍在训练集内）；没有真正的独立验证集，
            因此所有预测版本均为「暂定」，每次预测都需人工确认。
          </span>
        </div>

        {confirmedRows === 0 ? (
          <Alert tone="warning" title="还没有可用的确认标签">
            请先在「抽样与标签复核」中接受/创建标签或人工覆写记录行；没有确认标签时发布会返回可操作的阻断原因。
          </Alert>
        ) : null}
        {conflicts > 0 ? (
          <Alert tone="warning" title="受保护标签对仍有冲突">
            发布会被阻断。请先按下方「受保护标签对与发布阻断」中的冲突行处理（拆分、改标签或撤回保护对）。
          </Alert>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" onClick={() => void publish()} disabled={busy}>
            {busy ? <Loader2 className="animate-spin" /> : <Rocket />}
            {busy ? '正在冻结版本并检查锚点…' : '发布预测版本'}
          </Button>
          <span className="text-[12px] text-muted-foreground">
            同一运行可重复发布，每次都生成新的不可变版本。
          </span>
        </div>

        {error ? (
          <Alert tone="danger" title="还不能发布预测版本">
            <div className="whitespace-pre-line">{error}</div>
            {blockers.length > 0 ? (
              <ul className="mt-2 list-disc space-y-1 pl-4 text-[12.5px]">
                {blockers.map((blocker, index) => (
                  <li key={`${blocker.code}-${blocker.conflictId ?? blocker.anchorLineNumber ?? index}`}>
                    <span className="font-medium">
                      {blocker.code === 'anchor-mispredicted'
                        ? '锚点分类检查'
                        : blocker.code === 'no-confirmed-labels'
                          ? '缺少确认标签'
                          : '保护对冲突'}
                    </span>
                    ：{blocker.message}
                  </li>
                ))}
              </ul>
            ) : null}
          </Alert>
        ) : null}

        {published ? (
          <Alert tone="success" title="已发布不可变预测版本">
            <div className="space-y-1.5 text-[12.5px]">
              <p>
                版本 <span className="font-mono">{published.id}</span> · 发布于 {formatDateTime(published.createdAt)}
              </p>
              <p>
                {published.labelCount} 个标签 / {published.trainingRowCount} 条确认样本 · 分类器{' '}
                {published.classifier.method} · 接受阈值 {published.thresholds.acceptThreshold.toFixed(3)} ·
                最小间隔{' '}
                {published.thresholds.minGap === null
                  ? '不适用（只有一个标签）'
                  : published.thresholds.minGap.toFixed(3)}
                {published.thresholds.provisional
                  ? ' · 暂定（训练内诊断，非独立验证；需人工确认）'
                  : ' · 已由独立验证校准'}
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                <Link
                  href={`/test?predictor=${encodeURIComponent(published.id)}`}
                  className={buttonVariants({ variant: 'outline' })}
                >
                  <FlaskConical />
                  去「测试结果」页测试
                  <ArrowRight />
                </Link>
              </div>
            </div>
          </Alert>
        ) : null}

        {versions.length > 0 ? (
          <div className="rounded-xl border border-border-subtle bg-background/60 p-3">
            <div className="text-[12.5px] font-medium text-foreground">该运行已发布的版本</div>
            <ul className="mt-1.5 space-y-1">
              {versions.map((version) => (
                <li key={version.id} className="flex flex-wrap items-center gap-1.5 text-[12px]">
                  <Link
                    href={`/test?predictor=${encodeURIComponent(version.id)}`}
                    className="font-mono text-primary underline-offset-2 hover:underline"
                  >
                    {version.id}
                  </Link>
                  <span className="text-muted-foreground">
                    {formatDateTime(version.createdAt)} · {version.labelCount} 类 / {version.trainingRowCount} 条
                  </span>
                  {version.provisional ? <Badge tone="warning">暂定</Badge> : null}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
