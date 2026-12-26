# 票 05：不可变预测版本、在线预测、测试结果页与人工反馈

本文记录票 05 的冻结预测器结构、发布/预测/反馈 API、`/test` 页面与本地数据位置，供票 06 验证与写最终文档使用。

> 票 06 已补齐标注导出、统一审计与独立纠错池页面，并完成真实浏览器验收。最终使用说明见 [README](../README.md)，本次验收记录见 [docs/e2e-acceptance.md](e2e-acceptance.md)。下文 §10 是票 05 结束时的交接记录（保留为历史）。

> **审阅修复更新（ticket/07）**：原实现在训练样本上做 LOO 并把阈值称为已校准（`source='loo-validation'`、`provisional=false`），这不是独立验证。现在所有 predictor 的 `provisional` 恒为 `true`；能算出数值时仅标 `source='training-loo-diagnostic'`，`validation.independent=false`，UI/docs 统一写「训练内诊断（非独立验证）」。若样本不足或无法区分则 `source='not-calibrated'` 使用默认阈值。下文中提到「非暂定/已校准」的旧实测数值是 **pre-review-fix 历史证据**，不是当前行为；ticket/08 在修复后代码上的最终真实浏览器验收（含三句留出查询的实际结果）见 [docs/e2e-acceptance.md](e2e-acceptance.md) §13。阈值的数值示例仍可用于理解诊断公式，但不能被当成独立验证或概率。
聚类运行、加权组合向量、文本构造仍遵循 [docs/ml-service.md](ml-service.md)；有效标签、受保护对与发布门禁遵循
[docs/labeling-review.md](labeling-review.md) 的票 04 部分。

## 1. 边界与本地数据

没有新增数据库、外部服务或浏览器直连 Python 的通道。票 05 只新增「每项一个不可变 JSON 文件」的本地持久化：

| 位置（相对数据目录，默认仓库根 `data/`，可用 `LABELING_DATA_DIR` 覆盖） | 内容 |
|---|---|
| `predictors/<predId>.json` | 完整不可变预测版本：详情 + `trainingSamples`（含冻结的加权组合向量）。 |
| `test-records/<trId>.json` | 每次预测立即写入的不可变测试记录；**不含**人工判定字段。 |
| `test-judgements/<trId>.json` | 该测试记录的不可变人工判定（每条记录至多一条，按测试记录 ID 命名）。 |
| `corrections/<corId>.json` | 独立待复核纠错池：只来自 `wrong-label` 与 `new-category` 判定。 |

- ID 前缀：`pred_`（版本）、`tr_`（测试记录）、`jdg_`（判定）、`cor_`（纠错条目），均为 `前缀 + uuid`。
- 所有文件写一次：已存在则拒绝覆盖。修改任何输入只能生成新 ID；`POST /api/predictors` 每次都生成新版本。
- 路径工具在 `@vec-scope/core`（`getPredictorFile`、`getTestRecordFile` 等）；四类不可变 JSON 集合共用
  `packages/server/core/src/immutable-json.ts` 的 add/list/corruption policy，适配在 `predictor-store.ts`；
  服务编排在 `packages/server/api/src/predictors.ts`。
- 读取测试记录历史时由服务端合并 `test-records/<id>.json` 与 `test-judgements/<id>.json` 得到 `TestRecordView`。

## 2. 预测版本（`@vec-scope/contracts` 的 `PredictorVersionSchema` / `PredictorDetailSchema`）

`POST /api/predictors`（发布）和 `GET /api/predictors/[id]` 返回 **Detail**（不含训练向量数组）。落盘文件是 Detail 加
`trainingSamples`；`trainingSamples[*].vector` 是冻结的加权组合向量（`COMBINED_VECTOR_FORMULA`，与聚类运行同一公式与维度）。

主要字段：

```ts
PredictorDetail = {
  schemaVersion: 1, kind: 'predictor-version',
  id: 'pred_…', createdAt, runId, snapshotId, snapshotFilename,
  taxonomy: [{ labelId, labelName, definition, includeWhen[], excludeWhen[], sampleCount }],
  views: RunView[],                    // 冻结时的完整视角定义（含权重 0 的视角，便于追溯）
  textRule: 'fields-newline-join-v1',
  vectorFormula: 'l2norm(concat_i(weight_i * l2norm(embed_i)))',
  maxCharsPerView: number,
  model: RunModelInfo,                 // id/权重指纹/维度/device/dtype/batchSize/maxSeqLength/serviceVersion
  classifier: { method: 'cosine-nearest-neighbor-v1', version: 1, candidateLimit: 3, evidenceLimit: 3,
                labelScore: 'max-cosine-similarity' },
  thresholds: { acceptThreshold, minGap: number|null, provisional, source: 'training-loo-diagnostic'|'not-calibrated', reason },
  validation: { method: 'leave-one-out', independent: false, evaluatedCount, correctTop1Count, accuracy: number|null, separability: number|null },
  protectedPairs: [{ pairId, sides: [{ labelId, labelName, anchors[] }, …] }],   // 发布时冻结的保护对
  anchorChecks: [{ pairId, lineNumber, expectedLabelId, expectedLabelName, predictedStatus,
                   predictedLabelId, predictedLabelName, score, gap, passed }],
  source: { combinedCacheKey, combinedDimension, snapshotContentDigest },
  trainingRowCount, labelCount,
  evidenceIndex: [{ lineNumber, labelId, preview }],   // 冻结证据索引（预览最多 180 字符，折叠空白）
}
PredictorVersion = PredictorDetail & {
  trainingSamples: [{ lineNumber, labelId, preview, vector }],  // 只存在落盘文件，不进入 HTTP 详情
}
PredictorSummary = { id, createdAt, runId, snapshotId, snapshotFilename, labelCount, trainingRowCount,
                     provisional, acceptThreshold, minGap, labelNames[] }
```

**训练行**（发布时一次性冻结）：

- 唯一来源是 `getEffectiveLabels(runId)` 中 `labelId !== null` 的行（优先级 `override > subgroup > cluster`）；
  即已接受簇标签、复核子组标签、人工行级覆写。显式未归类覆写、未复核簇、只有草稿/被拒绝的 LLM 建议都不会进入。
- HDBSCAN 噪声（`clusterId = -1`）不会从簇标签获得标签；但 04 的语义下，被人工覆写或被人工子组确认的噪声行属于
  「人工确认」，因此也按有效标签进入训练行集合（`getEffectiveLabels(...).filter(a => a.labelId !== null)`）。
- `taxonomy` 只包含至少有 1 条确认训练样本的标签（连同定义/条件/样本数）；没有任何确认样本的标签不成为候选。
- 证据预览与复核样本同源：活跃视角（weight > 0）的 `buildViewText` 文本去重后以空行连接，再折叠空白到 180 字符。
- 发布后不读取任何可变复核状态。之后修改标签定义、行覆写、保护对等都不会影响旧版本；重新发布才生成使用新状态的
  新版本。旧版本的 `predictors/<predId>.json` 永不改写。

## 3. 发布：04 共享门禁 + 05 锚点分类检查

`publishPredictor(runId)`（`@vec-scope/api`，`POST /api/predictors {runId}`）依次：

1. 调用票 04 的 `getPublishGate(runId)`：无确认标签 → `no-confirmed-labels`；任一 **blocking** 保护冲突
   （簇/子组混入两侧锚点、锚点失配）→ 每个冲突一条 `protected-pair-conflict`。非锚点的 `row-contradiction`
   只是 warning，不产生 blocker。
2. 读取有效确认标签与运行自己的 `combined-embeddings`，冻结标签、样本向量、视角/权重、模型、分类器参数、阈值、
   保护对与证据索引。确认行缺少向量/标签时返回可读 409。
3. **锚点分类检查**（05 新增）：对每个保护对锚点，用刚冻结的分类器做「排除锚点自身」的留一预测；若状态不是
   `classified` 或 top1 不是锚点声明的标签，发布被拒绝。排除自身是为了避免「锚点就是训练向量本身 → 相似度 1.0」
   的平凡命中；这条检查真正验证分类器能否泛化回锚点。
4. 成功时写 `predictors/<predId>.json` 并返回详情；不修改复核状态、运行或缓存制品。

失败统一是 HTTP 409，`{ error, context: { blockers: PredictorPublishBlocker[] } }`：

```ts
PredictorPublishBlocker = {
  code: 'no-confirmed-labels' | 'protected-pair-conflict' | 'anchor-mispredicted',
  message, pairId: string|null, conflictId: string|null,
  anchorLineNumber: number|null, expectedLabelId: string|null,
  predictedLabelId: string|null, predictedLabelName: string|null, predictedStatus: 'classified'|'ambiguous'|'unknown'|null,
}
```

- `anchor-mispredicted` 的消息会写明保护对、锚点行、声明标签、实际预测标签/匹配分/状态，并提示解决入口
  （补充该标签的已确认样本、调整锚点、或撤回保护对）。
- 同一运行可重复发布，每次都是新 `predId`；历史版本保留在列表并可继续用于测试。
- 发布 UI 位于 `/runs/[id]` 的「抽样与标签复核」区域底部（`PredictorPublishPanel`）：按钮、阻断原因列表、成功后的
  版本信息与「去测试结果页」链接、该运行已发布版本列表。

## 4. 冻结分类器与判定

**方法**：`cosine-nearest-neighbor-v1` —— 冻结的加权组合嵌入空间上的确定性余弦最近邻（每类取最大相似度）。
不使用 UMAP 坐标、HDBSCAN 簇号或 LLM。

对输入向量 `q`：

- 每个标签的**匹配分** = `max(cosine(q, 该类全部冻结训练样本向量))`，范围 [-1, 1]；**不是概率**。
- 候选最多 3 个（分数降序；同分按 labelId 升序）；`gap = top1 − top2`（只有一个候选时为 `null`）。
- 状态固定三值：
  - 最高分 `< acceptThreshold` → `unknown`（「可能不属于现有类别」）；
  - 否则若存在第二名且 `gap < minGap` → `ambiguous`（「多个标签接近，待确认」）；
  - 否则 → `classified`（「已分类」）。
  - 只有一个标签时 `minGap = null`，不需要第二间隔。
- 证据 = 与输入最相近的最多 3 条冻结训练样本（`lineNumber,labelId,labelName,similarity,preview`）。
- **易混标签对提示**：若前两名恰好是某个冻结保护对的两侧，且 `gap < minGap`，结果带
  `protectedPairWarning { pairId, labelIds, labelNames, gap, minGap, message }`。该提示不替代状态判定
  （例如 `unknown` 也可能同时带此提示）。
- 校验失败（缺必需字段、空输入、模型不一致等）是 HTTP 错误，不产生预测记录，也不是第四种预测状态。

### 4.1 阈值诊断（训练内留一，不是独立验证）

**审阅后修正**：没有人工确认样本被排除在拟合之外，所以 `calibrateThresholds` 的结果不能称为独立验证校准。
它仍可计算暂定数值启发式（`calibrateThresholds`，对训练样本做「每条轮流排除自身后预测自己」）：

- 只有 **至少 2 个标签、每个标签至少 2 条确认样本** 才可计算诊断数值；不足或无法区分时
  `source='not-calibrated'`，用默认阈值并写明 `reason`。
- **即使能算出数值**，所有样本仍进入训练索引，因此 `thresholds.provisional` **恒为 `true`**、
  `thresholds.source='training-loo-diagnostic'`，`reason` 明示「没有样本被排除在拟合之外，不是独立验证」。
- 接受阈值：对每个训练内留一样本取 `ownScore`（同标签最大余弦）与 `otherScore`（最高跨标签余弦）；
  在两者所有取值的相邻中点里，选 **Youden J = TPR − FPR** 最大的阈值（J 并列取中位候选）。
- 最小间隔：正确 top1 的训练内留一样本的 `top1 − top2` 最小值 × `PREDICTOR_MIN_GAP_SAFETY_FACTOR = 0.5`。
  这只是数值余量；没有余量时，略近第二名但仍有把握的输入会被判
  `ambiguous`（真实 Qwen 烟测里产品留出句就是这样）。
- J ≤ 0、没有正确 top1 样本、最小间隔为 0 等无法诊断的情况走 `not-calibrated` 默认值并给 `reason`。
- 暂定默认：`acceptThreshold = 0.55`；多标签 `minGap = 0.03`；单标签 `minGap = null`。
- `validation` 记录 `method:'leave-one-out'`、`independent:false`、evaluatedCount / correctTop1Count /
  accuracy（训练内 top1 命中率）/ separability（最佳 Youden J）。这些**不是独立验证统计，不是泛化准确率**，
  也不是概率；页面把匹配分与阈值分开显示，并明确「训练内诊断（非独立验证）」。

约束：目前阈值只有一个全局接受阈值与一个全局最小间隔，不按类别单独校准；所有版本都是暂定。
要得到非暂定版本，需要实现真正留出的确认流程（训练/阈值确认分离），不能仅把标志改成 false。

## 5. 在线预测：同一文本构造、同一本地模型、同一权重公式

`predictWithPredictor(predictorId, { fields })`（`@vec-scope/api`，`POST /api/predictors/[id]/predict`）：

1. 读取 `predictors/<predId>.json`（唯一的模型数据来源；不读 `reviews/`）。
2. **必需字段** = 该版本所有 `weight > 0` 视角的字段，按视角顺序去重（字段名即字段路径，如 `content`、`title`、
   `meta.docType`）。空字符串/仅空白/缺失都是 400 `VALIDATION` 错误；不会用空值、零向量或另一个模型补位。
   请求里多余的字段会被忽略（不参与构造）。
3. 对每个活跃视角复用 `buildViewText({data: fields}, view.fields, maxCharsPerView)`（`fields-newline-join-v1`，
   同一字符截断规则），得到送入模型的文本，并逐视角记录 `text/rawLength/truncated/missingFields`。
4. `mlHealth()` 校验本地服务当前模型 **id + weightsSha256 + dimension** 与冻结的 `model` 一致；不一致 → 409 可读错误，
   不预测、不换模型。服务不可达/失败 → 503（`formatMlError` 的内容）+ 可操作提示。
5. 一次 `mlEmbed` 调用（同一 `device/dtype/batchSize` 与同一模型）编码这些视角文本，校验数量、维度与 L2 归一化
   （|‖v‖−1| ≤ 1e-3，否则拒绝）。
6. 复用 `combineWeightedVectors`：`C = l2norm(concat_i(weight_i * l2norm(embed_i)))`，只含 `weight > 0` 视角。
7. 用版本里的冻结分类器与阈值分类，返回最多 3 个候选 + 证据 + 提示；**立刻**写一条不可变测试记录。
8. `input.charTruncated`（字符截断）与 `input.tokenTruncated`（`mlEmbed` 的 token 截断标记）任一为 true 时
   `input.truncated = true` 且 `prediction.notice` 给出截断提示；预测仍基于截断后的文本。

```
PredictRequest = { fields: Record<string, string> }      // 单字段最多 50,000 字符；必填校验由服务端做
TestRecord = {
  schemaVersion: 1, kind: 'test-record', id: 'tr_…', createdAt,
  predictorId, predictorCreatedAt, runId, snapshotId,
  labelOptions: [{ labelId, labelName }],                  // 版本冻结标签清单（旧记录仍可据此选「已有标签」）
  input: { fields, views: [{ viewId, viewName, weight, text, rawLength, truncated, missingFields[] }],
           charTruncated, tokenTruncated, truncated },
  prediction: { status, candidates: [{labelId,labelName,score}],
                gap, acceptThreshold, minGap, provisional,
                protectedPairWarning, evidence: [{lineNumber,labelId,labelName,similarity,preview}], notice },
}
TestRecordView = TestRecord & { judgement: TestJudgement | null }
```

## 6. 人工判定、纠错池、历史筛选

`POST /api/test-records/[id]/feedback`（`recordTestFeedback`）请求：

```ts
TestFeedback = { verdict: 'correct' | 'wrong-label' | 'new-category' | 'uncertain',
                 correctedLabelId?: 'label_…',   // 只允许 wrong-label；必须在该记录所用版本的标签体系里
                 newLabelName?: string,          // wrong-label / new-category 可填（≤80 字）
                 note?: string }                 // ≤500 字
```

- `wrong-label` 必须至少给 `correctedLabelId` 或 `newLabelName` 之一（可同时给）；其他 verdict 不允许带纠正字段。
- 每条测试记录**至多一次**判定：第二次反馈返回 409，判定不可改写；要重新判断请再预测一条新记录。
- 判定写入 `test-judgements/<trId>.json`（`TestJudgement`），不改写测试记录本身、预测版本或任何复核状态。
- `wrong-label` / `new-category` 另写一条 `corrections/<corId>.json`（`CorrectionEntry`：`testRecordId, judgementId,
  predictorId, verdict, inputFields, predictedStatus, predictedLabelId/Name, correctedLabelId/Name, newLabelName,
  note, status: 'pending'`）。`correct` / `uncertain` 不进纠错池。
- 判定**不会**重训、不会改变当前预测器、不会加入聚类或训练集。要让纠错样本进入训练必须由用户重新确认并发布新版本。
- 测试历史默认按 `createdAt` 倒序（同毫秒按 id 倒序）；筛选：
  - `all`：全部；
  - `incorrect`：人工判定为 `wrong-label` 或 `new-category`；
  - `uncertain`：预测状态为 `ambiguous` 或 `unknown`，**或**人工判定为 `uncertain`（两者取并集）；
  - `unjudged`：还没有人工判定。
  - 可加 `predictorId=pred_…` 只看某版本的记录。

## 7. HTTP API（浏览器唯一入口）

| 方法与路径 | 请求 / 响应 |
|---|---|
| `GET /api/predictors` | `{ predictors: PredictorSummary[] }`，`createdAt` 倒序（最新在前）。 |
| `POST /api/predictors` | 请求 `{ runId }` → 201 `{ predictor: PredictorDetail }`；门禁失败 409 `{ error, context: { blockers } }`；运行不存在 404。 |
| `GET /api/predictors/[id]` | `{ predictor: PredictorDetail }`（无训练向量）；不存在 404。 |
| `POST /api/predictors/[id]/predict` | 请求 `PredictRequest` → 201 `{ record: TestRecordView }`；缺字段/空字段 400；模型不一致 409；ML 不可用 503。 |
| `GET /api/test-records?filter=all\|incorrect\|uncertain\|unjudged&predictorId=pred_…` | `{ records: TestRecordView[] }`，时间倒序；未知 filter 400。 |
| `GET /api/test-records/[id]` | `{ record: TestRecordView }`；不存在 404。 |
| `POST /api/test-records/[id]/feedback` | 请求 `TestFeedback` → 201 `{ record: TestRecordView, correction: CorrectionEntry \| null }`；重复判定 409。 |
| `GET /api/corrections` | `{ corrections: CorrectionEntry[] }`，待复核纠错池（时间倒序）。 |

共享契约均在 `packages/server/contracts/src/predictors.ts` 并从 `@vec-scope/contracts` 导出；
客户端函数/hooks 在 `packages/client/base/src/api.ts` / `hooks.ts`（`apiListPredictors`、`apiPublishPredictor`、
`apiPredictor` 系列、`apiPredict`、`apiListTestRecords`、`apiRecordTestFeedback`、`apiListCorrections`、
`usePredictors`、`usePredictor`、`useTestRecords`）。`HttpError` 现在保留服务端 `context`（发布阻断 blockers）。
API Key 仍只在服务端 LLM 连接中使用；新 API 全部不接受/不返回密钥，预测不调用 LLM。

## 8. `/test` 测试结果页

`apps/web/app/test/page.tsx` 只是壳，实际在 `apps/web/app/_components/test-workbench.tsx`（客户端组件）。

- **版本选择器**：`<select id="predictor-select">`；加载 `/api/predictors` 后默认选最新（列表第一项）；支持
  `?predictor=pred_…` 直达（从发布成功提示或历史「用此版本测试」跳转时使用），选中版本会用
  `history.replaceState` 写回 query。
- **动态必需字段**：从所选 `PredictorDetail.views` 中所有 `weight > 0` 视角的字段按顺序去重得到；第一个字段渲染为
  大的「正文」文本域（`<textarea>`），其余字段渲染为单行输入。每个字段下显示来自哪个视角。提交前在浏览器校验
  空值/缺失并显示中文错误，同时服务端也校验（绕过页面直接调 API 同样 400）。测试版本有很多字段/嵌套字段时按字段路径
  字符串填写。
- **版本摘要卡片**：标签/每类样本数、训练行数、暂定阈值、阈值来源、provisional、训练内留一诊断统计（非独立验证）、模型与权重指纹、视角与
  字段权重；`<details>` 展开标签定义、冻结证据索引、保护对。
- **提交**：`POST /api/predictors/[id]/predict` 只发送当前版本的必需字段（`Object.fromEntries(requiredFields...)`）。
  按钮在请求中显示「正在本地嵌入并预测…」；错误（校验/模型/ML 服务）以 `Alert` 显示。
- **结果卡片**：中文状态徽标（`已分类` / `多个标签接近，待确认` / `可能不属于现有类别`）；候选列表（标签 + 匹配分，
  最多 3 个）；gap、接受阈值、最小间隔、状态值；暂定提示「需人工确认」；易混标签对提示；截断提示；最多 3 条证据
  （标签、行号、相似度、预览）；版本 ID、发布时间、测试时间、记录 ID；`<details>` 里显示实际送入模型的视角文本。
- **人工判定**：结果卡片内「正确 / 标签不对 / 可能属于新类别 / 无法判断」；「标签不对」可展开选择已有标签或填新标签名；
  「可能属于新类别」可填新类别名；备注可选。保存后显示已记录判定、目标、备注与时间（不可改写），错误以 Alert 显示。
- **测试历史**：页面底部列表；筛选 tab：全部 / 人工判错 / 不确定结果 / 待判定；每项显示时间、版本 ID、状态、
  人工判定、输入正文片段、主标签与匹配分、gap、证据条数、备注；「查看结果」把该记录载入结果卡片（旧版本记录显示旧
  版本信息，也能对尚未判定的旧记录补判定）；「用此版本测试」切换选择器到该记录所指版本。刷新后历史仍在。
- **空/加载/错误态**：无预测版本时是引导去 `/runs` 的 `EmptyState`；版本列表加载骨架/失败重试；详情加载/失败重试；
  历史加载/失败重试；空历史与空筛选有各自的提示。

发布入口在 `/runs/[id]` 的复核区底部（`PredictorPublishPanel`，见 §3）。

## 9. 自动化测试与真实 Qwen 烟测

`pnpm test`（默认跳过真实 ML 烟测）新增：

- `apps/web/tests/predictor-classifier.test.ts`：受控向量测三状态、候选 top3、gap、单标签、证据、易混对提示、
  训练内留一诊断（数值估算但恒 `provisional=true`、`source='training-loo-diagnostic'`、`independent=false`）、
  provisional（样本不足/单标签/不可分）、锚点错分检查（纯函数）。
- `apps/web/tests/predictor-publish.test.ts`：04 门禁阻断（无确认标签、保护冲突）、锚点错分阻断
  （04 gate 通过但分类器留一预测锚点错 → `anchor-mispredicted`，带锚点/预测字段）、发布成功冻结内容、未复核/显式
  未归类排除、重复发布不可变、旧版本字节不变。
- `apps/web/tests/predictor-predict.test.ts`：三状态、候选/分数/gap/证据、版本与时间、缺字段/空输入校验、
  截断提示、易混对提示、暂定版本、不读可变复核状态、不调用不可达 LLM/不泄露 API Key、模型不一致 409。
- `apps/web/tests/predictor-feedback.test.ts`：四种判定、纠错池、不可变（重复判定 409）、错误矩阵、历史筛选、
  新版本与旧记录隔离。
- 测试夹具：`apps/web/tests/predictor-fixtures.ts`（6 条受控向量：A×3 / B×3，两视角权重 1 / 0.5；另有一个锚点错位夹具）、
  `predictor-test-helpers.ts`（直接调用 Next 路由 handler）、`fake-ml-server.ts` 新增 `embedOverride`（受控向量）与
  `weightsSha256`（模型不一致测试）。

真实本地 Qwen 烟测（默认跳过；需先起真实 ML 服务）：

```powershell
$env:LABELING_ML_PORT = '18766'
$env:LABELING_ML_URL  = 'http://127.0.0.1:18766'
$env:LABELING_PYTHON = 'D:\Github\数据打标\apps\model\.venv\Scripts\python.exe'
$env:LABELING_MODEL_PATH = 'D:\Github\数据打标\apps\model\models\Qwen3-Embedding-0.6B'
pnpm dev:ml    # 另一个终端

$env:LABELING_REAL_ML_SMOKE = '1'
pnpm exec vitest run apps/web/tests/real-predictor.smoke.test.ts
```

2026-12-26 本次实测（RTX 2050 4 GiB，CUDA BF16，Qwen3-Embedding-0.6B 权重指纹
`0437e45c94563b09e13cb7a64478fc406947a93cb34a7e05870fc8dcd48e23fd`，24 条夹具、2 视角 content×1 + title×0.5）：

- 真实聚类 2 个非噪声簇、0 噪声；按簇多数类建立「支付产品资料」(16 条) /「支付项目开发」(8 条)，确认 24 条训练样本；
  保护对（两侧锚点来自不同簇）建立后 04 门禁通过，05 锚点留一检查 2/2 通过，发布成功（非暂定）。
- 留一验证：24/24 top1 命中，准确率 1，可分性 J=1；接受阈值 **0.778353**；验证 gap 最小 **0.400244**
  （p10 0.410417 / p25 0.4135 / 中位 0.41888），最小间隔 = 0.400244 × 0.5 = **0.200122**。
- 留出句：「本文档介绍支付产品的功能、费率、适用场景和开通使用步骤。」→ `classified`，主标签「支付产品资料」，
  匹配分 0.838594，第二名「支付项目开发」0.554836，gap 0.283758；3 条证据均为「支付产品资料」（0.838594 / 0.836184 / 0.833771）。
- 留出句：「本项目开发方案包含需求分析、接口联调、开发排期、里程碑、测试验收和上线实施。」→ `classified`，
  主标签「支付项目开发」，匹配分 0.905639，第二名 0.473755，gap 0.431884；证据均为「支付项目开发」。
- 无关句：「今天上海天气晴朗，最高气温二十六度。」（title 填「其他」）→ `unknown`，最高分 0.272118
  （< 0.778353），第二名 0.256076，gap 0.016042。
- 人工判定「正确」写入测试记录（无纠错条目）；对同版本同输入再次预测，`prediction` 与之前完全一致。
- 旧的 `apps/web/tests/real-ml.smoke.test.ts`（运行 4 阶段）仍应保持通过。

## 10. 对票 06 的交接与未完成项（票 06 已完成，以下保留为历史）

> **票 06 完成情况**：导出 JSONL 与 `__labeling` 命名空间、统一审计 `/api/audit` + `/export` 页面、独立纠错池页面、验收夹具与真实浏览器验收均已完成；见 README 与 [docs/e2e-acceptance.md](e2e-acceptance.md)。

**06 需要做**：导出 JSONL / 测试记录与纠错池的展示或导出 / 真实浏览器从导入到测试页的验收与最终文档（不在本票；已由票 06 完成）。
本票没有实现导出、没有做最终浏览器验收，也没有改 `.scratch` 的 spec/tickets。

可供 06 复用/检查的点：

- **纠错池读取**：`GET /api/corrections`（待复核、时间倒序）；条目带有 `testRecordId/judgementId` 可回查完整输入与判定。
  本票没有纠错池页面、没有「采纳纠错建新版本」按钮、没有把纠错加入训练的自动流程。
- **测试记录与纠错均在正式标注导出之外**：`data/test-records` / `data/test-judgements` / `data/corrections`
  不应混入正式标注导出；导出应只读快照 + 有效标签 + 运行版本（06 按票 06 设计）。
- **页面选择器**：`/test?predictor=pred_…` 可直达旧版本；历史每项有「用此版本测试」。`GET /api/predictors` 新到旧。
- **数据/字段命名**已在 §1–§7 记录，可直接写进最终文档；`docs/ml-service.md` 里旧的「`/test` 仍是占位页」等
  票 02 限制说明可在 06 收尾时统一更新。
- **未做的限制/注意**：预测是单条同步 HTTP（`/embed` 一次）；没有批量预测/准确率面板（spec Out of Scope）；
  `predictWithPredictor` 对每次预测都调用 `mlHealth()` 校验模型（真实 Qwen 下会读缓存的权重指纹，首次可能慢）；
  没有删除预测版本/测试记录/纠错条目的界面或 API（不可变）；文件读取无缓存，历史数量大时全量扫描目录；
  单用户单进程假设不变。
- **阈值公式**：全局一个 `acceptThreshold` + 一个 `minGap`（= 留一最小正确 gap × 0.5 余量）；`provisional` 是
  「未经独立验证充分校准」，不是概率或置信度。06 若更换验收夹具/类别数，留意真实 Qwen 下留一验证统计与
- 审阅修正后的实际验证结果：`pnpm test` 全绿；`start`/真实 Qwen 烟测结果见本轮交付说明。旧版文档中「已校准/非暂定」表述与数值只代表 pre-review-fix 版本，当前版本所有 predictor 均为暂定；匹配分/阈值来自训练内诊断，不是独立验证。
- **真实 Qwen 烟测数据**见 §9；06 的浏览器验收需自己按正常界面走（上传 → 聚类 → 复核 → 保护对 → 发布 → /test →
  判定 → 历史），本票仅做了 API/服务级真实 Qwen 烟测，没有做浏览器验收。
