# 技术选型调研：中文分步交互动画网页（React）

> 核实日期：2026-12-26。版本取 npm `latest` dist-tag；许可证、peerDependencies、发布日期取自 npm registry；维护状态取 GitHub 仓库 `pushed_at` 与最近一次 npm 发版。体积为“已发布压缩文件 min + gzip”或官方文档口径，不等同于整站构建结果。本报告只做调研，未安装任何依赖、未改动应用代码。
>
> 视觉参考：[页面风格.png](../页面风格.png)（2234×1314）。

---

## 0. 结论（先看这一段）

**主选栈：**

- **React 19.3.1 + TypeScript 7.1.2 + Vite 8.4.6**
- **动画：Motion 15.0.3**（官方入口包 `motion`，从 `motion/react` 导入；不要直接从 `framer-motion` 导入）
- **可视化：D3 子包 + 自定义 SVG/Canvas**（`d3-scale`、`d3-shape`、`d3-interpolate`、`d3-array`；不引 Recharts/Nivo/Plot/uPlot）
- **样式：Tailwind CSS 4.3.5**，不引 Ant Design / MUI
- **字体：Noto Sans SC + JetBrains Mono**（均 OFL-1.1；自托管、按需子集化）
- **状态：`useReducer`**（5 步线性流程足够；暂不引 Zustand/XState）
- **数据：构建期预计算的每步 JSON，`fetch` 加载；SSE 仅在确需实时流时使用**
- **部署：静态站点；`npm run build && npm run preview` 本地验收**，不能直接双击 `dist/index.html`

**推荐的分步编排（下一/上一页动画）：**

1. 顶层只有一个 `useReducer`：`{ step: number, direction: 1 | -1 }`。
2. 用 `key={sceneId}` 的 `<motion.section>` 作为 `<AnimatePresence mode="wait" custom={direction}>` 的直接子元素。
3. `variants` 用 `custom` 接收方向；内部用 `staggerChildren`/`delayChildren` 组织本步的“出现 → 连线 → 数字 → 判定”节奏。
4. 数字滚动：`useMotionValue`/`useSpring`/`useTransform` 驱动，不用每帧 `setState`；不要依赖付费的 `AnimateNumber`。
5. SVG 描边：`motion.path` 的 `pathLength: 0 → 1`；UMAP 点、标签和连线用普通 React SVG，密度高时换 Canvas。
6. 键盘：`ArrowLeft/ArrowRight`；忽略输入控件和修饰键；步序同步到 `location.hash`。
7. **不要用 ScrollTrigger / scroll-linked 做翻页**：演示是确定性的下一步/上一步，滚动会引入同步、可访问性和截图复现问题。

**付费边界：** 不需要买任何东西。Motion 核心 MIT；Motion+（`AnimateNumber`、`AnimateView`、Motion UI 等）是付费功能，按本方案自写即可。GSAP 3.15.1 现在连原 Club 插件也全部免费（自定义 no-charge 许可，不是 OSI 开源），本项目不主选 GSAP，但可作为备选；GSAP 4 只有 beta，暂不用。

**最大的风险：** Motion 15 是 2026-11 的新 major，仍有 open issue（`LazyMotion` 在 Vite 8/Rolldown 下的拆包问题、首帧动画、AnimatePresence 的退出边缘情况）；不要急着启用 `LazyMotion`，锁 `15.0.3` 并在 Chrome/Firefox 实测。`file://` 下 ES module、fetch、字体都会被浏览器按 CORS 拦截，必须经 HTTP 预览/部署。

---

## 1. 需求拆解与设计约束

### 1.1 交互需求对应的技术选择

| 需求 | 选型含义 |
|---|---|
| 5 步“下一步/上一步” | 需要可确定重放的步进状态；不需要页面路由 |
| 流畅的逐步动画 | 声明式步级转场 + 步内 stagger；不依赖滚动 |
| 数字滚动 | JS 驱动值 + 等宽数字；不自带付费组件 |
| 布局过渡、表头/指示器连续移动 | `layout` / `layoutId`，即可；只用于小范围 DOM |
| SVG path 描边 | Motion `pathLength`，或 CSS `stroke-dasharray` |
| 自定义向量热力条、UMAP、连线、流程节点 | 自绘 SVG/Canvas + D3 比例尺/形状；普通图表库不合适 |
| hover/点击看细节 | React 本地 state + 绝对定位详情层/侧栏；不依赖图表库的 tooltip |
| 键盘左右键翻页 | 全局 keydown 监听，输入控件与修饰键例外；URL hash |
| 视觉参考页 | 高度定制的中文编辑风；不应引入会“压风格”的整套组件库 |

### 1.2 参考页的视觉 token（从截图采样，近似值）

| 元素 | 观测 / 建议 |
|---|---|
| 背景 | `#FFFFFF`；窗口外灰底约 `#ECECEF` |
| 墨色 | 约 `#191B21`，不是纯黑 |
| 朱红强调 | 约 `#D0392A` |
| 浅红高亮底 | 约 `#FBE9E6`；参考页中 L3–L5 行的底色 |
| 表头灰 | 约 `#F6F6F8` |
| 线条 | 1px 细灰线；没有投影、没有渐变 |
| 当前行 | 红色左边线 + 浅红底，传达“位置/等级” |
| 标题 | 中文黑体，重字重，标题中个别短语用朱红 |
| 页眉 | 左上 `01 现状 / 你的 AI 工作方式在哪一层？` 这类面包屑 |
| 页脚 | 左下 `08 / 42` + 42 段进度短划；右下描边胶囊按钮（上一页/下一页） |
| 快捷键 | 参考页右上“M 目录 / N 讲师提示 / F 全屏”；本次硬需求只有左右键，其余可加 |
| 字体观感 | 标题/正文接近 Noto Sans SC / 思源黑体 / PingFang SC；页码与拉丁数字接近等宽字体 |

可将这些值放进 Tailwind v4 的 `@theme` / CSS 变量：`--color-ink`、`--color-accent`、`--color-accent-soft`、`--color-rule`、`--font-cjk`、`--font-mono`。不要用组件库默认的蓝、圆角、阴影和字号层级。

参考页是 16:9 的演示页：建议舞台用固定的 16:9 比例 + `clamp()` 字号；如果整份长稿是 08/42 这类 42 页，页序由“页面清单”驱动，5 个重点逻辑页只是其中 5 个场景。页序（`08 / 42`）和步骤序号（`step 1/5`）应分离，不要硬绑。

### 1.3 页面是“演示”，不是“应用”

- 没有路由、登录、表单、SEO 需求，**不需要 Next.js 的 SSR/RSC**。
- 画面必须可复现：所有日志、分组、向量、UMAP 坐标、相似度、L1–L5 判定都应在构建期预处理。
- 需要分享/刷新后回到当前页：用 `#step=3` 形式的 hash，比 path 路由简单，且静态文件服务器不需要 SPA fallback。
- 需要全屏、目录等快捷键时，按参考页的 `M/N/F` 实现为小功能；不要为此引路由框架。

---

## 2. 主选栈与精确版本（2026-12-26）

| 层 | 包 | 当前版本 | 许可证 | 备注 |
|---|---|---:|---|---|
| 运行时 | `react` / `react-dom` | 19.3.1 | MIT | React 19.3.1 为当前 latest；19.3 于 2026-09-09 发布 |
| 构建 | `vite` | 8.4.6 | MIT | 8.0 于 2026-03-12 发布，Rolldown 单打包器 |
| 构建 | `@vitejs/plugin-react` | 6.4.0 | MIT | peer 要求 `vite ^8`；使用 Oxc，支持 React Compiler 可选接入 |
| 语言 | `typescript` | 7.1.2 | Apache-2.0 | TS 7 是 Go 原生编译器；7.0 于 2026-07-08 发布 |
| 类型 | `@types/react` / `@types/react-dom` | 19.3.4 / 19.3.0 | MIT | 与 React 19.3 对齐 |
| 动画 | `motion` | 15.0.3 | MIT | 15.0.0 于 2026-11-18 发布，15.0.3 为 2026-12-15 补丁 |
| 可视化 | `d3-scale` / `d3-shape` / `d3-interpolate` / `d3-array` | 4.0.3 / 3.2.1 / 3.0.2 / 3.2.5 | ISC | D3 系为模块化 ESM；版本均为 2026-11-03 发布 |
| 类型 | `@types/d3-scale` / `@types/d3-shape` / `@types/d3-interpolate` / `@types/d3-array` | 4.0.9 / 3.2.0 / 3.0.4 / 3.2.2 | MIT | D3 子包自身不带 TS 类型，需要 DefinitelyTyped |
| 样式 | `tailwindcss` / `@tailwindcss/vite` | 4.3.5 / 4.3.5 | MIT | Vite 插件 peer 覆盖 Vite 5.2+、6、7、8 |
| 字体 | `@fontsource-variable/noto-sans-sc` / `@fontsource-variable/jetbrains-mono` | 6.0.0 / 6.0.0 | OFL-1.1 | 自托管；仅用到的字重/字符会进入下载 |
| 可选 | `zustand` | 5.1.1 | MIT | 仅在多个远距离组件共享“当前悬停点/已选样本”时考虑 |
| 可选 | `@base-ui/react`（经 shadcn/ui 拷入） | 1.10.0 | MIT | 需要 Dialog/Popover/Tooltip 等无障碍原语时再加 |

**Node.js**：Vite 8 要求 Node `^20.19.0 || >=22.12.0`；Next 16 要求 `>=20.9`。本项目用 Node 24 LTS（当前环境的 Node 24.x 满足要求）。以上引擎约束来自 npm `engines`。

核心依赖清单（实际安装前再核对一次 npm；不包含可选包）：

```json
{
  "dependencies": {
    "react": "19.3.1",
    "react-dom": "19.3.1",
    "motion": "15.0.3",
    "d3-scale": "4.0.3",
    "d3-shape": "3.2.1",
    "d3-interpolate": "3.0.2",
    "d3-array": "3.2.5",
    "tailwindcss": "4.3.5",
    "@fontsource-variable/noto-sans-sc": "6.0.0",
    "@fontsource-variable/jetbrains-mono": "6.0.0"
  },
  "devDependencies": {
    "vite": "8.4.6",
    "@vitejs/plugin-react": "6.4.0",
    "typescript": "7.1.2",
    "@types/react": "19.3.4",
    "@types/react-dom": "19.3.0",
    "@types/d3-scale": "4.0.9",
    "@types/d3-shape": "3.2.0",
    "@types/d3-interpolate": "3.0.4",
    "@types/d3-array": "3.2.2",
    "@tailwindcss/vite": "4.3.5"
  }
}
```

> Tailwind 4 通过 `@import "tailwindcss"` 与 Vite 插件接入，不需要 `tailwind.config.js`；`shadcn` CLI、Radix、Base UI、Zustand 不在主依赖中。
>
> TS 7.1.2 是当前 latest。如果团队的 ESLint/编辑器类型插件对 TS 7 适配不全，可退回 **TypeScript 5.9.3**（2025-09-30 发布；同一 Apache-2.0 许可），不影响本栈其余选择。

---

## 3. 动画层

### 3.1 候选对比

| 方案 | 主版本 / 许可 | React 19 / Next | 维护（截至 2026-12-26） | 体积（min+gzip，或官方口径） | 关键 API / 组件 | 结论与坑 |
|---|---|---|---|---|---|---|
| **Motion** | 15.0.3 / MIT | peer `react ^18 \|\| ^19`；官方要求 React >=18.2；Next 有官方 Page/App Router 指南，客户端用 `"use client"` 或 `motion/react-client`；Vite 无需配置 | 活跃；15.0.3 于 2026-12-15 发布 | 默认 `motion` 首屏约 **33KB gzip**；`m`+`LazyMotion` 初始约 5KB + `domAnimation` 24KB / `domMax` 38KB；整入口 `import *` 实测约 75.2KB gzip | `<motion.*>`、`<AnimatePresence>`、variants/`custom`、`<LayoutGroup>`、`layoutId`、`useMotionValue`/`useSpring`/`useTransform`/`useAnimate`、`MotionConfig`、`pathLength` | **主选**。见 §3.2。新项目安装 `motion` 并从 `motion/react` 导入；`framer-motion` 仍是它的内部依赖，不要把 npm 安装体量当作浏览器体积。 |
| **GSAP** | 3.15.1 / 自定义 “Standard no charge” 许可（非 OSI 开源）；`@gsap/react` 2.1.2 同许可 | 通过 `@gsap/react` 接入；peer `react >=17`、`gsap ^3.12.5`；Next 需客户端组件；SSR 安全 | 活跃；3.15.1 于 2026-11-04 发布；4.0 仅有 beta（4.0.0-beta.6） | core 73.4KB min / **28.4KB gzip**；DrawSVG 2.2KB、Flip 9.7KB、ScrollTrigger 18.0KB、MotionPath 9.7KB gzip | `gsap.timeline()`、`useGSAP()`、`contextSafe()`、`DrawSVGPlugin`、`Flip`、`SplitText`、`MotionPathPlugin` | **备选**：适合时间线精确编排，尤其可逆播放/scrub。必须做许可证合规确认；默认不主选。严格模式清理是关键坑。 |
| **react-spring** | `@react-spring/web` 10.1.2（meta `react-spring` 10.0.4）/ MIT | peer `react ^16.8 \|\| ^17 \|\| ^18 \|\| ^19`；v10 官方说明“move to React 19”；Next 需客户端组件 | 活跃；web 10.1.2 于 2026-06-24 发布；仓库 2026-12 有提交 | Bundlejs 实测 **25.2KB gzip**（仅 `@react-spring/web`，不含 React 运行时） | `useSpring`、`useSprings`、`useTransition`、`useChain`、`useTrail`、`animated.*` | **备选**：团队已经熟悉时可用；没有 Motion 那样的共享布局/`pathLength` 便利，需要更多手工接线。v10 有 `SpringContext` → `SpringContextProvider` 的破坏性改名。 |
| **@formkit/auto-animate** | 0.11.0 / MIT | 无 React peer 约束；React 适配器 `@formkit/auto-animate/react`；Next 需客户端组件 | 活跃；0.11.0 于 2026-11-23 发布 | 主入口约 **9.7KB gzip**；包体 74KB unpacked | `useAutoAnimate()` | **不用于主动画**：只在 DOM 元素增删/移动时做默认过渡；不能编排分步时间线、数字滚动、SVG 描边。适合列表/菜单/局部显隐。仍是 0.x 版本。 |
| **Theatre.js** | `@theatre/core` 0.7.2 / Apache-2.0；`@theatre/studio` 0.7.2 / **AGPL-3.0-only** | 无 React 19 兼容声明；无 peer 声明；浏览器运行时依赖；Studio 是编辑器 | **停滞**：最后 npm 发版 2024-05-19；仓库最后 push 2024-08-14（141 个 open issue） | core 约 **50KB gzip**；studio 约 **244KB gzip** | core 项目/Sheet、Studio 可视化时间线编辑器 | **不选**：不在 React 19/Next 时代维护；Studio 的 AGPL 对分发不友好；且运行时不需要这种可视化时间线编辑器。社区 fork 有风险，不建议当作主栈。 |
| **Web Animations API / CSS / React 19.3 `<ViewTransition>`** | 浏览器原生 API / 无许可证 | React 19.3 的 `<ViewTransition>` 已稳定（需 `startTransition` / transition types）；CSS/WAAPI 浏览器兼容性需验收 | 浏览器能力持续演进 | **0KB 库** | `element.animate()`、CSS transitions/keyframes、`ViewTransition`、`startViewTransition` | **只做微交互与兜底**：WAAPI/CSS 可处理按钮、简单进出场；React 19.3 的 ViewTransition 可作为整页转场的可选增强。数字滚动、逻辑顺序编排、SVG 路径描边、复杂 stagger 仍不够用。 |
| **ScrollTrigger / scroll-linked（GSAP 或 CSS）** | GSAP 插件 / 自定义许可 | 浏览器事件驱动 | GSAP 活跃 | ScrollTrigger 约 **18KB gzip** | `ScrollTrigger`、`useScroll` | **不推荐**：本页的“下一步/上一步”是状态驱动，不是滚动叙事。滚动会引入同步、无障碍、截图和“上一页”反向动画不可控。 |

**候选来源：** Motion（[安装](https://motion.dev/docs/react-installation)、[体积](https://motion.dev/docs/react-reduce-bundle-size)、[升级](https://motion.dev/docs/react-upgrade-guide)、[npm](https://www.npmjs.com/package/motion/v/15.0.3)）；GSAP（[npm](https://www.npmjs.com/package/gsap/v/3.15.1)、[许可](https://gsap.com/community/standard-license/)、[React](https://gsap.com/resources/React/)）；react-spring（[npm](https://www.npmjs.com/package/@react-spring/web/v/10.1.2)、[文档](https://www.react-spring.dev/docs)）；auto-animate（[npm](https://www.npmjs.com/package/@formkit/auto-animate/v/0.11.0)）；Theatre.js（[core npm](https://www.npmjs.com/package/@theatre/core/v/0.7.2)、[studio npm](https://www.npmjs.com/package/@theatre/studio/v/0.7.2)、[GitHub](https://github.com/theatre-js/theatre)）；React 19.3 ViewTransition（[官方博客](https://react.dev/blog/2026/09/09/react-19-3)）；ScrollTrigger 体积为发布文件测量。

### 3.2 Motion 与 React 19 / Next

**兼容性结论：**

- Motion 15 的 peer 是 `react ^18.0.0 || ^19.0.0`；当前 React 19.3.1 在范围内。官方安装文档写明“只兼容 React 18.2 及以上”。
- Next.js Page Router 和 App Router 都有官方支持：App Router 把文件变成客户端组件（`"use client"`），或从 `motion/react-client` 导入以缩减客户端 JS；Vite 下“无需特殊配置”。
- 当前 15.0.3 的 changelog 已包含多项 React 19 StrictMode / Transition 相关修复（例如 `AnimatePresence mode="wait"` 在 exit 完成于 React transition 时丢失新子节点的问题已在 2026-09-29 的 PR 修复）。
- Motion 15 自身仍较新，**不要把“peer 兼容”理解为“没有边缘 bug”**。建议锁定 15.0.3，配 Chrome + Firefox 的走查和“连点/快速来回”用例。

**Motion+ 与免费 API 的边界：**

- 免费 MIT 核心包括：`motion` 组件、`AnimatePresence`、variants/`custom`、layout/`layoutId`、`useSpring`、`useTransform` 等。
- Motion+ 是另外的付费套件。官方 Plus 页的对比表把 **AnimateNumber**、**AnimateView**、**AnimateActivity**、Motion UI（Carousel、Ticker、Cursor、splitText 等）列为 Motion+ 内容。`AnimateNumber` 页面也明确写着 “[Included in Motion+]”。
- 结论：数字滚动自己用 `useMotionValue`/`useSpring` 实现，**不必购买 Motion+**。如果以后要使用 `AnimateNumber`、Motion Studio 或 premium 组件，再单独评估。

**npm 包关系提醒：** 本次查询到 `motion@15.0.3` 的 `dependencies` 包含 `framer-motion@15.0.3`，后者又依赖 `motion-dom`/`motion-utils`。所以安装 `motion` 并不会避免安装 `framer-motion`；安装树约 18MB unpacked（Bundlejs 口径）。这不代表浏览器要加载 18MB——浏览器体积取决于实际导入和 tree-shaking，默认 `motion` 约 33KB gzip 是官方首屏口径。**判断包体请看 `vite build` 产物，不看 `node_modules` 大小。**

**Motion 15 的已知变更/坑（都可规避）：**

1. **v15 写 SVG 值的行为变了**：`cx`、`cy`、`r`、`strokeWidth` 等优先写为 CSS style（浏览器支持时），最多快约 20%。后果是：CSS 样式表里的 `circle { fill: ... }` 不再像以前那样覆盖动画值；读取当前值要用 `getComputedStyle`，而不是 `getAttribute`。SVG 动画尽量由 Motion 控制，别同时在 Tailwind/CSS 里写同名属性。
2. **`pathSpacing` 默认值变了**：未设置时现在按 `1 - pathLength` 计算。单纯 `0 → 1` 的描边不受影响；做“沿线循环的线段”时才需要注意。
3. **layout 与 drag 代码改为按需加载**：默认 `motion` 首屏体积降低约 30%；但单文件（single-file）构建无法运行时加载，官方建议改用 `motion/react-sync`。另有 open issue **#4197**：在 Vite 8.4.4 的 Rolldown `strictExecutionOrder` 下，`m`+`LazyMotion`+异步 `domMax` 会在启动时把 drag 代码静态打进入口（报告对照构建中，发布版入口约 54.8KB gzip、移除重复导入后约 8.7KB）。**本项目的建议：用默认 `motion`，不要依赖 `LazyMotion` 的异步拆包**；如果要用，先在 `vite build` 产物里检查是否出现 `VisualElementDragControls`。
4. **open issue #4199（影响首屏）**：页面首次绘制前如果主线程被大 React 更新/数据解析占用，动画会从中间开始，不会从起点播放；报告在 15.0.3 仍能复现。规避：等数据和字体就绪、首帧绘制后再启动步进动画；不要和最重的一次数据解析放在同一帧。
5. **open issue #4176**：AnimatePresence 在“退出中的子元素仍有最后一个 `usePresence` 消费方，但该消费方在退出中途被卸载”时可能不移除子元素。规避：保持 `<AnimatePresence>` 常挂载；退出期间不要卸载它的子树；快速连点时用短暂锁或忽略输入；本项目的每个 step 是稳定 key 的直接子元素，避开该边缘情况。
6. **AnimatePresence v15 会给退出中的元素加 `inert`**：对可访问性更好，但点击/测试如果仍点退出中的按钮会无效；自动化测试要调整。
7. **SVG 圆点动画的 Firefox 历史回归**：#4159 报告了 15.0 初期 `cx/cy/r/rx/ry` 被写成无单位 style 后 Firefox 不生效的问题；该 issue 已关闭。建议使用最新 15.0.3 并在 Firefox 验证；若只做点阵出现动画，尽量 animate `opacity`/`scale`/group transform，而不是逐帧改 `cx/cy`。
8. **类型问题已修**：#4149 报告 `csstype 3.2.4` 下 `MotionStyle`/`pathLength` 冲突（15.0.1）。本次实读 15.0.3 的 `framer-motion/dist/index.d.ts`，已看到 `pathLength` 的专门兼容类型；锁旧补丁时可用 `skipLibCheck` 临时绕过。 
9. **Motion + Tailwind**：不要把 `transition-*` 类加在同时由 Motion 动画的元素上，否则可能互相争抢样式/产生抖动；官方 Tailwind 指南明确提示。
10. **Next App Router 的路由层**：官方支持 App Router，但如果把每一步拆成 Next 路由，路由软导航不一定按整页卸载，`AnimatePresence` 的 exit 语义需要重新验证；本方案不做路由级步骤切换，避免这个问题。
11. **不要在数千个散点上逐个挂 `motion.circle` 做 stagger**；用 Canvas 或对整个 `<g>` 做单次 reveal。`layout` 也不要用于由 D3 计算的散点坐标。

**与 React 19.3 的关系补充：** React 19.3 已稳定发布 `<ViewTransition>`，支持 enter/exit/share/update，并用 `addTransitionType` 区分“next/previous”方向。这个能力对“整页级别来回翻”很有吸引力，但它是浏览器 View Transition API 的封装，需要 `startTransition` 和 CSS 动画，且不提供数字滚动、SVG 路径画线等内部编排。本方案以 Motion 为主即可；若只需要页级转场，可考虑用 React 原生 `<ViewTransition>` 作为可选增强/兜底。

### 3.3 GSAP 的 2026 许可范围（是否要付费/免费）

- GSAP 官方标准许可页首屏写的是 “GSAP is now free for everyone”；标准许可生效日 **2025-04-30**，最后修改 **2025-05-30**。
- FAQ 明确：**商业项目无需付费**；之前只属于 Club 的插件（如 SplitText、MorphSVG、DrawSVG、ScrollSmoother、Inertia、MotionPathHelper、CustomEase 等）现在都在 `gsap` 公共包中，免费使用。**没有需要购买的付费层级**。
- 但这不是 MIT/BSD 开源许可：它是 Webflow 的 **Standard "No Charge" GSAP License**，包含“不得用于与 Webflow 视觉动画构建能力竞争的、允许用户无代码创建动画的工具”等限制。内部演示页/普通产品页面不受该限制；如果要把产品做成“可视化动画搭建器”，先做法律确认。许可证还可能被 Webflow 更新，**锁定版本并留存许可文本**是合规做法。
- 官方 React 接入：`@gsap/react` 2.1.2，`useGSAP()` 自动用 `gsap.context()` 清理；React 严格模式会二次执行 effect。**在 useGSAP 回调之外（如点击事件里）创建的动画不是 context-safe，必须包在 `contextSafe()` 中**。Next.js App Router 需 `"use client"`。
- GSAP 4.0 目前只有 beta（npm `beta` 为 `4.0.0-beta.6`），不建议用于生产。
- **决策：本项目不主选 GSAP。** 不是因为费用（已免费），而是因为：

  - Motion 声明式 API 更贴合 React 的“状态变化 → 动画”模型；
  - 本需求只有 5 步、每步内部 2–4 段节奏，不需要可 scrub 的复杂时间线；
  - GSAP 的自定义许可比 MIT 多一层合规审查；
  - 两套动画库同时引入会增加包体与心智负担。

- **什么时候切到 GSAP：** 如果后续要求每页有十几到几十个精确时间点、需要**整体倒放**、拖动时间标尺、或设计师要在浏览器里可视化编辑；那时**整案改用 GSAP**（不是叠加），一条每步一个 `timeline`，用 labels 组织，next/prev 用 `play()`/`reverse()`，并用 `useGSAP({ scope, dependencies, revertOnUpdate })` + `contextSafe()` 管理生命周期。ScrollTrigger 仍不用于本页的步进导航。

### 3.4 推荐的分步动画实现（落地骨架）

```tsx
// 方向感知的 keyed 场景，type 仅示意
type DeckState = { step: number; direction: 1 | -1 };

const slide = {
  enter: (d: number) => ({ x: d * 48, opacity: 0 }),
  center: { x: 0, opacity: 1 },
  exit: (d: number) => ({ x: d * -48, opacity: 0 }),
};

<AnimatePresence mode="wait" custom={direction} initial={false}>
  <motion.section
    key={stepId}                 // 稳定 id，不要用临时数组下标
    custom={direction}
    variants={slide}
    initial="enter"
    animate="center"
    exit="exit"
    transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
  >
    <StepContents stepId={stepId} />
  </motion.section>
</AnimatePresence>
```

**建议的节奏：** 旧场景 exit 约 180–250ms，新场景 enter 约 420–600ms；exit 太慢会卡“下一页”的手感。新场景内部用父/子 `variants` + `staggerChildren`（约 60–90ms）组织“标题 → 图表 → 数字 → 结论”的出现。父元素必须是 `<motion.section>` 直接作为 AnimatePresence 的子节点，避免 custom 包一层后 ref 丢失。

**各部分怎么实现：**

- **数字滚动（自写）**：`useMotionValue(0)` + `useSpring()`/`animate()` 驱动目标值，`useTransform()` 做 `Intl.NumberFormat("zh-CN")` 和四舍五入；`useMotionValueEvent` 写 DOM，或把 MotionValue 作为 `motion` 子元素渲染。不要每帧 setState。字体用等宽数字（`tabular-nums`）。
- **SVG 路径描边**：`<motion.path d={d} initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.7, ease: "easeInOut" }} />`。连线的端点坐标由 D3 `scaleLinear`/`line` 准备；动画只改 `pathLength`。不要同时在 path 上设置 CSS 的 `stroke-dasharray`。
- **布局过渡**：表头下的红色指示条、当前步骤标签、页脚页码容器用 `layoutId`；大小会变的卡片/文本用 `layout`。大图/散点不要用 `layout`，用显式的坐标切换即可。共享布局在父元素带 `x` 动画时可能出现残留漂移（open issue #4190/#4189），重要指示器要做视觉验收，不要把它绑在复杂的嵌套变换里。
- **散点出现**：点坐标固定，整组做 `opacity`/`scale` 揭示，或对同层 `<g>` 做一次 stagger；只对少量重点点挂 Motion。坐标的 `cx/cy` 不要逐帧改。
- **上一页**：把前一步重新入场作为“反向转场”；不需要把本步所有子动画反向播放。方向由 reducer 的 `direction` 传给 variants 即可。
- **快速连点**：在 AnimatePresence 退出期间锁住按钮（或合并输入到最后一步），避免 key 频繁变化触发边缘问题；有 `#4176` 这类退出边缘情况，保持 presence 树稳定。
- **减少动态**：`<MotionConfig reducedMotion="user">`，并用 `useReducedMotion()` 让数字直接到终值、Canvas 直接画最终帧；不要只依赖 CSS 媒体查询。键盘与屏幕阅读器：`aria-live="polite"` 播报“第 x 步，共 5 步”，不要把整个 Stage 反复 aria-hidden。
- **不要用 `layout` 推动画布内的点**。数据驱动的几何用 D3 计算；Motion 负责 DOM/SVG 的表现层。

**“上一页”与 URL：** 用 reducer 保存 `{step, direction}`；`location.hash` 只存 step，方向由前后 step 差推导。刷新/分享后可回到当前步骤。若希望浏览器 Back 也回退步骤，用 `history.pushState`；演示场景通常用 `replaceState` 更干净。

---

## 4. 数据可视化层

### 4.1 候选对比

| 方案 | 主版本 / 许可 | React 19 / Next | 维护（截至 2026-12-26） | 体积（大致） | 关键 API / 组件 | 结论与坑 |
|---|---|---|---|---|---|---|
| **D3 子包** | `d3` 7.9.2；实际用 `d3-scale` 4.0.3、`d3-shape` 3.2.1、`d3-interpolate` 3.0.2、`d3-array` 3.2.5 / ISC | 框架无关；Next 可在服务端计算比例尺，但 DOM/SVG 渲染在客户端；无 React peer | 活跃；2026-11-03 发版 | 四个子包整包 min+gzip 相加约 **21.6KB**（scale 4.8 + shape 7.6 + interpolate 3.2 + array 6.0）；tree-shaking 后更低；整个 `d3` 约 **92.5KB gzip** | `scaleLinear`/`scaleSequential`、`extent`/`ticks`、`line`/`link`、`interpolateRgb`、`Delaunay`（可选） | **主选**。精确控制 UMAP 散点、标签、连线、热力条；坑见 §4.2。 |
| **@visx** | `@visx/xychart` 4.0.0 / MIT | peer `react ^18 \|\| ^19`；`@visx/xychart` 还 peer `@react-spring/web ^9.7.5 \|\| ^10`；Next 用客户端组件 | 活跃；4.0.0 于 2026-06-11 发布 | 光 `@visx/xychart` 入口约 0.5KB gzip，但包含 16 个直接依赖（axis/shape/tooltip/voronoi/spring 等）；**整体会明显大于 D3 子包**，本次未做整包压测 | `<XYChart>`、`<LineSeries>`、`<ScatterSeries>`、`<Axis>`、`@visx/shape`、`@visx/tooltip` | **备选**：如果团队更想用 React 组件方式做坐标轴/图例/tooltip，可以只引 `@visx/scale`+`@visx/shape` 等原语。UMAP/连线/热力条仍要自绘；不要为了自定义图形引入整套 xychart。 |
| **Recharts** | 3.11.3 / MIT | peer `react ^16.8 \|\| ^17 \|\| ^18 \|\| ^19`；Next 需客户端组件 | 活跃；3.11.3 于 2026-11-29 发布 | UMD 全量 688KB min / **181.6KB gzip**；包 8.95MB unpacked；依赖含 Redux Toolkit、react-redux、immer | `<ScatterChart>`、`<Scatter>`、`<Line>`、`<ResponsiveContainer>`、`<Tooltip>` | **不选**：适合常规报表，不适合 UMAP 标签/线条/热力条的精细控制；依赖重；套壳后动画和 tooltip 自定义都受框架约束。 |
| **Nivo** | `@nivo/scatterplot` 0.99.0 / MIT | peer 覆盖 React 16.14–19；Next 需客户端组件 | 仓库 2026-07 有提交，但 **npm 最新仍是 2025-05-23 的 0.99.0**，发版节奏偏慢 | scatterplot 入口约 5.4KB gzip，但需要 core/axes/legends/scales/tooltip/voronoi 等，并依赖 lodash、react-spring；整体大 | `<ResponsiveScatterPlot>`、`node`/`tooltip` 自定义 | **不选**：UMAP 标签/连线/热力条不是现成能力；依赖多；发版滞后；动画与布局受其封装支配。 |
| **Observable Plot** | 0.6.19 / ISC | 不是 React 组件；返回 DOM/SVG；只能客户端或 SSR 字符串化；无 React peer | 活跃；0.6.19 于 2026-11-05 发布 | UMD 211.9KB min / **69.4KB gzip**；依赖完整 `d3 ^7.9.2` | `Plot.plot({ marks: [Plot.dot(...)] })` | **不选**：探索式图表优秀，但 imperative 返回 DOM，难以逐步编排/状态驱动动画；不擅长自定义标签/连线的精细可访问性。 |
| **uPlot** | 1.6.32 / MIT | 不是 React 组件；浏览器 Canvas；Next 需客户端初始化；无 React peer | 仓库 2026-12 仍有提交，但 **npm 最新为 2025-03-14** | 51KB IIFE min / **22KB gzip** | `new uPlot(opts, data, el)` | **不选（可作为以后加时间序列的候选）**：面向 x/y 时间序列，不支持任意 UMAP 散点/热力条；命令式绑定、需手动清理。 |
| **D3 + Canvas 混合（推荐实现）** | 同上 | 同上 | 同上 | 同上 | SVG 负责点、标签、连线、节点；Canvas 负责 1024 格热力条和密集散点；D3 只做比例尺/几何/颜色 | **主选实现**：见 §4.2。 |

**候选来源：** D3（[npm](https://www.npmjs.com/package/d3/v/7.9.2)、[d3-scale](https://www.npmjs.com/package/d3-scale/v/4.0.3)、[GitHub](https://github.com/d3/d3)）；Visx（[npm](https://www.npmjs.com/package/@visx/xychart/v/4.0.0)、[GitHub](https://github.com/airbnb/visx)）；Recharts（[npm](https://www.npmjs.com/package/recharts/v/3.11.3)、[GitHub](https://github.com/recharts/recharts)）；Nivo（[npm](https://www.npmjs.com/package/@nivo/scatterplot/v/0.99.0)、[GitHub](https://github.com/plouc/nivo)）；Plot（[npm](https://www.npmjs.com/package/@observablehq/plot/v/0.6.19)、[GitHub](https://github.com/observablehq/plot)）；uPlot（[npm](https://www.npmjs.com/package/uplot/v/1.6.32)、[GitHub](https://github.com/leeoniya/uPlot)）。

### 4.2 为什么不选现成图表库，以及 D3 的正确用法

本页的图形不是“通用图表”，而是解释性的自定义图形：

- 1024 维向量热力条：需要逐维颜色、hover 索引读值、整条揭示动画；
- UMAP 2D 散点：位置由离线计算，点、标签、hover、选中、连线需要联动；
- 余弦相似度条：数值 + 横向条 + 排序，可能与散点选中项联动；
- 流程节点/顺序数组：普通 React/HTML 节点 + SVG 连线，不需要图布局库；
- L1–L5 判定：列表状态逐级揭示，本质是 DOM/CSS。

这些图形用 Recharts/Nivo 会变成“在框架的抽象里对抗自定义”；用 Observable Plot/uPlot 会把动画和交互控制权交出去。用 D3 的**计算**加 React 的**渲染**最合适。

**D3 在 React 里的约束：**

1. **只用计算模块**。不要用 `d3-selection` 操作 React 拥有的 DOM，也不要在 React 里用 `d3-transition`（它会和 React 的渲染与 Motion 的动画冲突）。
2. 比例尺/路径生成器放在 `useMemo`，基于数据而不是每次渲染重建；`useId` 生成 SVG gradient/clipPath 的 id，避免 SSR/多实例冲突。
3. D3 子包不带 TS 类型，需加 `@types/d3-*`（见 §2）。全量 `d3` 的依赖树和体积都大，不要 `import * as d3`。
4. Next 环境里可以服务端计算 domain/scale；任何 SVG 测量、Canvas 必须在客户端。React 19 StrictMode 会重复执行 effect，Canvas/D3 初始化要写清理。
5. hover 的点命中：≤~500 个点可直接绑定 pointer 事件；更密时用 `d3-delaunay` 最近邻 + 单个透明命中层，避免成百上千个监听器。
6. 标签与连线：只显示选中点/重点点的标签；标签碰撞在构建期或数据层解决，不要每次 hover 都重排全部标签。连线用 `d3-shape` 生成字符串，再用 Motion 的 `pathLength` 揭示。

### 4.3 推荐的自定义实现

| 图元 | 实现 | 关键细节 |
|---|---|---|
| 1024 维向量热力条 | **Canvas**（备用：1024 个 SVG rect） | 每个格宽按 DPR 画；用 `d3-scale` 的 sequential 色标；hover 时 `floor(x / width * 1024)` 直接映射维度；整条揭示用外层 `clip-path`/`mask` 或一次重绘，不要给 1024 个 `motion.rect` 各自挂动画。 |
| UMAP 散点 | **SVG**（≤~800–1500 点）；更密用 **Canvas** + SVG 标签层 | D3 scale；点坐标固定，入场用整组 reveal / 少量重点点 stagger；避免每次都重建点列表。选中状态只让对应的点/标签/连线更新。 |
| 标签 | SVG `<text>`（或 HTML 绝对定位层） | 标签只显示选中/最高的 K 个；避免遮挡；颜色对比度足够；可键盘访问时，为可选项提供隐藏列表或按钮。 |
| 连线 | SVG `<path>`/`<line>` + Motion `pathLength`；很多条时 Canvas | 连线在点之下渲染，标签在点之上；`pointer-events: none` 的连接线不拦截 hover；被选中的线用强调色。 |
| 余弦相似度条 | HTML/CSS（`transform: scaleX`）或 SVG rect | 用 `d3-scale` 映射长度；数字和条一起读；不要用宽度动画（用 transform），更顺滑。 |
| 流程节点/顺序数组 | 普通 React 元素 + CSS + SVG 连接线 | 不需要 React Flow 这类图库；节点 hover/点击详情用普通按钮 + 浮层即可。 |
| L1–L5 判定 | React 列表 + Motion variants | L1→L5 逐级揭示用 stagger/delay；用红色/浅红表示“已到达”，不要只靠颜色，附文字状态。 |
| 颜色 | `d3-interpolate`（如 `interpolateRgb`）或 `d3-scale` sequential | 参考页是朱红体系；向量值若含正负，用发散色标但保证有数值文本；避免彩虹色标。 |

**Canvas 细节：** `canvas.width = cssWidth * devicePixelRatio`，`canvas.height = cssHeight * devicePixelRatio`，`ctx.scale(dpr, dpr)`；用 `ResizeObserver` 重绘；在切走步骤/卸载时取消 rAF；字体/标签不要画进 Canvas，以保持可访问性和清晰度。

**数据准备（强烈建议构建期完成）：**

- **UMAP 坐标离线预计算**：用 Python 的 UMAP/其他预处理为每个展示样本输出 `{id, x, y, group, label, level}`；记录 UMAP 版本、参数和随机种子以保证可复现。
- 只有“向量热力条”需要 1024 维原值；把 1024 个数放在被选中的样本上，不要把所有样本的 1024 维都推给浏览器。如果全量都要，用 `Float32Array` 的二进制或 base64 整块，而不是 JSON 数字数组。
- **UMAP 实时计算是例外**：如果必须在浏览器里算，`umap-js` 1.4.0（MIT）可放在 Web Worker 中，主线程只接收 2D 坐标；不要在点击“下一步”时同步跑全量 UMAP，否则会触发 Motion #4199 所说的首帧被占用、动画从中间开始的问题。
- 只加载“当前步 + 下一步”；对几 MB 以下的 JSON 可直接 `fetch`+`JSON.parse`；更大或需要聚合时放 Worker。用 `AbortController` 处理快速翻步。不要通过 `import data from './huge.json'` 把大 JSON 编进主 JS bundle。
- 原始日志/向量可能包含代码、提示词、人员信息：上线前只在服务端/构建脚本做聚合，页面只拿展示所需的切片；不要把原始大模型日志完整发到客户端，除非确有必要。

**对比图表的坑：**

- **Recharts**：`ResponsiveContainer` 需要父容器有明确高度，否则常见“高度 0”；自定义点/label 最终还是要用 SVG 原语；`isAnimationActive` 和你的步进动画容易争抢；tooltip 的 DOM 语义与自定义设计不一致；包体/依赖对“演示页”过重。
- **Nivo**：0.99.0 长期未发新版（npm 最新 2025-05），同时依赖 lodash、react-spring；主题/tooltip 自定义受其封装；若选它，必须把版本锁定并评估发布风险。
- **Visx**：各 `@visx/*` 包版本要对齐；`xychart` 依赖 `@react-spring/web`，和 Motion 叠加会产生两套动画运行时代码；对 UMAP/热力条这种自定义图形，只有 primitives 真正有用。
- **Observable Plot**：`Plot.plot()` 返回 SVG/HTML 元素，React 里只能用 ref 挂载；没有 React 状态绑定，也没有步进时间线；`d3` 全量依赖会增大体积。
- **uPlot**：强于时间序列，不适合散点/热图；没有真正 React 封装，必须自己处理 effect、宽度、清理。

---

## 5. UI、样式与字体

### 5.1 候选对比

| 方案 | 主版本 / 许可 | React 19 / Next | 维护 | 体积 | 关键 API / 组件 | 结论 / 坑 |
|---|---|---|---|---|---|---|
| **Tailwind CSS** | 4.3.5 / MIT | 与 React 无关；`@tailwindcss/vite` 4.3.5 支持 Vite 8 | 活跃；2026-11-06 发布 | **无运行时 JS**；只生成用到的 CSS（本项目预计几十 KB 内，取决于类） | `@import "tailwindcss"`、`@theme`、utilities/容器查询 | **主选**。注意 v4 的浏览器基线：Safari 16.4+、Chrome 111+、Firefox 128+（依赖 `@property`、`color-mix()` 等）。老企业 Chrome 若不满足，改用普通 CSS 或 Tailwind v3 LTS。 |
| **shadcn/ui** | CLI 4.24.1 / MIT | 支持 React 19；与 Tailwind v4/Vite 有官方安装文档；Next 需客户端组件 | 活跃；2026-12-04 发布 | 无“整套运行时”；组件代码拷入项目；只有依赖的 UI 原语会进 bundle | `npx shadcn init`、`shadcn add`；默认用 **Base UI（2026-07-02 起）**；可 `-b radix` 继续用 Radix | **按需使用**：本页多数为定制表格/按钮/图形，不需要整套组件；若需要 Dialog/Popover/Tooltip 的无障碍行为，只拷 2–3 个组件。不要按旧教程误以为默认还是 Radix。 |
| **Radix UI** | `radix-ui` 1.10.0 / MIT | peer React 16.8–19；Next 客户端组件 | 活跃；2026-12-25 发布 | 按需 tree-shake；基础包 122KB unpacked | 统一包 `radix-ui` 或按原语拆分；Dialog/Popover/Tooltip/ScrollArea 等 | 成熟备选；shadcn 仍完整支持，不必迁移。已有团队经验时用。 |
| **Base UI** | `@base-ui/react` 1.10.0 / MIT | peer React 17–19；Next 客户端组件 | 活跃；1.0 stable 于 2025-12-11，当前 1.10.0（2026-12-18） | 按需 tree-shake；整包 4.33MB unpacked（含全部原语） | `Dialog`、`Popover`、`Tooltip`、`Menu`、`Select` 等 unstyled 原语 | shadcn 新项目默认；与 Motion 有官方集成文档。包名已从 `@base-ui-components/react` 改为 `@base-ui/react`（旧包最后停在 1.0.0-rc.0）；不要照旧教程安装旧包。若需要原语，优先 Base UI；团队更熟 Radix 就用 Radix。 |
| **Ant Design** | 6.7.5 / MIT | React >=18；v6 已不需要 React 19 patch；Next 客户端组件 | 活跃 | 52.26MB unpacked；即便按需也远大于本页需求 | 表格/表单/布局/主题 token | **不选**：默认视觉与编辑风冲突；为一个演示页引入整套设计系统不划算。适合确实要开发后台系统的场景。 |
| **MUI** | `@mui/material` 9.6.0 / MIT | peer React 17–19；Next 客户端组件 | 活跃；2026-11-23 发布 | 8.70MB unpacked + `@emotion/react`/`@emotion/styled` 运行时 | `ThemeProvider`、Grid、Dialog、Tooltip 等 | **不选**：同样会带来设计系统/运行时风格；本项目不需要。 |

**UI 结论：不引“业务组件库”。** 页面只需要按钮、键盘提示、表格、进度短划、详情浮层；用 Tailwind + 少量自定义 CSS 即可。若需要可访问的浮层，按需用 shadcn（Base UI 默认，或 `-b radix`）只拷必要原语。Ant Design/MUI 的价值在大型业务系统，不在这种 5 页定制动效。

**Tailwind v4 的实践：**

- 在 `src/index.css` 中 `@import "tailwindcss";`，并在 `vite.config.ts` 加 `tailwindcss()`（`@tailwindcss/vite`）。
- 颜色、字体在 `@theme` 里定义，视觉 token 来自 §1.2；不要在 JSX 里到处写十六进制。
- 不要给 Motion 动画目标加 `transition-*` 类；官方 Tailwind 指南把它列为常见冲突点。Tailwind 负责静态样式，Motion 负责 inline style/WAAPI。
- 参考页的“无阴影、细线、纯白底、朱红强调、胶囊描边按钮”都可以用工具类/自定义 CSS 精确实现；组件库的默认样式反而是阻碍。
- 用 `tabular-nums` 显示数据数字；按钮/页脚标签的字重与间距要按参考图控制。

### 5.2 字体建议

| 字体 | 版本 / 许可 | 用途 | 体积与注意点 |
|---|---|---|---|
| **Noto Sans SC / 思源黑体** | `@fontsource-variable/noto-sans-sc` 6.0.0 / OFL-1.1 | 中文标题、正文、UI | 可变字重 100–900；Fontsource 包 11.8MB unpacked，含中文分片（`...chinese-simplified-wght-normal.woff2` 约 2.13MB + 大量 unicode-range 分片）。浏览器只会下载用到的 unicode-range 分片，但整包安装并不小。 |
| **JetBrains Mono** | `@fontsource-variable/jetbrains-mono` 6.0.0 / OFL-1.1 | 页序 `08 / 42`、数字、维度索引、JSON/代码 | Latin variable normal 约 **38.5KB woff2**；只用 Latin 子集即可，不必引 CJK。 |
| 兜底 | 系统字体 | 运行时出现动态生僻字、无法覆盖的日志文本 | `PingFang SC`（macOS）/`Microsoft YaHei`（Windows）/`Noto Sans CJK SC`/`sans-serif`；等宽兜底 `SFMono-Regular`/`Consolas`。 |

**关键工程建议：**

1. **不要直接把 11.8MB 的完整字体包原样塞进演示页。** 静态标题/标签可做字符子集；但页面上的日志/分支/人员名可能包含任意中文，不能只子集固定文案。稳妥做法是：标题等静态文案用 Noto Sans SC 子集；动态数据内容用系统字体或保留 unicode-range 的完整分片加载，并接受 FOUT/布局变化。
2. **等字体加载后再开始第一步动画。** 用 `document.fonts.ready`（或字体自托管 + `font-display` 策略）避免标题换行/换字后布局跳变；Motion #4199 提醒，首次绘制前主线程越忙，动画越容易“从中途开始”。封面可以先淡入，数据重活晚一点开始。
3. **数字用等宽并开启 tabular numerals。** JetBrains Mono 做数字/索引/页码；正文中文用 Noto Sans SC。不要用等宽字体写大段中文。
4. **体积策略**：按参考图，标题字重 700/800，正文 400/500；可变字体只需要一份文件，但中文子集化比英文重要。若对字体一致性要求高，用 Noto Sans SC；若演示机器都是 Mac，系统 `PingFang SC` 的观感已接近，可作为第一阶段快速方案，之后再补自托管。
5. 许可：两款字体均为 SIL OFL-1.1；若修改/子集化仍需保留 OFL 许可声明。

---

## 6. 状态、数据与工程化

### 6.1 状态：线性 index，而不是状态机

**推荐：纯 React `useReducer`。**

- 5 步流程是确定性的：`{ step, direction }` 两个字段即可；动画状态（是否正在退出、是否在跑数字）放在组件本地，不要进全局 store。
- 不需要 XState。状态机有价值的是分支/并发/异步守卫；当前没有。以后若出现“L1 通过才能进入 L2”“等待评估结果再决定是否下一步”，再加 XState 5.33.5（MIT）或小型 reducer 状态机。
- **Zustand 5.1.1（MIT，peer React >=18）可选**：当“当前选中点/已选样本/详情展开”需要被多个远距离组件共享时再加；它的体积很小，但不值得为了 5 步流程预埋。不要用 Zustand 存动画进度（动画由 Motion 管理）。
- URL：`#step=3`；只同步 step，方向由前后差推导。避免与 Next 路由层耦合。
- 键盘：window `keydown`，忽略 `event.target` 是 `input/textarea/select/[contenteditable]` 的情况及 `meta/ctrl/alt`；支持 `ArrowLeft`/`ArrowRight`，可选 Home/End。按键后保持按钮焦点合理，别让焦点跑到退出中的旧按钮。

### 6.2 数据：预计算 + 按步加载

参考页的主题是“从日志到等级的 5 步逻辑”，页面是**解释性演示**，不是实时监控台。推荐把所有逻辑结果在构建期算好。

| 数据 | 建议格式 | 加载/计算 |
|---|---|---|
| 日志样例（第 1 步） | 记录后的 SSE 事件数组（JSON Lines）/ 精简 JSON | 预录制、定时回放，保证演示可重复；不要把实时大模型日志直接流进页面 |
| 人/仓库/分支分组 | 每步一个小 JSON（几十 KB） | `fetch`，按步懒加载，缓存结果 |
| 工具调用标签 | 预计算的 `toolCalls` 数组与压缩后的展示字段 | 避免在浏览器做全量日志标注 |
| 1024 维向量 | 只为选中样本保留；JSON 数组或二进制 | 若全量需要，用 `Float32Array` 二进制；页面不要同时渲染所有样本的 1024 格 |
| UMAP 2D 坐标 | 预计算 `{id, x, y, group, label, level}` | 构建期用 UMAP 算好并记录参数；运行时只做比例尺映射 |
| 余弦相似度 | 预计算 top-k/展示值 | 同样在构建期完成；不要运行时全量两两计算 |
| L1–L5 判定 | 规则/结果 JSON | 页面只做逐级揭示；规则细节放 tooltip/详情 |

**加载实现：**

- 开发/生产都用 `fetch(import.meta.env.BASE_URL + "data/step-1.json")`；Vite 会把 `public/` 原样复制。别把大 JSON 通过 `import` 打进 JS 主包。
- 只挂载当前步，预取下一步；用 `AbortController` 取消被跳过的请求。数据到达前显示静态占位，数据到达后再启动本步入场动画。
- 几十 KB–几百 KB：主线程 `JSON.parse` 通常可接受。**约 >1MB 或需要重新聚合时**：放 Web Worker（Vite 支持 `new Worker(new URL(...), { type: "module" })`），主线程只接收结果；不要在动画前同步解析大文件。
- **SSE**：原生 `EventSource` 是单向的，适合日志推送；浏览器对 HTTP/1.1 连接数有约 6 个/域名/浏览器的限制（MDN 明确警告），要用 HTTP/2 或复用连接。页面演示建议把 SSE 预录为 JSON 数组；确需实时且带鉴权/POST 时，用 `fetch` 流式读取，别直接依赖已多年未发版的第三方包装器。
- 日志数据可能敏感：展示层用聚合/脱敏后的样本；**不把原始提示词、代码、密钥发到静态页**。如果必须展示原文，由服务端在部署时生成脱敏切片。

**为什么不把 42 页都一起编译/加载：** 如果这是一个 42 页的讲稿，把每页场景实现成独立 React 组件，用一个 `scenes` 数组描述页面，`currentPage` 只渲染当前页；复杂图表可动态 import，数据按页预取。页序计数与 5-step 序号分开。这样不会因为 42 页全部挂载而牺牲动画性能。

### 6.3 Vite + React + TypeScript（对比 Next.js）

| 维度 | Vite 8.4.6 | Next.js 16.5.3 |
|---|---|---|
| 定位 | SPA/静态构建工具 | 全栈 React 框架（RSC、路由、服务端） |
| 许可 | MIT | MIT |
| 当前 React | 19.3.1 可用 | peer `react ^18.2 \|\| ^19`；19.3.1 可用 |
| Node | `^20.19.0 \|\| >=22.12.0` | `>=20.9.0` |
| 构建 | Vite 8（2026-03-12）：Rolldown 为唯一打包器；`@vitejs/plugin-react` v6 用 Oxc，Babel 不再是依赖；支持 React Compiler 可选 | App Router/Turbopack 等；本页的动画/图形全部是客户端逻辑 |
| 动作/图形兼容 | **推荐**：Motion 官方称 Vite 无需特殊配置；Tailwind Vite 插件支持 Vite 8 | Motion 有官方 Next 指南，但需 `"use client"` 或 `motion/react-client`；步骤不应做成路由 |
| 体积/部署 | 构建产物、插件相对简单；Vite 8 安装体积比 Vite 7 约大 15MB（Rolldown/lightningcss，开发依赖，不进浏览器） | 框架与构建层更重；可用 `output: 'export'` 做静态导出，但仍然需要 HTTP 服务 |
| 适用 | 单页演示、内部工具、静态托管、本地验收 | 已有 Next 站点集成、需要 SSR/SEO/服务端路由 |

**结论：选 Vite。** 这是一个纯客户端、单页、可静态托管的演示。Next 的 SSR/SEO/Server Actions 都没有用武之地，反而多一层客户端边界和路由语义。只有在“页面必须并入现有 Next 应用、需要复用其鉴权/布局/路由”时，才选 Next；即便那样，也建议把这 5 步做成同一路由内的客户端组件，而不是 Next 路由级页面。

**Vite 8 的注意点：**

- Vite 8 用 Rolldown，构建更快；Vite 8.0 公告称插件兼容，但 Motion 的 `LazyMotion` 异步拆包有已知 issue #4197（见 §3.2）。不启用 `LazyMotion` 即可避开。
- `@vitejs/plugin-react` 6.4.0 的 peer 要求 Vite 8；它已不依赖 Babel，默认用 Oxc 做 React Refresh；React Compiler 是可选接入。
- 类型检查建议仍用 `tsc --noEmit`（或 `tsc -b`）单独跑；Vite 的 dev/build 转换和类型检查是两件事。TS 7.1.2 已可用；工具链不兼容时退回 5.9.3。
- Vite 8 需 Node 20.19+/22.12+，推荐 Node 24。

### 6.4 本地预览、file:// 与部署

**不要双击 `dist/index.html`。** 浏览器把 `file://` 的本地文件当作 opaque origin；ES module、`fetch()`、Web Fonts（`@font-face`）等 CORS 请求会失败。MDN 明确说明本地文件不再默认同源，要求开发者用 local server；Vite 的模块脚本和资源路径同样必须经 HTTP 服务。用：

```bash
npm run dev                 # 开发
npm run build && npm run preview   # 构建后本地预览
```

`vite preview` 是本地预览服务器，官方明确“不应作为生产服务器”。正式部署把 `dist/` 放到静态服务器/对象存储/CDN，并：

- 如果部署在子路径，设置 Vite `base`，数据请求用 `import.meta.env.BASE_URL`；
- 为 JS/CSS/数据/字体开启 gzip 或 brotli；
- step 状态用 hash，不需要 SPA 路由回退规则；
- 字体与 `data/*.json` 的缓存策略要可刷新（文件名带 hash 或版本参数）；
- 若内网环境无法访问网络字体，使用自托管字体文件。

**确实需要离线/单文件时的例外：** `vite-plugin-singlefile` 2.3.4（MIT，peer 支持 Vite 8）可把 JS/CSS 内联成一个 HTML。代价是：(1) 大 JSON/图片/字体也要内联或另想办法，页面可能数 MB；(2) `fetch` 本地数据仍会被 CORS 拦截，必须把数据也内联/转成 JS；(3) Motion 15 的 layout/drag 若使用则要从 `motion/react-sync` 导入（官方说明单文件构建用 `react-sync`）；(4) 字体可能也需要 base64 内联。除非“双击即开”是硬性交付要求，否则不要选它。用本地 HTTP 服务器或内网静态站点更省事。

**TypeScript 7 说明：** TS 7.0 于 2026-07-08 发布，是 Go 原生端口；npm latest 7.1.2。它的类型检查速度显著提升，许可为 Apache-2.0。本项目可以用 7.1.2；如果团队依赖的 ESLint/编辑器插件尚未适配，换 5.9.3 即可，不影响 Motion/Vite 选型。

---

## 7. 性能与验收

### 7.1 性能预算与控制手段

- **JS 预算（建议）：** 首屏 JS < 250KB gzip（数据与字体另计）；以实际 `vite build` 产物为准。主要固定成本是 React 运行时，其次是 Motion（默认约 33KB gzip）和 D3 子包（约 22KB 以内）。本项目不应出现 Recharts、AntD、MUI 级别的依赖。
- **不用的库：** 图表库、组件库、GSAP、Zustand（除非必要）、Theatre、`d3` 全包、完整 Noto 字体包；不要直接从 `framer-motion` 导入（它仍会作为 `motion` 的内部依赖存在，以 `motion` 为入口即可）。
- **按需加载：** 只挂载当前场景；预取下一步数据；复杂场景可 `React.lazy`/动态 import，但不能让加载造成首帧提前播放（Motion #4199）。
- **Canvas 化：** 1024 格热力条、密集散点、大量连线用 Canvas；SVG 留给需要文本清晰度/可访问性的部分。
- **动画属性：** 优先 `transform`/`opacity` 与 CSS clip/mask；避免大面积 `filter`、`box-shadow`、SVG 滤镜；不要逐帧改 1024 个 DOM 或 1024 个 Motion 组件。
- **hover 隔离：** hover 状态只让点/标签/详情变化，不把整页 React 树重渲染；对点层做 memo，必要时用 Canvas + 单个命中层。
- **数字：** MotionValue 驱动，避免 60fps 的 React state；等宽字体避免数字宽度抖动。
- **减少动态：** `MotionConfig reducedMotion="user"` + 自写 reduced-motion 分支；直接呈现终态也要保持逻辑完整。
- **字体：** 预加载并等待；只为静态标题用子集；动态正文使用系统字体或保留 unicode-range 的完整字体。
- **数据：** 预计算/压缩/Worker；避免动画开始前同步解析数 MB JSON。

### 7.2 验收清单

- [ ] `ArrowLeft`/`ArrowRight`/按钮：连续下一步/上一步不出现卡住的退出元素；快速连点不出现旧帧/空白（针对 Motion #4176 类边缘情况）。
- [ ] Chrome 与 Firefox：SVG 散点/路径/标签动画一致；尤其验证不使用逐帧 `cx/cy` 的替代方案。
- [ ] `prefers-reduced-motion`：无眩晕动画，数字直接到终值，内容仍可读。
- [ ] 键盘与屏幕阅读器：页码/步骤变更可播报；点/节点/详情可操作；不依赖颜色传达状态。
- [ ] 在慢网速下加载 JSON：不出现“动画播放到一半才开始显示数据”；有占位与错误态。
- [ ] `file://` 打开会失败（预期）；用 `npm run preview` 或静态服务器通过；验证子路径 `base`。
- [ ] `vite build` 产物体积：首屏 JS/字体/数据分别统计；不出现未预期的 Motion layout/drag 或 drag 控件静态打包（Vite 8 + LazyMotion 特别检查）。
- [ ] 字体：无中文缺字；数字不抖动；首帧无 FOUT 导致的布局错位。
- [ ] 低端笔记本/投影分辨率（1366×768 与 1920×1080）下布局与字号可读。
- [ ] 数据正确性：UMAP 参数/种子可复现；L1–L5 文案与判定一致；相似度 top-k 数据可追溯。

### 7.3 风险与缓解

| 风险 | 影响 | 缓解 |
|---|---|---|
| Motion 15 新 major 的边缘 bug（#4199、#4176、#4197 等） | 首帧/退出/拆包异常 | 锁 15.0.3；不用 LazyMotion；保留快速回退 14.x 或 GSAP 的预案；真实浏览器回归 |
| Vite 8/Rolldown 生态问题 | 特定包拆包/顺序差异 | 本项目的包很少；先做最小构建验证；必要时回退 Vite 7（但不建议为无关功能冒进） |
| Tailwind v4 浏览器基线 | 旧版 Chrome 上样式破坏 | 先确认演示机器浏览器版本；不接受则改用普通 CSS / Tailwind v3 LTS |
| 中文字体体积与 FOUT | 首屏布局抖动 | 字体子集/系统字体兜底；等字体后再启动动画；预加载 |
| 自定义 UMAP/热力条 | 自行实现成本与可访问性 | 限制交互范围；预计算坐标；Canvas/SVG 分工；键盘替代列表 |
| `file://` 交付/离线要求 | 无法直接打开 | 明确交付为 HTTP 站点；若硬性离线则 single-file 方案并接受体积/数据内联成本 |
| GSAP 许可（若后来改用） | 合规审查 | 保留标准许可文本；确认不构建与 Webflow 竞争的动画编辑器；优先使用 MIT 的 Motion |
| SSE 实时依赖 | 演示不稳定、连接限制 | 预录回放；HTTP/2；真实实时作为可选项 |
| 数据隐私 | 日志泄漏 | 只发脱敏/聚合切片；原始数据留在服务端/构建流水线 |

---

## 8. 主选与备选的一句话理由与风险

| 类别 | 主选 | 一句话理由 | 主选风险 | 备选（何时切换） | 备选风险 |
|---|---|---|---|---|---|
| 动画 | **Motion 15.0.3** | 声明式、React 原生，AnimatePresence + layout + SVG `pathLength` 正好覆盖“分步/布局/描边/数字”；MIT | 15 新 major 有 open issue；不要用 LazyMotion（Vite 8） | **GSAP 3.15.1 + @gsap/react**：需要复杂可逆时间线/拖动标尺时 | 自定义许可需合规确认；React 严格模式上下文清理；包体相近但不解决声明式问题 |
| 可视化 | **D3 子包 + SVG/Canvas 混合** | 完全控制 UMAP 散点、标签、连线、热力条；体积可控 | 没有现成坐标轴/tooltip；需要 D3 类型与手工交互 | **@visx 4.0.0**：团队更偏好 React 组件式坐标轴/图例时，只引原语 | 多包版本对齐、额外依赖与 Spring 运行时；对 UMAP 仍需自绘 |
| 样式 | **Tailwind CSS 4.3.5** | 无运行时、设计 token 可控、与 Motion 官方配合；适合编辑风 | 浏览器基线较新；不要和 Motion 的 transition 类混用 | **普通 CSS Modules**：只需少量样式或必须支持旧浏览器时 | 缺少 utility 的开发效率；但本页也可控 |
| 组件 | **不用整套组件库**；按需 shadcn（Base UI 默认）/Radix | 页面定制度高，少量原语即可，包体小 | 需要自己保证弹层/焦点可访问性 | shadcn/ui / Base UI 原语 | 组件拷贝后的更新/测试责任；默认已从 Radix 转向 Base UI |
| 字体 | **Noto Sans SC + JetBrains Mono** | 匹配参考页的中文黑体与等宽页码，许可友好 | 中文字体大；动态日志可能有缺字 | 系统字体首版（PingFang/微软雅黑/Noto Sans CJK）；或只自托管标题子集 | 跨平台观感不一致 |
| 状态 | **`useReducer` + hash** | 5 步线性演示，最小状态、可分享、无依赖 | 状态多了会变得需要跨组件传递 | **Zustand 5.1.1**：详情/选中状态被多处共享且 prop drilling 明显时 | 多一个依赖，容易把动画状态也塞进 store |
| 工程 | **Vite 8.4.6 + TS 7.1.2** | 静态单页、构建快、没有 SSR 负担；Motion/Tailwind 集成直接 | 需要 HTTP 服务；`file://` 不可用；Vite 8 较新 | **Next 16.5.3**：页面必须并入现有 Next 应用/需要 SSR/SEO 时 | 客户端边界、路由软导航的 presence 语义；静态导出仍需服务器 |
| 数据 | **构建期预计算每步 JSON + fetch + 预录 SSE** | 演示可重复、动画不被解析阻塞、体积最小 | 需要维护预处理流水线；数据更新要重新构建 | 运行时 SSE/`umap-js` + Web Worker | 现场环境/连接限制；动画与计算争主线程 |

**免费/付费结论：** 本方案免费。GSAP 免费但非开源；Motion 核心免费，Motion+ 可选付费但不必要。不要因为“数字滚动组件”单独买 Motion+。

---

## 9. 一页式对比表（所有候选）

> 详细证据与坑见 §3–§6；本表的“体积”与维护日期截至 2026-12-26。

| 类别 | 候选（链接） | 主版本 / 许可 | React 19 / Next | 维护 | gzip 体量（大致） | 结论 |
|---|---|---|---|---|---|---|
| 动画 | [Motion](https://motion.dev/docs/react) | 15.0.3 / MIT | ✓ peers `^18\|\|^19`；React >=18.2；Next 用 client | 高频发版 | 首屏约 33KB | **主选** |
| 动画 | [GSAP](https://gsap.com/) | 3.15.1 / 自定义免费许可（非 OSI） | ✓ 通过 @gsap/react；Next client | 活跃；4.0 beta | core 28.4KB | 备选（复杂时间线） |
| 动画 | [react-spring](https://www.react-spring.dev/) | 10.1.2 / MIT | ✓ v10 已转 React 19；Next client | 活跃 | 25.2KB | 备选（团队熟悉 spring） |
| 动画 | [auto-animate](https://github.com/formkit/auto-animate) | 0.11.0 / MIT | 无 peer；React 适配器 | 活跃 | 9.7KB | 仅局部列表 |
| 动画 | [Theatre.js](https://github.com/theatre-js/theatre) | 0.7.2 / Apache-2.0 core；Studio AGPL | 未声明 | **停滞（2024）** | 50KB / 244KB | 不选 |
| 动画 | [React 19 `<ViewTransition>` / WAAPI / CSS](https://react.dev/blog/2026/09/09/react-19-3) | 浏览器原生 / — | ✓ React 19.3 稳定 | 浏览器演进 | 0KB | 微交互/可选页级增强 |
| 动画 | ScrollTrigger | GSAP 插件 | — | 活跃 | +18KB | 不用于步进导航 |
| 可视化 | [D3 子包](https://d3js.org/) | 7.9.2 / ISC | 无需 React 绑定；Next 客户端渲染 | 活跃 | ~21.6KB（4 子包） | **主选** |
| 可视化 | [@visx](https://airbnb.io/visx/) | 4.0.0 / MIT | ✓ peers React 18/19；Next client | 活跃 | 依赖多 | 备选（React 原语） |
| 可视化 | [Recharts](https://recharts.org/) | 3.11.3 / MIT | ✓ peers 至 React 19；Next client | 活跃 | 181.6KB UMD | 不选 |
| 可视化 | [Nivo](https://nivo.rocks/) | 0.99.0 / MIT | ✓ peers 至 React 19；Next client | 发版慢（2025-05 最新） | 入口 5.4KB + 重依赖 | 不选 |
| 可视化 | [Observable Plot](https://observablehq.com/plot/) | 0.6.19 / ISC | 非 React；无 peer | 活跃 | 69.4KB UMD | 不选 |
| 可视化 | [uPlot](https://github.com/leeoniya/uPlot) | 1.6.32 / MIT | 非 React；无 peer；Next client | npm 2025，仓库活跃 | 22KB | 仅时间序列候选 |
| UI | [Tailwind CSS](https://tailwindcss.com/) | 4.3.5 / MIT | 无关；Vite 插件支持 Vite 8 | 活跃 | 无运行时；仅 CSS | **主选** |
| UI | [shadcn/ui](https://ui.shadcn.com/) | CLI 4.24.1 / MIT | ✓；Base UI 默认，Radix 可选 | 活跃 | 拷入组件；按需 | 按需使用 |
| UI | [Radix UI](https://www.radix-ui.com/) | 1.10.0 / MIT | ✓ peers 至 React 19 | 活跃 | 按需 | 可选原语 |
| UI | [Base UI](https://base-ui.com/) | 1.10.0 / MIT | ✓ peers React 17–19 | 活跃 | 按需 | 可选原语（shadcn 默认） |
| UI | [Ant Design](https://ant.design/) | 6.7.5 / MIT | ✓ React >=18（v6 无需 19 patch） | 活跃 | 52.3MB unpacked | 不选 |
| UI | [MUI](https://mui.com/) | 9.6.0 / MIT | ✓ peers React 17–19 | 活跃 | 8.7MB + Emotion | 不选 |
| 工程 | [Vite](https://vite.dev/) | 8.4.6 / MIT | 配 React 19.3；无需特殊 Motion 配置 | 活跃 | 开发依赖 | **主选** |
| 工程 | [Next.js](https://nextjs.org/) | 16.5.3 / MIT | ✓ peers React 19；客户端组件 | 活跃 | 重 | 仅现有站点集成 |
| 工程 | [TypeScript](https://www.typescriptlang.org/) | 7.1.2 / Apache-2.0 | — | 活跃 | 编译期 | **主选** |
| 工程 | [Zustand](https://zustand.docs.pmnd.rs/) | 5.1.1 / MIT | ✓ peer React >=18 | 活跃 | 极小 | 可选 |
| 工程 | [XState](https://stately.ai/docs/xstate) | 5.33.5 / MIT | 无关 | 2026-12-06 发版 | 小→中 | 当前不需要 |
| 字体 | Noto Sans SC / JetBrains Mono | Fontsource 6.0.0 / OFL-1.1 | — | 活跃 | Noto 包 11.8MB；Mono Latin 38.5KB | 自托管/按需 |

---

## 10. 主要来源

### 10.1 动画

- Motion 安装/兼容（React >=18.2，Next、Vite）：<https://motion.dev/docs/react-installation>
- Motion 减小包体（默认 33KB，LazyMotion 5KB + features）：<https://motion.dev/docs/react-reduce-bundle-size>
- Motion 15 升级指南（SVG 样式、layout/drag 按需、AnimatePresence inert）：<https://motion.dev/docs/react-upgrade-guide>
- Motion SVG 描边（`pathLength`/`pathSpacing`/`pathOffset`）：<https://motion.dev/docs/react-svg-animation>
- Motion + Tailwind（不要混用 `transition-*`）：<https://motion.dev/docs/react-tailwind>
- Motion+ 付费范围：<https://motion.dev/plus>
- Motion 15 已知问题：#4197 <https://github.com/motiondivision/motion/issues/4197> ；#4199 <https://github.com/motiondivision/motion/issues/4199> ；#4176 <https://github.com/motiondivision/motion/issues/4176> ；#4190 <https://github.com/motiondivision/motion/issues/4190> ；#4189 <https://github.com/motiondivision/motion/issues/4189> ；#4159 <https://github.com/motiondivision/motion/issues/4159> ；#4149 <https://github.com/motiondivision/motion/issues/4149> ；PR #3860 <https://github.com/motiondivision/motion/pull/3860>
- Motion changelog（15.0.0 2026-11-18）：<https://motion.dev/changelog> ；npm 15.0.3（2026-12-15）：<https://www.npmjs.com/package/motion/v/15.0.3>
- Motion npm：<https://www.npmjs.com/package/motion/v/15.0.3>
- GSAP Standard License：<https://gsap.com/community/standard-license/>
- GSAP Pricing（免费声明）：<https://gsap.com/pricing/>
- GSAP & React（useGSAP、contextSafe、SSR）：<https://gsap.com/resources/React/>
- GSAP npm：<https://www.npmjs.com/package/gsap/v/3.15.1>
- react-spring：<https://www.react-spring.dev/docs> ；npm <https://www.npmjs.com/package/@react-spring/web/v/10.1.2>
- auto-animate：<https://www.npmjs.com/package/@formkit/auto-animate/v/0.11.0>
- Theatre.js：<https://www.npmjs.com/package/@theatre/core/v/0.7.2> ；<https://www.npmjs.com/package/@theatre/studio/v/0.7.2> ；<https://github.com/theatre-js/theatre>
- React 19.3（ViewTransition 稳定）：<https://react.dev/blog/2026/09/09/react-19-3>
- 体积参考：Motion 文档；GSAP/D3/Plot/uPlot/Recharts 发布文件 min+gzip 实测（unpkg / jsDelivr，2026-12-26）；react-spring 用 Bundlejs（<https://deno.bundlejs.com/?q=%40react-spring%2Fweb> ，2026-12-26）实测 25.2KB gzip；Motion 全入口 75.2KB 为 Bundlejs 实测。

### 10.2 可视化

- D3：<https://www.npmjs.com/package/d3/v/7.9.2> ；<https://github.com/d3/d3> ；子包 npm 与 `@types/d3-*` 已在上文列出版本
- @visx：<https://www.npmjs.com/package/@visx/xychart/v/4.0.0> ；<https://github.com/airbnb/visx>
- Recharts：<https://www.npmjs.com/package/recharts/v/3.11.3> ；<https://github.com/recharts/recharts>
- Nivo：<https://www.npmjs.com/package/@nivo/scatterplot/v/0.99.0> ；<https://github.com/plouc/nivo>
- Observable Plot：<https://www.npmjs.com/package/@observablehq/plot/v/0.6.19> ；<https://github.com/observablehq/plot>
- uPlot：<https://www.npmjs.com/package/uplot/v/1.6.32> ；<https://github.com/leeoniya/uPlot>
- D3 TypeScript 类型包（示例）：<https://www.npmjs.com/package/@types/d3-scale/v/4.0.9>

### 10.3 UI、字体、工程

- Tailwind 安装（Vite）：<https://tailwindcss.com/docs/installation/using-vite>
- Tailwind 兼容性：<https://tailwindcss.com/docs/compatibility>
- shadcn/ui Vite 安装：<https://ui.shadcn.com/docs/installation/vite>
- shadcn/ui Base UI 默认公告（2026-07-02）：<https://ui.shadcn.com/docs/changelog/2026-07-base-ui-default> （源文件：<https://github.com/shadcn-ui/ui/blob/main/apps/v4/content/docs/changelog/2026-07-base-ui-default.mdx>）
- Base UI Releases：<https://base-ui.com/react/overview/releases>
- Radix UI：<https://www.radix-ui.com/> ；npm <https://www.npmjs.com/package/radix-ui/v/1.10.0>
- Ant Design v5→v6 升级说明（React 19 不再需要 patch）：<https://ant.design/docs/react/migration-v6>
- MUI：<https://mui.com/> ；npm <https://www.npmjs.com/package/@mui/material/v/9.6.0>
- Noto Sans SC：<https://www.npmjs.com/package/@fontsource-variable/noto-sans-sc/v/6.0.0>
- JetBrains Mono：<https://www.npmjs.com/package/@fontsource-variable/jetbrains-mono/v/6.0.0>
- Vite 8 公告（Rolldown、Node 要求、安装体积）：<https://vite.dev/blog/announcing-vite8>
- Vite CLI（dev/build/preview，preview 非生产服务器）：<https://vite.dev/guide/cli.html>
- Vite 静态部署：<https://vite.dev/guide/static-deploy>
- Next.js 静态导出：<https://nextjs.org/docs/app/guides/static-exports>
- TypeScript 7.0 公告：<https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/>
- MDN：file:// 本地文件与 CORS：<https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS/Errors/CORSRequestNotHttp>
- MDN：Server-sent events（单向、HTTP/1.1 连接限制）：<https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events/Using_server-sent_events>
- Vite single-file 插件：<https://www.npmjs.com/package/vite-plugin-singlefile/v/2.3.4>
- 其余版本依据：React npm <https://www.npmjs.com/package/react/v/19.3.1> ；Next npm <https://www.npmjs.com/package/next/v/16.5.3> ；Zustand npm <https://www.npmjs.com/package/zustand/v/5.1.1> ；XState npm <https://www.npmjs.com/package/xstate/v/5.33.5> ；umap-js npm <https://www.npmjs.com/package/umap-js/v/1.4.0>
- npm registry（版本、license、peerDependencies、engines、unpackedSize、发布时间）查询日 2026-12-26；各包页面链接见上。GitHub 仓库 activity（pushed_at）查询日 2026-12-26。

> 说明：本报告未搭建应用进行性能实测；体积是库级参考值。真正提交前应在目标机器上用 `vite build` 的产物重新统计首屏 JS/CSS/数据/字体，并做 Chrome + Firefox 的动画验收。
