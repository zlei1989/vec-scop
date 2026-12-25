# 05 — 发布预测版本、「测试结果」自由输入与反馈历史

Blocked by: 04

Status: completed

## Outcome

用户能把某一运行的已确认标签/样本发布成不可变预测版本；在「测试结果」页输入正文与动态必需字段，得到真实本地嵌入 + 冻结分类器的结果：`classified` / `ambiguous` / `unknown`，候选分数、差距、参考样本、保护对提示；能记录人工正确/纠错并保留历史。输入和反馈不改变聚类或当前版本。

## Context

- 规格 `.scratch/jsonl-labeling-workbench/spec.md`：User Stories 30–40、Implementation Decisions 的预测版本/预测判定/自由输入与字段一致性/证据与边界提示/人工判定与纠错池，以及 Testing Decisions：最终浏览器验收将重点使用本页。
- 01–04 已提供设置、聚类与加权嵌入、已确认标签/拆分/锚点/保护检查、数据行文本。复用同一文本视角构造、同一本地 Qwen 嵌入与同一权重组合方式，**不得使用 UMAP 坐标或 HDBSCAN cluster ID 直接分类，也不能用 LLM 做在线分类**。

## Scope

1. **发布**：从当前运行的人工确认标签生成不可变 Predictor Version。至少冻结：标签及定义、每个已确认样本的加权嵌入/最终标签、各 view 的字段与权重、嵌入模型信息、分类器参数、阈值与证据索引、创建时间。只有人工确认且非噪声的记录进入训练；建议/未复核/噪声/拒绝不进入。若没有确认标签、受保护对仍有冲突、锚点会被该分类器分错，发布必须被阻断并给出可操作错误（调用 04 的共享校验）。
2. **分类器与判定**：在加权嵌入空间上做一个确定、可复现的轻量监督分类器（可选最近类中心/余弦 kNN/逻辑回归等，简单可靠优先）；对输入返回最多 3 个候选及分数。若最高分低于接受阈值 → `unknown`（可能不属于现有类别）；否则若 top1-top2 差小于最小间隔 → `ambiguous`；否则 `classified`。至少一个标签时不需要第二间隔。阈值随版本冻结；阈值无法由独立验证样本校准时版本必须标 `provisional`（页面额外显示需人工确认），不得把匹配分说成概率。保护对同时出现在前两名且 gap 小要显示为易混标签对。不得因为有唯一类或默认值强行给标签。
3. **测试页** `/test`：自由文本主输入框 + 按选中预测版本动态渲染每个 view 的必需字段（字段名来自视角）；默认最新版本，并可在历史/版本列表选择。空输入/缺必需字段给校验错误，不能偷偷补空或用另一个模型；输入按与训练相同的构造、截断、同一 Qwen 服务处理；截断提示。提交后展示：状态中文标签、主/候选标签、匹配分、gap、最多 3 条相近参考记录及原文片段、版本/时间、暂定提示。加载/错误状态可读。
4. **人工判定与纠错池**：结果可记录「正确」「标签不对（选已有标签或新标签名，可备注）」「可能属于新类别」「无法判断」。保存不可变 Test Record（输入字段、预测版本、状态、候选/分数、证据引用、人工判定、时间），纠错另进纠错池；不自动重训/不改变当前版本。页面有测试历史（刷新/重启保留），可筛选人工判错与不确定结果。
5. **版本隔离**：再次发布产生新版本，旧版本与旧测试记录保持不变；测试页可以看旧记录所指版本；当前默认最新。无预测器时页面空态清晰，提示先完成复核和发布。
6. **测试**：分类器单元/服务级测试（不依赖真实模型，给受控向量）覆盖三状态、top3、gap、保护对提示、provisional、排除未确认；发布阻断；同一个版本输入/反馈不变；新版本不影响旧记录；缺字段错误。真实本地 Qwen 路径至少一次端到端 API/浏览器烟雾。调用 `tdd`。保持 typecheck/test/build。

## Out of Scope / Handoff

不做导出 JSONL 和最终浏览器验收收尾（06 票）。请记录 predictor 数据结构、预测/反馈 API、测试页选择器与数据位置，供 06 验证与写文档。合并前合 integration 最新提交。

## Resolution

- Merged `ticket/05-predictor-test` (f8601abffc5026853acbcb1765cb6115ab016781) into `integration/jsonl-labeling-workbench` with merge commit `8573d64453b9c6c616dee7aa30ac2cae6c046065`. No conflicts.
- Verified on integration with pnpm 12.4.2: `pnpm install --frozen-lockfile` (lockfile up to date), `pnpm test` (17 files passed, 2 skipped; 72 tests passed, 2 skipped — the real-Qwen smoke tests are opt-in and were not run), `pnpm typecheck` (all packages), `pnpm build` (Next.js 16.5.3 production build succeeded). No listeners on 13085/18766/3084/8765.
- Handoff docs: `docs/predictor-test.md` (predictor data structure, publish/predict/feedback APIs, `/test` workbench and data locations).
