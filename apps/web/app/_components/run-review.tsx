'use client';

import {
  apiApplyReviewAction,
  apiPreviewRunSplit,
  revalidateExportSummary,
  useRunReview,
} from '@workbench/base';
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
} from '@workbench/contracts';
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
} from '@workbench/ui';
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

const REASON_LABELS: Record<SampleReason, { label: string; tone: UiBadgeTone }> = {
  random: { label: '随机', tone: 'neutral' },
  representative: { label: '代表', tone: 'primary' },
  diverse: { label: '差异', tone: 'info' },
  manual: { label: '人工加入', tone: 'warning' },
};

const CONFIDENCE_LABELS: Record<string, string> = {
  high: '高置信',
  medium: '中置信',
  low: '低置信',
};

const ACCEPT_SOURCE_LABELS: Record<string, string> = {
  suggestion: '接受 LLM 建议',
  'existing-label': '使用已有标签',
  'manual-label': '手工命名',
};

const AUDIT_ACTION_LABELS: Record<AuditAction, string> = {
  'samples-generated': '生成样本',
  'samples-regenerated': '重新生成样本',
  'sample-replaced': '调整样本',
  'suggestion-requested': '请求建议',
  'suggestion-succeeded': '建议成功',
  'suggestion-failed': '建议失败',
  'suggestion-rejected': '拒绝建议',
  'label-created': '创建标签',
  'label-updated': '更新标签',
  'cluster-label-accepted': '接受簇标签',
  'row-override-set': '设置行覆写',
  'row-override-cleared': '清除行覆写',
  'split-applied': '应用种子拆分',
  'protected-pair-created': '建立保护对',
  'protected-pair-updated': '更换保护对锚点',
  'protected-pair-removed': '撤回保护对',
  'subgroups-carried': '继承复核子组',
};

const HISTORY_ACTION_LABELS: Record<string, string> = {
  generate: '懒生成',
  regenerate: '重新生成',
  replace: '人工调整',
};

function auditTone(action: AuditAction): UiBadgeTone {
  if (action === 'suggestion-failed') return 'danger';
  if (
    action === 'cluster-label-accepted' ||
    action === 'label-created' ||
    action === 'suggestion-succeeded' ||
    action === 'row-override-set' ||
    action === 'split-applied' ||
    action === 'protected-pair-created'
  ) {
    return 'success';
  }
  if (
    action === 'suggestion-requested' ||
    action === 'label-updated' ||
    action === 'protected-pair-updated' ||
    action === 'protected-pair-removed' ||
    action === 'subgroups-carried'
  ) {
    return 'info';
  }
  if (action === 'suggestion-rejected') return 'warning';
  return 'neutral';
}

interface DraftFields {
  name: string;
  definition: string;
  includeWhen: string;
  excludeWhen: string;
}

const EMPTY_DRAFT: DraftFields = {
  name: '',
  definition: '',
  includeWhen: '',
  excludeWhen: '',
};

function draftFromLabel(label: LabelDefinition): DraftFields {
  return {
    name: label.name,
    definition: label.definition,
    includeWhen: label.includeWhen.join('\n'),
    excludeWhen: label.excludeWhen.join('\n'),
  };
}

function draftFromSuggestion(suggestion: LlmSuggestion): DraftFields {
  return {
    name: suggestion.name,
    definition: suggestion.definition,
    includeWhen: suggestion.includeWhen.join('\n'),
    excludeWhen: suggestion.excludeWhen.join('\n'),
  };
}

function splitConditions(value: string): string[] {
  return value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

function toLabelDraft(fields: DraftFields) {
  return {
    name: fields.name.trim(),
    definition: fields.definition.trim(),
    includeWhen: splitConditions(fields.includeWhen),
    excludeWhen: splitConditions(fields.excludeWhen),
  };
}

function optionalNote(note: string): string | undefined {
  const trimmed = note.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function ConditionList({ title, items }: { title: string; items: string[] }) {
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

function LabelContent({ label }: { label: LabelDefinition }) {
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

const NEW_LABEL_CHOICE = '__new_label__';

function labelNameOf(labels: LabelDefinition[], labelId: string | null): string {
  if (!labelId) return '未标注';
  return labels.find((label) => label.id === labelId)?.name ?? labelId;
}

/** 票 04：按种子拆分混合簇（先预览、再确认；确认才写子组与标签）。 */
function SplitPanel({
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
function ClusterReviewPanel({
  run,
  view,
  labels,
  subgroups,
  overrides,
  llm,
  busy,
  actionError,
  onAction,
}: {
  run: RunDetail;
  view: ClusterReviewView;
  labels: LabelDefinition[];
  subgroups: ReviewSubgroup[];
  overrides: RowOverride[];
  llm: RunReviewView['llm'];
  busy: string | null;
  actionError: string | null;
  onAction: (action: ReviewAction, key: string) => Promise<boolean>;
}) {
  const clusterId = view.clusterId;
  const runCluster = run.clusters.find((cluster) => cluster.id === clusterId) ?? null;
  const currentLabel = view.labelId
    ? labels.find((label) => label.id === view.labelId) ?? null
    : null;
  const samples = view.samples;
  const items = samples?.items ?? [];
  const sampleLines = useMemo(() => new Set(items.map((item) => item.lineNumber)), [items]);
  const members = useMemo(
    () => run.points.filter((point) => point.cluster === clusterId),
    [run.points, clusterId],
  );
  const candidates = useMemo(
    () => members.filter((point) => !sampleLines.has(point.lineNumber)),
    [members, sampleLines],
  );
  const clusterSubgroups = useMemo(() => {
    const memberLines = new Set(members.map((point) => point.lineNumber));
    return subgroups.filter((subgroup) =>
      subgroup.lineNumbers.some((lineNumber) => memberLines.has(lineNumber)),
    );
  }, [subgroups, members]);

  const [note, setNote] = useState('');
  const [removeLine, setRemoveLine] = useState<number | ''>('');
  const [addLine, setAddLine] = useState<number | ''>('');
  const [bindLabelId, setBindLabelId] = useState('');
  const [editor, setEditor] = useState<'suggestion' | 'manual' | null>(null);
  const [draft, setDraft] = useState<DraftFields>(EMPTY_DRAFT);

  useEffect(() => {
    setNote('');
    setRemoveLine('');
    setAddLine('');
    setBindLabelId('');
    setEditor(null);
    setDraft(EMPTY_DRAFT);
  }, [clusterId]);

  // 当前草稿被接受、拒绝、替换或样本变更使其失效时，关闭仍打开的「编辑建议」表单，
  // 避免下一条新草稿出现时沿用上一条的编辑内容。
  useEffect(() => {
    setEditor((current) => (current === 'suggestion' ? null : current));
  }, [view.activeSuggestionId]);

  const isBusy = (key: string): boolean => busy === `${key}:${clusterId}`;
  const anyBusy = busy !== null && busy.endsWith(`:${clusterId}`);
  const removeValue =
    removeLine !== '' && sampleLines.has(removeLine)
      ? String(removeLine)
      : items[0]
        ? String(items[0].lineNumber)
        : '';
  const addValue =
    addLine !== '' && candidates.some((candidate) => candidate.lineNumber === addLine)
      ? String(addLine)
      : '';
  const bindValue = labels.some((label) => label.id === bindLabelId)
    ? bindLabelId
    : (labels[0]?.id ?? '');

  const activeAttempt = view.activeSuggestionId
    ? view.attempts.find((attempt) => attempt.id === view.activeSuggestionId) ?? null
    : null;
  const latestAttempt = view.attempts.at(-1) ?? null;
  const latestFailed =
    latestAttempt && latestAttempt.status === 'failed' ? latestAttempt : null;
  const draftAttempt = activeAttempt && activeAttempt.suggestion ? activeAttempt : null;

  function openEditSuggestion() {
    if (!draftAttempt?.suggestion) return;
    setDraft(draftFromSuggestion(draftAttempt.suggestion));
    setEditor('suggestion');
  }

  function openManual(prefill: LabelDefinition | null) {
    setDraft(prefill ? draftFromLabel(prefill) : EMPTY_DRAFT);
    setEditor('manual');
  }

  async function submitCreate(labelFields: DraftFields) {
    const ok = await onAction(
      {
        action: 'create-label',
        clusterId,
        label: toLabelDraft(labelFields),
        note: optionalNote(note),
      },
      `create:${clusterId}`,
    );
    if (ok) setEditor(null);
  }

  async function submitAcceptEdited() {
    if (!draftAttempt) return;
    const ok = await onAction(
      {
        action: 'accept-suggestion',
        clusterId,
        suggestionId: draftAttempt.id,
        edits: toLabelDraft(draft),
        note: optionalNote(note),
      },
      `accept:${clusterId}`,
    );
    if (ok) setEditor(null);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className="inline-block size-2.5 rounded-full"
            style={{ backgroundColor: clusterColor(clusterId) }}
            aria-hidden="true"
          />
          <h3 className="text-[14px] font-semibold text-foreground">{clusterLabel(clusterId)}</h3>
          {runCluster ? (
            <Badge tone="neutral">{runCluster.size} 条成员</Badge>
          ) : null}
          {currentLabel ? (
            <Badge tone="success">已确认：{currentLabel.name}</Badge>
          ) : (
            <Badge tone="warning">未复核确认</Badge>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Label htmlFor={`review-note-${clusterId}`} className="text-[12px] text-muted-foreground">
            复核备注（可选）
          </Label>
          <Input
            id={`review-note-${clusterId}`}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="原因 / 备注，会写入审计记录"
            className="h-8 w-64 max-w-full text-[12.5px]"
          />
        </div>
      </div>

      {actionError ? <Alert tone="danger">{actionError}</Alert> : null}

      {currentLabel ? (
        <section className="rounded-xl border border-success/25 bg-success-soft/40 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <CheckCircle2 className="size-4 text-success" />
              <span className="text-[13px] font-semibold text-foreground">当前确认标签</span>
              <Badge tone="success">
                {ACCEPT_SOURCE_LABELS[view.acceptedSource ?? ''] ?? '人工接受'}
                {view.acceptedAt ? ` · ${formatDateTime(view.acceptedAt)}` : ''}
              </Badge>
            </div>
            <Button
              variant="ghost"
              className="h-8 px-2.5 text-[12px]"
              onClick={() => openManual(currentLabel)}
              disabled={anyBusy}
            >
              <Edit3 />
              编辑标签内容
            </Button>
          </div>
          <div className="mt-2">
            <LabelContent label={currentLabel} />
          </div>
          <p className="mt-2 text-[11.5px] leading-5 text-muted-foreground">
            同一数据集内按标签名称唯一：其他簇可以绑定这个标签，不会产生同名副本；编辑定义会作用于整个标签体系。
          </p>
        </section>
      ) : (
        <Alert tone="info" title="这个簇还没有确认标签">
          LLM 建议只会保存为草稿；接受建议、使用已有标签或手工命名之后，才会写入标签体系并成为最终标签。
        </Alert>
      )}

      <section aria-labelledby={`samples-title-${clusterId}`} className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h4 id={`samples-title-${clusterId}`} className="text-[13px] font-semibold text-foreground">
              簇样本
            </h4>
            {samples ? (
              <>
                <Badge tone="outline">种子 {samples.seed}</Badge>
                <Badge tone="neutral">{items.length} 条</Badge>
                <span className="text-[11.5px] text-muted-foreground">更新于 {formatDateTime(samples.updatedAt)}</span>
              </>
            ) : null}
          </div>
          <Button
            variant="outline"
            className="h-8 px-2.5 text-[12px]"
            onClick={() =>
              void onAction(
                {
                  action: 'regenerate-samples',
                  clusterId,
                  note: optionalNote(note),
                },
                `regenerate:${clusterId}`,
              )
            }
            disabled={anyBusy || !samples}
          >
            {isBusy('regenerate') ? <Loader2 className="animate-spin" /> : <RefreshCw />}
            {isBusy('regenerate') ? '正在重新生成…' : '重新生成样本'}
          </Button>
        </div>
        <p className="text-[12px] leading-5 text-muted-foreground">
          默认最多 10 条，不足取全部：包含随机样本、代表样本（高成员强度 / 靠簇中心）与差异样本（低成员强度 / 远离中心），去重并标注原因。
          重新生成会使用新种子；修改样本会让尚未接受的建议草稿失效。
        </p>

        {items.length > 0 ? (
          <div className="grid gap-2.5 md:grid-cols-2">
            {items.map((sample) => (
              <SampleCard
                key={sample.lineNumber}
                sample={sample}
                busy={anyBusy}
                removing={isBusy(`remove:${sample.lineNumber}`)}
                onRemove={() =>
                  void onAction(
                    {
                      action: 'replace-sample',
                      clusterId,
                      removeLineNumber: sample.lineNumber,
                      note: optionalNote(note),
                    },
                    `remove:${sample.lineNumber}:${clusterId}`,
                  )
                }
              />
            ))}
          </div>
        ) : (
          <p className="text-[12px] text-muted-foreground">该簇没有可用样本。</p>
        )}

        {samples && items.length > 0 ? (
          <div className="flex flex-wrap items-end gap-2 rounded-xl border border-border-subtle bg-background/50 p-3">
            <div className="min-w-[150px]">
              <Label htmlFor={`remove-sample-${clusterId}`} className="text-[11.5px] text-muted-foreground">
                移出样本
              </Label>
              <select
                id={`remove-sample-${clusterId}`}
                value={removeValue}
                onChange={(event) => setRemoveLine(event.target.value ? Number(event.target.value) : '')}
                className="mt-1 h-8 w-full rounded-lg border border-border bg-surface px-2 text-[12.5px] text-foreground"
              >
                {items.map((sample) => (
                  <option key={sample.lineNumber} value={sample.lineNumber}>
                    #{sample.sampleNo} · 行 {sample.lineNumber}
                  </option>
                ))}
              </select>
            </div>
            <div className="min-w-[180px] flex-1">
              <Label htmlFor={`add-sample-${clusterId}`} className="text-[11.5px] text-muted-foreground">
                补入簇内未抽样成员（可选）
              </Label>
              <select
                id={`add-sample-${clusterId}`}
                value={addValue}
                onChange={(event) => setAddLine(event.target.value ? Number(event.target.value) : '')}
                className="mt-1 h-8 w-full rounded-lg border border-border bg-surface px-2 text-[12.5px] text-foreground"
                disabled={candidates.length === 0}
              >
                <option value="">
                  {candidates.length > 0 ? '不移入（仅移除）' : '没有未抽样的簇成员'}
                </option>
                {[...candidates]
                  .sort((left, right) => left.lineNumber - right.lineNumber)
                  .map((candidate) => (
                    <option key={candidate.lineNumber} value={candidate.lineNumber}>
                      行 {candidate.lineNumber} · 强度 {formatProbability(candidate.probability)} ·{' '}
                      {candidate.preview.slice(0, 40)}
                    </option>
                  ))}
              </select>
            </div>
            <Button
              variant="outline"
              className="h-8 px-2.5 text-[12px]"
              disabled={anyBusy || removeValue === ''}
              onClick={() =>
                void onAction(
                  {
                    action: 'replace-sample',
                    clusterId,
                    removeLineNumber: Number(removeValue),
                    ...(addValue !== '' ? { addLineNumber: Number(addValue) } : {}),
                    note: optionalNote(note),
                  },
                  `replace:${clusterId}`,
                )
              }
            >
              {isBusy('replace') ? <Loader2 className="animate-spin" /> : <ArrowRight />}
              应用样本调整
            </Button>
          </div>
        ) : null}

        {samples && samples.history.length > 0 ? (
          <details className="rounded-xl border border-border-subtle bg-background/45 px-3 py-2">
            <summary className="cursor-pointer select-none text-[12px] font-medium text-foreground">
              样本生成 / 修改历史（{samples.history.length}）
            </summary>
            <ul className="mt-2 space-y-1.5">
              {[...samples.history].reverse().map((entry) => (
                <li key={entry.id} className="text-[11.5px] leading-5 text-muted-foreground">
                  <span className="font-medium text-foreground">
                    {HISTORY_ACTION_LABELS[entry.action] ?? entry.action}
                  </span>{' '}
                  · {formatDateTime(entry.at)} · 种子 {entry.seed} · 行 {entry.lineNumbers.join(', ')}
                  {entry.detail ? ` · ${entry.detail}` : ''}
                  {entry.note ? ` · 备注：${entry.note}` : ''}
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </section>

      <ClusterMemberOverridePanel
        run={run}
        clusterId={clusterId}
        labels={labels}
        overrides={overrides}
        busy={busy}
        onAction={onAction}
      />

      <SplitPanel
        runId={run.id}
        clusterId={clusterId}
        samples={items}
        labels={labels}
        subgroups={clusterSubgroups}
        busy={busy}
        note={note}
        onAction={onAction}
      />

      <section
        aria-labelledby={`llm-title-${clusterId}`}
        className="space-y-3 border-t border-border-subtle pt-4"
      >
        <div className="flex flex-wrap items-center gap-2">
          <Sparkles className="size-4 text-primary" />
          <h4 id={`llm-title-${clusterId}`} className="text-[13px] font-semibold text-foreground">
            LLM 标签建议（草稿）
          </h4>
          {llm.configured ? (
            <Badge tone="info">服务端模型 {llm.model}</Badge>
          ) : (
            <Badge tone="warning">尚未配置 LLM</Badge>
          )}
        </div>

        {llm.configured ? (
          <p className="text-[12px] leading-5 text-muted-foreground">
            通过服务端配置的兼容聊天补全端点（<code className="break-all">{llm.baseUrl}</code>）调用；
            API Key 仅保存在服务端，不会进入浏览器。
          </p>
        ) : (
          <Alert tone="warning">
            还没有配置大语言模型。可以到{' '}
            <Link href="/settings" className="font-medium underline underline-offset-2">
              设置页
            </Link>{' '}
            配置 Base URL 与模型后重试；不配置也可以直接在下方人工命名并接受标签。
          </Alert>
        )}

        <div className="rounded-xl border border-border-subtle bg-background/50 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-[12.5px] font-semibold text-foreground">
              发送前确认：将发送给大模型的内容
            </div>
            <Button
              onClick={() =>
                void onAction({ action: 'request-suggestion', clusterId }, `suggest:${clusterId}`)
              }
              disabled={anyBusy || !llm.configured || items.length === 0}
            >
              {isBusy('suggest') ? <Loader2 className="animate-spin" /> : <Sparkles />}
              {isBusy('suggest') ? '正在请求建议…' : view.attempts.length > 0 ? '重新请求 LLM 建议' : '请求 LLM 建议'}
            </Button>
          </div>
          <p className="mt-1.5 text-[12px] leading-5 text-muted-foreground">
            {view.pendingRequest
              ? `只发送本簇当前 ${items.length} 条样本的完整文本（上方样本卡），以及要求模型输出「标签名、定义、包含条件、排除条件、置信程度、是否可能混合、依据样本编号」的 JSON 规范。不会发送未选中的记录、来源行号、簇编号、成员强度或整份数据。`
              : (view.pendingUnavailableReason ?? '当前无法构造发送预览。')}
          </p>
          {view.pendingRequest ? (
            <details className="mt-2">
              <summary className="cursor-pointer select-none text-[12px] font-medium text-primary">
                查看将发送的完整请求（模型 {view.pendingRequest.model}）
              </summary>
              <div className="mt-2 space-y-2">
                {view.pendingRequest.messages.map((message, index) => (
                  <div key={`${message.role}-${index}`}>
                    <div className="text-[11.5px] font-medium text-muted-foreground">
                      {message.role === 'system' ? '输出规范（system）' : '样本（user）'}
                    </div>
                    <pre className="mt-1 max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-border-subtle bg-surface p-2.5 text-[11.5px] leading-5 text-foreground/90">
                      {message.content}
                    </pre>
                  </div>
                ))}
              </div>
            </details>
          ) : null}
        </div>

        {latestFailed ? (
          <Alert tone="danger" title="最近一次建议请求失败">
            <div className="whitespace-pre-line break-words">{latestFailed.error ?? '未知错误'}</div>
            <div className="mt-1 text-[12px] text-muted-foreground">
              失败不会生成假标签，也不会改变已确认的簇标签。检查服务端 LLM 设置后可重新请求。
            </div>
          </Alert>
        ) : null}

        {draftAttempt && draftAttempt.suggestion ? (
          <SuggestionDraftCard
            attempt={draftAttempt}
            busy={anyBusy}
            isAccepting={isBusy('accept')}
            isRejecting={isBusy('reject')}
            onAccept={() =>
              void onAction(
                {
                  action: 'accept-suggestion',
                  clusterId,
                  suggestionId: draftAttempt.id,
                  note: optionalNote(note),
                },
                `accept:${clusterId}`,
              )
            }
            onReject={() =>
              void onAction(
                {
                  action: 'reject-suggestion',
                  clusterId,
                  suggestionId: draftAttempt.id,
                  note: optionalNote(note),
                },
                `reject:${clusterId}`,
              )
            }
            onEdit={openEditSuggestion}
          />
        ) : (
          <p className="text-[12px] leading-5 text-muted-foreground">
            {view.attempts.length === 0
              ? '还没有建议。点击上方按钮请求；未接受前不会成为标签。'
              : '当前没有待复核的建议草稿。可以在上方重新请求，或直接人工命名。'}
          </p>
        )}

        {editor === 'suggestion' && draftAttempt ? (
          <LabelEditor
            title="编辑建议后接受"
            description="修改会应用到接着创建的标签（同名标签则更新已有标签）。未接受前仍是草稿。"
            draft={draft}
            onChange={setDraft}
            onSubmit={() => void submitAcceptEdited()}
            onCancel={() => setEditor(null)}
            submitLabel="接受编辑后的标签"
            busy={isBusy('accept')}
            submitDisabled={anyBusy || draft.name.trim().length === 0}
          />
        ) : null}

        <div className="space-y-2.5 border-t border-border-subtle pt-3.5">
          <h4 className="text-[13px] font-semibold text-foreground">人工复核</h4>
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-[200px] flex-1">
              <Label htmlFor={`existing-label-${clusterId}`} className="text-[11.5px] text-muted-foreground">
                使用已有标签
              </Label>
              <select
                id={`existing-label-${clusterId}`}
                value={bindValue}
                onChange={(event) => setBindLabelId(event.target.value)}
                className="mt-1 h-9 w-full rounded-lg border border-border bg-surface px-2.5 text-[12.5px] text-foreground"
                disabled={labels.length === 0}
              >
                {labels.length === 0 ? (
                  <option value="">还没有已确认标签</option>
                ) : (
                  labels.map((label) => (
                    <option key={label.id} value={label.id}>
                      {label.name}
                    </option>
                  ))
                )}
              </select>
            </div>
            <Button
              variant="outline"
              className="h-9 px-3 text-[12.5px]"
              disabled={anyBusy || labels.length === 0 || bindValue === ''}
              onClick={() =>
                void onAction(
                  {
                    action: 'bind-label',
                    clusterId,
                    labelId: bindValue,
                    note: optionalNote(note),
                  },
                  `bind:${clusterId}`,
                )
              }
            >
              {isBusy('bind') ? <Loader2 className="animate-spin" /> : <Check />}
              绑定到该簇
            </Button>
            <Button
              variant="outline"
              className="h-9 px-3 text-[12.5px]"
              disabled={anyBusy}
              onClick={() => openManual(null)}
            >
              <Plus />
              手工创建并接受标签
            </Button>
          </div>
          <p className="text-[12px] leading-5 text-muted-foreground">
            也可以直接手工命名，不需要 LLM。多个簇可以绑定同一个标签；同名（忽略首尾空白）会复用已有标签，不会拆成两个。
          </p>
          {editor === 'manual' ? (
            <LabelEditor
              title={currentLabel ? '编辑当前标签并重新绑定' : '手工创建并接受标签'}
              description={
                currentLabel
                  ? '保存会更新整个数据集里的同名标签定义，并把当前簇绑定到它。'
                  : '输入标签名、定义与包含/排除条件；接受后才会成为确认标签。'
              }
              draft={draft}
              onChange={setDraft}
              onSubmit={() => void submitCreate(draft)}
              onCancel={() => setEditor(null)}
              submitLabel={currentLabel ? '保存标签并重新绑定' : '创建并接受标签'}
              busy={isBusy('create')}
              submitDisabled={anyBusy || draft.name.trim().length === 0}
            />
          ) : null}
        </div>

        {view.attempts.length > 0 ? (
          <AttemptHistory attempts={view.attempts} />
        ) : null}
      </section>
    </div>
  );
}

/**
 * 票 06 验收暴露的缺口修复：非噪声簇里的个别成员此前只能在噪声面板处理，
 * 混入无关行的簇无法在界面上显式未归类。这里提供最小可用的成员行级覆写
 * （显式未归类 / 改标到已有标签 / 清除覆写），仍然调用既有的 override-row 动作。
 */
function ClusterMemberOverridePanel({
  run,
  clusterId,
  labels,
  overrides,
  busy,
  onAction,
}: {
  run: RunDetail;
  clusterId: number;
  labels: LabelDefinition[];
  overrides: RowOverride[];
  busy: string | null;
  onAction: (action: ReviewAction, key: string) => Promise<boolean>;
}) {
  const members = useMemo(
    () =>
      run.points
        .filter((point) => point.cluster === clusterId)
        .sort((left, right) => left.lineNumber - right.lineNumber),
    [run.points, clusterId],
  );
  const memberLines = useMemo(() => new Set(members.map((member) => member.lineNumber)), [members]);
  const applied = overrides.filter((override) => memberLines.has(override.lineNumber));
  const labelName = (labelId: string | null): string =>
    labelId === null ? '显式未归类' : (labels.find((label) => label.id === labelId)?.name ?? labelId);
  const [lineChoice, setLineChoice] = useState<number | ''>('');
  const [labelChoice, setLabelChoice] = useState<string>('unclassified');
  const [note, setNote] = useState('');

  useEffect(() => {
    setLineChoice('');
    setLabelChoice('unclassified');
    setNote('');
  }, [clusterId]);

  const chosenLine =
    lineChoice !== '' && memberLines.has(lineChoice) ? lineChoice : (members[0]?.lineNumber ?? '');
  const busyKey = `member-override:${clusterId}:${chosenLine}`;

  return (
    <details className="rounded-xl border border-border-subtle bg-background/45 px-3.5 py-3">
      <summary className="cursor-pointer select-none text-[12.5px] font-semibold text-foreground">
        行级覆写：把本簇个别成员改标或显式未归类（已覆写 {applied.length} 条）
      </summary>
      <p className="mt-1.5 text-[12px] leading-5 text-muted-foreground">
        簇整体接受标签后，混入的无关/边界行可在这里显式未归类（<code>labelId=null</code>，最终标签为空、不会进入训练），或改标到已有标签。行级覆写优先于簇/子组标签，按来源行号保留并写入审计。
      </p>
      {applied.length > 0 ? (
        <ul className="mt-2 space-y-1.5">
          {applied.map((override) => {
            const clearKey = `member-clear:${clusterId}:${override.lineNumber}`;
            return (
              <li
                key={override.lineNumber}
                className="flex flex-wrap items-center gap-2 rounded-lg border border-border-subtle bg-background/60 px-2.5 py-1.5 text-[12px]"
              >
                <span className="font-medium text-foreground">行 {override.lineNumber}</span>
                <Badge tone={override.labelId === null ? 'warning' : 'success'}>
                  {labelName(override.labelId)}
                </Badge>
                {override.note ? (
                  <span className="text-[11.5px] text-muted-foreground">备注：{override.note}</span>
                ) : null}
                <Button
                  variant="ghost"
                  className="ml-auto h-7 px-2 text-[11.5px]"
                  disabled={busy !== null}
                  onClick={() =>
                    void onAction(
                      {
                        action: 'clear-row-override',
                        lineNumber: override.lineNumber,
                        note: '清除成员行级覆写（恢复簇标签或未标注）',
                      },
                      clearKey,
                    )
                  }
                >
                  {busy === clearKey ? <Loader2 className="animate-spin" /> : <X />}
                  清除覆写
                </Button>
              </li>
            );
          })}
        </ul>
      ) : null}
      {members.length === 0 ? (
        <p className="mt-2 text-[12px] text-muted-foreground">这个簇没有成员。</p>
      ) : (
        <div className="mt-2.5 flex flex-wrap items-end gap-2">
          <div className="min-w-[230px] max-w-full">
            <Label htmlFor={`member-line-${clusterId}`} className="text-[11.5px] text-muted-foreground">
              成员行
            </Label>
            <select
              id={`member-line-${clusterId}`}
              value={chosenLine === '' ? '' : String(chosenLine)}
              onChange={(event) =>
                setLineChoice(event.target.value === '' ? '' : Number(event.target.value))
              }
              className="mt-1 h-8 w-full rounded-lg border border-border bg-surface px-2 text-[12px] text-foreground"
            >
              {members.map((member) => (
                <option key={member.lineNumber} value={member.lineNumber}>
                  行 {member.lineNumber} · {member.preview.slice(0, 42)}
                </option>
              ))}
            </select>
          </div>
          <div className="min-w-[180px]">
            <Label htmlFor={`member-label-${clusterId}`} className="text-[11.5px] text-muted-foreground">
              改为
            </Label>
            <select
              id={`member-label-${clusterId}`}
              value={labelChoice}
              onChange={(event) => setLabelChoice(event.target.value)}
              className="mt-1 h-8 w-full rounded-lg border border-border bg-surface px-2 text-[12px] text-foreground"
            >
              <option value="unclassified">显式未归类（labelId = null）</option>
              {labels.map((label) => (
                <option key={label.id} value={label.id}>
                  {label.name}
                </option>
              ))}
            </select>
          </div>
          <div className="min-w-[160px] flex-1">
            <Label
              htmlFor={`member-override-note-${clusterId}`}
              className="text-[11.5px] text-muted-foreground"
            >
              原因 / 备注（写入审计）
            </Label>
            <Input
              id={`member-override-note-${clusterId}`}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="例如：无关文本，不进入支付标签训练"
              className="mt-1 h-8 text-[12px]"
            />
          </div>
          <Button
            variant="outline"
            className="h-8 px-2.5 text-[12px]"
            disabled={busy !== null || chosenLine === ''}
            onClick={() =>
              void onAction(
                {
                  action: 'override-row',
                  lineNumber: Number(chosenLine),
                  labelId: labelChoice === 'unclassified' ? null : labelChoice,
                  note: optionalNote(note),
                },
                busyKey,
              )
            }
          >
            {busy === busyKey ? <Loader2 className="animate-spin" /> : <Check />}
            应用行级覆写
          </Button>
        </div>
      )}
    </details>
  );
}

function SampleCard({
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

function SuggestionDraftCard({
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

function AttemptHistory({ attempts }: { attempts: SuggestionAttempt[] }) {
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

function LabelEditor({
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

function OverviewPanel({
  run,
  review,
  onSelectCluster,
}: {
  run: RunDetail;
  review: RunReviewView;
  onSelectCluster: (clusterId: number) => void;
}) {
  const labelById = new Map(review.labels.map((label) => [label.id, label]));
  const clusterViewById = new Map(review.clusters.map((cluster) => [cluster.clusterId, cluster]));
  const labelUsage = new Map<string, number>();
  for (const cluster of review.clusters) {
    if (cluster.labelId) labelUsage.set(cluster.labelId, (labelUsage.get(cluster.labelId) ?? 0) + 1);
  }
  const acceptedClusters = review.clusters.filter((cluster) => cluster.labelId !== null).length;
  const pendingDrafts = review.clusters.filter((cluster) => cluster.activeSuggestionId !== null).length;
  const noiseOverrides = review.noise.filter((row) => row.overridden).length;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-border-subtle bg-background/60 px-3 py-2.5">
          <div className="text-[11.5px] text-muted-foreground">已确认簇</div>
          <div className="mt-0.5 text-[18px] font-semibold tabular-nums text-foreground">
            {acceptedClusters}
            <span className="text-[12px] font-normal text-muted-foreground"> / {review.clusters.length}</span>
          </div>
        </div>
        <div className="rounded-xl border border-border-subtle bg-background/60 px-3 py-2.5">
          <div className="text-[11.5px] text-muted-foreground">待复核建议草稿</div>
          <div className="mt-0.5 text-[18px] font-semibold tabular-nums text-foreground">{pendingDrafts}</div>
        </div>
        <div className="rounded-xl border border-border-subtle bg-background/60 px-3 py-2.5">
          <div className="text-[11.5px] text-muted-foreground">标签体系</div>
          <div className="mt-0.5 text-[18px] font-semibold tabular-nums text-foreground">{review.labels.length}</div>
        </div>
        <div className="rounded-xl border border-border-subtle bg-background/60 px-3 py-2.5">
          <div className="text-[11.5px] text-muted-foreground">噪声人工处理</div>
          <div className="mt-0.5 text-[18px] font-semibold tabular-nums text-foreground">
            {noiseOverrides}
            <span className="text-[12px] font-normal text-muted-foreground"> / {review.noise.length}</span>
          </div>
        </div>
      </div>

      <section>
        <h4 className="text-[13px] font-semibold text-foreground">簇复核进度</h4>
        <p className="mt-0.5 text-[12px] text-muted-foreground">
          点击任意簇进入样本、建议与人工复核；点击上方散点或「簇与噪声」列表也会同步选中。
        </p>
        <ul className="mt-2 grid gap-2 md:grid-cols-2">
          {run.clusters.map((cluster) => {
            const view = clusterViewById.get(cluster.id);
            const label = view?.labelId ? labelById.get(view.labelId) : undefined;
            const draft = view?.activeSuggestionId
              ? view.attempts.find((attempt) => attempt.id === view.activeSuggestionId)
              : undefined;
            return (
              <li key={cluster.id}>
                <button
                  type="button"
                  onClick={() => onSelectCluster(cluster.id)}
                  className="flex w-full items-center gap-2.5 rounded-xl border border-border-subtle bg-background/50 px-3 py-2.5 text-left transition-colors hover:border-primary/35 hover:bg-primary-soft/30"
                >
                  <span
                    className="inline-block size-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: clusterColor(cluster.id) }}
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[12.5px] font-semibold text-foreground">
                        {clusterLabel(cluster.id)}
                      </span>
                      <span className="text-[11.5px] text-muted-foreground">{cluster.size} 条</span>
                      {label ? (
                        <Badge tone="success">已确认：{label.name}</Badge>
                      ) : draft ? (
                        <Badge tone="warning">建议草稿待复核</Badge>
                      ) : (
                        <Badge tone="neutral">未复核</Badge>
                      )}
                    </span>
                    <span className="mt-1 block text-[11.5px] leading-4 text-muted-foreground">
                      {label?.definition
                        ? label.definition
                        : draft?.suggestion
                          ? `草稿建议：${draft.suggestion.name}`
                          : '还没有确认标签'}
                    </span>
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="border-t border-border-subtle pt-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-[13px] font-semibold text-foreground">数据集标签体系</h4>
          <span className="text-[11.5px] text-muted-foreground">
            按名称唯一，多个簇可共用同一标签
          </span>
        </div>
        {review.labels.length === 0 ? (
          <p className="mt-1.5 text-[12px] leading-5 text-muted-foreground">
            还没有确认标签。选择一个簇，接受可用的 LLM 建议或手工命名后，标签会出现在这里。
          </p>
        ) : (
          <ul className="mt-2 grid gap-2.5 md:grid-cols-2">
            {review.labels.map((label) => (
              <li key={label.id} className="rounded-xl border border-border-subtle bg-background/50 p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Tag className="size-3.5 text-primary" />
                  <span className="text-[13px] font-semibold text-foreground">{label.name}</span>
                  <Badge tone="neutral">本运行 {labelUsage.get(label.id) ?? 0} 个簇</Badge>
                  <span className="ml-auto text-[11px] text-muted-foreground">
                    更新于 {formatDateTime(label.updatedAt)}
                  </span>
                </div>
                <p className="mt-1.5 text-[12px] leading-5 text-foreground/90">
                  {label.definition.length > 0 ? label.definition : '（未填写定义）'}
                </p>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  <ConditionList title="包含条件" items={label.includeWhen} />
                  <ConditionList title="排除条件" items={label.excludeWhen} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="border-t border-border-subtle pt-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-[13px] font-semibold text-foreground">噪声（不是标签）</h4>
            <p className="mt-0.5 text-[12px] leading-5 text-muted-foreground">
              本次运行有 {review.noise.length} 条噪声；噪声不会自动获得标签，可逐条显式归入已有标签或标为未归类。
              {noiseOverrides > 0 ? ` 已人工处理 ${noiseOverrides} 条。` : ''}
            </p>
          </div>
          <Button
            variant="outline"
            className="h-8 px-2.5 text-[12px]"
            onClick={() => onSelectCluster(-1)}
          >
            处理噪声
            <ChevronRight />
          </Button>
        </div>
      </section>
    </div>
  );
}

function NoiseReviewPanel({
  review,
  busy,
  actionError,
  onAction,
}: {
  review: RunReviewView;
  busy: string | null;
  actionError: string | null;
  onAction: (action: ReviewAction, key: string) => Promise<boolean>;
}) {
  const [note, setNote] = useState('');
  const [choiceByLine, setChoiceByLine] = useState<Record<number, string>>({});
  const labels = review.labels;
  const overriddenCount = review.noise.filter((row) => row.overridden).length;
  const assignedCount = review.noise.filter((row) => row.overridden && row.effectiveLabelId).length;
  const unclassifiedCount = overriddenCount - assignedCount;

  useEffect(() => {
    setChoiceByLine({});
    setNote('');
  }, [review.runId]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className="inline-block size-2.5 rounded-full"
            style={{ backgroundColor: clusterColor(-1) }}
            aria-hidden="true"
          />
          <h3 className="text-[14px] font-semibold text-foreground">噪声（-1）</h3>
          <Badge tone="neutral">{review.noise.length} 条</Badge>
          {overriddenCount > 0 ? (
            <Badge tone="success">
              已人工处理 {overriddenCount} 条（归类 {assignedCount} · 未归类 {unclassifiedCount}）
            </Badge>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Label htmlFor="noise-review-note" className="text-[12px] text-muted-foreground">
            复核备注（可选）
          </Label>
          <Input
            id="noise-review-note"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="原因 / 备注，会写入审计记录"
            className="h-8 w-64 max-w-full text-[12.5px]"
          />
        </div>
      </div>
      <p className="text-[12px] leading-5 text-muted-foreground">
        HDBSCAN 噪声不是标签、也不是失败。噪声不会自动获得簇标签；下面的操作是显式行级覆写，会写入审计，并且在同一个快照的后续运行里按行身份保留。
      </p>
      {actionError ? <Alert tone="danger">{actionError}</Alert> : null}
      {labels.length === 0 ? (
        <Alert tone="info">
          标签体系里还没有任何标签。请先到「概览」选择一个簇，接受建议或手工命名一个标签，再回来归类噪声。
        </Alert>
      ) : null}
      {review.noise.length === 0 ? (
        <p className="rounded-xl border border-border-subtle bg-background/50 p-4 text-[12.5px] text-muted-foreground">
          本次运行没有噪声记录。
        </p>
      ) : (
        <ul className="max-h-[560px] space-y-2 overflow-auto pr-1">
          {review.noise.map((row) => {
            const chosen =
              choiceByLine[row.lineNumber] ??
              row.effectiveLabelId ??
              labels[0]?.id ??
              '';
            const assignKey = `noise-assign:${row.lineNumber}`;
            const unclassKey = `noise-unclass:${row.lineNumber}`;
            const clearKey = `noise-clear:${row.lineNumber}`;
            return (
              <li
                key={row.lineNumber}
                className="rounded-xl border border-border-subtle bg-background/50 p-3"
              >
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[12px] font-semibold text-foreground">行 {row.lineNumber}</span>
                  <span className="text-[11px] text-muted-foreground tabular-nums">
                    成员强度 {formatProbability(row.probability)}
                  </span>
                  {row.overridden ? (
                    row.effectiveLabelId ? (
                      <Badge tone="success">已覆写：{row.effectiveLabelName ?? '未知标签'}</Badge>
                    ) : (
                      <Badge tone="warning">显式未归类</Badge>
                    )
                  ) : (
                    <Badge tone="neutral">未标注噪声</Badge>
                  )}
                </div>
                <p className="mt-1 break-words text-[12px] leading-5 text-foreground/90">{row.preview}</p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <select
                    aria-label={`行 ${row.lineNumber} 的标签`}
                    value={chosen}
                    onChange={(event) =>
                      setChoiceByLine((previous) => ({
                        ...previous,
                        [row.lineNumber]: event.target.value,
                      }))
                    }
                    disabled={labels.length === 0}
                    className="h-8 min-w-[180px] max-w-full rounded-lg border border-border bg-surface px-2 text-[12.5px] text-foreground"
                  >
                    {labels.length === 0 ? <option value="">没有可选标签</option> : null}
                    {labels.map((label) => (
                      <option key={label.id} value={label.id}>
                        {label.name}
                      </option>
                    ))}
                  </select>
                  <Button
                    variant="outline"
                    className="h-8 px-2.5 text-[12px]"
                    disabled={busy !== null || chosen === ''}
                    onClick={() =>
                      void onAction(
                        {
                          action: 'override-row',
                          lineNumber: row.lineNumber,
                          labelId: chosen,
                          note: optionalNote(note),
                        },
                        assignKey,
                      )
                    }
                  >
                    {busy === assignKey ? <Loader2 className="animate-spin" /> : <Check />}
                    归入所选标签
                  </Button>
                  <Button
                    variant="ghost"
                    className="h-8 px-2.5 text-[12px]"
                    disabled={busy !== null}
                    onClick={() =>
                      void onAction(
                        {
                          action: 'override-row',
                          lineNumber: row.lineNumber,
                          labelId: null,
                          note: optionalNote(note),
                        },
                        unclassKey,
                      )
                    }
                  >
                    {busy === unclassKey ? <Loader2 className="animate-spin" /> : <CircleDashed />}
                    标为未归类
                  </Button>
                  {row.overridden ? (
                    <Button
                      variant="ghost"
                      className="h-8 px-2.5 text-[12px]"
                      disabled={busy !== null}
                      onClick={() =>
                        void onAction(
                          {
                            action: 'clear-row-override',
                            lineNumber: row.lineNumber,
                            note: optionalNote(note),
                          },
                          clearKey,
                        )
                      }
                    >
                      {busy === clearKey ? <Loader2 className="animate-spin" /> : <X />}
                      恢复噪声默认
                    </Button>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

const CONFLICT_KIND_LABELS: Record<string, string> = {
  'cluster-mixed': '未拆分簇混入两侧锚点',
  'subgroup-mixed': '同一子组混入两侧锚点',
  'row-contradiction': '行覆写与所属组标签矛盾',
  'anchor-mismatch': '锚点标签失配',
};

const RESOLUTION_HINTS: Record<string, string> = {
  'split-cluster': '在对应簇里用两侧锚点作种子拆分',
  'override-row': '用行级覆写改回/改标该行',
  'rebind-cluster': '在对应簇重新绑定正确标签',
  'remove-pair': '撤回保护对',
};

/** 票 04：不可合并保护对、锚点与共享硬冲突检查。发布前阻断也读取同一份校验结果。 */
function ProtectionPanel({
  review,
  busy,
  actionError,
  onAction,
}: {
  review: RunReviewView;
  busy: string | null;
  actionError: string | null;
  onAction: (action: ReviewAction, key: string) => Promise<boolean>;
}) {
  const protection: ProtectionReport | null = review.protection;
  const labels = review.labels;
  const suggestions = protection?.anchorSuggestions ?? [];
  const [editingPairId, setEditingPairId] = useState<string | null>(null);
  const [labelA, setLabelA] = useState('');
  const [labelB, setLabelB] = useState('');
  const [anchorsA, setAnchorsA] = useState<number[]>([]);
  const [anchorsB, setAnchorsB] = useState<number[]>([]);
  const [customA, setCustomA] = useState('');
  const [customB, setCustomB] = useState('');
  const [note, setNote] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  const guessedA = labels.find((label) => label.id === labelA)?.id ?? labels[0]?.id ?? '';
  const guessedB =
    labels.find((label) => label.id === labelB && label.id !== guessedA)?.id ??
    labels.find((label) => label.id !== guessedA)?.id ??
    '';

  // 默认选中两个标签并从「已确认行」建议里各取一个锚点；用户可以更换。
  useEffect(() => {
    if (editingPairId) return;
    if (guessedA && !labelA) {
      setLabelA(guessedA);
      setAnchorsA((suggestions.find((item) => item.labelId === guessedA)?.lineNumbers ?? []).slice(0, 1));
    }
    if (guessedB && !labelB) {
      setLabelB(guessedB);
      setAnchorsB((suggestions.find((item) => item.labelId === guessedB)?.lineNumbers ?? []).slice(0, 1));
    }
  }, [editingPairId, guessedA, guessedB, labelA, labelB, suggestions]);

  // 正在编辑的保护对被撤回/删除后，回到新建表单。
  useEffect(() => {
    if (editingPairId && protection && !protection.pairs.some((pair) => pair.id === editingPairId)) {
      setEditingPairId(null);
      setNote('');
    }
  }, [editingPairId, protection]);

  function suggestionLines(labelId: string): number[] {
    return suggestions.find((item) => item.labelId === labelId)?.lineNumbers ?? [];
  }

  function changeLabel(side: 'a' | 'b', labelId: string) {
    setLocalError(null);
    const hinted = suggestionLines(labelId).slice(0, 1);
    if (side === 'a') {
      setLabelA(labelId);
      setAnchorsA(hinted);
    } else {
      setLabelB(labelId);
      setAnchorsB(hinted);
    }
  }

  function toggleAnchor(side: 'a' | 'b', lineNumber: number) {
    setLocalError(null);
    if (side === 'a') {
      setAnchorsA((current) =>
        current.includes(lineNumber)
          ? current.filter((line) => line !== lineNumber)
          : [...current, lineNumber],
      );
    } else {
      setAnchorsB((current) =>
        current.includes(lineNumber)
          ? current.filter((line) => line !== lineNumber)
          : [...current, lineNumber],
      );
    }
  }

  function addCustomAnchor(side: 'a' | 'b') {
    const raw = side === 'a' ? customA : customB;
    const lineNumber = Number(raw.trim());
    if (!Number.isInteger(lineNumber) || lineNumber <= 0) {
      setLocalError('请输入正整数来源行号作为锚点。');
      return;
    }
    setLocalError(null);
    if (side === 'a') {
      setAnchorsA((current) => (current.includes(lineNumber) ? current : [...current, lineNumber]));
      setCustomA('');
    } else {
      setAnchorsB((current) => (current.includes(lineNumber) ? current : [...current, lineNumber]));
      setCustomB('');
    }
  }

  function editPair(pair: ProtectedPairView) {
    setEditingPairId(pair.id);
    setLabelA(pair.sides[0].labelId);
    setLabelB(pair.sides[1].labelId);
    setAnchorsA([...pair.sides[0].anchors]);
    setAnchorsB([...pair.sides[1].anchors]);
    setNote(pair.note ?? '');
    setLocalError(null);
  }

  function resetForm() {
    setEditingPairId(null);
    setNote('');
    setLocalError(null);
  }

  async function submitPair() {
    setLocalError(null);
    if (!labelA || !labelB) {
      setLocalError('请选择两个不同的标签后再建立保护对。');
      return;
    }
    if (labelA === labelB) {
      setLocalError('保护对两侧必须是不同的标签。');
      return;
    }
    if (anchorsA.length === 0 || anchorsB.length === 0) {
      setLocalError('两侧各至少需要 1 个锚点：锚点必须是该标签在当前运行里已确认的行。');
      return;
    }
    const sides = [
      { labelId: labelA, anchors: anchorsA },
      { labelId: labelB, anchors: anchorsB },
    ] as [{ labelId: string; anchors: number[] }, { labelId: string; anchors: number[] }];
    const ok = await onAction(
      editingPairId
        ? {
            action: 'update-protected-pair',
            pairId: editingPairId,
            sides,
            note: optionalNote(note),
          }
        : { action: 'create-protected-pair', sides, note: optionalNote(note) },
      editingPairId ? `pair-update:${editingPairId}` : 'pair-create',
    );
    if (ok) {
      setEditingPairId(null);
      setNote('');
    }
  }

  const duplicatePair = Boolean(
    !editingPairId &&
      labelA &&
      labelB &&
      labelA !== labelB &&
      protection?.pairs.some(
        (pair) =>
          (pair.sides[0].labelId === labelA && pair.sides[1].labelId === labelB) ||
          (pair.sides[0].labelId === labelB && pair.sides[1].labelId === labelA),
      ),
  );

  function anchorPicker(side: 'a' | 'b', labelId: string) {
    const suggested = suggestionLines(labelId);
    const selected = side === 'a' ? anchorsA : anchorsB;
    const extras = selected.filter((line) => !suggested.includes(line));
    return (
      <div className="space-y-1.5">
        <div className="text-[11.5px] text-muted-foreground">
          锚点（已确认属于「{labelNameOf(labels, labelId)}」的行，可多选/更换）
        </div>
        {suggested.length === 0 ? (
          <p className="text-[11.5px] leading-5 text-warning">
            该标签还没有已确认行，不能设为锚点。请先给簇/行确认这个标签，或换一个已确认的标签。
          </p>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {suggested.map((lineNumber) => (
              <button
                key={lineNumber}
                type="button"
                onClick={() => toggleAnchor(side, lineNumber)}
                aria-pressed={selected.includes(lineNumber)}
                className={cn(
                  'rounded-md border px-1.5 py-0.5 text-[11.5px] tabular-nums transition-colors',
                  selected.includes(lineNumber)
                    ? 'border-primary/50 bg-primary-soft text-primary'
                    : 'border-border-subtle bg-background text-muted-foreground hover:text-foreground',
                )}
              >
                行 {lineNumber}
              </button>
            ))}
          </div>
        )}
        {extras.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {extras.map((lineNumber) => (
              <button
                key={lineNumber}
                type="button"
                onClick={() => toggleAnchor(side, lineNumber)}
                className="rounded-md border border-primary/40 bg-primary-soft px-1.5 py-0.5 text-[11.5px] tabular-nums text-primary"
                title="点击移除"
              >
                行 {lineNumber} ×
              </button>
            ))}
          </div>
        ) : null}
        <div className="flex items-center gap-1.5">
          <Input
            aria-label={side === 'a' ? '添加其他已确认锚点行 A' : '添加其他已确认锚点行 B'}
            value={side === 'a' ? customA : customB}
            onChange={(event) =>
              side === 'a' ? setCustomA(event.target.value) : setCustomB(event.target.value)
            }
            placeholder="其他已确认行号"
            className="h-7 w-32 text-[12px]"
          />
          <Button
            variant="ghost"
            className="h-7 px-2 text-[11.5px]"
            onClick={() => addCustomAnchor(side)}
            disabled={busy !== null}
          >
            添加锚点行
          </Button>
        </div>
      </div>
    );
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle>不可合并保护对与发布阻断</CardTitle>
            <CardDescription>
              把两个已确认的不同标签声明为不可合并，并各附至少一个已确认锚点。任一未拆分簇、复核子组同时混入两侧锚点，
              锚点标签失配，或行覆写与所属组标签落在保护对两边，都会阻断发布；拆分、改标或撤回保护后才解除。
            </CardDescription>
          </div>
          {protection ? (
            protection.blocking ? (
              <Badge tone="danger">阻断冲突 {protection.conflicts.length}</Badge>
            ) : protection.pairs.length > 0 ? (
              <Badge tone="success">保护约束已生效</Badge>
            ) : (
              <Badge tone="neutral">尚未设置保护对</Badge>
            )
          ) : null}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {protection && protection.blocking ? (
          <Alert tone="danger" title={`有 ${protection.conflicts.length} 个阻断冲突，未解决前不能发布预测版本`}>
            <ul className="mt-1 space-y-2">
              {protection.conflicts.map((conflict) => (
                <li
                  key={conflict.id}
                  className="rounded-lg border border-danger/25 bg-background/70 px-3 py-2"
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge tone="danger">
                      {CONFLICT_KIND_LABELS[conflict.kind] ?? conflict.kind}
                    </Badge>
                    {conflict.clusterId !== null ? (
                      <span className="text-[11.5px] text-muted-foreground">
                        簇 {conflict.clusterId}
                      </span>
                    ) : null}
                    {conflict.subgroupId ? (
                      <span className="text-[11.5px] text-muted-foreground">
                        子组 {conflict.subgroupId.slice(0, 14)}…
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-1 text-[12px] leading-5 text-foreground/95">{conflict.message}</p>
                  <p className="mt-0.5 text-[11.5px] leading-5 text-muted-foreground">
                    具体行：{conflict.lineNumbers.join(', ')}。解决入口：
                    {conflict.resolutions
                      .map((resolution) => RESOLUTION_HINTS[resolution] ?? resolution)
                      .join(' / ')}
                    。
                  </p>
                </li>
              ))}
            </ul>
          </Alert>
        ) : protection && protection.pairs.length > 0 ? (
          <Alert tone="success">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="size-4" />
              保护约束已生效：{protection.pairs.length} 个保护对当前没有冲突（已确认{' '}
              {protection.confirmedLabelCount} 个标签 / {protection.confirmedRowCount} 行）。
            </span>
          </Alert>
        ) : (
          <Alert tone="info" title="还没有受保护标签对">
            冲突检查需要先建立保护对。至少两个已确认标签后，可在下方选择标签并各选至少一个已确认锚点。
          </Alert>
        )}
        {actionError ? <Alert tone="danger">{actionError}</Alert> : null}
        {localError ? <Alert tone="danger">{localError}</Alert> : null}

        {protection && protection.pairs.length > 0 ? (
          <ul className="space-y-2">
            {protection.pairs.map((pair) => (
              <li
                key={pair.id}
                className="rounded-xl border border-border-subtle bg-background/50 p-3"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-foreground">
                    <ShieldAlert className="size-3.5 text-primary" />「{pair.sides[0].labelName}」×「
                    {pair.sides[1].labelName}」
                  </span>
                  <Badge tone={pair.conflictIds.length > 0 ? 'danger' : 'success'}>
                    {pair.conflictIds.length > 0
                      ? `${pair.conflictIds.length} 个冲突`
                      : '无冲突'}
                  </Badge>
                  <span className="ml-auto flex flex-wrap gap-1.5">
                    <Button
                      variant="outline"
                      className="h-7 px-2 text-[11.5px]"
                      onClick={() => editPair(pair)}
                      disabled={busy !== null}
                    >
                      更换锚点
                    </Button>
                    <Button
                      variant="ghost"
                      className="h-7 px-2 text-[11.5px]"
                      onClick={() =>
                        void onAction(
                          {
                            action: 'remove-protected-pair',
                            pairId: pair.id,
                            note: optionalNote(note),
                          },
                          `pair-remove:${pair.id}`,
                        )
                      }
                      disabled={busy !== null}
                    >
                      撤回保护
                    </Button>
                  </span>
                </div>
                <p className="mt-1 text-[11.5px] leading-5 text-muted-foreground">
                  锚点：「{pair.sides[0].labelName}」行 {pair.sides[0].anchors.join(', ')} ·「
                  {pair.sides[1].labelName}」行 {pair.sides[1].anchors.join(', ')}
                  {pair.note ? ` · 备注：${pair.note}` : ''}
                </p>
              </li>
            ))}
          </ul>
        ) : null}

        <div className="rounded-xl border border-border-subtle bg-background/50 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-[13px] font-semibold text-foreground">
              {editingPairId ? '更换保护对锚点' : '建立保护对'}
            </h4>
            {editingPairId ? (
              <Button variant="ghost" className="h-7 px-2 text-[11.5px]" onClick={resetForm}>
                取消编辑
              </Button>
            ) : null}
          </div>
          {labels.length < 2 ? (
            <p className="mt-1.5 text-[12px] leading-5 text-muted-foreground">
              至少需要两个已确认标签才能建立保护对。请先复核不同簇并接受/手工确认标签，或确认行级覆写。
            </p>
          ) : (
            <>
              <div className="mt-2.5 grid gap-3 md:grid-cols-2">
                <div className="space-y-2">
                  <div className="text-[11.5px] font-medium text-muted-foreground">标签 A</div>
                  <select
                    aria-label="保护对标签 A"
                    value={guessedA}
                    onChange={(event) => changeLabel('a', event.target.value)}
                    className="h-8 w-full rounded-lg border border-border bg-surface px-2 text-[12.5px] text-foreground"
                  >
                    {labels.map((label) => (
                      <option key={label.id} value={label.id}>
                        {label.name}
                      </option>
                    ))}
                  </select>
                  {guessedA ? anchorPicker('a', guessedA) : null}
                </div>
                <div className="space-y-2">
                  <div className="text-[11.5px] font-medium text-muted-foreground">标签 B</div>
                  <select
                    aria-label="保护对标签 B"
                    value={guessedB}
                    onChange={(event) => changeLabel('b', event.target.value)}
                    className="h-8 w-full rounded-lg border border-border bg-surface px-2 text-[12.5px] text-foreground"
                  >
                    {labels.map((label) => (
                      <option key={label.id} value={label.id}>
                        {label.name}
                      </option>
                    ))}
                  </select>
                  {guessedB ? anchorPicker('b', guessedB) : null}
                </div>
              </div>
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <Input
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  placeholder="备注（可选），写入审计"
                  className="h-8 w-64 max-w-full text-[12.5px]"
                />
                <Button
                  className="h-8 px-2.5 text-[12.5px]"
                  onClick={() => void submitPair()}
                  disabled={busy !== null || duplicatePair}
                >
                  {editingPairId ? '保存锚点' : '建立保护对'}
                </Button>
                {duplicatePair ? (
                  <span className="text-[11.5px] text-muted-foreground">
                    这两个标签已有保护对；可点击上方「更换锚点」。
                  </span>
                ) : null}
              </div>
            </>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function AuditTrail({ events }: { events: AuditEvent[] }) {
  return (
    <details className="rounded-[14px] border border-border bg-surface">
      <summary className="cursor-pointer select-none px-5 py-4 text-[14px] font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40">
        审计记录（本快照共 {events.length} 条）
      </summary>
      <div className="border-t border-border-subtle px-5 py-3">
        {events.length === 0 ? (
          <p className="text-[12.5px] text-muted-foreground">还没有审计记录。</p>
        ) : (
          <ul className="max-h-[420px] space-y-2 overflow-auto pr-1">
            {events.map((event) => (
              <li key={event.id} className="rounded-lg border border-border-subtle bg-background/50 px-3 py-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge tone={auditTone(event.action)}>{AUDIT_ACTION_LABELS[event.action]}</Badge>
                  <span className="text-[11px] text-muted-foreground tabular-nums">
                    {formatDateTime(event.at)}
                  </span>
                  {event.clusterId !== null ? (
                    <span className="text-[11px] text-muted-foreground">簇 {event.clusterId}</span>
                  ) : null}
                  {event.lineNumber !== null ? (
                    <span className="text-[11px] text-muted-foreground">行 {event.lineNumber}</span>
                  ) : null}
                </div>
                <p className="mt-1 text-[12px] leading-5 text-foreground/90">{event.summary}</p>
                {event.note ? (
                  <p className="mt-0.5 text-[11.5px] leading-5 text-muted-foreground">备注：{event.note}</p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>
    </details>
  );
}

/** /runs/[id] 的完整复核区：与运行详情的 selectedCluster 共享选中态。 */
export function RunReview({
  run,
  selectedCluster,
  onSelectCluster,
}: {
  run: RunDetail;
  selectedCluster: number | null;
  onSelectCluster: (clusterId: number | null) => void;
}) {
  const enabled = run.status === 'completed';
  const { data: review, error, isLoading, mutate } = useRunReview(run.id, enabled);
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    setActionError(null);
  }, [run.id, selectedCluster]);

  async function perform(action: ReviewAction, key: string): Promise<boolean> {
    setBusy(key);
    setActionError(null);
    try {
      const next = await apiApplyReviewAction(run.id, action);
      await mutate(next, { revalidate: false });
      // 标签/覆写/保护变化会影响导出摘要：复核动作成功后让运行页底部的导出卡片自动刷新。
      void revalidateExportSummary(run.id);
      return true;
    } catch (caught) {
      setActionError(caught instanceof Error ? caught.message : '操作失败，请稍后再试。');
      return false;
    } finally {
      setBusy(null);
    }
  }

  if (!enabled) return null;

  const selectedIsCluster =
    selectedCluster !== null &&
    selectedCluster >= 0 &&
    review?.clusters.some((cluster) => cluster.clusterId === selectedCluster) === true;
  const effectiveSelected =
    selectedCluster === -1 || selectedIsCluster ? selectedCluster : null;

  const acceptedClusters = review
    ? review.clusters.filter((cluster) => cluster.labelId !== null).length
    : 0;

  return (
    <section aria-labelledby="run-review-title" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 id="run-review-title" className="text-[16px] font-semibold tracking-[-0.01em] text-foreground">
            抽样与标签复核
          </h2>
          <p className="mt-1 text-[12.5px] leading-5 text-muted-foreground">
            每簇最多 10 条样本会发给可选的 LLM 作为命名参考；建议只是草稿，只有人工接受/编辑/手工命名才成为确认标签。噪声在这里单独处理。
          </p>
        </div>
        {review ? (
          <div className="flex flex-wrap items-center gap-1.5 text-[11.5px] text-muted-foreground">
            <Badge tone="outline">已确认 {acceptedClusters} / {review.clusters.length} 个簇</Badge>
            <Badge tone="outline">{review.labels.length} 个标签</Badge>
            <Badge tone="outline">审计 {review.audit.length} 条</Badge>
          </div>
        ) : null}
      </div>

      {!review && isLoading ? (
        <Card aria-hidden="true">
          <div className="space-y-3 p-5">
            <div className="h-5 w-48 animate-pulse rounded bg-border-subtle" />
            <div className="h-10 animate-pulse rounded-xl bg-background" />
            <div className="h-48 animate-pulse rounded-xl bg-background" />
          </div>
        </Card>
      ) : null}

      {!review && error ? (
        <Alert tone="danger" title="加载复核状态失败">
          {error instanceof Error ? error.message : '无法读取复核状态。'}
          <div className="mt-2">
            <Button variant="outline" onClick={() => void mutate()}>
              <RefreshCw />
              重试
            </Button>
          </div>
        </Alert>
      ) : null}

      {review ? (
        <>
          <Card>
            <CardHeader>
              <div>
                <CardTitle>标签复核工作区</CardTitle>
                <CardDescription>
                  点击簇切换；样本修改会立即持久化，LLM 建议与人工接受全部留痕。
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div role="tablist" aria-label="选择复核对象" className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  role="tab"
                  aria-selected={effectiveSelected === null}
                  onClick={() => onSelectCluster(null)}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[12px] transition-colors',
                    effectiveSelected === null
                      ? 'border-primary/40 bg-primary-soft text-primary'
                      : 'border-border-subtle bg-background/50 text-muted-foreground hover:text-foreground',
                  )}
                >
                  <Info className="size-3.5" />
                  概览
                </button>
                {run.clusters.map((cluster) => {
                  const view = review.clusters.find((item) => item.clusterId === cluster.id);
                  const label = view?.labelId
                    ? review.labels.find((item) => item.id === view.labelId)
                    : undefined;
                  const hasDraft = Boolean(view?.activeSuggestionId);
                  return (
                    <button
                      key={cluster.id}
                      type="button"
                      role="tab"
                      aria-selected={effectiveSelected === cluster.id}
                      onClick={() => onSelectCluster(cluster.id)}
                      className={cn(
                        'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[12px] transition-colors',
                        effectiveSelected === cluster.id
                          ? 'border-primary/40 bg-primary-soft text-primary'
                          : 'border-border-subtle bg-background/50 text-muted-foreground hover:text-foreground',
                      )}
                    >
                      <span
                        className="inline-block size-2 rounded-full"
                        style={{ backgroundColor: clusterColor(cluster.id) }}
                        aria-hidden="true"
                      />
                      {clusterLabel(cluster.id)}
                      {label ? (
                        <span className="max-w-[140px] truncate text-success">· {label.name}</span>
                      ) : hasDraft ? (
                        <span className="text-warning">· 草稿</span>
                      ) : (
                        <span className="text-muted-foreground">· 未复核</span>
                      )}
                    </button>
                  );
                })}
                <button
                  type="button"
                  role="tab"
                  aria-selected={effectiveSelected === -1}
                  onClick={() => onSelectCluster(-1)}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[12px] transition-colors',
                    effectiveSelected === -1
                      ? 'border-primary/40 bg-primary-soft text-primary'
                      : 'border-border-subtle bg-background/50 text-muted-foreground hover:text-foreground',
                  )}
                >
                  <span
                    className="inline-block size-2 rounded-full"
                    style={{ backgroundColor: clusterColor(-1) }}
                    aria-hidden="true"
                  />
                  噪声（{review.noise.length}）
                </button>
              </div>

              {effectiveSelected === null ? (
                <OverviewPanel
                  run={run}
                  review={review}
                  onSelectCluster={(clusterId) => onSelectCluster(clusterId)}
                />
              ) : effectiveSelected === -1 ? (
                <NoiseReviewPanel
                  review={review}
                  busy={busy}
                  actionError={actionError}
                  onAction={perform}
                />
              ) : (
                (() => {
                  const view = review.clusters.find(
                    (cluster) => cluster.clusterId === effectiveSelected,
                  );
                  if (!view) {
                    return (
                      <p className="text-[12.5px] text-muted-foreground">
                        这个簇已不在当前复核状态中，请重新选择。
                      </p>
                    );
                  }
                  return (
                    <ClusterReviewPanel
                      key={view.clusterId}
                      run={run}
                      view={view}
                      labels={review.labels}
                      subgroups={review.subgroups}
                      overrides={review.overrides}
                      llm={review.llm}
                      busy={busy}
                      actionError={actionError}
                      onAction={perform}
                    />
                  );
                })()
              )}
            </CardContent>
          </Card>
          <ProtectionPanel
            review={review}
            busy={busy}
            actionError={actionError}
            onAction={perform}
          />
          <PredictorPublishPanel runId={run.id} review={review} />
          <AuditTrail events={review.audit} />
        </>
      ) : null}
    </section>
  );
}
