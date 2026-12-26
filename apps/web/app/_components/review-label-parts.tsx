'use client';

import {
  apiApplyReviewAction,
  apiPreviewRunSplit,
  revalidateExportSummary,
  useRunReview,
} from '@vec-scope/base';
import type {
  AuditAction,
  AuditEvent,
  ClusterReviewView,
  LabelDefinition,
  LlmSuggestion,
  ProtectedPairView,
  ProtectionReport,
  ReviewAction,
  ReviewSample,
  ReviewSubgroup,
  RowOverride,
  RunDetail,
  RunReviewView,
  SampleReason,
  SplitPreview,
  SplitSideInput,
  SuggestionAttempt,
} from '@vec-scope/contracts';
import { auditActionLabel } from '@vec-scope/contracts';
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
  Textarea,
  cn,
} from '@vec-scope/ui';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronRight,
  CircleDashed,
  Edit3,
  Info,
  Loader2,
  Plus,
  RefreshCw,
  Scissors,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Tag,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { formatDateTime } from '../_lib/format';
import {
  clusterColor,
  clusterLabel,
  formatProbability,
  type UiBadgeTone,
} from '../_lib/run-ui';
import { PredictorPublishPanel } from './predictor-publish-panel';

import { REASON_LABELS, CONFIDENCE_LABELS, type DraftFields } from './review-shared';

/** 标签内容/编辑、样本卡与建议草稿的展示组件。 */
export function ConditionList({ title, items }: { title: string; items: string[] }) {
  return (
    <div>
      <div className="text-[11.5px] font-medium text-muted-foreground">{title}</div>
      {items.length > 0 ? (
        <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[12.5px] leading-5 text-foreground/90">
          {items.map((item, index) => (
            <li key={`${index}-${item}`}>{item}</li>
          ))}
        </ul>
      ) : (
        <p className="mt-0.5 text-[12.5px] text-muted-foreground">未填写</p>
      )}
    </div>
  );
}

export function LabelContent({ label }: { label: LabelDefinition }) {
  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1 rounded-md bg-primary-soft px-2 py-0.5 text-[12.5px] font-semibold text-primary">
          <Tag className="size-3.5" />
          {label.name}
        </span>
      </div>
      <p className="text-[12.5px] leading-5 text-foreground/90">
        {label.definition.length > 0 ? label.definition : '（未填写定义）'}
      </p>
      <div className="grid gap-2 sm:grid-cols-2">
        <ConditionList title="包含条件" items={label.includeWhen} />
        <ConditionList title="排除条件" items={label.excludeWhen} />
      </div>
    </div>
  );
}

export function SampleCard({
  sample,
  busy,
  removing,
  onRemove,
}: {
  sample: ReviewSample;
  busy: boolean;
  removing: boolean;
  onRemove: () => void;
}) {
  return (
    <div className="rounded-xl border border-border-subtle bg-background/55 p-3">
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge tone="outline">样本 #{sample.sampleNo}</Badge>
        <span className="text-[11.5px] text-muted-foreground">行 {sample.lineNumber}</span>
        {sample.reasons.map((reason) => (
          <Badge key={reason} tone={REASON_LABELS[reason].tone}>
            {REASON_LABELS[reason].label}
          </Badge>
        ))}
        <span className="ml-auto text-[11px] text-muted-foreground tabular-nums">
          成员强度 {formatProbability(sample.probability)}
          {sample.distanceToCentroid !== null
            ? ` · 距中心 ${sample.distanceToCentroid.toFixed(3)}`
            : ''}
        </span>
      </div>
      <div className="mt-2 max-h-36 overflow-auto rounded-lg bg-surface/70 p-2">
        <p className="whitespace-pre-wrap break-words text-[12.5px] leading-5 text-foreground/90">
          {sample.text.length > 0 ? sample.text : '（空文本）'}
        </p>
      </div>
      <div className="mt-2 flex justify-end">
        <Button
          variant="ghost"
          className="h-7 px-2 text-[11.5px]"
          disabled={busy}
          onClick={onRemove}
        >
          {removing ? <Loader2 className="animate-spin" /> : <Trash2 />}
          移出样本
        </Button>
      </div>
    </div>
  );
}

export function SuggestionDraftCard({
  attempt,
  busy,
  isAccepting,
  isRejecting,
  onAccept,
  onReject,
  onEdit,
}: {
  attempt: SuggestionAttempt;
  busy: boolean;
  isAccepting: boolean;
  isRejecting: boolean;
  onAccept: () => void;
  onReject: () => void;
  onEdit: () => void;
}) {
  const suggestion = attempt.suggestion;
  if (!suggestion) return null;
  const lineBySampleNo = new Map(attempt.samples.map((sample) => [sample.sampleNo, sample.lineNumber]));
  return (
    <div className="rounded-xl border border-warning/30 bg-warning-soft/25 p-3.5">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone="warning">草稿 · 待人工复核</Badge>
        <Badge tone="outline">{CONFIDENCE_LABELS[suggestion.confidence] ?? suggestion.confidence}</Badge>
        {suggestion.possibleMixed ? (
          <Badge tone="danger">可能混合多个类别</Badge>
        ) : (
          <Badge tone="success">看起来较集中</Badge>
        )}
        <span className="ml-auto text-[11px] text-muted-foreground">
          {formatDateTime(attempt.createdAt)} · 模型 {attempt.provider.model}
        </span>
      </div>
      <h5 className="mt-2 text-[15px] font-semibold tracking-[-0.01em] text-foreground">
        {suggestion.name}
      </h5>
      <p className="mt-1 text-[12.5px] leading-5 text-foreground/90">{suggestion.definition}</p>
      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        <ConditionList title="包含条件" items={suggestion.includeWhen} />
        <ConditionList title="排除条件" items={suggestion.excludeWhen} />
      </div>
      <p className="mt-2 text-[11.5px] leading-5 text-muted-foreground">
        依据样本：
        {suggestion.basedOnSamples
          .map((sampleNo) => {
            const lineNumber = lineBySampleNo.get(sampleNo);
            return lineNumber !== undefined ? `#${sampleNo}（行 ${lineNumber}）` : `#${sampleNo}`;
          })
          .join('、')}
        。建议只是草稿，只有接受后才会进入标签体系。
      </p>
      {suggestion.possibleMixed ? (
        <Alert tone="warning" className="mt-2">
           模型认为样本可能混合多个类别。可以考虑拒绝建议、人工重新命名，或在本簇下方按种子拆分该簇。
        </Alert>
      ) : null}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button onClick={onAccept} disabled={busy}>
          {isAccepting ? <Loader2 className="animate-spin" /> : <Check />}
          接受建议
        </Button>
        <Button variant="outline" onClick={onEdit} disabled={busy}>
          <Edit3 />
          编辑名称/定义后再接受
        </Button>
        <Button variant="ghost" onClick={onReject} disabled={busy} className="text-danger hover:bg-danger-soft">
          {isRejecting ? <Loader2 className="animate-spin" /> : <XCircle />}
          拒绝建议
        </Button>
      </div>
    </div>
  );
}

export function AttemptHistory({ attempts }: { attempts: SuggestionAttempt[] }) {
  return (
    <details className="rounded-xl border border-border-subtle bg-background/45 px-3 py-2">
      <summary className="cursor-pointer select-none text-[12px] font-medium text-foreground">
        建议请求记录（{attempts.length}）
      </summary>
      <ul className="mt-2 space-y-2">
        {[...attempts].reverse().map((attempt, index) => (
          <li key={attempt.id} className="rounded-lg border border-border-subtle bg-surface/60 p-2.5 text-[11.5px] leading-5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-medium text-foreground">
                #{attempts.length - index} · {formatDateTime(attempt.createdAt)}
              </span>
              <Badge tone={attempt.status === 'succeeded' ? 'success' : 'danger'}>
                {attempt.status === 'succeeded' ? '成功' : '失败'}
              </Badge>
              {attempt.reviewStatus ? (
                <Badge tone="neutral">{attemptReviewLabel(attempt.reviewStatus)}</Badge>
              ) : null}
              <span className="text-muted-foreground">模型 {attempt.provider.model}</span>
            </div>
            {attempt.suggestion ? (
              <div className="mt-1 text-foreground/90">
                建议标签「{attempt.suggestion.name}」 · {CONFIDENCE_LABELS[attempt.suggestion.confidence] ?? attempt.suggestion.confidence}
                {attempt.suggestion.possibleMixed ? ' · 可能混合' : ''}
              </div>
            ) : null}
            {attempt.error ? (
              <div className="mt-1 whitespace-pre-line break-words text-danger">{attempt.error}</div>
            ) : null}
            {attempt.status === 'failed' && attempt.rawContent ? (
              <details className="mt-1">
                <summary className="cursor-pointer select-none text-muted-foreground">原始返回内容</summary>
                <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-words rounded bg-background/70 p-2 text-[11px]">
                  {attempt.rawContent}
                </pre>
              </details>
            ) : null}
          </li>
        ))}
      </ul>
    </details>
  );
}

function attemptReviewLabel(status: string): string {
  switch (status) {
    case 'draft':
      return '草稿';
    case 'accepted':
      return '已接受';
    case 'rejected':
      return '已拒绝';
    case 'superseded':
      return '已被替换';
    default:
      return status;
  }
}

export function LabelEditor({
  title,
  description,
  draft,
  onChange,
  onSubmit,
  onCancel,
  submitLabel,
  busy,
  submitDisabled,
}: {
  title: string;
  description: string;
  draft: DraftFields;
  onChange: (next: DraftFields) => void;
  onSubmit: () => void;
  onCancel: () => void;
  submitLabel: string;
  busy: boolean;
  submitDisabled: boolean;
}) {
  return (
    <div className="rounded-xl border border-primary/25 bg-primary-soft/30 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-[12.5px] font-semibold text-foreground">{title}</div>
          <p className="mt-0.5 text-[11.5px] leading-5 text-muted-foreground">{description}</p>
        </div>
        <Button variant="ghost" className="h-8 px-2 text-[12px]" onClick={onCancel} disabled={busy}>
          <X />
          取消
        </Button>
      </div>
      <div className="mt-2 grid gap-2.5">
        <div>
          <Label htmlFor="label-editor-name" className="text-[11.5px] text-muted-foreground">
            标签名称
          </Label>
          <Input
            id="label-editor-name"
            value={draft.name}
            onChange={(event) => onChange({ ...draft, name: event.target.value })}
            placeholder="例如：支付产品资料"
            maxLength={80}
            className="mt-1 h-8 text-[12.5px]"
          />
        </div>
        <div>
          <Label htmlFor="label-editor-definition" className="text-[11.5px] text-muted-foreground">
            定义
          </Label>
          <Textarea
            id="label-editor-definition"
            value={draft.definition}
            onChange={(event) => onChange({ ...draft, definition: event.target.value })}
            placeholder="这个标签包含什么"
            maxLength={1000}
            rows={2}
            className="mt-1 text-[12.5px] leading-5"
          />
        </div>
        <div className="grid gap-2.5 sm:grid-cols-2">
          <div>
            <Label htmlFor="label-editor-include" className="text-[11.5px] text-muted-foreground">
              包含条件（每行一条）
            </Label>
            <Textarea
              id="label-editor-include"
              value={draft.includeWhen}
              onChange={(event) => onChange({ ...draft, includeWhen: event.target.value })}
              placeholder={'讨论产品功能、费率\n说明开通与使用方式'}
              rows={3}
              className="mt-1 text-[12.5px] leading-5"
            />
          </div>
          <div>
            <Label htmlFor="label-editor-exclude" className="text-[11.5px] text-muted-foreground">
              排除条件（每行一条）
            </Label>
            <Textarea
              id="label-editor-exclude"
              value={draft.excludeWhen}
              onChange={(event) => onChange({ ...draft, excludeWhen: event.target.value })}
              placeholder={'项目开发排期、接口联调\n与主题无关的内容'}
              rows={3}
              className="mt-1 text-[12.5px] leading-5"
            />
          </div>
        </div>
      </div>
      <div className="mt-3 flex justify-end">
        <Button onClick={onSubmit} disabled={busy || submitDisabled}>
          {busy ? <Loader2 className="animate-spin" /> : <Check />}
          {submitLabel}
        </Button>
      </div>
    </div>
  );
}
