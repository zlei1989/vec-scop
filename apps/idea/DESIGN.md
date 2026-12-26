---
name: "从日志，到等级"
description: "纸本工作底稿 / 证据标本页 — 把一次真实调用的证据链拆成可点击的分步图版。"
colors:
  paper: "#fbf8f3"
  paper-deep: "#f3ebe0"
  paper-light: "#fffdfb"
  ink: "#171614"
  ink-2: "#2a2520"
  muted: "#6e6257"
  muted-2: "#7b6a5c"
  rule: "#e6dcd0"
  rule-strong: "#d3c3b3"
  red: "#c73525"
  red-deep: "#a92a1e"
  red-soft: "#d95b49"
  red-on-dark: "#e66c5b"
  ochre: "#b07a37"
  slate: "#5c6f84"
  teal: "#3f7768"
  olive: "#6f7a43"
  plum: "#7b5b79"
  ruby: "#8d3a2b"
  umber: "#8a6a4f"
  pink: "#fbe9e5"
  pink-deep: "#f5d5cf"
  cream: "#f1e7da"
  cream-2: "#f8f2ea"
  dark: "#171614"
  cream-on-dark: "#f7f1e7"
  cream-on-dark-soft: "#eadfce"
  cream-dim-on-dark: "#cdbfaf"
  muted-on-dark: "#9d8d7d"
  rule-on-dark: "rgba(247, 241, 231, 0.16)"
typography:
  display:
    fontFamily: '"Noto Sans SC Variable", "Noto Sans SC", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif'
    fontSize: "clamp(58px, 6.9vw, 96px)"
    fontWeight: 700
    lineHeight: 0.99
    letterSpacing: "-0.04em"
  headline:
    fontFamily: '"Noto Sans SC Variable", "Noto Sans SC", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif'
    fontSize: "clamp(32px, 3.55vw, 50px)"
    fontWeight: 700
    lineHeight: 1.09
    letterSpacing: "-0.04em"
  title:
    fontFamily: '"Noto Sans SC Variable", "Noto Sans SC", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif'
    fontSize: "clamp(22px, 2.2vw, 30px)"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "-0.03em"
  body:
    fontFamily: '"Noto Sans SC Variable", "Noto Sans SC", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif'
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.68
  action:
    fontFamily: '"Noto Sans SC Variable", "Noto Sans SC", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif'
    fontSize: "13px"
    fontWeight: 600
    lineHeight: 1
    letterSpacing: "0.01em"
  label:
    fontFamily: '"JetBrains Mono Variable", "SFMono-Regular", "SF Mono", Menlo, Consolas, "Liberation Mono", monospace'
    fontSize: "9.5px"
    fontWeight: 500
    lineHeight: 1.4
    letterSpacing: "0.04em"
  code:
    fontFamily: '"JetBrains Mono Variable", "SFMono-Regular", "SF Mono", Menlo, Consolas, "Liberation Mono", monospace'
    fontSize: "10.5px"
    fontWeight: 400
    lineHeight: 1.72
  numeral:
    fontFamily: '"Manrope Variable", "Avenir Next", "Helvetica Neue", Arial, sans-serif'
    fontSize: "19px"
    fontWeight: 600
    lineHeight: 1
    letterSpacing: "0.02em"
rounded:
  square: "0px"
  kbd: "3px"
  pill: "999px"
spacing:
  topbar-h: "64px"
  footer-h: "56px"
  page-max: "1240px"
  gutter: "clamp(20px, 4.6vw, 58px)"
  stage-pad-top: "clamp(24px, 4.4vh, 42px)"
  stage-pad-bottom: "clamp(20px, 3.6vh, 34px)"
  scene-gap: "clamp(18px, 2.4vh, 26px)"
components:
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.cream-on-dark}"
    typography: "{typography.action}"
    rounded: "{rounded.pill}"
    height: "42px"
    padding: "0 22px"
  button-primary-hover:
    backgroundColor: "{colors.red}"
    textColor: "{colors.cream-on-dark}"
    rounded: "{rounded.pill}"
    height: "42px"
    padding: "0 22px"
  button-nav:
    backgroundColor: "{colors.paper-light}"
    textColor: "{colors.muted}"
    rounded: "{rounded.pill}"
    height: "34px"
    padding: "0 16px"
  button-nav-next:
    backgroundColor: "{colors.paper-light}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    height: "34px"
    padding: "0 16px"
  button-nav-next-hover:
    backgroundColor: "{colors.red}"
    textColor: "{colors.paper-light}"
    rounded: "{rounded.pill}"
    height: "34px"
    padding: "0 16px"
  library-switch:
    backgroundColor: "transparent"
    textColor: "{colors.muted}"
    rounded: "{rounded.square}"
    padding: "7px 10px"
  library-switch-active:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.cream-on-dark}"
    rounded: "{rounded.square}"
    padding: "7px 10px"
  provenance-chip:
    backgroundColor: "{colors.pink}"
    textColor: "{colors.red}"
    rounded: "{rounded.square}"
    padding: "2px 7px"
  plate-dark:
    backgroundColor: "{colors.dark}"
    textColor: "{colors.cream-on-dark}"
    rounded: "{rounded.square}"
    padding: "14px 16px 16px"
  event-card:
    backgroundColor: "{colors.paper-light}"
    textColor: "{colors.ink}"
    rounded: "{rounded.square}"
    padding: "16px 18px 14px"
  stamp:
    backgroundColor: "{colors.pink}"
    textColor: "{colors.red}"
    rounded: "{rounded.square}"
    padding: "8px 14px"
  stamp-label:
    backgroundColor: "{colors.pink}"
    textColor: "{colors.red}"
    rounded: "{rounded.square}"
    padding: "4px 8px"
  result-slab:
    backgroundColor: "{colors.pink}"
    textColor: "{colors.ink}"
    rounded: "{rounded.square}"
    padding: "17px 21px 15px"
  method-panel:
    backgroundColor: "{colors.cream}"
    textColor: "{colors.ink}"
    rounded: "{rounded.square}"
    padding: "16px 18px 14px"
---

# Design System: 从日志，到等级

## Overview

**Creative North Star: "纸本工作底稿 / 证据标本页"**

这是一套把内部方法讲解当作纸本工作底稿的视觉世界：一次真实调用的证据链被拆成可点击的分幕标本页。纸白是地面，墨是文字与规则，信号红只在事实发生转折、动作出现或结论落定时出现。每一幕只推进一次转换；读者看到的是一张排好的图版，不是仪表盘、卡片墙或营销落地页。

版式以中文大标题和细线表格建立层级。数据有自己的声部：Manrope 承担数字与拉丁字母，JetBrains Mono 承担日志、代码、计数与说明标签，Noto Sans SC 承担中文标题、正文和界面。图版四角有裁切标记；深色只留给原始日志、代码与向量渲染；结论与方法分别坐在结果粉纸和奶油纸上，像盖章的标本签。

系统明确拒绝装饰性眉题、圆角卡片堆叠、渐变文字、玻璃拟态和零偏移光晕。材质只有两种：纸面和一块会被抬起的深色数据台。键盘焦点、减少动态的终态、漫游焦点读数和自定义细红滚动条是这个世界的一部分，不是附加项。

**Key Characteristics:**
- 纸本工作底稿：纸白为地，墨为字与规则，信号红只标转折、动作与结论；红色是证据，不是装饰。
- 版式先于信息密度：大号中文标题、宽留白、1px 细线、左右对照，以及四角裁切的图版。
- 深色是材料而非主题：只有原始日志、代码与向量渲染使用深色图版；结论与方法坐在纸面上。
- 方形是默认形：图版与页内动作 0px 直角，往返导航为药丸，数据点为圆形。
- 数据有声部：Noto Sans SC 讲中文，Manrope 报数字与拉丁，JetBrains Mono 记录日志、代码与计数。
- 运动解释因果：UMAP 先塌缩、再飞行、后盖章；减少动态时直接给终态。
- 明确拒绝：装饰性眉题、圆角卡片墙、渐变文字、玻璃拟态、彩色侧条。
- 无障碍是系统的一部分：焦点环、漫游焦点与方向键读数、减少动态终态、细红滚动条、红底选区、表格数字。

## Colors

调色板是一张暖纸上的少量油墨：纸与墨负责结构，信号红负责转折，赭、青灰、青、橄榄、紫、红褐和棕只负责证据与数据编码。

### Primary
- **Signal Red** (#c73525, `colors.red`): 事实的转折、动作与结论。它出现在人类输入标记、当前流程下划线、当前步骤、候选与印章、封面第二行结论字上，也用于承担来源/身份说明的小图版标签。
- **Pressed Red** (#a92a1e, `colors.red-deep`): 结果动作按钮的 hover 底色；不要把红色压得更暗来当普通阴影。
- **Soft Red** (#d95b49, `colors.red-soft`): 滚动条滑块的 hover 色，只在细小反馈里出现。
- **Dark-Plate Red** (#e66c5b, `colors.red-on-dark`): 深色图版里的信号红，对应 `red` 在暗底上的可读版本；用于深色图版标签、深色代码里的数字/原子。

### Secondary
这些是证据与标签库的数据色，不是界面强调色。它们标注「谁/哪类证据/哪个簇」，从不决定按钮、导航或焦点。
- **Tool Ochre** (#b07a37, `colors.ochre`): 模型输出与工具证据。事件卡的模型版本用赭色点，工具/执行类证据用赭色标记；它也作为图版和标签库中的一类数据色出现。
- **Inferred Slate** (#5c6f84, `colors.slate`): 推断证据与一类工具动作；当证据来自推断而非直接观测时，用这个灰蓝。
- **Data Teal** (#3f7768, `colors.teal`), **Data Olive** (#6f7a43, `colors.olive`), **Data Plum** (#7b5b79, `colors.plum`), **Data Ruby** (#8d3a2b, `colors.ruby`), **Data Umber** (#8a6a4f, `colors.umber`): 标签库的簇色与图例色，落在点、簇凸包、簇 chip 和标签上。它们不进入壳层 chrome。

### Neutral
- **Paper** (#fbf8f3, `colors.paper`): 全站地面。body 与 overlay 在纸白上叠两处极淡的信号红径向晕染（约 6.5%/3.2% 与 6%/2.8% 透明度），模拟纸张扫描后的暖意；这是唯一的渐变表面，不要叠加更多渐变。
- **Deep Paper** (#f3ebe0, `colors.paper-deep`) 与 **Plate Paper** (#fffdfb, `colors.paper-light`): 纸的受压面与图版/卡片面。白纸不是纯白，图版面比地面略亮。
- **Ink** (#171614, `colors.ink`) 与 **Soft Ink** (#2a2520, `colors.ink-2`): 正文墨与导语/次墨。正文墨在纸面上保持近黑，不用纯黑。
- **Muted Ink** (#6e6257, `colors.muted`) 与 **Quiet Ink** (#7b6a5c, `colors.muted-2`): 说明文字与元数据；元数据比正文退后半档，但仍可在纸面上读清。
- **Hairline** (#e6dcd0, `colors.rule`) 与 **Strong Hairline** (#d3c3b3, `colors.rule-strong`): 1px 结构线、图版边框、裁切标记和分隔。需要强调边界时才用 strong hairline。
- **Result Pink** (#fbe9e5, `colors.pink`; 边 **Pink Deep** #f5d5cf, `colors.pink-deep`): 结论纸（结果 L2 图版）、匹配标签和当前导航项的底。粉色是纸，不是警示色。
- **Method Cream** (#f1e7da, `colors.cream`) 与 **Library Cream** (#f8f2ea, `colors.cream-2`): 方法解释面板与标签库连接带的纸色；表格头和悬停行也用这种更淡的奶油纸。

### Dark Surfaces
- **Dark Plate** (#171614, `colors.dark`): 与正文墨同值但不同角色。它只作为原始日志、代码与向量图版的底，并带一块软偏移投影；不要把普通内容卡或整页换成深色。
- **Cream on Dark** (#f7f1e7, `colors.cream-on-dark`) 与 **Code Cream** (#eadfce, `colors.cream-on-dark-soft`): 深色图版里的标题/正文与代码正文。**Dim Cream** (#cdbfaf, `colors.cream-dim-on-dark`) 用于比正文更安静的数值，**Muted on Dark** (#9d8d7d, `colors.muted-on-dark`) 用于标签与行号，**Hairline on Dark** (`rgba(247, 241, 231, 0.16)`, `colors.rule-on-dark`) 用于深色图版的内部分隔。

### Named Rules
**The Signal Rule.** 信号红只标记事实的转折、动作与结论：人类输入、当前步骤、开始/下一步、判定与印章、承担来源/身份说明的小图版标签，以及独立首页的章节序号与悬停章节。它不做大面积装饰底色；出现红色，读者应能指出它标记的是变化、决定，还是一条真实证据的身份。

**The Dark Plate Rule.** 深色只用于原始日志、代码与向量渲染。结果、方法解释和流程连接留在纸上（pink、cream、cream-2）；不要把整套页面或普通内容卡换成深色主题。

**The Data Ink Rule.** 赭、青灰、青、橄榄、紫、红褐、棕是证据与标签库的数据色，只用于点、簇、图例和数据标签等编码；它们不是按钮、导航或页面的强调色。

## Typography

**Display Font:** Noto Sans SC Variable（自托管 `@fontsource-variable/noto-sans-sc`；回退 Noto Sans SC / PingFang SC / Hiragino Sans GB / Microsoft YaHei / sans-serif）
**Body Font:** Noto Sans SC Variable（同上）
**Numeric / Latin Font:** Manrope Variable（自托管 `@fontsource-variable/manrope`；回退 Avenir Next / Helvetica Neue / Arial / sans-serif）
**Label / Mono Font:** JetBrains Mono Variable（自托管 `@fontsource-variable/jetbrains-mono`；回退 SFMono-Regular / SF Mono / Menlo / Consolas / Liberation Mono / monospace）

**Character:** 中文标题字距极紧、行高接近 1，像编辑排版；Manrope 给数字和拉丁字母一点几何测距感；JetBrains Mono 把日志、计数和代码写成标本签。三套声部都自托管，不依赖机器上恰好装好的 Avenir Next、PingFang SC 或 SF Mono；那些只作为回退。

### Hierarchy
- **Display** (700, clamp(58px, 6.9vw, 96px), line-height 0.99): 封面两行主标题；第二行（结论行）用 Signal Red。字距 -0.04em，中文不拉开。
- **Headline** (700, clamp(32px, 3.55vw, 50px), line-height 1.09): 每一幕的问题式标题。大场景用 clamp(40px, 4.7vw, 66px)；overlay 标题用 clamp(36px, 4.3vw, 60px)/1.03；640px 以下场景标题 clamp(28px, 8vw, 38px)。
- **Title** (600, clamp(22px, 2.2vw, 30px), line-height 1.2): 结果名称、图版标题一类的短标题；字距 -0.03em。面板级小标题统一为 15px / 600 / -0.015em / 1.35；从属分组标题（如 `lib-plot-title`、`shape-ribbon-title`）为 13px / 600；图版与字段标签仍用 9.5–10px 等宽。
- **Body** (400, 16px, line-height 1.68): 页面正文。场景标题与导语（`.scene-title` / `.scene-lede`，标准章、总览、标签库各幕一致）撑满 scene 宽度，不设 28ch / 74ch / 76ch 一类的行长上限；封面副标题与目录 overlay 副标题同样不设上限，长句只在视口边缘自然换行。场景导语为 clamp(15px, 1.25vw, 18px) / 1.65，并用 `text-wrap: balance` 均衡两行；导语里的关键短语用 `.em`（墨色、600）强调，不用下划线、底色或第二套字体。L1–L5 的一句话导语放大到 clamp(18px, 1.5vw, 22px) / 500，作为章节副题而非普通说明。事件正文是 14–16px、500、1.7。
- **Action / UI Labels** (600, 13px, line-height 1): 按钮和操作标签，字距 0.01em；场景里的说明标签多在 9–13px 之间，权重 600，但从不加装饰性眉题。
- **Data Label** (500, 9.5px, line-height 1.4, letter-spacing 0.04em): 图版标签、来源、计数和字段说明；实际跨度 8.5–10.5px，图版标签的字距可到 0.08em。数字与 `.mono` 一律表格数字。
- **Code** (400, 10.5px, line-height 1.72): 原始日志与代码块；行号 9px、透明度 0.55，行号列宽 18px，等宽且保持 pre 空白。
- **Numeral** (600, 19px, line-height 1, letter-spacing 0.02em): 页码（Manrope）、步骤序号（17–18px）和结果等级字母（clamp(80px, 8vw, 96px)/0.8）。数字是声部，不是装饰。

### Named Rules
**The Measure Rule.** 场景标题与副标题不设行长上限，撑满可用 scene 宽度；长句只在视口边缘自然换行，导语可用 `text-wrap: balance` 调整断行，但不得收窄容器。方法说明、图注等面板正文仍按各自版式控制行长。

**The Data Voice Rule.** 中文标题、正文和控件用 Noto Sans SC；页码、序号、L2 字母等数字与拉丁声部用 Manrope；日志、代码、计数、字段和数据标签用 JetBrains Mono，并保持表格数字。三套声部不互相替代。

**The No Kicker Rule.** 标题之上不放装饰性眉题；小标签只在图版头、字段旁、结论和导航里承担真实信息。

## Layout

流程内页是一个固定壳层的演示页，不是可滚动的长文档。应用高度 100dvh：顶栏 64px、舞台弹性吃满、页脚 56px；主壳层里舞台是唯一滚动容器（全屏浮层另有自己的滚动容器），且桌面场景应尽量不滚动。独立首页 `/`（站点根路径，无 hash）例外：不渲染顶栏与页脚，占满视口，右上角只悬浮目录与全屏工具。页宽上限 1240px，左右留白 `clamp(20px, 4.6vw, 58px)`；舞台上下留白分别为 `clamp(24px, 4.4vh, 42px)` 和 `clamp(20px, 3.6vh, 34px)`。场景之间的纵向节奏是 `clamp(18px, 2.4vh, 26px)`。

内容的默认构图是「左叙事、右证据」：独立首页是两列扉页（左侧两行大标题、副标题与开始按钮；右侧三章导航，与标题顶部对位并拉伸到同一底线）；结果页是 0.96fr / 1.04fr；标签库密度页是 1.08fr / 0.92fr；UMAP 让图版列保持 320–430px。场景头部在标题与辅助说明之间留 34px 间距。不要把这些对照改成卡片墙。

流程内页的页脚只占一行、56px 高：左侧页码 `01 / 15` 或 `02 / 07` 用 Manrope 与表格数字，紧接按幕数切成一段段 3px 细条的进度（已过为 strong hairline，当前为 Signal Red，未来为 hairline），右侧是重播与上/下一步；首页没有页脚，也没有进度条。窄屏下场景网格先塌成一列（约 1024px 以下），再逐步隐藏快捷键文字（820px），最后在 640px 以下缩到 58px 顶栏、52px 页脚和 32px 导航按钮。内页顶栏左侧为页面菜单（首页 / 评估过程 / 评估标准 / 标签库构建），右侧是 `M` / `F` 快捷键；粗指针设备把键帽换成文字标签。

短屏笔记本（宽 ≥1100px 且高 ≤860px）启用 compact 覆盖：顶栏 56px、页脚 52px、舞台上下 18/16px、场景间距 14px、场景标题 clamp(32px, 3.1vw, 42px)、大场景标题 clamp(40px, 3.9vw, 54px)、导语 14px/1.62。它保持「一步一屏」，不是把内容缩小到看不清。

### Named Rules
**The Single-Screen Step Rule.** 目标是在 1440×900 下一次点击只推进一步，一幕在舞台内完整呈现；顶栏与页脚固定，只有舞台在必要时滚动。短屏笔记本用 compact 覆盖保持这一幕；较窄视口（≤1024px）才允许网格塌成单列并让舞台滚动，移动端进一步纵向堆叠。当前 1440×900 与 1280×800 下全部 31 幕都在舞台内完整呈现；1024px 及以下才允许网格单列与舞台滚动。

**The Natural Height Rule.** 每一幕按内容的自然高度排版，用纸面留白而不是拉伸组件来承接舞台余量：不给行、卡片、表格或图版加 flex-grow，不用 `margin-top: auto` 把正文撑开或把脚注钉到舞台底部，也不为填满一屏而放大字号、行高或内边距。舞台剩余的留白是版式的一部分，不是待填的空位；只有窄屏滚动时内容才自然延长。脚注跟在内容之后，不参与撑高。

## Elevation & Depth

纸面是平的。系统只有一块真实的投影：`--shadow-plate: 0 26px 50px -34px rgba(23, 22, 20, 0.45), 0 2px 0 rgba(23, 22, 20, 0.04)`，它只落在深色数据图版和向量图版上，让「标本台」从纸面上稍微抬起。纸面卡片、结果粉色块、方法奶油面板和标签库纸带都不加阴影，只靠 1px 边框、纸色差和留白分层；深色图版内部再缩进 6px 叠一条 `rgba(247, 241, 231, 0.06)` 的细内框，像装裱的内衬。

纸面与深色之间没有中间层：不要用零偏移光晕、玻璃模糊、内阴影或第二层阴影模拟空间。纸上的深浅只能来自纸色（paper / paper-light / cream / cream-2 / pink）和细线。

### Shadow Vocabulary
- **Plate lift** (`box-shadow: 0 26px 50px -34px rgba(23, 22, 20, 0.45), 0 2px 0 rgba(23, 22, 20, 0.04)`): 只用于深色数据/向量图版。

### Named Rules
**The Soft Plate Rule.** 纸面平；唯一阴影是 `--shadow-plate`，并且只落在深色数据图版与向量图版上。不要零偏移光晕、玻璃或悬浮阴影。

## Shapes

形是方的。图版、事件卡、结果块、方法面板、表格、chip、字段和页内动作都是 0px 直角；没有圆角卡片堆叠。往返控制是例外：开始、上一步/下一步、关闭与 overlay 关闭是 999px 药丸；数据点、图例点和簇点是 50% 圆；KBD 键帽是 3px 小圆角，滚动条滑块也是 999px。方与圆之间的分工稳定：内容用方，往返用圆，数据用点。

结构线是 1px hairline；只有封面标题下的 92×4px 信号红短线、当前标签下 2px 红线和页脚 3px 进度条比它粗。独立图版以四枚 9×9px、离角 7px 的裁切标记装裱，标记用 strong hairline 的 1px 边；深色图版再加内缩 6px 的细内框。嵌在动作链中的图版可以关闭裁切标记，避免与转换箭头碰撞。

### Named Rules
**The Square Plate Rule.** 图版、卡片、表格、标签、结果块和页内动作都是直角（0px）；只有往返控制（开始、上一步/下一步、关闭）是 999px 药丸，数据点与图例点是 50% 圆。

**The Crop-Mark Rule.** 独立图版默认以四枚 9×9px、离角 7px 的裁切标记装裱，深色图版再加一条内缩 6px 的细内框；嵌在动作链中的图版可隐藏裁切标记。

## Components

### Buttons
- **Shape:** 入口与壳层控制是药丸；页内结果动作是直角。主要动作按钮文字 600、字号 12–14px、行高 1；目录/全屏与关闭这类小图标按钮是 11px。
- **Primary (entry):** `.btn-primary` 是高 42px、左右 22px 的墨色药丸（13px/600），hover 整个换成 Signal Red；active 只下沉 1px。封面的「开始」覆盖为 46px、左右 26px、14px 字。
- **Primary (result):** 结果页的「看标签库怎么建」是直角 Signal Red 块（min-height 41px、左右 19px、12px 字），hover 转 pressed red，箭头右移 3px。
- **Secondary / tertiary:** 页脚导航是纸白底、strong hairline 边的药丸，hover 只把边和字变红；结果页的次级动作是直角 1px 描边（min-height 38px），三级动作是 1px 下划线文字链。导航禁用态是 opacity 0.38、透明底。
- **Focus:** 所有按钮与链接用 `outline: 2px solid var(--red)`，按钮/链接偏移 3px，其他元素偏移 4px；hover 不做亮度/阴影变化。

### Chips / Markers
- **Library switch:** `正在建` 标签（10px、muted-2）后接两个直角分段按钮，共用一条边框，后一个去掉左边框；未选是透明底、muted 字，选中是墨底、cream 字；计数用 9px 等宽、透明度 0.62。整个控件用于标签库栏。
- **Provenance chip:** `示意语料` 是粉底、`pink-deep` 边、Signal Red 的 8.5px 等宽小方块；`LLM 命名直接入库 · 未人工复核` 是透明底、1px 红边的 9px 警示条。它们只写证据边界，不做装饰 Badge。
- **Event label:** 匹配标签用事件自己的 accent 色作 1px 边和文字，粉纸作底；模型事件改用奶油纸底、赭色 accent。待匹配标签是虚线边、Quiet Ink 字。结果页的注意事项是 9.5px、hairline 边的小方块。
- **Cluster chip:** 标签库簇选择器是直角、hairline 边，选中变红边加粉底；点色来自标签库数据，不来自界面强调色。

### Cards & Plates
- **Paper plate:** 1px strong hairline 边、Plate Paper 底、14/16/16px 内边距；头部是红色 9.5px 等宽标签 + Quiet Ink 9px 说明，下面 1px 分隔；默认带裁切标记。它承载表格、树、时间线等纸面证据。
- **Dark data plate:** 墨底、墨边、Code Cream 代码、深色图版红标签，带 Plate lift 投影与 6px 内缩细内框；用于 `原始调用` 的参数和真实字段摘录。深色只在这里，以及向量图版。
- **Event card:** 纸白底、1px hairline 边、16/18/14px 内边距；头部是 7px 方形 accent + 11px 类型名 + 9px 等宽来源；正文 14–16px/500/1.7、最多 5 行（紧版 3 行、13.5px）；脚部是 9.5px 字数和标签。模型事件把 accent 换成赭色。
- **Result slab:** 结论是粉纸而非深色：1px `pink-deep` 边、17/21/15px 内边距、右上角 `候选` 红章、80–96px Manrope `L2`、22–30px/600 名称、证据行里用等宽强调原始计数。所有数字都来自可复核的计数，不是装饰。
- **Method panel:** HDBSCAN 这类方法解释用 Method Cream、strong hairline 边、16/18/14px 内边距；标题是 Manrope 36–56px/0.95，事实表用等宽 10px，条目是 4px 红色小方点。方法永远坐在纸上，不抢深色数据台的材质。
- **Overview library band:** 总览里的标签库连接带：cream-2 纸带、strong hairline 边；左侧是红色等宽 `另一条流水线` 小标与 24–30px `标签库构建` 标题，后接 `人类 118 · 模型 78 · 示意语料` 与 `看这条流水线` 链接；下方六格直角步骤按钮（抽取输入 / Qwen3 向量 / UMAP / HDBSCAN / LLM 命名 / 入库）直达标签库各幕。它是通往另一条流水线的连接带，不是大卡片；hover 只换纸色或字色，不投影、不渐变。
- **Scene footnote:** 每幕的内容之后可跟一条证据边界脚注（`.scene-footnote`）：5px Signal Red 小方块 + 9.5px JetBrains Mono / 1.6，颜色为 Muted Ink；它自然排在正文之后，不钉到舞台底部，不做浮层，也不重复告示。用来写口径、样本范围、示意值与演示规则的边界；页面的固定页脚只承担页码、进度与翻步。

### Assessment-standard chapter pages
- **Shape:** 第 1 章是「四个位置 + 五级评分表 + 定级规则」的表格页；L1–L5 每级一页，页头是一句话与粉纸过关线，正文按接到任务 / 工具要会 / 模型日志三栏排开，页底是奶油纸评分要点 + 下一级过渡；附录是一页双栏参考资料。全部用现有信号红、细线、纸色和字号声部，不引入圆角或新的视觉语言。
- **Step rail:** 接到任务栏是唯一的页内卡片组：32px 直角 Signal Red 数字节点用 1px 红线逐个相连，每个节点右侧是一张纸白底、1px 细边的直角纸卡，顶部用 2px 红线标记点亮。进场或重播时按 160ms 节拍逐项点亮——节点填红、卡片短暂粉纸闪光、顶线从左向右扫满、连接线向下延伸；结束时停在全部点亮的静态终态。减少动态时直接呈现该终态。
- **Why:** 把一份长标准变成可投屏的 7 个章节页；每页只做一个等级或一个判定主题，下一页由页脚翻幕。

### Navigation
- **Topbar:** 仅流程内页使用；64px 高、纸白底、1px hairline 底边。左侧为页面菜单（首页 / 评估过程 / 评估标准 / 标签库构建），菜单项占满顶栏，当前流程项用 2px 红下划线；首页不是评估过程的一页，评估过程从总览开始；右侧 `M` / `F` 键帽 21px、文字 11px。820px 以下隐藏键帽文字，640px 以下顶栏 58px。
- **Footer:** 仅流程内页使用；56px 高、1px hairline 顶边；单行：左侧 Manrope 页码，紧接按幕数分段的 3px 进度细条，右侧重播和上/下一步药丸。上一步/下一步最小高度 34px（640px 以下 32px、只剩箭头），next 变体用墨边墨字、hover 填红。
- **Directory overlay:** 固定纸白 overlay，标题 36–60px、1.03 行高；目录章节 6 列（1120px 下 3 列、640px 下 2 列）。关闭按钮是纸白药丸，Esc 与 M 键在说明里用 KBD 标出。
- **Independent home:** 首页是独立页面，不计入评估过程的页码（评估过程从总览开始）；无顶栏、无页脚、无进度。左侧两行大标题 + 红色短线 + 副标题 + 「开始」主 CTA；右侧三章导航是 01 评估过程 / 02 评估标准 / 03 标签库构建，大字号 Noto 标签 + Manrope 红序号，左缘 1px 竖线、章间 1px 横线，整体拉伸到与标题区同一底线；悬停/聚焦时标签与箭头转红。右上角横排悬浮 `M 目录` / `F 全屏` 键帽按钮，不在任何横线栏内；每个按钮保持 44px 命中高度。≤960px 时导航落到标题下方，页面允许纵向滚动。

### Signature Components
**UMAP journey.** 1024 维栅格先塌缩成一个点（1.35s），点沿近路飞到选中位置（0.8s），最后才盖上 Signal Red 的标签章（11px、700、-1°）。三个阶段在 1.25s / 1.55s / 2.35s 附近交接；章是结论的一部分，不是入场装饰。
**Library scatter.** 散点是可交互 SVG：普通点用 Soft Ink、0.58 不透明度，core 更实；噪声是空心细圈；分簇时点、凸包和标签用标签库数据色。Tab 进入，方向键在点间移动，Enter/Space 固定读数，底部 `aria-live` 横条读出原文。选中标签变红。
**Red stamps.** 同一个直角红章有三种字号：11px 的落点标签、9.5px 的「候选」结果章、26px 的匹配章；都是粉底、1px 红边、红字。26px 版旋转 -1° 并以 0.6s 的 `stamp-in` 落定；减少动态时直接停在终态。

### Interaction & Accessibility
- **Focus:** `:focus-visible` 是 2px Signal Red 轮廓，按钮/链接偏移 3px，其余 4px；深色代码块用 red-on-dark 版本；SVG 数据点用红色描边而不是外框。
- **Targets:** 顶栏流程导航占满 64px 顶栏；独立首页的开始按钮 46px。页脚药丸实际是 34px（640px 以下 32px），顶栏快捷键 21px；44px 是触摸目标基线，这些较小控件需要扩大命中区而不改变视觉药丸尺寸。
- **Keyboard:** 流程内页用左右方向键翻幕、R 重播；独立首页只响应 M 目录 / F 全屏（以及 Esc 关闭浮层），不把首页当翻幕步骤。
- **Reduced motion:** 所有 CSS 动画/过渡降到 0.001ms；Motion 设 `reducedMotion="user"`；UMAP 直接呈现落点与标签，VectorGrid 直接画完整栅格，散点不播 pop、不播循环点环；标准等级页的步骤条卡片直接呈现全部点亮终态。终态必须与正常播放相同。
- **Scroll / selection:** 根元素的滚动条是 thin、Signal Red 滑块 / Deep Paper 轨道；WebKit 8px 滑块用 strong hairline，hover 用 soft red；`::selection` 是 Signal Red 底、Plate Paper 字。
- **Numbers:** `.mono` 与页码使用 `font-variant-numeric: tabular-nums`；计数、来源和坐标不跳宽。

### Named Rules
**The Landing Rule.** UMAP 的栅格先塌缩成点，点再落到选中位置，最后才盖上红色标签；这个顺序就是解释。不要把标签先于落点出现，也不要把它当作无限循环的装饰。

**The Reduced-Motion End State Rule.** 开启 `prefers-reduced-motion` 时，直接呈现落点与标签、散点和静态图；不播放塌缩、飞行、盖章与循环点环，但终态必须与正常播放相同。

## Do's and Don'ts

### Do:
- **Do** 从纸面出发，把 Signal Red 限制在转折、当前状态、动作、结论/印章与承担来源/身份说明的小图版标签上；不要把它变成大面积装饰底色。
- **Do** 把深色图版留给原始日志、代码和向量渲染；结果、方法、流程连接留在纸上。
- **Do** 通过字体 token 使用三套自托管声部：Noto Sans SC 讲中文，Manrope 报数字与拉丁，JetBrains Mono 记日志、代码、计数。
- **Do** 让所有场景标题与副标题撑满场景宽度，不设 28ch / 74ch / 76ch 等宽度上限；长句由视口自然决定是否换行。
- **Do** 用 1px 细线和方形图版组织页面；999px 只给往返控制，50% 只给数据点和图例点。
- **Do** 按内容自然高度排版，把舞台底部留给纸面；脚注跟在内容之后，只有窄屏滚动才让内容继续延长。
- **Do** 只给深色数据/向量图版使用 `--shadow-plate`；其他表面保持平的。
- **Do** 保留无障碍基线：焦点环、标签库的漫游焦点和方向键读数、减少动态的终态、细红滚动条、红底选区、表格数字和 44px 命中区（顶栏 64px、入口 CTA 46px；小控件扩大命中区）。
- **Do** 在 1440×900 下保持一步一屏；短屏笔记本用 compact 覆盖，而不是缩小整页。评估标准也遵循一页一章：评分标准 + L1–L5 + 附录共 7 页。
- **Do** 在新表面引入示意数字时，用粉色证据 chip、图版标签或页脚提示标出「示意语料 / 真实结构 / 演示规则」，不让示意数字看起来像日志事实。

### Don't:
- **Don't** 做圆角卡片墙或把浮起卡片排成仪表盘；用细线、分栏和图版组织内容。
- **Don't** 加装饰性眉题、渐变文字、玻璃/backdrop blur、零偏移光晕阴影或彩色侧条。
- **Don't** 把深色用作普通内容、结果、方法或整页主题。
- **Don't** 把标签库数据色（赭、青灰、青、橄榄、紫、红褐、棕）拿去做按钮、导航、焦点或页面强调色。
- **Don't** 依赖机器上安装的 Avenir Next、PingFang SC 或 SF Mono 作为主字体；它们只是回退。
- **Don't** 让 UMAP 的塌缩/盖章变成循环装饰；它只解释一个点的落点。
- **Don't** 给标题或副标题重新加 `max-width`；旧的 28ch / 74ch / 76ch / 44.4em 例外已废止。
- **Don't** 用 flex-grow、整行撑高、`margin-top: auto` 或放大内边距把卡片、表格、行和脚注拉开，来假装一屏已经排满。
- **Don't** 用通用圆角 Badge 取代红章、证据 chip 或方框标签。
- **Don't** 去掉焦点轮廓，或给减少动态模式一个不同的最终画面。
