# 从日志，到等级

一个可点击的 React 讲解页：把一次真实的模型调用快照，拆成消息、人 / 仓库 / 分支、动作标签、语义标签、顺序数组，最后只走到证据支持的**候选 L2**。另有一条独立的标签库构建流水线，把 HDBSCAN 和 LLM 命名单独讲清楚；顶部新增了“评估标准”入口，按 6 个章节页 + 附录页翻阅。

![封面](docs/cover.png)

这个 app 现在是 VecScope 仓库的一部分（`apps/idea`），同时保留它自己的纸本编辑视觉系统。VecScope 主工作台（`apps/web`）采用同一套视觉语言，主工作台的设计系统见 [DESIGN.md](../../DESIGN.md)。

## 打开

本地预览：<http://127.0.0.1:5173/>

```bash
# 在仓库根目录
pnpm install
pnpm dev:idea
```

生产构建与预览：

```bash
# 在仓库根目录
pnpm build:idea
pnpm preview:idea
```

重新生成页面数据（读取原始样本日志目录，写入 `public/data/`）：

```bash
# 指向包含三个 trace 目录的原始样本根目录
IDEA_SAMPLE_ROOT=/path/to/samples pnpm --filter @vec-scope/idea data
```

仓库里只保留匿名化后的 `public/data/`；原始样本日志不随 app 提交。

## 看什么

- **独立首页**：站点根路径 `/`（无 hash）不显示顶栏、页脚与进度条；左侧大标题、副标题与「开始」，右侧三章导航（评估过程 / 评估标准 / 标签库构建），右上角悬浮目录 / 全屏。旧地址 `#/main/cover` 仍会落到首页，并把地址改回 `/`。
- **主线 15 幕**：总览 → 取数（两份 maas / 重叠 / 结构）→ 归集（证据 / 树）→ 动作（规则）→ 语义（话语 / 向量 / UMAP / 匹配 / 顺序数组）→ 判定（门槛 / 过关 / 候选 L2）。
- **标签库 8 幕**：起点 → 抽取 → 向量 → UMAP → 密度 → 簇与噪声 → LLM 命名 → 入库。
- **评估标准 7 页**：第 1 章评分标准、L1–L5 五个等级、附录，一页一章。每页沿用评估过程的场景头、过关线、三列依据与页脚页码；第 1 章是五级评分表，等级页是工具 / 工作方式 / 日志三栏，附录页列出参考资料。
- **交互**：流程内页用 `←/→`、`PageUp/PageDown` 翻幕；`M` 目录；`F` 全屏；`R` 重播；`Esc` 关闭浮层。独立首页只响应 `M` / `F`，通过右侧三章导航或「开始」进入；首页不计入评估过程页码，评估过程从总览开始；流程内页顶部保留“首页”与三个流程入口，以及页脚、目录和场景内切换按钮。页脚只在内页显示：页码、样本内 / 示意语料标签、分段进度、重播与上/下一步。数据口径浮层及入口已移除，提示不再可点。
- **两个库**：人类输入 118 条 / 10 个簇 / 8 个噪声；模型输出 78 条 / 8 个簇 / 6 个噪声；`minClusterSize = 5`。这些是示意语料，不是主线真实日志的一部分。

## 数据与演示边界

- **真实**：maas-in / maas-out 两份日志的请求与响应结构、775 条消息与 401 次工具调用、人和仓库分支的推断链（归集时才点名）、工具动作规则、顺序数组、演示门槛检查逻辑。
- **示意**：1024 维向量、UMAP 坐标、余弦相似度、HDBSCAN 分簇、LLM 标签名与定义、标签库语料。页面标签、页脚提示与 ADR 都做了标记。
- **演示**：五级门槛摘自已确认的评估文档；“过关”是演示口径。只看了一个最终请求快照、一个任务；每个会话只取最后一份请求，最终请求本身已包含此前调用的内容；**没有人工复核**，所以结论只能叫“候选 L2”，不能叫正式等级。
- **规模与样本**：全量模型日志约亿级；这个文件夹里只抽了 3 个最终请求（6 份 maas）做方法演示。主流程页脚统一标“样本内”，总览写明全量规模；页面不编造全量精确数字。标签库的 118 / 78 是示意语料，不是样本统计；评估标准页是标准内容，不是样本数据。

页面中的人名、ERP、项目名、代码包前缀、主机和绝对路径已脱敏；项目名不进入页面，引文里统一以 `[项目]` 代替，归集树与证据表只展示人到仓库/分支的聚合。生成器在 `scripts/build_data.py`，只写匿名化后的 `public/data`；原始样本日志不随仓库提交，重新生成时用 `IDEA_SAMPLE_ROOT` 指向样本目录。

## 研究结论（摘要）

- 读取的是**最终请求快照**，不是完整会话；每个目录虽有 user-in/out 与 maas-in/out 四份文件，页面取数只读 `maas-in` / `maas-out` 两份，user 侧文件不参与。**模型每次调用都会带上此前的全部上下文**：同一会话里，第 3 次调用已经包含第 1、2 次的内容；因此每个会话只读最后一次调用的两份，最终请求里的历史 assistant 消息只处理一次，前面的调用不再读。样本里三个目录都只保留了各自最后一次调用，没有更早调用的请求文件可再核对字节数。
- 主线样本 A 与对照样本 B 的错误/权限/工具定义边界已分开核过；B 的 maas 侧是 Responses 映射，C 是标题生成侧调用，排除。
- 标签库采用的演示流程是：抽取 → Qwen3-Embedding → UMAP（降到 5–10 维供分簇，2D 图只用于看分布）→ HDBSCAN → LLM 起名 → 入库；**HDBSCAN 是重点**，参数只展示 `minClusterSize = 5`，其余不编造。标签中心是成员 1024 维向量的平均值；标签匹配用 1024 维向量与标签中心算余弦相似度。
- 主线的 UMAP 页展示同一个标签库：2D 图用于看当前输入与标签位置；分簇在 5–10 维降维空间，匹配在 1024 维空间。
- 技术选型按“自定义 SVG / Canvas + 状态动画”确定：React 19、Vite 8、TypeScript 7、Motion 15、D3 几何 / 比例子包、Tailwind 4；不引入图表库或组件库，数据预计算成 JSON。字号与字声部用自托管字体（Noto Sans SC、Manrope、JetBrains Mono，均为 SIL OFL），不依赖读者的 Avenir Next / PingFang SC / SF Mono。`file://` 会因 ES modules / CORS 失败，必须通过本地服务访问。

完整调研在 `research/`：

- `research/log-analysis-for-pipeline.md` —— 三份日志的真实结构、去重、归集与工具动作证据；
- `research/docs-analysis-for-pipeline.md` —— 评估文档与语义标注文档的规则、门槛、标签边界；
- `research/embedding-feasibility.md` —— 向量、UMAP、HDBSCAN 的可行性与示意边界；
- `research/site-archaeology.md` —— 被删除旧站的设计考古（只作参考，没有恢复旧站）；
- `research/webstack-research.md` —— 动画 / 数据可视化 / 组件库选型；
- `页面风格.png` —— 用户指定的纸本编辑风参考。

## 代码结构

```text
apps/idea/
  src/
    App.tsx                Deck shell、hash 路由、键盘、全屏与导航
    deck.ts                31 幕的元数据与流程定义
    scenes/                main/*、library/* 与 standard/* 的真实场景组件
    components/            SceneFrame、Plate、Directory、VectorGrid、LibraryScatter 等
    visuals/               SVG 线带、Canvas 1024 维栅格、D3 多边形 hulls
    lib/                   数据加载、事件序列、演示级判定、上下文
    styles/                令牌、页面壳、场景、视觉、标签库、紧凑高度适配
  scripts/
    build_data.py          从原始日志生成 public/data/atlas.json 与 library.json
    shot.mjs               Playwright 截图辅助
    qa.mjs                 全部 31 幕的版式 / 控制台扫描
    interaction-qa.mjs     关键交互断言（18 项）
    check-fixes.mjs        标签库点位的键盘/触摸读取与 UMAP 落点旅程检查
  public/data/             生成的匿名化数据（真实结构 + 示意向量/语料）
```

- 所有 31 幕都有真实组件；`PlaceholderScene` 只是异常兜底，不会出现在正常路径。
- `src/scenes/main/*`、`src/scenes/library/*` 与 `src/scenes/standard/*` 是主要阅读入口；`src/lib/levels.ts` 是逐级检查的单一来源。
- 1440×900 是主设计视口；1280×800 通过 `styles/compact.css` 压缩页眉页脚、间距与字号；390 宽会重排为单列并允许纵向滚动。

## 验证与边界

- `pnpm build` 通过（`tsc --noEmit` + Vite）。
- 全部 31 幕在 1440×900 与 1280×800 下均无控制台错误、无横向溢出且全部一屏；390 宽逐幕纵向滚动。
- 18 项交互断言通过：独立首页（三章导航、开始、悬浮目录、独立页码）、目录浮层、流程切换、事件选择传播、标签库切换、工具规则行切换示例、结构 tab、簇成员选择、LLM 命名选择、入库选择，以及评估标准 7 页章节入口与翻页。
- 独立视觉评审（Impeccable finish review）在上一版上给出 **ship**（首轮 6 项修复与 2 项回归，只覆盖这些修复与回归）；随后按用户要求删除反事实幕、把页脚压成一行；再移除数据口径悬浮页及其入口，并删除“动作带”幕（401 次调用，压成一条带子）。已重跑构建、版式与交互检查；detector 返回 `[]`。评估标准本轮按“一页一章”重做成 7 页，未另跑独立视觉评审。
- 取数口径：只读每个目录的 `maas-in/out`，user 侧文件不参与；封面 / 总览 / 取数三幕不提前出现 A / B / C，到归集证据页才点名。模型调用携带累计上下文：同一会话的后一次请求包含前面调用的内容，因此去重页从“只读两份，剥掉重复”重写为“只读两份，剥掉重叠”，每个会话只取最后一次调用；页内用 346 条历史 assistant、≥347 次调用、99.95% 缓存命中说明这层重叠。样本只保留各自最后一次调用，不虚构早期请求文件。
- 规模与项目口径：页面数字都是抽出的 3 个最终请求的样本内计数，主流程页脚统一标“样本内”，总览写“全量约亿级”；归集树和证据表不再显示项目名或逐项目示例，只保留人到仓库/分支的聚合；样本引文中的项目名改为 `[项目]`。原始全量日志与项目级证据不进入页面，也不外推成项目结论。
- 去重页本轮重写为「只读两份，剥掉重叠」：日志集 01 的最后请求含 775 条消息、346 条历史 assistant、至少 347 次调用；其 prompt 524,164 tokens 中 523,904 命中缓存（99.95%）。页内用 3 次调用的层叠示意说明“第 3 次包含第 1、2 次”，实际素材用最后请求的真实数字；份内 23 条注入、20 组逐字重复、另一份 maas-out 回显另计。1440 与 1280 下页面 stage 不滚动；截图 `.impeccable/review/desktop-dedupe.png`、`mobile-dedupe.png`。
- 语义页恢复两列式并分开显示：左列人类输入 H1–H7（7 段），右列模型输出 A1–A8（8 段），不混成一条流。两列行数与 EventRail 两行 H/A pips 列数不同（7 / 8）是真实数量差，不补行、不补列、不配对、不补 H8；EventRail 行首保留各自数量。该页与含 EventRail 的向量 / UMAP / 匹配页在 1440、1280 下 stage 不滚动，交互与构建检查通过。
- 标签库里 118 个散点可用 Tab 进入、方向键切换并读出原文；点击 / 触摸也会固定读数。UMAP 一幕把 1024 维栅格收成一个点，飞到当前输入的 UMAP 落点，再盖上红色语义标签；减少动态效果时直接呈现落点和标签。
- 无真实模型推理；无人工复核；标签库命名与向量是示意；结果只能是**候选 L2**。详细边界见 `docs/adr/` 与页内标签。

## 文档

- `PRODUCT.md` —— 产品定位、用户、约束与边界；
- `GLOSSARY.md` —— 证据链术语；
- `docs/adr/0001-demo-scope-and-illustrative-values.md`；
- `docs/adr/0002-mainline-sample-and-trace-limits.md`；
- `docs/adr/0003-illustrative-label-library-flow.md`；
- `docs/adr/0004-maas-only-ingest-and-anonymous-take.md`；
- `docs/adr/0005-cumulative-context-overlap.md`；
- `docs/adr/0006-sample-scope-and-project-agnostic-grouping.md`；
- `docs/adr/0007-human-assistant-streams-not-paired.md`；
- `.impeccable/surfaces/log-atlas-index-html.md` —— 本页方向契约；
- `DESIGN.md` 与 `.impeccable/design.json` —— 从成品提取的视觉系统与侧车。
