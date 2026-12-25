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

## Resolution

Resolved on `integration/jsonl-labeling-workbench` by merging `ticket/07-review-fixes` (`0cae3c4a13dfd55c75b1febf811d64331a628e0a`) with `--no-ff`; merge commit `7767368e48109ecffa2542cdcb82845b7a21cba9` (`merge: resolve code review findings`). Merged cleanly with no conflicts. The original findings above are kept as written; their line references describe pre-fix code.

### Findings addressed

- **Standards 1–2 (duplication):** the speculative duplicate annotation branch in `exports.ts` is gone; immutable JSON collection read/write/list/corruption behaviour is now shared by `packages/server/core/src/immutable-json.ts` and the predictor store.
- **Standards 3 (scoring/centroid duplication):** cosine similarity and centroid mean are shared through `packages/server/core/src/predictor-math.ts` and used by the review split and predictor scoring paths.
- **Standards 4 (audit labels):** audit action→label mappings live once in `packages/server/contracts/src/audit-labels.ts` (`auditActionLabel`) and are consumed by both the API and the review UI.
- **Standards 5 (large modules):** `runs.ts` is decomposed into `run-stages.ts`, `run-runner.ts` and `run-input.ts`; `run-review.tsx` is split into the `review-cluster-panel`, `review-label-parts`, `review-protection-panel`, `review-shared` and `review-split-panel` modules.
- **Import report and run membership:** snapshots gain record-level `validation.recordFindings` (`empty-record`, `overlong-text`); `POST /api/runs/preflight` reports per-row missing/empty/truncation findings; flagged valid rows require an explicit `membership.excludedLineNumbers` choice, persisted in run config and applied to execution, review, stats and export (`inRun=false` for excluded rows).
- **Per-row truncation:** run detail exposes `truncation.rows` with per-line, per-view character and token flags.
- **Subgroup relabel:** `update-subgroup-label` (optionally with audit note) plus the review UI to change an active subgroup's label; final-label and protection checks are recomputed.
- **Cancellation:** `POST /api/runs/[id]/cancel` and a run-page control. Queued runs cancel immediately; a running run records `cancelRequestedAt` and becomes `cancelled` at the current stage boundary, keeping completed stages and cache; retry continues from the boundary.
- **Label rename:** editing an existing label uses `update-label` by stable `labelId`, so other clusters, subgroups, row overrides, protected pairs and anchors keep the same ID and show the new name; a duplicate normalised name returns 409 instead of forking the taxonomy.
- **Thresholds:** training-set leave-one-out is now reported as a training-internal diagnostic only. All predictors are `provisional=true`, `validation.independent=false`; `source` is `training-loo-diagnostic` when numbers can be estimated and `not-calibrated` otherwise. UI/docs no longer call it independent validation.
- **Scope creep:** `row-contradiction` is a warning and no longer blocks publication; only `blocking` conflicts (`cluster-mixed`, `subgroup-mixed`, `anchor-mismatch`) feed the publish gate, alongside the existing gates and anchor prediction check.

### Checks on merged integration HEAD

- `pnpm install --frozen-lockfile` (pnpm 12.4.2): lockfile up to date.
- `pnpm test`: 21 files passed / 3 skipped; 88 tests passed / 3 skipped. The skipped tests are the opt-in real-Qwen smokes.
- `pnpm typecheck`: all workspace projects passed.
- `pnpm build`: Next.js production build succeeded, including the new `/api/runs/[id]/cancel` and `/api/runs/preflight` routes.
- Ports 3084/8765 were free before the checks; no servers were started or left running. The fixer separately reported the three opt-in real-Qwen API smokes passed after the fix (details in `docs/e2e-acceptance.md` §12); they were not rerun during this merge verification.

### Documented residual limitations

- **No independent validation yet:** every published predictor remains provisional pending a genuinely held-out, human-confirmed validation set. Training LOO is a diagnostic, not independent validation or generalisation accuracy; displayed scores are cosine similarity, not probabilities.
- **Cooperative, stage-boundary cancellation:** an in-flight embedding/UMAP call is not forcibly interrupted; cancellation takes effect after the current stage finishes or fails. Queued runs cancel immediately. A cancelled run can be retried from the boundary using cached completed stages.
- **Browser evidence predates the fix:** the browser walkthrough, screenshots and UI wording in `docs/e2e-acceptance.md` §1–§11 are from the pre-review-fix build. Post-fix evidence is the three real-Qwen API-level smokes in §12 plus the automated tests, typecheck and build above; a full post-fix browser pass was not repeated, so the new UI controls (preflight/membership, per-row truncation, cancel, rename by ID, subgroup relabel, warning vs blocking) are covered by service/route tests and build rather than browser interaction.
- **Membership is still limited to flagged rows:** users can explicitly include or exclude valid rows flagged by preflight; there is still no bulk UI for arbitrary selection among unflagged rows. Invalid lines never run or export, and excluded valid rows still export as `inRun=false` / unlabeled.
