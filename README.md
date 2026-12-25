# 标注台 · JSONL 分类工作台

本地运行、单用户的 JSONL 分类打标与测试工作台。当前进度为 **票 01：工程骨架、JSONL 导入与设置**；聚类、抽样命名、复核、保护对、预测与导出由后续票继续接入。

## 快速开始

前置：Node.js ≥ 22.19（实测 v26.7）、pnpm 12.4.2。

```powershell
pnpm install
pnpm dev          # http://127.0.0.1:3084（仅监听本机回环地址）
```

- 安装若提示 `ERR_PNPM_IGNORED_BUILDS`，确认 `pnpm-workspace.yaml` 的 `allowBuilds` 已允许 `@tailwindcss/oxide`、`sharp` 等构建脚本；本仓库已配置。
- 也可以 `pnpm build` 后 `pnpm start` 运行生产构建；端口同为 3084。
- 根脚本：`pnpm dev`、`pnpm build`、`pnpm start`、`pnpm typecheck`、`pnpm test`。

### 已实现

- `/` 数据与运行：上传文件或粘贴 JSONL；显示总行数、有效记录、无效行、重复业务 ID 警告、字段发现（点路径、填充率、示例）和行预览；每次导入生成不可变快照，可在快照列表回看，刷新或重启后仍在。
- `/settings` 设置：保存 LLM 的 Base URL、模型名、API Key；接口只返回是否已配置与掩码，密钥仅保存在服务端数据目录。
- `/runs`、`/runs/[id]`、`/test`：为后续票保留的占位页面；当前没有运行或预测功能。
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

## 工程结构与依赖方向

```text
apps/web/                    Next.js 16 App Router 页面壳 + API 路由 + 组件
packages/server/
  contracts/                 Zod 契约与共享类型（唯一真相源）
  core/                      本地 FS 原子读写、JSONL 解析、字段发现、快照存储、设置文件
  api/                       服务层公开函数与错误类型
packages/client/
  base/                      fetch / SWR hooks（浏览器用）
  ui/                        shadcn 风格 Tailwind CSS v4 组件
```

依赖单向：`apps/web → packages/client/* → @workbench/contracts`；`apps/web` 的服务端路由与测试 → `@workbench/api → @workbench/core → @workbench/contracts`。客户端组件不依赖 core/api，避免 `node:fs` 进入浏览器包。

### 关键公共入口（供 02–06 票复用）

| 模块 | 位置 | 说明 |
|---|---|---|
| 契约 | `packages/server/contracts/src/index.ts` | `SnapshotSchema`、`SnapshotRecordSchema`、`FieldProfileSchema`、`SnapshotStatsSchema`、`ValidationReportSchema`、`ImportSnapshotRequestSchema`、`LlmSettingsViewSchema`、`LlmSettingsUpdateSchema` 等 |
| 服务层 | `packages/server/api/src/{index,snapshots,settings,errors}.ts` | `importSnapshot`、`listSnapshots`、`getSnapshot`；`getLlmSettings`、`saveLlmSettings`、`getLlmConnection`；`ServiceError` / `httpStatusOf`；字段工具重导出 |
| 核心层 | `packages/server/core/src/{index,paths,fs-safe,jsonl,fields,snapshots,settings}.ts` | `getDataDir`、`atomicWrite`、`parseJsonl`、`discoverFields`、`writeSnapshot` / `readSnapshot` / `listSnapshots`、`readStoredLlmSettings` 等；后续票可直接加子模块 |
| 浏览器层 | `packages/client/base/src/{api,hooks,http}.ts` | `apiImportSnapshot`、`apiListSnapshots`、`apiGetSnapshot`、`apiGetLlmSettings`、`apiSaveLlmSettings`；`useSnapshots`、`useSnapshot`、`useLlmSettings` |
| UI | `packages/client/ui/src` | `Button` / `Card` / `Input` / `Textarea` / `Label` / `Badge` / `Alert` / `EmptyState` 与主题 token |

- 数据目录：`LABELING_DATA_DIR`（默认仓库根 `data/`）；快照 `data/snapshots/<id>/snapshot.json`；LLM 配置 `data/llm-settings.json`。
- HTTP API：`GET/POST /api/snapshots`、`GET /api/snapshots/[id]`、`GET/PUT /api/settings/llm`。错误响应为 `{ error: string, context?: object | null }`。
- 后续票新增的大数组/运行制品建议放在 `data/runs/`、`data/predictors/` 等子目录，并沿用 `atomicWrite` 与契约校验。

## 测试

```powershell
pnpm test        # Vitest：导入校验/行身份、重复 ID、快照隔离与持久化、字段发现与取值、设置掩码/持久化/Key 保留与清除
pnpm typecheck   # 全 workspace tsc --noEmit
pnpm build       # Next 生产构建
```

测试通过 HTTP 路由 handler 与公开服务函数验证行为；`apps/web/tests/helpers.ts` 的 `isolateDataDir()` 用 `LABELING_DATA_DIR` 指向临时目录，不触碰仓库内数据。

## 当前限制（票 01 范围）

- 聚类、本地 Qwen、UMAP/HDBSCAN、抽样、LLM 命名与复核、保护对、发布预测器、`/test` 预测历史与导出尚未实现；`/runs*` 与 `/test` 目前是占位页面。
- 导入只接受文本 JSONL（文件选择在浏览器读取为文本后发送 JSON），不解析多重 JSON、CSV 或二进制文件；字段发现不把数组元素展开为独立路径；不提供删除或编辑快照（快照不可变）。
- 单用户、本机运行；无登录、权限或并发编辑保护。文件写入是原子的，但同一数据目录的多进程并发写没有加锁。
- 建议通过 `LABELING_DATA_DIR` 隔离自动化测试数据，不要拿真实数据目录跑测试。

## Qwen 本地运行调研

原 Qwen3-Embedding-0.6B 本地环境与性能调研（2026-12-25，RTX 2050 4 GiB 实测）保留在 [docs/qwen-local-runtime.md](docs/qwen-local-runtime.md)；基准脚本、结果 JSON 与 requirements 保持原样。
