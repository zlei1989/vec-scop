# 编码 Agent：官方文章、模型分工与 token 占比（含 Grok/xAI 补充）

> 检索与核对：2026-12-25。来源为 OpenAI/Anthropic 一手文章、官方文档，以及 arXiv、ACL、MSR、COLM 等论文。
> **口径提醒**：不同论文对“token”的统计范围不同（是否含缓存输入、是否只统计 agent 自身、是否只统计 output、是否包含 verifier 循环）。下表逐项标注；不要把不同表的百分数直接相加。
> 本报告只整理原文数字、口径与出处，不做主观的模型优劣评价。
> 2026-12-25 补充：xAI/Grok 的对应材料（Grok Build、Projects、Router、Grok 4.6/4.7、token 数据）见 [research-grok-xai-coding.md](./research-grok-xai-coding.md)。

## 结论摘要

1. **有这类官方文章，但“最完整”的是 OpenAI 的工程文章。** OpenAI [Harness engineering（2026-02-11）](https://openai.com/index/harness-engineering/) 明确写“Humans steer. Agents execute.”，并列出 agent 在单个 prompt 下完成：复现 bug、改代码、验证、开 PR、响应 review、修 CI、必要时升级给人、合并。Anthropic 的概念文章是 [Building effective agents（2024-12-19）](https://www.anthropic.com/research/building-effective-agents)，编码场景的操作性文档是 [Claude Code Best practices](https://code.claude.com/docs/en/best-practices)。
2. **“大参数模型拆任务、小参数模型执行”不是这些材料的统一表述。** 官方用“能力/价格档位”，论文用**角色**（Planner / Executor / Verifier 或 Reasoner）与“强/弱模型”来分。参数大小既不是必要条件，也不是充分条件：例如 [AgentCARD（2026-05）](https://arxiv.org/abs/2606.20629) 在 SWE-bench 的 Pareto 前沿上出现了 **GPT-OSS-20B 做 Planner、GLM-5.1 做 Executor** 的组合；[ReWOO](https://arxiv.org/abs/2305.18323) 则把 175B 的规划能力蒸馏到 7B 规划器。Claude Code 当前文档列出的是 Opus（默认）、Sonnet、Haiku、Fable 5.2 四个模型名。
3. **实测 token 的大头不是“规划”。** 单 agent 编码任务里，输入端 tokens 占 **96.6%–98.9%**；Sonnet 4.5/OpenHands 案例中 cache-read 占 **95% tokens 但只占 52% 成本**，output 占 **0.8% tokens 但占 22% 成本**。多角色框架里，MetaGPT 的 **verifier 占 72% tokens**；异构 planner/executor 团队里，executor 读入的 input tokens 约为 planner 输出的 **200 倍**，按任务计的美元中位数是 planner 的 **6.3 倍**。OpenAI 内部说 Auto-review 模式占其 Codex Desktop token 使用的**多数**。
4. **不同模型 token 用量差异很大，但“模型”只解释约四分之一方差。** 12 个模型在 SWE-bench Verified/OpenHands 上平均 **2.00M tokens/任务**，范围 **0.707M–3.25M**；模型身份解释 **22.5%** 的 log-token 方差，任务占 29.8%，同一模型换 harness 可少用 **65%–90%** tokens。
5. **“小模型执行”不必然更省 token。** 一份小样本预印本中，Haiku 4.5 比 Sonnet 5 多用 **1.49× tokens**，但只花 **0.44×** 的钱；需要四轮 repair 时，成本优势从 0.23× 收窄到 0.71×（[Turns, Not Lines](https://zenodo.org/records/21980218)）。
6. **本次检索未发现 OpenAI/Anthropic 公布“按参数档位拆分的生产 token 占比”。** 现有可核对的占比只有：按 token 类型、按阶段、按角色、按具体模型、按运行模式、按任务时长、按团队规模；这些维度的实际数字见下文。
7. **Grok/xAI 也有对应材料，且多模型架构更“模型无关”。** Grok Build 提供 `/goal`、Projects coordinator、Subagents、Workflows、Auto-review、Bugbot PR review；模型侧是 Grok Build Router + Grok/Claude/Gemini/GPT 等第三方池。xAI 未公布 per-model/per-role token 占比；详见补充篇。

---

## 1. “人给目标 → 自主规划/执行/纠错/提交验收”的原文

### 1.1 OpenAI：最贴近你描述的闭环

[**Harness engineering: leveraging Codex in an agent-first world**](https://openai.com/index/harness-engineering/)（2026-02-11，OpenAI Engineering，Ryan Lopopolo）：

- 开篇即 **“Humans steer. Agents execute.”**；团队用约五个月、0 行手写代码做出一个有内部日常用户的产品。
- 规模数字：约 **1,500 个 PR**合并、**3 名工程师**驱动、约 **3.5 PR/工程师/天**、约 **100 万行代码**；作者估计是用手写方式所需时间的 **约 1/10**。
- 原文列出的端到端动作链（给单个 prompt 后）：

  > “Validate the current state of the codebase / Reproduce a reported bug / Record a video demonstrating the failure / Implement a fix / Validate the fix by driving the application / Open a pull request / Respond to agent and human feedback / Detect and remediate build failures / Escalate to a human only when judgment is required / Merge the change.”

- 代码评审：**“Humans may review pull requests, but aren't required to. Over time, we've pushed almost all review effort towards being handled agent-to-agent.”**；agents “often squash and merge their own pull requests”。
- 人仍在环里，但换了一层：**“prioritize work, translate user feedback into acceptance criteria, and validate outcomes.”**

更早的发布文 [**Introducing Codex**](https://openai.com/index/introducing-codex/)（2025-05-16）也描述同一条链：Codex“读、改文件，运行 test harnesses、linters、type checkers”，**“iteratively run tests until it receives a passing result”**，并 **“proposing pull requests for review”**。当时的口径更强调查人工验收：“It still remains essential for users to manually review and validate all agent-generated code before integration and execution.”

**两处口径差异（非评价，仅事实）**：2025 年的发布文要求人工 review；2026 年的内部实验文说 PR review 可以几乎全由 agent 完成，人负责 acceptance criteria 与 outcomes。Anthropic 的 Claude Code 文档目前仍明确保留“人批准 merge/deploy”。

### 1.2 Anthropic：概念定义 + 编码工具文档

[**Building effective agents**](https://www.anthropic.com/research/building-effective-agents)（2024-12-19，2026 年有更新）：

- 对 agent 的定义：

  > “Agents begin their work with either a command from, or interactive discussion with, the human user. Once the task is clear, agents plan and operate independently, potentially returning to the human for further information or judgement. During execution, it's crucial for the agents to gain ‘ground truth’ from the environment at each step... Agents can then pause for human feedback at checkpoints or when encountering blockers.”

- 编码场景的适用性：代码可由自动测试验证、agent 可用测试结果迭代；但 **“human review remains crucial for ensuring solutions align with broader system requirements.”**
- 与“分工”直接相关的三个 workflow：
  - **Orchestrator-workers**：“a central LLM dynamically breaks down tasks, delegates them to worker LLMs, and synthesizes their results.” 文章明确举“coding products that make complex changes to multiple files each time”为例。
  - **Evaluator-optimizer**：“one LLM call generates a response while another provides evaluation and feedback in a loop.”
  - **Routing**：简单/常见问题给更小、更便宜的模型（现在的例子是 Claude Haiku 4.5），困难问题给更强的模型（例子是 Sonnet 4.5）。

[**Claude Code Best practices**](https://code.claude.com/docs/en/best-practices)（当前官方文档）把“目标 → 自主循环”写成了操作：

- “Give Claude something it can run that comes back pass or fail. Once it has that, it can keep going on its own.”
- **`/goal`**：由**另一个模型**在每轮之后对照对话检查条件，agent 继续做到满足为止。
- **`/code-review`**：在一个**没看过当前对话的新 subagent** 里审查 diff。
- 无人值守清单的第 5 条：**“Where does the result go, and who signs off? A PR, a comment, or a summary, and then a person approving the merge, the deploy, or anything else you can't take back.”**
- 模型档位：“the default Opus handles most coding well and Sonnet costs less on routine work... Haiku is a good fit for subagents doing simple jobs.”
- 但同页专门提醒 subagent 的 token 代价：**“What they cost you is mostly tokens... By default it's the same model (or a smaller one) on the same task. You get parallelism or a fresh pair of eyes out of it, but not a smarter answer.”**

[**How we built our multi-agent research system**](https://www.anthropic.com/research/multi-agent-research-system)（2025-06-13）描述的是**研究**系统，不是编码系统；但在本次检索到的 Anthropic 一手材料中，它是唯一明确给出“多 agent token 倍数”的文章，且明确给编码泼了冷水：

- 架构：**Claude Opus 4 作为 lead agent，Claude Sonnet 4 作为 subagents**；比单 agent Opus 4 在内部 research eval 上高 **90.2%**。
- Token：**“agents typically use about 4× more tokens than chat interactions, and multi-agent systems use about 15× more tokens than chats.”**（注意：15× 是相对 chat，不是相对单 agent；单 agent 是 4×。）
- 在 BrowseComp 上，token 使用本身解释 **80%** 的性能方差（另两个因素是 tool calls 数与模型选择）。
- 编码适用性原文：**“most coding tasks involve fewer truly parallelizable tasks than research, and LLM agents are not yet great at coordinating and delegating to other agents in real time.”**

### 1.3 Anthropic 2026 的生产规模补充

[**Evidence from scaling agents at Anthropic**](https://www.anthropic.com/institute/scaling-agents)（2026-12-15，The Anthropic Institute）：

- 到 2026 年 10 月，内部最常用的 agent 平台约有 **43,000 个 agent 同时运行**，员工约 **5,300 人**；约四分之三的 agent 在 **10 个以上 agent 的团队**里工作（3 月为 1%）。
- 文中转述此前报告：agent **撰写/提交了合并进主代码库的 90% 以上的改动**；2026 年 Q2 每位贡献者每天合并的代码量约为 2025 年前平均值的 8 倍。
- 按 **output tokens** 统计，工作内容对应“人类需要一周或更久”的占比从 **3 月约 4%** 升到 **10 月约 70%**（图 6）。
- Agent 团队规模实验：100-agent 团队达到 10-agent 团队最终得分的 50% 时，用了约 **2.5×** 的 output tokens；达到 95% 时，只用了约 **1.14×**，时间快约 **4.2× / 10×**。

---

## 2. “几种模型”到底怎么分：角色、档位、还是参数量？

### 2.1 公开材料里出现的实际组合

| 材料 | 角色/模型层级 | 场景 | 一手 token/成本数据 |
|---|---|---|---|
| OpenAI Auto-review（2026-04-30） | 主 Codex agent + **独立 reviewer agent**（文中点名 GPT-5.4 Thinking，low reasoning） | 编码 agent 的动作审批 | Auto-review 模式占 OpenAI 内 Codex Desktop token 的**多数** |
| OpenAI Harness（2026-02-11） | Codex 主 agent + 本地/云端 agent reviewers | 编码 | 未给 token 拆分 |
| OpenAI《A practical guide to building agents》（2025） | manager agent + specialized agents；不规定固定数量 | 通用 | 未给 token 拆分 |
| Anthropic multi-agent research（2025-06-13） | Opus 4 lead + Sonnet 4 subagents | 研究（明确说编码不同） | 4× chat（单 agent）/ 15× chat（多 agent） |
| Anthropic Claude Code 文档（当前） | Opus（默认）/ Sonnet（日常）/ Haiku（简单 subagent）/ Fable 5.2（可选）；`/goal` 另有独立检查模型 | 编码 | 未公布按模型档位的 token 占比 |
| AgentTaxo（ICML 2025 workshop） | Planner / Reasoner / Verifier | 多 agent 软件/推理任务 | MetaGPT：4% / 24% / 72% |
| AgentCARD（arXiv 2606.20629，2026-05） | Planner / Executor / （可选）Verifier，异构模型 | 含 SWE-bench 的 5 个 benchmark | Executor 读入 ≈ Planner 输出的 200×；成本中位数 6.3× |
| Strong-Weak collaboration（EMNLP 2025） | 强模型 + 弱模型；含 planning、pipeline、routing 等策略 | Repo-level code generation | 没有 token 拆分；成本/性能：最好策略省 40% 成本达到强模型同等表现 |
| Grok Build（2026-05；2026-12 与 Cursor 合并） | Projects coordinator + worker agents + subagents + workflows；每 agent 可选模型 | 编码 | 未公布 per-role token 拆分 |
| Grok Build Router | ML 分类器；Cost / Balance / Intelligence | 编码 | 简单→快/便宜，复杂→前沿；未公布 token share |

### 2.2 官方对“模型选择”的原话：起点是强模型，不是“大小分工”

[OpenAI《A practical guide to building agents》](https://cdn.openai.com/business-guides-and-resources/a-practical-guide-to-building-agents.pdf) 的“Selecting your models”：

- **“Not every task requires the smartest model—a simple retrieval or intent classification task may be handled by a smaller, faster model, while harder tasks like deciding whether to approve a refund may benefit from a more capable model.”**
- 操作顺序是：**“build your agent prototype with the most capable model for every task to establish a performance baseline. From there, try swapping in smaller models...”**
- 三条原则的最后一条：**“Optimize for cost and latency by replacing larger models with smaller ones where possible.”**
- 编排上推荐 **Manager（agents as tools）**：一个 central manager 用 tool call 协调多个 specialized agents；或者去中心化的 handoff。文中没有说“必须用两种参数规模”。

所以，OpenAI 的官方建议是 **“先强后降档、按任务换小模型”**；这比“大模型拆任务、小模型执行”更一般，也没有把“参数量”当作分档单位。

### 2.3 学术论文中的实际分层：2–3 个角色，但模型数、参数大小是另一回事

- **AgentTaxo** 把多 agent 系统的角色统一为 **Planner（任务分解）、Reasoner（直接求解子任务）、Verifier（检查与反馈）** 三类；它测的 MetaGPT、CAMEL、AgentVerse **每个框架内部是单一 backbone 模型**，不是“大模型做 planner、小模型做 executor"。[论文摘要/分类](https://icml.cc/virtual/2025/49320)；**单 backbone** 这一点见 [Bai et al. 的相关工作描述](https://arxiv.org/abs/2604.22750)。
- **AgentCARD** 测的是 **异构** 角色分配：Planner、Executor（部分设置还有 Verifier），模型可以从 API、自托管、hybrid 部署中选。它的结论不是“大小固定”，而是 **“per-role best model differs from the per-task best model in 4 of 5 benchmarks”**，且“some domains are planner-bottlenecked, while others are executor-bottlenecked”。[论文](https://arxiv.org/abs/2606.20629)
- **Strong-Weak** 研究的是强/弱两模型的多种协作方式（context-based、pipeline-based、dynamic；包括 planning、routing 等），不是固定两层参数。其“弱模型先做、强模型只处理难题”是一种可选策略，不是普适最优；不同预算下策略会切换。[论文](https://arxiv.org/abs/2505.20182)

### 2.4 参数大小与角色没有固定对应

- **小模型可以做 planner**：AgentCARD 在 SWE-bench 的 Pareto 前沿上列出 **GPT-OSS-120B、GPT-OSS-20B、Qwen3.5-27B 做 planner、GLM-5.1 做 executor** 的组合；并说明把高 token 的 executor 放到便宜/自托管模型、把低 token 的 planner 留在 API，是“成本经济”的 hybrid 方向。[论文 B.1/B.3](https://arxiv.org/abs/2606.20629)
- **大模型也可以做 executor / reviewer**：OpenAI Auto-review 的 reviewer 是 **GPT-5.4 Thinking**；Anthropic 的 lead 用 Opus、subagents 用 Sonnet；AgentCARD 的 SWE-bench 前沿里 executor 用 GLM-5.1。可见“executor 一定是小模型”不成立。
- **小规划器还被单独研究过**：[ReWOO](https://arxiv.org/abs/2305.18323) 把 175B GPT-3.5 的 planner 蒸馏到 **7B LLaMA**，在 HotpotQA 上报告 **5× token 效率**（通用工具任务，非编码）。
- **Claude Code 自己的文档也说**：subagent 默认就是“同模型或更小模型”，收益是并行或“fresh pair of eyes”，**“not a smarter answer”**；简单 subagent 才建议用 Haiku。

### 2.5 回答“需要几种类型”

要区分三个轴，否则“几种模型”会有歧义：

| 轴 | 实际取值/例子 | 说明 |
|---|---|---|
| **角色** | 1 个 agent 兼所有角色；2 个（Planner+Executor）；3 个（+Verifier） | 论文常见 2–3 个角色；AgentTaxo/AgentCARD 是 3 类 |
| **模型数/能力档位** | OpenAI Codex 早期 1 个 codex-1；Anthropic 研究 2 个模型名（Opus+Sonnet）；Claude Code 文档列出 4 个模型名（Opus/Sonnet/Haiku/Fable 5.2）；xAI Grok Build 是 17+ 模型路由池 | OpenAI/Anthropic 官方系统 1–4 个模型名；xAI 是 17+ 路由池；没有统一“必须 2 种” |
| **实际部署模型数** | 单一 backbone（AgentTaxo、Tokenomics 的 ChatDev）到每角色不同模型（AgentCARD） | 角色数 ≠ 模型数；模型数 ≠ 参数量档位数 |

**因此，材料能支持的说法是：OpenAI/Anthropic 官方系统通常围绕 2–3 个角色做分工、按具体模型名列出 1–4 个选项；xAI Grok Build 则把角色分工扩展为 17+ 模型的路由池 + 按 subagent/workflow 选模型；没有看到“必须用大参数+小参数两类”的规范性结论。** 参数大小只是实现选择之一，论文更常用“强/弱”“role-competent”“API/自托管/hybrid”来分类。

---

## 3. Token 占比：实际数字

### 3.1 单 agent 编码任务内部

**总盘子**（Bai et al., arXiv:2604.22750v4，2026-12-10；12 个模型 × SWE-bench Verified/OpenHands）：

- 一个 agentic coding 任务平均 **2.00M tokens**，约是 code reasoning 任务的 **1,700×**、code chat 的 **600×**。
- **input tokens 比 output tokens 多 100 倍以上**；即使有缓存，单任务成本仍约为 code reasoning 的 **50–70×**。
- 该论文在 5 个设置中测得的 input token 占比：**96.64%–98.92%**（SWE-OpenHands 98.92%，SWE-mini 97.50%，τ²-airline 96.64%，τ²-retail 97.72%，ClawEval 96.82%）。
- 同一问题最贵一次运行平均约为最便宜一次的 **2.39×**；同批任务中 token 花费最高的问题平均 **6.69M tokens**（$3.16），最低 **0.53M**（$0.37）。
- token 与美元排序只弱相关（Kendall τ = **0.21**）；“token 用得少”不等于“钱花得少”。

**Token 类型**（Sonnet 4.5/OpenHands 的 5 阶段案例，原文 Table/正文）：

| Token 类型 | 占总 token | 占总成本 |
|---|---:|---:|
| Cache read | **95%** | **52%** |
| Output | **0.8%** | **22%** |
| Non-cached input + cache creation | **4%** | **26%** |

（四舍五入，合计约 100%。）另外，output 在全部设置中占 **1%–5% tokens**，但占 **26% 美元**（OpenHands）或 **40%–53% 美元**（其他设置）。不启用缓存时，同样 Sonnet 5 运行的成本是启用时的 **5.5×**（$4.09 vs $0.74）。[论文](https://arxiv.org/abs/2604.22750) / [项目页](https://longjubai.github.io/agent_token_consumption/)

**阶段成本**（Sonnet 4.5/OpenHands 全部 500 题 × 3 runs；注意这是 rounds 与 cost 的占比，不是 token 量）：

| 阶段 | 内容 | 占 rounds | 占成本 |
|---|---|---:|---:|
| Setup | 任务规划、环境准备、初始复现 | 10.0% | 6.6% |
| Explore | 代码搜索、文件检查、根因分析 | 30.4% | 24.5% |
| Fix | 代码编辑、调试迭代、补丁细化 | 33.5% | 36.2% |
| Validate | 测试、回归检查、验证 | 16.6% | 20.3% |
| Closeout | 最终检查、清理、总结 | 9.5% | 12.4% |

（[Bai et al., Table 2](https://arxiv.org/abs/2604.22750)）

**多 agent 流程的阶段占比**（Tokenomics，MSR 2026；ChatDev，GPT-5 reasoning，30 个任务）：

- **Code Review 平均占 59.4% tokens**；Code Completion 在出现的 6/30 个任务中平均占 **26.8%**；Documentation 20.1%、Testing 10.3%、Coding 8.6%、Design 2.4%（不同阶段并非每个任务都执行，不能简单相加）。
- input tokens 平均占 **53.9%**。
- 论文结论是“主要成本不在首次代码生成，而在迭代式审查/验证”。[论文](https://arxiv.org/abs/2601.14470)

### 3.2 角色级：Planner / Reasoner / Verifier 各占多少

[AgentTaxo](https://openreview.net/pdf?id=0iLbiYYIpC)（ICML 2025 workshop）按角色拆 token。**重要口径：论文中的每个框架使用单一 backbone 模型，所以这些百分比是“角色”的 token 份额，不是“不同参数模型”的份额。**

| 框架/任务 | 总 tokens | Planner | Reasoner | Verifier | Input / Output |
|---|---:|---:|---:|---:|---:|
| MetaGPT（2048 开发任务，5 agents） | 31,852 | **1,237（4%）** | **7,526（24%）** | **23,089（72%）** | 24,664（77%）/ 7,188（23%） |
| CAMEL（Code，2 agents） | 2,250 | **1,048（47%）** | **1,202（53%）** | **0（0%）** | 1,051（47%）/ 1,199（53%） |

同一论文还测了重复 token（出现在 ≥2 次 LLM 调用中的 token）：**MetaGPT（Code）72%、CAMEL（Math）86%、AgentVerse（Reasoning）53%**；注意，这是“重复率”，与上表 MetaGPT 的“verifier 占 72%”不是同一指标。[论文 Table 1/Table 2](https://openreview.net/pdf?id=0iLbiYYIpC)

**异构 planner/executor 团队的 token/成本不对称**（AgentCARD，2026-05）：

- 论文原文：**“the executor reads roughly 200× more input tokens than the planner emits”**；按 benchmark 的 executor/planner 每任务美元中位数：MedAgentBench **2.1×**、SWEBench **4.3×**、FinanceBench **6.2×**、MCP-Atlas **10.2×**、IMO-AnswerBench **13.8×**，总体中位数 **6.3×**。
- FinanceBench 的具体例子：**MiniMax-M2.7 做 planner，每任务平均只 emit 634 tokens；GLM-5.1 做 executor，每任务读取 239,071 input tokens（约 377×）**；论文解释原因是 executor 每一轮都要重读运行中的 tool-observation transcript，而 planner 只输出一个短计划。
- 论文还测到：异构团队相对“同成本同质团队”最多提升 44% 准确率，或（hybrid 部署下）以最多 **12×** 更低的每任务成本达到最强同质团队的水平；hybrid 的 per-output-token 成本比最佳全 API 团队低 **5–35×**。[论文](https://arxiv.org/abs/2606.20629)

**OpenAI 内部的 reviewer 模式**（Auto-review，2026-04-30）：

- 由**独立 agent**审批越过 sandbox 边界的动作，模型为 **GPT-5.4 Thinking（low reasoning）**；原文明确说“主要 agent 被优化来完成用户任务，审批边界的决策放在一个单独的 model call 里，更易评估、监控、改进”。
- 实际 token 占比：**“a majority of Codex Desktop token usage within OpenAI comes from Auto-review mode, and that share is growing.”**（没有给具体百分数。这是**模式**层面的占比，指 Auto-review 模式下的会话/调用，不是“reviewer 模型单独吃掉多数 token”；原文没有按模型拆分。）
- 频率/结果数据：Auto-review 模式下“等待人工批准”的次数约为 manual 模式的 **1/200**；**约 99%** 被批准；在 10,000 个动作的示例中，9,280 个在 sandbox 内，720 个需 review，其中 7 个被拒（4 个转 safer path，3 个停下问人）。[原文](https://openai.com/safety-alignment/auto-review/)

**本次检索中 Anthropic 明确给出“多 agent token 倍数”的一手材料**：[multi-agent research system](https://www.anthropic.com/research/multi-agent-research-system) 的 **4× chat（单 agent）/ 15× chat（多 agent）**，没有按 Opus/Sonnet 拆占比。该文同时说编码并行度低，不能直接套用研究任务的架构。

### 3.3 模型级：12 个模型的 token 占比

来源：[Bai et al., Table 20](https://arxiv.org/abs/2604.22750)（OpenHands，SWE-bench Verified；每模型 500 题 × 4 runs，任务均值再平均）。下表“占 12 模型合计”是**实验内**占比（12 个模型跑同样的任务）；不是生产系统的模型调用占比。

| 模型 | 平均 tokens/任务 | 占 12 模型合计 | Output 占自身 token | $/任务 |
|---|---:|---:|---:|---:|
| Kimi K2 | 3.250M | 13.5% | 0.5% | $1.04 |
| Sonnet 4.5 | 2.770M | 11.5% | 0.8% | $1.38 |
| Sonnet 4 | 2.710M | 11.3% | 0.7% | $1.33 |
| Qwen3-Coder | 2.350M | 9.8% | 0.7% | $0.37 |
| Opus 5 | 2.280M | 9.5% | 1.4% | $2.84* |
| Gemini 3 Pro | 2.190M | 9.1% | 0.7% | $1.04 |
| Sonnet 5 | 1.980M | 8.3% | 0.7% | $0.74* |
| Sonnet 3.7 | 1.970M | 8.2% | 0.8% | $1.02 |
| Kimi K3 | 1.450M | 6.0% | 1.0% | $0.84 |
| GPT-5.2 | 1.330M | 5.5% | 1.8% | $0.78 |
| GPT-5 | 1.000M | 4.2% | 2.3% | $0.42 |
| GPT-6 Astra | 0.707M | 2.9% | 1.5% | $1.67 |

\* 论文注：Opus 5、Sonnet 5 的 cache tokens 未报告，成本按同模型的 cache shares 定价；括号中为不计缓存的价格（Opus 5 $12.01、Sonnet 5 $4.09）。均值 = **2.00M tokens/任务**；最大/最小 = **4.6×**。

补充（同一论文的图/正文）：

- 12 个模型的 token 用量均值 **2.00M**，总范围 **0.707M–3.25M**。
- 虽然 Kimi K2 总量最高、GPT-6 Astra 最低，但 **GPT-6 Astra 与 Sonnet 5 的解决率相似（85.4% vs 86.7%）而 Sonnet 5 用近 3× tokens**；token 与美元排序只弱相关（Kendall τ=0.21）。
- **模型身份只解释 22.5% 的 log-token 方差**；任务占 29.8%，model×task 22.5%，同一 model-task 的 repeated runs 25.2%。
- 换 harness 的影响（同 4 个模型，OpenHands → mini-SWE-agent）：GPT-6 Astra 707.2K→107.4K（−85%）、Sonnet 5 1985.0K→486.9K（−75%）、Opus 5 2266.8K→229.1K（−90%）、Kimi K3 1454.8K→515.1K（−65%）；平均 **−79%**，解决率 90.1%→91.3%。[Table 10/11](https://arxiv.org/abs/2604.22750)

**Anthropic 的模型选择数据（注意：是任务/对话占比，不是 token 占比）**：[Anthropic Economic Index（2026-03-24，样本为 2026-02）](https://www.anthropic.com/research/economic-index-march-2026-report) 报告，付费 Claude.ai 用户中，**Computer and Mathematical 任务有 55% 使用 Opus**（整体使用中 Opus 占 **51%**）；Software Developer 任务中 **34%** 使用 Opus，而 Tutor 任务为 **12%**。报告同时说“Opus 类模型使用最多 tokens”，但**没有给出 Opus/Sonnet/Haiku 的 token 份额**。

### 3.4 “小模型/便宜模型”是否用更少 token：两个反例

- **Turns, Not Lines**（独立研究者预印本，2026-08；一个 2,743 行 Go 模块移植到 7 种语言，两个模型）：**output token 只占 0.5%**；更便宜的 Haiku 4.5 比 Sonnet 5 多用 **1.49× tokens**，但只花 **0.44× 成本**；repair 轮次本身带来 **4.2×** 的 token 跨度；当需要四轮 repair 时，便宜模型的成本优势从 **0.23×** 收窄到 **0.71×**。[来源](https://zenodo.org/records/21980218)
- **Strong-Weak**（EMNLP 2025；repo-level code generation）：弱模型处理简单任务、强模型处理难任务；最佳协作策略在**达到强模型同等表现时降低 40% 成本**；弱模型的性能提升 **~62%** 时成本约为强模型的 **~60%**；用 O3-mini + Qwen2.5-Coder-32B 时，Strong LM First 以约 **60% 成本**达到强模型同等表现；O4-mini + Qwen2.5-Coder-32B 的 Weak Router 在约 **低 20% 成本**下解决率高 **6 个百分点**。该文给的是成本/性能，不是按模型的 token 占比。[论文](https://arxiv.org/abs/2505.20182) / [ACL](https://aclanthology.org/2025.emnlp-main.1043/)

**更广的非编码路由/级联文献**（只作为“模型路由可以省成本”的背景，不是编码数据）：

- FrugalGPT：在匹配最佳单模型性能的同时，最多节省 **98%** 的推理成本；同成本下最多提升 **4%** 性能。[arXiv:2305.05176](https://arxiv.org/abs/2305.05176)
- RouteLLM：在 MT-Bench 上以 GPT-4 的 **95%** 质量、超过 **85%** 的成本降幅运行；其中仅用 Arena 数据训练的 mf 路由器在 95% 质量下把约 **26%** 的调用发给 GPT-4（LLM-judge 增强后为 **14%**）。[论文](https://arxiv.org/abs/2406.18665) / [LMSYS 博客](https://www.lmsys.org/blog/2024-07-01-routellm)

### 3.5 真实会话与团队规模

- **SWE-chat**（COLM 2026；18K sessions、707 repos、229K prompts、2M tool calls）：agent 撰写 **55.3%** 的提交行；agent 产出代码的 **59.4%** 最终被用户保留；**41%** 的 session 是“vibe coding”；vibe-coding 每 100 行提交消耗中位数 **2.7M tokens**，约为协作模式的 **3×**，成本 $2.71 vs 协作 $0.92（human-only $1.33）；**48%** 的 Claude Code session 至少把一个任务交给 subagent，**28%** 调用 skill。[论文](https://arxiv.org/abs/2604.20779)
- **Anthropic scaling**（2026-12-15）：见 1.3；按 output tokens 的任务时长占比从 4%→70%；100-agent 相对 10-agent 达到 50%/95% 得分所需 output tokens 为 **2.5×/1.14×**。[原文](https://www.anthropic.com/institute/scaling-agents)

---

## 4. 哪些数字无法从公开材料得到

1. **本次检索未发现 OpenAI/Anthropic 公开“按参数档位拆分的 token 占比”**：例如 Claude Code 的 Opus vs Sonnet vs Haiku 各占多少、Codex 的主模型 vs Auto-review reviewer 各占多少。Anthropic 给的是 **4×/15× chat** 的倍数（且是研究系统）；OpenAI 给的是 **Auto-review 模式占 Codex Desktop token 多数**，没有按模型拆。
2. **“Planner 占多少、Executor 占多少”没有官方系统的直接数字**。AgentCARD 给的是 **executor input / planner output 的比值**，不是双方完整总 token 占比；AgentTaxo 给的是**单一 backbone 下的角色占比**；两者不能合并成“Claude Code 中 planner 占 x%”。
3. **同一篇里 token 与钱也可能相反**：Sonnet 4.5 案例 output 只占 0.8% tokens 却占 22% 成本；cache read 占 95% tokens 却只有 52% 成本；不缓存时 Sonnet 5 成本 5.5×。因此“token 占比”不能直接替代“成本占比”。
4. **不同论文口径不同**：总 token（含缓存）vs output-only；单 agent vs 多 agent；真实会话 vs benchmark；框架自动决定是否运行某些阶段（Tokenomics 中部分阶段只在 6/30 或 12/30 个任务出现）。本报告已逐项标注，跨表数字不应直接比较。
5. **参数大小不是这些实验的自变量**：Bai et al.、AgentTaxo、AgentCARD、Strong-Weak 用的是具体模型名、角色、API/自托管方式；没有把“参数量”作为统一控制变量。因而无法从这些论文推出“大参数拆任务、小参数执行”的普适 token 占比。
6. **xAI/Grok 同样没有 per-model/per-role token 占比**：目前能见到的只有 Grok 4.6 单任务 **41,136 output tokens**（xAI 自报）、Grok 4.7 的 **10.4M input / 105k output / 1.003%**（Artificial Analysis 外部评测）以及产品里的 per-agent token counts；没有按模型档位/角色拆分的聚合。Grok 5 尚未发布。

---

## 5. 一句话对应你的问题

- **“OpenAI/Anthropic 有没有说人给目标、agent 自主规划执行纠错提交验收？”** 有。OpenAI 最完整的是 [Harness engineering](https://openai.com/index/harness-engineering/)（2026-02-11）；Anthropic 的概念定义在 [Building effective agents](https://www.anthropic.com/research/building-effective-agents)，编码操作在 [Claude Code Best practices](https://code.claude.com/docs/en/best-practices)；[multi-agent research system](https://www.anthropic.com/research/multi-agent-research-system) 是研究系统，且原文承认编码并行度低、不是多 agent 的好场景。
- **“应该用到几种类型的模型？”** OpenAI/Anthropic 官方系统围绕 **2–3 个角色**（Planner / Executor / Verifier）分工，具体模型名 **1–4 个**（Codex 早期 1 个 codex-1、Anthropic 研究 2 个、Claude Code 文档 4 个模型名）；xAI Grok Build 在此基础上做了 **17+ 模型路由池 + 按 subagent/workflow 选模型**。**没有‘必须大参数+小参数两类’的规范结论**；角色和参数量不是同一维度。
- **“各类模型完成任务的 token 占比？”** 能直接给出的实际数据是：
  - 单 agent：input **96.6%–98.9%**；output **1%–5%**（Sonnet 4.5 案例 0.8%）；cache read 95% tokens/52% 成本。
  - MetaGPT：**Planner 4% / Reasoner 24% / Verifier 72%**；CAMEL Code：**47% / 53% / 0%**。
  - 异构团队：executor 读入 input ≈ planner 输出的 **200×**；美元中位数 **6.3×**。
  - 12 个模型：平均 **2.00M tokens/任务**，**0.707M–3.25M**，模型身份仅解释 **22.5%** 方差；换 harness 降 **65%–90%**。
  - OpenAI Auto-review 模式占 Codex Desktop token 使用的**多数**。
  - **按参数档位拆分的生产占比：没有公开数据，需要自己埋点。**
- **Grok/xAI 呢？** Grok Build 有 `/goal`、Projects coordinator、Subagents、Workflows、Auto-review、Bugbot PR review；模型侧是 Grok Build Router + 多模型池；xAI 自报 Grok 4.6 **41,136 output tokens/任务**，外部 AA 给 Grok 4.7 **input 10.4M / output 105k / output-input 1.003%**；没有 per-role token 拆分。详见 [补充篇](./research-grok-xai-coding.md)。

---

## 来源清单（均为 2026-12-25 核对）

**OpenAI**
- [Harness engineering: leveraging Codex in an agent-first world](https://openai.com/index/harness-engineering/)（2026-02-11）
- [Introducing Codex](https://openai.com/index/introducing-codex/)（2025-05-16）
- [Auto-review of agent actions without synchronous human oversight](https://openai.com/safety-alignment/auto-review/)（2026-04-30）
- [A practical guide to building agents](https://cdn.openai.com/business-guides-and-resources/a-practical-guide-to-building-agents.pdf)（2025）

**Anthropic**
- [Building effective agents](https://www.anthropic.com/research/building-effective-agents)（2024-12-19，2026 更新）
- [How we built our multi-agent research system](https://www.anthropic.com/research/multi-agent-research-system)（2025-06-13）
- [Evidence from scaling agents at Anthropic](https://www.anthropic.com/institute/scaling-agents)（2026-12-15）
- [Anthropic Economic Index report: Learning curves](https://www.anthropic.com/research/economic-index-march-2026-report)（2026-03-24）
- [Best practices for Claude Code](https://code.claude.com/docs/en/best-practices)（当前文档）

**论文/数据**
- Bai et al. “How Do AI Agents Spend Your Money? Analyzing and Predicting Token Consumption in Agentic Coding Tasks”, arXiv:2604.22750v4（2026-12-10）；[项目页](https://longjubai.github.io/agent_token_consumption/)
- Wang et al. “AgentTaxo: Dissecting and Benchmarking Token Distribution of LLM Multi-Agent Systems”, ICML 2025 Workshop；[OpenReview PDF](https://openreview.net/pdf?id=0iLbiYYIpC)
- Jiang et al. “Specialize Roles, Mix Deployments: Pushing the Cost-Accuracy Frontier of LLM Agent Teams”, arXiv:2606.20629（2026-05-28）
- Gandhi et al. “An Empirical Study on Strong-Weak Model Collaboration for Repo-level Code Generation”, EMNLP 2025；arXiv:2505.20182
- Salim et al. “Tokenomics: Quantifying Where Tokens Are Used in Agentic Software Engineering”, MSR 2026；arXiv:2601.14470
- Sezgin. “Turns, Not Lines: Token Cost of LLM Code Generation Across Seven Languages”, Zenodo（2026-08-17，独立预印本）
- Baumann et al. “SWE-chat: Coding Agent Interactions From Real Users in the Wild”, COLM 2026；arXiv:2604.20779
- Chen et al. “FrugalGPT: How to Use Large Language Models While Reducing Cost and Improving Performance”, arXiv:2305.05176
- Ong et al. “RouteLLM: Learning to Route LLMs with Preference Data”, arXiv:2406.18665
- Xu et al. “ReWOO: Decoupling Reasoning from Observations for Efficient Augmented Language Models”, arXiv:2305.18323

**xAI / Grok（补充篇）**
- Grok Build 文档、Grok 4.6/4.7 模型卡、Grok Code Fast 1、Grok Build Router、Projects、Bugbot、API cookbook、Artificial Analysis 等来源见 [research-grok-xai-coding.md](./research-grok-xai-coding.md)。
