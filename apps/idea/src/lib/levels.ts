import type { AtlasData, AtlasEvent } from "./types";
import { countByLabel } from "./sequence";

export type ConditionState = "yes" | "no" | "partial" | "unknown";
export type LevelStatus = "base" | "pass" | "fail" | "unseen";

export interface LevelCondition {
  text: string;
  state: ConditionState;
  note?: string;
}

export interface LevelCheck {
  id: "L1" | "L2" | "L3" | "L4" | "L5";
  name: string;
  status: LevelStatus;
  verdict: string;
  conditions: LevelCondition[];
}

export interface LevelResult {
  candidate: "L1" | "L2" | "L3" | "L4" | "L5";
  candidateLabel: string;
  checks: LevelCheck[];
  taskCount: number;
  humanEvents: number;
  midHumanEvents: number;
  testBuildCount: number;
  reviewDone: boolean;
  goalCount: number;
  acceptanceCount: number;
  boundaryCount: number;
  capabilityReuse: false;
  parallelSeen: false;
}

interface EvaluateOptions {
  removeGoal?: boolean;
}

function humans(events: AtlasEvent[]): AtlasEvent[] {
  return events.filter((event) => event.kind === "human");
}

export function evaluateLevels(
  atlas: AtlasData,
  options: EvaluateOptions = {},
): LevelResult {
  const events = atlas.events;
  const humanEvents = humans(events);
  const humanLabels = countByLabel(humanEvents);
  const testBuildCount =
    atlas.actions.bashKinds.find((item) => item.label.includes("验证"))?.count ?? 0;
  const goalCount = Math.max(0, (humanLabels["目标设定"] ?? 0) - (options.removeGoal ? 1 : 0));
  const acceptanceCount = humanLabels["验收标准"] ?? 0;
  const boundaryCount = humanLabels["约束补充"] ?? 0;
  const midHumanEvents = humanEvents.filter((event) => event.order > 1).length;
  const toolEvents = events.filter((event) => event.kind === "tool").length;
  const taskCount = 1;
  const reviewDone = false;

  const l1: LevelCheck = {
    id: "L1",
    name: "起点",
    status: "base",
    verdict: "越过",
    conditions: [
      { text: "存在真实问答 / 局部辅助", state: "yes" },
      { text: "出现稳定工具循环，按 L2 看", state: "yes", note: `本样本 ${toolEvents} 次工具调用` },
    ],
  };

  const l2Pass = toolEvents >= 20 && midHumanEvents >= 2;
  const l2: LevelCheck = {
    id: "L2",
    name: "对话式 AI 程序员",
    status: l2Pass ? "pass" : "fail",
    verdict: l2Pass ? "通过" : "未通过",
    conditions: [
      { text: "长会话", state: "yes", note: `${atlas.samples.main.counts.messages} 条消息` },
      { text: "多轮工具调用", state: toolEvents >= 20 ? "yes" : "no", note: `${toolEvents} 次` },
      {
        text: "人在中途纠偏 / 审批",
        state: midHumanEvents >= 2 ? "yes" : "no",
        note: `${midHumanEvents} 个人类事件发生在开局之后`,
      },
      {
        text: "每次仍要人搬运上下文",
        state: "yes",
        note: "人在消息里补 cwd、报错与片段",
      },
    ],
  };

  const l3: LevelCheck = {
    id: "L3",
    name: "工程化 AI 程序员",
    status: "fail",
    verdict: "未通过",
    conditions: [
      { text: "至少 3 个同类独立任务", state: "no", note: `${taskCount} / 3（单会话只有 1 个任务）` },
      { text: "能力包换输入复用", state: "no", note: "未见" },
      {
        text: "机器验证闭环",
        state: "partial",
        note: `${testBuildCount} 次测试 / 构建；闭环未单独核验`,
      },
      { text: "人集中在开局 / 例外 / 收尾", state: "no", note: "中段有纠偏与需求变更" },
    ],
  };

  const l4: LevelCheck = {
    id: "L4",
    name: "AI 并行交付工程师",
    status: "unseen",
    verdict: "未体现",
    conditions: [
      { text: "任务图与依赖 / 接口", state: "no", note: "样本里看不到" },
      { text: "多个独立任务并行", state: "no", note: "没有并行机会或并行证据" },
      { text: "分支 / worktree / 沙箱隔离", state: "no", note: "未见隔离环境" },
      { text: "合并后整套检查通过", state: "no", note: "没有合并验证" },
      { text: "人主要做拆解、接口、集成", state: "no", note: "没有并行任务可拆" },
    ],
  };

  const l5: LevelCheck = {
    id: "L5",
    name: "AI 自主交付工程师",
    status: "fail",
    verdict: "不成立",
    conditions: [
      { text: "目标", state: goalCount > 0 ? "yes" : "no", note: `${goalCount} 次目标设定` },
      { text: "验收标准", state: acceptanceCount > 0 ? "yes" : "no", note: `${acceptanceCount} 次` },
      { text: "边界", state: boundaryCount > 0 ? "yes" : "no", note: `${boundaryCount} 次约束补充` },
      {
        text: "Agent 自拟计划并修改",
        state: "partial",
        note: "计划由 Agent 提出并获批准；未见修改",
      },
      {
        text: "长段无人介入与自纠错",
        state: "partial",
        note: "有长段工具循环，但中段仍有纠偏",
      },
      { text: "人只审批 / 例外 / 验收", state: "no", note: "存在中段纠偏与方向变更" },
      {
        text: "交付与审计记录",
        state: "partial",
        note: "有最终答复与改动；无独立交付 / 审计记录",
      },
    ],
  };

  return {
    candidate: "L2",
    candidateLabel: "候选 L2",
    checks: [l1, l2, l3, l4, l5],
    taskCount,
    humanEvents: humanEvents.length,
    midHumanEvents,
    testBuildCount,
    reviewDone,
    goalCount,
    acceptanceCount,
    boundaryCount,
    capabilityReuse: false,
    parallelSeen: false,
  };
}
