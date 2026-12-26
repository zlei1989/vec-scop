# 用 AI 做研发，评估你在哪一级？

## 第1章 评分标准：五级怎么分

评估一个人用 AI 做研发，重要线索是他接到任务以后怎么拆、怎么干、怎么验，以及出了错谁来兜底。

### 1.1 看四个位置

制定等级，先看四个关键位置。

1. 任务看 AI 能接多大；
2. 工具看它能连续做到哪一步；
3. 人看在哪里必须出现；
4. 证据看谁能够证明结果正确。

### 1.2 五级评分表

人把哪些判断交出去、又用什么办法兜底，才能说明这一级是否成立。在具体任务上，选择更低级别的方法是允许的。该手写时手写，该让 AI 干时让 AI 干，判断力本身也是能力的一部分。

| 等级 | 角色 | AI 做到哪一步 | 人负责什么 | 主要瓶颈 |
|---|---|---|---|---|
| L1 | AI 辅助程序员 | 补全代码、回答问题、生成局部代码。 | 拆任务、选方案、拼代码、跑测试、提交。 | AI 只能帮局部 |
| L2 | 对话式 AI 程序员 | 在 Agent 里持续执行，按人的纠正推进。 | 持续下指令、审批、纠偏、复查。 | 人要随时跟进 |
| L3 | 工程化 AI 程序员 | 调用场景能力包，独立完成同类任务。 | 建包、给输入、处理例外、检查结果。 | 能力复用与质量验证 |
| L4 | AI 并行交付工程师 | 多个 Agent 并行执行不同工作包，交付多个功能。 | 拆任务、定依赖、管接口、集成验收。 | 任务拆分、并行度与质量控制 |
| L5 | AI 自主交付工程师 | 从工程目标出发，自主规划、执行、纠错，提交验收。 | 定目标、划边界、审计划、验结果、签字。 | 授权边界与交付可信度 |


### 1.3 怎么给分：逐级过关

这套方案采用等级制，不做加权总分。原因很直接：工具熟练、代码量大，都补不回质量验证和授权边界上的缺口。等级要同时满足过程与结果的条件，不能靠某一项特别强把另一项拉上去。

定级时从 L1 往上对照，某一级在三个同类任务里稳定成立，才按那一级记。证据不足，退回上一级。偶尔一次做到 L4，不代表稳定在 L4；看平时怎么干，演示只能作为参考。

一次完整评估，通常走四个动作：

1. **选一个完整任务。** 任务要包含需求、实现、验证和提交，最好有能运行的测试。只截取一次问答或一段演示，看不全工作方式。
2. **看过程。** 收集会话日志、工具调用、审批记录和仓库操作，重点看任务是谁拆的、Agent 能连续跑到哪一步、人在哪里必须出现、失败后怎么处理。
3. **验结果。** 亲自跑测试、看改动对比、看错误处理、看文档和回滚办法。日志里写“测试通过”不够，要看到真实命令和真实结果。
4. **定等级。** 从 L1 往上逐级对照，记录支持证据，也记录一条反例。换个人接手就完全跑不动，说明能力还绑在个人临场指挥上；只能靠某一次顺利演示，说明还没有稳定流程。

看日志时，重点看三件事：谁拆任务，谁动手，谁证明结果。工具名字、会话长度、窗口数量、用量大小都只能作辅助，把它们和最终结果放在一起，才不容易被表演带偏。


---

## 第2章 L1：AI 辅助程序员

> **一句话：** AI 帮一段，人管全程。
>
> **过关线：** AI 只参与局部工作，设计、整合、测试和提交都由人完成；去掉 AI，人的工作方式仍然成立，只是慢一些。

L1 是大多数人第一次用 AI 写代码的样子。AI 像坐在旁边的同学，你说“这里怎么报错了”，它解释；你写了个开头，它补出下一段。它反应快、知道得多，但通常只看到你给的那一小块。

### 2.1 工具要会什么

L1 的工具不需要会规划整件事。它要在三件小事上够稳：在写代码的地方出现，看懂当前的局部，给出能直接用或稍改就能用的内容。

| 能力 | 要达到 L1，应该是什么样 | 截至 2026 年 12 月的主流代表 |
|---|---|---|
| 编辑器内补全 | 根据光标前后的代码和注释，给出下一行、下一段或改写建议；人可以逐条接受或拒绝。 | GitHub Copilot 行内建议、Cursor Tab、JetBrains AI（AI Assistant / Air）、Windsurf Tab。 |
| 代码解释与问答 | 能解释报错、函数、库和接口用法；能围绕一段代码回答“为什么错”“怎么写更合适”。 | GitHub Copilot Chat、Cursor Chat、JetBrains AI、Windsurf；Warp 的终端问答。 |
| 局部生成 | 能按指定语言和框架生成函数、测试片段、查询语句等；输出通常只覆盖一段，很少是一整套仓库改动。 | GitHub Copilot、Cursor、JetBrains AI、Windsurf；差异在仓库上下文、语言支持和团队正在使用的 IDE。 |


### 2.2 接到任务怎么做

L1 的工作模式可以压缩成四步。核心是先把问题切到 AI 能接得住的尺寸，再由人把结果拼回去。

1. **第一步，把任务切小。** 把“做一个登录功能”切成“补一个参数校验”“这个报错为什么出现”“给这段函数写三个边界用例”等小问题。
2. **第二步，把局部上下文给准。** 打开相关文件，选中代码，贴上报错，说明语言、框架、输入输出和不能改的部分。AI 看不到的东西，它只能猜。
3. **第三步，让 AI 出候选，人来判断。** 让它给一小段代码、一种改法或一个解释；比较一两个候选，不接受看不懂的代码。
4. **第四步，人整合、验证、提交。** 处理接口、命名和边界条件，跑测试和构建，检查改动，再自己提交。

这四步里，AI 的产出只是零件。把人放在设计和整合的位置，是 L1 的定义，也是它适合高风险任务的原因。

### 2.3 主流开发工具

截至 2026 年 12 月，主流工具大致分成三类：IDE 里的补全与对话、终端或 IDE 里的编码 Agent、带任务管理和浏览器验收的 Agent 平台。

Java 侧仍看重 IDE 和企业采购：Perforce 2026 调查中，60% 的 Java 开发者使用通用 AI 助手（ChatGPT、Gemini、Claude），48% 使用 GitHub Copilot，45% 使用 IDE 内置 AI；千人以上企业使用 Copilot 的比例为 54%，IntelliJ IDEA 仍是 68% 的 Java 开发者常用的 IDE。

TS/JS 更偏 Agent 和终端：JetBrains 2026 调查里，JS/TS 开发者约 54%–55% 的代码由 Agent 生成，Java 为 48%–51%；Amplifying 2026 年 11 月的数据里，TS 的 Agent 标记 PR 占 30.1%，Java 为 15.9%；在这些 Agent PR 中，Claude Code 占 TS 的 82%、Java 的 84%，Codex 占 11% 和 12%，Cursor 占 5.7% 和 2.3%。这是 Agent PR 口径，只覆盖 6 种 Agent，不包含补全类用法，不能用来验证全表排序。

| 名称 | 特点 |
|---|---|
| 1. [Claude Code](https://code.claude.com/docs/en/overview)（65.5%） | 终端/IDE/桌面/云端 Agent；可跨文件改代码、跑测试并按失败重试，支持子 Agent、Skills、hooks、MCP、权限与沙箱。Java、TS 都在第一梯队，适合长任务和跨模块改造；不提供完整 IDE，审查与成本治理要另配。 |
| 2. [GitHub Copilot](https://docs.github.com/en/copilot)（58.7%） | IDE 覆盖最广（VS Code、JetBrains、Eclipse、Visual Studio 等），补全、Chat、代码审查、PR 和 coding agent 一体，并扩展到 CLI 与桌面 app；Java 企业采用最高（2026 年千人以上企业 54%），IntelliJ、VS Code 集成成熟；TS 在 VS Code 中体验成熟。适合重合规、统一 IDE 的大团队；Agent 原生使用率仍低于 Claude Code。 |
| 3. [OpenAI Codex](https://openai.com/codex/)（29.5%） | ChatGPT 桌面端内的 Codex、CLI、IDE 扩展和云端任务四种形态；支持 AGENTS.md、沙箱审批、子 Agent、Skills 和 PR 交付，可并行跑长任务。Java、TS 都可用，增长快、云端任务强；国内可访问性、账号与配额需单独确认，IDE 内体验不如 Copilot。 |
| 4. [Cursor（现 Grok Build）](https://docs.grok.com/build)（25.5%） | 原 Cursor，现为 Grok Build 的桌面端/编辑器；保留 Agents Window、终端/云 Agent、代码审查、企业权限，产品和模型线并入 Grok/SpaceXSI。TS/前端全栈成熟；Java 可用，但大型 Java 工程的索引与重构深度通常不如 IntelliJ 原生方案。 |
| 5. [Google Antigravity](https://antigravity.google/docs/overview)（16.0%） | Google 的新一代 Agent 平台：桌面 App、CLI、IDE 扩展（VS Code、JetBrains、Android Studio、Eclipse 等）和 SDK；支持多 Agent/Swarm、worktree 隔离、Skills、hooks、MCP、浏览器验证和远程任务。TS 全栈贴合；Java 可在 JetBrains、Android Studio、Eclipse 扩展中使用，也是 Gemini Code Assist/Gemini CLI 的迁移落点。 |
| 6. [Gemini Code Assist](https://docs.cloud.google.com/gemini/docs/codeassist/overview)（14.6%，存量/退场） | Google 的 IDE 助手与企业代码审查，覆盖 VS Code、JetBrains、Android Studio；Java、TS 等经验证语言均可，含补全、Chat、Agent 模式（预览）、MCP 和 GitHub PR 审查。2026 年 6 月 18 日消费级（含 Gemini CLI）停服，10 月 9 日起停止新订阅；存量企业订阅按合同续期，agentic 能力转向 Antigravity。 |
| 7. [OpenCode](https://opencode.ai/docs/)（13.6%） | 开源编码 Agent（Anomaly），提供终端、桌面、Web 和 SDK；模型供应商中立，支持 Agents、Skills、MCP、权限、插件和快照，企业版有策略、SSO 与 AI 网关。Java/TS 都可用，适合自托管、统一模型和控成本；运维和 IDE 深度集成仍要团队自己补。 |
| 8. [JetBrains AI（Air / Junie）](https://www.jetbrains.com/air/)（12.8%） | JetBrains 体系：Air 是 IDE 内的 Agent 入口（2026.3 起捆绑），可接 Junie、Claude Code、Codex、Cursor、GitHub Copilot 等；Junie 是 JetBrains 自有编码 Agent，利用 IntelliJ/WebStorm 的语义索引、构建、测试和调试器；AI Assistant 于 2027 年 1 月 8 日后停止支持。Java 用 IntelliJ IDEA、TS 用 WebStorm，是表中与 IDE 语言智能结合最深的一类；采用率和社区热度仍低于 Claude Code/Codex，部分功能受订阅/配额限制。 |
| 9. [Windsurf（现 Devin Desktop）](https://docs.devin.ai/desktop/devin-desktop-faq)（6.5%） | 现为 Devin Desktop 的 AI 原生 IDE，保留 Agent Command Center、Cascade（旧版）、应用内浏览器、后台 Agent 和多模型。TS/前端全栈成熟；Java 走 VS Code/Open VSX 扩展，JetBrains 用户转用 Devin over ACP，旧插件进入维护模式。并入 Devin 品牌后与 Devin Cloud/CLI/Review 统一，企业采购按新品牌确认。 |
| 10. [Warp](https://docs.warp.dev/)（5.2%） | 终端优先的 Agent 开发环境，内置代码编辑器、LSP、代码审查、Git worktree，支持 Warp Agent、Oz 云端编排，并可接 Claude Code、Codex、Cursor CLI 等第三方 Agent。Java、TS 都可用，语言能力依赖项目 LSP 和工具链；不是完整 IDE，Java 重构和调试深度不如 IntelliJ。 |

*排序口径：JetBrains 2026（15,000+ 专业开发者，职场采用率）用于交叉核对。两项调查中 Claude Code、Copilot、Codex、Cursor 都位列前四；第 5 名以后差异变大：JetBrains 职场中是 JetBrains AI 9%、OpenCode 7%、Antigravity 6%，Stack Overflow 中是 Antigravity 16.0%、Gemini Code Assist 14.6%、OpenCode 13.6%、JetBrains AI 12.8%。本表采用后者，因为它覆盖的工具更多。第 10 名 Warp 为 5.2%，Cline 为 4.5%、排第 11，只在四舍五入到整数时同为 5%。两项调查均为多选，百分比不能当作市场份额。*

[Stack Overflow 2026 · AI coding agents](https://survey.stackoverflow.co/2026/ai/data/ai-code-agent)｜[JetBrains 2026 · AI Coding Agents](https://blog.jetbrains.com/research/2026/08/ai-coding-agent-adoption-2026/)｜[JetBrains 2026 · Agent 生成代码比例](https://blog.jetbrains.com/research/2026/08/how-much-code-do-developers-really-let-agents-write/)｜[Perforce/JRebel 2026 · Java Developer Productivity Report](https://www.jrebel.com/resources/java-developer-productivity-report-2026/ai-trends-impact)｜[Amplifying · Coding Agents by Language](https://amplifying.ai/coding-agents/languages)

*产品状态：2026 年下半年变化较快。Cursor 于 11 月 30 日更名 Grok Build，Windsurf 于 6 月 2 日更名 Devin Desktop，Gemini Code Assist 于 6 月 18 日停止消费级服务（含 Gemini CLI）、10 月 9 日停止新订阅，Cline 于 12 月 16 日被 Replit 收购，AI Assistant 于 2027 年 1 月 8 日后停止支持、JetBrains IDE 内入口转向 Air。表中保留调查时的名称并括注现名；看旧资料时先对齐名称和版本。*


### 2.4 模型日志里怎么认

模型日志里的 L1，有很清楚的“短”和“人来人往”。AI 的贡献总贴着某个光标、选区或问题；跨文件的复杂改动很少由它独立完成。

| 观察点 | 日志里常见的样子 | 说明 |
|---|---|---|
| 会话结构 | 大量短请求；一个请求只处理一个小问题；不少补全甚至不会形成完整会话。 | 任务没有被交给 Agent 连续推进。 |
| 上下文范围 | 当前文件、选中代码、一个报错片段；跨文件信息常常由人复制或口头补充。 | AI 看到的世界很小，决策由人拼接。 |
| 工具动作 | 很少或没有；偶尔读代码；很少出现“改文件、跑测试、再改”的连续循环。 | AI 没有形成完整的行动循环。 |
| 人的动作 | 人写代码、跑命令、修错误、提交；AI 建议只被部分接受。 | 人始终在操作位。 |
| 质量证据 | 测试或构建由人触发，结果由人判断；没有可复用的验收配置。 | 正确性主要靠人确认。 |

**评分要点：** AI 只碰局部；关键步骤由人做；结果由人验证。L1 不等于水平低。在支付、权限、核心算法等高风险区域，限定 AI 只做局部辅助是合理选择。

当人开始把一整段修改交给 Agent，在对话里连续指挥，工作方式就进入了 L2。

---

## 第3章 L2：对话式 AI 程序员

> **一句话：** AI 开始连续动手，每一步有人看着。
>
> **过关线：** 一个任务在一段持续对话里推进；人随时确认、纠正、退回；人离开，任务就停下。

到了 L2，AI 开始“动手”。在 Agent 里，它能读文件、改代码、运行命令、查看测试输出，再根据结果继续。你不需要再把每一段代码复制过去，但你要不断告诉它：方向对不对，哪里偏了，什么不能做。

这一级的速度上限，常常卡在人回复、审批和纠偏的速度上。

### 3.1 工具要会什么

L2 的工具至少要形成“对话、行动、看结果、再行动”的循环。只会回答问题的聊天窗口，不足以支撑这种工作方式。

| 能力 | 要达到 L2，应该是什么样 | 截至 2026 年 12 月的主流代表 |
|---|---|---|
| 项目级上下文 | 能读取当前仓库、文件、选区和命令输出；能在多轮对话中保留任务状态。 | Claude Code、GitHub Copilot（Agent 模式）、OpenAI Codex、Cursor、Google Antigravity。 |
| 连续执行 | 能编辑文件、运行命令和测试、查看改动，再根据结果继续；人可以随时暂停或改指令。 | Claude Code、GitHub Copilot coding agent、OpenAI Codex、Cursor、Windsurf、JetBrains AI（Air / Junie）、OpenCode、Warp；具体动作以官方文档和账号权限为准。 |
| 可控与可恢复 | 有计划、审批、中断、回退点和改动审查；出了问题，人能回到上一个可接受的状态。 | Claude Code 的计划模式、回退点与权限设置；Cursor 的检查点与改动审查；OpenAI Codex 的审批与沙箱；GitHub Copilot 的改动审查与审批；Windsurf 的改动审查；OpenCode 的权限策略。 |

### 3.2 接到任务怎么做

L2 的工作模式，是把任务放进一段持续对话，由人掌方向、Agent 做执行。可以压缩成五步。

1. **第一步，把目标说成可检查的任务。** 说明要改什么、在哪个仓库、哪些文件不能动、什么结果算通过。
2. **第二步，先看计划，再让它动手。** 让它先说打算改哪里、怎么验证；计划不对，先改计划。
3. **第三步，边执行边检查。** 看文件改动、命令和测试输出；一旦方向偏了，立即打断、补充信息或缩小范围。
4. **第四步，纠偏与回退。** 指出具体错误和期望结果，必要时回到回退点，不在一段已经跑偏的改动上硬拧。
5. **第五步，人复查后提交。** 自己跑验收，查看改动，确认没有顺手改坏别的地方；AI 说“完成”不算验收。

L2 的协作像教一个手很快的新同事：你能把任务交出去，但不能把方向盘完全松掉。

### 3.3 模型日志里怎么认

L2 的日志里，一个任务通常落在一条较长的会话里。AI 的行动变多，人的消息没有消失，只是从“写代码”变成了“指路”。

| 观察点 | 日志里常见的样子 | 说明 |
|---|---|---|
| 会话结构 | 一个任务在一段长会话里推进；包含多轮工具调用；任务状态延续到下一次回复。 | 任务有连续性，但方向由人掌握。 |
| 人的介入 | 消息分布在执行中间；常见“停一下”“不对”“按这个接口改”“先别动这个文件”；审批、打断、回退多。 | 人一直在场，介入频率高。 |
| 上下文 | 人不断补材料：贴报错、指文件、解释业务；AI 不会自己把缺的信息补齐。 | 人承担上下文搬运。 |
| 复用 | 新的同类任务，仍要重新解释步骤；没有稳定调用同一个能力包。 | 方法还没有固化。 |
| 质量证据 | 测试命令会出现，但通过与否、哪些能接受，主要由人决定。 | 最后一关还在人手里。 |

**评分要点：** 有行动循环；人在执行中间介入；离开人，任务会停。工具能力再强，实际工作方式仍由授权和分工决定。

如果同样的步骤每次都要重讲，下一步自然就是把它打包。L3 解决的是“下一次不用从头教”。

---

## 第4章 L3：工程化 AI 程序员

> **一句话：** 把好办法打包，让 AI 按套路完成。
>
> **过关线：** 换一个同类任务，只换输入，不重写流程；AI 能自己跑检查并留下可复查的证据。

L3 的分界线，是“下一次还要不要从头教”。第一次做某类任务，人带着 AI 摸索，很正常；第二次、第三次如果还要重新解释步骤、重新提醒测试命令、重新收拾同样的错误，说明方法还没有变成工程。

L3 把这些做法装进场景能力包，让 Agent 在同类任务上按标准完成。能力包可以是一组规则、步骤、工具、脚本和检查清单，也可以是一个可复用的 Skill、Plugin 或项目内的规范文件。它不神秘，本质上是把经验写下来，让下一次不必靠记忆。

### 4.1 工具要会什么

L3 的主角不只是一个更强的模型，还有模型外面的工程。工具要能把“我们这类任务怎么做”写下来、连上、跑起来、验得了。

| 能力 | 要达到 L3，应该是什么样 | 截至 2026 年 12 月的主流代表 |
|---|---|---|
| 可复用的能力包 | 把场景规则、步骤、样例、模板、脚本和检查清单打包；Agent 能按需加载或直接调用。 | Claude Code 的 Skills、Plugins、CLAUDE.md/AGENTS.md；OpenAI Codex 的 Skills 和 AGENTS.md；Cursor 的 Rules、Skills；GitHub Copilot 的自定义指令、提示文件和 MCP；Google Antigravity 的 Skills、规则与插件；JetBrains AI（Junie）的 Skills、MCP；OpenCode 的 Skills、自定义 Agent；Windsurf 的 Rules、Workflows。 |
| 连接真实工具 | 通过 MCP、插件、命令行或程序接口连接仓库、数据库、浏览器、工单系统，拿到任务所需信息。 | Claude Code、OpenAI Codex、Cursor、GitHub Copilot、Google Antigravity、JetBrains AI（Junie）、OpenCode、Windsurf、Warp 都提供 MCP 或插件接入；具体可用性取决于账号、组织和部署。 |
| 自动验证 | 按包内约定运行测试、构建、类型检查、格式检查和浏览器检查；失败后读取输出并修正。 | Claude Code 的验证循环与 hooks（自动触发的小脚本）；OpenAI Codex 的执行与检查循环；Cursor 的命令与测试；Google Antigravity 的验证循环；GitHub Copilot 的审查与检查；JetBrains AI（Junie）的构建、测试和调试器。 |
| 把质量写进流程 | 关键步骤有 hook、权限规则和审批；不能只靠提示词，指望模型每次都自觉。 | Claude Code 的 hooks 与权限模式；Google Antigravity 的策略与审批；GitHub Copilot/OpenAI Codex 的权限和沙箱配置；Cursor 的 hooks；OpenCode 的权限策略。 |

*说明：这些零件常被统称为 Agent 的 harness。模型、规则、工具、环境和验证方法合在一起，才是一套能重复工作的工程。换一个模型，能力包仍可能可用；换一个项目，需要重新检查和调整规则和测试。*

能达标的关键，是这些零件能否组成一个稳定、可验证、别人能接住的工作流程。只有少数人知道的技巧，还不能算组织里的 L3。

### 4.2 接到任务怎么做

L3 的“接到任务”有两种入口：已有能力包，或需要新建一个包。两种情况都遵循同一条思路：先识别场景，再让流程接管重复劳动。

1. **第一步，认出任务类型。** 先看它是否属于已经封装过的场景。是，就选包；不是，就判断它是否值得封装：会重复出现、风险可控、验收清楚。
2. **第二步，给输入，不重讲步骤。** 提供本次目标、范围、素材和验收标准；把例外写清楚，让 Agent 在包内执行，遇到包外情况直接停下来问。
3. **第三步，让 Agent 执行并自检。** Agent 按包调用工具、跑检查；人看关键节点，不逐行指挥；失败时先看它修复到什么程度，避免过早接管。
4. **第四步，人检查结果和例外。** 看改动、测试报告、日志和边界；不符合包的地方，要么补包，要么按例外处理并记录原因。
5. **第五步，把新经验回写能力包。** 把这次的新坑写进规则、脚本或测试，让下一次更省人。

L3 的关键指标，是同类任务的第二次、第三次是否更省人、更稳定。第一次做得漂亮，可能是人强；第二次不再从零解释，才说明工程化开始成立。

### 4.3 模型日志里怎么认

L3 的日志里，最醒目的特征是重复：同一套步骤、同一个能力包、同一条验证命令，换了输入又跑一遍。

| 观察点 | 日志里常见的样子 | 说明 |
|---|---|---|
| 任务入口 | 开头给出目标、输入和验收标准；中段较少补步骤；同类任务的开头结构相似。 | 人从“教步骤”转为“给输入”。 |
| 能力调用 | 同一个 Skill、命令或规则包被反复调用；换输入不换流程；包有版本记录或改动轨迹。 | 方法可复用。 |
| 验证循环 | “执行、测试失败、读取输出、修改、重跑”的循环出现；命令和结果都在日志里。 | 质量由机器先筛一遍。 |
| 人的介入 | 人的消息集中在开局、例外和收尾；重复任务里，逐步纠偏的次数下降。 | 人从操作位移到设计位。 |
| 可复制性 | 换个同类任务仍能完成；包更新后，下一次运行表现会变化，原因可解释。 | 成功不是偶然。 |

**评分要点：** 换输入，不换流程；检查能自动跑；结果和失败都能留下证据。只有一个人会用的方法，还停留在个人经验层面。

当一个能力包能稳定交付一类任务之后，新的瓶颈会变成：能不能同时开多条线。

---

## 第5章 L4：AI 并行交付工程师

> **一句话：** 一个人，带一支 AI 小队。
>
> **过关线：** 至少两个 Agent 真并行干活，产出能合在一起，集成后仍通过验证；人的主要精力在拆解、依赖和集成。

到了 L4，人把目标拆成多个工作包，让几个 Agent 同时做，再把结果合起来。人像项目经理：先画任务图，标清哪些能并行、哪些必须先后、接口在哪里；然后开环境、分任务、盯接口、做集成。

比如，一个人可以把“订单页面改版”拆成前端页面、后端接口、数据迁移三个工作包，让三个 Agent 并行做，最后统一合并、跑完整测试。并行买来的是时间，也会带来接口、冲突和集成的成本。拆分不细、接口不清，Agent 越多越乱。

### 5.1 工具要会什么

L4 的工具要支持多任务同时运行、环境隔离、任务协调和集成验证。只会开多个聊天窗口，不足以支撑并行交付。

| 能力 | 要达到 L4，应该是什么样 | 截至 2026 年 12 月的主流代表 |
|---|---|---|
| 多 Agent / 多会话 | 能同时运行多个会话、子 Agent 或团队；每个任务有独立上下文、状态和负责人。 | Claude Code 的子 Agent、后台会话与 Agent 团队（实验功能）；OpenAI Codex 的子 Agent 和多会话；Cursor 的并行 Agent；GitHub Copilot 的多会话管理；Google Antigravity 的 Swarm；Windsurf 的 Agent Command Center；JetBrains AI（Air）的并行会话；OpenCode 的子 Agent。 |
| 环境隔离 | 每个任务有独立分支、工作树或沙箱；一个 Agent 改坏文件，不会影响其他 Agent。 | Claude Code 的 worktree；Cursor 的 worktrees；Google Antigravity 的 worktree；OpenAI Codex 的隔离工作区；GitHub Copilot 的分支/工作区；JetBrains AI（Air）的 Git worktree；Warp 的 Git worktree。 |
| 依赖与协调 | 能写清任务依赖、接口和完成条件；Agent 之间有消息或汇报，人能在阻塞点介入。 | Google Antigravity 的 Swarm 任务板、Claude Code 的 Agent Teams 汇报、OpenAI Codex 的子 Agent、GitHub Copilot 的任务单/PR 流程、Windsurf 的 Agent Command Center。 |
| 集成与质量关卡 | 能合并多路改动、跑完整测试和 CI、处理冲突并检查旧功能，再按统一标准验收。 | Claude Code、GitHub Copilot、OpenAI Codex 的 PR 与检查；Google Antigravity 的验证器；Cursor、Windsurf、Warp 的代码审查。 |

*说明：分支可以理解成代码的一条独立工作线，工作树是给每个 Agent 一份独立的代码草稿，沙箱是隔离的工作环境。它们让多个 Agent 可以同时动代码，而不会互相覆盖。*

并行并不等于把窗口开满，真正需要的能力有三样：能把任务拆成互不踩脚的块，能给每块独立的运行环境，能把结果合回一条通过检查的主线。三样缺一样，Agent 数量只会放大混乱。

### 5.2 接到任务怎么做

L4 的工作模式像带一个小项目：先把任务图搭出来，再并行推进，最后把成果合成一个整体。

1. **第一步，拆任务图。** 把目标拆成工作包；每个包写清目标、输入、输出、边界和验收；标出依赖、接口和谁先谁后。
2. **第二步，搭并行环境。** 每个包用独立分支、工作树或沙箱；给每个 Agent 工具、权限、时限和禁止事项。
3. **第三步，先定接口，再并行。** 把共享的数据结构、接口、命名和文件边界先定下来；依赖最少的包先跑。
4. **第四步，并行推进，盯阻塞。** 看进度和阻塞，不逐行指挥；接口一变，先停相关 Agent 再协调。
5. **第五步，集成、验证、回顾。** 合并、解冲突、跑全套检查；记录哪些拆分有效、哪些接口返工，供下一次调整。

这一级的难点通常不在写代码，而在“拆”和“合”。拆得开，任务才能并行；合得拢，结果才叫交付。

### 5.3 模型日志里怎么认

L4 的日志里，最明显的特征是“多线并进”和“最后收口”。判断不能只看会话数量，还要看任务图、依赖、隔离和集成。

| 观察点 | 日志里常见的样子 | 说明 |
|---|---|---|
| 同时运行的结构 | 同一时间段有多个 Agent 或会话在运行；主 Agent 派生子 Agent，或协调多个任务。 | 有并行结构，不只是顺序执行。 |
| 任务与依赖 | 日志中出现任务清单、分工说明、前置任务、接口约定和阻塞升级。 | 人拆过任务，并管理了先后关系。 |
| 环境隔离 | 不同任务对应不同分支、工作树或沙箱；修改路径互不重叠，或在合并前保持隔离。 | 并行不会互相覆盖。 |
| 人的位置 | 人的消息多出现在规划、接口、阻塞和集成；单步纠正仍可能有，但人的主要工作在协调。 | 人从执行者转成协调者。 |
| 集成事件 | 出现合并、冲突解决、整套测试或 CI、集成后修复；最终结果经过统一验收。 | 多路产出合成一个可交付结果。 |

> **日志指纹：** 任务有依赖图，多个 Agent 真的同时跑，分支相互隔离，结果能合并且整套检查通过；人的时间花在拆和合。

**容易看错的地方：** 五个 Agent 各写各的、互不相关，或者五个窗口问同一件事，没有任务图和集成，只能算同时开工，还谈不成交付。并行度越高，审查和集成成本越高；窗口数量不能替代拆分质量。

**评分要点：** 任务拆得开；Agent 真并行；产出合得拢；集成后还能通过验证。并行度只是表面，任务图和集成证据才是判断依据。

当任务拆分、并行和集成都成熟，人的位置还会继续后移：从拆任务，到给目标。

---

## 第6章 L5：AI 自主交付工程师

> **一句话：** 人给目标，AI 跑完一整程。
>
> **过关线：** 只给目标和边界，Agent 能自己拆计划、执行、遇错重试、提交验收；人主要处理例外和最终签字，并且全程有可审计的记录。

L5 把“怎么做”交给 Agent，把“做什么、为什么做、哪些不能做、什么算完成”留在人这边。你给一个完整的工程目标、边界和验收标准，Agent 自己拆计划、找信息、改代码、跑测试、遇错重试，最后提交一份能验收的结果。


让 Agent 在边界内自己决定，边界外必须停下来问。它可以读代码、开分支、跑测试；不能直接发布上线、改支付逻辑、访问客户数据，这些必须审批。自主交付的前提，是把授权设计清楚；人仍然参与，只是参与的时点变了。

### 6.1 工具要会什么

L5 的工具要能把目标接住，并且在没有人逐步指挥时继续工作。它需要的不只是会写代码，还需要计划、执行、环境、权限和交付证据。

| 能力 | 要达到 L5，应该是什么样 | 截至 2026 年 12 月的主流代表 |
|---|---|---|
| 目标级规划 | 接受一个目标或任务单，自己生成计划、任务拆分和验收办法；执行中能根据结果改计划。 | Claude Code 的目标模式（/goal）、云端会话与 Agent SDK；OpenAI Codex 的云端任务；Google Antigravity 的远程 Agent、/goal；GitHub Copilot coding agent 的任务单到合并请求（更偏任务级）；Cursor 的 Cloud Agents/Autopilot；Windsurf（Devin Desktop）的云端 Agent。 |
| 长时执行与自纠错 | 连续调用工具、运行测试、读失败、修改、再跑；没有逐步指令也能推进。 | OpenAI Codex 云端任务；Claude Code 云端会话与后台运行模式；Google Antigravity 的后台 Agent；GitHub Copilot coding agent；Windsurf 的云端 Agent；Cursor 的 Cloud Agents。 |
| 权限与安全边界 | 有权限模式、沙箱、审批和范围限制；高风险动作必须由人确认。 | Claude Code 的权限模式与沙箱；Google Antigravity 的策略与审批；OpenAI Codex 的沙箱与审批；GitHub Copilot 的组织策略；Windsurf 的权限控制；Cursor 的企业权限。 |
| 交付与审计 | 产出合并请求、提交记录、测试记录、日志、变更说明和回滚办法；过程可复查、失败可恢复。 | Claude Code、GitHub Copilot、OpenAI Codex 的 PR 与检查；Google Antigravity 的验证器和产物；Cursor、Windsurf 的代码审查；企业配置不同，具体能力以实际环境为准。 |

*说明：到 2026 年底，云端长任务、后台 Agent、目标模式、沙箱和自动验证已经出现在主流产品里。真正让用户使用的 L5，仍然要把授权、监控、回滚和验收做完整，不能把“能启动”当成“能负责”。*

“自动批准”或“跑了一整夜”，只能说明授权宽，不能说明会规划、会纠错、能交付。L5 的判定，仍然回到目标、过程和结果三件事。

### 6.2 接到任务怎么做

L5 的工作模式里，人的动作反而更少，但每个动作都更靠前：目标、边界、计划审批、验收。

1. **第一步，写清目标和完成定义。** 用结果说话：要解决什么问题、给谁用、什么条件下算完成、哪些必须保持不动。
2. **第二步，审 Agent 的计划和风险。** 看它准备怎么拆、需要什么权限和数据、可能影响哪些系统；不同意就改，别让它边猜边做。
3. **第三步，设边界、预算和检查点。** 允许改哪些仓库、命令和环境；哪些必须审批；花多少时间；何时必须汇报；怎么回滚。
4. **第四步，让它在边界内跑，盯异常。** 看进度和失败升级，不逐行指挥；遇到越界、重复失败或需求变化，停下来重新授权。
5. **第五步，按事先标准验收。** 跑验收、抽查改动和日志、看旧功能是否被改坏、检查文档；签收、退回或部分接收，并记录这次授权的经验和问题。

L5 里，人没有退出，只是换到了更靠前和更靠后的两个位置：开始定目标，结束做验收。中间那一段，交给系统去跑。

### 6.3 模型日志里怎么认

L5 的日志，要看一条完整的因果链：目标怎么变成计划，计划怎么变成行动，失败怎么被修正，最后拿什么证明完成。

| 观察点 | 日志里常见的样子 | 说明 |
|---|---|---|
| 开局 | 一条目标、验收标准和边界；没有逐步操作清单。 | 授权在目标层。 |
| 计划 | Agent 自己给出计划或任务拆分，并在失败后修改；人审过计划。 | 规划自主。 |
| 执行 | 长段时间的工具调用、命令、测试和失败重试；环境可以恢复。 | 能自己往前走。 |
| 人的位置 | 人的消息主要是审批、边界澄清、计划调整和最终验收；很少有“这行改成……”之类的逐步指令。 | 人退到关键节点。 |
| 交付 | 合并请求、提交记录、测试报告、运行记录、变更说明、回滚路径；验收有记录。 | 结果可复查。 |

**评分要点：** 目标能接住；过程能自转；边界和证据兜得住；人只处理例外和验收。完全无人值守，也不能自动算作可交付。

对真正给用户使用的系统来说，完全无人值守仍应被视为高风险选项；L5 的实际使用必须配套权限、审计、回滚和负责人。

L5 是这套尺子的上端，也是争议最大的地方。工具还会继续变强，但交付责任、授权边界和验收证据不会自动消失。

---

## 附录　参考资料与证据边界

这套 L1–L5 划分是引用施总的评估框架，下面按它要解决的问题调研的公开资料。

### 分级与评测方法

- **Morris et al. (2023/2024).** [Levels of AGI for Operationalizing Progress on the Path to AGI](https://arxiv.org/abs/2311.02462). 按能力与自主性分层的参照；是通用 AGI 框架，不是软件研发专用量表。
- **Kapoor et al. (2024).** [AI Agents That Matter](https://arxiv.org/abs/2407.01502). 评估不能只看一次最高成功率，还要看成本、可靠性与评测方法；支撑本方案对日志、授权和验收的重视。

### L1：补全与局部辅助

- **Ziegler et al. (2022).** [Productivity Assessment of Neural Code Completion](https://arxiv.org/abs/2205.06537). 用建议接受率等指标衡量补全工具；对应 L1 日志里的短请求和接受率。
- **Peng et al. (2023).** [The Impact of AI on Developer Productivity: Evidence from GitHub Copilot](https://arxiv.org/abs/2302.06590). 随机对照实验，Copilot 组在特定 HTTP 服务器任务上快 55.8%；支撑 L1 的效率判断，不支撑更高自主级别。
- **Becker et al. (2025).** [Measuring the Impact of Early-2025 AI on Experienced Open-Source Developer Productivity](https://arxiv.org/abs/2507.09089). 资深开发者在熟悉仓库的部分任务上使用 AI 反而变慢；提醒 L1 的生产率收益依赖任务与工具。

### L2：对话式 Agent 与执行循环

- **Yao et al. (2022).** [ReAct: Synergizing Reasoning and Acting in Language Models](https://arxiv.org/abs/2210.03629). 推理与行动交替的 Agent 循环；是 L2 持续对话执行的基础机制之一。
- **Shinn et al. (2023).** [Reflexion: Language Agents with Verbal Reinforcement Learning](https://arxiv.org/abs/2303.11366). 用语言反馈和记忆修正后续尝试；对应 L2 的纠偏循环。
- **Wang et al. (2024).** [Executable Code Actions Elicit Better LLM Agents](https://arxiv.org/abs/2402.01030). 把 Agent 动作统一为可执行代码；支撑工具调用与执行接口的设计。
- **Yang et al. (2024).** [SWE-agent: Agent-Computer Interfaces Enable Automated Software Engineering](https://arxiv.org/abs/2405.15793). 面向仓库的 Agent–计算机接口，提升文件导航、编辑和程序执行能力；对应 L2 的连续执行循环。

### L3：能力复用、验证与工程化

- **Jimenez et al. (2024).** [SWE-bench: Can Language Models Resolve Real-World GitHub Issues?](https://arxiv.org/abs/2310.06770). 真实 GitHub issue 基准，把“生成代码”推进到“解决任务并跑测试”；是 L3/L4 评测的基础。
- **Xia et al. (2024).** [Agentless: Demystifying LLM-based Software Engineering Agents](https://arxiv.org/abs/2407.01489). 固定流程加搜索与测试也能取得有效结果；提醒 L3 的核心是流程和验证，不是 Agent 结构越复杂越好。
- **Wang et al. (2023).** [Voyager: An Open-Ended Embodied Agent with Large Language Models](https://arxiv.org/abs/2305.16291). 技能库与能力复用思路的早期证据；环境是 Minecraft，不能直接当作软件研发数据。

### L4：多 Agent 并行与协作

- **Cemri et al. (2025).** [Why Do Multi-Agent LLM Systems Fail?](https://arxiv.org/abs/2503.13657). 归纳多 Agent 系统的规范、协同、验证与终止失败；支撑 L4 对任务图、接口和验证的要求。
- **Anthropic (2025).** [How we built our multi-agent research system](https://www.anthropic.com/research/multi-agent-research-system). 研究型多 Agent 系统在部分任务上提升表现，也显著增加 token 消耗并暴露协调错误；属于产业报告，不是同行评审论文。

### L5：目标级自主与长程交付

- **Kwa et al. (2025).** [Measuring AI Ability to Complete Long Software Tasks](https://arxiv.org/abs/2503.14499). 用人类完成任务的时间与 50% 成功率定义任务长度；支撑用“连续任务时长”理解 L5 的长程自主。
- **Wang et al. (2024).** [OpenHands: An Open Platform for AI Software Developers as Generalist Agents](https://arxiv.org/abs/2407.16741). 开源通用软件 Agent 平台，展示规划、执行、工具使用与协作的系统架构；平台存在不等于已经实现 L5。

