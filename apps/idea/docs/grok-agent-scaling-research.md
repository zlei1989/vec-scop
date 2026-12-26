# Grok / xAI 补充：同时跑多少 agent、产出多少

- 调研日期：2026-12-25
- 承接：[multi-agent-scaling-research.md](multi-agent-scaling-research.md)
- 问题：Grok 团队（xAI，现已并入 SpaceX，官方文档使用 SpaceXSI / SpaceXAI 名称）是否有类似“同时控制/运行 N 个 agent → 产出多少”的文章或数据？
- 口径：官方文档/官方发布文为一手；媒体、第三方研究明确标注；未找到的写“没找到”。关键英文原句保留。
- 名称说明：xAI 于 2026-02-02 被 SpaceX 收购；2026-08 收购 Cursor；2026-11-30 左右 Cursor 改名为 Grok Build。官方文档当前署名为 **SpaceXSI**，部分页面也见 SpaceXAI；下文统一称 **Grok/xAI**。

---

## 0. 一句话结论

**有产品级材料，没有研究级的 scaling law。**

| 材料 | 可配置/观察到的 agent 数 | 官方说了什么 | 有没有 N→产出数据 |
|---|---|---|---|
| **Grok 4.20 Multi-Agent**（beta） | **4 或 16** 两种配置 | “More agents means deeper, more thorough research at the cost of higher token usage and latency”；4 个用于快速/聚焦，16 个用于深度/复杂 | 没有 benchmark、没有 λ、没有 4 vs 16 的分数/延迟/成本数字 |
| **Grok Build Workflows** | 每次运行 agent 预算默认 **128**，最大 **1,024** | “fan a task out across hundreds of parallel agents”；文档 `--agent-budget N`（1–1,024） | 没有 N→质量/速度的公开对照；只有产品能力与预算上限 |
| **Grok Bot** | 未公布每人并发数 | 内部“people often run multiple Bots in parallel, with one to manage the others”；“a chief of staff sits on top” | 有客服案例：工单量 **+175%**、未新增人员、“否则可能多招 **200** 人”；IncidentSweep **204 张工单/约 10 分钟** |
| **xAI 研究论文/技术报告** | — | 截至 2026-12-25 未找到 Grok 团队发布的“agent 团队规模→产出”受控研究 | 无 |

**可引用的一句话**：Grok 4.20 Multi-Agent 只提供 **4 agents / 16 agents** 两档，官方只给出“更多 agent = 更深、更全面，但 token 与延迟更高”的定性权衡；Grok Build 的 Workflows 把单次运行预算提高到 **默认 128、最高 1,024 个 agent**；Grok Bot 在内部用“chief of staff 管多个 specialist Bot”的方式组织。**但没有公开的 team scaling factor、没有每员工并发数、没有受控的 N→产出曲线。**

---

## 1. 时间线（与问题相关的节点）

| 日期 | 事件 | 来源层级 |
|---|---|---|
| 2026-02-02 | SpaceX 收购 xAI | 官方 |
| 2026-02-17/18 | Grok 4.20 公开 beta（4-agent 配置） | 媒体 |
| 2026-02/03 | Grok 4.20 “Heavy” 16-agent 配置被报道 | 媒体/研究简报 |
| 2026-05-25 | **Grok Build** 早期 beta，subagents 并行 | 官方 |
| 2026-06-15 | Grok Build **Agent Dashboard**（管理多个 session/agent） | 官方 |
| 2026-07-23 | **Workflows in Grok Build**（128 默认 / 1,024 上限） | 官方 |
| 2026-08-11 | **Grok Bot** 发布（团队型 agent；chief-of-staff 组织方式） | 官方 |
| 2026-08-19 | Grok Build 上线 web/mobile | 官方 |
| 2026-09-21 | **Grok 4.7** 发布（当前 base 模型） | 官方 |
| 2026-11-02 | **Grok Bot 1.0** | 官方 |
| 2026-11-30 | Cursor 改名/合并为 **Grok Build**（“managing dozens or hundreds of agents in parallel”） | 官方 + 媒体 |

注：截至 2026-12-25，Grok Build 文档页显示当前模型为 **Grok 4.7**；多 agent research 模型仍是 **grok-4.20-multi-agent**（beta）。Grok 4.20 与 4.7 是不同版本号：前者是多 agent research 的 beta 模型，后者是当前 base 模型；不要混为“Grok 4.7 就是 16 agents”。

---

## 2. Grok 4.20 Multi-Agent：最接近“N 个 agent”的官方配置

来源：**SpaceXSI Docs — Multi agent**，<https://docs.grok.com/developers/model-capabilities/text/multi-agent>；模型页 **Grok 4.20 Multi-Agent Beta**，<https://docs.grok.com/developers/models/grok-4.20-multi-agent-0309>。

官方原句：

> “Realtime Multi-agent Research enables Grok to orchestrate multiple AI agents that work together in real time to perform deep, multi-step research tasks. Agents specialize in particular aspects of the research (searching the web, analyzing data, synthesizing findings) and collaborate to deliver comprehensive, well-sourced answers.”

> “When you send a request to the multi-agent model, multiple agents are launched to discuss and collaborate on your query. Each agent contributes its own perspective, reasoning, and findings. **A designated leader agent** is responsible for synthesizing the discussion and presenting the final answer back to you.”

> “You can configure how many agents collaborate on a request. **The two available setups are 4 agents and 16 agents. More agents means deeper, more thorough research at the cost of higher token usage and latency.**”

> “**Use 4 agents for quick research and focused queries. Use 16 agents for deep research and complex multi-faceted topics.**”

参数映射（官方文档）：

| SDK/API | 参数 | 4 agents | 16 agents |
|---|---|---|---|
| xAI SDK | `agent_count` | `4` | `16` |
| OpenAI 兼容 SDK | `reasoning.effort` | `low` 或 `medium` | `high` 或 `xhigh` |
| Vercel AI SDK | `reasoningEffort` | `low` 或 `medium` | `high` 或 `xhigh` |
| REST API | `reasoning.effort` | `low` 或 `medium` | `high` 或 `xhigh` |

另外两条与“控制/可见性”有关的官方描述：

> “Only the tool calls and the final response from the leader agent are returned in plain text. **All sub-agent state — including their intermediate reasoning, tool calls, and outputs — is encrypted** and included in the response by default.”

也就是说：**4/16 是产品配置，不是受控实验结果**。官方没有在文档中给出“4 agents vs 16 agents”的通过率、延迟、token 成本对比，也没有 team scaling factor λ。

### 2.1 第三方关于 4-agent / 16-agent 的数字（仅作线索）

- eWeek（2026-02-23）报道：“xAI's Grok 4.20 uses **four AI agents** that debate in real time, **cutting hallucinations by 65%**”；并称团队角色包括 Grok（coordinator）、Harper（researcher）、Lucas（creative）等。**这是媒体转述 xAI 的说法，不是官方文档数字。**
- MSR Research / 其他研究简报（2026-02/03）报道：“Grok 4.20 **Heavy**” 激活 **16-agent** 池，面向 SuperGrok Heavy；**官方文档只把 16 agents 列为可选配置，没有使用 “Heavy” 命名。**
- 因此：如果要写“Grok 用 4 个 agent、把幻觉降低约 65%”，应注明 **“据 eWeek / xAI 的说法，非官方文档数字”**；不要写成 “xAI 的 scaling 研究显示……”。

### 2.2 发布/上线时间（媒体）

- Grok 4.20 公开 beta：2026-02-17/18（Times of India、eWeek 等报道，Elon Musk 宣布）。
- Grok 4.20 Heavy（16 agents）：2026-02/03 的媒体/研究简报。
- 官方 API 文档页当前仍标注 **beta**；外部云厂商在 2026-03-24 的 release note 中列出 `grok-4.20-multi-agent`（Oracle OCI；Google Cloud 也在 2026 年 3–4 月列出）。

---

## 3. Grok Build：真正的“同时跑很多”在 Workflows

### 3.1 官方时间线

- **2026-05-25《Introducing Grok Build》**：早期 beta；“**Subagents that work in parallel**”；“launch subagents in their own worktrees”。
- **2026-06-15《Agent Dashboard in Grok Build》**：“**Manage many coding sessions at once.** See what each is doing, reply to the ones that need you, and dispatch new work.”
- **2026-07-23《Workflows in Grok Build》**：核心数字来源。
- **2026-11-30 左右《Cursor is now Grok Build》**：合并后的 Grok Build “**designed from the ground up for managing dozens or hundreds of agents in parallel**”。

### 3.2 Workflows 的官方原句与数字

来源：**Workflows in Grok Build**，2026-07-23，<https://grok.com/news/workflows>；文档 **Workflows**，<https://docs.grok.com/build/features/workflows>。

官方发布文：

> “Grok Build can now write and run workflows: orchestration scripts that **fan a task out across hundreds of parallel agents**, verify the results, and report back in one background run.”

> “Runs get a budget of **128 agents, and up to 1,024 for big jobs**. Progress is saved as the run goes, so pausing and resuming never redoes finished work.”

> “Grok plans the task as a small script: the phases of work, the agents in each phase, and how their results roll up.”

文档（更严谨的控制口径）：

> “A workflow is a JavaScript module that starts subagents in the background and returns one result.”

> “A run starts as many agents as its code asks for. To cap it, pass `--agent-budget N` (1 to 1,024) before the arguments: `/survey --agent-budget 8 how errors are reported`.”

> “A run that needs more agents pauses until you resume it with a higher budget.”

> “Grok Build honors the model field in your subagent frontmatter unless …”

**关键区分**：

- **128 / 1,024 是“每次 workflow 运行的 agent 预算”（logical agents），不是“同时活跃”的上限。** 文档没有给“最多同时运行多少个”的固定数；它给的是“一次运行可以启动多少个 agent”的预算与暂停/恢复机制。
- “hundreds of parallel agents” 是官方产品措辞；**没有公开的 N→质量/速度/成本曲线**。
- 运行视图可以“phase by phase, with per-agent token counts”；成本可见，但没有公开对照实验。
- **交互式子 agent 的并发数没有在官方文档中明确写死**。2026-05 发布时的媒体多称“最多 8 个并行子 agent”（如 RRI）；第三方对比文章（Morph）称其默认并发上限为 **32**；这些是媒体/第三方，不应写进“官方规定”。可确认的是：官方文档说 subagents 可以并行、每个有独立上下文；Cloud Agents 有按套餐的并发上限，而“subagent 不占用 Cloud Agent 的槽位”。
- Cloud Agents 文档（<https://docs.grok.com/build/agents-window/api>）： “Your plan also caps how many cloud agents you can run at once... Subagents that an agent starts don't take slots.” 具体套餐上限不在本文档中给出。

### 3.3 Grok Build 的控制面板

- **Agent Dashboard**：全屏查看每个 session 的状态（Needs input / Working / Idle / Inactive / Completed / Failed），可回复/审批、派发新 agent；支持按目录分组。（<https://docs.grok.com/build/features/dashboard>）
- **Worktrees**：每个并行 agent 可用独立 repo 副本，避免互相覆盖。（<https://docs.grok.com/build/features/worktrees>）
- **Agent messaging**：Grok Build 2.0 起，同一 session 的 agent 可以互相发消息（steer/queue）；为防无限对话，**agent→main agent 消息有 16 条上限**、单条 32,000 字符上限；这些限额只在人再次给 main agent 发消息时重置。（<https://docs.grok.com/build/features/agent-messaging>）
- **Subagents**：父 agent 可一次发多个 Task tool call，让它们同时执行；每个 subagent 独立上下文；可设项目级/用户级 subagent。（<https://docs.grok.com/build/agents-window/subagents>）

### 3.4 这条线的证据边界

- 可确认：**Grok Build 的产品控制面支持“默认 128、最高 1,024 个 agent/run”的 workflow**；官方同时宣称“hundreds of parallel agents”。
- 不能确认：**没有公开数据表明 128/1,024 个 agent 比 4/16/32 个 agent 产出更高**；也没有“每个人同时挂多少 agent、产出多少”的公司级统计。
- “agent budget” 不等于“concurrency”；“workflow 把任务 fan out 到 1,024 个 agent”不等于“1,024 个同时运行”。如果需要严格引用，建议写“**预算/编排上限**”，不要写“同时运行”。

---

## 4. Grok Bot：内部的 chief-of-staff 模式与产出案例

### 4.1 发布文（2026-08-11）

来源：**Introducing Grok Bot**，2026-08-11，<https://x.ai/news/introducing-grok-bot>（同文亦见 grok.com/news/introducing-grok-bot）。

> “**People inside SpaceXSI often run multiple Bots in parallel, with one to manage the others. A chief of staff sits on top, with a specialist for each lane:** inbox management, expenses, recruiting, bug fixes, or operations.”

> “Instead of multiple agents you have to manage, Grok Bot gives you a small team that can work in parallel so you’re not the middleman.”

> “Bots can independently message each other and share context in threads.”

这是 Grok/xAI 对“一个人如何面对多个 agent”的最直接表述：**不是人逐个指挥 N 个 agent，而是人面对一个 chief-of-staff，再由它管理多个 specialist Bot**。但它没有给出数量（几个人、几个 Bot、每人峰值多少）。

### 4.2 客服案例（2026-09-22）

来源：**How SpaceXSI is using Grok Bot to scale customer support**，2026-09-22，<https://x.ai/news/grok-bot-customer-support>。

> “We rebuilt the combined SpaceXSI and Cursor support operation around Grok Bot, expanding to a much broader product portfolio **without adding headcount**.”

> “Our new combined team has seen a **175% increase in support tickets**, but we have not had to hire any new people thanks to Grok Bot. **We might have hired 200 additional people otherwise.**”

这是“用 agent 支撑业务量增长、而非按比例加人”的公司级产出案例；但它不是“N 个 agent → 产出”的受控关系，也没有给出 Bot 数量或并发数。

### 4.3 IncidentSweep（2026-10-20）

来源：**Using Grok Bot to detect and respond to incidents**，2026-10-20，<https://x.ai/news/incident-sweep>。

> “During one incident on September 18, our Bot, IncidentSweep, **cleared 204 tickets in about 10 minutes** with a support engineer reviewing and approving the batch.”

这是一个具体的“一个 Bot 的产出”案例（204 张工单/约 10 分钟，人在环审批），不是多 agent 的 scaling 实验。

### 4.4 Grok 4.7 与 Grok Bot harness

- Grok 4.7 于 2026-09-21 发布（官方：<https://x.ai/news/grok-4-7>）；官方称其为当前最强的 coding/knowledge work 模型。
- 第三方 SiliconANGLE 报道称，Grok 4.7 与 **Grok Bot harness** 兼容，可把复杂工作拆给多个 AI agent 并行处理并互相验证。**这是媒体转述，官方发布文本身没有给出 agent 数或 N→产出数字。**

---

## 5. 独立的 Grok 团队案例（非 xAI 发布）

### 5.1 AI Agents as a Research Team（arXiv:2610.05424）

来源：Marwan Gebran、Ian Bentley，**“AI Agents as a Research Team: A Human-Supervised Case Study in Stellar Spectroscopy”**，arXiv:2610.05424，2026-10-04，<https://arxiv.org/abs/2610.05424>。

- 团队：**1 个 Orchestrator + 8 个 specialist roles**，使用 **Grok Bot powered by xAI Grok**；角色包括 orchestration、numerical implementation、data curation、spectroscopy critique、literature search、figure preparation、manuscript editing、review。
- 产出：基于已有光谱数据库/notebook/研究计划，**不到一周**完成分析、诊断、图表准备和初稿（作者估计）；期间人负责科学范围、模型变更和手稿纳入。
- **作者明确限定**：“No comparison with a human team starting from the same resources was performed, so this elapsed-time account does not establish a productivity or labor saving.”
- 这是 **9 节点 Grok agent 团队**的独立案例，不是 N 扫描；它说明“1 个协调者 + 多个 specialist”的组织方式在真实科研项目中可行，但不能用来支撑“N 个 agent 产出 N 倍”的结论。预印本/案例研究。

---

## 6. 和 Anthropic / OpenAI 的横向对比

| 维度 | Anthropic | OpenAI | Grok / xAI |
|---|---|---|---|
| 受控 N 扫描 | 1–100（+1,000 形式化演示） | 1/4/16 | **4/16**（Grok 4.20 Multi-Agent）；另有 workflow 预算 128/1,024 |
| 命名 scaling 参数 | team scaling factor λ，0.38–0.91 | 无；Toby Ord 从图拟合 0.48–0.68 | **未找到** |
| “N 个 agent→速度/质量”的公开对照 | 有（100 vs 10、40 vs 20、20 vs 5 等） | 有 1/4/16 的 score–latency 图（未给 λ） | **无**；官方只有“4 用快速、16 用深度”的定性描述 |
| 每人/每员工并发 | 研究团队中位峰值约 10；Top 10% ≥50 | >2/3 ≥4；>10% ≥16 | 未公布；仅有“内部常并行多 Bot，一个 chief of staff 管理” |
| 全公司 fleet 规模 | 43,000 agents vs 5,300 员工 | 3.1 agent-workdays / human workday；5.7 agent-workdays/researcher | 未公布 agent 总数；客服案例：工单 +175%、未增员、或需多招 200 人 |
| 监督/控制 | 读完一周产出需 >10 工作周；agent 互查占 1/3 token | 人工对最重要决策识别正确率 51%；16× 决策 vs 8× 流量 | “chief of staff + specialist”组织；Grok Build 有 dashboard、worktrees、消息上限；无公开成体系的监督量化 |
| 最强证据 | 2026-12-15 技术报告 + 受控测试 | 2026-11-18 内部报告 + GPT-5.6 图 | 官方文档 + 发布文 + 业务案例；无研究级 scaling 论文 |

**判断**：Grok/xAI 在“产品上能跑多少 agent”这一维度上给的控制面甚至比 Anthropic/OpenAI 的公开默认值更大（Workflows 默认 128、最高 1,024；Grok 4.20 的 4/16 配置）。但在“公开可验证的 N→产出关系”上，它是三者中最薄的：**只有配置项和案例，没有受控 N 扫描、没有 λ、没有每员工并发统计**。因此：

- **可以说**：Grok 官方提供了 4/16 两档 multi-agent research，Workflows 给的 agent 预算默认 128、最高 1,024；内部用 chief-of-staff + specialist 的方式组织多个 Bot；客服案例显示业务量 +175% 而无需增员。
- **不能说**：Grok 证明了“agent 越多产出越多”；“1,024 个 agent 同时运行”；“Grok 有 team scaling factor”；“Grok 4.20 的 4/16 有 benchmark 证明 16 更好”（官方没有给这些数字）。

---

## 7. 快速引用建议

如果问题是“Grok 团队有没有类似 Anthropic/OpenAI 的资料”，建议这样回答：

> “有，但主要是产品文档，不是研究。Grok 4.20 Multi-Agent 只有 **4 或 16 个 agent** 两档，官方原话是‘more agents means deeper, more thorough research at the cost of higher token usage and latency’；Grok Build 的 Workflows 把单次运行预算做到**默认 128、最高 1,024 个 agent**（`--agent-budget N`，1–1,024）；Grok Bot 内部是‘**一个 chief of staff 管多个 specialist Bot**’。xAI 没有公布 team scaling factor、每员工并发数或受控的 N→产出曲线。客服案例只有‘工单量 +175%、未增员、否则可能多招 200 人’和‘IncidentSweep 10 分钟处理 204 张工单’这类业务结果，不能替代 scaling 研究。”

若用户记忆中的数字是“8 个并行 agent”：那最可能是 **2026-05 Grok Build 发布时的媒体口径**（官方文档未写死）；后续 Workflows 的 128/1,024 是另一套“预算”口径，不能混用。

若用户记忆中的数字是“16 个 agent”：那是 **Grok 4.20 Multi-Agent 的 16-agent 配置**（官方文档）；“Heavy = 16”的说法来自媒体/研究简报，不是官方文档原文。

---

## 8. 来源

### 官方文档
- Multi agent（Grok 4.20 Multi-Agent）：https://docs.grok.com/developers/model-capabilities/text/multi-agent
- Grok 4.20 Multi-Agent Beta 模型页：https://docs.grok.com/developers/models/grok-4.20-multi-agent-0309
- Grok 4.20 模型页：https://docs.grok.com/developers/models/grok-4.20-0309-reasoning
- Grok Build Workflows：https://docs.grok.com/build/features/workflows
- Grok Build Subagents（Terminal UI）：https://docs.grok.com/build/features/subagents
- Grok Build Agents Window Subagents：https://docs.grok.com/build/agents-window/subagents
- Grok Build Agent Dashboard：https://docs.grok.com/build/features/dashboard
- Grok Build Agent messaging：https://docs.grok.com/build/features/agent-messaging
- Grok Build Worktrees：https://docs.grok.com/build/features/worktrees
- Grok Build Cloud Agents：https://docs.grok.com/build/agents-window/cloud-agent
- Grok Build API（并发 cloud agents 按套餐）：https://docs.grok.com/build/agents-window/api
- Grok Build What's new（Grok Build 2.0、agent messaging 等）：https://docs.grok.com/build/whats-new

### 官方发布文
- Introducing Grok Build，2026-05-25：https://x.ai/news/grok-build-cli
- Agent Dashboard in Grok Build，2026-06-15（x.ai/news 列表）
- Workflows in Grok Build，2026-07-23：https://grok.com/news/workflows；https://x.ai/news/workflows
- Introducing Grok Bot，2026-08-11：https://x.ai/news/introducing-grok-bot
- How SpaceXSI is using Grok Bot to scale customer support，2026-09-22：https://x.ai/news/grok-bot-customer-support
- Using Grok Bot to detect and respond to incidents，2026-10-20：https://x.ai/news/incident-sweep
- Introducing Grok 4.7，2026-09-21：https://x.ai/news/grok-4-7
- Introducing Grok Bot 1.0，2026-11-02：https://x.ai/news/grok-bot-1-0
- Cursor is now Grok Build，2026-11-30 左右：https://grok.com/news/cursor-is-now-grok-build
- xAI joins SpaceX，2026-02-02（x.ai/news 列表）
- News 首页（日期）：https://x.ai/news

### 媒体 / 第三方
- eWeek，*xAI's Grok 4.20 Turns AI Into a Debate Team*，2026-02-23（4 agents、65% hallucination、团队角色）：https://www.eweek.com/news/grok-4-20-multi-agent-ai-debate-architecture/
- Times of India，*Elon Musk says Grok 4.20 public beta is now available*，2026-02-18：https://timesofindia.indiatimes.com/technology/social/elon-musk-says-grok-4-20-public-beta-is-now-available-capabilities-of-ai-chatbot-offered-by-xai/articleshowprint/128499381.cms
- MSR Research，*xAI launches Grok 4.20 Heavy with 16 specialized agents*（16-agent/Heavy 说法）：https://subscriptions.msrresearch.com/reports/ano-research/2026-02-23
- SiliconANGLE，*SpaceX launches Grok 4.7 with long-horizon processing, safety upgrades*，2026-09-21（Grok Bot harness/multi-agent）：https://siliconangle.com/2026/09/21/spacex-launches-grok-4-7-with-long-horizon-processing-safety-upgrades/
- eWeek，*Grok Build 1.0 Adds Full Command Previews as AI Agent Workflows Scale*，2026-08-09（Workflows 默认 128/1,024）：https://www.eweek.com/news/grok-build-1-0-security/
- RRI，*Grok Build Hadir Saingi Teknologi Claude Code*，2026-05-26（Grok Build 最多 8 个并行子 agent，媒体口径）：https://rri.co.id/takengon/iptek/2442870/grok-build-hadir-saingi-teknologi-claude-code
- Morph，*Grok Build vs Claude Code Comparison (2026)*（称默认并发上限 32；第三方对比）：https://www.morphllm.com/comparisons/grok-build-vs-claude-code
- Oracle OCI release note，*Use xAI Grok 4.20 and Grok 4.20 Multi-Agent in OCI Generative AI*，2026-03-24：https://docs.oracle.com/en-us/iaas/releasenotes/generative-ai/xAI-grok-4-20.htm
- Google Cloud docs，Grok 4.20（可用性日期）：https://docs.cloud.google.com/gemini/platform/models/partner-models/grok/grok-4-20
- Gigazine，*Cursor is being rebranded as 'Grok Build'*，2026-12-01：https://gigazine.net/gsc_news/en/20261201-grok-build

### 独立研究
- Gebran & Bentley，*AI Agents as a Research Team: A Human-Supervised Case Study in Stellar Spectroscopy*，arXiv:2610.05424，2026-10-04：https://arxiv.org/abs/2610.05424

### 说明
- 官方 x.ai/grok.com 新闻页对自动访问有 Cloudflare 限制；本补充中的官方发布文原句来自搜索引擎索引到的官方页面文本（日期、标题、原句均可在对应 URL 复核）。文档页（docs.grok.com）为直接拉取。
- “8 个并行子 agent”和“32 个并发 subagent”均来自媒体/第三方，不是官方文档的固定规定；官方文档只对 Workflows 给出 1–1,024 的 agent 预算，对 Cloud Agents 给出“按套餐的并发上限”，对 subagent 给出“可并行”但没有公开固定数值。
