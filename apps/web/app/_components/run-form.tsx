'use client';

import {
  apiCreateRun,
  apiPreflightRun,
  apiPreviewRunViews,
  useMlHealth,
} from '@vec-scope/base';
import type {
  CreateRunRequest,
  RunDetail,
  RunDevice,
  RunMetric,
  RunPreflightReport,
  Snapshot,
  SnapshotSummary,
  ViewPreviewResponse,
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
  Input,
  cn,
} from '@vec-scope/ui';
import {
  ChevronDown,
  ChevronUp,
  Loader2,
  Play,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatDateTime, formatPercent } from '../_lib/format';
import { shortRunId } from '../_lib/run-ui';

const RUN_DEFAULT_SEED = 42;
const RUN_DEFAULT_MODEL = {
  device: 'cuda' as RunDevice,
  batchSize: 4,
  maxCharsPerView: 1200,
};
const RUN_DEFAULT_UMAP = { nNeighbors: 15, minDist: 0.1, nComponents: 10, metric: 'cosine' as RunMetric };
const RUN_DEFAULT_VIS = { nNeighbors: 15, minDist: 0.15, metric: 'cosine' as RunMetric };
const RUN_DEFAULT_HDBSCAN = {
  minClusterSize: 5,
  minSamples: null as number | null,
  clusterSelectionMethod: 'eom' as 'eom' | 'leaf',
  clusterSelectionEpsilon: 0,
  allowSingleCluster: false,
};

const TITLE_FIELD_HINTS = [
  'title',
  'doc_type',
  'document_type',
  'doctype',
  'type',
  'category',
  'section',
  '标题',
  '文档类型',
  '分类',
  '类型',
];

const PREFLIGHT_FINDING_LABELS: Record<string, string> = {
  'empty-record': '全字段为空',
  'overlong-text': '超长文本',
  'missing-field': '缺字段',
  'empty-view-text': '视角空文本',
  'char-truncated': '字符截断',
};

export interface ViewDraftState {
  key: string;
  name: string;
  fields: string[];
  /** 保留输入框原文，提交前校验；空字符串/非有限数都会被拒绝。 */
  weight: string;
}

export interface RunFormState {
  snapshotId: string;
  views: ViewDraftState[];
  seed: string;
  device: RunDevice;
  batchSize: string;
  maxCharsPerView: string;
  umapNNeighbors: string;
  umapMinDist: string;
  umapNComponents: string;
  umapMetric: RunMetric;
  visNNeighbors: string;
  visMinDist: string;
  visMetric: RunMetric;
  hdbMinClusterSize: string;
  hdbMinSamples: string;
  hdbMethod: 'eom' | 'leaf';
  hdbEpsilon: string;
  hdbAllowSingle: boolean;
}

let viewKeyCounter = 0;
function nextViewKey(): string {
  viewKeyCounter += 1;
  return `draft-view-${viewKeyCounter}`;
}

function defaultViews(snapshot: Snapshot): ViewDraftState[] {
  if (snapshot.fields.length === 0) return [];
  const fields = snapshot.fields;
  const contentField =
    fields.find((field) => field.path === 'content') ??
    fields.find(
      (field) =>
        field.fillCount > 0 &&
        field.path !== 'id' &&
        !TITLE_FIELD_HINTS.includes(field.path.toLowerCase()),
    ) ??
    fields[0]!;
  const titleField =
    TITLE_FIELD_HINTS.map((hint) =>
      fields.find((field) => field.path.toLowerCase() === hint),
    ).find((field) => field !== undefined) ??
    fields.find(
      (field) =>
        field.path !== contentField.path &&
        /title|doc.?type|category|type$/i.test(field.path),
    );
  const views: ViewDraftState[] = [
    {
      key: nextViewKey(),
      name: '内容视角',
      fields: [contentField.path],
      weight: '1',
    },
  ];
  if (titleField && titleField.path !== contentField.path) {
    views.push({
      key: nextViewKey(),
      name: '文档形态视角',
      fields: [titleField.path],
      weight: titleField.fillCount > 0 ? '0.5' : '0',
    });
  }
  return views;
}

export function createDefaultForm(snapshot: Snapshot): RunFormState {
  return {
    snapshotId: snapshot.id,
    views: defaultViews(snapshot),
    seed: String(RUN_DEFAULT_SEED),
    device: RUN_DEFAULT_MODEL.device,
    batchSize: String(RUN_DEFAULT_MODEL.batchSize),
    maxCharsPerView: String(RUN_DEFAULT_MODEL.maxCharsPerView),
    umapNNeighbors: String(RUN_DEFAULT_UMAP.nNeighbors),
    umapMinDist: String(RUN_DEFAULT_UMAP.minDist),
    umapNComponents: String(RUN_DEFAULT_UMAP.nComponents),
    umapMetric: RUN_DEFAULT_UMAP.metric,
    visNNeighbors: String(RUN_DEFAULT_VIS.nNeighbors),
    visMinDist: String(RUN_DEFAULT_VIS.minDist),
    visMetric: RUN_DEFAULT_VIS.metric,
    hdbMinClusterSize: String(RUN_DEFAULT_HDBSCAN.minClusterSize),
    hdbMinSamples: '',
    hdbMethod: RUN_DEFAULT_HDBSCAN.clusterSelectionMethod,
    hdbEpsilon: String(RUN_DEFAULT_HDBSCAN.clusterSelectionEpsilon),
    hdbAllowSingle: RUN_DEFAULT_HDBSCAN.allowSingleCluster,
  };
}

export function createFormFromRun(run: RunDetail): RunFormState {
  const config = run.config;
  return {
    snapshotId: config.snapshotId,
    views: config.views.map((view) => ({
      key: nextViewKey(),
      name: view.name,
      fields: [...view.fields],
      weight: String(view.weight),
    })),
    seed: String(config.seed),
    device: config.model.device,
    batchSize: String(config.model.batchSize),
    maxCharsPerView: String(config.model.maxCharsPerView),
    umapNNeighbors: String(config.umap.nNeighbors),
    umapMinDist: String(config.umap.minDist),
    umapNComponents: String(config.umap.nComponents),
    umapMetric: config.umap.metric,
    visNNeighbors: String(config.visualization.nNeighbors),
    visMinDist: String(config.visualization.minDist),
    visMetric: config.visualization.metric,
    hdbMinClusterSize: String(config.hdbscan.minClusterSize),
    hdbMinSamples: config.hdbscan.minSamples === null ? '' : String(config.hdbscan.minSamples),
    hdbMethod: config.hdbscan.clusterSelectionMethod,
    hdbEpsilon: String(config.hdbscan.clusterSelectionEpsilon),
    hdbAllowSingle: config.hdbscan.allowSingleCluster,
  };
}

const asNumber = (value: string): number => (value.trim() === '' ? Number.NaN : Number(value));

interface BuiltRequest {
  request: CreateRunRequest | null;
  errors: string[];
}

/**
 * 把表单状态转成 CreateRunRequest，并在浏览器端做一遍与共享契约一致的基础校验。
 * 服务端仍会用 Zod 与快照内容再校验一次，这里的错误只是为了更快反馈。
 */
function buildRequest(form: RunFormState, snapshot: Snapshot): BuiltRequest {
  const errors: string[] = [];
  const views = form.views.map((view, index) => {
    const name = view.name.trim();
    if (name.length === 0) errors.push(`视角 ${index + 1} 需要名称。`);
    if (view.fields.length === 0) errors.push(`视角「${name || index + 1}」至少选择一个字段。`);
    const weight = asNumber(view.weight);
    if (!Number.isFinite(weight) || weight < 0 || weight > 100) {
      errors.push(`视角「${name || index + 1}」权重必须是 0–100 的有限数字。`);
    }
    return { name, fields: [...view.fields], weight };
  });
  if (views.length === 0) errors.push('至少保留一个文本视角。');
  if (!views.some((view) => Number.isFinite(view.weight) && view.weight > 0)) {
    errors.push('至少一个视角的权重要大于 0。');
  }
  const normalizedNames = views.map((view) => view.name.trim().toLowerCase());
  if (new Set(normalizedNames).size !== normalizedNames.length) {
    errors.push('视角名称不能重复。');
  }
  const seed = asNumber(form.seed);
  if (!Number.isInteger(seed) || seed < 0 || seed > 2_147_483_647) {
    errors.push('随机种子必须是 0–2147483647 的整数。');
  }
  const batchSize = asNumber(form.batchSize);
  if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > 64) {
    errors.push('批量大小必须是 1–64 的整数。');
  }
  const maxCharsPerView = asNumber(form.maxCharsPerView);
  if (!Number.isInteger(maxCharsPerView) || maxCharsPerView < 200 || maxCharsPerView > 2000) {
    errors.push('每个视角的最大字符数必须是 200–2000 的整数。');
  }
  const umapNNeighbors = asNumber(form.umapNNeighbors);
  if (!Number.isInteger(umapNNeighbors) || umapNNeighbors < 2 || umapNNeighbors > 200) {
    errors.push('UMAP n_neighbors 必须是 2–200 的整数。');
  }
  const umapMinDist = asNumber(form.umapMinDist);
  if (!Number.isFinite(umapMinDist) || umapMinDist < 0 || umapMinDist > 1) {
    errors.push('UMAP min_dist 必须在 0–1 之间。');
  }
  const umapNComponents = asNumber(form.umapNComponents);
  if (!Number.isInteger(umapNComponents) || umapNComponents < 2 || umapNComponents > 50) {
    errors.push('UMAP n_components 必须是 2–50 的整数。');
  }
  const visNNeighbors = asNumber(form.visNNeighbors);
  if (!Number.isInteger(visNNeighbors) || visNNeighbors < 2 || visNNeighbors > 200) {
    errors.push('二维展示 n_neighbors 必须是 2–200 的整数。');
  }
  const visMinDist = asNumber(form.visMinDist);
  if (!Number.isFinite(visMinDist) || visMinDist < 0 || visMinDist > 1) {
    errors.push('二维展示 min_dist 必须在 0–1 之间。');
  }
  const hdbMinClusterSize = asNumber(form.hdbMinClusterSize);
  if (!Number.isInteger(hdbMinClusterSize) || hdbMinClusterSize < 2) {
    errors.push('HDBSCAN min_cluster_size 必须是不小于 2 的整数。');
  } else if (hdbMinClusterSize > snapshot.records.length) {
    errors.push(
      `HDBSCAN min_cluster_size（${hdbMinClusterSize}）不能大于快照记录数（${snapshot.records.length}）。`,
    );
  }
  const hdbMinSamples =
    form.hdbMinSamples.trim() === '' ? null : asNumber(form.hdbMinSamples);
  if (hdbMinSamples !== null && (!Number.isInteger(hdbMinSamples) || hdbMinSamples < 1)) {
    errors.push('HDBSCAN min_samples 留空表示自动，填写时必须是不小于 1 的整数。');
  }
  const hdbEpsilon = asNumber(form.hdbEpsilon);
  if (!Number.isFinite(hdbEpsilon) || hdbEpsilon < 0 || hdbEpsilon > 1) {
    errors.push('HDBSCAN cluster_selection_epsilon 必须在 0–1 之间。');
  }
  if (errors.length > 0) return { request: null, errors };
  return {
    errors: [],
    request: {
      snapshotId: snapshot.id,
      views,
      seed,
      model: { device: form.device, batchSize, maxCharsPerView },
      umap: { nNeighbors: umapNNeighbors, minDist: umapMinDist, nComponents: umapNComponents, metric: form.umapMetric },
      visualization: { nNeighbors: visNNeighbors, minDist: visMinDist, metric: form.visMetric },
      hdbscan: {
        minClusterSize: hdbMinClusterSize,
        minSamples: hdbMinSamples,
        clusterSelectionMethod: form.hdbMethod,
        clusterSelectionEpsilon: hdbEpsilon,
        allowSingleCluster: form.hdbAllowSingle,
      },
    },
  };
}

const selectClass =
  'h-9 w-full rounded-lg border border-border bg-surface px-2.5 text-sm text-foreground outline-none transition-[border-color,box-shadow] focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/25 disabled:cursor-not-allowed disabled:opacity-60';

function Field({
  label,
  hint,
  children,
  className,
}: {
  label: string;
  hint?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <label className={cn('block min-w-0 space-y-1.5', className)}>
      <span className="block text-[13px] font-medium leading-5 text-foreground">{label}</span>
      {children}
      {hint ? <span className="block text-[11.5px] leading-4 text-muted-foreground">{hint}</span> : null}
    </label>
  );
}

function SectionHeading({
  title,
  description,
}: {
  title: string;
  description?: React.ReactNode;
}) {
  return (
    <div className="mb-3">
      <h3 className="text-[14px] font-semibold tracking-[-0.01em] text-foreground">{title}</h3>
      {description ? (
        <p className="mt-0.5 text-[12.5px] leading-5 text-muted-foreground">{description}</p>
      ) : null}
    </div>
  );
}

export function RunForm({
  snapshot,
  snapshots,
  form,
  onChange,
  onSelectSnapshot,
  onCreated,
  prefillNote,
}: {
  snapshot: Snapshot;
  snapshots: SnapshotSummary[];
  form: RunFormState;
  onChange: (next: RunFormState) => void;
  onSelectSnapshot: (snapshotId: string) => void;
  onCreated: (run: RunDetail) => void;
  prefillNote?: string | null;
}) {
  const healthQuery = useMlHealth();
  const health = healthQuery.data;
  const [preview, setPreview] = useState<ViewPreviewResponse | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [preflight, setPreflight] = useState<RunPreflightReport | null>(null);
  const [preflightLoading, setPreflightLoading] = useState(false);
  const [preflightError, setPreflightError] = useState<string | null>(null);
  const [excludedFlagged, setExcludedFlagged] = useState<Set<number>>(() => new Set());
  const [errors, setErrors] = useState<string[]>([]);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const update = (patch: Partial<RunFormState>) => onChange({ ...form, ...patch });
  const updateView = (key: string, patch: Partial<ViewDraftState>) =>
    update({ views: form.views.map((view) => (view.key === key ? { ...view, ...patch } : view)) });

  // 视角文本预览：防抖后调用 Next 服务端（不直接访问 Python，也不发送大数组）。
  useEffect(() => {
    let cancelled = false;
    const viewPayload = form.views.map((view) => ({
      name: view.name.trim(),
      fields: view.fields,
      weight: asNumber(view.weight),
    }));
    const maxChars = asNumber(form.maxCharsPerView);
    const complete =
      viewPayload.length > 0 &&
      viewPayload.every(
        (view) =>
          view.name.length > 0 &&
          view.fields.length > 0 &&
          Number.isFinite(view.weight) &&
          view.weight >= 0 &&
          view.weight <= 100,
      ) &&
      Number.isInteger(maxChars) &&
      maxChars >= 200 &&
      maxChars <= 2000;
    if (!complete) {
      setPreview(null);
      setPreviewError(null);
      setPreviewLoading(false);
      return;
    }
    setPreviewLoading(true);
    const timer = setTimeout(() => {
      void apiPreviewRunViews({
        snapshotId: snapshot.id,
        views: viewPayload,
        maxCharsPerView: maxChars,
        previewCount: 2,
      })
        .then((response) => {
          if (cancelled) return;
          setPreview(response);
          setPreviewError(null);
        })
        .catch((error: unknown) => {
          if (cancelled) return;
          setPreview(null);
          setPreviewError(error instanceof Error ? error.message : '视角预览失败。');
        })
        .finally(() => {
          if (!cancelled) setPreviewLoading(false);
        });
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [snapshot.id, form.views, form.maxCharsPerView]);

  // 运行前检查：缺字段 / 空文本 / 截断 / 记录级问题都基于当前所选字段与字符上限。
  useEffect(() => {
    let cancelled = false;
    const viewPayload = form.views.map((view) => ({
      name: view.name.trim(),
      fields: view.fields,
      weight: asNumber(view.weight),
    }));
    const maxChars = asNumber(form.maxCharsPerView);
    const complete =
      viewPayload.length > 0 &&
      viewPayload.every(
        (view) =>
          view.name.length > 0 &&
          view.fields.length > 0 &&
          Number.isFinite(view.weight) &&
          view.weight >= 0 &&
          view.weight <= 100,
      ) &&
      Number.isInteger(maxChars) &&
      maxChars >= 200 &&
      maxChars <= 2000 &&
      viewPayload.some((view) => view.weight > 0);
    if (!complete) {
      setPreflight(null);
      setPreflightError(null);
      setPreflightLoading(false);
      return;
    }
    setPreflightLoading(true);
    const timer = setTimeout(() => {
      void apiPreflightRun({
        snapshotId: snapshot.id,
        views: viewPayload,
        maxCharsPerView: maxChars,
      })
        .then((report) => {
          if (cancelled) return;
          setPreflight(report);
          setPreflightError(null);
          const flagged = new Set(report.flaggedLineNumbers);
          setExcludedFlagged((current) => new Set([...current].filter((line) => flagged.has(line))));
        })
        .catch((error: unknown) => {
          if (cancelled) return;
          setPreflight(null);
          setPreflightError(error instanceof Error ? error.message : '运行前检查失败。');
        })
        .finally(() => {
          if (!cancelled) setPreflightLoading(false);
        });
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [snapshot.id, form.views, form.maxCharsPerView]);

  const mlUnavailable = health ? !health.reachable || !health.health?.ok : false;
  const cudaUnavailable =
    form.device === 'cuda' && health?.health ? !health.health.cuda.available : false;
  const hasUsableDocumentFormField = snapshot.fields.some(
    (field) =>
      field.fillCount > 0 &&
      (TITLE_FIELD_HINTS.includes(field.path.toLowerCase()) ||
        /title|doc.?type|category/i.test(field.path)),
  );

  function addView() {
    const used = new Set(form.views.flatMap((view) => view.fields));
    const candidate = snapshot.fields.find((field) => !used.has(field.path)) ?? snapshot.fields[0];
    if (!candidate) return;
    update({
      views: [
        ...form.views,
        {
          key: nextViewKey(),
          name: `视角 ${form.views.length + 1}`,
          fields: [candidate.path],
          weight: form.views.length === 0 ? '1' : '0.5',
        },
      ],
    });
  }

  function removeView(key: string) {
    update({ views: form.views.filter((view) => view.key !== key) });
  }

  function moveField(viewKey: string, index: number, delta: number) {
    const view = form.views.find((candidate) => candidate.key === viewKey);
    if (!view) return;
    const target = index + delta;
    if (target < 0 || target >= view.fields.length) return;
    const fields = [...view.fields];
    const [moved] = fields.splice(index, 1);
    fields.splice(target, 0, moved!);
    updateView(viewKey, { fields });
  }

  async function handleSubmit() {
    setSubmitError(null);
    const built = buildRequest(form, snapshot);
    const nextErrors = [...built.errors];
    const includedCount = snapshot.records.length - excludedFlagged.size;
    if (built.request && built.request.hdbscan?.minClusterSize && built.request.hdbscan.minClusterSize > includedCount) {
      nextErrors.push(
        `HDBSCAN min_cluster_size（${built.request.hdbscan.minClusterSize}）不能大于当前选择参与运行的记录数（${includedCount}）。`,
      );
    }
    if (cudaUnavailable) {
      nextErrors.push(
        '当前 CUDA 不可用。请修复 GPU 环境，或明确把「计算设备」切换为 CPU（同一份本地模型，速度较慢）。系统不会静默降级。',
      );
    }
    setErrors(nextErrors);
    if (nextErrors.length > 0 || !built.request) return;
    setSubmitting(true);
    try {
      const created = await apiCreateRun({
        ...built.request,
        membership: { excludedLineNumbers: [...excludedFlagged].sort((left, right) => left - right) },
      });
      onCreated(created);
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : '创建运行失败。');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>新建聚类运行</CardTitle>
          <CardDescription>
            配置数据快照、文本视角与权重、UMAP/HDBSCAN 参数。创建即生成新的不可变运行版本。
          </CardDescription>
        </div>
        <Badge tone="primary">本地 Qwen · 不联网</Badge>
      </CardHeader>
      <CardContent className="space-y-7">
        {prefillNote ? <Alert tone="info">{prefillNote}</Alert> : null}

        <section>
          <SectionHeading
            title="数据与嵌入模型"
            description="Qwen3-Embedding-0.6B 只在本机运行；默认 BF16 CUDA，CPU 必须由你明确选择。"
          />
          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="数据快照" className="sm:col-span-2">
              <select
                className={selectClass}
                value={form.snapshotId}
                onChange={(event) => onSelectSnapshot(event.target.value)}
                aria-label="数据快照"
              >
                {snapshots.some((item) => item.id === form.snapshotId) ? null : (
                  <option value={form.snapshotId}>{form.snapshotId}</option>
                )}
                {snapshots.map((item) => (
                  <option key={item.id} value={item.id}>
                    {(item.filename ?? item.id) +
                      ` · ${item.stats.validRecords} 条 · ` +
                      formatDateTime(item.createdAt)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="计算设备" hint="CPU 为明确降级：同一模型、float32、较慢；不会自动切换。">
              <select
                className={selectClass}
                value={form.device}
                onChange={(event) => update({ device: event.target.value as RunDevice })}
                aria-label="计算设备"
              >
                <option value="cuda">GPU · CUDA / bfloat16（默认）</option>
                <option value="cpu">CPU · float32（明确降级，较慢）</option>
              </select>
            </Field>
            <Field label="批量大小" hint="1–64。4 GiB 显存建议 2–8。">
              <Input
                type="number"
                min={1}
                max={64}
                step={1}
                value={form.batchSize}
                onChange={(event) => update({ batchSize: event.target.value })}
                aria-label="批量大小"
              />
            </Field>
            <Field label="每视角最大字符数" hint="200–2000；超出按字符截断并逐行标记。">
              <Input
                type="number"
                min={200}
                max={2000}
                step={50}
                value={form.maxCharsPerView}
                onChange={(event) => update({ maxCharsPerView: event.target.value })}
                aria-label="每视角最大字符数"
              />
            </Field>
          </div>
          <p className="mt-2.5 text-[12px] leading-5 text-muted-foreground">
            模型：<code>Qwen/Qwen3-Embedding-0.6B</code> · 快照：{snapshot.records.length} 条有效记录 ·{' '}
            {snapshot.fields.length} 个字段
            {health?.health ? ` · 模型文件 ${health.health.model.dimension} 维` : ''}
          </p>
          {form.device === 'cpu' ? (
            <Alert tone="info" className="mt-2.5">
              已明确选择 CPU：仍使用同一份本地 Qwen3-Embedding-0.6B 权重（float32），不会改用远程服务或假向量，耗时会更长。
            </Alert>
          ) : null}
          {cudaUnavailable ? (
            <Alert tone="warning" title="所选 CUDA 当前不可用" className="mt-2.5">
              请修复 GPU 驱动/CUDA 环境，或明确切换到 CPU。系统不会静默降级到 CPU 或远程嵌入。
            </Alert>
          ) : null}
        </section>

        <section className="border-t border-border-subtle pt-6">
          <SectionHeading
            title="运行前检查与参与记录"
            description="按当前所选视角字段检查每条有效记录；带标记的有效行不会自动丢弃，必须在这里选择参与或明确排除，选择随运行持久化。"
          />
          {preflightLoading ? (
            <p className="text-[12px] text-muted-foreground">正在检查字段缺失、空文本与截断…</p>
          ) : null}
          {preflightError ? (
            <Alert tone="warning" className="mt-2">
              运行前检查暂时不可用：{preflightError}
            </Alert>
          ) : null}
          {preflight ? (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-1.5 text-[11.5px] text-muted-foreground">
                <Badge tone="outline">有效记录 {preflight.recordCount}</Badge>
                <Badge tone={preflight.flaggedLineNumbers.length > 0 ? 'warning' : 'success'}>
                  预检标记 {preflight.flaggedLineNumbers.length} 行
                </Badge>
                <Badge tone="outline">
                  本次将参与 {snapshot.records.length - excludedFlagged.size} 行
                </Badge>
                <span>每视角最多 {preflight.maxCharsPerView} 字符；token 截断由嵌入服务返回后另在运行页逐行显示。</span>
              </div>
              {preflight.flaggedLineNumbers.length === 0 ? (
                <Alert tone="success">
                  当前所选字段没有缺字段、空文本、超长或字符截断等预检发现；将运行全部有效记录。
                </Alert>
              ) : (
                <>
                  <Alert tone="warning" title={`发现 ${preflight.flaggedLineNumbers.length} 条带校验标记的有效行`}>
                    它们仍然是有效记录。默认全部参与本次运行；取消勾选即明确排除该行（写入本次运行的
                    membership.excludedLineNumbers）。排除不会删除来源记录或导出：导出里该行仍是原始的未标注记录
                    （inRun=false）。
                  </Alert>
                  <ul className="space-y-1.5">
                    {preflight.flaggedLineNumbers.map((lineNumber) => {
                      const snapshotFindings = preflight.snapshotFindings.filter(
                        (finding) => finding.lineNumber === lineNumber,
                      );
                      const viewFindings = preflight.views.flatMap((view) =>
                        view.findings
                          .filter((finding) => finding.lineNumber === lineNumber)
                          .map((finding) => ({ ...finding, active: view.active })),
                      );
                      const included = !excludedFlagged.has(lineNumber);
                      return (
                        <li
                          key={lineNumber}
                          className="rounded-lg border border-border-subtle bg-background/55 px-3 py-2"
                        >
                          <label className="flex items-center gap-2 text-[12.5px] font-medium text-foreground">
                            <input
                              type="checkbox"
                              className="size-3.5 accent-[var(--primary)]"
                              checked={included}
                              onChange={() =>
                                setExcludedFlagged((current) => {
                                  const next = new Set(current);
                                  if (next.has(lineNumber)) next.delete(lineNumber);
                                  else next.add(lineNumber);
                                  return next;
                                })
                              }
                            />
                            行 {lineNumber} {included ? '参与本次运行' : '明确排除（不参与本次运行）'}
                          </label>
                          <ul className="mt-1 space-y-0.5 pl-5 text-[11.5px] leading-5 text-muted-foreground">
                            {snapshotFindings.map((finding, index) => (
                              <li key={`snapshot-${finding.kind}-${index}`}>
                                <Badge tone="warning">
                                  {PREFLIGHT_FINDING_LABELS[finding.kind] ?? finding.kind}
                                </Badge>{' '}
                                {finding.message}
                              </li>
                            ))}
                            {viewFindings.map((finding, index) => (
                              <li key={`view-${finding.viewIndex}-${finding.kind}-${finding.field ?? ''}-${index}`}>
                                <Badge tone={finding.active ? 'warning' : 'neutral'}>
                                  {PREFLIGHT_FINDING_LABELS[finding.kind] ?? finding.kind}
                                </Badge>{' '}
                                视角「{finding.viewName}」{finding.active ? '' : '（权重 0，不参与）'}：{finding.message}
                              </li>
                            ))}
                          </ul>
                        </li>
                      );
                    })}
                  </ul>
                </>
              )}
            </div>
          ) : !preflightLoading && !preflightError ? (
            <p className="text-[12px] text-muted-foreground">
              填写完整视角名称、字段与合法权重后，这里会列出所有带校验标记的有效行及行号。
            </p>
          ) : null}
        </section>

        <section className="border-t border-border-subtle pt-6">
          <SectionHeading
            title="文本视角与权重"
            description={
              <>
                视角文本 = 按所选字段顺序读取非空值、trim 后以换行连接（不额外添加字段名），超过最大字符数则截断。
                每个视角用同一模型编码并 L2 归一化；权重是非负标量，0 表示不参与。合并规则：
                <code className="ml-1 break-all rounded bg-background px-1 text-[11px]">
                  l2norm(concat(weightᵢ × l2norm(embedᵢ)))
                </code>
                。至少一个权重要大于 0。
              </>
            }
          />
          {snapshot.fields.length === 0 ? (
            <Alert tone="warning" title="该快照没有可用字段">
              有效记录里没有发现可构造文本的字段，无法创建视角。请修正数据后重新导入。
            </Alert>
          ) : !hasUsableDocumentFormField ? (
            <Alert tone="warning" title="这份数据没有可用的文档形态字段" className="mb-3">
              没有发现非空的 title、doc_type 等可用于构造文档形态视角的字段。仅靠内容视角的权重或聚类参数，
              无法保证把“支付产品资料”和“支付项目开发”这类用途不同的内容分开；系统不会凭空制造文档形态信号。
            </Alert>
          ) : null}
          <div className="space-y-3">
            {form.views.map((view, index) => {
              const previewView = preview?.views.find((item) => item.index === index);
              const value = asNumber(view.weight);
              return (
                <div key={view.key} className="rounded-xl border border-border-subtle bg-background/45 p-3.5">
                  <div className="flex flex-wrap items-end gap-2.5">
                    <Field label={`视角 ${index + 1} 名称`} className="min-w-[180px] flex-1">
                      <Input
                        value={view.name}
                        maxLength={60}
                        placeholder="例如：内容视角 / 文档形态视角"
                        onChange={(event) => updateView(view.key, { name: event.target.value })}
                        aria-label={`视角 ${index + 1} 名称`}
                      />
                    </Field>
                    <Field label="视角权重" hint="非负；0 = 不参与。不是维度或类别权重。" className="w-[120px]">
                      <Input
                        type="number"
                        min={0}
                        max={100}
                        step={0.1}
                        value={view.weight}
                        onChange={(event) => updateView(view.key, { weight: event.target.value })}
                        aria-label={`视角 ${index + 1} 权重`}
                      />
                    </Field>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`移除视角 ${index + 1}`}
                      title="移除这个视角"
                      disabled={form.views.length <= 1}
                      onClick={() => removeView(view.key)}
                      className="mb-[22px] text-muted-foreground hover:text-danger"
                    >
                      <Trash2 />
                    </Button>
                  </div>
                  <div className="mt-2">
                    <div className="mb-1 text-[12px] text-muted-foreground">
                      已选字段（按送入模型的顺序，可上移/下移）
                    </div>
                    {view.fields.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-border px-3 py-2 text-[12px] text-muted-foreground">
                        还没有字段：请从下方选择。
                      </div>
                    ) : (
                      <ol className="space-y-1.5">
                        {view.fields.map((field, fieldIndex) => (
                          <li
                            key={field}
                            className="flex items-center gap-2 rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5"
                          >
                            <span className="w-5 shrink-0 text-[11px] text-muted-foreground tabular-nums">
                              {fieldIndex + 1}
                            </span>
                            <code className="min-w-0 flex-1 break-all text-[12px] text-foreground">{field}</code>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="size-7"
                              aria-label={`上移字段 ${field}`}
                              title="上移"
                              disabled={fieldIndex === 0}
                              onClick={() => moveField(view.key, fieldIndex, -1)}
                            >
                              <ChevronUp className="size-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="size-7"
                              aria-label={`下移字段 ${field}`}
                              title="下移"
                              disabled={fieldIndex === view.fields.length - 1}
                              onClick={() => moveField(view.key, fieldIndex, 1)}
                            >
                              <ChevronDown className="size-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="size-7 text-muted-foreground hover:text-danger"
                              aria-label={`移除字段 ${field}`}
                              title="移除字段"
                              onClick={() =>
                                updateView(view.key, {
                                  fields: view.fields.filter((candidate) => candidate !== field),
                                })
                              }
                            >
                              <X className="size-3.5" />
                            </Button>
                          </li>
                        ))}
                      </ol>
                    )}
                    <div className="mt-2 flex items-center gap-2">
                      <select
                        className={cn(selectClass, 'h-8 max-w-[340px] text-[12.5px]')}
                        value=""
                        onChange={(event) => {
                          const field = event.target.value;
                          if (field && !view.fields.includes(field)) {
                            updateView(view.key, { fields: [...view.fields, field] });
                          }
                        }}
                        aria-label={`为视角 ${index + 1} 添加字段`}
                      >
                        <option value="">＋ 从快照字段添加…</option>
                        {snapshot.fields
                          .filter((field) => !view.fields.includes(field.path))
                          .map((field) => (
                            <option key={field.path} value={field.path}>
                              {field.path} · 填充 {formatPercent(field.fillRate)}
                            </option>
                          ))}
                      </select>
                    </div>
                  </div>
                  {view.fields.some((field) => !snapshot.fields.some((item) => item.path === field)) ? (
                    <p className="mt-2 text-[12px] text-danger">有字段不在当前快照中，请移除后重新选择。</p>
                  ) : null}

                  <div className="mt-3 rounded-lg border border-border-subtle bg-surface p-3">
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                      <div className="text-[12px] font-medium text-foreground">送入模型的文本预览</div>
                      <div className="text-[11.5px] text-muted-foreground tabular-nums">
                        {previewView
                          ? `缺失 ${previewView.missingCount}/${previewView.recordCount} · 截断 ${previewView.truncatedCount}`
                          : previewLoading
                            ? '正在生成预览…'
                            : '预览不可用'}
                      </div>
                    </div>
                    {previewView ? (
                      <>
                        {!Number.isFinite(value) || value <= 0 ? (
                          <p className="mt-1.5 text-[11.5px] text-muted-foreground">
                            该视角权重为 0：不参与聚类，也不需要嵌入。
                          </p>
                        ) : null}
                        {previewView.active && !previewView.usable ? (
                          <Alert tone="warning" title="这个视角在当前快照中没有可用文本" className="mt-2">
                            所选字段全部缺失或为空（{previewView.missingCount}/{previewView.recordCount}）。
                            它不能作为有效聚类信号；提高权重不会凭空产生文档形态信息，无法保证相关类别被分开。
                            请改选字段，或把权重设为 0 后运行。
                          </Alert>
                        ) : null}
                        <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11.5px] text-muted-foreground">
                          {previewView.missingByField.map((item) => (
                            <span key={item.field} className="tabular-nums">
                              <code className="text-foreground/80">{item.field}</code> 缺失 {item.missingCount}
                            </span>
                          ))}
                        </div>
                        <ul className="mt-2 space-y-1.5">
                          {previewView.previews.map((sample) => (
                            <li key={sample.lineNumber} className="rounded-md bg-background/70 px-2.5 py-1.5">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
                                <span className="font-medium text-foreground">行 {sample.lineNumber}</span>
                                {sample.missing ? <Badge tone="warning">空文本</Badge> : null}
                                {sample.truncated ? (
                                  <Badge tone="warning">
                                    已截断（原文 {sample.rawLength} 字符）
                                  </Badge>
                                ) : null}
                                {sample.missingFields.length > 0 && !sample.missing ? (
                                  <span>缺字段：{sample.missingFields.join('、')}</span>
                                ) : null}
                              </div>
                              <pre className="mt-1 max-h-28 overflow-auto whitespace-pre-wrap break-words font-sans text-[12px] leading-5 text-foreground/90">
                                {sample.text || '（空文本）'}
                              </pre>
                            </li>
                          ))}
                        </ul>
                      </>
                    ) : (
                      <p className="mt-1.5 text-[11.5px] text-muted-foreground">
                        {previewLoading
                          ? '正在按当前字段与权重生成预览…'
                          : '填写完整视角名称、字段与合法权重后，这里会显示实际送入模型的文本、缺失与截断计数。'}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          {previewError ? (
            <Alert tone="warning" className="mt-2.5">
              视角预览暂时不可用：{previewError}
            </Alert>
          ) : null}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button variant="outline" onClick={addView} disabled={snapshot.fields.length === 0}>
              <Plus />
              添加视角
            </Button>
            <span className="text-[12px] text-muted-foreground">
              可用字段：
              {snapshot.fields.map((field) => `${field.path}（${formatPercent(field.fillRate)}）`).join('、') || '无'}
            </span>
          </div>
        </section>

        <section className="border-t border-border-subtle pt-6">
          <SectionHeading
            title="UMAP 聚类空间与 HDBSCAN"
            description="聚类使用 UMAP 输出的高维坐标（默认 10 维）进入 HDBSCAN；这个 UMAP 与下面只用于展示的 2D UMAP 完全独立。"
          />
          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="UMAP n_neighbors" hint="2–200；默认 15。记录不足时自动取 min(请求, N−1) 并记录。">
              <Input
                type="number"
                min={2}
                max={200}
                step={1}
                value={form.umapNNeighbors}
                onChange={(event) => update({ umapNNeighbors: event.target.value })}
                aria-label="UMAP n_neighbors"
              />
            </Field>
            <Field label="UMAP min_dist" hint="0–1；默认 0.1。">
              <Input
                type="number"
                min={0}
                max={1}
                step={0.01}
                value={form.umapMinDist}
                onChange={(event) => update({ umapMinDist: event.target.value })}
                aria-label="UMAP min_dist"
              />
            </Field>
            <Field label="聚类维 n_components" hint="默认 10；不要为了展示降到 2。">
              <Input
                type="number"
                min={2}
                max={50}
                step={1}
                value={form.umapNComponents}
                onChange={(event) => update({ umapNComponents: event.target.value })}
                aria-label="UMAP 聚类维数"
              />
            </Field>
            <Field label="UMAP metric">
              <select
                className={selectClass}
                value={form.umapMetric}
                onChange={(event) => update({ umapMetric: event.target.value as RunMetric })}
                aria-label="UMAP metric"
              >
                <option value="cosine">cosine</option>
                <option value="euclidean">euclidean</option>
              </select>
            </Field>
            <Field label="随机种子" hint="同快照、同配置、同种子可复现（UMAP random_state）。">
              <Input
                type="number"
                min={0}
                step={1}
                value={form.seed}
                onChange={(event) => update({ seed: event.target.value })}
                aria-label="随机种子"
              />
            </Field>
            <Field label="HDBSCAN min_cluster_size" hint="≥ 2 且不能大于记录数；默认 5。">
              <Input
                type="number"
                min={2}
                max={snapshot.records.length}
                step={1}
                value={form.hdbMinClusterSize}
                onChange={(event) => update({ hdbMinClusterSize: event.target.value })}
                aria-label="HDBSCAN min_cluster_size"
              />
            </Field>
            <Field label="HDBSCAN min_samples" hint="留空 = 自动（同 min_cluster_size）；填写时 ≥ 1。">
              <Input
                type="number"
                min={1}
                step={1}
                placeholder="自动"
                value={form.hdbMinSamples}
                onChange={(event) => update({ hdbMinSamples: event.target.value })}
                aria-label="HDBSCAN min_samples"
              />
            </Field>
            <Field label="cluster_selection_method">
              <select
                className={selectClass}
                value={form.hdbMethod}
                onChange={(event) => update({ hdbMethod: event.target.value as 'eom' | 'leaf' })}
                aria-label="HDBSCAN cluster selection method"
              >
                <option value="eom">eom（默认，较大簇）</option>
                <option value="leaf">leaf（更细的叶簇）</option>
              </select>
            </Field>
            <Field label="cluster_selection_epsilon" hint="0–1；默认 0（不合并）。">
              <Input
                type="number"
                min={0}
                max={1}
                step={0.01}
                value={form.hdbEpsilon}
                onChange={(event) => update({ hdbEpsilon: event.target.value })}
                aria-label="HDBSCAN cluster_selection_epsilon"
              />
            </Field>
            <label className="flex items-start gap-2 pt-6 text-[12.5px] leading-5 text-foreground">
              <input
                type="checkbox"
                className="mt-0.5 size-4 accent-[var(--primary)]"
                checked={form.hdbAllowSingle}
                onChange={(event) => update({ hdbAllowSingle: event.target.checked })}
              />
              <span>
                allow_single_cluster
                <span className="block text-[11.5px] text-muted-foreground">允许只有一个簇（默认关闭）</span>
              </span>
            </label>
          </div>
        </section>

        <section className="border-t border-border-subtle pt-6">
          <SectionHeading
            title="二维展示 UMAP（只用于散点图）"
            description="另做一次 2D UMAP，只用于 /runs/[id] 的散点展示。这里的坐标不会进入 HDBSCAN，也不能作为类别权重。"
          />
          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="展示 n_neighbors" hint="默认 15。">
              <Input
                type="number"
                min={2}
                max={200}
                step={1}
                value={form.visNNeighbors}
                onChange={(event) => update({ visNNeighbors: event.target.value })}
                aria-label="展示 UMAP n_neighbors"
              />
            </Field>
            <Field label="展示 min_dist" hint="默认 0.15。">
              <Input
                type="number"
                min={0}
                max={1}
                step={0.01}
                value={form.visMinDist}
                onChange={(event) => update({ visMinDist: event.target.value })}
                aria-label="展示 UMAP min_dist"
              />
            </Field>
            <Field label="展示 metric">
              <select
                className={selectClass}
                value={form.visMetric}
                onChange={(event) => update({ visMetric: event.target.value as RunMetric })}
                aria-label="展示 UMAP metric"
              >
                <option value="cosine">cosine</option>
                <option value="euclidean">euclidean</option>
              </select>
            </Field>
          </div>
        </section>

        <div className="border-t border-border-subtle pt-5">
          {errors.length > 0 ? (
            <Alert tone="warning" title="请先修正以下问题" className="mb-3">
              <ul className="list-disc space-y-0.5 pl-4">
                {errors.map((error) => (
                  <li key={error}>{error}</li>
                ))}
              </ul>
            </Alert>
          ) : null}
          {submitError ? (
            <Alert tone="danger" title="创建运行失败" className="mb-3">
              <span className="whitespace-pre-line">{submitError}</span>
            </Alert>
          ) : null}
          {mlUnavailable ? (
            <Alert tone="warning" className="mb-3">
              本地计算服务未就绪，暂时不能启动运行。请根据页面顶部提示启动服务或修复模型/环境，然后点击「重新检查」。
            </Alert>
          ) : null}
          <div className="flex flex-wrap items-center gap-3">
            <Button onClick={() => void handleSubmit()} disabled={submitting || mlUnavailable || preflightLoading}>
              {submitting ? <Loader2 className="animate-spin" /> : <Play />}
              {submitting ? '正在创建…' : '启动聚类运行'}
            </Button>
            <span className="text-[12px] leading-5 text-muted-foreground">
              创建后会立即在后台依次执行 4 个阶段，页面实时显示进度；失败可重试，已完成阶段会复用缓存。
            </span>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
