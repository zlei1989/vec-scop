# 站点考古：“AI 研发工程师五级评估”网页

调查时间：2026-12-26（Asia/Shanghai）
调查范围：只读。未修改或恢复工作区里的任何文件。

## 0. 结论

1. **源码不在磁盘上了，而且是被有意删除的。** 2026-12-25 15:09:37，前一个 DSH 会话按用户“删掉这些html吧，我和想要的差太多了”的要求，用 `rm -rf` 删除了整个 `web/` 目录和 `PRODUCT.md`。删除命令先做了 `realpath` 校验，并非误删或移动。`rm -rf` 不经过废纸篓。
2. **它不是 React/Vite 项目。** 原站点是纯静态 HTML + CSS + 原生 JavaScript，共 5 个生产文件，没有 `package.json`、锁文件、构建脚本、npm 依赖或外部字体。前一个会话在 `PRODUCT.md` 里也明确写了 `delegated: static HTML/CSS/JS`。
3. **最终源码可以从会话日志精确重建。** 我在 DSH 会话记录中找到了完整初始文件（`write` 工具参数）和后续 18 组修改脚本，按顺序重放后得到最终 5 个文件。复渲染的目录页截图与会话中保留的最终附件逐字节一致（同为 162,989 字节）。临时重建结果在 `/tmp/site-recovery/final/web/`（不在工作区）。
4. **浏览器里的两个标签页是旧版本。** 当前 DOM 快照里的“研发 / 五级评估”“版本 1.0 …”“附录 …”等文案，在 14:54 就已从源码删除；最终页面只剩 AI 方块标记和页面 tag。不要把这些旧元素当成用户当前要求的内容。
5. **建议新页面用 React 重建，见 §7。** 视觉语言可以复用；原 HTML/CSS 不应直接当新项目外壳，旧站也只有“目录 + 第 1 章”两页。

## 1. 站点是怎么消失的

### 1.1 关键时间线

| 时间 | 事件 |
|---|---|
| 2026-12-25 14:04 | DSH 会话 `session-018ca39e-a23a-42a7-a9bf-f611b22dd50f` 开始，用户要求把评级思路写成 md。 |
| 14:27 | 用户要求做交互网页：“每个章节一页，先做‘目录’+‘第1章、评分标准’页面风格参考图片”，并要求运行展示。 |
| 14:28–14:44 | 生成 `web/`，启动 `python3 -m http.server 4173`，用无头 Chromium 截图和 CDP 验收。 |
| 14:54 | 用户要求删掉品牌文字、副标题、版本行、附录提示和几段“空话”；助手照做。当前浏览器里的文案属于这一时刻之前的旧版本。 |
| 14:57–15:03 | 把反面论述改成问号 tooltip（最终共 14 个）。 |
| 15:04–15:06 | 最后一轮内容精简（1.1 区块）、按钮边框和卡片高度调整。 |
| 15:09:22 | 用户：“删掉这些html吧，我和想要的差太多了，搞不动。我先手改 md 再重新生成 html。” |
| 15:09:37 | 助手执行 `rm -rf web`、`rm -f PRODUCT.md`；真实路径校验通过。 |
| 16:27–16:49 | 用户继续改 md、补参考资料附录；**没有**重新生成网页。 |
| 2026-12-26 17:24 | 新会话开始做 React 分步交互演示；`ls web/` 仍然报 `No such file or directory`。 |

### 1.2 删除证据

删除调用位于会话 `session-018ca39e-…` 的 `turn 7 / step 3`，描述为 “Remove generated web pages and design artifact”，命令要点：

```sh
[ "$(realpath "$web")" = ".../人才画像/web" ]
[ "$(realpath "$prod")" = ".../人才画像/PRODUCT.md" ]
rm -rf "$web"
rm -f "$prod"
```

随后 4173 端口的 HTTP 服务不再监听；`web/` 当前不存在。没有 `git` 版本可回退（该目录是新建的，未见仓库提交记录）。

### 1.3 实际检查过的位置

| 位置 / 方法 | 结果 |
|---|---|
| 工作区根目录 `ls -la` | 无 `web/`、无 `PRODUCT.md`；只有 md 文档、`页面风格.png`、`.research/`、`.tools/` 和日志目录。 |
| `/Users/zhanglei1120/Workspaces`（4 层内按名称找 `chapter-01.html` / `index.html`） | 无 `chapter-01.html`；只有 5 个无关项目里的 `index.html`。 |
| `/Users/zhanglei1120/Workspaces/tmp`、`/tmp` | 无站点源码。 |
| `~/.Trash` | 无可匹配文件；后续 `ls ~/.Trash` 被沙箱拒绝，无法完全复核。删除方式本身是 `rm -rf`，不经过废纸篓。 |
| `~/Downloads`、`~/Desktop`、`~/Documents` | 无相关站点；Downloads 只有无关扩展的 `index.html`。 |
| 内容 grep（`AI 研发工程师五级评估方案`、`讲师提示`、`chapter-01.html`） | Workspaces/tmp/Workspaces 下无命中。 |
| Spotlight（`mdfind`） | 只命中 md 文档、Cursor 的 md 历史稿和少量无关大文件，无站点 HTML。 |
| Cursor History | `…/Cursor/User/History/32e273fc/` 有 24 个 md 历史版本（资源指向 `用AI做研发的五级能力评估方案.md`），无 HTML/CSS/JS。 |
| 其他磁盘 | `/Volumes` 只有 `Macintosh HD`，无外接盘。 |
| DSH 会话与附件 | 找到完整生成记录；QA 截图仍保存在 `~/.dsh/attachments/v1/objects/`。 |
| 4173 端口 | 无监听。 |
| APFS 本地快照 | 删除前存在 `2026-12-25-145938` 等本地快照；未挂载（需管理员权限）。即使挂载，14:59 的状态也不含 15:04–15:06 的最终改动，会话重放更完整。 |

## 2. 源码与文件清单

### 2.1 最终源码重建结果

重建方式：解压 `/Users/zhanglei1120/.dsh/sessions/--Users-zhanglei1120-Workspaces-tmp-~4EBA~624D~753B~50CF--/session-018ca39e-a23a-42a7-a9bf-f611b22dd50f/session.v4.jsonl.zstd`，取初始 `write` 内容，再按顺序重放 18 组 `python3` 替换脚本。临时副本：

```text
/tmp/site-recovery/final/web/
/tmp/site-recovery/initial/web/   # 初始版本，用于对比
/tmp/site-recovery/patches/       # 抽取出的修改脚本
```

生产文件：

| 文件 | 最终字节数 | 行数 | SHA-256（前 12 位） | 作用 |
|---|---:|---:|---|---|
| `web/index.html` | 7,416 | 135 | `23e2a6435e55` | 目录页 |
| `web/chapter-01.html` | 18,037 | 267 | `3c73efb62bc5` | 第 1 章 |
| `web/assets/styles.css` | 29,405 | 1,731 | `c0c2918e94f8` | 全站设计系统 |
| `web/assets/app.js` | 8,317 | 266 | `6148c6f1cf0e` | 导航、全屏、tooltip、滚动监听 |
| `web/assets/favicon.svg` | 291 | — | `dd391fc6ae50` | 朱红底白字 AI 图标 |

QA / 临时文件（不属生产依赖）：

- `web/review/capture.mjs`：无头 Chromium/CDP 截图与交互测试脚本。
- `web/review/*.png`：桌面/移动端截图（已随 `web/` 删除，但多数截图的读取副本仍保存在 DSH 附件库）。
- `PRODUCT.md`：3,647 字节的设计/产品简报，含 `Stack: delegated: static HTML/CSS/JS`。也已删除。

### 2.2 技术栈判定

- **纯静态多页站点**，每个页面一个 HTML 文件；无模板、无路由、无状态管理。
- **没有** `package.json`、`vite.config.*`、`tsconfig.json`、锁文件、`node_modules`、打包产物、测试框架或组件库。
- 样式为手写 CSS（约 29 KB），脚本为单个 IIFE，无模块导入。
- 交互用少量原生 DOM API：`window.location.href`、Fullscreen API、IntersectionObserver 不需要（用 scroll 事件自写 scrollspy）、`requestAnimationFrame`、`matchMedia`。
- 字体只用系统字体栈；无外部网络请求。
- 本地运行命令是 `python3 -m http.server 4173 --bind 127.0.0.1`（在 `web/` 内）。Node 只被人工 QA 脚本使用，不参与站点运行。
- 使用 CSS `@view-transition`、`text-wrap: balance/pretty`、`:focus-visible`、`clamp()` 等现代特性；不支持时退化为普通跳转。

## 3. 页面骨架

### 3.1 目录页 `index.html`

```text
body[data-page="toc"][data-prev=""][data-next="chapter-01.html"]
  a.skip-link
  header.topbar
    .brand > .brand-mark "AI" + .page-tag "目录"
    .topbar-actions > a.key-hint "M 目录" + button.key-hint "F 全屏"
  main.home-main > .page-shell
    section.hero > h1.display
    section.toc-panel
      table.toc-table（6 行：.toc-row.is-open + 5 个 .is-locked）
  footer.site-footer
    .footer-progress
    .page-count "01 / 02"
    nav.footer-nav（上一页禁用“已是第一页”；下一页“第1章 评分标准”）
  .toast
```

### 3.2 章节页 `chapter-01.html`

```text
body[data-page="chapter-01"][data-prev="index.html"][data-next=""][data-locked-next="第2章 L1"]
  a.skip-link
  svg.icon-sprite > symbol#icon-help
  header.topbar（同目录页，page-tag = “第1章 评分标准”）
  main.chapter-main > .page-shell
    header.chapter-heading
      h1.chapter-title（“评分标准：五级怎么分”，后半朱红）
      p.tagline（“先定尺子，再量人。”）
    nav.section-nav（4 个锚点：1.1–1.4）
    section#s-1-1.chapter-section → h2 + .positions（四列）
    section#s-1-2 → h2 + table.score-table（L1–L5 五行）+ .score-notes（三列）
    section#s-1-3 → h2 + .thesis + .actions（01–04 两列）+ .log-note
    section#s-1-4 → h2 + table.misread-table（五行）
    aside.insight-band（“本页结论”）
  footer.site-footer（02 / 02，上一页“目录”，下一页禁用“第2章 L1”）
  .hint-tooltip + .toast
```

### 3.3 组件词汇

| 组件 | 类名 / 形式 | 说明 |
|---|---|---|
| 顶栏 | `.topbar` + `.key-hint` + `kbd` | 吸顶 64px；左 AI 方块 + 页签，右 M/F 提示 |
| 页脚 | `.site-footer` + `.footer-progress` + `.page-count` + `.footer-nav` | 固定 68px；2px 进度线、页码、圆形箭头 |
| 目录表 | `.toc-table` / `.toc-row.is-open` | 当前行粉底 + 3px 左侧红线；其余“下一版” |
| 小节导航 | `.section-nav` | 吸顶在大标题下方，当前项红色 2px 下划线 |
| 四位置 | `.positions` / `.position` | 四列，顶线 + 竖分隔线，不是卡片 |
| 评分表 | `.score-table` | 5 列；行底色由纸白逐级过渡到浅粉 |
| 评分说明 | `.score-notes` / `.score-note` | 三列，顶部 1px 线 |
| 步骤列表 | `.actions` / `.action` | 01–04 红色序号 + 标题/正文，两列 |
| 日志证据条 | `.log-note` | 96px 标签列 + 暖白正文，上下细线 |
| 结论条 | `.insight-band` | 96px 朱红块 + 黑字结论条 |
| 提示气泡 | `.hint` / `.hint-icon` / `.hint-tooltip` | 问题图标 + 深色浮层 |
| 轻提示 | `.toast` | 底部黑色小条，用于“下一章还没制作” |

## 4. 设计令牌

### 4.1 颜色

最终 `:root`（重建自最后补丁）：

```css
:root {
  --bg: #fbf8f3;
  --bg-deep: #f5eee5;
  --paper: #fffdfb;
  --ink: #171614;
  --muted: #6e6257;
  --muted-2: #7b6f63;
  --rule: #e8ded3;
  --rule-strong: #d8c9ba;
  --red: #c73525;
  --red-dark: #a92a1e;
  --red-soft: #d45345;
  --pink: #fbe9e5;
  --pink-deep: #f6d9d3;
  --cream: #f4ebe2;
  --cream-2: #f9f3ec;
  --footer-h: 68px;
  --topbar-h: 64px;
  --page-max: 1240px;
  --gutter: clamp(20px, 4.6vw, 58px);
  --font-sans: "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", sans-serif;
  --font-latin: "Avenir Next", "Helvetica Neue", Arial, sans-serif;
  --font-mono: "SFMono-Regular", "SF Mono", Menlo, Consolas, monospace;
}
```

其他用法：

- 页面底色：`--bg` + 两处极淡的朱红径向渐变（右上 7.5%，左下 3.5%）。
- 正文 / 标题：`--ink`；次级文字 `--muted` / `--muted-2`；线 `--rule` / `--rule-strong`。
- 强调唯一使用 `--red`；深红 `--red-dark`、软红 `--red-soft` 作为辅助。
- 评分表行底色：`#fffdfb → #fef8f5 → #fdf3ef → #fcefea → #fbeae5`；悬停 `#f8e1dc`；表头 `--cream`。
- 参考图 `页面风格.png` 采样：白底 `#ffffff`、朱红 `#c73425`、近黑 `#191b21`、浅粉 `#fbe9e6`、斑马灰 `#f6f6f8`、分隔线 `#ececef`。站点把它转译成了更暖的纸色。

### 4.2 字体与字号

| 层级 | 字号 | 字重 / 行高 / 字距 |
|---|---|---|
| 正文 | 17px（clamp 16–18） | `line-height: 1.75`；章节正文 1.85 |
| 目录大标题 `.display` | `clamp(48px, 5.55vw, 88px)`；≤760px 用 `clamp(43px, 10.8vw, 70px)` | 700 / 1.03 / `-0.055em` |
| 章节标题 `.chapter-title` | `clamp(40px, 5.35vw, 82px)`；移动端 `clamp(37px, 8.7vw, 58px)` | 700 / 1.05 / `-0.055em` |
| 章副题 `.tagline` | `clamp(19px, 2vw, 27px)`，朱红 | 500 / 1.25 / `-0.015em` |
| 小节标题 `h2` | `clamp(29px, 3.5vw, 45px)` | 650 / 1.15 / `-0.035em` |
| 论点句 `.thesis` | `clamp(26px, 3vw, 40px)` | 650 / 1.2 / `-0.04em` |
| 目录行标题 | `clamp(17px, 1.55vw, 22px)` | 600 / 1.28 / `-0.025em` |
| 目录描述 | `clamp(12.5px, 1.12vw, 15px)` | 400 / 1.55 |
| 表格表头 | 11px | 500 / 1.4 / `0.1em`，浅奶油底 |
| 表格正文 | `clamp(13px, 1.07vw, 14.5px)` | 400 / 1.65 |
| 页脚页码 | 11px，当前值 14px | Avenir Next，`tabular-nums` |
| 快捷键 `kbd` | 11px | 600 / 1；1px 边框，3px 圆角 |

字体选择：中文全部走 PingFang SC 系统栈；数字、页码、拉丁字母用 Avenir Next；日志/代码类内容应使用 `--font-mono`（旧页未实际用 mono，新页做日志演示可直接采用）。

### 4.3 版式与间距

- 版心 `max-width: 1240px`；左右 gutter `clamp(20px, 4.6vw, 58px)`。
- 文本行宽约 900px；标题区约 1120–1150px。
- 顶栏 64px（移动端 56px）；页脚 68px（移动端 64px）；两者固定/吸顶。
- 上边距：主页 `clamp(30px, 5.5vh, 60px)`；章节页 `clamp(30px, 5vh, 58px)`。
- 目录表与标题间距 `clamp(26px, 4.6vh, 44px)`；小节间距 72px，段内上内边距 44–58px。
- 四位置卡片高 106px；每格左右 20px；评分表 cell 上下 14px、左右 13px；首列左缩进 18px。
- 结论/日志条标签列固定 96px。
- 响应断点：**1040 / 860 / 760 / 460px**。860px 以下目录表变成带 `data-label` 的堆叠块；760px 以下表格变成带 92px 标签列的块；460px 以下隐藏不必要文案。

### 4.4 边框、圆角、阴影、动效

- 没有卡片式圆角和厚重阴影。主要靠 1px 分隔线、顶部粗 1px 线、红色 2px 进度/下划线建立层级。
- 圆角仅用于：`kbd` 3px；页脚箭头 32px 圆形；提示图标 20px 圆形。
- 主阴影仅一处：tooltip `0 12px 30px rgba(23, 22, 20, 0.2)`；另有目录当前行 `inset 3px 0 0 var(--red)`。
- 过渡：颜色/背景 0.16–0.24s ease；进度宽度 0.45s `cubic-bezier(0.22, 1, 0.36, 1)`；页面切换 0.28s；`prefers-reduced-motion` 下全部压到 0.01ms。
- 图标全部内联 SVG：13px 箭头、15px 问号、1.4px 描边；favicon 是 64×64 朱红方块内的白色 AI。

## 5. 交互

### 已实现

- **键盘**：`M` 返回目录（目录页则回到顶部）；`F` 切换全屏；`← / →` 上一页/下一页；输入框、组合键、编辑区域不触发。
- **锁定项提示**：章节页下一章不存在时按 `→`，弹 toast “第2章 L1 还没有制作，下一版开放。”。
- **目录行点击**：整行可点；选中文本时不触发；标题链接保留键盘可达性。
- **吸顶小节导航**：scroll 时用 `requestAnimationFrame` 计算当前位置，更新 `.is-active` 和 `aria-current`；点击平滑滚动。
- **全屏**：兼容 `webkit*`；按钮 `aria-pressed` 与文字“全屏/退出全屏”同步。
- **问号 tooltip**：最终 14 个；hover / focus / click 都可打开，Escape 或滚出关闭；浮层 `role="tooltip"`，自动计算位置，避免超出视口。
- **参考图未实现**：`N 讲师提示` 快捷键、第 2–6 章、附录页从未制作；页脚 42 页分页/分段进度也只存在于参考图，站点版本是 01/02 与 2px 连续进度条。源码里也没有任何“讲师提示”内容。
- 页脚进度条的宽度是写在 HTML 里的 50%/100%，**不是**按滚动动态计算；小节进度条在开发中途被去掉。新 React 项目里建议改成真正的当前步骤进度。

### 可访问性与工程细节

- skip link、`sr-only` caption、表格 `scope`、`aria-label`、`aria-live` toast、`:focus-visible`、`prefers-reduced-motion`、打印样式（隐藏 chrome、展开内容）。
- 目录页整行的 `data-row-href` + 键盘链接双通道；表格移动端用 `data-label` 显示字段名。
- 使用原生 Fullscreen API 与 view transitions；无第三方脚本，无网络请求。

## 6. 旧浏览器 / DOM 快照的偏差

当前浏览器标签打开的是 `file:///…/人才画像/web/index.html`，但自 15:09 起该路径已不存在；标签内是早先加载到内存的旧 DOM。具体偏差：

- DOM 中的“研发 / 五级评估”品牌文字、“AI 研发工程师五级评估方案 / 从补全一段代码…”、“版本 1.0 · 2026 年 12 月…”、“附录 评估流程 · 记录表 · …”、两段“空话”，都在 14:54 被用户要求删除。最终源码只剩 `AI` 方块标记、`目录`/`第1章 评分标准` 页签、主标题和表格。
- DOM 中的第一段“评估一个人用 AI 做研发，很容易被三样东西带偏…”和“这四个位置合起来…”也在后续删除；最终 1.1 只保留“判断等级，先看四个位置。”。
- 最终页面的目录已没有 insight-band；章页还有一个 insight-band。
- 因此，拿 DOM 快照作为“当前设计”会复活用户明确删掉的元素。视觉语言应以最终源码和 `页面风格.png` 为准，内容应以当前 md 为准。
- 前一个会话里最后一次读取的章节 1440 截图也可能是旧文件（该轮只重截了 1024 宽），说明“会话里读到的图”也不总是最终状态；本报告的源码结论来自补丁顺序重放。

## 7. 复用建议

### 推荐：新做 React 页面，复用视觉系统，不直接复用旧站外壳

理由：

- 旧站是纯静态、多页、无构建；新需求（分步动画 + 向量/UMAP 可视化）需要 React 状态与动画能力，二者天然不同。
- 用户删旧站的理由是“和想要的差太多”，并主动选择“手改 md 再重新生成”；直接恢复旧文件会违背用户意图，也会打断旧站删除的决定。
- 旧站只有目录 + 第 1 章，章节内容已经落后于当前 md 标题和正文。
- 但色彩、字体、表格、红色序号、纸面底色、细线版式、tooltip、页脚分页这套设计语言完整、经过多轮视觉验收，值得直接继承。

建议落地方式：

1. 把 §4 的 CSS 变量放进 React 项目全局样式；不要引入外部字体，保留中文字体系统栈（跨平台时可以补 Noto Sans SC）。
2. 用 React 组件重建，而不是复制旧 HTML：`DeckShell`（顶栏/页脚）、`StepNav` / `Progress`、`Hint`（`{tip}` 子元素 + 深色浮层）、`DataTable`（奶油表头 + 淡粉色行）、`NoteBand`（朱红标签条）、`ActionList`（01–05 红号步骤）。
3. 当前“日志 → 标签 → 向量 → UMAP → 相似度 → 评级”的演示，可以继续用大字号黑色标题 + 朱红强调；每一步用一个 01–05 编号，底部分段进度或细条，避免做成一堆通用圆角卡片。这组设计最适合“演示型阅读”，不是仪表盘。
4. 如果用户仍要参考图里的 `N 讲师提示`：做一个右侧抽屉或浮层，快捷键 `N`；旧站没有该功能，讲师提示文案需要用户提供或从当前 md 提炼。
5. 如果要做回原站点：技术上可从 `/tmp/site-recovery/final/web` 或会话重放恢复，但应先征得用户确认；并注意旧内容只有两页，且第 2–6 章从未实现。
6. 当前 React 项目可能要求“调研动画库/数据可视化库/组件库”；从设计一致性看，优先轻量方案（CSS 变量 + Framer Motion / React Spring 等），避免引入会覆盖表格、字体和红色体系的大型 UI 套件。任何库都要服务这套“白底/暖纸、朱红、细线表格”的视觉，而不是把它替换成通用后台样式。

## 8. 需要用户确认或补充

1. **是否确认放弃旧网页**（已删除），新项目只沿用视觉语言？若想找回旧两页，是否可以恢复到工作区？
2. 新页面是否采用参考图的完整 chrome：`M 目录`、`N 讲师提示`、`F 全屏`、42 页式页码和分段进度？还是沿用旧站最终的 `M/F`、`01/02`、2px 进度条？参考图和旧站并不相同。
3. **讲师提示（N）文案**：工作区和旧源码中都不存在，需要用户提供。
4. **新页面的页数/步骤数**：当前演示是日志处理流程，不是 6 章评估文档；需要确定页脚显示的是步骤还是章节。
5. **React 技术约束**：Vite/Next？React 版本、包管理器、是否需要公司组件库/设计系统、目标浏览器、是否必须能双击 `file://` 打开。
6. 顶栏品牌：用户曾删掉“研发 / 五级评估”字样；新页面是否恢复品牌文字，还是只保留 AI 方块标记和当前步骤名？
7. 内容来源：以当前 `用AI做研发的五级能力评估方案.md` / 日志识别文档为准；旧页面文案不应回填。

## 9. 证据索引

- 构建会话：`session-018ca39e-a23a-42a7-a9bf-f611b22dd50f`（2026-12-25 14:04–16:49）。
- 初始 `write` 文件、全部修改脚本、首页 `/tmp/site-recovery/final` 均在本次调查临时目录。
- 会话最终截图附件（仍保存在 DSH 附件库）：
  - 目录页：`sha256:9202281c723b7f4c2a89eec91c89c0c76396e4ce28bf9095315470c7a1ad3ba4`（1440×900，162,989 字节）。
  - 第 1 章首屏：`sha256:385a3f25141152de342a1dba31669a5ac7b139801a05c0bfb66bb91b4772e4b2`（1440×900）。
  - 提示浮层：`sha256:be3258f8865de65139cd1935d571d30f3f8a1e6aa68e4b0192c75146c586b6ce`（1440×900）。
  - 移动端目录：`sha256:3a75fb89a8bdc1477aae8dd27784e75c3079fe15c799e752e7ff40935dae4ec9`（390×844）。
- 视觉参考：`/Users/zhanglei1120/Workspaces/tmp/人才画像/页面风格.png`（2234×1314；参考图的 chrome 与旧站最终实现不同，见 §5）。
- 当前会话在 2026-12-26 17:24 后也确认 `web/` 不存在；新任务为 React 分步交互演示。
