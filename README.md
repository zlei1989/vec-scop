# 标注台 · JSONL 分类工作台

本地运行、单用户的 JSONL 分类打标与测试工作台。当前进度为 **票 02：本地 Qwen 嵌入、UMAP/HDBSCAN 聚类运行与簇探索**；抽样命名、复核、保护对、预测与导出由后续票继续接入。

## 快速开始

前置：Node.js ≥ 22.19（实测 v26.7）、pnpm 12.4.2；运行真实聚类还需要本地 Python 环境与本地 Qwen 模型（见 [docs/qwen-local-runtime.md](docs/qwen-local-runtime.md)，依赖记录在 `requirements.txt` / `requirements.lock.txt`）。

```powershell
pnpm install
pnpm dev          # 同时启动 Next http://127.0.0.1:3084 与本地计算服务 http://127.0.0.1:8765（都只监听回环）
```

- 安装若提示 `ERR_PNPM_IGNORED_BUILDS`，确认 `pnpm-workspace.yaml` 的 `allowBuilds` 已允许 `@tailwindcss/oxide`、`sharp` 等构建脚本；本仓库已配置。
- 也可以 `pnpm build` 后分别运行 `pnpm start`（生产网页，端口 3084）与 `pnpm dev:ml`（计算服务）；端口同为 3084。
- 根脚本：`pnpm dev`（网页 + 计算服务）、`pnpm dev:web`、`pnpm dev:ml`、`pnpm ml:stop`、`pnpm build`、`pnpm start`、`pnpm typecheck`、`pnpm test`。
- worktree 中复用主仓库环境（不要复制或重下模型）：启动计算服务前设置 `LABELING_PYTHON`（指向已有 `.venv` 的 python）与 `LABELING_MODEL_PATH`（指向本地 `Qwen3-Embedding-0.6B` 目录）。默认仍是本仓库根的 `.venv` 与 `models/`。

### 已实现

- `/` 数据与运行：上传文件或粘贴 JSONL；显示总行数、有效记录、无效行、重复业务 ID 警告、字段发现（点路径、填充率、示例）和行预览；每次导入生成不可变快照，可在快照列表回看，刷新或重启后仍在。
- `/settings` 设置：保存 LLM 的 Base URL、模型名、API Key；接口只返回是否已配置与掩码，密钥仅保存在服务端数据目录。
- `/runs` 聚类运行：选择快照，定义命名文本视角（有序字段、非负权重），查看实际送入模型的文本/缺失数/截断数，配置 Qwen 设备（CUDA BF16 默认或明确选择 CPU FP32）、批量、最大字符数、UMAP 聚类降维、HDBSCAN 与独立的 2D 展示 UMAP 参数和随机种子；每次提交生成新运行。右侧列出运行历史与实时状态。
- `/runs/[id]` 运行详情：SSE 实时显示 embed → reduce → cluster → visualize 阶段进度、耗时、缓存复用与失败原因；失败可原地重试（从失败阶段继续）。完成后显示 2D 散点（按簇着色、噪声灰）、簇列表（大小/平均成员强度/噪声占比）、点击簇或散点查看代表成员预览、运行配置与权重、本地制品路径。`调权重后新建运行` 链接跳到 `/runs?from=<id>` 预填配置，不覆盖旧运行。
- `/test`：仍为后续票保留的占位页面。
- 中文界面与统一导航。

## 数据与存储

- 默认数据目录：仓库根 `data/`（已被 `.gitignore` 忽略）。
- 覆盖：设置环境变量 `LABELING_DATA_DIR`（绝对路径，或相对当前工作目录的路径）；自动化测试即通过它隔离临时目录。
- 目录布局：

```text
data/
  llm-settings.json              # 服务端 LLM 配置（含完整 API Key，勿提交或分享）
  snapshots/
    snap_<uuid>/snapshot.json    # 每次导入的完整不可变快照
  runs/<runId>/run.json          # 不可变配置 + 阶段状态 + 制品引用（无大数组）
  cache/<kind>/<cacheKey>.json   # 内容寻址制品：视角嵌入/合并向量/聚类 UMAP 坐标/HDBSCAN 标签/2D 坐标
  ml-service.pid                 # pnpm dev:ml 写入，供 pnpm ml:stop 使用
```

- 写入使用同目录临时文件 + rename 的原子写；快照已存在时拒绝覆盖。
- 快照形状由共享契约 `@workbench/contracts` 的 `SnapshotSchema` 定义（`schemaVersion: 1`）：`id`、`createdAt`、`sourceKind`、`filename`、`businessIdField`、`stats`、`validation.invalidLines`、`validation.duplicateBusinessIds`、`fields[]`、`records[]`；每条记录含从 1 开始的 `lineNumber`、原始 `rawJson`、解析后的 `data` 与可为 `null` 的 `businessId`。
- 行身份为「快照 ID + `lineNumber`」。无效行保存在 `validation.invalidLines`，不进入 `records`，因此不会进入后续嵌入。重复业务 ID 只警告，所有记录保留。
- 业务 ID 字段名支持点路径（如 `meta.order_id`），只接受非空字符串或有限数字，统一存为字符串。

## JSONL 校验口径

- 行按原始文件从 1 开始计数（兼容 CRLF/LF/CR，去掉 UTF-8 BOM；文件末尾换行不额外算一行）。
- 每行必须能 `JSON.parse` 且顶层为 JSON 对象，才进入快照的 `records`（因此才进入后续嵌入）。
- 无效行分 `empty`（空行/仅空白）、`invalid_json`、`not_object` 三类；总行数 = 有效记录 + 无效行。
- 重复业务 ID 只警告（`validation.duplicateBusinessIds` 记录业务 ID 与行号列表），不覆盖、不去重。
- 字段发现：有效记录中的叶子字段（普通对象递归展开为点路径，数组与标量作为叶子）；`fillRate = 非空填充数 / 有效记录数`，空字符串、仅空白、null、空数组不计入填充；`example` 取第一条填充值，折叠空白并截断到 80 字符；字段顺序为首次出现顺序。
- `discoverFields()`、`getFieldText()`、`readFieldPath()`、`formatFieldValue()` 由 `@workbench/api` 公开（底层实现在 `@workbench/core`）。缺失字段返回 `undefined`，不生成字符串 `"undefined"`。
- 点路径按「整段优先」匹配：对象键名内含点时也能取到；数组下标就是普通数字属性（`rows.0.name`）。键名含点且还有更深嵌套的极端歧义不受支持。

## LLM 设置与密钥

- `GET /api/settings/llm` 返回 `{ settings: { baseUrl, model, configured, apiKeyConfigured, apiKeyMask, updatedAt } }`，**永不含完整 Key**。
- `PUT /api/settings/llm` 接受 `{ baseUrl, model, apiKey?, clearApiKey? }`：`apiKey` 省略或空白表示沿用旧 Key；`clearApiKey: true` 清空；两者同时出现会被契约拒绝。`configured` 表示 Base URL 与模型名均已填写；本地无鉴权端点允许 Key 为空。
- 掩码规则：空 Key → `null`；≤ 8 字符 → `••••••••`；更长 → `••••••••` + 末 4 位。
- 服务端后续票调用 LLM 时使用 `getLlmConnection()`（`@workbench/api`），返回 `{ baseUrl, model, apiKey }` 或 `null`；该入口含密钥，仅供服务端使用，不要序列化到响应、日志或导出。
- 密钥写入 `data/llm-settings.json`（写入时请求 mode `0o600`；Windows 上主要依赖用户目录 ACL），随数据目录持久化。浏览器只在本次请求里发送输入框中的 Key，不写入 localStorage/sessionStorage。

## 本地 Qwen 聚类运行（票 02）

完整协议与数据形状见 [docs/ml-service.md](docs/ml-service.md)。要点：

- **分层边界**：浏览器只访问 Next `/api/*`。Next 服务端负责校验、编排、缓存、持久化与 SSE；Python（`services/ml/app.py`，FastAPI）只做数值计算并只监听 `127.0.0.1`。模型加载用 `local_files_only=True`，无远程嵌入/下载/随机假向量；GPU 不可用只报错，CPU 必须用户明确选择（同一模型、float32）。
- **计算服务协议**：`GET /health`（模型/权重指纹/CUDA/依赖诊断，不加载模型）、`POST /model/load`、`POST /embed`（`encode_document`，逐条 L2 归一化，返回 token 计数/截断标记）、`POST /umap`（返回坐标与 effective 参数；谱初始化失败可回退 random 并记录）、`POST /hdbscan`（标签 -1=噪声，`probabilities_`=成员强度）。
- **文本视角**：`fields-newline-join-v1` = 按所选字段顺序读取非空值、trim、`\n` 连接，不添加字段名；整体超过 `maxCharsPerView` 截断并标记。权重非负、0 表示不参与，至少一个 > 0；活跃视角必须至少有一条可用文本，否则创建被拒绝并说明“没有文档形态信号时无法靠权重保证分开”。
- **组合向量公式**：`C = l2norm( concat_i( weight_i * l2norm(embed_i) ) )`，只包含权重大于 0 的视角、按配置顺序拼接；全零权重被拒绝。`@workbench/api` 导出 `buildViewText`、`combineWeightedVectors` 等函数供后续票复用。
- **两个独立的 UMAP**：聚类 UMAP 默认 10 维并可配置，其坐标进入 HDBSCAN；另一次 2D UMAP 只用于散点展示。改展示参数只重算展示阶段，不影响簇指派；改 HDBSCAN 参数只重算聚类；改权重只重算合并及下游、视角嵌入仍复用缓存。
- **阶段与缓存**：`embed → reduce → cluster → visualize`，状态 `pending|running|completed|failed|cancelled`；缓存键由输入文本哈希、视角构造/模型指纹、算法参数与库版本决定，制品在 `data/cache/` 跨运行复用。失败保存 `failedStage`/可读 `error`，`POST /api/runs/[id]/retry` 保留 completed 阶段并从失败阶段继续；同一 run 不会被并发重复启动（409）。服务重启后读到未完成且队列中不存在的 run 会标为 failed 并说明可重试。
- **本地制品**：`data/cache/view-embeddings/<key>.json`（每个视角 N×D 归一化向量 + 每行 missing/charTruncated/tokenTruncated/tokenCounts）、`combined-embeddings`（N×ΣD 合并向量、sourceKeys/weights/formula）、`cluster-coordinates`（N×n_components）、`hdbscan-assignments`（labels/probabilities/clusterCount/noiseCount/params/版本）、`visualization-coordinates`（N×2）。数组行与 `RunRecord.snapshot` 的 `lineNumbers` 对应；所有引用/哈希/参数在 `run.json` 里，后续票 04/05 可直接读取。
- **浏览器契约**：`GET/POST /api/runs`、`POST /api/runs/preview`、`GET /api/runs/[id]`、`POST /api/runs/[id]/retry`、`GET /api/runs/[id]/stream`（SSE `event: run`）、`GET /api/ml/health`。`RunDetail` 只包含摘要、2D 点/标签/成员强度/预览；嵌入向量等大数组永不下发给浏览器列表/详情接口。
- **界面入口**：`/runs`（配置 + 预览 + 历史）、`/runs/[id]`（阶段、散点、簇与噪声、代表成员、配置详情、失败重试、`调权重后新建运行`）。`/runs?from=<id>` 仅预填表单，提交创建新运行。

## 工程结构与依赖方向

```text
apps/web/                    Next.js 16 App Router 页面壳 + API 路由 + 组件
services/ml/                 FastAPI 本地计算服务（只监听 127.0.0.1）与启动入口
scripts/                     dev（同时启动网页/计算服务）、ml-service、ml-stop
packages/server/
  contracts/                 Zod 契约与共享类型（唯一真相源）
  core/                      本地 FS 原子读写、JSONL 解析、字段发现、快照、设置、运行缓存与制品、ML HTTP 客户端、纯计算辅助
  api/                       服务层公开函数与错误类型（运行编排、队列、缓存键、视角预览）
packages/client/
  base/                      fetch / SWR hooks（浏览器用）
  ui/                        shadcn 风格 Tailwind CSS v4 组件
```

依赖单向：`apps/web → packages/client/* → @workbench/contracts`；`apps/web` 的服务端路由与测试 → `@workbench/api → @workbench/core → @workbench/contracts`。客户端组件不依赖 core/api，避免 `node:fs` 进入浏览器包。

### 关键公共入口（供 02–06 票复用）

| 模块 | 位置 | 说明 |
|---|---|---|
| 契约 | `packages/server/contracts/src/{index,runs,ml}.ts` | 既有快照/设置契约；`RunConfigSchema`、`RunRecordSchema`、`RunDetailSchema`、`RunArtifactsSchema`、五类缓存制品 Schema、`CreateRunRequestSchema`、`ViewPreviewRequestSchema`；ML HTTP 请求/响应与健康契约 |
| 服务层 | `packages/server/api/src/{index,snapshots,settings,errors,runs}.ts` | 既有导入/设置服务；`createRun`、`listRuns`、`getRunDetail`、`retryRun`、`previewRunViews`、`waitForRunToFinish`、`getMlHealthView`；`ServiceError`（新增 `UNAVAILABLE`→503）；纯计算辅助重导出 |
| 核心层 | `packages/server/core/src/{index,paths,fs-safe,jsonl,fields,snapshots,settings,runs,run-utils,ml-client}.ts` | 既有能力；`writeRun/readRun/listRunRecords`、`read/writeCacheArtifact`、`buildViewText`、`combineWeightedVectors`、`viewEmbeddingCacheKey` 等缓存键、`mlHealth/mlLoadModel/mlEmbed/mlUmap/mlHdbscan` |
| 浏览器层 | `packages/client/base/src/{api,hooks,http}.ts` | 既有导入/设置；`apiListRuns`、`apiGetRun`、`apiCreateRun`、`apiRetryRun`、`apiPreviewRunViews`、`apiGetMlHealth`；`useRuns`、`useRun`、`useRunStream`（EventSource SSE）、`useMlHealth` |
| UI | `packages/client/ui/src` | `Button` / `Card` / `Input` / `Textarea` / `Label` / `Badge` / `Alert` / `EmptyState` 与主题 token |

- 数据目录：`LABELING_DATA_DIR`（默认仓库根 `data/`）；快照 `data/snapshots/<id>/snapshot.json`；LLM 配置 `data/llm-settings.json`；运行 `data/runs/<id>/run.json`；内容寻址制品 `data/cache/<kind>/<key>.json`。
- HTTP API：既有 `GET/POST /api/snapshots`、`GET /api/snapshots/[id]`、`GET/PUT /api/settings/llm`；新增见上文与 [docs/ml-service.md](docs/ml-service.md)。错误响应为 `{ error: string, context?: object | null }`。
- 计算服务环境变量：`LABELING_ML_PORT`（默认 8765）、`LABELING_ML_URL`（Next 访问计算服务的 URL，默认按端口拼回环）、`LABELING_PYTHON`、`LABELING_MODEL_PATH`。真实运行见 [docs/ml-service.md](docs/ml-service.md)。

## 测试

```powershell
pnpm test        # Vitest：既有导入/设置测试 + 视角数学/预览校验、假计算服务完整链路、权重/缓存、失败重试、噪声、SSE、重启对账
pnpm typecheck   # 全 workspace tsc --noEmit
pnpm build       # Next 生产构建
```

测试通过 HTTP 路由 handler 与公开服务函数验证行为；`apps/web/tests/helpers.ts` 的 `isolateDataDir()` 用 `LABELING_DATA_DIR` 指向临时目录，不触碰仓库内数据。常规自动化使用 `apps/web/tests/fake-ml-server.ts` 的确定性假计算服务（只实现 HTTP 协议，不做真实推理）；真实本地 Qwen 烟雾测试默认跳过：

```powershell
# 另一个终端先运行 pnpm dev:ml（真实模型）
$env:LABELING_REAL_ML_SMOKE = '1'
pnpm exec vitest run apps/web/tests/real-ml.smoke.test.ts
```

## 当前限制（票 02 范围）

- 抽样、LLM 命名与复核、种子拆分、保护标签对、发布预测器、`/test` 预测历史与导出尚未实现；`/test` 仍是占位页。本票只做本地聚类运行/缓存/探索。
- 没有取消运行入口（`cancelled` 状态预留给后续）；后台队列在单进程内串行执行所有运行，同一 run 不会重复并发。服务重启会把未完成 run 标为 failed 并可重试（缓存保留）；不提供多进程/多实例并发写同一数据目录。
- 超长文本按 `maxCharsPerView` 字符上限确定性截断（另受模型 2048 token 上限约束并逐行标记 `tokenTruncated`），不做滑窗切块。4 GiB 显存放宽批量或字符上限可能 OOM：错误会给出“减小批量/字符数或明确切换 CPU”的可操作提示。
- 快照所有有效记录都参与嵌入；权重 >0 且所选字段全缺失的视角会被创建校验拒绝（提示改字段或把权重设为 0），不凭空制造文档形态信号。
- 本地缓存暂无清理 UI/淘汰策略，可手工清理 `data/cache/`（内容寻址可重建）；大数组以 JSON 存盘，体积大于二进制表示但便于后续票读取。
- 导入只接受文本 JSONL（文件选择在浏览器读取为文本后发送 JSON），不解析多重 JSON、CSV 或二进制文件；字段发现不把数组元素展开为独立路径；不提供删除或编辑快照（快照不可变）。
- 单用户、本机运行；无登录、权限或并发编辑保护。文件写入是原子的，但同一数据目录的多进程并发写没有加锁。
- 建议通过 `LABELING_DATA_DIR` 隔离自动化测试数据，不要拿真实数据目录跑测试。

## Qwen 本地运行调研

原 Qwen3-Embedding-0.6B 本地环境与性能调研（2026-12-25，RTX 2050 4 GiB 实测）保留在 [docs/qwen-local-runtime.md](docs/qwen-local-runtime.md)；基准脚本与结果 JSON 保持原样。票 02 的计算服务协议、运行数据形状、组合向量公式、缓存/重试语义与真实烟雾结果见 [docs/ml-service.md](docs/ml-service.md)。
