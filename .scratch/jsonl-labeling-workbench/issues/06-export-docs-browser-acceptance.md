# 06 — 导出、文档与真实浏览器端到端验收

Blocked by: 05

Status: completed

## Outcome

实现标注 JSONL 导出与审计查看，补齐运行文档，并在真实浏览器里用真实本地 Qwen 从导入走到「测试结果」页获得符合规格的预期输出。整个规格在这条路径通过后才算完成。

## Context

- 规格 `.scratch/jsonl-labeling-workbench/spec.md`，尤其 Testing Decisions 的「完成定义：真实浏览器走到测试结果页」「验收夹具与预期」，以及导出/审计相关决策。
- 前五票实现所有流程；当前机器 `.venv` + 本地模型已调研就绪（docs/qwen-local-runtime.md）。使用本地 Qwen 服务，不可以用假嵌入完成最终验收。
- LLM 命名可用通过正常设置接口配置的本地兼容端点（确定性响应也可），不要为了验收在业务代码里写死标签或绕过复核/发布。
- 本机有浏览器自动化工具；如果没有项目内 Playwright 依赖，可以直接用可用的浏览器 MCP 操作；如写了浏览器验收脚本，放清楚启动方法与结果位置。真实操作证据应可复核。

## Scope

1. **导出**：运行页提供下载/导出标注 JSONL。每行对应一个来源记录，原有字段原样保留在顶层；另加独立 `annotations`（或等价）命名空间，含最终标签或明确空值、簇/子组 ID、状态（人工确认/仅建议/未标注/噪声）、数据快照与运行版本。保留来源行号映射。未标注/噪声不能偷偷丢行或填默认标签。测试覆盖角色与不变更原字段。
2. **审计查看**：至少在 UI 或 API 可查看关键设置变更、标签复核、拆分、锚点/保护、发布、测试、纠错的事件（时间、对象、原因）。别把 API key 写进日志。
3. **文档**：根 README 面向使用者说明启动（Next + 本地 Qwen/ML 服务 + 数据目录 + 环境变量）、本地模型前置、完整流程、LLM 设置、测试页面、导出与常见错误；说明如何跑自动测试和本地浏览器验收。保留调研文档链接/信息，不改写既有 Qwen 调研事实。必要时写 `docs/e2e-acceptance.md` 记录验收证据（日期、服务/模型、夹具、步骤、实际输出/截图路径）；不要提交带密钥的文件或大截图到仓库除非必要。
4. **验收夹具**：在仓库提交 `fixtures/acceptance.jsonl`（或等价；不含密钥/隐私），至少两组清晰记录：支付产品资料（功能/费率/适用场景/开通使用）、支付项目开发（需求/排期/接口联调/里程碑/测试上线），并含可供文档形态视角使用的字段线索。加入规格里的留出测试文本与无关文本的验收说明。夹具不是写死业务规则，标签名应来自正常大模型建议/人工接受。
5. **真实浏览器端到端验收**：启动真实 Next 应用 + 真实本地 Qwen 计算服务 + 一个经设置入口配置的 LLM 兼容端点；在浏览器里依次执行：上传验收 JSONL → 看校验 → 配置内容与文档形态视角及权重 → 启动真实嵌入/UMAP/HDBSCAN → 查看簇/散点 → 抽样并生成建议 → 接受/必要时拆分，确认「支付产品资料」「支付项目开发」为不同标签 → 设置并看到保护对生效 → 发布 → 打开「测试结果」→ 输入规格里的留出句子及无关句，确认预期结果正确（见规格 Testing Decisions 的具体期望）→ 记录人工判定并刷新后历史还在。记录实际看到的状态/分数/证据与任何偏差。
6. **收尾与修复**：运行 `pnpm test`、`pnpm typecheck`、`pnpm build`。修掉验收暴露的流程/文案/状态问题。如果真实数据导致簇边界/阈值不达预期，优先修正正常产品能力（权重设置、拆分、保护、阈值/分类器、缺少字段提示等），不能修改夹具来掩盖、不能在代码里硬编码「支付」标签或跳过检查。验收未过不得把本票标完成，要写清失败点与复现。

## Handoff

完成时提供：浏览器验收实际结果摘要（输入、预测标签/状态、分数/证据、版本）、自动化命令结果、截图或验收文档路径、仍未解决风险。之后还会有代码审查票，请保持工作树干净。

## Resolution

- Merged `ticket/06-export-acceptance` (`b52b08e7b2710e94e55bd2d2bebbb8b46efaface`) into `integration/jsonl-labeling-workbench` with merge commit `b73f49ae7a585ac4b2f7b07fae738edcf02475b2`. No conflicts.
- Verified on integration with pnpm 12.4.2: `pnpm install --frozen-lockfile` (lockfile up to date), `pnpm test` (18 files passed / 3 skipped; 78 tests passed / 3 skipped — the 3 real-Qwen smoke tests are opt-in and were not run), `pnpm typecheck` (all workspace projects passed), `pnpm build` (Next.js 16.5.3 production build succeeded, including `/export`, `/api/audit`, `/api/runs/[id]/export`). No listeners on 3084/8765/8790.
- Acceptance evidence: `docs/e2e-acceptance.md` (real browser + real local Qwen, settings-configured mock LLM for naming only; 26-row fixture, 2 clusters, 24 confirmed / 2 explicitly unlabeled; both held-out payment sentences `classified` with correct labels, weather sentence `unknown`; 4 test records persisted across reload; export/audit/corrections verified). Screenshots, downloaded JSONL and `evidence.json` are in `docs/acceptance-evidence/`; fixture is `fixtures/acceptance.jsonl`. Residual risks and browser-uncovered points are recorded in §11 of the acceptance document.
