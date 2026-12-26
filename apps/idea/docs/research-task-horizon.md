# 模型成功率 vs 任务时长：来源核查

> 核查日期：2026-12-25。只采用一手来源（METR 官网/arXiv、OpenAI 官网、Anthropic 官网与系统卡）；关键英文原句保留。二手报道（媒体、LessWrong 转述等）只在无法直接取到原推文时作为“转述线索”，并明确标注。

## 一句话结论

用户记忆最可能对应 **OpenAI 2026-09-06《Research acceleration: The view inside OpenAI》**：它按“人类预计完成时间”分档，报告 OpenAI 内部 Codex 任务的**零干预成功率**（2026 年 1–7 月）——2026 年 1 月的 **1–2 小时任务为 51%**、2026 年 7 月的 **32–64 小时任务为 16.7%（约 17%）**，同文还宣布达到“automated research intern”。如果记忆中的是“成功的 S 形曲线 / 50% 时间跨度 / 每 7 个月翻倍”，原始出处是 **METR 2025-03-19 的论文与博客**；METR 是独立评测机构，不是 OpenAI 或 Anthropic。Anthropic 自己发布的“成功率 vs 人类耗时”曲线在 **2026-01-15 的 Economic Index** 中（API 约 3.5 小时处 50%、Claude.ai 约 19 小时），它引用 METR 对 Sonnet 4.5 的 2 小时测值，并明确提醒两者不可直接比较。

## 0. 用户记忆的可能来源（先看这张表）

| 你记得的线索 | 最可能的一手来源 | 日期 | 它具体说了什么 |
|---|---|---|---|
| 「1–2 小时任务 51%」「32–64 小时 17%」「内部研究实习生 agent」 | OpenAI，《Research acceleration: The view inside OpenAI》 | 2026-09-06 | 内部 Codex 任务按人类预计时长分档的“零干预成功率”；1–2h 在 2026-01 为 50.7%，32–64h 在 2026-07 为 16.7%；同文称已达到“automated research intern by September”的目标 |
| 「S 形曲线」「50% 时间跨度」「每 7 个月翻倍」 | METR，*Measuring AI Ability to Complete Long Software Tasks*（arXiv:2503.14499）及博客 | 2025-03-18 / 2025-03-19 | 提出 50% time horizon；用 logistic 曲线刻画“成功率随人类任务时长的下降”；2019–2025 约每 7 个月翻倍 |
| 「Anthropic 发过成功率随任务时长下降的图」 | Anthropic Economic Index，《Economic Index: New building blocks for AI use》 | 2026-01-15 | 真实 Claude 使用数据中的 “Task success vs. human-only time”；API 约 3.5h 处 50%，Claude.ai 约 19h；METR 对 Sonnet 4.5 为 2h |
| 「30 小时」 | Anthropic，《Introducing Claude Sonnet 4.5》 | 2025-09-29 | “we've observed it maintaining focus for more than 30 hours on complex, multi-step tasks.”（观察性表述，没有给基准曲线） |
| 「GPT-5 约 2h18m」「Opus 4.5 约 4h49m」 | METR 对 GPT-5 / Claude Opus 4.5 的独立评测 | 2025-08-07 / 2025-12-20 | GPT-5 50% horizon 2h17m；Opus 4.5 4h49m（95% CI 1h49m–20h25m）。**不是** OpenAI/Anthropic 自己发布的指标 |

---

## 1. 先定义清楚：三种被混用的“任务时长 / 成功率”

| 指标 | 谁在用 | 任务从哪里来 | “成功”怎么量 | 任务长度怎么量 |
|---|---|---|---|---|
| **50% time horizon / p80 time horizon** | METR | 固定的 METR 任务集（HCAST、RE-Bench、SWAA；TH1.1 共 228 题） | 在固定任务集上跑多次，拟合 logistic 成功率曲线；取成功率降到 50%（或 80%）处 | **人类专家完成任务的时间**（不是模型运行时间）；有基线或估计时间 |
| **零干预成功率分档** | OpenAI 内部研究使用数据 | OpenAI 研究人员实际交给 Codex 的任务（2026-01–07） | 由分类器判断“成功”且“0 次人工干预”；排除结果不确定、样本 <50 会话/<50 用户的格子 | 分类器估计“人类完成同样任务要多久”，分桶 |
| **Task success vs. human-only time** | Anthropic Economic Index | Claude.ai 与 1P API 的真实会话样本 | Claude 自评“任务是否成功”；按 O*NET 任务层级聚合 | Claude 估计“人类独自完成该任务要多久”；线性回归拟合 |

关键英文原句（METR 论文摘要）：

> “We propose a new metric: **50%-task-completion time horizon**. This is the time humans typically take to complete tasks that AI models can complete with 50% success rate.”

METR 在 2026-01-22 的说明里特别强调：

> “**Time horizon is not the length of time AIs can work independently.** Rather, it's the amount of serial human labor they can replace with a 50% success rate. When AIs solve tasks they're usually much faster than humans.”

**p50 / p80 / 置信区间（容易误用的三点）**

- p80 不是独立测量。METR 用同一个两参数 logistic 拟合同时得到 p50 和 p80：
  > “p-TH = h_a (1/p − 1)^(1/β_a)”；“20% and 80% time horizons are not fully independent estimates from the 50% time horizon, because there aren't enough parameters to fit them separately.”
- p80 通常比 p50 短很多。论文原文：
  > “models' **80% time horizons are 4-6x shorter**, suggesting that even models that sometimes succeed on difficult and diverse tasks cannot reliably perform tasks of moderate length.”
- 置信区间很宽。METR 对 Opus 4.5 的 50% 值是 4h49m，但 95% CI 是 1h49m–20h25m；作者原话：
  > “I really have no idea whether Claude's ‘true’ time horizon is 3.5h or 6.5h.”
  > “Time horizons at 99%+ reliability levels cannot be fit at all without much larger and higher-quality benchmarks.”
- 所以：**“50% time horizon 为 X 小时”不等于“X 小时以内的任务都能交给 AI”**。METR 原话：
  > “A 50% time horizon of X hours does not mean we can delegate tasks under X hours to AIs.”

---

## 2. METR（独立非营利评测机构，不是 OpenAI / Anthropic）

METR 自我介绍：

> “METR (pronounced ‘meter’) is a **nonprofit** that studies the most advanced AI agents …”
> 全称：**Model Evaluation and Threat Research**；官网明确说 “METR has not accepted funding from AI companies”。

### 2.1 原始论文与博客（2025-03-18 / 2025-03-19）

- 论文：Thomas Kwa, Ben West et al., **“Measuring AI Ability to Complete Long Software Tasks”**, arXiv:2503.14499（v1 2025-03-18；v4 2026-07-10；NeurIPS 2025）。
- 博客：METR, **“Measuring AI Ability to Complete Long Software Tasks”**, 2025-03-19。

博客的核心句：

> “The length of tasks (measured by how long they take human professionals) that generalist frontier model agents can complete autonomously with 50% reliability has been **doubling approximately every 7 months** for the last 6 years.”

论文摘要的对应句：

> “frontier AI time horizon has **doubled approximately every seven months since 2019**, though the trend may have accelerated since 2024.”

博客还给出两端成功率，说明曲线形状：

> “current models have almost 100% success rate on tasks taking humans less than 4 minutes, but succeed <10% of the time on tasks taking more than around 4 hours.”

**版本提醒**：论文摘要中举的例子随版本改过。v1 说的是 Claude 3.7 Sonnet 约 50 分钟；v4 摘要改为 o3 约 110 分钟。博客的静态图和部分文字已标注过期，交互图现在显示的是 TH1.1（后续任务集），不再随新模型更新。博客原话：

> “Some of the text and figures in this post are out of date. The static figures and some claims in the text (e.g. the doubling time) reflect the state of the data at the time of original publication.”

论文还直接给出 80% 指标的结论（第 3.2.1 节）：

> “The doubling time in 80% time horizon (204 days) is similar to the doubling time of 50% time horizon (207 days), within margin of error. However, models' 80% time horizons are 4-6x shorter …”

### 2.2 领域扩展：How Does Time Horizon Vary Across Domains?（2025-07-14）

- 作者：Thomas Kwa 与 Vincent Cheng。
- 结论：科学 QA、数学竞赛、软件任务的 50% horizon 在 30–200+ 分钟，约每 2–6 个月翻倍；**视觉 computer use（OSWorld、WebArena）比软件/推理低 40–100 倍**；自动驾驶（Tesla FSD）更慢。
- 关键原句：
  > “Coding, math contest, and QA benchmarks all show 30-200 minute+ horizons doubling every ~2-6 months, with METR-HRS in the middle of the pack.”
  > “Visual computer use (OSWorld, WebArena) time horizons are 40-100x shorter than the software and reasoning cluster …”
  > “In video understanding … time horizon may not be an appropriate metric.”

**含义**：time horizon 不是一个跨领域通用的“自主工作时长”；任务分布换了，数字可以差几个数量级。

### 2.3 两个常被引用的模型级公布值

**GPT-5（2025-08-07）**，METR 独立评测报告：

> “we used our time-horizon evaluation and determined it has a **50% time-horizon of around 2 hours 17 minutes** on agentic software engineering tasks. That means we estimate it has a 50% chance of succeeding at software engineering tasks that would take human professionals (who are unfamiliar with the particular codebase) around 2 hours and 17 minutes.”

同报告还说 GPT-5 的 50% horizon 区间约 1–4.5 小时，并提醒高风险场景应看 80%：
> “models typically having **80% time horizons that are ~4-8x shorter** than their 50% time horizon.”

（该报告有一个特殊说明：因 NDA 和敏感信息，OpenAI 的 comms/legal 团队要求审阅并批准该报告；METR 称之为“the latter is not true of any other METR reports”。这并不改变“METR 是独立评测方”，但值得知道。）

**Claude Opus 4.5（2025-12-20）**，METR 官方 X 帖：

> “We estimate that, on our tasks, Claude Opus 4.5 has a **50%-time horizon of around 4 hrs 49 mins (95% confidence interval of 1 hr 49 mins to 20 hrs 25 mins)**. While we're still working through evaluations for other recent models, this is our highest published time horizon to date.”

同一线程的 80% 数值（由 LessWrong 帖子逐句转述 METR 原线程；X 二级回复未能直接抓取，故标注为转述）：

> “Despite its high 50%-time horizon, Opus 4.5's **80%-time horizon is only 27 minutes**, similar to past models and below GPT-5.1-Codex-Max's 32 mins. The gap between its 50%- and 80%-horizons reflects a flatter logistic success curve …”

**注意**：这里的 4h49m / 27min 是 2025-12 当时公布、**尚未做 2026-03-03 正则化修正**的数值。当前 TH1.1 数据是 4h53m / 49min（见 2.4）；这两个数字不能混用。

### 2.4 TH1.1 更新（2026-01-29）与当前仪表盘

METR 于 2026-01-29 发布 **Time Horizon 1.1**（任务数 170→228；8h+ 任务 14→31）。其趋势结论：

> “Our original time horizon dataset … showed a smooth trend with the frontier time-horizon doubling around every 7 months over the period 2019 to 2025.”
> “This hybrid trend shows exactly the same doubling time as the TH1 trend, of **196 days (7 months)**.”
> “The post-2023 doubling-time is **131 days** under TH1.1, compared to 165 days under TH1 …”
> 2024 年起：TH1 为 109 天，TH1.1 降至 **89 天**。

TH1.1 发布时的关键模型值（当时尚未做 2026-03 修正）：

| 模型 | TH1 50% (min) | TH1.1 50% (min) | 变化 |
|---|---:|---:|---:|
| Claude Opus 4.5 | 289 [110,1268] | 320 [170,729] | +11% |
| GPT-5 | 138 [68,281] | 214 [117,480] | +55% |
| Claude Sonnet 4.5 | — | 122 [59,252] | — |
| GPT-5.1-Codex-Max | — | 173 [81,411] | — |
| Claude Opus 4 | 86 [44,144] | 101 [58,170] | +18% |
| o3 | 94 [48,165] | 121 [74,201] | +29% |

**2026-03-03 正则化修正**：METR 修正了一个使 logistic 拟合变平的惩罚项错误。影响如下（METR 2026-03-20 说明）：

> “the recent update to fix a modeling mistake with regularization, which **decreased recent models' 50% time horizon results by up to 20%**, but had a smaller impact on earlier LLMs' 50% time horizons.”

> “The regularization made all the curve fits slightly shallower … It also has the effect of **generally lowering 80% time horizons** across all models.”

**当前（页面最后更新 2026-09-08）TH1.1 原始数据**取 GPT-5 203 min、Opus 4.5 293 min、Opus 4.6 719 min；80% 分别为 38 min、49 min、70 min。这也解释了为什么同一个模型会出现 138 / 214 / 203 分钟等不同数字：**任务套件版本 + 正则化修正 + 模型版本**都在变。

仪表盘还明确提示：

> “Measurements above 16 hrs are unreliable with our current task suite.”

### 2.5 Q4 2026 更新（2026-11-20）

标题实际是 **“AI R&D-relevant model capabilities are improving rapidly and are getting harder to measure”**（URL 含 q4-2026-capability-update），不是“Q4 2026 capability update”。

- 在 TH1.1 + TH2 合并任务集上，50% time horizon 约每 **3.61 个月**翻倍（95% CI 2.08–4.94），即 110 天；正文称与“previous TH1.1 doubling trend of 105 days”相近。
- 原句：
  > “Across our TH1.1 and TH2 tasks, we find that time horizons are doubling roughly every **3.61 months (95% CI 2.08-4.94), or 110 days** …”
  > “Across the TH1.1 and TH2 tasks, time horizons are doubling roughly every 3.6 months.”
- 该报告也转引了 OpenAI 的数字，作为旁证：
  > “For OpenAI, in January 2026, agents completed **51% of 1-2 hour tasks**. Both OpenAI and GDM report low success rates on tasks more than 32 hours long (GDM reports 13% on week or longer tasks, and OpenAI **17% on 32-64 hour tasks**).”
- 注意：TH2 更难；合并套件的 doubling time 不能直接与只看 TH1.1 的值比较。METR 也强调 3.6 个月是“当前任务/模型分布”的拟合，不是物理定律。

### 2.6 其他相关但不同的事

- **测量脚手架**：METR 2026-02-13 的 note 比较了 Claude Code / Codex 与 METR 默认 scaffold，结论是“neither Claude Code nor Codex outperform the default scaffolds METR uses”，且 GPT-5 / Opus 4.5 的差异在统计上不显著。也就是说，“换 Claude Code 测”并不会把 time horizon 显著拉高。
- **METR 不是实验室**：它评估 OpenAI、Anthropic、Google 等的模型，但不属于任何一家；不能把 METR 的数字写成“OpenAI 说 / Anthropic 说”。

---

## 3. OpenAI

### 3.1 《Research acceleration: The view inside OpenAI》（2026-09-06）

这是与用户数字最吻合的一手文章。它分析 OpenAI 研究组织内部 Codex 使用，**2026 年 1–7 月**。图表说明原文：

> “User-macro Codex task success rates for OpenAI researchers, January–July 2026, by estimated human task duration. **Success means a successful outcome with zero interventions.** Error bars show 95% bootstrap confidence intervals. Uncertain classifications and cells with fewer than 50 tasks or 50 users are excluded.”

另一张“结果构成”图的说明：

> “Outcome and intervention composition by estimated human task duration for OpenAI Research, January–July 2026. Shares are averaged across users; uncertain classifications are excluded.”

**按人类预计时长的“成功且零干预”份额（2026-01–07 汇总，按用户平均）**：

| 人类预计时长 | <15m | 15–30m | 30m–1h | 1–2h | 2–4h | 4–8h | 8–16h | 16–32h | 32–64h | 64–128h |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 成功 + 0 干预 | **86%** | 76% | 69% | 61% | 57% | 43% | 40% | 23% | 13% | 16% |
| 成功 + ≥1 干预 | 8% | 19% | 23% | 29% | 33% | 45% | 48% | 59% | 63% | 51% |

（另有 Failure / Tool errors 两类；因来源、权重和四舍五入，行内不一定严格加总到 100%。64–128h 的 16% 高于 32–64h 的 13%，样本较小，不宜过度解读。）

**逐月趋势（同一篇文章的另一张图，按“人类预计时长”分桶的零干预成功率）**：

| 月份 | 1–2h | 2–4h | 4–8h | 8–16h | 16–32h | 32–64h |
|---|---:|---:|---:|---:|---:|---:|
| 2026-01 | **50.7%** | 27.8% | 18.5% | 10.0% | — | — |
| 2026-07 | **64.4%** | 56.8% | 53.3% | 34.5% | 35.1% | **16.7%** |

**所以用户记得的“1–2 小时任务 51%”= 2026 年 1 月的 1–2h 档；“32–64 小时任务 17%”= 2026 年 7 月的 32–64h 档（2026-04 为 17.6%）。这两个数字来自同一张图，但不是同一个月，不能拼成“某个时点的曲线”。** 汇总口径下 1–2h 是 61%、32–64h 是 13%，与月度值也不同。

其他关键原句：

> “In the last 6 months, **over half of successful 4-8 hour tasks involved 1 or more interventions**.”
> “According to our measurements, we have now reached the goal, announced last fall, of having an **automated research intern by September of this year**. By ‘research intern,’ we mean a system that can carry out well-defined research tasks under human direction, including tasks that would take a skilled researcher a few days.”

**重要限定**：这不是公开模型基准，也不是“GPT-5/Opus 的官方分数”。它是 OpenAI 研究组织内部的 **Codex 任务租用数据**；“成功”是分类器判定的、且定义为 **0 次人工干预**；任务分布会随研究人员行为变化（原文也承认“researchers' changing choices about when and how to use agents”）。因此不能和 METR 的 50% time horizon、Anthropic 的 Economic Index 直接比较。

### 3.2 《Research acceleration: The jagged frontier》（2026-11-18；2026-12-23 更新）

这是 2026-09 文章的后续，改用更新后的方法，并继续报告“零干预成功率”按人类预计时长的分档：

> “Agents now complete **nearly half of two-to-four-hour research tasks on their own**.”
> “From March to October, estimated success rose from **23% to 46%** for tasks estimated to require **two to four hours** of human work, and rose from **13% to 35%** for tasks estimated to require **four to eight hours**.”

- 2–4h：2026-03 的 23% → 2026-10 的 46%。
- 4–8h：2026-03 的 13% → 2026-10 的 35%。
- 任务类型差异很大：2026-08-01 至 10-18，零干预成功率 “Communicate 69% / Analyze 58% / Build 43%”；任务层面 “monitoring runs 79% / launching training runs 35% / writing code for inference and serving stacks 25%”。
- 文章也说明：因模型更强，研究人员在每个时长桶里交给 agent 的任务类型可能变了；因此“同一桶内的变化”同时反映能力与任务选择变化。新版方法与此前 2026-09 的数字不完全可比。

### 3.3 GDPval、SWE-bench、SWE-Lancer：都与“成功率 vs 任务时长”不同

- **GDPval**（OpenAI，2025-09-25）：44 个职业、9 个行业、1,320 个真实任务，比较模型交付物与行业专家；核心指标是“更好/一样/更差”，并指出前沿模型完成 GDPval 任务“ roughly 100x faster and 100x cheaper than industry experts”，但作者明确说这**只是纯推理时间和 API 计费**，不含人工监督/迭代/整合。**没有按任务时长分档的成功率曲线**。
- **SWE-bench Verified**（OpenAI，2024-08-13）：人工校验的 SWE-bench 子集；OpenAI 为每个样本记录了“实现解决方案需要多久”的难度估计（1–4 小时、>4 小时等），但基准本身报告的是 **% resolved**，不是 time horizon。METR 后来用这些人类时间标注换算出“SWE-bench Verified 上的 time horizon”；那是 METR 的分析，不是 SWE-bench 的原生指标。
- **SWE-Lancer**（OpenAI，2025-02-18）：1,400+ Upwork 自由职业任务，按**真实美元价值**（$1M 总池，单任务 $50–$32,000）计分，而不是按时长。METR 还提示：在 SWE-Lancer 上“任务价值（可作为工程小时数的代理）与模型成功率不相关”，所以不能用它做“价值版 time horizon”。

---

## 4. Anthropic

### 4.1 Anthropic Economic Index（2026-01-15）：最接近“成功率 vs 任务时长”的 Anthropic 一手图

- 文章：**“Economic Index: New building blocks for AI use”**（2026-01-15）。
- 完整报告：**“Economic Index report: Economic primitives”**（2026-01-15；样本为 2025-11-13 至 11-20 的 1M Claude.ai 会话 + 1M 1P API transcripts；分类器主要使用 Sonnet 4.5）。
- 图的标题/说明：
  > **“Task success vs. human-only time.”** “This chart shows the relationship between **task success (%)** and **the time the task would require a human to complete alone**, all measured at the **O\*NET task level** and split by platform. The dashed lines show the fit from a **linear regression**.”
- 核心数字与原句：
  > “METR's benchmark suggests that Claude Sonnet 4.5 (the model in our own analysis) achieves **50% success rates on tasks of 2 hours**. By contrast, our own API data finds that Claude is **50% successful at tasks that take nearly twice as long (around 3.5 hours)**, and on Claude.ai, the duration is vastly longer still—**around 19 hours**.”
- 报告的对应结论：
  > “As the time it would take a human to do the task increases, **Claude's success rate falls**, much like prominent evals measuring the longest tasks that AIs can reliably perform.”
- 为什么 3.5h / 19h 会比 METR 的 2h 长？Anthropic 自己给了三个原因：
  > “our methodology is different to METR's in some important ways. In our sample, **users can break down complex tasks into smaller steps, creating a feedback loop** that allows Claude to correct course. And rather than a fixed set of tasks, our sample contains a form of **selection bias**: users bring tasks to Claude that they're more confident will work.”
  > “Our analysis shows how Claude's **effective** time horizons might look different to those found in a study with a consistent set of tasks. We'll track this indicator in further reports.”

**结论**：Anthropic 确实发过“成功率 vs 人类任务时长”的图，但它是**真实使用数据、自评成功、O\*NET 任务层、线性拟合**，不是受控基准，也不是 METR 的 time horizon 定义。3.5h / 19h 不能当作“Claude 的 time horizon 官方值”，更不能与 METR 的 2h 直接对比。

### 4.2 Sonnet 4.5 / Opus 4.5 发布文与系统卡：关于“long-horizon / sustained autonomy”的说法

- **Claude Sonnet 4.5**（2025-09-29）新闻稿原句：
  > “Practically speaking, we've observed it **maintaining focus for more than 30 hours** on complex, multi-step tasks.”
  - 这是“observed”的观察性表述，没有给出基准、任务集合、成功率或置信区间；系统卡也没有重复这个“30 小时”指标。它**不是**“30 小时任务 50% 成功”的 time horizon 数字。
- **Claude Opus 4.5**（2025-11-24）新闻稿：没有 METR / time horizon 数字；“long-horizon”主要出现在客户引语中。**4h49m 是 METR 的独立评测，不是 Anthropic 的发布指标。**
- **系统卡里的“任务时长”指标**：Anthropic 的 RSP 自主性阈值是：
  > “Our ASL-3 autonomy threshold requires the model to reliably complete a majority of tasks that would take an entry-level Anthropic software engineer **2–8 hours**.”
  - Claude Sonnet 4.5 系统卡：SWE-bench 困难子集 **20.4/45（45.3%）**，低于 22.5/45 阈值（45 题，10 次运行平均）。
  - Claude Opus 4.5 系统卡：**21/45**，仍略低于饱和阈值（解读为“刚刚达到可直接 ASL-4 rule-out 的基准阈值”）。
  - 这是“在 2–8 小时任务上的通过率”，**不是**一条随任务时长变化的成功率曲线，也不是 50% time horizon。
- **Opus 4.5 系统卡对长任务的定性判断**：
  > “in the near future, frontier AI models will likely be able to solve all well-defined, short-horizon tasks that human experts can accomplish, but be limited by their inability to automate much longer-horizon tasks and to collaborate effectively with people … on much longer timescales.”
- 另有 **Vending-Bench 2**（模拟经营一年）等“long-horizon”评估，但计分是最终银行余额，不是“成功率 vs 时长”，且是 Anthropic 对竞品/自研的评测之一，不宜与 time horizon 混用。

### 4.3 Anthropic 2026-12 的最新任务时长数据（不是成功率曲线）

Anthropic Institute，**“Evidence from scaling agents at Anthropic”**（2026-12-15）：

> “From March to October, **work that would take a person a workweek or more grew from 4% to about 70% of agents' output**.”
> “For about **20,000 sampled sessions a month**, Claude Sonnet 5.5 estimated how long each session's work would take a person …”
> 10 月做的工作量约为 3 月的 **195 倍**；10 月 43,000 个 agent 同时在跑。

这是“agent 承担的任务时长分布”的更新，**没有**给出“某时长档的成功率”；不能替代 Economic Index 的成功率曲线。

---

## 5. 要求的模型表：模型 / 50% time horizon / 80% time horizon / 日期 / 来源

**当前 METR TH1.1（原始数据 YAML，页面最后更新 2026-09-08；单位分钟；括号内为 95% CI）**：

| 模型 | 50% time horizon | 80% time horizon | 日期（模型发布） | 来源 |
|---|---|---:|---|---|
| GPT-5 | **203 min（3h23m）** [113–406] | **38 min** [19–70] | 2025-08-07 | METR TH1.1 YAML |
| GPT-5.1-Codex-Max | 224 min（3h44m）[134–396] | 51 min [27–88] | 2025-11-19 | METR TH1.1 YAML |
| Claude Opus 4.5 | **293 min（4h53m）** [162–624] | **49 min** [21–105] | 2025-11-24 | METR TH1.1 YAML |
| GPT-5.2 | 352 min（5h52m）[198–815] | 66 min [32–132] | 2025-12-11 | METR TH1.1 YAML |
| Claude Opus 4.6 | **719 min（12h00m）** [317–3634] | **70 min（1h10m）** [27–170] | 2026-02-05 | METR TH1.1 YAML |
| GPT-5.4 | 342 min（5h42m）[187–769] | 54 min [24–109] | 2026-03-05 | METR TH1.1 YAML |

- 原始数据链接：[benchmark_results_1_1.yaml](https://metr.org/assets/benchmark_results_1_1.yaml)；仪表盘：[metr.org/time-horizons](https://metr.org/time-horizons/)。
- 说明：这是 **TH1.1 当前版本**的数字，已经包含 2026-03-03 的正则化修正；与 2025 年发布时的数字不同（见下表）。p80 由同一个 logistic 拟合推导，不是独立测量；p80 的 CI 更宽。
- 2026-01-29 TH1.1 发布时（修正前）曾给 GPT-5 214 min、Opus 4.5 320 min；当前 YAML 为 203 / 293。Opus 4.6 当前 718.8 min（约 12.0h）。

**2025 年当时公布、常被引用的数字**：

| 模型 | 50% time horizon | 80% time horizon | 公布日期 | 来源 |
|---|---|---:|---|---|
| GPT-5 | **2h17m**（25%–75% 区间约 1–4.5h） | 报告未给单值（称通常为 50% 的 1/4–1/8） | 2025-08-07 | [METR GPT-5 报告](https://metr.org/evaluations/gpt-5-report/) |
| Claude Opus 4.5 | **4h49m** [1h49m–20h25m] | **27 min**（修正前） | 2025-12-20 | [METR 官方 X](https://x.com/METR_Evals/status/2002203627377574113)；80% 数值见 METR 线程的 LessWrong 转述 |

---

## 6. 常见误传澄清（逐条）

1. **“4h49m 是 Anthropic 发布的 / 2h18m 是 OpenAI 发布的”** → 错。这两个都是 **METR 的独立评测**；OpenAI/Anthropic 的发布文并没有给 time horizon 表格。Anthropic 自己的 2026-01 Economic Index 反而引用的是 METR 对 Sonnet 4.5 的 2h 测值。
2. **“50% time horizon = 模型能连续自主工作多久”** → 错。它是“人类专家完成该任务所需的时间”在 50% 成功率处的切点；模型实际执行通常快得多。METR 原话：“Time horizon is not the length of time AIs can work independently.”
3. **“80% horizon 是另一个独立指标，可以随便和 50% 并列比较”** → 错。二者来自同一个两参数 logistic 拟合；p80 由 p50 和斜率推导，模型拟合变化可能让 p50 上升、p80 下降；99% 以上基本无法估。论文说 80% horizon 通常只有 50% 的 1/4–1/6。
4. **“51% 是模型在 1–2 小时任务上的总成功率”** → 不精确。OpenAI 的 51% 是 **2026 年 1 月、零人工干预**的成功率；同一张图 2026 年 7 月的 1–2h 是 64.4%。汇总口径（1–7 月、按用户平均）的“成功+0 干预”份额是 61%。而“成功（含 ≥1 次干预）”是另一个维度。
5. **“51% 和 17% 是同一时点的曲线”** → 错。51% 来自 2026-01 的 1–2h 档；17% 来自 2026-07 的 32–64h 档（2026-04 为 17.6%）。把它们拼成“一条 2026 年的 S 曲线”会误导。
6. **“7 个月翻倍是当前速度”** → 错。7 个月是 2025 年论文对 **2019–2025（TH1 任务集）** 的结论；TH1.1 后 2023 年以来约 131 天、2024 年以来约 89 天；2026-11-20 的 TH1.1+TH2 合并套件约 3.6 个月。不同任务集不可直接比较。
7. **“METR 的数字很精确”** → 不。Opus 4.5 的 50% 是 4h49m，但 95% CI 从 1h49m 到 20h25m；作者说误差棒通常是“a factor of ~2 in each direction”，且“I really have no idea whether Claude's ‘true’ time horizon is 3.5h or 6.5h.”
8. **“Anthropic 的 30 小时 = 30 小时任务 50% 成功”** → 错。Sonnet 4.5 新闻稿只说“observed it maintaining focus for more than 30 hours”，没有基准、分母、成功率或 CI。Anthropic 系统卡里的自主性评估是 2–8 小时任务的通过率（Sonnet 4.5 20.4/45；Opus 4.5 21/45），不是 30h 的 time horizon。
9. **“SWE-bench / GDPval / SWE-Lancer 是 time horizon 基准”** → 错。SWE-bench 报告 % resolved（虽有 1–4h、>4h 难度标注）；GDPval 是“与专家交付物比好坏”，并说明 100x faster/cheaper 只是纯推理成本；SWE-Lancer 按美元价值计分。METR 曾用 SWE-bench Verified 的人类时间标注**换算** time horizon，但那是 METR 的二次分析。
10. **“METR 是 OpenAI/Anthropic 的一部分”** → 错。METR 是独立非营利机构（Model Evaluation and Threat Research），评估多家实验室的模型；其 GPT-5 报告有 OpenAI 审阅 NDA/敏感信息的特殊安排，页面自己也标注了这一点，但机构归属仍是独立第三方。
11. **“论文标题是《Measuring AI Ability to Complete Long Tasks》”** → 精确标题是 **《Measuring AI Ability to Complete Long Software Tasks》**（“Software” 不能省）。
12. **“Anthropic 的 3.5h / 19h 是官方 time horizon”** → 不。Anthropic 称其为 “effective time horizons”，是真实使用数据、自评成功、线性拟合；Anthropic 自己解释与 METR 的差异来自任务拆分/反馈循环和选择偏差。不能与 METR 的 2h 直接对比。

---

## 7. 最终回答：用户记忆里最可能是哪一篇？

- **最可能（如果记得具体数字 1–2h 51%、32–64h 17% 和“内部研究实习生”）**：**OpenAI《Research acceleration: The view inside OpenAI》（2026-09-06）**。它同时具备三个特征：按人类任务时长分档、显式的成功率/干预图表、以及“automated research intern”的表述。注意其数字是 **零干预** 成功率，且 51% 与 17% 来自不同月份。
- **如果记得“S 形曲线、50% 时间跨度、每 7 个月翻倍”**：**METR 2025-03-19 的论文/博客**。这是“成功率随人类任务时长下降”的原始来源；METR 不是 OpenAI/Anthropic。7 个月是历史趋势，不是当前速度。
- **如果记得“Anthropic 发过一张成功率 vs 任务时长的图”**：**Anthropic Economic Index（2026-01-15）**，图名 “Task success vs. human-only time”；API 约 3.5h / Claude.ai 约 19h 处 50%，并对比 METR 对 Sonnet 4.5 的 2h。它不是受控基准。
- **如果记得“30+ 小时”**：**Anthropic Claude Sonnet 4.5 发布文（2025-09-29）**的观察性说法，不是 30h 成功率的基准。
- **如果记得“GPT-5 2h18m / Opus 4.5 4h49m”**：那是 **METR 对这两个模型的独立评测**（2025-08-07 / 2025-12-20）；80% 当时是 27 min（Opus 4.5，修正前），当前 TH1.1 为 49 min。不要把 2025 年的数字和 2026 年修正后的数字混用。

---

## 8. 一手来源清单（按时间）

**METR**
- Kwa, West et al. *Measuring AI Ability to Complete Long Software Tasks*, arXiv:2503.14499, v1 2025-03-18; v4 2026-07-10. https://arxiv.org/abs/2503.14499
- METR blog, *Measuring AI Ability to Complete Long Software Tasks*, 2025-03-19. https://metr.org/blog/2025-03-19-measuring-ai-ability-to-complete-long-tasks/
- METR blog, *How Does Time Horizon Vary Across Domains?*, 2025-07-14. https://metr.org/blog/2025-07-14-how-does-time-horizon-vary-across-domains/
- METR, *Details about METR's evaluation of OpenAI GPT-5*, 2025-08-07. https://metr.org/evaluations/gpt-5-report/
- METR 官方 X 帖，Claude Opus 4.5，2025-12-20. https://x.com/METR_Evals/status/2002203627377574113
- METR, *Time Horizon 1.1*, 2026-01-29. https://metr.org/blog/2026-01-29-time-horizon-1-1/
- METR, *Clarifying limitations of time horizon*, 2026-01-22. https://metr.org/notes/2026-01-22-time-horizon-limitations/
- METR, *Measuring Time Horizon using Claude Code and Codex*, 2026-02-13. https://metr.org/notes/2026-02-13-measuring-time-horizon-using-claude-code-and-codex/
- METR, *Impact of modeling assumptions on time horizon results*, 2026-03-20. https://metr.org/notes/2026-03-20-impact-of-modelling-assumptions-on-time-horizon-results/
- METR, *Task-Completion Time Horizons of Frontier AI Models*（仪表盘，最后更新 2026-09-08）https://metr.org/time-horizons/；原始数据 https://metr.org/assets/benchmark_results_1_1.yaml ；TH1.0 https://metr.org/assets/benchmark_results_1_0.yaml
- METR, *AI R&D-relevant model capabilities are improving rapidly and are getting harder to measure*, 2026-11-20. https://metr.org/blog/2026-11-20-q4-2026-capability-update/
- METR, About（独立非营利、Model Evaluation and Threat Research）. https://metr.org/about/

**OpenAI**
- *Research acceleration: The view inside OpenAI*, 2026-09-06. https://openai.com/index/research-acceleration-view-inside-openai/
- *Research acceleration: The jagged frontier*, 2026-11-18（2026-12-23 更新）. https://openai.com/index/research-acceleration-jagged-frontier/
- *Measuring the performance of our models on real-world tasks* (GDPval), 2025-09-25. https://openai.com/index/gdpval/
- *Introducing SWE-bench Verified*, 2024-08-13. https://openai.com/index/introducing-swe-bench-verified/
- *Introducing the SWE-Lancer benchmark*, 2025-02-18. https://openai.com/index/swe-lancer/

**Anthropic**
- *Introducing Claude Sonnet 4.5*, 2025-09-29. https://www.anthropic.com/news/claude-sonnet-4-5
- *Introducing Claude Opus 4.5*, 2025-11-24. https://www.anthropic.com/news/claude-opus-4-5
- *Claude Sonnet 4.5 System Card*, 2025-09. https://www.anthropic.com/claude-sonnet-4-5-system-card
- *Claude Opus 4.5 System Card*, 2025-11. https://www.anthropic.com/claude-opus-4-5-system-card
- *Economic Index: New building blocks for AI use*, 2026-01-15. https://www.anthropic.com/research/economic-index-primitives
- *Economic Index report: Economic primitives*, 2026-01-15. https://www.anthropic.com/research/anthropic-economic-index-january-2026-report
- *Evidence from scaling agents at Anthropic*, 2026-12-15. https://www.anthropic.com/institute/scaling-agents

**二手/转述（仅用于无法直接抓取的原 X 线程，不作为独立事实来源）**
- LessWrong 转述 METR 的 Opus 4.5 X 线程（含 80% = 27 min）：2025-12-20. https://www.lesswrong.com/posts/q5ejXr4CRuPxkgzJD/claude-opus-4-5-achieves-50-time-horizon-of-around-4-hrs-49
