import { SceneFrame } from "../../components/SceneFrame";

const gates = [
  {
    id: "L1",
    name: "AI 辅助程序员",
    must: [
      "补全和短问答为主；AI 只碰局部",
      "没有稳定的工具循环",
      "整合、测试、提交由人做",
    ],
    veto: ["已经出现稳定执行循环 → 按 L2 继续看"],
  },
  {
    id: "L2",
    name: "对话式 AI 程序员",
    must: [
      "一个任务在长会话内推进",
      "存在工具执行循环",
      "人频繁在中间纠偏、审批",
      "每次仍要人搬运上下文",
    ],
    veto: ["只有对话、没有工具行动，按 L1 看；偶尔一次长会话不算稳定"],
  },
  {
    id: "L3",
    name: "工程化 AI 程序员",
    must: [
      "至少 3 个同类独立任务",
      "同一能力包 / 规则包换输入复用",
      "机器验证循环有真实工具结果",
      "人的消息集中在开局、例外、收尾",
    ],
    veto: ["复制提示词不算能力包；没有验证闭环不算；只有一个人能用只算个人经验"],
  },
  {
    id: "L4",
    name: "AI 并行交付工程师",
    must: [
      "人给出任务图、依赖和接口",
      "多个独立任务并行执行",
      "分支 / worktree / 沙箱隔离",
      "合并后整套检查通过；人做拆解、接口、集成",
    ],
    veto: ["多窗口问同一件事、各写各的、没有合并验证，只算同时开工"],
  },
  {
    id: "L5",
    name: "AI 自主交付工程师",
    must: [
      "开局给目标、验收、边界",
      "Agent 自拟计划并会改计划",
      "长段无人介入的执行与自纠错",
      "人只审批、处理例外、验收",
      "有交付和审计记录",
    ],
    veto: [
      "靠“自动批准”不算自主；无计划 / 无交付 / 无回滚证据不算",
      "完全无人值守不自动等于 L5",
    ],
  },
];

export function Gates() {
  return (
    <SceneFrame
      title={
        <>
          五级门槛，<span className="accent">先摆在桌上</span>
        </>
      }
      lede={
        <>
          定级从 L1 往上逐级对照。每一级要同时看到这些证据；某一级在
          <span className="em">三个同类任务</span>里稳定成立，才按那一级记。
        </>
      }
      footnote="这是「日志门槛」的演示版，不是一套新的评分表；阈值要按任务类型与风险偏好校准。没有人工复核，页面只给候选。"
    >
      <div className="gates">
        <div className="gates-head">
          <span className="gates-head-level">等级</span>
          <span>必须同时看到</span>
          <span>典型否决 / 降级</span>
          <span className="gates-head-tag">演示规则</span>
        </div>

        {gates.map((gate) => (
          <div className="gate-row" key={gate.id}>
            <div className="gate-level">
              <span className="gate-level-id">{gate.id}</span>
              <span className="gate-level-name">{gate.name}</span>
            </div>
            <ul className="gate-list">
              {gate.must.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            <ul className="gate-list gate-veto">
              {gate.veto.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        ))}

        <div className="gates-note">
          <span className="gates-note-strong">没有机会 ≠ 没有能力</span>
          <span>多窗口不等于并行，自动批准不等于自主，复制提示词不等于能力包。</span>
          <span className="gates-note-right">L1 → L5 · 逐级往上</span>
        </div>
      </div>
    </SceneFrame>
  );
}
