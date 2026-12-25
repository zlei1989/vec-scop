# Code Review — integration/jsonl-labeling-workbench

Fixed point: `main` (5140594). Reviewed HEAD: `097ef87` (all six tickets merged). Untracked changes: none.

## Standards

**No hard violations found.** No repo coding standard exists (no CODING_STANDARDS.md/CONTRIBUTING.md); README/docs are behavioral/architectural context; tooling-enforced rules skipped. Baseline smells below are judgement calls.

1. **possible Speculative Generality + Duplicated Code** — `packages/server/api/src/exports.ts:158` says `// 当前产品运行包含快照的全部有效记录；这里只对未来可能的分批运行防御`, then builds a full `ExportAnnotationsSchema.parse({...})` literal repeated almost verbatim at `exports.ts:190`. Runs currently contain every valid record, so this is a branch for a need not yet present, and each field addition needs two edits. Delete it or build one base annotation and vary assignment-dependent fields.
2. **Duplicated Code** — `packages/server/core/src/predictor-store.ts:59`, `:94`, `:119`, `:144`: predictor, test record, judgement and correction each repeat `readJsonFile → null check → Schema.parse`, `parse → assertAbsent → atomicWrite`, and the list/corruption loop. A generic immutable JSON collection/codec would put add semantics and corruption policy in one place.
3. **Duplicated Code** — `packages/server/api/src/review.ts:253` and `packages/server/core/src/predictor-math.ts:46` both implement the same cosine loop, but return contracts already differ (`NaN` vs `null`; one clamps). Reuse one primitive so split and predictor scoring cannot drift. `review.ts:207` `meanDistance` and `:267` `vectorMean` likewise duplicate centroid averaging with different empty/dimension handling.
4. **Duplicated Code / possible Shotgun Surgery** — `packages/server/api/src/audit.ts:27` and `apps/web/app/_components/run-review.tsx:92` duplicate the same 17 audit-action→Chinese-label entries (e.g. `'suggestion-succeeded': '建议成功'`); audit.ts's own comment requires keeping them aligned with review badges. Put labels in contracts or make the review page consume `actionLabel`.
5. **possible Divergent Change** — `packages/server/api/src/runs.ts:368` `runEmbedStage`, `:1048` `RunnerState`, and `:1414` `validateRunInputAgainstSnapshot`: this 1,596-line module mixes cache/artifact stage execution, in-process runner lifecycle, and API validation/view assembly. Same pattern in the 2,683-line `apps/web/app/_components/run-review.tsx:241` (`SplitPanel`) through `:1971` (`ProtectionPanel`). Split by change reason before these workflows diverge further.

## Spec

**Spec review — `main` (5140594)…`HEAD` (097ef87); untracked none.**

**Missing / partial**
- **Import report & run membership.** `spec.md:26`: “空文本、非对象行、超长文本、缺少字段和重复业务 ID 的校验报告”. `packages/server/api/src/snapshots.ts:45` and `ValidationReportSchema` record only syntax/top-level errors and duplicate IDs; valid objects with empty/overlong/missing fields get no finding. `README.md:289` also admits all valid rows always run, while line 78 says “是否参与运行由用户明确决定”. This is a documented limit, but not an Out of Scope exception.
- **Per-row truncation.** Spec line 83: “逐行标记被截断的内容”. Flags exist only in the local embedding artifact; `packages/server/contracts/src/runs.ts:541` expose only aggregate `truncatedCount`, not which rows were char/token-truncated.
- **Subgroup relabel.** Spec line 47: “给单条记录或拆分后的子组改标签”. `ReviewActionSchema:612` has no subgroup-label edit; only `apply-split` or per-row overrides.
- **Cancellation.** Spec line 80 lists “取消状态”; `cancelled` exists only in the enum/UI. No writer, route, or cancel control exists.

**Wrong**
- **Label rename fragments the taxonomy.** `upsertLabel` matches by the new name, then `createLabelAndAcceptAction` binds only the current cluster (`review.ts:1652`, `:1856`). Renaming a shared label creates/reuses another ID and leaves other clusters, subgroups, and protected pairs on the old label, causing orphaned constraints/anchor conflicts. Contradicts line 87: “人工可编辑名称…可把多个簇指向同一个标签”.
- **Thresholds aren't validated on held-out confirmations.** Spec line 91: “根据未参与拟合的人工确认验证样本确定”. `predictors.ts:331` passes every training sample to `calibrateThresholds`, which only does LOO over the same data and may set `provisional:false` (`predictor-math.ts:257`). No unused validation set exists.

**Scope creep**
- **Extra `row-contradiction` publish blocker** (`review.ts:766`): spec line 88 says “或发布分类器对任一锚点的预测不是其自身标签，就判定冲突并阻断发布”; this also blocks any non-anchor override spanning a protected pair, even when the anchors pass, over-blocking valid publication.
