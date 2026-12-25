# 03 — 簇抽样、大模型命名与人工标签复核

Blocked by: 02

Status: completed

## Outcome

复核人员能在 `/runs/[id]` 看到每个非噪声簇默认最多 10 条抽样（可重新生成/替换），通过设置页配置的 LLM 获取结构化标签草稿，查看依据后接受、编辑、拒绝或手工命名；确认的标签存入本数据集的标签体系并绑定到簇。没有 LLM 也完整可用。

## Context

- 规格 `.scratch/jsonl-labeling-workbench/spec.md` 的 User Stories 18–25、对应 Implementation Decisions（簇样本、大语言模型命名、标签与人工确认、审计与隐私）及 Testing Decisions。
- 02 票已提供簇、成员强度、嵌入、数据行和运行存储；01 票提供 LLM 设置。复用其公共函数/类型，不要另建一套存储。
- 这里定义的标签/确认结果必须让 04 票可拆簇、设锚点和保护对，05 票可发布预测器。保持确认标签与原始簇 ID 的映射；建议单独存，不要污染已确认结果。

## Scope

1. **抽样**：每个非噪声簇懒生成样本集，默认 ≤10（不足全取）；数量允许时混合随机、代表（高成员强度/靠中心）和差异样本（低成员强度/远离），去重并记录入选原因与 seed。能够重新生成、删换某条样本（或等价操作）；生成/修改历史可追溯。噪声不进默认抽样，单独可看。
2. **LLM 建议**：通过 01 的设置，由服务端调用兼容聊天补全协议的 LLM，密钥不上前端。发送前在 UI 展示「将发送的样本/字段」；只传样本文本与输出要求。要求返回并严格校验结构化 JSON：标签名、定义、包含条件、排除条件、置信程度、是否可能混合、所依据样本编号。解析失败/服务不可用显示失败并能重试，不生成假标签；无配置时提示可手工命名。可用确定性本地兼容端点测试真实 HTTP 调用，不在产品里 mock 供应商。
3. **人工复核**：`/runs/[id]` 为选中簇显示样本卡、当前建议与一个复核区。动作至少：接受建议、编辑名称/定义/包含/排除后再接受、拒绝建议、使用已有标签（下拉）、直接手工创建标签并接受。接受后标签确认绑定该非噪声簇；未接受的建议永远只是草稿。支持同义合并的实质行为：多个簇可绑定同一个标签，不能把相同名称悄悄拆成两个标签。每条记录最多一个标签，第一版不做多标签。为每行提供最终标签解析函数：人工改标签/后续子组规则优先于已接受簇标签，未接受则为未标注；噪声不自动获得标签。
4. **噪声/未复核**：单独列表展示，人工可以将其归入已有标签或标为未归类（这属于行级覆写或显式归类）。至少支持给单条记录做人工标签覆写，并记录审计事件。
5. **审计**：记录接受/编辑/拒绝/复核/覆写等事件（时间、对象、原因/备注）。提供读取入口，至少服务端持久化、可从 API 读。
6. **测试与验证**：用假 LLM HTTP 服务覆盖成功、非法 JSON、HTTP 错误、未配置手工命名路径；抽样不超过 10、原因、可重生成；草稿不能进确认标签，接受后多个簇共用同一标签，人工覆写优先；审计记录。通过 `tdd` 技能在公开 API/服务边界测试。保持 typecheck/test/build。

## Out of Scope / Handoff

不做受保护标签对、种子拆分、预测器发布/在线预测（04/05 票）。请为 04 提供：已确认 labels、簇标签映射、行级覆写、样本/成员信息的读取方式；为 05 提供：如何由已接受标签/子组/覆写得到「最终确认标签行集合」。合并前把 integration 最新 tip 合入本分支。

## Resolution

- Merged `ticket/03-labels-review` (d42a6e7d8a2595db74d24635a5ff0efbf5a8b26e) into `integration/jsonl-labeling-workbench` with merge commit `99a1600c1c06bf11cf843ac48ec136dc55830db6`. No conflicts.
- Verified on integration with pnpm 12.4.2: `pnpm install --frozen-lockfile` (already up to date), `pnpm test` (11 files passed, 1 skipped; 38 tests passed, 1 skipped — the real-Qwen smoke test is opt-in and was not run), `pnpm typecheck` (all packages), `pnpm build` (Next.js 16.5.3 production build succeeded). No listeners left on 3084/8765.
