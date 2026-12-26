export interface LevelTool {
  label: string;
  note: string;
  reps: string;
}

export interface LevelStep {
  title: string;
  note: string;
}

export interface LevelLog {
  label: string;
  note: string;
}

export interface LevelPage {
  id: string;
  level: string;
  name: string;
  quote: string;
  passLine: string;
  tools: LevelTool[];
  steps: LevelStep[];
  logs: LevelLog[];
  score: string;
  nextLabel: string;
  next: string;
}

export interface ReferenceGroup {
  title: string;
  refs: { who: string; title: string; href: string }[];
}

export const CHAPTER_ONE = {
  title: "评分标准：五级怎么分",
  lede: "评估一个人用 AI 做研发，重要线索是：接到任务以后怎么拆、怎么干、怎么验，出了错谁来兜底。",
  positions: [
    { label: "任务", note: "AI 能接多大" },
    { label: "工具", note: "它能连续做到哪一步" },
    { label: "人", note: "在哪里必须出现" },
    { label: "证据", note: "谁能够证明结果正确" },
  ],
  rows: [
    {
      level: "L1",
      role: "AI 辅助程序员",
      ai: "补全代码、回答问题、生成局部代码。",
      human: "拆任务、选方案、拼代码、跑测试、提交。",
      limit: "AI 只能帮局部",
    },
    {
      level: "L2",
      role: "对话式 AI 程序员",
      ai: "在 Agent 里持续执行，按人的纠正推进。",
      human: "持续下指令、审批、纠偏、复查。",
      limit: "人要随时跟进",
    },
    {
      level: "L3",
      role: "工程化 AI 程序员",
      ai: "调用场景能力包，独立完成同类任务。",
      human: "建包、给输入、处理例外、检查结果。",
      limit: "能力复用与质量验证",
    },
    {
      level: "L4",
      role: "AI 并行交付工程师",
      ai: "多个 Agent 并行执行不同工作包，交付多个功能。",
      human: "拆任务、定依赖、管接口、集成验收。",
      limit: "任务拆分、并行度与质量控制",
    },
    {
      level: "L5",
      role: "AI 自主交付工程师",
      ai: "从工程目标出发，自主规划、执行、纠错，提交验收。",
      human: "定目标、划边界、审计划、验结果、签字。",
      limit: "授权边界与交付可信度",
    },
  ],
  rule: "这套方案采用等级制，不做加权总分。某一级在三个同类任务里稳定成立，才按那一级记；证据不足，退回上一级。",
  actions: ["选一个完整任务", "看过程", "验结果", "定等级"],
};

export const LEVEL_PAGES: Record<string, LevelPage> = {
  "standard-l1": {
    id: "standard-l1",
    level: "L1",
    name: "AI 辅助程序员",
    quote: "AI 帮一段，人管全程。",
    passLine:
      "AI 只参与局部工作，设计、整合、测试和提交都由人完成；去掉 AI，人的工作方式仍然成立，只是慢一些。",
    tools: [
      {
        label: "编辑器内补全",
        note: "根据光标前后的代码和注释给出下一行、下一段或改写建议，人逐条接受或拒绝。",
        reps: "Copilot · Cursor Tab · JetBrains AI · Windsurf Tab",
      },
      {
        label: "代码解释与问答",
        note: "解释报错、函数、库和接口用法；围绕一段代码回答“为什么错”“怎么写更合适”。",
        reps: "Copilot Chat · Cursor Chat · Warp 终端问答",
      },
      {
        label: "局部生成",
        note: "按语言和框架生成函数、测试片段、查询语句；通常只覆盖一段，很少是一整套仓库改动。",
        reps: "Copilot · Cursor · JetBrains AI · Windsurf",
      },
    ],
    steps: [
      { title: "把任务切小", note: "切成 AI 能接得住的局部问题" },
      { title: "把局部上下文给准", note: "文件、选区、报错和边界" },
      { title: "让 AI 出候选，人来判断", note: "比较一两个候选，不接受看不懂的代码" },
      { title: "人整合、验证、提交", note: "接口、命名、测试和构建都由人做" },
    ],
    logs: [
      { label: "会话结构", note: "大量短请求；一个请求只处理一个小问题" },
      { label: "上下文范围", note: "当前文件、选区、一个报错片段" },
      { label: "工具动作", note: "很少或没有连续执行循环" },
      { label: "人的动作", note: "人始终在操作位：写、跑、修、提交" },
      { label: "质量证据", note: "测试或构建由人触发、由人判断" },
    ],
    score:
      "AI 只碰局部；关键步骤由人做；结果由人验证。高风险区域把 AI 限定在局部辅助，是合理选择。",
    nextLabel: "往下一级",
    next: "当人开始把一整段修改交给 Agent，在对话里连续指挥，工作方式就进入了 L2。",
  },
  "standard-l2": {
    id: "standard-l2",
    level: "L2",
    name: "对话式 AI 程序员",
    quote: "AI 开始连续动手，每一步有人看着。",
    passLine:
      "一个任务在一段持续对话里推进；人随时确认、纠正、退回；人离开，任务就停下。",
    tools: [
      {
        label: "项目级上下文",
        note: "读取当前仓库、文件、选区和命令输出，在多轮对话中保留任务状态。",
        reps: "Claude Code · Copilot Agent · Codex · Cursor",
      },
      {
        label: "连续执行",
        note: "编辑文件、运行命令和测试、查看改动，再根据结果继续；人可随时暂停或改指令。",
        reps: "Claude Code · Copilot coding agent · Codex · Cursor",
      },
      {
        label: "可控与可恢复",
        note: "有计划、审批、中断、回退点和改动审查；出了问题能回到上一个可接受的状态。",
        reps: "计划模式 · 回退点 · 权限设置 · 审批",
      },
    ],
    steps: [
      { title: "把目标说成可检查的任务", note: "要改什么、在哪个仓库、什么算通过" },
      { title: "先看计划，再让它动手", note: "计划不对，先改计划" },
      { title: "边执行边检查", note: "看改动、命令和测试输出，方向偏了立即打断" },
      { title: "纠偏与回退", note: "指出具体错误；必要时回到回退点" },
      { title: "人复查后提交", note: "AI 说“完成”不算验收" },
    ],
    logs: [
      { label: "会话结构", note: "一个任务落在一条较长的会话里" },
      { label: "人的介入", note: "执行中间不断指路、审批、打断、回退" },
      { label: "上下文", note: "人持续补报错、文件、业务" },
      { label: "复用", note: "同类任务仍要重新解释步骤" },
      { label: "质量证据", note: "测试出现，最后仍由人验收" },
    ],
    score:
      "有行动循环；人在执行中间介入；离开人，任务会停。工具能力再强，实际工作方式仍由授权和分工决定。",
    nextLabel: "往下一级",
    next: "如果同样的步骤每次都要重讲，下一步自然就是把它打包。L3 解决的是“下一次不用从头教”。",
  },
  "standard-l3": {
    id: "standard-l3",
    level: "L3",
    name: "工程化 AI 程序员",
    quote: "把好办法打包，让 AI 按套路完成。",
    passLine:
      "换一个同类任务，只换输入，不重写流程；AI 能自己跑检查并留下可复查的证据。",
    tools: [
      {
        label: "可复用的能力包",
        note: "把规则、步骤、样例、模板、脚本和检查清单打包；按需加载或直接调用。",
        reps: "Claude Code Skills · AGENTS.md · Cursor Rules · Copilot 指令",
      },
      {
        label: "连接真实工具",
        note: "通过 MCP、插件、CLI 或接口接入仓库、数据库、浏览器和工单系统。",
        reps: "MCP · 插件 · CLI · SDK",
      },
      {
        label: "自动验证",
        note: "按包内约定运行测试、构建、类型检查和浏览器检查，失败后读取输出并修正。",
        reps: "hooks · 验证循环 · 测试 / 构建",
      },
      {
        label: "把质量写进流程",
        note: "关键步骤有 hook、权限规则和审批，不能只靠提示词。",
        reps: "hooks · 权限模式 · 审批",
      },
    ],
    steps: [
      { title: "认出任务类型", note: "已有包就选包；没有，就判断是否值得封装" },
      { title: "给输入，不重讲步骤", note: "目标、范围、素材、验收和例外" },
      { title: "让 Agent 执行并自检", note: "按包跑检查，人看关键节点" },
      { title: "人检查结果和例外", note: "不符合包，就补包或按例外处理" },
      { title: "把新经验回写能力包", note: "规则、脚本、测试，下一次更省人" },
    ],
    logs: [
      { label: "任务入口", note: "目标、输入、验收标准；开头结构相似" },
      { label: "能力调用", note: "同一个包换输入，有版本或改动轨迹" },
      { label: "验证循环", note: "执行 → 失败 → 读取 → 修改 → 重跑" },
      { label: "人的位置", note: "集中在开局、例外和收尾" },
      { label: "可复制性", note: "至少三个同类独立任务仍稳定" },
    ],
    score:
      "换输入，不换流程；检查能自动跑；结果和失败都留下证据。只有一个人会用的方法，还停留在个人经验层面。",
    nextLabel: "往下一级",
    next: "当一个能力包能稳定交付一类任务之后，新的瓶颈会变成：能不能同时开多条线。",
  },
  "standard-l4": {
    id: "standard-l4",
    level: "L4",
    name: "AI 并行交付工程师",
    quote: "一个人，带一支 AI 小队。",
    passLine:
      "至少两个 Agent 真并行干活，产出能合在一起，集成后仍通过验证；人的主要精力在拆解、依赖和集成。",
    tools: [
      {
        label: "多 Agent / 多会话",
        note: "每个任务独立上下文、状态和负责人；同时运行多个会话或子 Agent。",
        reps: "子 Agent · 并行会话 · Agent 团队",
      },
      {
        label: "环境隔离",
        note: "独立分支、工作树或沙箱；一个 Agent 改坏文件不影响其他 Agent。",
        reps: "worktree · 沙箱 · 隔离工作区",
      },
      {
        label: "依赖与协调",
        note: "写清任务依赖、接口和完成条件；阻塞能升级，人能在关键点介入。",
        reps: "任务清单 · 接口约定 · 阻塞升级",
      },
      {
        label: "集成与质量关卡",
        note: "合并多路改动、解冲突、跑完整测试和 CI，再按统一标准验收。",
        reps: "PR · CI · 整套测试",
      },
    ],
    steps: [
      { title: "拆任务图", note: "工作包、依赖、接口、边界和验收" },
      { title: "搭并行环境", note: "分支、工作树、沙箱、权限和时限" },
      { title: "先定接口，再并行", note: "数据结构、接口、命名、文件边界" },
      { title: "并行推进，盯阻塞", note: "不逐行指挥；接口一变先停相关 Agent" },
      { title: "集成、验证、回顾", note: "合并、解冲突、跑全套检查" },
    ],
    logs: [
      { label: "同时运行", note: "多个 Agent 或会话在同一时间段运行" },
      { label: "任务与依赖", note: "任务清单、分工、前置任务、阻塞升级" },
      { label: "环境隔离", note: "不同分支、工作树或沙箱" },
      { label: "人的位置", note: "规划、接口、阻塞、集成" },
      { label: "集成事件", note: "合并、解冲突、整套测试通过" },
    ],
    score:
      "任务拆得开；Agent 真并行；产出合得拢；集成后还能通过验证。五个窗口问同一件事，只算同时开工。",
    nextLabel: "往下一级",
    next: "当任务拆分、并行和集成都成熟，人的位置还会继续后移：从拆任务，到给目标。",
  },
  "standard-l5": {
    id: "standard-l5",
    level: "L5",
    name: "AI 自主交付工程师",
    quote: "人给目标，AI 跑完一整程。",
    passLine:
      "只给目标和边界，Agent 能自己拆计划、执行、遇错重试、提交验收；人主要处理例外和最终签字，全程有可审计的记录。",
    tools: [
      {
        label: "目标级规划",
        note: "接受目标或任务单，自拟计划、任务拆分和验收办法；执行中能改计划。",
        reps: "目标模式 · 云端任务 · 任务单",
      },
      {
        label: "长时执行与自纠错",
        note: "连续调用工具、跑测试、读失败、修改、再跑；没有逐步指令也能推进。",
        reps: "云端会话 · 后台 Agent · 自动重试",
      },
      {
        label: "权限与安全边界",
        note: "权限模式、沙箱、审批和范围限制；高风险动作必须由人确认。",
        reps: "权限模式 · 沙箱 · 审批",
      },
      {
        label: "交付与审计",
        note: "PR、提交记录、测试记录、变更说明和回滚路径；过程可复查、失败可恢复。",
        reps: "PR · 测试报告 · 变更说明 · 回滚",
      },
    ],
    steps: [
      { title: "写清目标和完成定义", note: "要解决什么、什么算完成、什么不能动" },
      { title: "审 Agent 的计划和风险", note: "怎么拆、需要什么权限、会影响什么" },
      { title: "设边界、预算和检查点", note: "仓库、命令、时限、审批和回滚" },
      { title: "在边界内跑，盯异常", note: "不逐行指挥；越界或重复失败就停" },
      { title: "按事先标准验收", note: "验收、抽查、签收、退回并记录" },
    ],
    logs: [
      { label: "开局", note: "目标、验收标准、边界；没有逐步操作清单" },
      { label: "计划", note: "Agent 自拟计划或任务拆分，失败后修改" },
      { label: "执行", note: "长段工具调用、命令、测试和失败重试" },
      { label: "人的位置", note: "审批、边界澄清、计划调整和最终验收" },
      { label: "交付", note: "PR、测试报告、变更说明、回滚路径" },
    ],
    score:
      "目标能接住；过程能自转；边界和证据兜得住；人只处理例外和验收。完全无人值守，也不能自动算作可交付。",
    nextLabel: "最后一句",
    next: "L5 是这套尺子的上端，也是争议最大的地方。工具还会继续变强，但交付责任、授权边界和验收证据不会自动消失。",
  },
};

export const REFERENCE_GROUPS: ReferenceGroup[] = [
  {
    title: "分级与评测方法",
    refs: [
      {
        who: "Morris et al. (2023/2024)",
        title: "Levels of AGI for Operationalizing Progress on the Path to AGI",
        href: "https://arxiv.org/abs/2311.02462",
      },
      {
        who: "Kapoor et al. (2024)",
        title: "AI Agents That Matter",
        href: "https://arxiv.org/abs/2407.01502",
      },
    ],
  },
  {
    title: "L1 · 补全与局部辅助",
    refs: [
      {
        who: "Ziegler et al. (2022)",
        title: "Productivity Assessment of Neural Code Completion",
        href: "https://arxiv.org/abs/2205.06537",
      },
      {
        who: "Peng et al. (2023)",
        title: "The Impact of AI on Developer Productivity: Evidence from GitHub Copilot",
        href: "https://arxiv.org/abs/2302.06590",
      },
      {
        who: "Becker et al. (2025)",
        title: "Measuring the Impact of Early-2025 AI on Experienced Open-Source Developer Productivity",
        href: "https://arxiv.org/abs/2507.09089",
      },
    ],
  },
  {
    title: "L2 · 对话式 Agent 与执行循环",
    refs: [
      {
        who: "Yao et al. (2022)",
        title: "ReAct: Synergizing Reasoning and Acting in Language Models",
        href: "https://arxiv.org/abs/2210.03629",
      },
      {
        who: "Shinn et al. (2023)",
        title: "Reflexion: Language Agents with Verbal Reinforcement Learning",
        href: "https://arxiv.org/abs/2303.11366",
      },
      {
        who: "Wang et al. (2024)",
        title: "Executable Code Actions Elicit Better LLM Agents",
        href: "https://arxiv.org/abs/2402.01030",
      },
      {
        who: "Yang et al. (2024)",
        title: "SWE-agent: Agent-Computer Interfaces Enable Automated Software Engineering",
        href: "https://arxiv.org/abs/2405.15793",
      },
    ],
  },
  {
    title: "L3 · 能力复用、验证与工程化",
    refs: [
      {
        who: "Jimenez et al. (2024)",
        title: "SWE-bench: Can Language Models Resolve Real-World GitHub Issues?",
        href: "https://arxiv.org/abs/2310.06770",
      },
      {
        who: "Xia et al. (2024)",
        title: "Agentless: Demystifying LLM-based Software Engineering Agents",
        href: "https://arxiv.org/abs/2407.01489",
      },
      {
        who: "Wang et al. (2023)",
        title: "Voyager: An Open-Ended Embodied Agent with Large Language Models",
        href: "https://arxiv.org/abs/2305.16291",
      },
    ],
  },
  {
    title: "L4 · 多 Agent 并行与协作",
    refs: [
      {
        who: "Cemri et al. (2025)",
        title: "Why Do Multi-Agent LLM Systems Fail?",
        href: "https://arxiv.org/abs/2503.13657",
      },
      {
        who: "Anthropic (2025)",
        title: "How we built our multi-agent research system",
        href: "https://www.anthropic.com/research/multi-agent-research-system",
      },
    ],
  },
  {
    title: "L5 · 目标级自主与长程交付",
    refs: [
      {
        who: "Kwa et al. (2025)",
        title: "Measuring AI Ability to Complete Long Software Tasks",
        href: "https://arxiv.org/abs/2503.14499",
      },
      {
        who: "Wang et al. (2024)",
        title: "OpenHands: An Open Platform for AI Software Developers as Generalist Agents",
        href: "https://arxiv.org/abs/2407.16741",
      },
    ],
  },
];
