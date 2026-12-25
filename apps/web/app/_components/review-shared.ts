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
import { auditActionLabel } from '@workbench/contracts';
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


/** 复核 UI 共用的草稿转换、名称查找、审计徽标与历史动作文案。 */
export const REASON_LABELS: Record<SampleReason, { label: string; tone: UiBadgeTone }> = {
  random: { label: '随机', tone: 'neutral' },
  representative: { label: '代表', tone: 'primary' },
  diverse: { label: '差异', tone: 'info' },
  manual: { label: '人工加入', tone: 'warning' },
};

export const CONFIDENCE_LABELS: Record<string, string> = {
  high: '高置信',
  medium: '中置信',
  low: '低置信',
};

export const ACCEPT_SOURCE_LABELS: Record<string, string> = {
  suggestion: '接受 LLM 建议',
  'existing-label': '使用已有标签',
  'manual-label': '手工命名',
};

export const HISTORY_ACTION_LABELS: Record<string, string> = {
  generate: '懒生成',
  regenerate: '重新生成',
  replace: '人工调整',
};

export function auditTone(action: AuditAction): UiBadgeTone {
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

export interface DraftFields {
  name: string;
  definition: string;
  includeWhen: string;
  excludeWhen: string;
}

export const EMPTY_DRAFT: DraftFields = {
  name: '',
  definition: '',
  includeWhen: '',
  excludeWhen: '',
};

export function draftFromLabel(label: LabelDefinition): DraftFields {
  return {
    name: label.name,
    definition: label.definition,
    includeWhen: label.includeWhen.join('\n'),
    excludeWhen: label.excludeWhen.join('\n'),
  };
}

export function draftFromSuggestion(suggestion: LlmSuggestion): DraftFields {
  return {
    name: suggestion.name,
    definition: suggestion.definition,
    includeWhen: suggestion.includeWhen.join('\n'),
    excludeWhen: suggestion.excludeWhen.join('\n'),
  };
}

export function splitConditions(value: string): string[] {
  return value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

export function toLabelDraft(fields: DraftFields) {
  return {
    name: fields.name.trim(),
    definition: fields.definition.trim(),
    includeWhen: splitConditions(fields.includeWhen),
    excludeWhen: splitConditions(fields.excludeWhen),
  };
}

export function optionalNote(note: string): string | undefined {
  const trimmed = note.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export const NEW_LABEL_CHOICE = '__new_label__';

export function labelNameOf(labels: LabelDefinition[], labelId: string | null): string {
  if (!labelId) return '未标注';
  return labels.find((label) => label.id === labelId)?.name ?? labelId;
}

/** 票 04：按种子拆分混合簇（先预览、再确认；确认才写子组与标签）。 */
