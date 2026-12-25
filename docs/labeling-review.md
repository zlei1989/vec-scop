# 票 03：簇抽样、LLM 标签建议与人工复核

本文记录票 03 的复核数据形状、抽样与 LLM 调用语义、公开 API，以及票 04/05 需要复用的入口。
计算服务、缓存制品、运行记录仍遵循 [docs/ml-service.md](ml-service.md)；本票不修改运行配置与聚类制品。

## 1. 边界与文件

- **标签体系/覆写/审计属于数据集（快照）**：`data/reviews/<snapshotId>.json`（`ReviewState`，schemaVersion 1）。
  同一快照的新运行共享标签体系、行级覆写与审计；行覆写按「快照 + 来源行号」保留，04 票可在同一文件里继续加拆分/保护对。
- **簇绑定/样本/LLM 建议属于运行**：保存在同一文件的 `runs[runId].clusters[clusterId]`。
  簇 ID 只在所属运行里有效；旧运行的样本、建议与绑定原样保留，新运行不会自动套用旧簇标签。
- **单向依赖不变**：浏览器只访问 Next 路由。密钥只在服务端 `getLlmConnection()` 中使用；复核视图、建议记录、审计里都没有 API Key。
- **没有大数组**：嵌入、坐标、HDBSCAN 标签仍从原有 `data/cache/` 制品按需读取；复核文件只存 ≤10 条样本文本与少量元数据。

### 1.1 `ReviewState`（落盘，`@workbench/contracts` 的 `ReviewStateSchema`）

```ts
{
  schemaVersion: 1, snapshotId, createdAt, updatedAt, revision,
  labels: LabelDefinition[],           // 数据集标签体系，按 id 引用
  rowOverrides: RowOverride[],         // 行级覆写；labelId=null 表示「显式未归类」
  runs: {
    [runId]: {
      runId, createdAt, updatedAt,
      clusters: {
        [String(clusterId)]: {        // 只包含非噪声簇（clusterId >= 0）
          clusterId,
          labelId: string | null,     // 人工接受后才有值；这是簇标签的唯一真源
          acceptedAt, acceptedSource: 'suggestion' | 'existing-label' | 'manual-label' | null,
          samples: SampleSet | null,
          attempts: SuggestionAttempt[],  // 所有请求（成功/失败）都保留
          activeSuggestionId: string | null, // 仍是 draft 的当前建议
        }
      }
    }
  },
  audit: AuditEvent[],                 // 追加写入；API 读取时倒序
}
```

- `revision` 每次落盘递增；`updatedAt` 为最后写入时间。
- 样本、建议、标签/覆写、审计全部由 `@workbench/core` 的 `readReviewState(snapshotId)` / `writeReviewState(state)` 原子读写；路径由 `getReviewFile(snapshotId)` 给出。运行不存在/快照不存在由 API 层抛 `ServiceError`。
- **不要**从 `suggestion` 或 `attempts` 推最终标签：只有 `clusters[*].labelId` 与 `rowOverrides` 生效。

### 1.2 标签实体与同名规则

```ts
LabelDefinition = {
  id: "label_<uuid>", name, definition,
  includeWhen: string[], excludeWhen: string[],
  createdAt, updatedAt,
}
```

- 名称唯一性按 `trim`、压缩内部空白、转小写后的规范化名称判断（`normalizeLabelName`）。同名不会创建第二个标签。
- 接受建议时**没有人工编辑**且已有同名标签 → 复用它，不改写已有定义；
- 接受时带 `edits` 或 `create-label`（手工创建/编辑并接受）→ 同名则按草稿更新定义/条件并写 `label-updated`，否则新建并写 `label-created`。
- 多个簇可绑定同一个 `labelId`；每个标签实体是数据集级共享定义。

### 1.3 建议状态机

- `SuggestionAttempt.status = 'succeeded' | 'failed'`；成功时 `suggestion` 是通过 Zod `.strict()` 校验的结构，`reviewStatus` 初始为 `draft`。
- `reviewStatus`: `draft → accepted | rejected | superseded`。
  - 新的成功请求会把原来仍是 `draft` 的草稿标记为 `superseded`（旧记录保留）；
  - 修改样本（重新生成或增删）也会把当前 `draft` 标记为 `superseded`；
  - 接受、拒绝或绑定其他标签后，`activeSuggestionId` 清空；`accepted` 记录带 `acceptedLabelId`；
  - 失败尝试永远不产生标签，`activeSuggestionId` 不变（若此前已有草稿，仍可继续复核它）。
- 成功返回的字段（严格，只允许这些键）：
  `name`（1–80 字）、`definition`（1–1000 字）、`includeWhen`（1–10 条）、`excludeWhen`（1–10 条）、
  `confidence`（`high|medium|low`）、`possibleMixed`（boolean）、`basedOnSamples`（1–10 个 `sampleNo`，不重复且必须属于本次请求样本）。

### 1.4 最终标签解析（05/06 与导出使用）

`getEffectiveLabels(runId)`（`@workbench/api`）按当前运行读取所有聚类行并返回 `EffectiveLabelAssignment[]`：

| 优先级 | 来源 | 条件 | `source` | 标记 |
|---|---|---|---|---|
| 1 | 行级覆写 | `rowOverrides` 有该 `lineNumber` | `override` | `overridden=true`；`labelId=null` 时 `explicitlyUnclassified=true` |
| 2 | 簇标签 | 非噪声簇且 `clusters[clusterId].labelId != null` | `cluster` | `overridden=false` |
| 3 | 未标注 | 其他（含所有未覆写噪声、未复核簇） | `none` | `labelId=null` |

- 返回顺序与聚类制品 `lineNumbers` 一致；每条记录最多一个 `labelId`。
- 行覆写是数据集级：在运行 A 上做的覆写，在运行 B 的解析中同样优先（按 `lineNumber`）。
- 噪声永不走第 2 条；只有显式 `override-row` 才能让它有标签或显式未归类。
- 04 票加入复核子组时，建议在解析里插在「行级覆写」与「簇标签」之间：`override > subgroup > cluster > none`；给 `RunReviewState` 增加例如 `subgroups`/`seedAssignments`，沿用同一个 `ReviewState` 文件，并扩展 `getEffectiveLabels` 即可。**本票未实现子组**。
- 05 票的训练行集合：`getEffectiveLabels(runId).filter(a => a.labelId !== null)`；被拒绝/未接受的建议不会出现在这里。分类器还需要用标签 `labels` 与样本行号去取原始视角文本/嵌入；样本与成员信息可从 `getRunReview` / `clusters[*].samples` / 聚类制品得到。

## 2. 抽样

### 2.1 懒生成

- `GET /api/runs/[id]/review` 首次对**已完成**的运行调用时，为每个非噪声簇生成样本集并写一条 `samples-generated` 审计；再次读取不再改变。尚未有聚类制品时返回空的 `clusters: []`，动作返回 409。
- 初始种子 = `run.config.seed`。默认上限 `REVIEW_SAMPLE_LIMIT = 10`；簇大小不足 10 时取全部成员。
- 样本文本 = 运行活跃视角（`weight > 0`）的 `buildViewText` 结果以 `\n\n` 去重连接（与运行详情预览同源，但保留完整文本），随样本存 `text` 与 180 字 `preview`。

### 2.2 入选原因与配额

- 计算每簇成员到聚类空间质心的欧氏距离（读取 `cluster-coordinates` 制品；缺失则 `distanceToCentroid=null`）。
- 排序：代表样本 = 成员强度高优先、再距离中心近；差异样本 = 距离中心远优先、再成员强度低；随机样本 = 用确定性 PRNG（mulberry32；种子与簇 id 混合）洗牌全部成员。
- 配额（`target = min(10, size)`）：代表 `max(1,min(3,floor(0.3*target)))`（target<3 为 1），差异 `max(1,min(2,floor(0.2*target)))`（target<3 为 0），其余随机；不足时从无重复成员补齐。每个样本的 `reasons` 是 `random|representative|diverse|manual` 的非空数组（人工补入为 `manual`）。
- 样本顺序即 `sampleNo=1..n`；样本集同时记录 `seed`、`createdAt`、`updatedAt`、`history[]`（generate/regenerate/replace，含种子、行号、备注、明细）。

### 2.3 重新生成与替换

- `regenerate-samples`：可指定 `seed`（0..2^31-1）；省略则 `当前 seed + 1`（到上限回到 0）。同样种子与成员/坐标得到同样结果；会追加历史与 `samples-regenerated` 审计，并把当前草稿置为 `superseded`。
- `replace-sample`：`removeLineNumber` 必须在当前样本内；可选 `addLineNumber` 必须是同簇成员、不在当前样本中；补入项原因 `manual`，重新编号并保留 seed。仅移除（不补入）允许，样本数可少于 10。`sampleNo` 每次调整后重新从 1 连续编号。写历史与 `sample-replaced` 审计。
- 样本调整不会改写已接受的簇标签。

## 3. LLM 调用（服务端）

- 连接来自票 01 的 `data/llm-settings.json`，读取入口 `getLlmConnection()`（含密钥，仅服务端）。未配置时视图 `llm.configured=false`、`pendingRequest=null`、`pendingUnavailableReason` 提示可人工命名；`request-suggestion` 返回 409 且提示配置或人工命名。
- 聊天补全端点：`baseUrl` 末尾为 `/chat/completions` 则原样使用，否则追加 `/chat/completions`；`Content-Type: application/json`，API Key 非空时 `Authorization: Bearer <key>`。60 秒超时。
- 请求体（`LlmRequestBody`）：`{ model, messages: [system, user], temperature: 0.2, stream: false }`。
  - system 只包含命名任务与 JSON 输出规范（字段名与约束）；
  - user 只包含 `{ samples: [{ sampleNo, text }] }`（当前样本集的完整文本）；
  - 不发送来源行号、簇 ID、成员强度、原因、原始 JSON 的未选字段或整份数据。样本在本地另有 `attempt.samples[]` 保存 `{sampleNo,lineNumber,text}` 用于追踪，但不在 HTTP 请求中。
- `GET review` 的 `clusters[*].pendingRequest` 与真正发送的请求由同一个 `buildSuggestionRequest(model, samples)` 构造，**完全相等**（测试断言 fake 端点收到的 body deep-equal 预览）；UI 发送前可展开查看完整 messages。
- 请求失败/HTTP 非 2xx/响应不是聊天补全信封/`content` 不是 JSON/结构化校验失败/`basedOnSamples` 越界，全部落为 `status='failed'` 的 `SuggestionAttempt`（`error` 可读、`rawContent` 保留截断的原文），HTTP 返回 200 和最新 review；不产生 `suggestion`、不改变标签。`suggestion-failed` 审计记录失败摘要。
- 成功只进入 `draft`，需要人工接受；`suggestion-succeeded` 审计。
- 允许助手 content 被单个 Markdown 代码块包裹（取内部 JSON 再解析）；其余多余文字会被当作解析失败。严格对象拒绝额外字段。

## 4. HTTP API

| 方法与路径 | 说明 |
|---|---|
| `GET /api/runs/[id]/review` | 返回 `{ review: RunReviewView }`。首次读取时懒生成样本。 |
| `POST /api/runs/[id]/review` | 请求体为 `ReviewAction`（见下），返回最新 `{ review }`；`request-suggestion` 是异步的。 |
| `GET /api/runs/[id]/audit` | `{ snapshotId, events: AuditEvent[] }`，本快照全部审计倒序（含其他运行的记录，`runId` 区分）。 |
| `GET /api/runs/[id]/effective-labels` | `{ runId, assignments: EffectiveLabelAssignment[] }`；解析规则见 1.4。 |

`RunReviewView` = `{ runId, snapshotId, revision, labels, clusters, overrides, noise, llm, audit }`：

- `clusters[*]` 在 `ClusterReviewState` 基础上多了 `pendingRequest`（当前样本 + 当前模型）与 `pendingUnavailableReason`；
- `noise` 是**全部**噪声行（不是运行详情里的 20 条预览），带 `preview`、`probability`、`overridden`、`effectiveLabelId/effectiveLabelName`；
- `llm` 只含 `configured/baseUrl/model/apiKeyConfigured`；
- `audit` 为本快照全部事件，按时间倒序。

### 4.1 `ReviewAction`（判别联合 `action`）

| action | 其他字段 | 语义 |
|---|---|---|
| `regenerate-samples` | `clusterId, seed?, note?` | 重新抽样并追加历史/审计 |
| `replace-sample` | `clusterId, removeLineNumber, addLineNumber?, note?` | 移出/补入簇内样本 |
| `request-suggestion` | `clusterId` | 调用 LLM（服务端），记录成功或失败尝试 |
| `accept-suggestion` | `clusterId, suggestionId, edits?, note?` | 接受当前草稿；`edits` 是完整 `LabelDraft`（名称/定义/包含/排除） |
| `reject-suggestion` | `clusterId, suggestionId, note?` | 拒绝当前草稿 |
| `bind-label` | `clusterId, labelId, note?` | 把簇绑定到已有标签 |
| `create-label` | `clusterId, label, note?` | 手工创建或更新同名标签并接受 |
| `override-row` | `lineNumber, labelId: string \| null, note?` | 行级覆写；`null` = 显式未归类 |
| `clear-row-override` | `lineNumber, note?` | 清除覆写，恢复簇标签/未标注 |

- cluster 相关动作对不存在的簇返回 404；未完成聚类返回 409；非法行号/样本调整返回 400；不存在的标签 404。
- `note` 最长 500 字，写入对应审计事件的 `note`。
- 状态不合法（接受/拒绝非当前草稿、Suggestion 已 superseded 等）返回 409。
- 名字类错误保留中文可读 `error`（`ServiceError` → `{ error }`）。

### 4.2 审计事件

`AuditEvent = { id: "aud_...", at, snapshotId, runId, clusterId|null, lineNumber|null, action, labelId|null, note|null, summary }`。

事件类型：`samples-generated`、`samples-regenerated`、`sample-replaced`、`suggestion-requested`、`suggestion-succeeded`、`suggestion-failed`、`suggestion-rejected`、`label-created`、`label-updated`、`cluster-label-accepted`、`row-override-set`、`row-override-cleared`。

## 5. 对 04/05 的交接（摘要）

- **读取入口**：`@workbench/api` 导出 `getRunReview(runId)`、`getRunAudit(runId)`、`getEffectiveLabels(runId)`、`applyReviewAction(runId, action)`；`@workbench/core` 导出 `readReviewState/writeReviewState/createEmptyReviewState/getReviewFile`；契约在 `@workbench/contracts` 的 `LabelDefinition`、`ClusterReviewState`、`SuggestionAttempt`、`ReviewState`、`RunReviewView`、`EffectiveLabelAssignment`、`ReviewActionSchema`。
- **04 可扩展的位置**：`ReviewActionSchema`（加 split/protect 动作）、`RunReviewState`/`ClusterReviewState`（加子组与保护对，建议 bump `schemaVersion` 或加可选字段的迁移）、`getEffectiveLabels`（在 override 之后、cluster 之前插子组规则）。锚点/种子应引用 `lineNumber`；样本与成员信息已有读取入口。保护对的冲突检查需额外读取 `HdbscanAssignmentsArtifact`（或 `RunDetail.points` 的 `cluster`）与 `getEffectiveLabels`。
- **05 用最终标签**：`getEffectiveLabels(runId)` 就是「已接受簇标签 + 行级覆写」的逐行结果；`labelId != null` 且非 `explicitlyUnclassified` 的行可作确认训练集（04 加子组后沿用同一函数）。被拒绝的标签不在 `labels` 中，未接受建议只在 `attempts` 里且 `reviewStatus='draft'|'rejected'|'superseded'`。样本文本用 `ReviewSample.text`（与运行视角一致）；如需原始记录/视角嵌入，继续用现有 `readSnapshot` 与缓存制品，不要用 LLM 在线分类。
- **重跑语义**：新 run 的 `clusters[*].labelId` 初始为空（旧簇标签不自动套）；`rowOverrides` 与 `labels` 是数据集级仍存在；`getEffectiveLabels(newRunId)` 会按新簇+旧覆写重新解析。04 的保护对/子组重评需要在同一状态上实现。
- **测试**：`apps/web/tests/review-sampling.test.ts`、`review-labels.test.ts`、`review-llm.test.ts` 通过公开路由/服务边界覆盖抽样、合并、覆写、最终标签、LLM 成功/失败与重试。`fake-llm-server.ts` 是真实本地 HTTP 兼容端点替身（不是产品内 mock）；产品代码只通过 `fetch` 调设置的 endpoint。

## 6. 本票限制

- 未实现种子拆分、受保护标签对、发布/预测器、测试历史、导出（04–06）。
- LLM 请求是单次同步 `POST`；没有流式输出、重试队列、并发限制或取消按钮。页面在请求期间禁用该簇动作；60 秒超时后记为失败。
- 没有标签合并/重命名/删除的单独管理界面；通过编辑/重新接受或手工创建同名标签来维护定义。标签名唯一规则是规范化后的名称；不做多语言同义词自动判定。
- 复核状态没有版本历史快照（只有追加的审计事件和保留的样本/建议尝试）。行级覆写和簇绑定以当前值为准；历史见审计。
- `reviews/<snapshotId>.json` 未按运行裁剪；同一快照的多次运行的样本/建议都会保留。大样本量时 `GET review` 会返回全部噪声行与历史尝试（非嵌入大数组）。
- 与其他本地状态一样，多进程并发写同一数据目录未加锁；单用户单 Next 进程假设不变。
