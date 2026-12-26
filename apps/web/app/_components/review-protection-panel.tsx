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

import { labelNameOf, optionalNote } from './review-shared';

/** 受保护标签对、锚点、阻断/警告分类与发布冲突提示面板。 */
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
export function ProtectionPanel({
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
  const blockingConflicts = protection?.conflicts.filter((conflict) => conflict.severity === 'blocking') ?? [];
  const warningConflicts = protection?.conflicts.filter((conflict) => conflict.severity === 'warning') ?? [];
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
               或锚点标签失配，会阻断发布；拆分、改标或撤回保护后才解除。非锚点的行覆写矛盾会列为警告，但不是额外发布阻断。
            </CardDescription>
          </div>
          {protection ? (
            protection.blocking ? (
              <Badge tone="danger">阻断冲突 {blockingConflicts.length}</Badge>
            ) : warningConflicts.length > 0 ? (
              <Badge tone="warning">已生效 · 警告 {warningConflicts.length}</Badge>
            ) : protection.pairs.length > 0 ? (
              <Badge tone="success">保护约束已生效</Badge>
            ) : (
              <Badge tone="neutral">尚未设置保护对</Badge>
            )
          ) : null}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {blockingConflicts.length > 0 ? (
          <Alert tone="danger" title={`有 ${blockingConflicts.length} 个阻断冲突，未解决前不能发布预测版本`}>
            <ul className="mt-1 space-y-2">
              {blockingConflicts.map((conflict) => (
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
        {warningConflicts.length > 0 ? (
          <Alert tone="warning" title={`有 ${warningConflicts.length} 条行级覆写警告（不阻断发布）`}>
            <ul className="mt-1 space-y-2">
              {warningConflicts.map((conflict) => (
                <li
                  key={conflict.id}
                  className="rounded-lg border border-warning/25 bg-background/70 px-3 py-2"
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge tone="warning">
                      {CONFLICT_KIND_LABELS[conflict.kind] ?? conflict.kind}
                    </Badge>
                    {conflict.clusterId !== null ? (
                      <span className="text-[11.5px] text-muted-foreground">
                        簇 {conflict.clusterId}
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-1 text-[12px] leading-5 text-foreground/95">{conflict.message}</p>
                  <p className="mt-0.5 text-[11.5px] leading-5 text-muted-foreground">
                    具体行：{conflict.lineNumbers.join(', ')}。可这样处理：
                    {conflict.resolutions
                      .map((resolution) => RESOLUTION_HINTS[resolution] ?? resolution)
                      .join(' / ')}
                    。此警告不会单独阻断发布。
                  </p>
                </li>
              ))}
            </ul>
          </Alert>
        ) : null}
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
                  <Badge
                    tone={
                      pair.blockingConflictIds.length > 0
                        ? 'danger'
                        : pair.warningIds.length > 0
                          ? 'warning'
                          : 'success'
                    }
                  >
                    {pair.blockingConflictIds.length > 0
                      ? `${pair.blockingConflictIds.length} 个阻断冲突`
                      : pair.warningIds.length > 0
                        ? `${pair.warningIds.length} 个警告`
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
