import type { SystemAuditAction } from './audit';
import type { AuditAction } from './review';

/**
 * 审计动作的唯一中文展示映射。服务端统一审计视图与复核页徽标都从这里读取，
 * 新增 AuditAction 时 TypeScript 的 Record<AuditAction, string> 会强制同时补上文案。
 */
export const REVIEW_AUDIT_ACTION_LABELS: Record<AuditAction, string> = {
  'samples-generated': '生成样本',
  'samples-regenerated': '重新生成样本',
  'sample-replaced': '调整样本',
  'suggestion-requested': '请求建议',
  'suggestion-succeeded': '建议成功',
  'suggestion-failed': '建议失败',
  'suggestion-rejected': '拒绝建议',
  'label-created': '创建标签',
  'label-updated': '更新标签',
  'subgroup-label-updated': '修改子组标签',
  'cluster-label-accepted': '接受簇标签',
  'row-override-set': '设置行覆写',
  'row-override-cleared': '清除行覆写',
  'split-applied': '应用种子拆分',
  'protected-pair-created': '建立保护对',
  'protected-pair-updated': '更换保护对锚点',
  'protected-pair-removed': '撤回保护对',
  'subgroups-carried': '继承复核子组',
};

export const SYSTEM_AUDIT_ACTION_LABELS: Record<SystemAuditAction, string> = {
  'settings-updated': '更新 LLM 设置',
  'predictor-published': '发布预测版本',
  'test-recorded': '记录一次测试',
  'test-feedback-recorded': '记录人工判定',
  'correction-created': '进入纠错池',
};

const ACTION_LABELS: Record<string, string> = {
  ...REVIEW_AUDIT_ACTION_LABELS,
  ...SYSTEM_AUDIT_ACTION_LABELS,
};

/** 未知动作回退到原始 action，保证历史/扩展事件仍可读。 */
export function auditActionLabel(action: string): string {
  return ACTION_LABELS[action] ?? action;
}
