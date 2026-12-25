# 01 — 工程骨架、JSONL 导入与设置

Status: completed

## Outcome

一个可在本机启动的 Next.js 工作台壳：能上传 JSONL、看到校验报告、保存数据快照，并在设置页保存服务端持有的 LLM 提供方配置。后续票把聚类、复核和测试接进来。

## Context

- 规格：`.scratch/jsonl-labeling-workbench/spec.md`，尤其 Implementation Decisions、Testing Decisions 和 Out of Scope。
- 当前仓库只有 Qwen 本地基准、调研结果和规格；无应用代码、无 Git 历史、无 issue tracker。按本地 Markdown 工单约定推进，不修改规格。
- 技术栈必须参考 `D:\Github\ai-write-documents`：pnpm 工作区；Next.js 16 App Router、React 19、TypeScript 5.9；Tailwind CSS v4、lucide-react；SWR/fetch；共享 Zod 契约；服务端 contracts/core/api 分层、client base/ui 分层，依赖单向。Node 已有 v26.7；PATH 上 `pnpm` 是旧的 11.21，请用已安装的 `D:\.tmp\nodejs\node_global\pnpm.cmd`（12.4.2）或 `npm exec --yes --package=pnpm@12.4.2 -- pnpm`。
- 模型服务、UMAP/HDBSCAN 属于票 02；本票只做壳、数据导入和设置，并把服务/契约边界留在容易扩展的位置。

## Scope

1. 初始化 pnpm 工作区与上述分层，最小依赖即可；提供根脚本 `dev`、`build`、`start`、`typecheck`、`test`，本地端口 3084。注意 pnpm 12 的构建脚本许可，确保 Tailwind/Next 等可正常构建。
2. 实现本机文件系统存储，支持用环境变量隔离测试数据；不要外部数据库。默认数据目录在仓库根，已被 `.gitignore` 忽略。存储读写必须原子，重启后仍能读到数据。
3. **JSONL 导入**：前端文件选择上传 + 可粘贴文本作为方便测试的等价入口。解析时保留来源行号（从 1 开始）、原始 JSON、文件名、时间、可选业务 ID。报告总记录、有效记录、无效行（非 JSON、非对象、空行等）和重复业务 ID 警告。无效行不能进入后续嵌入。每次导入生成不可变快照，列出快照和行预览；重新上传不覆盖旧快照。
4. 字段发现：从有效记录中发现可选字段路径（支持至少顶层字段，最好点路径嵌套），返回每字段填充率和示例，供 02 票构造文本视角。提供稳定的字段取值工具，缺失值不能变成字符串 `"undefined"`。允许导入页填写可选的业务 ID 字段名。
5. **设置页** `/settings`：LLM 提供方的 base URL、API key、模型名，能保存和读取。API 永远不回传完整 key，只回传是否已配置和掩码；密钥仅服务端使用，不进入浏览器存储、日志或导出。默认数据目录下持久化。
6. 应用外壳：中文界面，顶栏或导航含 数据与运行 `/`、聚类与标签（可先链到 `/runs` 占位或说明从运行进入）、测试结果 `/test`、设置 `/settings`。统一页面背景、留白、字体与组件视觉，桌面为主但不破版。为 `/runs/[id]`、`/test` 建可继续填充的占位页。
7. 将现有 Qwen 调研 README 另存到 `docs/qwen-local-runtime.md`，根 README 留给应用（可先写最小启动/使用说明）。不要改基准代码或模型。
8. 自动化测试：用 Vitest 覆盖导入校验/行身份/快照隔离/重复 ID 警告、字段发现、设置 key 掩码和持久化。调用 `tdd` 技能，测试通过公开 API/服务边界验证行为。确保 `pnpm test`、`pnpm typecheck`、`pnpm build` 通过。

## Acceptance

- 用浏览器打开应用，上传一份含好行、坏行、重复业务 ID 的 JSONL，看到统计、校验与行预览；刷新后快照还在。
- 在设置页保存 LLM 配置后刷新，界面只显示已配置/掩码；API 响应/源代码外不暴露完整 key。
- 根 `pnpm build` 成功，现有规格文件未被改写。

## Handoff

请在进度说明中列出最终公共 API、数据目录结构与共享类型的位置，供 02–06 票读取。不要实现聚类、大模型命名、拆簇或预测；那些属于后续票。

## Resolution

- Merged `ticket/01-foundation` (393c3c5fd912ed061a1b239103756bac29763022) into `integration/jsonl-labeling-workbench` with merge commit `27762ef08a66d0c1ad30f8872dbf42fa55010fb0`. No conflicts.
- Verified on integration with pnpm 12.4.2: `pnpm test` (4 files, 10 tests passed), `pnpm typecheck` (all packages), `pnpm build` (Next.js 16.5.3 production build succeeded).
