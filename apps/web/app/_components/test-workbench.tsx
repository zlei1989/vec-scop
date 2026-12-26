'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  apiPredict,
  apiRecordTestFeedback,
  usePredictor,
  usePredictors,
  useTestRecords,
} from '@vec-scope/base';
import {
  PREDICTION_STATUS_LABELS,
  TEST_HISTORY_FILTERS,
  TEST_HISTORY_FILTER_LABELS,
  TEST_VERDICT_LABELS,
  type PredictionStatus,
  type PredictorDetail,
  type TestFeedback,
  type TestHistoryFilter,
  type TestRecordView,
  type TestVerdict,
} from '@vec-scope/contracts';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  Input,
  Label,
  Textarea,
  buttonVariants,
  cn,
} from '@vec-scope/ui';
import {
  ArrowRight,
  Check,
  FlaskConical,
  History,
  Loader2,
  RefreshCw,
  Send,
  X,
} from 'lucide-react';
import { formatDateTime, formatPercent } from '../_lib/format';

type BadgeTone = 'success' | 'warning' | 'info' | 'danger' | 'neutral' | 'outline' | 'primary';

const STATUS_TONE: Record<PredictionStatus, BadgeTone> = {
  classified: 'success',
  ambiguous: 'warning',
  unknown: 'info',
};

const VERDICT_TONE: Record<TestVerdict, BadgeTone> = {
  correct: 'success',
  'wrong-label': 'danger',
  'new-category': 'danger',
  uncertain: 'warning',
};

const SELECT_CLASS =
  'flex h-9 w-full rounded-lg border border-border bg-surface px-3 py-1 text-sm text-foreground outline-none transition-[border-color,box-shadow] focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/25 disabled:cursor-not-allowed disabled:opacity-60';

function shortId(id: string): string {
  return id.length > 22 ? `${id.slice(0, 22)}…` : id;
}

function collapsePreview(text: string, length = 140): string {
  const collapsed = text.replace(/\s+/g, ' ').trim();
  if (collapsed.length === 0) return '（空文本）';
  return collapsed.length > length ? `${collapsed.slice(0, length - 1)}…` : collapsed;
}

function scoreText(score: number): string {
  return score.toFixed(3);
}

/** 预测版本冻结信息：标签体系/样本覆盖/视角/模型/阈值来源（详情可展开）。 */
function PredictorInfoCard({ predictor }: { predictor: PredictorDetail }) {
  const thresholds = predictor.thresholds;
  const validation = predictor.validation;
  return (
    <Card aria-labelledby="predictor-info-title">
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle id="predictor-info-title">当前预测版本</CardTitle>
            <CardDescription>
              版本 <span className="font-mono" title={predictor.id}>{shortId(predictor.id)}</span> · 发布于{' '}
              {formatDateTime(predictor.createdAt)} · 来源运行{' '}
              <span className="font-mono" title={predictor.runId}>{shortId(predictor.runId)}</span>
            </CardDescription>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Badge tone="outline">{predictor.labelCount} 个标签</Badge>
            <Badge tone="outline">{predictor.trainingRowCount} 条确认训练样本</Badge>
            {thresholds.provisional ? (
              <Badge tone="warning">
                {thresholds.source === 'training-loo-diagnostic'
                  ? '暂定 · 训练内诊断（非独立验证）'
                  : '暂定 · 未校准（默认阈值）'}
              </Badge>
            ) : (
              <Badge tone="success">独立验证已校准</Badge>
            )}
            {predictor.protectedPairs.length > 0 ? (
              <Badge tone="info">{predictor.protectedPairs.length} 对受保护标签</Badge>
            ) : null}
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-3 text-[12.5px]">
        <ul className="flex flex-wrap gap-1.5">
          {predictor.taxonomy.map((label) => (
            <li
              key={label.labelId}
              className="rounded-md border border-border-subtle bg-background/60 px-2 py-1"
              title={label.definition}
            >
              <span className="font-medium">{label.labelName}</span>
              <span className="text-muted-foreground"> · {label.sampleCount} 条确认样本</span>
            </li>
          ))}
        </ul>

        <dl className="grid grid-cols-2 gap-x-5 gap-y-1.5 sm:grid-cols-4">
          <div>
            <dt className="text-muted-foreground">接受阈值</dt>
            <dd className="font-mono">{scoreText(thresholds.acceptThreshold)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">最小间隔</dt>
            <dd className="font-mono">
              {thresholds.minGap === null ? '不适用（只有一个标签）' : scoreText(thresholds.minGap)}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">阈值来源</dt>
            <dd>
              {thresholds.source === 'training-loo-diagnostic'
                ? `训练内留一诊断（非独立验证）${validation.correctTop1Count}/${validation.evaluatedCount} 条 top1 命中`
                : '未校准：使用暂定默认值'}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">分类器</dt>
            <dd className="break-all font-mono">{predictor.classifier.method}</dd>
          </div>
        </dl>
        {thresholds.provisional && thresholds.reason ? (
          <Alert tone="warning" title="暂定版本 · 每次预测都会提示「需人工确认」">
            {thresholds.reason}
          </Alert>
        ) : null}
        <p className="text-[12px] leading-5 text-muted-foreground">
          当前没有样本被排除在拟合之外的独立验证流程。{thresholds.source === 'training-loo-diagnostic'
            ? '这里的数值阈值来自训练内留一拟合诊断：每条样本轮流排除自身后预测自己，但它仍属于训练集，不能当成独立确认结果。'
            : '样本不足或诊断无法区分时使用暂定默认阈值。'}
          {validation.evaluatedCount > 0
            ? `诊断共评估 ${validation.evaluatedCount} 条，top1 命中 ${validation.correctTop1Count} 条${
                validation.accuracy === null ? '' : `（${formatPercent(validation.accuracy)}）`
              }；这不是泛化准确率，也不是概率。`
            : ' 展示的匹配分是余弦相似度，不是概率或正确率。'}
        </p>

        <details className="rounded-lg border border-border-subtle bg-background/50 px-3 py-2">
          <summary className="cursor-pointer text-[12.5px] font-medium text-foreground">
            版本冻结详情（标签定义、文本视角与权重、嵌入模型、证据索引）
          </summary>
          <div className="mt-2 space-y-3">
            <div>
              <div className="font-medium text-foreground">标签定义</div>
              <ul className="mt-1 space-y-1.5">
                {predictor.taxonomy.map((label) => (
                  <li key={label.labelId}>
                    <div>
                      <span className="font-medium">{label.labelName}</span>
                      <span className="text-muted-foreground">（{label.sampleCount} 条）</span>
                    </div>
                    {label.definition ? (
                      <div className="text-muted-foreground">定义：{label.definition}</div>
                    ) : null}
                    {label.includeWhen.length > 0 ? (
                      <div className="text-muted-foreground">包含：{label.includeWhen.join('；')}</div>
                    ) : null}
                    {label.excludeWhen.length > 0 ? (
                      <div className="text-muted-foreground">排除：{label.excludeWhen.join('；')}</div>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <div className="font-medium text-foreground">文本视角（按此顺序拼接、按此权重加权）</div>
              <ul className="mt-1 space-y-1">
                {predictor.views.map((view) => (
                  <li
                    key={view.id}
                    className={cn(
                      view.weight > 0 ? 'text-foreground' : 'text-muted-foreground line-through',
                    )}
                  >
                    {view.name} × {view.weight} · 字段 {view.fields.join(' → ')}
                    {view.weight <= 0 ? '（零权重，不参与预测）' : ''}
                  </li>
                ))}
              </ul>
            </div>
            <p className="text-[11.5px] text-muted-foreground">
              嵌入模型 {predictor.model.id} · {predictor.model.dimension} 维 · {predictor.model.device} /{' '}
              {predictor.model.dtype} · 权重指纹 {predictor.model.weightsSha256.slice(0, 12)}… ·
              每视角最多 {predictor.maxCharsPerView} 字符（{predictor.textRule}）· 合并公式{' '}
              <span className="font-mono">{predictor.vectorFormula}</span>。在线预测不使用 UMAP 坐标或
              HDBSCAN 簇号，也不调用大语言模型。
            </p>
            {predictor.protectedPairs.length > 0 ? (
              <div>
                <div className="font-medium text-foreground">冻结的受保护标签对（用于易混提示）</div>
                <ul className="mt-1 space-y-1">
                  {predictor.protectedPairs.map((pair) => (
                    <li key={pair.pairId}>
                      {pair.sides[0].labelName}（锚点行 {pair.sides[0].anchors.join('、')}） ×{' '}
                      {pair.sides[1].labelName}（锚点行 {pair.sides[1].anchors.join('、')}）
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            <div>
              <div className="font-medium text-foreground">
                冻结证据索引（{predictor.evidenceIndex.length} 条已确认训练记录）
              </div>
              <ul className="mt-1 max-h-60 space-y-1 overflow-y-auto pr-1">
                {predictor.evidenceIndex.map((entry) => (
                  <li key={entry.lineNumber} className="flex gap-2">
                    <span className="w-14 shrink-0 font-mono text-muted-foreground">
                      #{entry.lineNumber}
                    </span>
                    <span className="min-w-0 flex-1">{entry.preview}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </details>
      </CardContent>
    </Card>
  );
}

function HistoryItem({
  record,
  active,
  canUseVersion,
  selectedVersionId,
  onView,
  onUseVersion,
}: {
  record: TestRecordView;
  active: boolean;
  canUseVersion: boolean;
  selectedVersionId: string | null;
  onView: () => void;
  onUseVersion: () => void;
}) {
  const prediction = record.prediction;
  const top = prediction.candidates[0];
  const verdict = record.judgement?.verdict ?? null;
  const judgementTarget =
    record.judgement?.newLabelName ?? record.judgement?.correctedLabelName ?? null;
  const mainText = record.input.views[0]?.text ?? '';
  return (
    <li
      className={cn(
        'rounded-xl border bg-background/50 p-3',
        active ? 'border-primary/40 bg-primary-soft/30' : 'border-border-subtle',
      )}
    >
      <div className="flex flex-wrap items-center gap-1.5 text-[11.5px] text-muted-foreground">
        <span>{formatDateTime(record.createdAt)}</span>
        <span>·</span>
        <span className="font-mono" title={record.predictorId}>
          {shortId(record.predictorId)}
        </span>
        <Badge tone={STATUS_TONE[prediction.status]}>
          {PREDICTION_STATUS_LABELS[prediction.status]}
        </Badge>
        {prediction.provisional ? <Badge tone="warning">暂定</Badge> : null}
        {verdict ? (
          <Badge tone={VERDICT_TONE[verdict]}>
            {TEST_VERDICT_LABELS[verdict]}
            {judgementTarget ? ` → ${judgementTarget}` : ''}
          </Badge>
        ) : (
          <Badge tone="neutral">未判定</Badge>
        )}
        {record.input.truncated ? <Badge tone="warning">已截断</Badge> : null}
      </div>
      <p className="mt-2 break-words text-[12.5px] leading-5 text-foreground">
        {collapsePreview(mainText)}
      </p>
      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-muted-foreground">
        <span>
          主标签：<span className="font-medium text-foreground">{top?.labelName ?? '—'}</span>
          {top ? ` · 匹配分 ${scoreText(top.score)}` : ''}
        </span>
        <span>gap：{prediction.gap === null ? '—' : scoreText(prediction.gap)}</span>
        <span>证据 {prediction.evidence.length} 条</span>
        {record.judgement?.note ? <span>备注：{record.judgement.note}</span> : null}
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        <Button variant="outline" onClick={onView}>
          <History />
          查看结果
        </Button>
        <Button
          variant="ghost"
          onClick={onUseVersion}
          disabled={!canUseVersion || selectedVersionId === record.predictorId}
        >
          {selectedVersionId === record.predictorId ? '正在使用此版本' : '用此版本测试'}
        </Button>
      </div>
    </li>
  );
}

export function TestWorkbench() {
  const {
    data: predictors,
    error: predictorsError,
    isLoading: predictorsLoading,
    mutate: mutatePredictors,
  } = usePredictors();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const {
    data: predictor,
    error: predictorError,
    isLoading: predictorLoading,
    mutate: mutatePredictor,
  } = usePredictor(selectedId);

  // 默认最新版本；?predictor=pred_… 可直达某版本（从发布成功提示/历史记录跳转）
  useEffect(() => {
    if (!predictors || predictors.length === 0) return;
    if (selectedId && predictors.some((item) => item.id === selectedId)) return;
    const requested =
      typeof window !== 'undefined'
        ? new URLSearchParams(window.location.search).get('predictor')
        : null;
    const match = requested ? predictors.find((item) => item.id === requested) : undefined;
    setSelectedId((match ?? predictors[0]!).id);
  }, [predictors, selectedId]);

  const [fieldValues, setFieldValues] = useState<Record<string, string>>({});
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [currentRecord, setCurrentRecord] = useState<TestRecordView | null>(null);

  const [filter, setFilter] = useState<TestHistoryFilter>('all');
  const {
    data: records,
    error: historyError,
    isLoading: historyLoading,
    mutate: mutateHistory,
  } = useTestRecords(filter);

  const [feedbackMode, setFeedbackMode] = useState<'wrong-label' | 'new-category' | null>(null);
  const [feedbackBusy, setFeedbackBusy] = useState(false);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [feedbackNote, setFeedbackNote] = useState('');
  const [feedbackExisting, setFeedbackExisting] = useState('');
  const [feedbackNewName, setFeedbackNewName] = useState('');

  const requiredFields = useMemo(() => {
    if (!predictor) return [];
    const seen = new Map<string, string[]>();
    for (const view of predictor.views) {
      if (view.weight <= 0) continue;
      for (const field of view.fields) {
        const views = seen.get(field) ?? [];
        if (!views.includes(view.name)) views.push(view.name);
        seen.set(field, views);
      }
    }
    return [...seen.entries()].map(([path, views]) => ({ path, views }));
  }, [predictor]);

  function selectPredictor(nextId: string) {
    setSelectedId(nextId);
    setCurrentRecord(null);
    setFeedbackMode(null);
    setFeedbackError(null);
    setFormError(null);
    setFieldErrors({});
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('predictor', nextId);
      window.history.replaceState(null, '', url.toString());
    }
  }

  function resetFeedbackForm() {
    setFeedbackMode(null);
    setFeedbackError(null);
    setFeedbackExisting('');
    setFeedbackNewName('');
  }

  async function submitPrediction() {
    if (!predictor || submitting) return;
    const errors: Record<string, string> = {};
    for (const field of requiredFields) {
      if (!(fieldValues[field.path] ?? '').trim()) errors[field.path] = '请填写此必需字段';
    }
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      setFormError('请填写所有必需字段后再预测；不会用空值或其他模型补位。');
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      const fields = Object.fromEntries(
        requiredFields.map((field) => [field.path, fieldValues[field.path] ?? '']),
      );
      const record = await apiPredict(predictor.id, { fields });
      setCurrentRecord(record);
      resetFeedbackForm();
      setFeedbackNote('');
      await mutateHistory();
    } catch (caught) {
      setFormError(caught instanceof Error ? caught.message : '预测失败，请稍后再试。');
    } finally {
      setSubmitting(false);
    }
  }

  async function sendFeedback(payload: TestFeedback) {
    if (!currentRecord || feedbackBusy) return;
    setFeedbackBusy(true);
    setFeedbackError(null);
    try {
      const result = await apiRecordTestFeedback(currentRecord.id, payload);
      setCurrentRecord(result.record);
      resetFeedbackForm();
      setFeedbackNote('');
      await mutateHistory();
    } catch (caught) {
      setFeedbackError(caught instanceof Error ? caught.message : '保存人工判定失败，请稍后再试。');
    } finally {
      setFeedbackBusy(false);
    }
  }

  async function submitFeedbackForm() {
    const note = feedbackNote.trim();
    if (feedbackMode === 'wrong-label') {
      const newLabelName = feedbackNewName.trim();
      if (!feedbackExisting && !newLabelName) {
        setFeedbackError('请选择一个已有标签或填写新标签名。');
        return;
      }
      await sendFeedback({
        verdict: 'wrong-label',
        ...(feedbackExisting ? { correctedLabelId: feedbackExisting } : {}),
        ...(newLabelName ? { newLabelName } : {}),
        ...(note ? { note } : {}),
      });
      return;
    }
    if (feedbackMode === 'new-category') {
      const newLabelName = feedbackNewName.trim();
      await sendFeedback({
        verdict: 'new-category',
        ...(newLabelName ? { newLabelName } : {}),
        ...(note ? { note } : {}),
      });
    }
  }

  function openRecord(record: TestRecordView) {
    setCurrentRecord(record);
    resetFeedbackForm();
    setFeedbackNote(record.judgement?.note ?? '');
    setFeedbackExisting('');
    setFeedbackNewName('');
  }

  if (predictorsLoading && !predictors) {
    return (
      <Card aria-hidden="true">
        <div className="space-y-3 p-5">
          <div className="h-5 w-48 animate-pulse rounded bg-border-subtle" />
          <div className="h-10 animate-pulse rounded-xl bg-background" />
          <div className="h-56 animate-pulse rounded-xl bg-background" />
        </div>
      </Card>
    );
  }

  if (predictorsError && !predictors) {
    return (
      <Alert tone="danger" title="加载预测版本失败">
        {predictorsError instanceof Error ? predictorsError.message : '无法读取预测版本列表。'}
        <div className="mt-2">
          <Button variant="outline" onClick={() => void mutatePredictors()}>
            <RefreshCw />
            重试
          </Button>
        </div>
      </Alert>
    );
  }

  if (!predictors || predictors.length === 0) {
    return (
      <Card>
        <CardContent className="p-5 sm:p-7">
          <EmptyState
            icon={FlaskConical}
            title="还没有可测试的预测版本"
            description="请先导入数据、完成聚类与人工复核，并在运行详情页复核区底部的「发布预测版本」处发布。发布后可在这里输入自由文本，查看候选标签、匹配依据与不确定状态，并记录人工判定。"
            action={
              <Link href="/runs" className={buttonVariants({ variant: 'outline' })}>
                查看聚类与标签
                <ArrowRight />
              </Link>
            }
            className="border-0 bg-transparent px-4 py-8"
          />
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      <Card>
        <CardContent className="space-y-3 p-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="min-w-0 flex-1">
              <Label htmlFor="predictor-select">预测版本（默认最新；可切换历史版本）</Label>
              <select
                id="predictor-select"
                className={cn(SELECT_CLASS, 'mt-1.5')}
                value={selectedId ?? ''}
                onChange={(event) => selectPredictor(event.target.value)}
              >
                {predictors.map((item, index) => (
                  <option key={item.id} value={item.id}>
                    {index === 0 ? '最新 · ' : ''}
                    {formatDateTime(item.createdAt)} · {item.id} · {item.labelCount} 个标签 /{' '}
                    {item.trainingRowCount} 条样本{item.provisional ? ' · 暂定' : ''}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-[11.5px] leading-5 text-muted-foreground">
                每个版本冻结独立的标签、样本向量与阈值。发布新版本或记录反馈都不会改写旧版本与旧测试记录。
              </p>
            </div>
            <Button variant="outline" onClick={() => void mutatePredictors()}>
              <RefreshCw />
              刷新版本列表
            </Button>
          </div>
        </CardContent>
      </Card>

      {predictorError ? (
        <Alert tone="danger" title="加载预测版本详情失败">
          {predictorError instanceof Error ? predictorError.message : '无法读取所选版本。'}
          <div className="mt-2">
            <Button variant="outline" onClick={() => void mutatePredictor()}>
              <RefreshCw />
              重试
            </Button>
          </div>
        </Alert>
      ) : null}

      {predictorLoading && !predictor ? (
        <Card aria-hidden="true">
          <div className="space-y-3 p-5">
            <div className="h-5 w-48 animate-pulse rounded bg-border-subtle" />
            <div className="h-24 animate-pulse rounded-xl bg-background" />
          </div>
        </Card>
      ) : null}

      {predictor ? (
        <>
          <PredictorInfoCard predictor={predictor} />

          <Card aria-labelledby="free-input-title">
            <CardHeader>
              <div>
                <CardTitle id="free-input-title">自由输入测试</CardTitle>
                <CardDescription>
                  主输入框对应冻结视角的第一个字段；其余必需字段按该版本动态呈现。提交时使用与训练相同的文本构造
                  （fields-newline-join-v1）、同一本地 Qwen 嵌入模型与同一加权合并公式；不会用空值或其他模型补位。
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              <form
                className="space-y-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  void submitPrediction();
                }}
                noValidate
              >
                {requiredFields.map((field, index) =>
                  index === 0 ? (
                    <div key={field.path} className="space-y-1.5">
                      <Label htmlFor={`test-field-${index}`}>
                        正文 <span className="font-normal text-muted-foreground">（必需字段：</span>
                        <span className="font-mono">{field.path}</span>
                        <span className="font-normal text-muted-foreground">）</span>
                      </Label>
                      <Textarea
                        id={`test-field-${index}`}
                        rows={6}
                        value={fieldValues[field.path] ?? ''}
                        onChange={(event) =>
                          setFieldValues((previous) => ({
                            ...previous,
                            [field.path]: event.target.value,
                          }))
                        }
                        placeholder="粘贴或输入要测试的正文内容…"
                        aria-invalid={Boolean(fieldErrors[field.path])}
                        aria-describedby={`test-field-${index}-hint`}
                      />
                      <p id={`test-field-${index}-hint`} className="text-[11.5px] text-muted-foreground">
                        来自视角：{field.views.join('、')}；每视角最多 {predictor.maxCharsPerView}{' '}
                        字符，超出会按训练同一规则截断并提示。
                      </p>
                      {fieldErrors[field.path] ? (
                        <p className="text-[12px] text-danger" role="alert">
                          {fieldErrors[field.path]}
                        </p>
                      ) : null}
                    </div>
                  ) : (
                    <div key={field.path} className="space-y-1.5">
                      <Label htmlFor={`test-field-${index}`}>
                        必需字段：<span className="font-mono">{field.path}</span>
                      </Label>
                      <Input
                        id={`test-field-${index}`}
                        value={fieldValues[field.path] ?? ''}
                        onChange={(event) =>
                          setFieldValues((previous) => ({
                            ...previous,
                            [field.path]: event.target.value,
                          }))
                        }
                        placeholder={`填写「${field.path}」…`}
                        aria-invalid={Boolean(fieldErrors[field.path])}
                        aria-describedby={`test-field-${index}-hint`}
                      />
                      <p id={`test-field-${index}-hint`} className="text-[11.5px] text-muted-foreground">
                        来自视角：{field.views.join('、')}
                      </p>
                      {fieldErrors[field.path] ? (
                        <p className="text-[12px] text-danger" role="alert">
                          {fieldErrors[field.path]}
                        </p>
                      ) : null}
                    </div>
                  ),
                )}

                {formError ? (
                  <Alert tone="danger" title="无法预测">
                    {formError}
                  </Alert>
                ) : null}

                <div className="flex flex-wrap items-center gap-2">
                  <Button type="submit" disabled={submitting}>
                    {submitting ? <Loader2 className="animate-spin" /> : <Send />}
                    {submitting ? '正在本地嵌入并预测…' : '预测'}
                  </Button>
                  <span className="text-[11.5px] text-muted-foreground">
                    每次预测会保存一条不可变测试记录；不会改变聚类、标签或当前预测版本。
                  </span>
                </div>
              </form>
            </CardContent>
          </Card>

          {currentRecord ? (
            <Card aria-labelledby="prediction-result-title">
              <CardHeader>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <CardTitle id="prediction-result-title">预测结果</CardTitle>
                    <CardDescription>
                      版本{' '}
                      <span className="font-mono" title={currentRecord.predictorId}>
                        {shortId(currentRecord.predictorId)}
                      </span>{' '}
                      · 发布于 {formatDateTime(currentRecord.predictorCreatedAt)} · 测试于{' '}
                      {formatDateTime(currentRecord.createdAt)} · 记录{' '}
                      <span className="font-mono" title={currentRecord.id}>
                        {shortId(currentRecord.id)}
                      </span>
                    </CardDescription>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge tone={STATUS_TONE[currentRecord.prediction.status]}>
                      {PREDICTION_STATUS_LABELS[currentRecord.prediction.status]}
                    </Badge>
                    {currentRecord.prediction.provisional ? (
                      <Badge tone="warning">暂定 · 需人工确认</Badge>
                    ) : null}
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                {currentRecord.prediction.provisional ? (
                  <Alert tone="warning" title="暂定版本 · 需人工确认">
                    该版本的阈值只来自训练内留一诊断或暂定默认值，未经排除在拟合之外的独立验证确认。展示的匹配分不是概率，请结合候选、gap、参考样本与人工判断。
                  </Alert>
                ) : null}
                {currentRecord.prediction.protectedPairWarning ? (
                  <Alert
                    tone="warning"
                    title={`易混标签对：${currentRecord.prediction.protectedPairWarning.labelNames[0]} × ${currentRecord.prediction.protectedPairWarning.labelNames[1]}`}
                  >
                    {currentRecord.prediction.protectedPairWarning.message}
                  </Alert>
                ) : null}
                {currentRecord.prediction.notice ? (
                  <Alert tone="warning" title="输入已截断">
                    {currentRecord.prediction.notice}
                  </Alert>
                ) : null}

                <p className="text-[13px] leading-6 text-foreground">
                  {currentRecord.prediction.status === 'unknown' ? (
                    <>
                      最高匹配分{' '}
                      <span className="font-mono">
                        {scoreText(currentRecord.prediction.candidates[0]?.score ?? 0)}
                      </span>{' '}
                      低于接受阈值{' '}
                      <span className="font-mono">
                        {scoreText(currentRecord.prediction.acceptThreshold)}
                      </span>
                      ：该输入可能不属于现有类别，不能强行归入任一标签。
                    </>
                  ) : currentRecord.prediction.status === 'ambiguous' ? (
                    <>
                      第一名与第二名的差距{' '}
                      <span className="font-mono">
                        {scoreText(currentRecord.prediction.gap ?? 0)}
                      </span>{' '}
                      小于最小间隔{' '}
                      <span className="font-mono">
                        {scoreText(currentRecord.prediction.minGap ?? 0)}
                      </span>
                      ：多个标签接近，待确认，没有足够把握自动定类。
                    </>
                  ) : (
                    <>
                      最高匹配分不低于接受阈值{' '}
                      <span className="font-mono">
                        {scoreText(currentRecord.prediction.acceptThreshold)}
                      </span>
                      ，且与第二名的差距不低于最小间隔，判为已分类。匹配分是余弦相似度，不是正确率或概率。
                    </>
                  )}
                </p>

                <div>
                  <h3 className="text-[12.5px] font-semibold text-foreground">
                    候选标签（按匹配分降序，最多 3 个）
                  </h3>
                  {currentRecord.prediction.candidates.length === 0 ? (
                    <p className="mt-1 text-[12.5px] text-muted-foreground">没有候选标签。</p>
                  ) : (
                    <ol className="mt-1.5 space-y-1.5">
                      {currentRecord.prediction.candidates.map((candidate, index) => (
                        <li
                          key={candidate.labelId}
                          className="flex items-center gap-2 rounded-lg border border-border-subtle bg-background/60 px-3 py-2"
                        >
                          <span className="w-4 text-[11px] tabular-nums text-muted-foreground">
                            {index + 1}
                          </span>
                          <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-foreground">
                            {candidate.labelName}
                          </span>
                          <span className="font-mono text-[12.5px] tabular-nums text-foreground">
                            {scoreText(candidate.score)}
                          </span>
                        </li>
                      ))}
                    </ol>
                  )}
                  <dl className="mt-2 grid grid-cols-2 gap-x-5 gap-y-1.5 text-[12px] sm:grid-cols-4">
                    <div>
                      <dt className="text-muted-foreground">gap（top1 − top2）</dt>
                      <dd className="font-mono">
                        {currentRecord.prediction.gap === null
                          ? '—（只有一个候选）'
                          : scoreText(currentRecord.prediction.gap)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">接受阈值</dt>
                      <dd className="font-mono">
                        {scoreText(currentRecord.prediction.acceptThreshold)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">最小间隔</dt>
                      <dd className="font-mono">
                        {currentRecord.prediction.minGap === null
                          ? '不适用'
                          : scoreText(currentRecord.prediction.minGap)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">状态值</dt>
                      <dd className="font-mono">{currentRecord.prediction.status}</dd>
                    </div>
                  </dl>
                </div>

                <div>
                  <h3 className="text-[12.5px] font-semibold text-foreground">
                    相近参考记录（该版本冻结的已确认训练样本，最多 3 条）
                  </h3>
                  {currentRecord.prediction.evidence.length === 0 ? (
                    <p className="mt-1 text-[12.5px] text-muted-foreground">没有参考样本。</p>
                  ) : (
                    <ul className="mt-1.5 space-y-1.5">
                      {currentRecord.prediction.evidence.map((item) => (
                        <li
                          key={item.lineNumber}
                          className="rounded-lg border border-border-subtle bg-background/60 px-3 py-2"
                        >
                          <div className="flex flex-wrap items-center gap-2 text-[11.5px] text-muted-foreground">
                            <Badge tone="outline">{item.labelName}</Badge>
                            <span className="font-mono">行 #{item.lineNumber}</span>
                            <span>相似度 {scoreText(item.similarity)}</span>
                          </div>
                          <p className="mt-1 break-words text-[12.5px] leading-5 text-foreground">
                            {item.preview}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <details className="rounded-lg border border-border-subtle bg-background/50 px-3 py-2">
                  <summary className="cursor-pointer text-[12.5px] font-medium text-foreground">
                    本次输入与视角构造（实际送入本地模型/冻结分类器的文本）
                  </summary>
                  <div className="mt-2 space-y-2 text-[12px]">
                    <ul className="space-y-1">
                      {currentRecord.input.views.map((view) => (
                        <li key={view.viewId}>
                          <span className="font-medium">{view.viewName}</span> × {view.weight}
                          {view.truncated ? ' · 已截断' : ''}
                          {view.rawLength !== view.text.length
                            ? ` · 原文 ${view.rawLength} 字符 → ${view.text.length} 字符`
                            : ''}
                          <div className="mt-1 max-h-32 overflow-y-auto whitespace-pre-wrap break-words rounded-md border border-border-subtle bg-surface px-2 py-1.5 font-mono text-[11.5px] text-muted-foreground">
                            {view.text}
                          </div>
                        </li>
                      ))}
                    </ul>
                    {Object.keys(currentRecord.input.fields).length > 0 ? (
                      <dl className="grid gap-1 sm:grid-cols-2">
                        {Object.entries(currentRecord.input.fields).map(([field, value]) => (
                          <div key={field} className="min-w-0">
                            <dt className="font-mono text-muted-foreground">{field}</dt>
                            <dd className="break-words text-foreground">{collapsePreview(value, 240)}</dd>
                          </div>
                        ))}
                      </dl>
                    ) : null}
                  </div>
                </details>

                <div className="rounded-xl border border-border-subtle bg-background/60 p-3">
                  <h3 className="text-[12.5px] font-semibold text-foreground">记录人工判定</h3>
                  {currentRecord.judgement ? (
                    <div className="mt-2 space-y-1.5 text-[12.5px]">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge tone={VERDICT_TONE[currentRecord.judgement.verdict]}>
                          {TEST_VERDICT_LABELS[currentRecord.judgement.verdict]}
                        </Badge>
                        {currentRecord.judgement.newLabelName ? (
                          <span>新标签：{currentRecord.judgement.newLabelName}</span>
                        ) : null}
                        {currentRecord.judgement.correctedLabelName ? (
                          <span>应为：{currentRecord.judgement.correctedLabelName}</span>
                        ) : null}
                        <span className="text-muted-foreground">
                          记录于 {formatDateTime(currentRecord.judgement.createdAt)}
                        </span>
                      </div>
                      {currentRecord.judgement.note ? (
                        <p className="text-muted-foreground">备注：{currentRecord.judgement.note}</p>
                      ) : null}
                      <p className="text-[11.5px] text-muted-foreground">
                        人工判定已写入不可变测试记录，不可改写；需要重新判断请再次预测。判错/新类别已进入独立纠错池（待复核），不会自动重训或改变当前预测版本。
                      </p>
                    </div>
                  ) : (
                    <>
                      <p className="mt-1 text-[11.5px] leading-5 text-muted-foreground">
                        判定会写入这条不可变测试记录；「标签不对」「可能属于新类别」另进独立待复核纠错池，不自动重训、不改变当前预测版本。
                      </p>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        <Button
                          variant="outline"
                          disabled={feedbackBusy}
                          onClick={() =>
                            void sendFeedback({
                              verdict: 'correct',
                              ...(feedbackNote.trim() ? { note: feedbackNote.trim() } : {}),
                            })
                          }
                        >
                          <Check />
                          正确
                        </Button>
                        <Button
                          variant="outline"
                          disabled={feedbackBusy}
                          onClick={() => {
                            setFeedbackError(null);
                            setFeedbackMode(feedbackMode === 'wrong-label' ? null : 'wrong-label');
                          }}
                        >
                          <X />
                          标签不对
                        </Button>
                        <Button
                          variant="outline"
                          disabled={feedbackBusy}
                          onClick={() => {
                            setFeedbackError(null);
                            setFeedbackMode(feedbackMode === 'new-category' ? null : 'new-category');
                          }}
                        >
                          可能属于新类别
                        </Button>
                        <Button
                          variant="outline"
                          disabled={feedbackBusy}
                          onClick={() =>
                            void sendFeedback({
                              verdict: 'uncertain',
                              ...(feedbackNote.trim() ? { note: feedbackNote.trim() } : {}),
                            })
                          }
                        >
                          无法判断
                        </Button>
                      </div>

                      {feedbackMode === 'wrong-label' ? (
                        <div className="mt-2 space-y-2 rounded-lg border border-border-subtle bg-surface p-2.5">
                          <Label htmlFor="feedback-existing">应为哪个已有标签？（可选）</Label>
                          <select
                            id="feedback-existing"
                            className={SELECT_CLASS}
                            value={feedbackExisting}
                            onChange={(event) => setFeedbackExisting(event.target.value)}
                          >
                            <option value="">选择已有标签（可选）</option>
                            {currentRecord.labelOptions.map((label) => (
                              <option key={label.labelId} value={label.labelId}>
                                {label.labelName}
                              </option>
                            ))}
                          </select>
                          <Label htmlFor="feedback-new-name">或填写新标签名（可选）</Label>
                          <Input
                            id="feedback-new-name"
                            value={feedbackNewName}
                            onChange={(event) => setFeedbackNewName(event.target.value)}
                            placeholder="例如：退款争议处理"
                          />
                          <p className="text-[11.5px] text-muted-foreground">
                            二者至少填一个：可指定该版本已有标签，或填写新标签名。
                          </p>
                        </div>
                      ) : null}

                      {feedbackMode === 'new-category' ? (
                        <div className="mt-2 space-y-2 rounded-lg border border-border-subtle bg-surface p-2.5">
                          <Label htmlFor="feedback-new-category-name">
                            新类别名称（可选）
                          </Label>
                          <Input
                            id="feedback-new-category-name"
                            value={feedbackNewName}
                            onChange={(event) => setFeedbackNewName(event.target.value)}
                            placeholder="例如：商户结算对账"
                          />
                        </div>
                      ) : null}

                      <div className="mt-2 space-y-1.5">
                        <Label htmlFor="feedback-note">备注（可选，≤500 字）</Label>
                        <Textarea
                          id="feedback-note"
                          rows={2}
                          value={feedbackNote}
                          onChange={(event) => setFeedbackNote(event.target.value)}
                          placeholder="可填写判断依据或纠错说明…"
                        />
                      </div>

                      {feedbackMode ? (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          <Button
                            disabled={feedbackBusy}
                            onClick={() => void submitFeedbackForm()}
                          >
                            {feedbackBusy ? <Loader2 className="animate-spin" /> : <Check />}
                            保存判定
                          </Button>
                          <Button variant="ghost" disabled={feedbackBusy} onClick={resetFeedbackForm}>
                            取消
                          </Button>
                        </div>
                      ) : null}
                    </>
                  )}
                  {feedbackError ? (
                    <Alert tone="danger" title="无法保存人工判定">
                      {feedbackError}
                    </Alert>
                  ) : null}
                </div>
              </CardContent>
            </Card>
          ) : null}
        </>
      ) : null}

      <Card aria-labelledby="test-history-title">
        <CardHeader>
          <div>
            <CardTitle id="test-history-title">测试历史</CardTitle>
            <CardDescription>
              保存在本机文件系统（刷新或重启后仍在），按时间倒序；每条记录显示输入、预测、人工判定与所用版本。
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          <div role="tablist" aria-label="筛选测试历史" className="flex flex-wrap gap-1.5">
            {TEST_HISTORY_FILTERS.map((item) => (
              <button
                key={item}
                type="button"
                role="tab"
                aria-selected={filter === item}
                onClick={() => setFilter(item)}
                className={cn(
                  'inline-flex items-center rounded-lg border px-2.5 py-1.5 text-[12px] transition-colors',
                  filter === item
                    ? 'border-primary/40 bg-primary-soft text-primary'
                    : 'border-border-subtle bg-background/50 text-muted-foreground hover:text-foreground',
                )}
              >
                {TEST_HISTORY_FILTER_LABELS[item]}
              </button>
            ))}
          </div>

          {historyError && !records ? (
            <Alert tone="danger" title="加载测试历史失败">
              {historyError instanceof Error ? historyError.message : '无法读取测试历史。'}
              <div className="mt-2">
                <Button variant="outline" onClick={() => void mutateHistory()}>
                  <RefreshCw />
                  重试
                </Button>
              </div>
            </Alert>
          ) : null}
          {historyLoading && !records ? (
            <div className="space-y-2" aria-hidden="true">
              <div className="h-24 animate-pulse rounded-xl bg-background" />
              <div className="h-24 animate-pulse rounded-xl bg-background" />
            </div>
          ) : null}
          {records && records.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border bg-background/40 px-3 py-5 text-center text-[12.5px] text-muted-foreground">
              {filter === 'all'
                ? '还没有测试记录。在上方输入文本并点击「预测」后，测试记录会出现在这里。'
                : `没有符合「${TEST_HISTORY_FILTER_LABELS[filter]}」筛选的测试记录。`}
            </p>
          ) : null}
          {records && records.length > 0 ? (
            <ul className="space-y-2">
              {records.map((record) => (
                <HistoryItem
                  key={record.id}
                  record={record}
                  active={currentRecord?.id === record.id}
                  selectedVersionId={selectedId}
                  canUseVersion={predictors.some((item) => item.id === record.predictorId)}
                  onView={() => openRecord(record)}
                  onUseVersion={() => selectPredictor(record.predictorId)}
                />
              ))}
            </ul>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
