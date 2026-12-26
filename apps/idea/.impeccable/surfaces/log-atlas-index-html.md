---
version: 1
slug: "log-atlas-index-html"
primary_target: "log-atlas/index.html"
related_targets: []
---

# Surface brief · 从日志，到等级

Scope: 独立 React 单页演示（`log-atlas/`），主线五章 + 标签库构建流程 + 评估标准（6 章各一页 + 附录）。
Mode: Read（理解方法）；独立首页以 Experience 式扉页开场，其余为分步说明。
Audience: 内部研发管理者与评估方案评审者；投屏讲解，读者需要看懂链路与证据边界。
Job: 读者能在一次讲解里复述五步提取链，并分清真实结构、示意数值和演示规则。
Constraints: 沿用既有纸本编辑视觉；中文；无后台、无真实模型推理；单会话证据限制必须可见。模型日志按次调用落盘，但每次请求携带此前的全部上下文；去重页以“只读最后两份”和机制示意解释重叠，样本只保留各会话的最后一次调用。 人类输入与模型输出分两列各自展示，H/A 只作各自角色内序号；两列行数与部分页面的 H/A 选择条列数不强行对齐，也不补齐。
Chosen direction: 纸本工作底稿 / 证据标本页。每一幕是一张排好的图版，不是一个仪表盘。
Memorable moment: 1024 维栅格塌缩成一个点，落在 UMAP 的标签簇附近，随后被一枚红色标签覆盖。
Unresolved: 无。

## Direction contract

THESIS: 一次真实调用的证据链，被拆成可点击的标本页；每一幕只推进一件转换，拒绝仪表盘、卡片墙与营销落地页。

OWN-WORLD: 纸白 #fbf8f3 是地面，墨 #171614 是文字与规则，信号红 #c73525 只用于事实转折、动作和结论；大号中文标题（自托管 Noto Sans SC）、自托管数字声部（Manrope，接替 Avenir Next 的几何数字）、等宽数据条（JetBrains Mono）、细线表格、印刷裁切标记；深色数据台只给原始日志与向量；无圆角卡片堆叠、无渐变文字、无玻璃拟态。

STORY: 读者看到一个请求快照如何被拆成消息、挂回人 / 仓库 / 分支、翻成动作标签、匹配成语义标签、排成顺序数组，最后只到证据支持到的候选 L2；同时知道标签库只是索引，不是等级证据。

FIRST VIEWPORT: 独立首页铺满视口，不显示顶栏与页脚进度。左侧两行超大标题「从日志，到等级」、红色短线、副标题与「开始」主按钮；右侧是三章导航，大字号标签配 01 / 02 / 03 序号（评估过程 / 评估标准 / 标签库构建），以竖线与左侧标题对位。右上角悬浮 M 目录 / F 全屏两个控件，横排、无横线；不出现页码或流程壳层。

FORM: 继承既有《AI 研发工程师五级评估方案》的纸本编辑世界（用户指定参考图与旧站令牌）；用户在 Q11 A 已明确指定视觉世界，按 brief-pinned 路线没有掷 concept-seed（no roll），因此不记录 seed reference。这里不是“roll 不可用”，而是“roll 未运行”。

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
