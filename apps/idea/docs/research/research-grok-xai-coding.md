# Grok / xAI：编码 Agent 的官方资料与 token 数据（补充）

> 检索与核对：2026-12-25。xAI（官方页面品牌 SpaceXSI / SpaceX Super Intelligence）在 2026-08-14 完成对 Cursor 的收购，2026-12-01 Cursor 品牌并入 **Grok Build**。因此 2026 年下半年的“Grok Build”官方文档同时包含 xAI 原生 Grok 模型与 Cursor 的 Agents Window、Composer、模型 Router、Bugbot 体系。本文按 **2026-12 的官方文档**描述，并标注时间点。
> 只列原文与数字，不做模型优劣评价。

## 结论摘要

1. **有对应材料，且形态是“产品文档 + 模型卡 + 发布博客”，不是学术论文。** Grok Build 提供 `/goal`、Plan/Review/Approve、Projects（coordinator）、Subagents、Workflows、Auto-review、Bugbot PR review、PR Routing & Approval；最贴近“人给目标 → 规划 → 执行 → 纠错 → 提交验收”的是 **Projects + `/goal` + Workflows + Bugbot**。
2. **xAI 的模型类型不是“大/小两类”。** Grok Build 支持 **Grok 4.7/4.6/4.5、Composer 2.5**，以及 **Claude / Gemini / GPT / Muse / GLM / Kimi** 等第三方模型；还有 **Grok Build Router**（ML 分类器，Cost/Balance/Intelligence 三种优化模式）。文档列出的路由池为 **17 个模型名**。
3. **token 数据有限，但不是没有。** xAI 自报 **Grok 4.6 平均 41,136 output tokens/任务**（CursorBench 3.2，xhigh）；**Grok Code Fast 1 缓存命中 >90%**；Grok API cookbook 跑一个 7–8 轮 bug-fix 会话，第 4 轮后 **80%–99% 的输入被缓存**，单次 3–5 美分。外部 **Artificial Analysis** 测 **Grok 4.7 xhigh 约 81k output tokens/任务**（Grok 4.6 high 约 36k、GPT-6 Astra max 约 27k），其模型页给 **input 10.4M / output 105k / output-input 比 1.003%**。**没有按模型档位或角色拆分的 token 占比。**
4. **Grok 5 尚未发布。** 官方 2026-01 仍说“Grok 5 is currently in training”；2026-12 的 release notes/模型卡里没有 Grok 5。当前最新是 **Grok 4.7**；Grok 4.6 是 1.5T-scale；`grok-build-0.1` 已于 2026-11-19 EOL。
5. **与 OpenAI/Anthropic 最显著的差异是“模型无关”。** Grok Build 明确支持第三方模型并提供模型 Router；OpenAI/Anthropic 的官方编码 agent 主要围绕自有模型档位。xAI 自己也没有公布 per-model/per-role token 拆分。

---

## 1. 时间线（只列官方）

| 日期 | 事件 | 来源 |
|---|---|---|
| 2025-07-09 | Grok 4 / Grok 4 Heavy；Heavy 用 **parallel test-time compute**，多个 Agent（Agent 1/2/3）并行；不是编码 agent | [Grok 4](https://x.ai/news/grok-4) |
| 2025-08-28 | Grok Code Fast 1：面向 agentic coding 的快速模型 | [发布文](https://x.ai/news/grok-code-fast-1) |
| 2026-01-06 | 官方：**Grok 5 is currently in training** | [Series E](https://spacexsi.com/news/series-e) |
| 2026-05-14 | Grok Build beta（release notes） | [Release notes](https://docs.x.ai/developers/release-notes) |
| 2026-05-19 | Grok Build 0.1（`grok-build-0.1`）early access | [Release notes](https://docs.x.ai/developers/release-notes) |
| 2026-05-25 | Introducing Grok Build | [发布文](https://x.ai/news/grok-build-cli) |
| 2026-05-29 | Grok Build 0.1 on API | [发布文](https://x.ai/news/grok-build-0-1) |
| 2026-06-22 | Introducing `/goal` | [发布文](https://x.ai/news/introducing-goal) |
| 2026-07 | Workflows in Grok Build | [发布文](https://x.ai/news/workflows) |
| 2026-07-16 | Grok 4.5 | [发布文](https://spacexsi.com/news/grok-4-5) |
| 2026-08-12 | Grok 4.6 | [发布文](https://spacexsi.com/news/grok-4-6) / [模型卡](https://spacexsi.com/safety/model-cards/grok-4-6) |
| 2026-08-14 | SpaceX 完成对 Cursor 的收购 | [Cursor is now Grok Build](https://grok.com/news/cursor-is-now-grok-build) |
| 2026-09-21 | Grok 4.7 | [发布文](https://spacexsi.com/news/grok-4-7) / [模型卡](https://spacexsi.com/safety/model-cards/grok-4-7) |
| 2026-10-12 | The X Subscription 把 Grok、Grok Bot、Cursor、X Premium 合并 | [发布文](https://x.ai/news/x-subscription) |
| 2026-11-19 | `grok-build-0.1` EOL | [Release notes](https://docs.x.ai/developers/release-notes) |
| 2026-12-01 | **Cursor is now Grok Build**；SpaceXSI 与 Cursor 的编码产品统一品牌 | [发布文](https://grok.com/news/cursor-is-now-grok-build) |

**注意**：2026-12 的 Grok Build 文档里大量保留 Cursor 的术语与路径（`Agents Window`、`Composer 2.5`、`Cursor.models.list()`、`legacy Cursor plans`、`Bugbot` 的 `Cursor Bugbot` check 等）。以下按当前合并后的 Grok Build 文档描述，不推断股权细节。

---

## 2. “人给目标 → 自主规划/执行/纠错/提交验收”：Grok Build 的实际机制

### 2.1 Projects：coordinator 规划，worker 执行，结果回人检查

[Projects 文档](https://docs.grok.com/build/agents-window/agent/projects) 的原话：

> “A Project takes on a larger body of work, such as a feature, a migration, or a full app. You direct it by chatting with its coordinator agent. **The coordinator doesn't write code itself. It plans the work, delegates it to agents that write the code, and brings the finished work back to you to check.**”

- Project “maintains context over months of work, delegates tasks to many agents in parallel, and performs recurring work without being prompted”。
- Coordinator 会“creates and manages agents on your behalf, running as many in parallel as the work needs”；因为它是 delegate 而不是 execute，所以保持 response。
- 创建 Project 时要选 repository 和 **coordinator 使用的模型**；Projects 运行在 Cloud Agents（Premium 及以上）。
- Project 支持 **subscriptions**：监听 Slack 消息、PR 活动、CI、定时任务，检测到事件后不需 prompt 就采取动作。
- Coordinator 可以“starts a local agent”完成本机测试；Project 有共享上下文（research/artifacts/learnings），跨 cloud/local machines 同步；可多人协作。
- **这是 xAI 对“planner/coordinator + worker”最直接的官方表述；coordinator 明确不写代码，worker 写代码。**

### 2.2 `/goal`：长任务目标 + 每轮自检 + 完成前自我审计

[Goals 文档](https://docs.grok.com/build/modes-and-commands#goals)：

> “`/goal` gives Grok an objective and lets it work toward it across many rounds, without you prompting each step. Goals work best for long-running, hard tasks with measurable success criteria.”

- **After every round**：Grok 检查进度，决定继续、停下要你提供信息、或认为目标完成。
- **When the goal looks done**：Grok **audits its own work against the objective** 后才标记 complete。
- 如果连续几轮卡住，会暂停；`/goal resume` 继续。
- `/goal` 或 `/goal status` 会显示 goal、status、**tokens used**、time elapsed；`/goal pause` 暂停。
- 环境变量 `GROK_GOAL=0` 可关闭 `/goal`。
- 官方文档没有说 `/goal` 的检查由**另一个模型**完成；写的是 Grok 自己每轮检查、完成前 audit。**对比：Anthropic Claude Code 的 `/goal` 明确是“a separate model checks after every turn”。**

### 2.3 Plan / Review / Approve：人类在执行前批准计划

[Plan mode 文档](https://docs.grok.com/build/features/plan-mode)：

- “In plan mode the agent explores the codebase and drafts a plan for your approval before it edits anything.”
- **Only Markdown files may be edited until you approve**；其他编辑被拒绝，包括 auto / always-approve 模式。
- 计划预览可以 **Approve and start building**、**Request changes**、**Comment**、**Quit plan**；**Auto 和 always-approve 不会跳过这个 review**。
- 子代理继承 permission mode；plan/explore 子代理的 edits 也会被拒绝。
- **限制**：Plan mode gates edit tools，**不 gate shell**；官方明确说 bash 仍可以通过 redirection 写文件。因此 Plan mode 不是 sandbox。
- 另有 `/auto-review`：**Auto 模式用 classifier 自动批准安全工具调用**，危险工具仍可能提示；Always-approve 跳过提示（deny rules/hooks 仍生效）。Mode 循环为 Agent → Plan → Ask → Auto → Always-approve。[Permissions](https://docs.grok.com/build/features/permissions)

### 2.4 Subagents / Workflows / Agent messaging：执行、并行、纠错

**Subagents**（[终端文档](https://docs.grok.com/build/features/subagents) / [Agents Window 文档](https://docs.grok.com/build/agents-window/subagents)）：

- 每个 subagent 是“独立的 child session，有自己的 context”，完成后把 summary 返回父 agent。
- 内置类型：`general-purpose`、`explore`（只读搜索）、`plan`（只出计划，不跑 shell、不改文件）。
- Agents Window 内置 `Explore` 和 `Browser`；**Explore 默认用更快的模型**，用于大量并行搜索；文档说“Model flexibility: The explore subagent uses a faster model by default”；“Cost efficiency: Faster models cost less. Isolating token-heavy work in subagents with appropriate model choices reduces overall cost.”
- 自定义 subagent 可以配置 prompts、tool access 和 **models**；**默认 inherit 父 agent 的模型**，可在 YAML frontmatter 里用 `model` 覆盖；Agent SDK 也写“Omit model to inherit the parent's model.”
- 父 agent 可以用 **task tool** 委派；Agent 可自动启动 subagent。
- **Agent messaging**：主 agent 可以在不停止 subagent 的情况下纠正它；subagents 可以互相传递发现。

**Workflows**（[文档](https://docs.grok.com/build/features/workflows) / [发布文](https://x.ai/news/workflows)）：

- Workflow 是 JavaScript module，启动后台 subagents 并返回一个 result；Grok 用 plain language 生成小脚本、并行运行、汇总。
- `host.agent(prompt, options)` 的 `model` 选项可指定该 agent 的模型；不带则用 session 的模型。
- `--agent-budget`：Run 默认预算 **128 个 agent**，大任务可到 **1,024**；`/workflow resume` 可继续。
- 发布文还写：orchestration scripts “fan a task out across hundreds of parallel agents, verify the results, and report back in one background run”；`/workflows` 查看 “phase by phase, with per-agent token counts”。
- 文档没有公布 workflow 层面的 total token 拆分，但产品界面提供 **per-agent token counts**。

**OpenAI/Anthropic 对照**：Grok Build 的 coordinator/subagent 体系更接近“多 agent 团队 + 多模型路由”；OpenAI/Anthropic 目前公开的编码系统主要是主 agent + reviewer/checker 的 2–3 个角色。

### 2.5 提交验收：Projects → PR → Bugbot / PR Routing → 人

- **PR 创建**：Grok Build 的 cloud agents “can also open pull requests as part of a task”；Origin 支持“open and merge pull requests”；AI pair programming 也可以“Ask Grok Build to create a pull request to finish your work”。[Pull requests](https://docs.grok.com/build/agents-window/origin/pull-requests)
- **PR 评审**：[Bugbot](https://docs.grok.com/build/agents-window/bugbot) “reviews pull requests and identifies bugs, security issues, and code quality problems”；每次 PR update 自动 review，或评论 `cursor review` / `bugbot run` 触发；留 inline comments、explanation、fix suggestions；发布 CI check（`Cursor Bugbot`，可被 branch protection require）。
- **PR 批准自动化**：Automations 里的 **PR Routing & Approval** “routes pull requests to reviewers and can approve low-risk changes”。[Automations](https://docs.grok.com/build/agents-window/cloud-agent/automations)
- **最终人检查**：Projects “brings the finished work back to you to check”；Pull requests 可由人 merge；PR Routing 可自动 approve 低风险变更。Bugbot/PR Routing 是可配置的自动化，Bugbot check 可被 branch protection require，但不是强制人工 merge gate。
- **区别**：Auto-review 是**工具调用审批**的 classifier；Bugbot 是**PR diff 评审**；PR Routing & Approval 是**PR 审批自动化**；三者不是同一个层。

---

## 3. 模型类型：Router + 多模型池 + 按角色/代理选模型

### 3.1 Grok Build 的模型池

[Models & pricing](https://docs.grok.com/build/agents-window/models-and-pricing) / [Available models](https://docs.grok.com/build/agents-window/help/models-and-usage/available-models)：

- “Grok Build supports frontier models from **Anthropic, Google, SpaceXSI, and more**.”
- 包含（included）模型：**Grok 4.7、Grok 4.6、Grok 4.5、Composer 2.5**。
- **Grok 4.7** 当前是 Grok Build 的默认/旗舰模型，面向“最难、最长”的任务；**Composer 2.5** 是“fast, cost-efficient model”，面向日常编码；Grok 4.6 在 4.7 之前是默认模型，面向 harder/longer work；Grok 4.5 older。
- 第三方模型（Premium 及以上，按 API list price，从 prepaid credit 扣）：文档列出的例子包括 **Claude Haiku 5.5 / Sonnet 5.5 / Opus 5.5 / Fable 5.2 / Fable 5.1、Gemini 4 Carbon / Hydrogen / Argon、Gemini 3.8 Flash、GPT-5.6 Terra / Luna、Muse Wonder、GLM 5.2、Kimi K3**。
- **“No single model is required.”** 团队管理员可以 block 模型，Router 会在 allowlist 中选；block 太多会降低 routing quality。

### 3.2 Grok Build Router：按请求选模型，不是按“大参数拆任务、小参数执行”

[Router 文档](https://docs.grok.com/build/agents-window/help/models-and-usage/cursor-router)：

- “Grok Build Router is the intelligent routing behind Auto. It sends each request to a model that fits the task, with **Cost, Balance, and Intelligence** modes.”
- “An **ML classifier** runs on each agent request and routes by task type and complexity. **Simple requests go to fast, cost-efficient models. Complex work goes to frontier models.** The goal is to pick the cheapest model that still produces comparable results for that request.”
- 路由是 data-driven、**不能按请求配置**；用户通过优化模式 steering；团队 blocked 模型会 fallback。
- **Cost**：optimizes token spend；**Balance**：新用户默认；**Intelligence**：更 capable 的模型，“delivers about 20 to 30% higher quality than Cost mode”。Cost 是 classic Auto，不走新 Router；Balance/Intelligence 才走 Router。
- Cost mode（classic Auto）按 first-party pool 计费；Balance/Intelligence 按 routed model 的 list price 计费；第三方路由还涉及 third-party usage。
- Router 的 routed model identity **默认隐藏**；团队管理员可以设为 Displayed。
- SDK 里 Router 是 model id `auto-smart`，参数 `optimize_for` = `cost` / `balanced` / `intelligence`。
- **模型池规模**：文档列出的路由池至少 **17 个模型名**：Grok 4.7/4.6/4.5；Claude Haiku 5.5、Sonnet 5.5、Opus 5.5、Fable 5.2/5.1；Gemini 4 Carbon/Hydrogen/Argon、Gemini 3.8 Flash；Muse Wonder；GPT-5.6 Terra/Luna；GLM 5.2；Kimi K3。
- 这是 xAI 对“几种类型模型”的最直接回答：**不是 2 种参数规模，而是“路由器 + 多模型池 + 按请求/按角色选择”**。

### 3.3 按角色/代理选模型

- **Projects**：创建 Project 时选 **coordinator 的模型**；coordinator 不写代码，worker agents 写代码。[Projects](https://docs.grok.com/build/agents-window/agent/projects)
- **Subagents**：内置 `Explore`/`Browser` **自动选模型**（Explore 用更快的模型）；自定义 subagent **默认 inherit 父模型**，可用 `model` 字段覆盖；Agent SDK 同样写“Omit model to inherit”。[Agents Window subagents](https://docs.grok.com/build/agents-window/subagents) / [SDK subagents](https://docs.grok.com/build/agents-window/agent-sdk/reference/subagents)
- **Workflows**：每个 `host.agent(...)` 可指定 `model`；不带则用 session 模型。[Workflows](https://docs.grok.com/build/features/workflows)
- **Settings**：可分别设置 **web search model、session summary model、image description model**；`GROK_MODELS_BASE_URL` 还可接自定义 inference / 模型列表。[Settings](https://docs.grok.com/build/settings/reference)
- **Agent**：模型只是三个组件（Instructions / Tools / Model）之一；Grok Build 为每个模型调 instructions 和 tools，不要求所有模型用同一套。[Agent overview](https://docs.grok.com/build/agents-window/agent/overview)
- **Built-in Explore**：官方直接说“faster model” + “cost efficiency” + “token-heavy work in subagents”。这是 xAI 自己承认的“按角色用更便宜模型”的场景，但没有给 token 占比。

### 3.4 参数大小、effort、speed、context、provider 是多维的

- **Grok 4.6**：模型卡写是 **1.5T-scale** 模型家族；重点 long-running agents；500k context；$2/$0.5/$6（<200k input）或 $4/$1/$12（>200k）；effort low/medium/high/xhigh，默认 high；发布文提到 longer trajectories 出现更多 self-testing and verification。[Grok 4.6 模型卡](https://spacexsi.com/safety/model-cards/grok-4-6) / [Release notes](https://docs.x.ai/developers/release-notes) / [发布文](https://spacexsi.com/news/grok-4-6)
- **Grok 4.7**：发布文写“**new, larger base model**” vs 4.6；更强的 self-verification；四 effort；256k 标准、500k long context；$2/$0.5/$6，Fast $4/$12，>256k 2x/3x；同 4.6 的价格和速度。[Grok 4.7 发布文](https://spacexsi.com/news/grok-4-7) / [模型卡](https://spacexsi.com/safety/model-cards/grok-4-7)
- **与 Cursor 的关系**：Grok 4.5 发布文写“trained alongside Cursor”；Grok 4.6 模型卡写“developed in collaboration with Cursor”并“received supplemental training on anonymized Cursor workflow data”；Grok 4.7 模型卡同样写有 Cursor workflow 数据的 supplemental training。[Grok 4.5](https://spacexsi.com/news/grok-4-5) / [Grok 4.6 模型卡](https://spacexsi.com/safety/model-cards/grok-4-6) / [Grok 4.7 模型卡](https://spacexsi.com/safety/model-cards/grok-4-7)
- **Composer 2.5**：200k context；fast / cost low / intelligence frontier；默认 fast；standard 版优化 cost per token；$0.5/$0.2/$2.5，Fast $3/$0.5/$15。[Composer 2.5](https://docs.grok.com/build/agents-window/models/cursor-composer-2-5)
- **Grok Build 0.1**：2026-05 的 coding model，100+ tokens/s，$1/M input、$2/M output；2026-11-19 EOL。[Release notes](https://docs.x.ai/developers/release-notes) / [发布文](https://x.ai/news/grok-build-0-1)
- **Grok Code Fast 1**：2025-08 的“compact form factor”快速编码模型；$0.20/$1.50/$0.02 cache；SWE-bench Verified 70.8%（xAI 内部 harness）。[发布文](https://x.ai/news/grok-code-fast-1)
- **Fast 变体 / long context / effort**：xAI 在同一个模型名下标出 Standard / Fast / 500k 等档位；**参数大小不是唯一分档轴**。`Fast` 通常是更高价格换更高速度；effort 是 token/compute 控制；long context 是 input 超过阈值后的加价。

**结论**：xAI 的“类型”至少包括：模型家族/参数规模、推理 effort、speed 变体、context 档位、provider（xAI/Claude/Gemini/GPT/…）、路由模式（Cost/Balance/Intelligence）、角色（coordinator/worker/Explore/Bugbot/…）。用户最初说的“大参数拆任务、小参数执行”只覆盖其中一个轴，而且**xAI 的 coordinator 模型是可选的，Explore 反而用更快模型**，不是固定的“大规划/小执行”。

---

## 4. Token 数据：xAI 自己与外部评测分别给了什么

### 4.1 xAI 自己公布的数字

| 来源 | 数字 | 口径 |
|---|---|---|
| [Grok 4.6 模型卡](https://spacexsi.com/safety/model-cards/grok-4-6) | **41,136 output tokens/任务**（xhigh） | CursorBench 3.2，Cursor agent harness；**只算 output tokens**；没有 input/cache 拆分 |
| Grok 4.6 模型卡 | “reaching results with **fewer steps and fewer output tokens** than other frontier models” | 相对 claim；没有给 competitor 的 token 值 |
| [Grok 4.7 模型卡](https://spacexsi.com/safety/model-cards/grok-4-7) | 图中有 **Average output tokens per task**（0–150k），但正文没有给 Grok 4.7 的精确均值 | CursorBench 4.0；与 3.2 不可比（官方明确说 4.0 增加更长任务，scores not comparable） |
| Grok 4.7 模型卡 | “**fewer output tokens** than other frontier models”；“self-verifying more effectively” | 没有给具体 token 数 |
| [Grok Code Fast 1](https://x.ai/news/grok-code-fast-1) | **缓存命中率 >90%**（与 launch partners 使用时）；SWE-bench Verified **70.8%**（xAI 内部 harness）；$0.20/$1.50/$0.02 每百万 input/output/cached input | “regularly achieving cache hit rates above 90%”；没有说缓存占总量多少 |
| [Grok API cookbook](https://docs.x.ai/cookbook/examples/bug-report-to-fix) | 7–8 轮、40–50 秒、**3–5 美分/次**；第 4 轮起 **80%–99% 的 input 被缓存**；cached token 价格为 1/4 | 一个 bug-report-to-fix 示例；不是 benchmark；无精确 token 总量 |
| [Grok Build `/goal`](https://docs.grok.com/build/modes-and-commands#goals) | `/goal status` 显示 **tokens used** 和 time elapsed | 产品级埋点；无公开聚合 |
| [Grok Build Workflows](https://x.ai/news/workflows) | `/workflows` 显示 **per-agent token counts**；runs budget **128 agents**，最大 **1,024** | 产品 UI；无公开聚合 |
| [Grok Build `/usage`](https://docs.grok.com/build/modes-and-commands) | 显示 credit usage | 按 credit，不是按模型 token share |
| [Models & pricing](https://docs.grok.com/build/agents-window/models-and-pricing) | Grok 4.7 $2/$0.5/$6（input/cache read/output）；Fast $4/$1/$12；500k 2x/3x；Grok 4.6 $2/$0.5/$6（<200k），$4/$1/$12（>200k）；Composer 2.5 $0.5/$0.2/$2.5，Fast $3/$0.5/$15 | 每百万 token；不是占比 |

**xAI 没给**：按模型（Grok 4.7 vs 4.6 vs Composer vs Claude/Gemini/GPT）的 token 占比；按角色（coordinator / worker / Explore / Bugbot）的 token 占比；Grok 4.6/4.7 的 input token 数、cache share、output share；Router 的路由分布。

### 4.2 外部 Artificial Analysis 的实测

[“Benchmarking Grok 4.7”](https://artificialanalysis.ai/articles/benchmarking-grok-4-7)（2026-09-21）：

- **Grok 4.7 (xhigh) 约 81k output tokens / Intelligence Index 任务**；
- **Grok 4.6 (high) 约 36k**；
- **GPT-6 Astra (max) 约 27k**；
- 即 Grok 4.7 比 4.6 高约 **125%**、比 GPT-6 Astra 高约 **196%**。
- 注意：4.7 是 xhigh、4.6 是 high、GPT-6 是 max，**不是同 effort**；这是 AA 的发布设置。
- AA 还写：Grok 4.7 “gains come with higher token usage”。

[Artificial Analysis 的 Grok 4.7 模型页](https://artificialanalysis.ai/models/grok-4-7)：

- **Input tokens per task 10.4M**；
- **Output/input 1.003%**；
- **Output tokens per Intelligence Index task 105k**；中位数 **58.4k**；AA 称其 “very verbose”。

> ⚠️ 两个 AA 数字（81k 与 105k）来自 AA 的不同页面/时间，聚合口径可能不同；本文并列标注，不混用。xAI 模型卡的 “fewer output tokens” 是 **CursorBench** 语境，AA 的 81k/105k 是 **Intelligence Index** 语境，任务集不同，不能直接对照。

**能得出的实际结论**：
- Grok 4.6 的 **41,136 output tokens/任务**是 xAI 自己的精确数（CursorBench 3.2，xhigh）。
- Grok 4.7 的 **81k/105k output tokens**是外部 AA 的数；xAI 模型卡没有给精确均值。
- Grok 4.7 的 **input 10.4M / output 105k / 1.003%** 表明 output 约占总 token 的 **1%**，input 占绝对多数——这与上一份报告中 OpenAI/Anthropic 模型的 input 主导一致，但来自不同评测集，不能直接合并。
- **没有** per-model 或 per-role 的 token 占比。xAI 的产品能显示 per-agent token counts 和 goal tokens used，但不公开发布聚合。

---

## 5. 与 OpenAI / Anthropic 的对照（只列结构差异）

| 维度 | OpenAI | Anthropic | xAI / Grok Build |
|---|---|---|---|
| 目标驱动编码 agent | [Harness engineering](https://openai.com/index/harness-engineering/) / Codex | [Building effective agents](https://www.anthropic.com/research/building-effective-agents) / [Claude Code](https://code.claude.com/docs/en/best-practices) | Grok Build `/goal`、Projects、Plan/Review/Approve |
| 规划角色 | 主 agent + agent reviewers；manager pattern | Opus lead / orchestrator-workers | **Projects coordinator**（明确不写代码） |
| 执行 | Codex 主 agent | Sonnet subagents / Claude Code | worker agents、subagents、workflows |
| 验证/纠错 | Auto-review agent；agent-to-agent PR review | `/goal` 由另一个模型检查；`/code-review` 新 subagent | `/goal` 自己每轮检查 + 完成前 audit；Auto-review classifier；Workflows verify；Bugbot PR review；PR Routing & Approval |
| 模型档位 | 主模型 + reviewer；OpenAI 模型 | Opus/Sonnet/Haiku/Fable 等自有档位 | **Grok 4.7/4.6/4.5 + Composer + 第三方 Claude/Gemini/GPT/…；Router** |
| 多模型路由 | 官方编码 agent 主要是自有模型；无公开“跨供应商”路由 | 官方编码 agent 主要是 Claude 档位 | **Grok Build Router**（ML 分类器；Cost/Balance/Intelligence）；17 个模型名池 |
| Token 数据 | Auto-review 模式占 Codex Desktop token 多数；无 per-model | 4×/15× chat；无 per-model | 41,136 output/任务（4.6）；AA 10.4M input / 105k output / 1.003%；无 per-model/per-role |
| 人工验收 | 2025 要求 manual review；2026 内部文中 review 可 agent-to-agent，人负责 outcomes | 文档明确“person approving merge/deploy” | Plan 批准；Projects 把结果拿回来给你 check；Bugbot/PR Routing 可自动评审/批准低风险；可人 merge |

**最值得注意的差异**：Grok Build 是“模型无关的编码 harness”——官方文档直接说支持 Anthropic/Google/SpaceXSI 等模型、有 Router、有 per-subagent/per-workflow model 选择；OpenAI/Anthropic 的官方编码 agent 主要围绕自有模型族。**因此“Grok 团队用了哪几种模型”更准确的答案是：它把模型选择做成路由器、角色配置和第三方模型市场，而不是固定的大/小两种。**

---

## 6. 未公开 / 不能推断

1. **xAI 未公开 per-model 或 per-role token 占比**：Grok 4.7 vs 4.6 vs Composer vs Claude/Gemini/GPT 各占多少；coordinator vs worker vs Explore vs Bugbot 各占多少。
2. **xAI 模型卡只给 output tokens/task（Grok 4.6 41,136），没有 Grok 4.6/4.7 的 input token、cache share、output share**。AA 的 10.4M input / 1.003% 是外部评测。
3. **Router 不公开路由分布**；routed model identity 默认隐藏，团队管理员才能 Displayed。
4. **Grok 5 未发布**；官方 2026-01 仍说 in training，2026-12 的 release notes/模型卡没有 Grok 5。当前最新是 Grok 4.7。
5. **`grok-build-0.1` 已 EOL**（2026-11-19）；`Grok Code Fast 1` 是 2025-08 的旧模型；当前 Grok Build 的 fast/economy 模型是 Composer 2.5 + 第三方模型池。
6. **没有 xAI 的学术论文/受控实验**（本次检索到的是模型卡、发布博客、Grok Build 文档、xAI cookbook）；AA 是第三方评测，不是 xAI 的 per-role 拆分。
7. **Grok 4 Heavy（2025-07）** 使用 parallel test-time compute，多个 Agent 并行考虑假设；它不是编码 agent，也没有 token 拆分。Grok 4 的“Agent 1/2/3”不能当作 Grok Build 的 token 证据。
8. **Plan mode 不是 sandbox**：官方明确说只 gate edit tools、不 gate shell；bash 仍可重定向写文件。Auto-review classifier 是 best-effort，不是安全边界，需要 sandbox/allowlist 配合。[Plan mode](https://docs.grok.com/build/features/plan-mode) / [Agent SDK](https://docs.grok.com/build/agents-window/sdk/typescript)
9. **Projects / Bugbot / PR Routing 的 token 数据**：文档没有给 token 拆分；Bugbot 的 review usage 与 agent request 分开计，但未公开聚合。

---

## 7. 来源清单（2026-12-25 核对）

**xAI / SpaceXSI 官方**
- [Grok Build 文档入口](https://docs.grok.com/build/overview)
- [Modes and commands（含 `/goal`）](https://docs.grok.com/build/modes-and-commands)
- [Projects（coordinator / worker）](https://docs.grok.com/build/agents-window/agent/projects)
- [Agent overview（coordinator / Agent / tools）](https://docs.grok.com/build/agents-window/agent/overview)
- [Subagents（Agents Window）](https://docs.grok.com/build/agents-window/subagents)
- [Subagents（终端）](https://docs.grok.com/build/features/subagents)
- [Workflows](https://docs.grok.com/build/features/workflows)
- [Plan mode](https://docs.grok.com/build/features/plan-mode)
- [Permissions / Auto-review](https://docs.grok.com/build/features/permissions)
- [Bugbot（PR review）](https://docs.grok.com/build/agents-window/bugbot)
- [Automations（PR Routing & Approval）](https://docs.grok.com/build/agents-window/cloud-agent/automations)
- [Pull requests](https://docs.grok.com/build/agents-window/origin/pull-requests)
- [Grok Build Router](https://docs.grok.com/build/agents-window/help/models-and-usage/cursor-router)
- [Available models](https://docs.grok.com/build/agents-window/help/models-and-usage/available-models)
- [Models & pricing](https://docs.grok.com/build/agents-window/models-and-pricing)
- [Settings reference](https://docs.grok.com/build/settings/reference)
- [Grok 4.7 使用指南](https://docs.grok.com/build/agents-window/help/models-and-usage/grok-4-7)
- [Grok 4.6 使用指南](https://docs.grok.com/build/agents-window/help/models-and-usage/grok-4-6)
- [Composer 2.5](https://docs.grok.com/build/agents-window/models/cursor-composer-2-5)
- [Grok API cookbook: Bug Report to Fix](https://docs.x.ai/cookbook/examples/bug-report-to-fix)
- [Release notes](https://docs.x.ai/developers/release-notes)

**xAI 发布文 / 模型卡**
- [Grok Code Fast 1（2025-08-28）](https://x.ai/news/grok-code-fast-1)；[模型卡 PDF](https://data.x.ai/2025-08-26-grok-code-fast-1-model-card.pdf)
- [Introducing Grok Build（2026-05-25）](https://x.ai/news/grok-build-cli)
- [Introducing `/goal`（2026-06-22）](https://x.ai/news/introducing-goal)
- [Workflows in Grok Build（2026-07）](https://x.ai/news/workflows)
- [Grok Build 0.1 on API（2026-05-29）](https://x.ai/news/grok-build-0-1)
- [Introducing Grok 4.6（2026-08-12）](https://spacexsi.com/news/grok-4-6)；[模型卡](https://spacexsi.com/safety/model-cards/grok-4-6)
- [Introducing Grok 4.7（2026-09-21）](https://spacexsi.com/news/grok-4-7)；[模型卡](https://spacexsi.com/safety/model-cards/grok-4-7)
- [Grok 4 / Grok 4 Heavy（2025-07-09）](https://x.ai/news/grok-4)
- [Series E（2026-01-06，Grok 5 in training）](https://spacexsi.com/news/series-e)
- [Cursor is now Grok Build（2026-12-01）](https://grok.com/news/cursor-is-now-grok-build)
- [The X Subscription（2026-10-12）](https://x.ai/news/x-subscription)

**第三方（仅用于 token 实测）**
- [Artificial Analysis: Benchmarking Grok 4.7](https://artificialanalysis.ai/articles/benchmarking-grok-4-7)
- [Artificial Analysis: Grok 4.7 model page](https://artificialanalysis.ai/models/grok-4-7)
