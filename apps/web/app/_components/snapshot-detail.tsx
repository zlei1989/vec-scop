'use client';

import type { FieldProfile, InvalidLineReason, Snapshot } from '@vec-scope/contracts';
import {
  Alert,
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  cn,
} from '@vec-scope/ui';
import { ChevronRight, Columns3, FileText, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { formatDateTime, formatNumber, formatPercent } from '../_lib/format';

const INVALID_REASON_LABEL: Record<InvalidLineReason, string> = {
  empty: '空行',
  invalid_json: '非 JSON',
  not_object: '顶层非对象',
};

const PREVIEW_LIMIT = 100;

type DetailTab = 'validation' | 'fields' | 'records';

const TABS: Array<{ id: DetailTab; label: string }> = [
  { id: 'validation', label: '校验报告' },
  { id: 'fields', label: '字段发现' },
  { id: 'records', label: '行预览' },
];

function StatsStrip({ snapshot }: { snapshot: Snapshot }) {
  const stats = snapshot.stats;
  const items = [
    { label: '总行数', value: formatNumber(stats.totalLines), warn: false },
    { label: '有效记录', value: formatNumber(stats.validRecords), warn: false },
    { label: '无效行', value: formatNumber(stats.invalidLines), warn: stats.invalidLines > 0 },
    {
      label: '重复业务 ID',
      value: formatNumber(stats.duplicateBusinessIdGroups),
      warn: stats.duplicateBusinessIdGroups > 0,
    },
    { label: '发现字段', value: formatNumber(stats.fieldCount), warn: false },
    {
      label: '记录级提示',
      value: formatNumber(stats.flaggedRecordCount),
      warn: stats.flaggedRecordCount > 0,
    },
  ];

  return (
    <dl className="grid grid-cols-2 gap-x-5 gap-y-4 rounded-xl border border-border-subtle bg-background/70 px-4 py-4 sm:grid-cols-3 lg:grid-cols-6">
      {items.map((item) => (
        <div key={item.label} className="min-w-0">
          <dt className="text-[12px] leading-5 text-muted-foreground">{item.label}</dt>
          <dd
            className={cn(
              'mt-0.5 text-[22px] font-semibold leading-7 tracking-[-0.02em] tabular-nums',
              item.warn ? 'text-warning' : 'text-foreground',
            )}
          >
            {item.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function ValidationPanel({ snapshot }: { snapshot: Snapshot }) {
  const { invalidLines, duplicateBusinessIds, recordFindings } = snapshot.validation;

  if (invalidLines.length === 0 && duplicateBusinessIds.length === 0 && recordFindings.length === 0) {
    return (
      <EmptyState
        icon={ShieldCheck}
        title="校验通过"
        description="所有行都是有效的 JSON 对象，没有重复的业务 ID，也没有记录级空文本/超长文本提示。这份快照已准备好供后续步骤使用。"
      />
    );
  }

  return (
    <div className="space-y-5">
      <section aria-labelledby="invalid-lines-title">
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
          <h3 id="invalid-lines-title" className="text-[13px] font-semibold text-foreground">
            无效行
            <span className="ml-1.5 font-normal tabular-nums text-muted-foreground">
              {formatNumber(invalidLines.length)}
            </span>
          </h3>
          <p className="text-[12px] text-muted-foreground">不会进入后续嵌入</p>
        </div>
        {invalidLines.length === 0 ? (
          <p className="rounded-xl border border-border-subtle bg-background/60 px-3.5 py-3 text-[13px] text-muted-foreground">
            没有无效行。
          </p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border-subtle">
            <table className="w-full min-w-[520px] border-collapse text-left text-[13px]">
              <thead className="bg-background/70 text-[12px] text-muted-foreground">
                <tr>
                  <th className="w-20 px-3 py-2 font-medium">行号</th>
                  <th className="w-32 px-3 py-2 font-medium">问题</th>
                  <th className="px-3 py-2 font-medium">原始内容</th>
                </tr>
              </thead>
              <tbody>
                {invalidLines.map((line) => (
                  <tr key={line.lineNumber} className="border-t border-border-subtle align-top">
                    <td className="px-3 py-2 tabular-nums text-muted-foreground">
                      {line.lineNumber}
                    </td>
                    <td className="px-3 py-2">
                      <Badge tone="warning" title={line.message}>
                        {INVALID_REASON_LABEL[line.reason]}
                      </Badge>
                    </td>
                    <td className="max-w-[360px] px-3 py-2">
                      <code
                        className="block truncate font-mono text-[12px] text-muted-foreground"
                        title={line.raw}
                      >
                        {line.reason === 'empty' ? '（空行）' : line.raw}
                      </code>
                      <span className="sr-only">{line.message}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-labelledby="duplicate-ids-title">
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
          <h3 id="duplicate-ids-title" className="text-[13px] font-semibold text-foreground">
            重复业务 ID
            <span className="ml-1.5 font-normal tabular-nums text-muted-foreground">
              {formatNumber(duplicateBusinessIds.length)}
            </span>
          </h3>
          <p className="text-[12px] text-muted-foreground">只警告，不覆盖记录</p>
        </div>
        {duplicateBusinessIds.length === 0 ? (
          <p className="rounded-xl border border-border-subtle bg-background/60 px-3.5 py-3 text-[13px] text-muted-foreground">
            没有重复业务 ID。
          </p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border-subtle">
            <table className="w-full min-w-[440px] border-collapse text-left text-[13px]">
              <thead className="bg-background/70 text-[12px] text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">业务 ID</th>
                  <th className="px-3 py-2 font-medium">出现行号</th>
                  <th className="w-24 px-3 py-2 font-medium">次数</th>
                </tr>
              </thead>
              <tbody>
                {duplicateBusinessIds.map((group) => (
                  <tr key={group.businessId} className="border-t border-border-subtle align-top">
                    <td className="px-3 py-2">
                      <code className="break-all font-mono text-[12px] text-foreground">
                        {group.businessId}
                      </code>
                    </td>
                    <td className="px-3 py-2 tabular-nums text-muted-foreground">
                      {group.lineNumbers.join('、')}
                    </td>
                    <td className="px-3 py-2 tabular-nums">{group.lineNumbers.length}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-labelledby="record-findings-title">
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
          <h3 id="record-findings-title" className="text-[13px] font-semibold text-foreground">
            记录级校验提示
            <span className="ml-1.5 font-normal tabular-nums text-muted-foreground">
              {formatNumber(recordFindings.length)}
            </span>
          </h3>
          <p className="text-[12px] text-muted-foreground">
            仍是有效记录；是否参与运行由运行前检查与用户选择决定，不自动排除
          </p>
        </div>
        {recordFindings.length === 0 ? (
          <p className="rounded-xl border border-border-subtle bg-background/60 px-3.5 py-3 text-[13px] text-muted-foreground">
            没有全字段为空或叶子字段超过 2000 字符的记录。
          </p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border-subtle">
            <table className="w-full min-w-[560px] border-collapse text-left text-[13px]">
              <thead className="bg-background/70 text-[12px] text-muted-foreground">
                <tr>
                  <th className="w-20 px-3 py-2 font-medium">行号</th>
                  <th className="w-32 px-3 py-2 font-medium">问题</th>
                  <th className="w-36 px-3 py-2 font-medium">字段</th>
                  <th className="px-3 py-2 font-medium">说明</th>
                </tr>
              </thead>
              <tbody>
                {recordFindings.map((finding, index) => (
                  <tr
                    key={`${finding.lineNumber}-${finding.kind}-${finding.field ?? ''}-${index}`}
                    className="border-t border-border-subtle align-top"
                  >
                    <td className="px-3 py-2 tabular-nums text-muted-foreground">
                      {finding.lineNumber}
                    </td>
                    <td className="px-3 py-2">
                      <Badge tone="warning">
                        {finding.kind === 'empty-record' ? '全字段为空' : '超长文本'}
                      </Badge>
                    </td>
                    <td className="px-3 py-2">
                      <code className="break-all font-mono text-[12px] text-foreground">
                        {finding.field ?? '—'}
                      </code>
                    </td>
                    <td className="px-3 py-2 leading-5 text-muted-foreground">{finding.message}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function FieldsPanel({ snapshot, fields }: { snapshot: Snapshot; fields: FieldProfile[] }) {
  if (fields.length === 0) {
    return (
      <EmptyState
        icon={Columns3}
        title="没有发现字段"
        description="没有有效记录，或有效记录都是空对象。"
      />
    );
  }

  return (
    <div>
      <div className="overflow-x-auto rounded-xl border border-border-subtle">
        <table className="w-full min-w-[560px] border-collapse text-left text-[13px]">
          <thead className="bg-background/70 text-[12px] text-muted-foreground">
            <tr>
              <th className="px-3 py-2 font-medium">字段路径</th>
              <th className="w-48 px-3 py-2 font-medium">填充率</th>
              <th className="px-3 py-2 font-medium">示例</th>
            </tr>
          </thead>
          <tbody>
            {fields.map((field) => (
              <tr key={field.path} className="border-t border-border-subtle align-top">
                <td className="px-3 py-2.5">
                  <code className="break-all font-mono text-[12px] text-foreground">
                    {field.path}
                  </code>
                </td>
                <td className="px-3 py-2.5">
                  <div className="flex items-center gap-2">
                    <span
                      className="h-1.5 w-14 shrink-0 overflow-hidden rounded-full bg-primary-soft"
                      aria-hidden="true"
                    >
                      <span
                        className="block h-full rounded-full bg-primary"
                        style={{ width: `${Math.round(field.fillRate * 100)}%` }}
                      />
                    </span>
                    <span className="tabular-nums text-[12.5px] text-foreground">
                      {formatPercent(field.fillRate)}
                    </span>
                    <span className="tabular-nums text-[12px] text-muted-foreground">
                      {field.fillCount}/{snapshot.stats.validRecords}
                    </span>
                  </div>
                </td>
                <td className="px-3 py-2.5">
                  {field.example === null ? (
                    <span className="text-[12.5px] text-muted-foreground">无填充示例</span>
                  ) : (
                    <span
                      className="block max-w-[380px] truncate text-[12.5px] text-muted-foreground"
                      title={field.example}
                    >
                      {field.example}
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2.5 text-[12px] leading-5 text-muted-foreground">
        填充率按有效记录计算；空字符串、仅空白和 null 不计入填充。字段路径支持点路径访问，可在后续步骤中用于构造文本视角。
      </p>
    </div>
  );
}

function RecordsPanel({ snapshot }: { snapshot: Snapshot }) {
  const records = snapshot.records;
  if (records.length === 0) {
    return (
      <EmptyState
        icon={FileText}
        title="没有可预览的有效记录"
        description="当前快照所有行都未通过校验。修正 JSONL 后重新导入会生成一个新快照，不会覆盖这一份。"
      />
    );
  }

  const preview = records.slice(0, PREVIEW_LIMIT);
  return (
    <div>
      <div className="overflow-hidden rounded-xl border border-border-subtle">
        {preview.map((record) => (
          <details
            key={record.lineNumber}
            className="group border-t border-border-subtle first:border-t-0"
          >
            <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 px-3.5 py-2.5 text-[13px] hover:bg-background/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/40 [&::-webkit-details-marker]:hidden">
              <ChevronRight
                className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-90"
                strokeWidth={1.9}
              />
              <span className="w-[58px] shrink-0 tabular-nums text-muted-foreground">
                第 {record.lineNumber} 行
              </span>
              {record.businessId !== null ? (
                <Badge tone="neutral" className="max-w-[200px]">
                  <span className="truncate font-mono text-[11px]">ID {record.businessId}</span>
                </Badge>
              ) : (
                <span className="text-[12px] text-muted-foreground">无业务 ID</span>
              )}
              <span className="min-w-0 flex-1 basis-40 truncate font-mono text-[12px] text-muted-foreground">
                {record.rawJson}
              </span>
            </summary>
            <div className="border-t border-border-subtle bg-background/60 px-4 py-3">
              <p className="mb-1.5 text-[12px] text-muted-foreground">
                原始 JSON · 来源第 {record.lineNumber} 行
              </p>
              <pre className="max-h-72 overflow-auto whitespace-pre-wrap break-all font-mono text-[12px] leading-5 text-foreground">
                {record.rawJson}
              </pre>
            </div>
          </details>
        ))}
      </div>
      <p className="mt-2.5 text-[12px] leading-5 text-muted-foreground">
        {records.length > preview.length
          ? `仅预览前 ${preview.length} 条有效记录，共 ${formatNumber(records.length)} 条。`
          : `共 ${formatNumber(records.length)} 条有效记录。`}
        行号对应原文件中的位置，无效行不会出现在这里。
      </p>
    </div>
  );
}

export function SnapshotDetail({
  snapshot,
  justImported = false,
}: {
  snapshot: Snapshot;
  justImported?: boolean;
}) {
  const [tab, setTab] = useState<DetailTab>('validation');
  const stats = snapshot.stats;
  const hasIssues = stats.invalidLines > 0 || stats.duplicateBusinessIdGroups > 0;
  const counts: Record<DetailTab, number> = {
    validation: snapshot.validation.invalidLines.length + snapshot.validation.duplicateBusinessIds.length,
    fields: snapshot.fields.length,
    records: snapshot.records.length,
  };

  return (
    <Card>
      <CardHeader className="items-start gap-y-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle className="break-words">{snapshot.filename ?? '粘贴的文本'}</CardTitle>
            <Badge tone="outline">{snapshot.sourceKind === 'upload' ? '上传文件' : '粘贴文本'}</Badge>
            {justImported ? <Badge tone="success">刚刚导入</Badge> : null}
          </div>
          <CardDescription className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
            <time dateTime={snapshot.createdAt} suppressHydrationWarning>
              {formatDateTime(snapshot.createdAt)}
            </time>
            <span aria-hidden="true">·</span>
            <span>快照</span>
            <code className="break-all text-[11.5px]">{snapshot.id}</code>
          </CardDescription>
        </div>
        {snapshot.businessIdField ? (
          <Badge
            tone="outline"
            className="max-w-full whitespace-normal break-all font-normal"
          >
            业务 ID 字段：<code className="font-mono">{snapshot.businessIdField}</code>
          </Badge>
        ) : (
          <span className="text-[12px] text-muted-foreground">未指定业务 ID 字段</span>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        <StatsStrip snapshot={snapshot} />
        {hasIssues ? (
          <Alert tone="warning" title="校验发现问题">
            {stats.invalidLines > 0
              ? `有 ${stats.invalidLines} 行未通过校验，不会进入后续嵌入。`
              : null}
            {stats.invalidLines > 0 && stats.duplicateBusinessIdGroups > 0 ? ' ' : null}
            {stats.duplicateBusinessIdGroups > 0
              ? `发现 ${stats.duplicateBusinessIdGroups} 组重复业务 ID，只作警告，所有记录仍保留在快照中。`
              : null}
          </Alert>
        ) : null}

        <div>
          <div
            role="group"
            aria-label="快照详情视图"
            className="flex flex-wrap gap-x-1 border-b border-border-subtle"
          >
            {TABS.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={active}
                  aria-controls="snapshot-detail-panel"
                  onClick={() => setTab(item.id)}
                  className={cn(
                    'relative -mb-px inline-flex h-10 items-center gap-1.5 border-b-2 px-3 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/40',
                    active
                      ? 'border-primary text-foreground'
                      : 'border-transparent text-muted-foreground hover:text-foreground',
                  )}
                >
                  {item.label}
                  <span
                    className={cn(
                      'rounded-full px-1.5 text-[11px] leading-[18px] tabular-nums',
                      active
                        ? 'bg-primary-soft text-primary'
                        : 'bg-background text-muted-foreground',
                    )}
                  >
                    {formatNumber(counts[item.id])}
                  </span>
                </button>
              );
            })}
          </div>
          <div
            id="snapshot-detail-panel"
            aria-label={TABS.find((item) => item.id === tab)?.label}
            className="pt-4"
          >
            {tab === 'validation' ? <ValidationPanel snapshot={snapshot} /> : null}
            {tab === 'fields' ? <FieldsPanel snapshot={snapshot} fields={snapshot.fields} /> : null}
            {tab === 'records' ? <RecordsPanel snapshot={snapshot} /> : null}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
