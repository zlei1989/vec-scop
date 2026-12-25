# 04 — 混簇种子拆分、受保护标签对与发布阻断

Blocked by: 03

Status: completed

## Outcome

复核人员可把仍混合的簇按两个已标种子样本拆成子组并先预览后应用；可把两个已确认标签声明为「不可合并」并附上双方锚点。所有后续读取都会显示冲突，发布前的硬校验会因未解决的混簇/锚点错分而阻断。

## Context

- 规格 `.scratch/jsonl-labeling-workbench/spec.md`：User Stories 26–31、Implementation Decisions「混簇拆分与不可合并约束」「重跑时的保留规则」以及 Testing Decisions「受保护标签对的硬约束」。
- 03 票提供了标签体系、簇标签接受/拒绝、行级覆写、样本与最终标签解析。基于这些扩展，不要重新实现标签模型。

## Scope

1. **种子拆分**：在一个簇内提供 UI 选两侧（或更多侧，先支持两个即可）种子样本并输入各自标签（可新建或选已有），调用同一加权嵌入计算对簇内其余行的分组，**先预览**每组行数与代表记录，用户确认才写入。确认后为子组分配稳定 ID，保留其所属原始 HDBSCAN 簇；成员行获得比旧簇标签更高优先级的子组标签；未确认前绝不改标签。样本不足、两侧冲突或不能分开时给可读错误。种子可以来自样本卡，不需要在浏览器里手工逐条标 100 行。
2. **锚点与受保护标签对**：可对两个已确认、不同的标签建立保护对；双方至少各有一个该标签的已确认样本/行作为锚点。锚点可自动建议（取双方样本/成员），也允许更换；界面清晰显示。保护对和锚点必须持久，后续运行/刷新仍可见。
3. **硬冲突检查**：实现一个共享的、供 05 发布前调用的校验，并让运行详情 API/UI 显示当前结果：
   - 任一未拆分的簇同时包含保护对两侧的已确认锚点；或拆分后的同一子组同时包含两侧锚点，判为冲突。
   - 其他已确认记录若同时落在保护对两边（例如某行覆写与簇/子组标签相反）也要报告。
   - 如果已拆成两侧子组且各自锚点归属正确，则解除冲突。
   - 界面列出具体冲突行和解决入口（拆簇/改标签/撤回保护），不得静默绕过。无冲突时明确显示已生效。
4. **重新运行保留**：当同一数据快照再创建新运行时，尽量按行身份保留人工确认的行级标签、复核子组/种子、锚点、保护对；旧簇标签不自动套到新簇；若新簇又混入双方锚点，必须重新阻断。可按数据集级决定 + 运行级分配合理实现；若本票时间不够，不得假装通过，必须在交接中如实说明缺口。不要破坏旧运行。
5. **测试**：种子拆分预览无副作用、确认后子组标签优先；保护对必须有双方锚点；混簇/混子组/覆写冲突被共享校验发现并产生可读的阻断结果；成功拆分后不再阻断；重跑重新评估。用 `tdd`，测试通过公开 API/服务边界；保持 typecheck/test/build。

## Out of Scope / Handoff

不在本票发布真正分类器或在线预测（05 票）。请给出 05 可调用的：解析最终标签行集合、保护对列表与冲突校验入口、锚点行、分类器发布必须阻断的条件。合并前把 integration 最新 tip 合入本分支。

## Resolution

- Merged `ticket/04-protected-split` (a9e85016068259aaac4204c2c6c44f99ba0eb483) into `integration/jsonl-labeling-workbench` with merge commit `961023e45a67094a534bc8e76a7e4899cf6cd9af`. No conflicts.
- Verified on integration with pnpm 12.4.2: `pnpm install --frozen-lockfile` (lockfile up to date), `pnpm test` (13 files passed, 1 skipped; 46 tests passed, 1 skipped — the real-Qwen smoke test is opt-in and was not run), `pnpm typecheck` (all packages), `pnpm build` (Next.js 16.5.3 production build succeeded). No listeners on 13084/18765 or standard ports.
