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

import { NEW_LABEL_CHOICE, labelNameOf, optionalNote } from './review-shared';

/** 种子拆分预览/确认，以及生效子组的标签修改。 */
export function SplitPanel({
  runId,
  clusterId,
  samples,
  labels,
  subgroups,
  busy,
  note,
  onAction,
}: {
  runId: string;
  clusterId: number;
  samples: ReviewSample[];
  labels: LabelDefinition[];
  subgroups: ReviewSubgroup[];
  busy: string | null;
  note: string;
  onAction: (action: ReviewAction, key: string) => Promise<boolean>;
}) {
  const [seedA, setSeedA] = useState<number[]>([]);
  const [seedB, setSeedB] = useState<number[]>([]);
  const [choiceA, setChoiceA] = useState<string>(labels[0]?.id ?? '');
  const [choiceB, setChoiceB] = useState<string>(labels[1]?.id ?? '');
  const [newNameA, setNewNameA] = useState('');
  const [newNameB, setNewNameB] = useState('');
  const [preview, setPreview] = useState<SplitPreview | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [subgroupLabelDrafts, setSubgroupLabelDrafts] = useState<Record<string, string>>({});

  // 复核状态变化（新标签、应用拆分）后，旧的预览不再可信，必须重新预览。
  useEffect(() => {
    setPreview(null);
  }, [subgroups, labels.length]);

  function toggleSeed(side: 'a' | 'b', lineNumber: number) {
    setPreview(null);
    setLocalError(null);
    if (side === 'a') {
      setSeedA((current) =>
        current.includes(lineNumber)
          ? current.filter((line) => line !== lineNumber)
          : [...current, lineNumber],
      );
      setSeedB((current) => current.filter((line) => line !== lineNumber));
    } else {
      setSeedB((current) =>
        current.includes(lineNumber)
          ? current.filter((line) => line !== lineNumber)
          : [...current, lineNumber],
      );
      setSeedA((current) => current.filter((line) => line !== lineNumber));
    }
  }

  function sideInput(side: 'a' | 'b'): SplitSideInput | null {
    const seeds = side === 'a' ? seedA : seedB;
    const choice = side === 'a' ? choiceA : choiceB;
    const name = (side === 'a' ? newNameA : newNameB).trim();
    if (seeds.length === 0 || choice === '') return null;
    if (choice === NEW_LABEL_CHOICE) {
      if (name.length === 0) return null;
      return {
        seedLineNumbers: seeds,
        label: { name, definition: '', includeWhen: [], excludeWhen: [] },
      };
    }
    return { seedLineNumbers: seeds, labelId: choice };
  }

  function buildSides(): [SplitSideInput, SplitSideInput] | null {
    const first = sideInput('a');
    const second = sideInput('b');
    if (!first || !second) {
      setLocalError('请为两侧各选择至少 1 个种子样本，并指定已有标签或填写新标签名称。');
      return null;
    }
    return [first, second];
  }

  async function runPreview() {
    setLocalError(null);
    const sides = buildSides();
    if (!sides) return;
    setPreviewing(true);
    try {
      const next = await apiPreviewRunSplit(runId, { clusterId, sides });
      setPreview(next);
    } catch (caught) {
      setPreview(null);
      setLocalError(caught instanceof Error ? caught.message : '预览拆分失败，请稍后再试。');
    } finally {
      setPreviewing(false);
    }
  }

  async function applySplit() {
    setLocalError(null);
    const sides = buildSides();
    if (!sides) return;
    const ok = await onAction(
      { action: 'apply-split', clusterId, sides, note: optionalNote(note) },
      'split',
    );
    if (ok) {
      setPreview(null);
      setSeedA([]);
      setSeedB([]);
    }
  }

  async function relabelSubgroup(subgroup: ReviewSubgroup) {
    const labelId = subgroupLabelDrafts[subgroup.id] ?? subgroup.labelId;
    if (labelId === subgroup.labelId) return;
    const ok = await onAction(
      {
        action: 'update-subgroup-label',
        subgroupId: subgroup.id,
        labelId,
        note: optionalNote(note),
      },
      `subgroup-label:${subgroup.id}`,
    );
    if (ok) {
      setSubgroupLabelDrafts((current) => {
        const next = { ...current };
        delete next[subgroup.id];
        return next;
      });
      setPreview(null);
    }
  }

  const disabled = busy !== null || previewing;

  return (
    <section
      aria-labelledby={`split-title-${clusterId}`}
      className="space-y-3 border-t border-border-subtle pt-4"
    >
      <div className="flex flex-wrap items-center gap-2">
        <Scissors className="size-4 text-primary" />
        <h4 id={`split-title-${clusterId}`} className="text-[13px] font-semibold text-foreground">
          按种子拆分混合簇
        </h4>
        <Badge tone="outline">先预览再确认</Badge>
        <Badge tone="neutral">同一加权嵌入</Badge>
      </div>
      <p className="text-[12px] leading-5 text-muted-foreground">
        从下方样本里给两侧各选至少 1 个种子并指定标签（可选已有标签或新建）。系统用本次运行的同一加权嵌入为簇内其余成员分组；
        预览不会写入标签或子组，只有点「确认应用拆分」才会生成带稳定 ID 的复核子组（属于原簇，标签优先于簇标签）。
      </p>

      {subgroups.length > 0 ? (
        <ul className="grid gap-1.5 md:grid-cols-2">
          {subgroups.map((subgroup) => (
            <li
              key={subgroup.id}
              className="rounded-lg border border-border-subtle bg-background/50 px-3 py-2 text-[11.5px] leading-5"
            >
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge tone="info">{labelNameOf(labels, subgroup.labelId)}</Badge>
                <span className="font-medium text-foreground">{subgroup.lineNumbers.length} 条</span>
                {subgroup.originRunId !== runId ? (
                  <Badge tone="neutral">继承自先前运行</Badge>
                ) : null}
                <span className="text-muted-foreground">{subgroup.id.slice(0, 14)}…</span>
              </div>
              <div className="text-muted-foreground">
                种子行 {subgroup.seedLineNumbers.join(', ')} · 成员行{' '}
                {subgroup.lineNumbers.join(', ')}
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <label
                  htmlFor={`subgroup-label-${subgroup.id}`}
                  className="text-[11.5px] text-muted-foreground"
                >
                  子组标签（override 仍优先）
                </label>
                <select
                  id={`subgroup-label-${subgroup.id}`}
                  aria-label={`子组 ${subgroup.id} 的新标签`}
                  value={subgroupLabelDrafts[subgroup.id] ?? subgroup.labelId}
                  onChange={(event) =>
                    setSubgroupLabelDrafts((current) => ({
                      ...current,
                      [subgroup.id]: event.target.value,
                    }))
                  }
                  className="h-7 max-w-[210px] rounded-lg border border-border bg-surface px-2 text-[11.5px] text-foreground"
                >
                  {labels.map((label) => (
                    <option key={label.id} value={label.id}>
                      {label.name}
                    </option>
                  ))}
                </select>
                <Button
                  variant="outline"
                  className="h-7 px-2 text-[11.5px]"
                  disabled={busy !== null || (subgroupLabelDrafts[subgroup.id] ?? subgroup.labelId) === subgroup.labelId}
                  onClick={() => void relabelSubgroup(subgroup)}
                >
                  {busy === `subgroup-label:${subgroup.id}` ? (
                    <Loader2 className="animate-spin" />
                  ) : (
                    <Edit3 />
                  )}
                  修改子组标签
                </Button>
              </div>
            </li>
          ))}
        </ul>
      ) : null}

      <div className="space-y-2 rounded-xl border border-border-subtle bg-background/50 p-3">
        <div className="text-[11.5px] font-medium text-muted-foreground">
          种子样本（来自本簇当前样本，每个样本只能属于一侧）
        </div>
        {samples.length === 0 ? (
          <p className="text-[12px] text-muted-foreground">该簇当前没有样本可选。</p>
        ) : (
          <ul className="space-y-1">
            {samples.map((sample) => (
              <li key={sample.lineNumber} className="flex flex-wrap items-center gap-2 text-[12px]">
                <span className="min-w-0 flex-1 truncate text-foreground/90">
                  #{sample.sampleNo} · 行 {sample.lineNumber} · {sample.preview.slice(0, 70)}
                </span>
                <label className="inline-flex items-center gap-1 text-[11.5px] text-muted-foreground">
                  <input
                    type="checkbox"
                    aria-label={`行 ${sample.lineNumber} 作为标签 1 的种子`}
                    checked={seedA.includes(sample.lineNumber)}
                    onChange={() => toggleSeed('a', sample.lineNumber)}
                    className="size-3.5"
                  />
                  标签 1 种子
                </label>
                <label className="inline-flex items-center gap-1 text-[11.5px] text-muted-foreground">
                  <input
                    type="checkbox"
                    aria-label={`行 ${sample.lineNumber} 作为标签 2 的种子`}
                    checked={seedB.includes(sample.lineNumber)}
                    onChange={() => toggleSeed('b', sample.lineNumber)}
                    className="size-3.5"
                  />
                  标签 2 种子
                </label>
              </li>
            ))}
          </ul>
        )}
        <div className="grid gap-3 pt-1 md:grid-cols-2">
          <div className="space-y-1.5 rounded-lg border border-border-subtle bg-background/60 p-2.5">
            <div className="text-[11.5px] font-medium text-muted-foreground">
              标签 1（侧 A）· 已选 {seedA.length} 个种子
            </div>
            <select
              aria-label="标签 1"
              value={choiceA}
              onChange={(event) => {
                setChoiceA(event.target.value);
                setPreview(null);
              }}
              className="h-8 w-full rounded-lg border border-border bg-surface px-2 text-[12px] text-foreground"
            >
              <option value="">选择标签…</option>
              {labels.map((label) => (
                <option key={label.id} value={label.id}>
                  {label.name}
                </option>
              ))}
              <option value={NEW_LABEL_CHOICE}>＋ 新建标签…</option>
            </select>
            {choiceA === NEW_LABEL_CHOICE ? (
              <Input
                aria-label="新标签 1 名称"
                value={newNameA}
                onChange={(event) => {
                  setNewNameA(event.target.value);
                  setPreview(null);
                }}
                placeholder="新标签名称（确认时才创建）"
                className="h-8 text-[12.5px]"
              />
            ) : null}
          </div>
          <div className="space-y-1.5 rounded-lg border border-border-subtle bg-background/60 p-2.5">
            <div className="text-[11.5px] font-medium text-muted-foreground">
              标签 2（侧 B）· 已选 {seedB.length} 个种子
            </div>
            <select
              aria-label="标签 2"
              value={choiceB}
              onChange={(event) => {
                setChoiceB(event.target.value);
                setPreview(null);
              }}
              className="h-8 w-full rounded-lg border border-border bg-surface px-2 text-[12px] text-foreground"
            >
              <option value="">选择标签…</option>
              {labels.map((label) => (
                <option key={label.id} value={label.id}>
                  {label.name}
                </option>
              ))}
              <option value={NEW_LABEL_CHOICE}>＋ 新建标签…</option>
            </select>
            {choiceB === NEW_LABEL_CHOICE ? (
              <Input
                aria-label="新标签 2 名称"
                value={newNameB}
                onChange={(event) => {
                  setNewNameB(event.target.value);
                  setPreview(null);
                }}
                placeholder="新标签名称（确认时才创建）"
                className="h-8 text-[12.5px]"
              />
            ) : null}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          className="h-8 px-2.5 text-[12px]"
          onClick={() => void runPreview()}
          disabled={disabled || samples.length === 0}
        >
          {previewing ? <Loader2 className="animate-spin" /> : <Scissors />}
          {previewing ? '正在计算分组…' : preview ? '重新预览拆分' : '预览拆分'}
        </Button>
        {preview ? (
          <Button
            className="h-8 px-2.5 text-[12px]"
            onClick={() => void applySplit()}
            disabled={disabled}
          >
            {busy !== null ? <Loader2 className="animate-spin" /> : <Check />}
            确认应用拆分
          </Button>
        ) : null}
        {preview ? (
          <span className="text-[11.5px] text-muted-foreground">
            {preview.clusterSize} 条成员 · {preview.groups[0].count} / {preview.groups[1].count}
          </span>
        ) : null}
      </div>
      {localError ? <Alert tone="danger">{localError}</Alert> : null}

      {preview ? (
        <div className="grid gap-2.5 md:grid-cols-2">
          {preview.groups.map((group) => (
            <div
              key={group.side}
              className="rounded-xl border border-primary/25 bg-primary-soft/25 p-3"
            >
              <div className="flex flex-wrap items-center gap-1.5 text-[12.5px]">
                <Badge tone="info">{group.labelName}</Badge>
                <span className="font-semibold text-foreground">{group.count} 条</span>
                <span className="text-[11.5px] text-muted-foreground">
                  种子行 {group.seedLineNumbers.join(', ')}
                </span>
              </div>
              <p className="mt-1 break-words text-[11.5px] leading-5 text-muted-foreground">
                全部成员行：{group.lineNumbers.join(', ')}
              </p>
              <ul className="mt-1 space-y-1">
                {group.representatives.map((representative) => (
                  <li
                    key={representative.lineNumber}
                    className="text-[11.5px] leading-5 text-foreground/90"
                  >
                    行 {representative.lineNumber}（相似度 {representative.similarity.toFixed(3)}）：
                    {representative.preview}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
}

/** 单个簇的样本、建议与人工复核区。 */
