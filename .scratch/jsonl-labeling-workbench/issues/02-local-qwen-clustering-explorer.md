# 02 — 本地 Qwen 聚类运行与簇探索

Blocked by: 01

Status: completed

## Outcome

用户可在浏览器配置文本视角与视角权重，启动真实本地 Qwen3-Embedding-0.6B → UMAP → HDBSCAN 运行，看到阶段进度、失败重试、二维散点与簇/噪声列表。此票不实现大模型命名和复核。

## Context

- 规格 `.scratch/jsonl-labeling-workbench/spec.md`：Problem、Solution、Story 1–17、Implementation Decisions 中两条路径/本地计算服务/文本视角与权重/嵌入模型/降维与聚类/失败与缓存/应用契约，Testing Decisions。
- 01 票提供了工作区、共享契约、存储、设置和壳。读取其公共接口与数据模型；扩展时保持既有测试通过。
- 本地环境已调研完成：`.venv` 已装 Python 3.12、torch 2.11+cu128、sentence-transformers 6.3、scipy/scikit-learn 等；模型在 `models/Qwen3-Embedding-0.6B`，必须 `local_files_only=True` 加载；RTX 2050 4GB，建议 BF16、SDPA，长文本限制到 1–2K token。参考 `docs/qwen-local-runtime.md`。**你可以安装 UMAP 所需 Python 包（如 `umap-learn`）；HDBSCAN 可用 scikit-learn 自带实现，不强制另装外部包。** 不得破坏已安装的嵌入运行环境；新增直接依赖与锁定版本记录进 requirements 类文件。
- 规则：不得远程嵌入；GPU 默认、明确资源失败可读，CPU 降级必须明确选择且同模型，不允许假向量。测试里可用确定性假模型服务/适配器，但最终实现要真实可跑。

## Scope

1. **本地 Python 计算服务**：只监听 127.0.0.1 的本地 HTTP 服务，加载已有模型并暴露健康检查、批量嵌入/加载状态等必要接口；具体端口用环境变量可覆盖。需要启动/停止脚本，使根 `pnpm dev` 能同时启动 Next 与计算服务（或使 `dev:web`/`dev:ml` 可分开调试）。绝不能让浏览器直接调用 Python。服务启动前/模型加载失败时界面显示清楚原因，不能静默挂起。
2. **文本视角/权重**：运行表单中由用户定义命名视角，视角含有序字段选择（基于导入字段）与非负权重。验收样例至少能配置「内容视角：content」和「文档形态视角：title」。至少一个权重 > 0。预览每个视角送入模型的文本、缺失数。
3. **运行配置与创建**：由数据快照 + 视角/权重 + UMAP（n_neighbors、min_dist、n_components 等）+ HDBSCAN（min_cluster_size、min_samples、可选的 clustering selection 等）+ random seed 创建运行。聚类用嵌入默认 10 维（可配置），另做 2D UMAP 只做展示。运行是版本化、不可变的配置快照；同配置/种子尽量确定可复现。权重只是视角权重，不是维度或类别权重。
4. **后台任务与进度**：运行保存 stages 状态（如 embed、reduce、cluster、visualize），失败要有 failedStage/可读错误，且能从失败处重试并用缓存跳过已完成阶段。页面不需要轮询技巧：用 SSE 或稳定轮询均可，但规格写了 SSE；至少实现一个流式状态接口并让页面实时显示阶段。使用 01 的存储，重启后已完成运行仍可读。不要造成同一运行重复并发启动。
5. **本地持久化**：保存每个视角归一化的嵌入、加权合并后的嵌入、UMAP 聚类坐标、2D 坐标、HDBSCAN 标签（-1 噪声）/成员强度。后续 04/05 票需要读取这些向量与分群结果。不要把大数组发给浏览器列表接口。
6. **簇探索页** `/runs/[id]` 与 `/runs` 列表：SVG/Canvas 二维散点（点按簇着色、噪声灰）、簇列表显示大小/噪声比例、点击簇看代表成员预览。显示运行配置、权重、状态与错误；失败可重试。提供返回调权重重跑的正常入口（新建运行，不覆盖旧运行）。此票显示的簇只是候选，噪声不是标签。
7. **自动化测试**：用确定性嵌入/聚类替身跑通创建→阶段→失败→重试→缓存跳过；验证视角权重影响加权向量/聚类输入、HDBSCAN 噪声单独保留、二维展示不参与聚类。真实本地 Qwen 至少做一次烟雾测试。用 `tdd` 技能，保持类型检查、测试、构建通过。

## Out of Scope / Handoff

不做抽样、LLM 命名、标签复核、拆分、保护对、发布预测或测试页业务。请记录计算服务协议、运行数据形状、组合向量公式和重试语义，供 03–05 票使用。合并前把 integration 分支最新提交合入自己的分支。

## Resolution

- Merged `ticket/02-local-clustering` (e4f9c132089b9477cbcdb8f22a590e9a6954ce24) into `integration/jsonl-labeling-workbench` with merge commit `7e161036b5d779bc5b1652c509ef338fc9998933`. No conflicts.
- Verified on integration with pnpm 12.4.2: `pnpm install --frozen-lockfile` (already up to date), `pnpm test` (8 files passed, 1 skipped; 26 tests passed, 1 skipped — the real-Qwen smoke test is opt-in and was not run), `pnpm typecheck` (all packages), `pnpm build` (Next.js 16.5.3 production build succeeded).
