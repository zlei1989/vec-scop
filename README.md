# VecScope · 向量观测台

VecScope 是一个本地运行、单用户的**向量聚类与分类研究项目**，当前以 JSONL 文本数据为首个入口：导入数据 → 用真实本地 Qwen3-Embedding-0.6B 做多视角加权聚类 → LLM 命名建议与人工复核（含种子拆分、不可合并保护对）→ 发布不可变预测版本 → 在「测试结果」页测试自由输入并留下人工判定 → 导出带审计的标注 JSONL。

整条链路只在这台电脑上运行：浏览器只访问 Next.js 的同源 `/api/*`；Qwen 嵌入、UMAP、HDBSCAN、种子拆分与轻量分类器由只监听 `127.0.0.1` 的 Python 计算服务完成；数据快照、运行、复核、预测版本、测试历史和审计都保存在本机文件系统。

> 真实浏览器端到端验收（2026-12-26，真实本地 Qwen）的证据、数值与截图索引见 [docs/e2e-acceptance.md](docs/e2e-acceptance.md)。**§13 是 ticket/08 的 post-review-fix 最终浏览器验收**（基于 integration `db68190`）：真实浏览器从上传走到发布及 `/test` 结果页，三条留出查询实际命中预期，预测版本显示「暂定 · 训练内诊断（非独立验证）」；§1–§11 是 pre-review-fix 历史证据，§12 是 ticket/07 修复后的真实 Qwen API 级复验。
>
> 项目原名为「标注台 / jsonl-labeling-workbench」；改名前的验收截图和记录仍保留旧品牌文字。当前项目名与界面显示为 **VecScope**，包名为 `vec-scope`，workspace scope 为 `@vec-scope/*`。

## 仓库里的两个应用

| 应用 | 位置 | 默认地址 | 用途 |
|---|---|---|---|
| VecScope 工作台 | `apps/web` | `http://127.0.0.1:3084` | 导入、聚类、复核、发布、测试与导出审计。 |
| 从日志，到等级 | `apps/idea` | `http://127.0.0.1:5173` | 解释「一条模型调用日志如何走到候选等级」的纸本编辑演示页，也包含标签库构建流程与评估标准。 |

两个应用各自维护自己的设计说明：`apps/idea` 的完整设计系统见 [apps/idea/DESIGN.md](apps/idea/DESIGN.md)。

## 页面与能力

| 页面 | 路径 | 能做什么 |
|---|---|---|
| 数据与运行 | `/` | 上传 JSONL 文件或粘贴文本；看总行数/有效/无效行、重复业务 ID、字段发现、行预览；每次导入是不可变快照。 |
| 聚类与标签 | `/runs`、`/runs/[id]` | 选择快照，配置文本视角与权重、UMAP/HDBSCAN 参数与种子；运行前检查缺字段/空文本/截断并逐行决定带标记有效记录是否参与；实时查看 4 阶段进度、协作式取消与失败重试；查看逐行截断标记、2D 散点与簇；抽样、请求 LLM 建议、接受/编辑/拒绝/手工命名、按标签 ID 改名、行级覆写、噪声处理、种子拆分预览与应用、修改子组标签、建立/更新/撤回保护对、审计；发布不可变预测版本；下载标注 JSONL。 |
| 测试结果 | `/test` | 选择已发布预测版本，按该版本动态填写必需字段，预测自由输入；查看候选标签、匹配分、gap、阈值、证据、截断提示和受保护标签对警告；记录人工判定（正确 / 标签不对 / 可能属于新类别 / 无法判断）；筛选/回看测试历史。 |
| 导出与审计 | `/export` | 选择已完成运行，查看导出摘要与前 20 行预览，下载标注 JSONL；看统一审计记录；看独立纠错池。 |
| 设置 | `/settings` | 配置 LLM 的 Base URL、模型名与 API Key（本地无鉴权端点可留空）。 |

主要导航就是「数据与运行 / 聚类与标签 / 测试结果 / 导出与审计 / 设置」。

## 前置要求

- **Node.js ≥ 22.19**（实测 v26.7）与 **pnpm 12.4.2**。
- **本地 Python 环境与 Qwen 模型**：真实聚类和在线预测需要本机 `apps/model/.venv` 与 `Qwen/Qwen3-Embedding-0.6B`。环境搭建、硬件下限、实测性能与已知 OOM 边界见 [docs/qwen-local-runtime.md](docs/qwen-local-runtime.md)（原调研保留，未改写）。
  - 模型侧代码、启动/停止脚本、依赖与基准统一在 [apps/model/README.md](apps/model/README.md)。`apps/web` 只通过回环 HTTP 调用它。
  - 默认读 `apps/model/.venv/Scripts/python.exe`（Linux/macOS 为 `apps/model/.venv/bin/python`）与 `apps/model/models/Qwen3-Embedding-0.6B/`。启动脚本也兼容仍放在仓库根 `.venv` / `models` 的旧布局。
  - **worktree** 中可复用主仓库的环境与模型（不要复制或重下模型）：设置 `LABELING_PYTHON` 与 `LABELING_MODEL_PATH` 指向主仓库的 `apps/model/.venv` 和 `apps/model/models/Qwen3-Embedding-0.6B` 即可。
  - 本机实测：Qwen3-Embedding-0.6B，1024 维，权重 SHA-256 `0437e45c94563b09e13cb7a64478fc406947a93cb34a7e05870fc8dcd48e23fd`；CUDA BF16（RTX 2050 4 GiB）或明确选择 CPU float32（同一模型，较慢，绝不静默切换）。
- **一个 OpenAI 兼容的聊天补全端点**（可选）：用于 LLM 命名建议。不配置时全部复核/命名流程仍可人工完成。验收用确定性本地端点的启动方式见下文。
- 现代浏览器（Chrome/Edge）。

## 快速开始

```powershell
cd <仓库或 worktree 根>
pnpm install --frozen-lockfile

# worktree 复用主仓库环境时（路径按本机实际情况）：
$env:LABELING_PYTHON = 'D:\Github\数据打标\apps\model\.venv\Scripts\python.exe'
$env:LABELING_MODEL_PATH = 'D:\Github\数据打标\apps\model\models\Qwen3-Embedding-0.6B'
# 建议用独立数据目录隔离验收/试用数据（该目录默认被 .gitignore 忽略）：
$env:LABELING_DATA_DIR = 'D:\Github\数据打标\.worktrees\t06\data\acceptance-20261226'

pnpm dev
```

`pnpm dev` 同时启动 Next 开发服务器 `http://127.0.0.1:3084` 与本机计算服务 `http://127.0.0.1:8765`（都只监听回环）。打开浏览器访问 `http://127.0.0.1:3084/`。

方法演示 app 单独启动：`pnpm dev:idea`（Vite，`http://127.0.0.1:5173`）；生产构建与预览用 `pnpm build:idea`、`pnpm preview:idea`。它不需要 Python 计算服务，页面数据已经预生成在 `apps/idea/public/data/`。详细说明见 [apps/idea/README.md](apps/idea/README.md)。

生产模式（推荐验收/长期运行）：

```powershell
pnpm build
# 终端 1：真实本地计算服务
pnpm dev:ml
# 终端 2：Next 生产服务器（端口 3084，同样继承 LABELING_DATA_DIR / LABELING_ML_URL）
pnpm start
```

- 根脚本：`pnpm dev`（网页 + 计算服务）、`pnpm dev:web`、`pnpm dev:idea`、`pnpm dev:ml`、`pnpm ml:stop`、`pnpm build`、`pnpm build:idea`、`pnpm preview:idea`、`pnpm start`、`pnpm typecheck`、`pnpm test`。
- 仓库根 `.npmrc` 固定使用 `https://registry.npmjs.org/`；本机全局 npm 镜像缺少部分新版本元数据（如 `apps/idea` 的 Vite/TypeScript 组合），若团队要求走内部镜像，覆盖这一行即可。
- 停止计算服务：`pnpm ml:stop`（会核对 `data/ml-service.pid` 与 `/health` 的 pid；`LABELING_DATA_DIR` 要与启动时一致）。`pnpm dev` 前台 Ctrl+C 会同时结束两侧。
- 默认端口 3084 / 8765；如被占用，先停掉占用进程或换端口（见「常见错误」）。
- 若安装时提示 `ERR_PNPM_IGNORED_BUILDS`，确认 `pnpm-workspace.yaml` 的 `allowBuilds` 已允许 `@tailwindcss/oxide`、`sharp` 等必要的构建脚本（仓库已配置）。

### 环境变量

| 变量 | 谁读 | 说明 |
|---|---|---|
| `LABELING_DATA_DIR` | Next 服务端、Python 计算服务（pid 文件）、`pnpm ml:stop` | 覆盖数据目录（默认仓库根 `data/`，已被 `.gitignore` 忽略）。建议验收用独立目录。 |
| `LABELING_PYTHON` | `apps/model/scripts/start.mjs` | 本地 Python 解释器路径（默认依次查找 `apps/model/.venv` 与仓库根 `.venv`）。 |
| `LABELING_MODEL_PATH` | Python 计算服务 | 本地 `Qwen3-Embedding-0.6B` 模型目录（默认依次查找 `apps/model/models` 与仓库根 `models`）。 |
| `LABELING_ML_PORT` | Python 计算服务（默认 8765）、`apps/model/scripts/stop.mjs` | 计算服务端口。 |
| `LABELING_ML_URL` | Next 服务端、真实 Qwen 烟雾测试 | Next 访问计算服务的 URL；默认按 `LABELING_ML_PORT` 拼 `http://127.0.0.1:<port>`。 |
| `LABELING_REAL_ML_SMOKE` | Vitest 的 opt-in 真实 Qwen 烟雾 | 设为 `1` 才运行真实模型烟雾（默认跳过）。 |

### 数据目录布局

数据根默认 `data/`（相对仓库根；工作目录变化时 Next 会向上找 `pnpm-workspace.yaml`）。`LABELING_DATA_DIR` 可覆盖为任意绝对路径。

```text
data/
  llm-settings.json              # 服务端 LLM 设置；如填了 Key 会包含明文，请勿提交/分享
  snapshots/<snapId>/snapshot.json
  runs/<runId>/run.json          # 不可变配置 + 阶段状态 + 制品引用（无大数组）
  cache/<kind>/<cacheKey>.json   # 视角嵌入/合并向量/UMAP 坐标/HDBSCAN 指派/2D 坐标
  reviews/<snapshotId>.json      # 标签体系、行级覆写、子组、保护对、复核审计与运行级样本/建议
  predictors/<predId>.json       # 不可变预测版本（含冻结训练向量；HTTP 详情不下发向量）
  test-records/<trId>.json       # 每次预测的不可变记录
  test-judgements/<trId>.json    # 每条测试记录至多一条人工判定
  corrections/<corId>.json       # 独立待复核纠错池
  audit-log/<audId>.json         # 系统审计（设置变更/发布/测试/判定/纠错）；一个事件一个文件
  ml-service.pid                 # 计算服务退出时清理
```

- 写入使用同目录临时文件 + rename 的原子写；已发布版本、测试记录、判定、纠错、审计事件都不可覆盖。没有外部数据库。
- 单用户、单 Next 进程假设；同一数据目录的多进程并发写没有加锁。
- 快照不可变；重新上传产生新快照。行身份 = 快照 ID + 来源行号（从 1 开始）。

## 完整使用流程

### 1. 导入与校验（`/`）

上传文件或粘贴 JSONL，可选填「业务 ID 字段」（支持点路径，如 `id` 或 `meta.order_id`，只接受非空字符串/有限数字）。每次导入生成新的不可变快照，不覆盖旧数据。

校验口径：逐行按原始文件从 1 开始计数（兼容 CRLF/LF/CR、去 UTF-8 BOM、末尾换行不额外算一行）；每行必须能 `JSON.parse` 且顶层是 JSON 对象才进入 `records`。无效行分 `empty` / `invalid_json` / `not_object`，进入校验报告但不进入后续嵌入；重复业务 ID 只警告、不去重、不覆盖。**有效对象也有记录级发现** `validation.recordFindings`：全字段为空/空白为 `empty-record`，叶子文本超过 2000 字符为 `overlong-text`；它们仍是有效记录，不自动排除。字段发现把普通对象递归展开为点路径（数组与标量作为叶子），并给出填充率与示例。有效记录在浏览器里可以看「校验报告 / 字段发现 / 行预览」三个视图。

### 2. 配置文本视角、权重与聚类参数（`/runs`）

- 文本视角是用户命名的文本构造规则：按字段顺序取非空值、trim、用换行连接（不额外加字段名），超长按 `maxCharsPerView` 截断。同一 Qwen3-Embedding-0.6B 分别编码每个视角并 L2 归一化。
- 视角权重是非负标量，0 表示不参与；合并公式 `C = l2norm(concat_i(weight_i · l2norm(embed_i)))`。至少一个权重大于 0。**权重是文本视角权重，不是单个维度权重，也不是 HDBSCAN 类别权重**。
- 默认两个视角：`内容视角`（`content`，权重 1）与 `文档形态视角`（默认 `title`，权重 0.5；可按需要改成 `docType` 等字段并调权重）。页面会显示每个视角实际送入模型的文本预览、缺失字节数与截断计数。若所选字段全缺失或真实文档没有可用的文档形态线索，界面会提示「没有文档形态信号时无法靠权重保证分开」，不会凭空制造权重维度。**改权重/参数会新建运行，不回溯旧运行或已发布版本**。
- **运行前检查与成员选择**：`POST /api/runs/preflight`（运行表单自动调用）按当前所选视角字段给出每条有效记录的 `missing-field` / `empty-view-text` / `char-truncated` 行号，并汇总记录级 `empty-record` / `overlong-text` 为 `flaggedLineNumbers`。只要存在 flagged 有效行，`POST /api/runs` 必须显式带 `membership.excludedLineNumbers`（`[]` 表示明确全部包含，列出部分行号表示排除）；不传会被 400 拒绝，绝不静默丢弃。选中结果存入不可变的 `run.config.membership`，后续嵌入、UMAP/HDBSCAN、复核与统计只使用参与行；导出仍逐条对应全部快照有效记录，被排除行 `inRun=false`、`labelStatus=unlabeled`。运行详情 `GET /api/runs/[id]` 的 `truncation.rows` 给出具体来源行号与视角的字符/token 截断标记。
- 可调：模型设备（CUDA BF16 默认 / 明确选择 CPU float32）、批量、每视角最大字符数；独立的高维聚类 UMAP（默认 10 维）与 HDBSCAN 参数（`min_cluster_size`、`min_samples`、`eom/leaf`、epsilon、allow_single_cluster）；种子；另一次 2D UMAP 只用于散点展示（坐标不进入 HDBSCAN）。

### 3. 运行阶段与失败重试

创建运行后依次执行 `embed → reduce → cluster → visualize` 四个阶段，页面通过同源 SSE 实时显示进度、耗时、缓存命中与失败原因。阶段状态 `pending | running | completed | failed | cancelled`。缓存键由输入文本哈希、视角构造/模型指纹、算法参数与库版本决定，内容寻址存放在 `data/cache/`；失败从失败阶段重试（保留已完成阶段）；同一 run 不会并发重复启动。模型加载用本地文件，无远端嵌入或随机假向量。
- **协作式取消**：`POST /api/runs/[id]/cancel`（运行页「取消运行」按钮）。排队中的运行会立即取消并移出队列；执行中的运行只持久化 `cancelRequestedAt`，不会硬中断正在进行的调用，而是在当前阶段完成/失败后的安全边界把运行和未完成阶段置为 `cancelled`（已完成阶段与缓存保留），所以它是明确说明的阶段边界取消，不假装能随时中止远程调用。取消后可以重试从边界继续并复用缓存；终态不会遗留活跃 runner。进程重启前已登记取消的残留运行在读取/取消时按 `cancelled` 对账，而不是继续运行或伪装失败。

运行完成后可查看 2D 散点（按簇着色、噪声灰）、簇列表（大小/平均成员强度/噪声占比）、代表成员、配置详情与本地制品引用。簇只是候选分组，HDBSCAN 噪声（-1）不是标签也不是失败。

### 4. 抽样、LLM 命名与人工复核（`/runs/[id]`）

- **抽样**：每个非噪声簇懒生成最多 10 条样本（不足取全部），混合随机 / 代表（高成员强度、靠簇中心）/ 差异（低强度、远离中心）并带种子与原因；可重新生成（新种子）或移出/补入同簇成员。样本调整会让尚未接受的建议草稿失效。
- **LLM 建议**：可展开查看将要发送的完整请求（system 输出规范 + 最多 10 条 `sampleNo`/`text` 的 user 数据）；实际请求与预览同一份构造，只发所选样本，不发行号/簇号/未选行/整份数据。返回必须是严格结构化的 JSON（标签名、定义、包含/排除条件、置信程度、可能混合、依据样本编号），失败会记录为可读失败尝试并可重试，不会生成假标签。**成功只是 `draft`，只有人工接受/编辑后接受/拒绝/手工命名才产生确认标签**。
- **标签**：同一数据集按规范化名称唯一，可把多个簇指向同一个标签；一行最多一个最终标签。**编辑已有标签必须按稳定 `labelId`（`update-label`）改名称/定义/条件**：其他簇、子组、行覆写、保护对与锚点都引用同一个 ID 并同步显示新名称；遇到与其他标签规范化同名会 409，不会新建标签而分叉 taxonomy。`create-label`/接受建议仍可按名称复用既有标签（新命名入口）。验收后的手工编辑标签走 `update-label`，不会再按新名称创建另一个标签。接受建议、编辑标签、手工创建、绑定、覆写/清除都会写入审计。
- **最终标签优先级**：`行级覆写 > 复核子组 > 已接受簇标签 > 未标注`。`labelId=null` 的行级覆写是「显式未归类」。噪声永不自动获得簇标签；被人工覆写或被人工子组确认的噪声行属于人工确认。
- **噪声**：噪声列表单独处理，可归入已有标签或标为未归类。
- **成员行级覆写**（验收中补齐）：簇成员列表下方的「行级覆写：把本簇个别成员改标或显式未归类」可把混入某个簇的无关/边界行设为显式未归类（`labelId=null`，不进入训练）、改到已有标签，或清除覆写；仍走既有 `override-row` / `clear-row-override` 动作并写审计。这解决了「非噪声簇混入无关行时界面无法处理」的缺口。
- **种子拆分**：在簇下方选择两侧种子（每侧 1–10 行）和各自标签（已有标签或新标签草稿）；先预览（无副作用），确认 `apply-split` 后生成稳定 `grp_…` 子组，保存原簇归属（不伪造新 HDBSCAN 簇）。算法 `nearest-seed-centroid-cosine-v1` 使用该运行的加权合并向量，不使用 UMAP 坐标也不再调用嵌入模型。只支持两侧；再次拆分同一簇会替换本运行里重叠的子组。新运行按行身份继承子组，但不会自动沿用旧簇标签。**生效子组可在复核区直接改标签**（`update-subgroup-label`）：更新 `labelId` 并写 `subgroup-label-updated` 审计，优先级仍为 `override > subgroup > cluster`，保护报告会立即按新标签重算并在需要时重新阻断。
- **不可合并保护对**：选两个不同的已确认标签，两侧各至少 1 个已确认锚点（1–20 个行号，默认给最多 3 条候选）。保护对是数据集级、按行身份保留。硬冲突检查：`cluster-mixed`（未拆簇含两侧锚点）、`subgroup-mixed`、`anchor-mismatch`（锚点当前最终标签不再是声明标签）为 `severity=blocking`，阻断发布并列出具体行与解决入口（拆分、改标签、撤回保护）；`row-contradiction`（非锚点行覆写与所属组标签分属保护对两侧）保留可见但只是 `severity=warning`，不单独增加无条件发布阻断。没有 blocking 冲突时界面显示「保护约束已生效」，有警告时另外列出。可「更换锚点」或撤回保护对，均写审计。
- **审计**：运行页的审计面板显示本快照的复核事件（含样本、建议、标签接受/修改、行覆写、拆分、保护对与继承子组）；统一审计在 `/export`（见下）。

### 5. 发布不可变预测版本

在 `/runs/[id]` 的复核区底部点击「发布预测版本」（`POST /api/predictors { runId }`）。发布依次检查：

1. 04 共享门禁：没有任何已确认标签 → `no-confirmed-labels`；任一 **blocking** 保护冲突 → `protected-pair-conflict`（逐条 blocker；`row-contradiction` 只是警告）。`ProtectedPairView` 同时给出 `blockingConflictIds` 与 `warningIds`。
2. 05 锚点分类检查：用刚冻结的余弦最近邻分类器对每个保护对锚点做「排除锚点自身」的留一预测，若状态不是 `classified` 或 top1 不是锚点声明标签 → `anchor-mispredicted`，同样阻断并说明处理入口。

成功时冻结：有确认样本的标签体系（定义/包含/排除）、确认训练样本与它们的加权组合向量、视角与权重、文本构造规则、模型标识/权重指纹/维度/设备、`cosine-nearest-neighbor-v1` 分类器参数、阈值、保护对与锚点检查、证据索引、数据快照与运行版本。之后复核状态怎么改都不影响旧版本；每次发布产生新的 `pred_…`。

**阈值（重要：不是独立验证校准）**：当前没有排除在拟合之外的人工确认验证集。至少 2 个标签且每标签 ≥2 条确认样本时，发布流程只做**训练内留一拟合诊断**（`calibrateThresholds`）：接受阈值取 Youden J 最大处、最小间隔 = 正确 top1 的 `top1−top2` 最小值 × 0.5 余量；但这些样本仍全部进入训练索引，所以 `thresholds.source='training-loo-diagnostic'`、`thresholds.provisional=true`、`validation.independent=false`，每次预测仍显示「需人工确认」。样本不足或无法区分时 `source='not-calibrated'`，用默认 `acceptThreshold=0.55` / 多标签 `minGap=0.03`。**所有已发布版本当前都是 `provisional=true`**；展示的匹配分是余弦相似度，**不是概率、不是泛化准确率**；全局阈值只有一个接受阈值与一个最小间隔。若要变成已校准，需要新增真正留出的确认流程并重新设计本字段，不能只把 `provisional` 改成 false。

### 6. 测试结果与人工判定（`/test`）

- **版本选择**：`/test` 默认最新已发布版本，可从 `predictor` 下拉切换，也可 `?predictor=pred_…` 直达旧版本；旧测试记录保留原版本。页面显示冻结版本的标签样本量、暂定阈值与来源、训练内留一诊断统计（明确非独立验证）、模型/权重指纹、视角权重、保护对，并可展开标签定义与证据索引。
- **动态必需字段**：要求该版本所有 `weight>0` 视角用到的字段（如 `content` 与 `docType`）；第一个字段是大正文输入框，其余是单行输入。空值/缺字段在浏览器与服务端都会校验为 400，不会用空串、零向量或其他模型补位。输入按与训练完全相同的文本构造、截断、同一模型与加权公式处理；发生字符/token 截断会提示。
- **三种状态**：`classified`（已分类）、`ambiguous`（多个标签接近，待确认）、`unknown`（可能不属于现有类别）。规则：top1 分数 < `acceptThreshold` → `unknown`；否则若 top1−top2 < `minGap` → `ambiguous`；否则 `classified`。只有一个标签时不需要第二名间隔。
- **结果展示**：最多 3 个候选与匹配分、gap、阈值、最多 3 条最相近的冻结已确认参考样本（行号、标签、相似度、预览）。若前两名恰好是冻结保护对的两侧且 gap < minGap，会突出「易混标签对」警告（不替代状态判定）。
- **人工判定**：结果卡片提供「正确 / 标签不对 / 可能属于新类别 / 无法判断」。「标签不对」需指定已有标签或填写新标签名（可同时给备注）；每条测试记录至多一次判定，不可改写；`wrong-label` 与 `new-category` 另写入独立 `corrections/` 待复核纠错池（`status: pending`）。判定**不会**重训、改预测版本、改聚类或自动加入训练；要让纠错进入训练必须在复核里重新确认并发布新版本。
- **历史**：默认时间倒序；筛选 `全部 / 人工判错 / 不确定结果 / 待判定`；每条显示输入、版本、状态、分数、gap、证据数、判定与备注；刷新或重启后仍在。`GET /api/test-records?filter=all|incorrect|uncertain|unjudged&predictorId=pred_…`。
- 预测是单条同步 HTTP（每次 `/embed` 一次）；没有批量预测或自动准确率面板。每次预测会立刻保存不可变测试记录；重新预测同版本同输入结果一致。

### 7. 导出与审计（`/runs/[id]` 底部 + `/export`）

运行详情页底部「导出标注 JSONL」有摘要（来源记录数；人工确认/仅建议/未标注/噪声计数；标签计数；SHA-256）与下载按钮；复核动作成功后摘要会自动刷新，也可手动「刷新摘要」。完整页面 `/export?run=<runId>` 还显示前 20 行预览、统一审计与纠错池。

**JSONL 格式**：每行一条来源快照的有效记录，按来源行号升序；原顶层字段原样保留，并附加独立顶层命名空间 **`__labeling`**：

```json
{
  "id": "prod-01",
  "title": "扫码收款产品手册",
  "docType": "产品资料",
  "content": "……",
  "meta": { "synthetic": true, "language": "zh-CN" },
  "__labeling": {
    "schemaVersion": 1,
    "kind": "labeling-annotations",
    "snapshotId": "snap_…",
    "snapshotFilename": "acceptance.jsonl",
    "snapshotContentDigest": "…",
    "runId": "run_…",
    "runCreatedAt": "…",
    "runUpdatedAt": "…",
    "runRevision": 28,
    "runStatus": "completed",
    "sourceLineNumber": 1,
    "businessId": "prod-01",
    "inRun": true,
    "clusterId": 0,
    "subgroupId": null,
    "labelId": "label_…",
    "labelName": "支付产品资料",
    "labelSource": "cluster",
    "labelStatus": "confirmed",
    "overridden": false,
    "explicitlyUnclassified": false,
    "noise": false,
    "suggestion": null,
    "model": { "id": "Qwen/Qwen3-Embedding-0.6B", "weightsSha256": "…", "dimension": 1024, "device": "cuda", "dtype": "bfloat16" }
  }
}
```

- `labelStatus`：`confirmed`（人工确认，有最终标签）/ `suggestion-only`（仅有一份未接受的 LLM 草稿，`labelId=null`，`suggestion` 给出草稿名/置信度/可能混合）/ `unlabeled`（未标注，`labelId=null`；包括显式未归类）/ `noise`（HDBSCAN 噪声且没有人工标签）。**未标注与噪声不会丢行，也不会填默认标签**。
- `labelSource`：`override | subgroup | cluster | none`；`overridden` / `explicitlyUnclassified` 保留行级覆写语义。`clusterId=-1` 表示噪声簇；被 `membership.excludedLineNumbers` 明确排除的有效记录为 `clusterId=null`、`inRun=false`、`labelStatus=unlabeled`，不会从导出消失。
- 导出的测试记录与纠错池**不混入**正式标注导出（它们各有独立文件与页面/API）。
- 无效行不是有效记录，不进入 JSONL（仍在校验报告里）；来源行号映射由 `sourceLineNumber` 给出。
- 若来源记录本身已有顶层 `__labeling` 字段，导出返回 **409** 并列出冲突行号，不会覆盖原字段、也不会偷偷改用别的命名空间；请重命名来源字段后重新导入。
- 导出是只读的：不改写快照、运行或复核状态。给定同样的状态，JSONL 逐字节稳定；SHA-256 以实际下载的字节为准（`exportedAt` 只在 summary 里，不在每行里）。
- HTTP：`GET /api/runs/[id]/export` → `200 application/x-ndjson` 附件 `labels-<runId>.jsonl`；`?summary=1` → `{ summary, preview }`；未完成/失败运行 409，运行不存在 404。

**统一审计**：`/export` 的审计记录把两类事件合并成时间倒序的统一视图：

- 复核状态审计（`reviews/<snapshotId>.json` 的 `audit`）：样本生成/调整、建议请求/成功/失败/拒绝、标签创建/更新、**修改子组标签**、接受簇标签、行级覆写设置/清除、`split-applied`、保护对创建/更新/移除、子组继承。动作到中文展示名的映射只在共享 contracts（`auditActionLabel`）维护，API 与复核 UI 共用，不能各写一份。
- 系统审计（`audit-log/<audId>.json`，每事件一文件，不可变）：`settings-updated`（只记 Base URL/模型/是否更换 Key，**不记 Key 明文**）、`predictor-published`、`test-recorded`、`test-feedback-recorded`、`correction-created`。

每条含时间、动作、对象（运行/簇/行/标签/预测版本/测试记录/纠错 ID 等）、摘要与可选的备注/原因；`GET /api/audit?category=review|settings|publish|test|feedback|correction&snapshotId=…&runId=…&limit=…`（默认 500，最大 2000）返回统一事件。只读的 `GET /api/runs/[id]/audit` 仍返回本快照的复核事件；`GET /api/corrections` 返回独立纠错池（待复核、倒序）。

## LLM 设置与服务端调用

`/settings` 或 `GET/PUT /api/settings/llm` 配置：

- **Base URL**：兼容聊天补全的地址（通常以 `/v1` 结尾）。服务端拼成 `POST <baseUrl>/chat/completions`（若 Base URL 已以 `/chat/completions` 结尾则原样使用），请求 `{ model, messages, temperature: 0.2, stream: false }`，60 秒超时。
- **模型名**：请求体里的 `model`；不指定供应方，任何兼容端点都可。
- **API Key**：只保存在服务端数据目录的 `llm-settings.json`（建议权限 600）。接口只返回「是否配置」与掩码（空/≤8 字符为 `••••••••`，更长为 `••••••••` + 末 4 位），**永不下发完整 Key**；Key 不会进入复核视图、LLM 尝试记录（只记 Base URL/模型）、审计、导出、测试历史或日志。`apiKey` 省略/空白沿用旧 Key；`clearApiKey: true` 清空；本地无鉴权端点 Key 可留空。
- 未配置或调用失败时仍可人工命名/编辑；`request-suggestion` 失败会有可读错误并保留失败尝试；LLM 返回必须是严格 JSON，多字段/越界 `basedOnSamples` 都判失败。

### 验收用确定性本地兼容端点（mock LLM）

仓库带一个**仅用于验收/演示**的 OpenAI 兼容 mock：`scripts/acceptance-llm-mock.mjs`。它只监听 `127.0.0.1:8790`，不联网、不保存样本；根据请求中样本文本的关键词（开发排期/接口联调/里程碑/测试验收/上线实施 vs 费率/开通/使用步骤/适用场景/产品资料/使用指引…）返回合法的结构化建议；两类都出现时 `possibleMixed=true`。产品代码不知道它的存在，任何标签名都不是写死在业务代码里。

```powershell
node scripts/acceptance-llm-mock.mjs --port 8790
# 然后在 /settings 页面填：
#   Base URL: http://127.0.0.1:8790/v1
#   模型名:   acceptance-mock-llm
#   API Key:  留空
```

验收的实际使用步骤、数值与截图见 [docs/e2e-acceptance.md](docs/e2e-acceptance.md)。不要把 mock 当成生产 LLM；用真实兼容服务时在 `/settings` 改成对应 Base URL/模型/Key 即可。

## 自动化测试

```powershell
pnpm test        # Vitest：全部假计算/假 LLM 的行为测试（默认跳过真实 Qwen 烟雾）
pnpm typecheck   # 全 workspace tsc --noEmit
pnpm build       # Next 生产构建
```

覆盖（默认测试，使用 `apps/web/tests/fake-ml-server.ts` 的确定性假计算服务与 `fake-llm-server.ts` 的本地 HTTP 兼容假端点）：

- 导入/快照校验（含有效记录全空/超长发现）、字段发现、设置密钥掩码；视角数学/预览/权重缓存；运行前检查（缺字段/空文本/截断具体行号）、显式成员包含/排除及导出 inRun、逐行截断；4 阶段运行、派发/排队协作式取消、失败重试、SSE、重启对账。
- 抽样（≤10、随机/代表/差异、种子）、LLM 成功/失败/严格校验、草稿→接受/编辑/拒绝、同名合并、行级覆写与最终标签、噪声。
- 种子拆分预览/确认/再拆、保护对与硬冲突检查、发布门禁、锚点分类检查、重跑继承与重新阻断。
- 发布冻结、阈值训练内留一诊断（恒为暂定）、三状态与 gap/证据/易混对提示、模型不一致/缺字段、四种人工判定、纠错池、历史筛选、旧版本隔离。
- **票 06**：`apps/web/tests/export-audit.test.ts` 覆盖 JSONL 导出（原字段/命名空间/行号映射、confirmed/suggestion-only/unlabeled/noise 四状态、显式未归类优先于草稿、空标签为 null、原快照不变、SHA-256 与统计/预览一致、`__labeling` 字段冲突 409、未完成 409/不存在 404），以及统一审计（设置变更脱敏、发布/测试/判定/纠错事件、与既有复核审计合并、过滤、limit、排序、持久化、无 API key）。

真实本地 Qwen 烟雾（默认跳过；先启动 `pnpm dev:ml`，并用 `LABELING_ML_URL` 指向它）：

```powershell
$env:LABELING_REAL_ML_SMOKE = '1'
$env:LABELING_ML_URL = 'http://127.0.0.1:8765'

pnpm exec vitest run apps/web/tests/real-ml.smoke.test.ts          # 真实 embed → reduce → cluster → visualize
pnpm exec vitest run apps/web/tests/real-predictor.smoke.test.ts   # 真实 Qwen 发布/预测全路径（旧 24 条夹具）
pnpm exec vitest run apps/web/tests/real-acceptance.smoke.test.ts  # 票 06 验收夹具（26 条）的 API 级烟雾
```

`real-acceptance.smoke.test.ts` 用隔离临时数据目录、真实 Qwen 复跑 `fixtures/acceptance.jsonl`：内容视角×1 + `docType` 视角×1、seed 42、HDBSCAN 4/2；断言 2 个簇（12 产品 + 2 无关 / 12 项目）、显式未归类 2 条无关行、24 条训练样本、保护对无冲突、两留出句 `classified` 且标签正确、无关句 `ambiguous`/`unknown`。pre-review-fix 实测（日 2026-12-26，与旧浏览器验收一致）阈值 0.730431 / 0.101904、产品 0.934086、项目 0.883730、天气 0.413358（`unknown`）。**ticket/07 审阅修复后复跑**：2 个簇 14/12、24 条训练、阈值仍为 0.730431 / 0.101904 但 `provisional=true`、`source='training-loo-diagnostic'`、`validation.independent=false`；产品 0.934086（gap 0.346438，classified）、项目 0.883730（gap 0.362038，classified）、天气 0.413358 / 0.412208（gap 0.00115，unknown）。三个真实 Qwen smoke 均通过，详见 [docs/e2e-acceptance.md](docs/e2e-acceptance.md) §12；**ticket/08 已在修复后的代码上用真实浏览器完成全流程最终验收（同文档 §13）**，三句留出查询的实际浏览器结果与上述 API 复验一致，预测版本为暂定（训练内诊断，非独立验证）。

### 真实浏览器验收

- 固定夹具：[fixtures/acceptance.jsonl](fixtures/acceptance.jsonl)（26 条合成 JSONL：12 条「支付产品资料」、12 条「支付项目开发」、2 条无关文本；字段 `id/title/docType/content/meta`，无隐私）。
- **验收文档**：[docs/e2e-acceptance.md](docs/e2e-acceptance.md) 记录 2026-12-26 的模型/运行时/数据快照/运行/预测版本、逐条观察到的状态/匹配分/gap/证据/阈值、判定与纠错、导出校验与审计、验收中发现并修复的界面缺口，以及截图/导出证据路径。
- 截图与导出证据在 `docs/acceptance-evidence/`；该次数据目录（含完整状态）在 `data/acceptance-20261226/`（已被忽略，不提交）。
- **审阅修复后的最终浏览器验收（ticket/08，2026-12-26）**：见 [docs/e2e-acceptance.md](docs/e2e-acceptance.md) §13；19 张截图、`acceptance-export.jsonl` 与 `evidence.json` 在 `docs/acceptance-evidence-final/`，数据目录为被忽略的 `data/final-acceptance-20261226/`。
- 自动化测试用 `isolateDataDir()` 把 `LABELING_DATA_DIR` 指向临时目录，不触碰真实数据；浏览器验收用独立目录。

## 常见错误与排查

| 现象 | 原因与处理 |
|---|---|
| `/runs` 显示「本地计算服务不可用」或错误 503 | 计算服务没起或没起对。另开终端 `pnpm dev:ml`；`GET http://127.0.0.1:8765/health` 看 `ok`、`model.exists`、`cuda.available`、`problems`。确认 Next 的 `LABELING_ML_URL` 与计算服务端口一致。 |
| `pnpm dev:ml` 报找不到 Python/模型 | 设置 `LABELING_PYTHON` 与 `LABELING_MODEL_PATH`（见上文 worktree 示例）；或按 [docs/qwen-local-runtime.md](docs/qwen-local-runtime.md) 建 `apps/model/.venv` 并放好模型。模型只从本地加载，不自动下载。 |
| CUDA OOM / 显存不足 | 减小批量或每视角字符数后新建/重试；或明确选 CPU（同一模型 float32，慢但可跑）；应用不会静默切换设备或模型。4 GiB 卡不要同时跑多个模型进程。 |
| 视角创建被拒：没有可用文本/文档形态信号 | 所选字段在该快照里全缺失。换字段（如 `docType`、`title`）或把该视角权重设 0；没有可靠文档形态线索时不能保证分离。 |
| 端口 3084/8765 被占用 | 先停旧的 `pnpm dev`/`next start`/计算服务。`pnpm ml:stop`（同一 `LABELING_DATA_DIR`/端口）会校验 pid 后停止；查询 `Get-NetTCPConnection -LocalPort 3084,8765`。 |
| 端口/数据目录不是预期 | PowerShell 每个终端是独立进程：`$env:LABELING_DATA_DIR`、`$env:LABELING_ML_URL` 要在启动 Next 的那个终端里也设置。`pnpm ml:stop` 与启动用同一数据目录。 |
| LLM 请求建议失败/409 | `/settings` 检查 Base URL 与模型（Base URL 通常以 `/v1` 结尾；拼 `/chat/completions`）；本地 mock 是否启动；错误尝试保留可重试；未配置时仍可人工命名。 |
| 发布返回 409 | 看 `blockers`：`no-confirmed-labels`（先复核并确认标签）、`protected-pair-conflict`（按冲突行拆分/改标/撤回保护）、`anchor-mispredicted`（锚点留一预测不通过；补已确认样本/换锚点/撤回保护）。 |
| `/test` 提示缺必需字段或 400 | 当前版本的必需字段 = 冻结版本所有 `weight>0` 视角的字段集合（常见 `content` + `docType`）；逐项填。不会用空值补位。 |
| 预测 409/503 | 409 多为本地模型与冻结版本不匹配（换回发布时同一模型/权重）；503 为计算服务不可用。 |
| 导出 409 | 运行未完成（等完成/先重试失败阶段）；或来源记录已有顶层 `__labeling` 字段（错误会列出冲突行号，重命名后重新导入即可）。 |
| 下载看到的摘要没变 | 运行页导出摘要是快照；复核动作后会自动刷新，也可点「刷新摘要」。下载本身每次按当前状态重新生成。 |
| 页面刷新/重启后数据还在吗 | 快照、运行、复核、预测版本、测试历史、判定、纠错、审计都在 `data/` 下；在同一个 `LABELING_DATA_DIR` 重启即可继续。`data` 目录不要提交，`llm-settings.json` 若填过 Key 尤其注意。 |
| 安装提示 ERR_PNPM_IGNORED_BUILDS | 检查 `pnpm-workspace.yaml` 的 `allowBuilds` 是否允许必要的构建脚本（如 `@tailwindcss/oxide`、`sharp`），然后重新 `pnpm install`。 |

## 已知限制与设计边界

- 单用户、本机运行；无登录/权限/多人同时编辑，也没有同一数据目录的多进程写锁（单 Next 进程假设）。文件写入原子但并发写不加锁。
- 运行默认包含全部有效记录，也可在运行前检查中逐行排除带标记的有效行（`config.membership.excludedLineNumbers` 持久化并实际生效）；目前没有任意选择未标记行的批量运行界面。无效行永远不进入运行或导出；被排除的有效行仍逐行导出为 `inRun=false` 的未标注记录。
- 只支持两侧种子拆分；没有合并/删除单个子组或撤销拆分的按钮（可对同簇再次拆分）；保护对只能整对撤回，不能只删某侧锚点。
- 重跑时按快照行号继承覆写、标签体系、子组、锚点与保护对；旧簇标签不会自动沿用，新运行必须重新复核。
- 仅全局 `acceptThreshold` + `minGap`，不按类校准；**尚无真正留出的独立验证集确认流程**，所有版本 `provisional=true`。`training-loo-diagnostic` 只是训练内拟合诊断（不是独立验证，也不代表泛化准确率）；匹配分是相似度，不是概率。
- 标签没有单独删除入口（同名 upsert 更新定义）；复核审计/样本建议在同一快照内累积，列表无分页；审计事件很多时也会全量扫描本地文件。
- LLM 调用是同步单次 HTTP（60s 超时），无流式、无并发限制或取消；不自动记隐藏思维过程；无自动重试队列。失败保留并重试；人工命名始终可用。运行取消是协作式的阶段边界取消，不会硬中断进行中的嵌入/UMAP 或 LLM 请求；排队任务立即取消。
- 在线预测只做单条同步 HTTP（一次 `/embed`）；无批量预测、无自动准确率/召回/混淆矩阵面板；没有自动调参或自动权重学习。
- 没有删除预测版本/测试记录/纠错条目/审计事件的界面或 API（不可变设计）；没有缓存淘汰/清理 UI（可手工清 `data/cache/`，内容寻址可重建）。
- 文本按 `maxCharsPerView` 字符上限确定性截断，另受模型 2048 token 限制并逐行标记；不做滑窗切块。
- 导入只接受文本 JSONL（CSV/二进制不支持）；字段发现不把数组元素展开为独立路径。
- 导出保留命名空间 `__labeling` 若与来源顶层字段冲突则 409；不静默改字段或命名空间。
- 没有项目内 Playwright 测试套件；最终真实浏览器验收通过浏览器自动化脚本人工驱动并在 [docs/e2e-acceptance.md](docs/e2e-acceptance.md) 留存证据与步骤（可复现的加载/判定/接口契约由自动化测试覆盖）。确定性 mock LLM 仅用于验收，生产请配置真实兼容端点。

## 文档索引

- [apps/idea/README.md](apps/idea/README.md) — 方法演示 app 的打开方式、页面结构、数据口径与验证记录。
- [apps/idea/DESIGN.md](apps/idea/DESIGN.md) — 「从日志，到等级」演示页的完整设计系统。
- [docs/e2e-acceptance.md](docs/e2e-acceptance.md) — 票 06 真实浏览器验收证据（pre-review-fix 历史）、ticket/07 修复后的 API 复验（§12）与 ticket/08 post-review-fix 最终浏览器验收（§13，当前结果）。
- [apps/model/README.md](apps/model/README.md) — 模型侧归属说明、启动/停止、依赖安装与基准索引。
- [docs/qwen-local-runtime.md](docs/qwen-local-runtime.md) — 本地 Qwen3-Embedding-0.6B 环境与性能调研（2026-12-25，RTX 2050 4 GiB 实测，保留原文）；基准脚本与结果现位于 `apps/model/benchmark/`。
- [docs/ml-service.md](docs/ml-service.md) — 计算服务协议、运行配置/制品/缓存/重试与真实烟雾。
- [docs/labeling-review.md](docs/labeling-review.md) — 复核状态形状、抽样、LLM 请求与解析、标签/覆写/拆分/保护对/门禁的 API 与语义。
- [docs/predictor-test.md](docs/predictor-test.md) — 不可变预测版本、发布门禁、阈值校准、在线预测、测试记录/判定/纠错池与 `/test` 页面。
- `fixtures/acceptance.jsonl` — 票 06 固定验收夹具（合成数据，无隐私）。
- `docs/acceptance-evidence/` — 票 06 pre-review-fix 验收截图、下载的标注 JSONL 与摘要快照。
- `docs/acceptance-evidence-final/` — ticket/08 post-review-fix 最终浏览器验收截图（19 张）、下载的标注 JSONL 与 `evidence.json`。
