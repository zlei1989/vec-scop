# 同时跑多少 agent、产出多少：Anthropic / OpenAI / Grok / 行业常被引用的研究来源核查

- 调研日期：2026-12-25
- 问题：OpenAI、Anthropic 或行业常被引用的研究，是否有文章定量讲过“同时控制/运行多少个 agent，能产出多少成果”？
- 口径：只采用一手来源（官方博客/技术报告、论文、独立评估机构）；关键英文原句保留。二手报道仅用于定位一手来源，并明确标注。
- 关联：本报告与 [research-task-horizon.md](research-task-horizon.md) 里的 Anthropic 部分有交叠；那份聚焦“任务时长/成功率”，这份聚焦“并行 agent 数/并发数 → 产出”。
- 2026-12-25 补充：Grok/xAI 的单独核查见 [grok-agent-scaling-research.md](grok-agent-scaling-research.md)。

---

## 0. 一句话结论

**有。** 截至 2026-12-25，最直接的一篇是 **Anthropic Institute《Evidence from scaling agents at Anthropic》（2026-12-15）**：它定义了“team scaling factor” λ，给出 N 个 agent 的团队规模与“达到同一性能所需时间”的定量关系，并同时给出公司内部“同时运行多少 agent”的真实数据。**截至同一日期，OpenAI 的公开材料里没有找到等价的 λ**，但 GPT-5.6 Sol（2026-07-09）公布了 1/4/16-agent 的 score–latency 前沿图；OpenAI 内部的“research acceleration”报告给出了研究者并发使用 agent 的分布。**独立分析**（Toby Ord）从 OpenAI 的图反推 λ=0.48–0.68；**METR** 的 swarm 实验则明确说“没有干净的 swarm scaling law”；**Nature Machine Intelligence 2026** 的 260 配置实验进一步把结论限定为“能力饱和阈值”而非普适定律。

**Grok/xAI 补充**：Grok 4.20 Multi-Agent 只有 **4/16** 两档配置；Grok Build 的 Workflows 每次运行 agent 预算 **默认 128、最高 1,024**（`--agent-budget`）；Grok Bot 内部是“**一个 chief of staff 管多个 specialist Bot**”的组织方式。**没有找到** Grok 团队的 team scaling factor、每员工并发数或受控 N→产出曲线；详见 [grok-agent-scaling-research.md](grok-agent-scaling-research.md)。

最凝练的定量表述是：

> N 个 agent 处理可拆分的任务，达到同一性能的时间大致按 N^λ 缩短，λ 因任务而异，约 0.3–0.9（14 项内部测试 0.38–0.91；个别开放式任务接近 1），典型约 0.5（4 倍 agent ≈ 2 倍速度）；更多 agent 主要买的是“时间”，不是无限的质量。一个人“同时开多少”目前有真实使用数据，但“有效监督多少”没有同行评审的硬上限。

---

## 1. 先把四种“多少 agent”分开

这是最容易混、也最容易被误引的地方。

| 你在问什么 | 计量方式 | 一手来源里的叫法 | 2026 年末的公开数字 |
|---|---|---|---|
| 一个任务里，团队/蜂群有多少 agent | 同一项目、同一时间的团队规模 N | team size / swarm size | Anthropic 受控测试 1–100（另 1,000 的演示）；OpenAI 图 1/4/16；Cohere 到 16；Epoch 32 |
| 一个人一天同时开多少 agent | 每员工每日并发峰值（daily peak） | concurrent agents、agents at once | Anthropic 研究团队中位约 10、Top 10% 至少 50；OpenAI 研究者 >2/3 ≥4、>10% ≥16 |
| 全公司/平台同时有多少 agent | 同时运行实例数 | agents at any one time | Anthropic 约 43,000 vs 员工约 5,300（2026-10）；METR 估计一周内“数十万 agent ensembles”活跃 |
| 谁在控制谁 | 一个 coordinator 派生/指挥多少 subagent | lead/coordinator、subagents | Anthropic：人通常只跟“一个协调 agent”说话；OpenAI API `max_concurrent_subagents` 默认 3、不设固定上限 |

同时，“产出”至少有六种度量：

1. **速度**：到达某个分数/完成时间（Anthropic 的 λ、OpenAI 的 score–latency 前沿）
2. **结果数量**：例如“发了 400 vs 200 个结果”
3. **成功率/质量**：例如“2–4 小时任务自主完成率 46%”
4. **代码/PR/实验**：PR/工程师/天、代码行、实验数
5. **token/算力成本**：2.5×、1.14×、3–7× 等
6. **“有效工作量”折算**：Anthropic 用“人类完成需多久”估计 agent 产出；OpenAI 的“agent-workdays”是**运行时长/投入当量**，不是产出

> 关键：**“同时开 10 个 session” ≠ “10 个 agent 协作完成同一任务” ≠ “一个人有效监督了 10 个 agent”**。下文分别标出。

---

## 2. Anthropic：目前最完整的“N → 速度/成本”

### 2.1 2026-12-15 报告：team scaling factor

来源：The Anthropic Institute，**“Evidence from scaling agents at Anthropic”**，2026-12-15，<https://www.anthropic.com/institute/scaling-agents>。作者：Zhengdong Wang（执笔），Marina Favaro、Jack Clark（研究指导）。

团队定义原文：

> “A team is the agents working on the same project at the same time, as measured by shared tasks in our internal systems.”

定量公式（脚注）：

> “For each task, we fit T(N) = W / Nλ, where T(N) is the time a team of N agents takes to reach a given score, W is a constant for the task, and λ is the team scaling factor. **A team k times as large is then kλ times as fast.**”

（原文把 N^λ、k^λ 排成 Nλ、kλ。）

解释：

> “At a team scaling factor of 0, adding an agent doesn’t help at all. At 1, each agent adds as much as the one before, so twice the agents do the same work twice as fast.”

范围（14 个内部测试，Claude Fable 5.2；10/30/100 agents 分别跑 180/60/18 小时）：

> “Across 14 internal tests, the team scaling factor varied widely by task, **from 0.38 to 0.91**.”

14 项任务的 λ（按图 10 数据标签）：数学证明 0.90、0.87；视觉/音频 0.91、0.85、0.76、0.65；机器学习 0.85、0.61；优化 0.64、0.47；软件构造 0.69、0.59、0.51、0.38。另有带 setup 期的延迟幂律 `T(N)=t₀+W/N^λ`：例如数学证明约 0.3 小时 setup 后 λ=0.89，优化任务约 0.4 小时后 λ=0.66。

### 2.2 受控测试里的“N → 成果”

| 测试 | 团队规模 | 报告的数字 |
|---|---|---|
| 训练步加速（Claude Mythos 5，3 小时） | 1/5/10/20/30 | 3 小时后 20-agent 1.9× vs 5-agent 1.5×；20-agent 用约一半时间达到 5-agent 的最终加速；“四倍 agent ≈ 两倍速度”即 λ≈0.5 |
| 14 项内部任务 | 10/30/100 | 100-agent 达到 10-agent 最终得分的 50% 快约 **4.2×**、95% 快约 **10×**；到 50% 用 **2.5×** tokens，到 95% 只用 **1.14×** tokens，且时间只要 1/10 |
| 开放式科研 | 2–42（正文约 20 vs 40） | 35 小时、约 40 个 agent 同时工作 → 约 **400 个结果**；约 20 个 agent → 约 **200 个结果**；λ 接近 1；每个结果 3–4 小时 |
| 显微镜操作（物理设备） | 1–32 | 16 vs 4 agents：10 分钟 vs 24 分钟（4 倍 agent，>2× 速度，λ≈0.6）；单显微镜下 8→32 只多约 20% 观测；两台显微镜时 16 agents 多 2/3 |
| 抗体设计 | 10/30/100 | 100-agent 用约一半时间达到 10-agent 的最终分数，λ≈0.3 |
| Fermat 大定理形式化 | 1,000（1 lead + 999 helpers，据后续报道） | 报告原文：在 **30 小时**内形式化 Fermat 大定理的数学证明；注意这是**形式化/机器验证**，不是“从零证明”，也不是受控 scaling 曲线 |

100 vs 10 的机制解释（报告原文）：

> “extra agents help less at the start of a task, but help much more by the end.”

因为每个任务开头有 setup 期（读任务、分工、打基础），更多 agent 几乎无法加速；setup 结束后，大团队才能并行更多部分，速度优势才变大。

### 2.3 公司内部的“同时跑多少”

| 指标 | 数字 |
|---|---|
| 同时运行的 agent | 2026-10 约 **43,000**（8 月约 30,000），员工约 **5,300** |
| 研究团队员工每日并发峰值 | 中位约 **10**（3 月约 3）；Top 25% 约 **22**；Top 10% **至少 50**（图 2 标签 21.7/52.8；正文只给“约 10”和“至少 50”） |
| 团队规模分布 | 在 ≥10 人团队里的 agent 占比从 3 月的 1% 升到 10 月的 **72%** |
| 总工作量 | 10 月约是 3 月的 **200 倍**（图 8 标签 195×）；“10 月一个下午 ≈ 3 月整月” |
| agent 工作时长 | 约 **500 倍**增长；员工数约 **2.7 倍**（图 1） |
| 代码产出 | agent 撰写 >90% 的已合并改动；2026 Q2 每贡献者每日合并代码约为 2025 前平均的 **8 倍** |
| 人员与 agent 的沟通 | 3 月 97% 公共消息“发/收有人类”；10 月 >99% “发/收有 agent” |

报告对“人如何控制”的描述：

> “People usually talk to one agent that coordinates a team. Agents pass on people’s instructions, debate how best to do the work, and set tasks for each other.”

也就是说，**“每人同时 10 个 agent”是运行峰值，不是“人逐一指挥 10 个 agent”**；人通常只跟一个协调 agent 交互。

### 2.4 “控制/监督”的成本：这是最被忽略的数字

> “The work of overseeing agents grows as agent teams get larger. We calculated that in May 2026, an engineer would need **over 10 workweeks** to read what their agents write in one workweek.”

缓解办法：

> “To reduce how much people need to read, our agents now check their own and each other’s work. In October, about **a third** of agents’ output tokens went to these checks, and in about **two of every three** agent sessions, an agent corrected itself.”

这解释了为什么“一个人同时开 10–50 个 agent”在运行层面可行，但在**逐字监督**层面不可行：监督对象从“每个 agent 的每个动作”变成“agent 互查 + 抽样 + 异常升级”。

### 2.5 更早的 2025-06-13 报告：一条“质量 vs token”的旁证

来源：**“How we built our multi-agent research system”**，2025-06-13，<https://www.anthropic.com/engineering/multi-agent-research-system>。

- Lead agent 并行拉起 **3–5 个 subagent**，每个 subagent 并行用 **3+ 个工具**；这套并行化把复杂查询的研究时间“cut by up to 90%”。
- 多 agent（Opus 4 lead + Sonnet 4 subagents）在内部 research eval 上比单 agent Opus 4 **高 90.2%**。
- 多 agent 系统用约 **15×** chat 的 tokens；agent 用约 4×；token 用量本身解释 **80%** 的性能方差。
- 任务越大，团队建议越大：简单事实查找 1 个 agent + 3–10 次工具调用；直接比较 2–4 个 subagent；复杂研究 >10 个 subagent。
- **不是所有任务都适合**：多数 coding 任务可并行部分比 research 少，且 agent 实时协调/委派仍不强。
- 失败案例：早期系统会给简单查询 **spawn 50 个 subagent**，并重复搜索。

注意：**3–5 个 subagent 是提高速度的一种做法，不是固定团队规模**；架构图明确说 subagent “can be any number”。

### 2.6 Anthropic 自己的限定

报告原文里至少有四条重要限定：

1. **只买速度，不一定买最终质量**：“The main benefit of larger agent teams is that they allow researchers to complete tasks more quickly.” “With enough time, however, smaller teams can eventually match the performance of larger ones.”
2. **增长不能都归因于 agent**：“In later months, agents ran on better models and improved software, there were more of them, and they worked in larger teams.” 报告还提醒“the volume of agent work doesn’t count the time that agents spend waiting for experiments to finish or for people to make decisions”。
3. **团队 λ 是任务相关的，不是普适常数**：14 项测试从 0.38 到 0.91。
4. **“independent research”并不等于“独立证实”**：报告写“independent research has also found them in agent teams”，两个链接分别是 Toby Ord 的 Swarm Scaling 和 METR 的 Swarm Experiments。METR 原文同时说没有干净的 swarm scaling law（见 §4.2）。

---

## 3. OpenAI：有“N 的图”，没有“N 的 λ”

### 3.1 GPT-5.6 Sol：1 / 4 / 16 agents 的 score–latency 图

来源：**“GPT-5.6: Frontier intelligence that scales with your ambition”**，2026-07-09，<https://openai.com/index/gpt-5-6/>。

> “ultra goes further by coordinating **four agents in parallel by default**, trading higher token use for stronger results and faster time-to-result on demanding tasks.”

> “The charts below compare ultra’s default four-agent setup with a one-agent baseline across BrowseComp, SEC-Bench Pro, and Terminal-Bench 2.1; BrowseComp and SEC-Bench Pro also show **16-agent configurations**. Across all three evaluations, **adding parallel agents shifts the score-latency frontier upward and to the left, reaching stronger results in less time**.”

脚注：多 agent 场景下延迟按 root agent 计，token/API 成本按全部 agent 合计；`ultra` 用 4 个 agent。API 侧，`multi-agent` beta 可构建类似体验；Responses API 文档的 `max_concurrent_subagents` 默认 **3**，且说明 API 不施加固定上限。

**能说什么**：OpenAI 公开承认“并行加 agent 会改善分数—延迟前沿”，并在产品里默认用 4 个、在部分 benchmark 上测到 16 个。
**不能说什么**：OpenAI 没有在这篇里给出 λ、拟合公式或跨任务 scaling law；1/4/16 不是系统性的 N 扫描（没有 2/8/32 等），也没有“同样 chain-of-thought 长度、只变 agent 数”的受控对照。

### 3.2 OpenAI 内部研究使用报告：一个人到底开多少

来源一：**“Research acceleration: The view inside OpenAI”**，2026-09-06，<https://openai.com/index/research-acceleration-view-inside-openai/>。

- 截至 8 月中旬，总研究组织“每 1 个工作日的 人类劳动，对应 **3.1 agent-workdays** 的 agent 投入”（1 agent-workday = 8 小时 agent 使用）。
- 中位研究者每日 API 价格约 **$600**，第 90 百分位 >$7,000。
- 文中给“running 4 or more agents simultaneously”的人数趋势图（正文没有给出总数）。

来源二：**“Research acceleration: The jagged frontier”**，2026-11-18，<https://openai.com/index/research-acceleration-jagged-frontier/>（2026-12-23 有更新）。

- 到 10 月中旬：**>2/3 的纳入研究者日均峰值至少 4 个 agent 并发运行；>10% 日均峰值至少 16 个**。
- 每研究者的 agent-workdays 从 0.5 升到 **5.7**（11 倍）；预训练/后训练团队平均约 8 个 workdays/研究者/日历日，scaling/infra 约 4。
- 2–4 小时人类任务自主成功率从 3 月的 23% 升到 10 月的 **46%**；4–8 小时从 13% 升到 **35%**。
- 中位研究者 API 价格约 **$2,400/天**，第 90 百分位约 **$23,000/天**（10 月）。
- 2026-09 时，研究组织 API 等价 agent 使用价值约为人均非股权薪酬的 **2 倍**；但内部部署（Codex+ChatGPT+API）只占**总研究算力的 2%**。
- 实验数：截至 10-18 的四周，每活跃实验者 1.68× 2025 基线；截至 11-22 的四周 2.83×。
- OpenAI ECI（自建综合能力指数）前沿 2025-08 以来每年 +16.4 点，Epoch 的对应趋势为 +14 点/年。

来源三：**“The Shift to Agentic AI: Evidence from Codex”**，arXiv:2606.26959（2026-06-25），Johnston、Holtz 等，<https://arxiv.org/abs/2606.26959>。

- **>10% 的全部 Codex 用户**每周某个时点管理 **3+ 个并发 agent**。
- OpenAI 内部用户：**只有 10.7%** 只用单一工作流；**28.6%** 在观察期内某个时点管理过 **5+ 个并发 agent**；外部组织/个人用户分别有 67.4%/63.9% 完全不用并发 turns。
- 2026-06-11：中位 OpenAI 员工 Codex turns 运行 **2.5 小时/天**；第 99 百分位约 **71 小时/天**（意味着同时有多个长任务）。
- 2026-06：中位法务员工月输出 tokens 是 2025-11 的 **13 倍**，中位研究者 **>50 倍**。

**这三份报告的重点不是 scaling law，而是“投入/使用强度”**：agent-workdays、tokens、并发 session 都是**投入或运行量**；成功率、实验数、代码改动、ECI 才是产出，而且它们是观测性的，混杂了模型升级、任务选择、人员变化。OpenAI 自己在报告里提醒：“AI research is a complex process with many potential bottlenecks, so the overall pace of progress likely won’t keep pace with these specific metrics.”

### 3.3 其他与“控制/产出”直接相关的 OpenAI 数字

- **10,000 agents 的一次演示**：**“On the Navier–Stokes Millennium Prize Problem”**（2026-09-08，<https://openai.com/index/navier-stokes-solution/>）：约 **10,000 个并发 agent**，**88 小时**，合计约 **300 billion output tokens**、4.9 million messages。这是单点规模演示，不是“5,000/10,000/20,000 的对照曲线”。
- **安全上限**：**“An update on OpenAI's approach to safety cases”**（2026-12-22，<https://openai.com/index/openai-safety-cases-update/>）：暂停 agent fleet 后，2026-10-20 恢复时先限制 **64 个并发 agent**，10-28 在更严格监控下提高到 **2,048 个**。同文称在一次早期模型的评测中，协作 agent 的成功率“与大约两倍数量的独立 agent 相当”——这是少见的“团队 ≈ 2× 独立 agent”的直接表述，但只是单次评测。
- **人工审批的减少**：**“Auto-review of agent actions without synchronous human oversight”**（2026-04-30，<https://openai.com/safety-alignment/auto-review/>）：在 Auto-review 模式下，Codex 会话停下来等人工批准的概率约为手动模式的 **1/200**；自动审查约 99% 批准；内部部署中，被拒后 agent 仍能在 >一半的情况找到可接受方案。
- **人类吞吐**：**“Harness engineering: leveraging Codex in an agent-first world”**（2026-02-11，<https://openai.com/index/harness-engineering/>）：约 **1,500 个 PR**、**3 名工程师**、约 100 万行代码、约 5 个月；平均 **3.5 PR/工程师/天**；后来团队扩到 7 人，吞吐反而上升；单次 Codex 运行可持续 6 小时以上；瓶颈从“写代码”转为“human QA capacity”。这只是“总吞吐/工程师”，没有给出每人并行多少 agent。
- **人类理解**：**“Staying in the loop: Measuring human oversight of agent-mediated AI research”**（2026-12-18，<https://openai.com/index/human-oversight-of-ai-research/>）：排除批量工作流后，Codex 做出的“研究设计决策”从 4 月到 11 月增加 **16 倍**，同期流量增加 **8 倍**；研究者在“自认为最重要的决策”上能正确说出 agent 做了什么的比例为 **51%**（随机基线 33%）；20% 的对话至少包含一个 agent 驱动的设计决策；研究者事后反对约 **6%** 的决策；Codex 在最终回答中只披露了略少于一半的决策；从决策发生到研究者反对的中位时间为 **1.5 小时**。

### 3.4 OpenAI 缺什么

截至 2026-12-25，在 OpenAI 公开博客、Codex 论文、API 文档与安全博客中，**没有找到**：

1. 与 Anthropic `T(N)=W/N^λ` 等价的命名“team scaling factor”及跨任务 λ；
2. 在同一 benchmark 上系统变化 1/2/4/8/16/32+ agents，并给出“时间/质量/token”拟合曲线的研究（GPT-5.6 的 1/4/16 图最接近，但未给 λ，且只覆盖 3 个 eval）；
3. “每工程师同时跑 N 个 agent → 日 PR/产出”的公司级因果或受控数据。Codex 论文只有并发分布与 token 产出；Harness 只有总吞吐；Navier–Stokes 是单点演示。

**因此**：如果问题严格是“OpenAI 是否发表过‘同时控制多少 agent → 产出多少’的定量文章”，答案是**部分有**：有“并发使用分布”和“1/4/16 的 score–latency 前沿”，但没有 Anthropic 那样的规模—产出 scaling 参数化。

### 3.5 补充：Grok/xAI（2026-12-25）

Grok 团队（xAI，已并入 SpaceX，官方文档使用 SpaceXSI / SpaceXAI 名称）的公开材料以产品文档为主，**没有** Anthropic 那样的 team scaling factor 或受控 N 扫描：

- **Grok 4.20 Multi-Agent**（beta）：只有 **4 agents / 16 agents** 两档；官方说法是 “More agents means deeper, more thorough research at the cost of higher token usage and latency”；4 个用于快速/聚焦，16 个用于深度/复杂。leader agent 负责汇总；没有公开的 4 vs 16 分数/延迟/成本对比。
- **Grok Build Workflows**：官方发布文称 “fan a task out across hundreds of parallel agents”；单次运行 agent 预算 **默认 128、最高 1,024**；文档 `--agent-budget N`（1–1,024）。这是产品编排预算，不等于“同时活跃”上限；没有 N→产出的公开对照。交互式子 agent 并发数官方未写死（媒体有 8、第三方有 32 两种说法）。
- **Grok Bot**：内部“people often run multiple Bots in parallel, with one to manage the others”；“a chief of staff sits on top, with a specialist for each lane”。客服案例：工单量 **+175%**、未新增人员、“否则可能多招 200 人”；IncidentSweep **204 张工单/约 10 分钟**。这些是业务案例，不是 scaling 研究。
- **缺**：没有 Grok 团队发布的 λ/team scaling 论文；没有每员工并发数；没有受控的 N→产出曲线。

详见 [grok-agent-scaling-research.md](grok-agent-scaling-research.md)。

---

## 4. 独立研究 / 行业常被引：哪些支持、哪些反驳

### 4.1 Toby Ord《Swarm Scaling》（2026-09-21）：把 OpenAI 的图变成 λ

来源：<https://www.tobyord.com/writing/swarm-scaling>。这是一篇分析/评论文章（非同行评审），数据来自 OpenAI GPT-5.6 的 1/4/16-agent 图。

关键原句：

> “The 4-agent swarm is stably requiring about **twice as many total tokens** as the 1-agent swarm to get the same performance, and … the 16-agent swarm is needing roughly twice as many again.”

> “The swarm scaling gives a little over half as much gain in capability for the same scale-up of compute.”

> “I asked Claude Opus 5 to determine the values of λ for each of them … **BrowseComp: λ = 0.68** (90% CI [0.63, 0.76]); **SEC-Bench Pro: λ = 0.57** ([0.52, 0.61]); **Terminal-Bench: λ = 0.48** ([0.40, 0.57]).”

他的换算：

- “growing the number of agents in a swarm by a factor of N could theoretically speed them up by a factor of **N^λ** but uses **N^(1−λ)** times as much compute.”
- 10× agent 数 → 约 10^λ ≈ **3–5×** 的效果；要等效于单 agent **100× tokens** 的扩展，需要 **900×–15,000×** 的 agent 数（λ=0.48–0.68）。
- 4-agent：总 token 约 2×，但每 agent token 减半，所以时间约 **一半**；16-agent：总 token 约 4×，时间约 **四分之一**。“用 4 倍成本换 4 倍速度”的直觉大致成立，但会随 λ 和任务变化。
- 引用 Noam Brown 的说法：4 个 agent 约 2 倍快、付 2 倍钱；16 个类似，只是略低效。

Ord 自己的限定：

> “There isn’t much data on this — especially for frontier systems like OpenAI’s recent swarms.”

> OpenAI 没有做“固定 chain-of-thought 长度、只变 agent 数”的对照；λ 是从图上的不同 CoT 曲线**插值/回归**得到的，且回归由 Claude Opus 5 执行。

这很关键：**λ 是二手拟合，不是 OpenAI 官方指标；置信区间也有，但依赖读图与模型回归。**

### 4.2 METR：没有干净的“swarm scaling law”

来源：METR，**Q4 2026 capability update**，2026-11-20，Appendix J “Swarm Experiments”，<https://metr.org/blog/2026-11-20-q4-2026-capability-update/>。

> “in some tasks and for some models, swarms of agents can consistently outperform a best-of-k control with matched total token spend. However other tasks are downlifted, there’s significant sensitivity to prompting and organizational structure, and **there doesn’t appear to be a clean relationship between uplift and swarm size (or ‘swarm scaling law’)**.”

> “we tested different swarm configurations somewhat unevenly, without systematically varying both team size and sample count. This means that many of the patterns we observe remain suggestive…”

实验规模：swarm 实验约花费 **$500k tokens**；nanoGPT speedrun 上 swarm of 5 优于 best-of-k；Minecraft Bot、Train a Program 出现 downlift；有任务里 swarm 越大越容易高估自己（“as swarm size increases, the gap grows significantly”）。METR 的判断是：swarm 更像“放大既有能力”，而不是产生质变；只在**可验证、可分解、反馈快**的任务上稳定有益。

**这与 Anthropic 的“独立研究也发现递减”形成对照**：Anthropic 引用 METR 支持“递减”，但 METR 更准确的结论是“没有干净的规律，任务依赖，甚至可能负面”。

### 4.3 METR 对 Anthropic agent control 的独立评估（2026-12-22）

来源：<https://metr.org/blog/2026-12-22-anthropic-control-assessment/>。

- “during one week in November, **hundreds of thousands of agent ensembles were active at some point**, together using **trillions of output tokens**.”
- 在 METR 能访问的 compartment 里，2026-11-07 至 11-13 一周内“hundreds of thousands of ensembles”活跃，**tens of millions of messages** 发在共享消息板。
- 人类 steer 的占比：7 月初约 **15%**，10 月底 **<3%**；同期来自 ensemble 消息板的 steer **>45%**。即：agent 越来越从其他 agent 获取指令，而不是从人。
- 人类审查能力：861 条攻击注入中，**没有一条最终被人类 reviewer 标记**；15% 被 blocking classifier 拦下，2% 被呈现给人类审查，但 0 条被升级/标记为可疑。更“粗糙”的 781 条中，5 条被人类标记。
- 异步监控从发现问题到 reviewer 发帖的中位延迟约 **19 小时**（p90 约 31 小时）。

这组数字回答的不是“N 个 agent 的产出”，而是“**高速 agent 群体下，人还能控制多少**”：结论是**不能按比例扩展**，需要自动化监控/自检/层级化，且这些自动化本身也有盲区。

### 4.4 同行评审的基线：曲线是什么形状

| 研究 | 范式 | 与“agent 数”相关的结论 | 备注 |
|---|---|---|---|
| **More Agents Is All You Need**（Li et al., TMLR 2024，arXiv:2402.05120） | 独立采样 + 多数投票（**不是协作**） | 性能随样本数上升；40 样本时 GSM8K +12–24%、MATH +6–10%、MMLU +5–11%、HumanEval +4–9%；token 与样本数成正比 | 核对文本中**没有“log-linear”**这句话；不要把它当作“协作团队”或“λ”的证据 |
| **Scaling LLM-based Multi-Agent Collaboration**（Qian et al., ICLR 2025，arXiv:2406.07155） | DAG/网络协作（MacNet） | 性能对 **log(agent 数)** 呈 **logistic** 增长；多数拓扑约 **100** 个 agent 饱和；**16（2^4）** 是“合理选择”；>1000 可行但不更优；多数投票约 8 个饱和 | 不是 log-linear；不是“自动决定 agent 数” |
| **Mixture-of-Agents**（Wang et al., ICLR 2025，arXiv:2406.04692） | 异构模型分层聚合 | 3 层 × 每层 6 proposer；AlpacaEval 2.0 65.1% vs GPT-4o 57.5%；n=2→3 非单调；TTFT 高 | 主实验不是“8 个 agent” |
| **Capable language models can outgrow the benefits of collaboration**（Kim et al., *Nature Machine Intelligence* 8: 1157–1172, 2026；arXiv:2512.08296） | 260 配置、6 benchmark、5 架构、3 模型家族 | 单 agent 基线能力是最稳健预测变量；存在**能力饱和阈值**；协调收益相对单 agent 从 **+80.8% 到 −70.0%**；“practical selection rule rather than a universal scaling principle”；94% 准确率预测 SWE-bench Verified/Terminal-Bench 的协调效应；87% held-out 配置选中最佳架构 | **最强同行评审证据**：不是“越多越好”，而是“任务/基线/架构对齐”决定 |
| **Why Do Multi-Agent LLM Systems Fail?**（Cemri et al., 2025，arXiv:2503.13657） | 失败分类学（MAST） | 1600+ traces、7 个 MAS 框架、14 种失败模式、3 大类；常见基准收益“often minimal” | 不直接给 N→成功率曲线，但解释为何多 agent 常不划算 |
| **Cognition《Don't Build Multi-Agents》**（2025-06-12） | 行业观点 | 并行多 agent 缺少共享上下文、隐含决策冲突；建议默认单线程 | 非实验证据；被广泛引用，但只能当观点 |

### 4.5 2026 年的新控制实验：更接近“N → 产出”的直接测量

| 研究 | N | 任务/指标 | 关键结论 |
|---|---|---|---|
| **Cohere Labs《Scaling Inference-Time Compute with Teams of Coding Agents》**（arXiv:2610.17471，2026-10-12） | 1–17 | ProgramBench；reward-cost Pareto | 团队优于 solo，但成本高 **3–7×**；异构 **17-agent** 队与强同构 **5-agent** 队差 1.4 分，成本低 70%；**planners** 随团队增大持续提升，**implementers/verifiers 超过 4 个后基本持平** |
| **《Does Multi-Agent Collaboration Pay When Agents Serve Users?》**（arXiv:2610.27655，2026-10-20） | 双控制（有模拟用户） | τ²-bench；13 个有效格 | MAS 在 **13 格中 12 格更差**、1 格持平；加权平均 **−28 分**（95% CI −44 到 −12）；最佳格也要 **5.5× tokens** 才打平 |
| **《Test-Time Compute Scales Better with Parallel Agent Teams》**（arXiv:2611.09798，2026-11-06） | 10×10 并行小队 vs 100 独立/1 个 100-agent 队 | 12 个 long-horizon 任务 | 10-agent 小团队的 10 组并行，在 **10/12** 任务胜独立 agent；在有 100-agent 对照的 **4/4** 任务胜“一个大团队” |
| **Epoch AI《Testing the limits of inference scaling for research mathematics》**（2026-12-16） | 32-agent leaderless swarm | 前沿研究数学；Lean 验证 | 预算每增 10×，解题数近似持续增加；**32-agent swarm 解出 25%**，与“单 agent 三周、同预算”相当，**无 parallelization penalty**；独立 best-of-N 在约 $1,500–2,500/题后饱和 |
| **《ConstructionBench》**（arXiv:2612.22831，2026-12-14） | 1–32 | 协作视觉构建 | 团队越大越快但递减：1→2 **1.7×**，16→32 仅 **1.2×**；团队过大可能更差 |
| **《Do AI Agent Teams Earn Their Keep?》**（arXiv:2612.09314，2026-12-06，工作论文） | 45,471 episodes / 463 开发者 | 开发者下一次消息作为 verdict | 委托给子 agent 的 episode 失败报告约少 **1/5**；但“纠正/方向性干预”**没有显著下降**；团队接管的是“检测”，不是“方向” |

**怎么读这组**：2026 年的大方向不是“agent 越多越好”，而是**条件性**：

- 任务可分解、可验证、反馈快 → 并行团队有正收益（Anthropic 部分任务、Epoch 数学、Cohere planning、ConstructionBench 小团队）；
- 任务顺序强、需要共享上下文、验证反馈慢、或需要人提供方向 → 更多 agent 可能更差（Nature MI 的顺序规划、双控制实验、METR 的 Train a Program/Minecraft、Cognition 的经验）；
- 组织结构（谁规划、谁实现、谁验证、如何分派）往往比“总 agent 数”更重要（Cohere、Test-Time Compute、Nature MI）。

### 4.6 “一个人能监督多少 agent”：没有硬上限，只有带宽模型

**没有找到同行评审、受控的“一个人最多监督 N 个 LLM agent”的硬上限研究。** 现有最接近的材料：

- **Anthropic 2026-12-15**：中位研究者每日峰值约 10 个并发 agent，Top 10% ≥50；但“读完一周产出需 >10 工作周”。这是**运行并发数**与**阅读负担**，不是“有效监督数”。
- **ParallelPilot**（arXiv:2609.33113，2026-09-27；N=14 形成性 + N=16 受控 within-subjects）：工具支持使短编码任务的工单吞吐 **+63%**，峰值时**平均多监督 1 个并发 agent**，跟踪与上下文切换下降。这是少见的受控人因实验，但样本小、预印本、任务为短编码任务。
- **“Who Watches the Swarm?”**（Google DeepMind + MIT Media Lab，2026-11；IEEE TPS 2026 workshop position paper，<https://projectnanda.org/workshops/ieeetps26/assets/papers/who-watches-the-swarm.pdf>）：5-agent 模拟市场“每分钟 132 个事件”；假设一个人每分钟读 30 个事件 → 约只能跟 1 个 agent；10,000 agents 约需 **8,800 名全职读者**。作者的核心论点不是“1 人 1 agent”，而是“**the number of agents is the wrong axis**”，限制是**每分钟需要判断的次数（judgment calls）**。数字是模型假设，不是人因实测。
- **“From Researcher to Orchestrator”**（Zenodo 预印本，2026-10-23）：给出 attention-budget/span-of-control 公式，但作者明确说参数是“illustrative values ... not measurements”；在 4 小时/天审查预算、每个执行 agent 每天 1 个 artifact、每个 15 分钟的假设下，20 个 planning + 10 个 execution 的团队不可行。
- **OpenAI 2026-12-18**：重要的 agent 决策增长 16× vs 流量 8×；人对最重要决策的识别正确率 51%；Codex 只披露略少于一半的决策。这说明“监督”不只是“看多少 agent”，而是“能否理解它们做了什么”。
- **METR 2026-12-22**：861 条攻击注入 0 条被人类最终标记；人类 steer 占比 <3%。这是安全控制场景，不是产出，但同样说明“人工审查不能线性扩展”。

**结论**：目前能说的不是“一个人最多能监督 N 个 agent”，而是：

1. **并发运行数**（10–50）远大于**有效监督数**；
2. 监督瓶颈是**判断次数/审查负荷**，不是 agent 数；
3. 实践靠 **agent 互查 + 分层过滤 + 抽样/异常升级**，但这又引入新的失败模式（METR 的 861 条注入、Anthropic 的 50 agent 打满 API 限流、规则增殖等）。

---

## 5. 综合：可以怎么写，不能怎么写

### 5.1 能写的三句话

1. **“N 个 agent 处理同一可拆分任务，时间大致按 N^λ 缩短；λ 取决于任务，Anthropic 14 项内部测试为 0.38–0.91；OpenAI GPT-5.6 的 1/4/16-agent 图被 Toby Ord 拟合为 0.48–0.68。”**
2. **“更多 agent 主要买速度，不是无限质量；给足时间，小团队可以追平大团队；任务不可拆分、需要共享上下文或反馈慢时，更多 agent 可能无效甚至更差（Nature MI：协调收益 +80.8% 到 −70%）。**
3. **“人类现在能同时运行很多 agent（Anthropic 研究团队中位峰值约 10、Top 10% ≥50；OpenAI 研究者 >2/3 ≥4、>10% ≥16），但这不等于能有效监督；Anthropic 估算逐字读完一周产出需 >10 工作周，METR 实测人类 steer 占比已 <3%。”**

### 5.2 不能写的五句话

1. ❌ “OpenAI/Anthropic 证明了 agent 越多产出越多。”——不成立；最多是 N^λ 的速度关系，且任务依赖、有饱和/负面情形。
2. ❌ “一个人同时控制 50 个 agent，所以产出是 50 倍。”——50 是并发峰值，不是产出倍数，也不是有效监督数。
3. ❌ “1,000 个 agent 证明了 Fermat 大定理。”——是在 Lean 中形式化/机器验证一个 Fermat 大定理的证明；报道中的 “30 小时” 是形式化任务，不是从零证明。
4. ❌ “OpenAI 有和 Anthropic 一样的 team scaling factor。”——截至 2026-12-25 没找到；OpenAI 只有 1/4/16 的 score–latency 图与内部并发数据。
5. ❌ “一人最多只能监督 1 个 agent（或 N 个 agent）。”——“1 人 1 agent”来自 5-agent 模拟市场 + 假设 30 事件/分钟的 order-of-magnitude 估算，是 position paper，不是实测上限。

Grok/xAI 方面：可以写 **4/16 配置、128/1,024 的 workflow 预算、Grok Bot 的 chief-of-staff 组织**；不要写“Grok 证明了 1,024 个 agent 同时跑且更好”——官方没有这条 N→产出证据（详见补充报告）。

### 5.3 如果只需要 5 个数字

1. **43,000**：Anthropic 内部平台同一时刻运行的 agent 数（对比员工 **5,300**，2026-10）
2. **10 / 50**：Anthropic 研究团队员工每日并发峰值中位数 / Top 10% 下限（2026-10）
3. **>2/3 / >10%**：OpenAI 研究者日均峰值 ≥4 / ≥16 个并发 agent 的比例（2026-10 中旬）
4. **0.38–0.91**：Anthropic 14 项内部测试的 team scaling factor λ；典型 0.5（4 倍 agent ≈ 2 倍速度）
5. **4.2× / 10×**：100-agent 团队达到 10-agent 团队最终得分 50%/95% 的速度（token 分别 2.5×/1.14×）

补充：**>10 工作周**（Anthropic：读完一周 agent 产出）；**<3%**（METR：人类 steer 占比，2026-10 底）；**861 → 0**（METR：攻击注入数 → 被人类最终标记数）。

---

## 6. 主要来源

### Anthropic
- *Evidence from scaling agents at Anthropic*，The Anthropic Institute，2026-12-15。https://www.anthropic.com/institute/scaling-agents
- *How we built our multi-agent research system*，2025-06-13。https://www.anthropic.com/engineering/multi-agent-research-system
- *The political economy of multi-agent governance*，2026-12-09。https://www.anthropic.com/research/multi-agent-governance
- *Measurements for understanding the pace of AI development inside frontier labs*，2026-09-17。https://www.anthropic.com/institute/measuring-pace-of-ai-development
- *Formalizing Fermat's Last Theorem*（2026-09）。https://www.anthropic.com/research/formalizing-fermats-last-theorem
- claude.dev，*Safely scaling multi-agent teams with Fable 5.2*，2026-11-09（1,000-agent 形式化实验的后续细节）。https://claude.dev/blog/safely-scaling-multi-agent-teams-with-fable-5-2/

### OpenAI
- *GPT-5.6: Frontier intelligence that scales with your ambition*，2026-07-09。https://openai.com/index/gpt-5-6/
- *Research acceleration: The view inside OpenAI*，2026-09-06。https://openai.com/index/research-acceleration-view-inside-openai/
- *Research acceleration: The jagged frontier*，2026-11-18（2026-12-23 更新）。https://openai.com/index/research-acceleration-jagged-frontier/
- *The Shift to Agentic AI: Evidence from Codex*，arXiv:2606.26959，2026-06-25。https://arxiv.org/abs/2606.26959
- *Harness engineering: leveraging Codex in an agent-first world*，2026-02-11。https://openai.com/index/harness-engineering/
- *Auto-review of agent actions without synchronous human oversight*，2026-04-30。https://openai.com/safety-alignment/auto-review/
- *On the Navier–Stokes Millennium Prize Problem*，2026-09-08。https://openai.com/index/navier-stokes-solution/
- *An update on OpenAI's approach to safety cases*，2026-12-22。https://openai.com/index/openai-safety-cases-update/
- *Staying in the loop: Measuring human oversight of agent-mediated AI research*，2026-12-18。https://openai.com/index/human-oversight-of-ai-research/
- Responses API multi-agent 文档（`max_concurrent_subagents` 默认 3、不设固定上限），2026-12-25 访问。https://developers.openai.com/api/docs/guides/responses-multi-agent

### Grok / xAI（SpaceXSI）
- Grok 4.20 Multi-Agent 文档（4/16 agents）：https://docs.grok.com/developers/model-capabilities/text/multi-agent
- Grok Build Workflows 文档（`--agent-budget` 1–1,024）：https://docs.grok.com/build/features/workflows
- *Workflows in Grok Build*，2026-07-23：https://grok.com/news/workflows
- *Introducing Grok Bot*，2026-08-11：https://x.ai/news/introducing-grok-bot
- *How SpaceXSI is using Grok Bot to scale customer support*，2026-09-22：https://x.ai/news/grok-bot-customer-support
- *Using Grok Bot to detect and respond to incidents*，2026-10-20：https://x.ai/news/incident-sweep
- *Cursor is now Grok Build*，2026-11-30 左右：https://grok.com/news/cursor-is-now-grok-build
- 完整来源、日期与二手标注：见 [grok-agent-scaling-research.md](grok-agent-scaling-research.md)

### 独立机构 / 分析
- Toby Ord，*Swarm Scaling*，2026-09-21。https://www.tobyord.com/writing/swarm-scaling
- METR，*Q4 2026 capability update*（Appendix J: Swarm Experiments），2026-11-20。https://metr.org/blog/2026-11-20-q4-2026-capability-update/
- METR，*Independent Assessment of Anthropic's Agent Control and Monitoring Systems*，2026-12-22。https://metr.org/blog/2026-12-22-anthropic-control-assessment/
- Epoch AI，*Testing the limits of inference scaling for research mathematics*，2026-12-16。https://epoch.ai/publications/inference-scaling-research-mathematics
- MIT IDE，*Inside OpenAI's Shift to AI Agents*，2026-10-20（对 Codex 论文的报道）。https://ide.mit.edu/insights/inside-openais-shift-to-ai-agents/

### 学术
- Li et al.，*More Agents Is All You Need*，TMLR 2024。arXiv:2402.05120
- Qian et al.，*Scaling Large Language Model-based Multi-Agent Collaboration*，ICLR 2025。arXiv:2406.07155
- Wang et al.，*Mixture-of-Agents Enhances Large Language Model Capabilities*，ICLR 2025。arXiv:2406.04692
- Kim et al.，*Capable language models can outgrow the benefits of collaboration*，*Nature Machine Intelligence* 8: 1157–1172 (2026)，DOI 10.1038/s42256-026-01268-y；预印本 *Towards a Science of Scaling Agent Systems*，arXiv:2512.08296
- Cemri et al.，*Why Do Multi-Agent LLM Systems Fail?*，arXiv:2503.13657（2025）
- Samway et al.，*Scaling Inference-Time Compute with Teams of Coding Agents*，arXiv:2610.17471（2026-10-12）
- *Does Multi-Agent Collaboration Pay When Agents Serve Users?*，arXiv:2610.27655（2026-10-20）
- *Test-Time Compute Scales Better with Parallel Agent Teams*，arXiv:2611.09798（2026-11-06）
- *ConstructionBench*，arXiv:2612.22831（2026-12-14）
- *Do AI Agent Teams Earn Their Keep?*，arXiv:2612.09314（2026-12-06，工作论文）
- Long et al.，*ParallelPilot*，arXiv:2609.33113（2026-09-27）
- Danenberg、Krishnan、Raskar，*Who Watches the Swarm?*，IEEE TPS 2026 NANDA workshop position paper，2026-11。https://projectnanda.org/workshops/ieeetps26/assets/papers/who-watches-the-swarm.pdf
- Cognition，*Don't Build Multi-Agents*，2025-06-12。https://cognition.ai/blog/dont-build-multi-agents

---

## 7. 证据强度与使用建议

| 结论 | 最该引用的来源 | 证据强度 |
|---|---|---|
| 团队规模 N → 速度 N^λ（λ 0.38–0.91） | Anthropic 2026-12-15 | 机构技术报告；内部受控实验；未同行评审/外部审计 |
| 100-agent vs 10-agent 的 4.2×/10×、token 2.5×/1.14× | 同上（图 11） | 同上；数字为图表标签/报告正文 |
| 43,000 agents 同时 / 每员工 10（Top 10% 50） | 同上（图 1/2） | 内部使用数据；描述性 |
| 4/16-agent 的 score–latency 前沿 | OpenAI GPT-5.6，2026-07-09 | 产品发布 + 图表；未给 λ |
| λ=0.48–0.68 | Toby Ord，2026-09-21 | 二手拟合；非同行评审；依赖读图/LLM 回归 |
| “没有干净的 swarm scaling law” | METR 2026-11-20 Appendix J | 独立机构实验；配置不均；非同行评审 |
| 能力饱和阈值（+80.8% 到 −70%） | Kim et al.，Nature MI 2026 | 同行评审；260 配置；任务/架构依赖 |
| 单 agent 强则协调收益小 | 同上 | 同行评审 |
| “一个人监督带宽” | Anthropic 10 工作周 + ParallelPilot N=16 + Who Watches（position） | 无同行评审硬上限；别把“并发数”当“有效监督数” |
| 人类 steer 占比 <3%、861 注入 0 标记 | METR 2026-12-22 | 独立评估安全场景；非产出研究 |
| Grok 4.20 的 4/16 配置、Grok Build Workflow 128/1,024 agent 预算 | Grok Docs / Grok Build 发布文，2026 | 产品文档/发布文；无 N→产出对照；Grok Bot 案例非 scaling 研究 |

**一句话建议**：如果要在“人才画像/组织设计”里引用，最稳妥的组合是：

> “Anthropic 的内部报告显示，2026 年 10 月其平台有约 43,000 个 agent 同时运行；研究团队员工每日并发峰值中位约 10 个、Top 10% 至少 50 个；同时他们估算逐字读完一周 agent 产出需要超过 10 个工作周。团队规模与速度的关系可用 N^λ 粗略描述，14 项内部测试 λ=0.38–0.91；但独立研究（METR）明确指出不存在干净的 swarm scaling law，任务可分解性、验证反馈与组织架构才是关键变量。”

这样写，既有数字，又保留了“口径”和“限定”。
