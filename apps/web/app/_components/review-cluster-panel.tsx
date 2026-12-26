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

import {
  ACCEPT_SOURCE_LABELS, EMPTY_DRAFT, HISTORY_ACTION_LABELS, draftFromLabel,
  draftFromSuggestion, optionalNote, splitConditions, toLabelDraft, type DraftFields,
} from './review-shared';
import {
  AttemptHistory, LabelContent, LabelEditor, SampleCard, SuggestionDraftCard,
} from './review-label-parts';
import { SplitPanel } from './review-split-panel';

/** 簇样本、建议与人工复核面板，以及非噪声成员的行级覆写面板。 */
export function ClusterReviewPanel({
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
  const [editor, setEditor] = useState<'suggestion' | 'manual' | 'update' | null>(null);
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

  function openManual() {
    setDraft(EMPTY_DRAFT);
    setEditor('manual');
  }

  function openEditLabel(label: LabelDefinition) {
    setDraft(draftFromLabel(label));
    setEditor('update');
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

  async function submitUpdateLabel() {
    if (!currentLabel) return;
    const ok = await onAction(
      {
        action: 'update-label',
        labelId: currentLabel.id,
        label: toLabelDraft(draft),
        note: optionalNote(note),
      },
      `update-label:${clusterId}`,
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
              onClick={() => openEditLabel(currentLabel)}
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
            同一数据集内按标签 ID 贯穿引用：其他簇、子组、行覆写、保护对与锚点都会跟随同一标签的名称/定义更新，不会拆成新的标签。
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
              onClick={() => openManual()}
            >
              <Plus />
              手工创建并接受标签
            </Button>
          </div>
          <p className="text-[12px] leading-5 text-muted-foreground">
            也可以直接手工命名，不需要 LLM。多个簇可以绑定同一个标签；同名（忽略首尾空白）会复用已有标签，不会拆成两个。
          </p>
          {editor === 'manual' || editor === 'update' ? (
            <LabelEditor
              title={editor === 'update' && currentLabel ? '编辑当前标签（按标签 ID）' : '手工创建并接受标签'}
              description={
                editor === 'update' && currentLabel
                  ? '保存会按当前标签 ID 更新名称/定义/条件；其他簇、子组、行覆写、保护对与锚点仍引用同一个 ID，不会创建新标签。若新名称与另一个已有标签冲突会被拒绝。'
                  : '输入标签名、定义与包含/排除条件；接受后才会成为确认标签。'
              }
              draft={draft}
              onChange={setDraft}
              onSubmit={() => void (editor === 'update' ? submitUpdateLabel() : submitCreate(draft))}
              onCancel={() => setEditor(null)}
              submitLabel={editor === 'update' ? '保存标签修改' : '创建并接受标签'}
              busy={editor === 'update' ? isBusy('update-label') : isBusy('create')}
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
