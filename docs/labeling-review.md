# 票 03：簇抽样、LLM 标签建议与人工复核

本文记录票 03 的复核数据形状、抽样与 LLM 调用语义、公开 API，以及票 04/05 需要复用的入口。

> 票 06 已补齐标注导出、统一审计与真实浏览器验收；最终说明见 [README](../README.md)，验收证据见 [docs/e2e-acceptance.md](e2e-acceptance.md)。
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
- **审阅后修正：编辑已有标签必须用 `update-label { labelId, label, note? }` 按稳定 ID 更新**。名称/定义/条件原地修改 `LabelDefinition`，所有簇绑定、子组、行覆写、保护对与锚点都沿用同一 ID 并立即显示新名称；如果新名称与另一个已有标签规范化同名则返回 409，绝不把改名当成新建另一个标签。`create-label`/接受新建议仍可按名称有意复用已有标签，但 UI 的「编辑标签内容」已改走 `update-label`。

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
- 噪声永不走簇标签；只有显式 `override-row`（或 04 票的人工子组）才能让它有标签或显式未归类。
- **04 票已实现子组**：解析优先级为 `override > subgroup > cluster > none`，并新增 `subgroupId` 字段；详见文末「票 04」第 7.2 节（下面几条是 03 票结束时的交接记录，保留作历史）。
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


---

# 票 04：混簇种子拆分、受保护标签对与发布阻断

本票在票 03 的 `ReviewState`（`data/reviews/<snapshotId>.json`，schemaVersion 仍为 1，新增字段都带默认值所以旧文件可直接读）上扩展；不修改 `data/runs/` 与 `data/cache/` 制品。计算服务的 `/embed`、`/umap`、`/hdbscan` 协议未变。

## 7.1 新增的复核状态

```ts
ReviewState {
  // 票 03 已有：labels / rowOverrides / runs / audit
  subgroups: ReviewSubgroup[],     // 数据集级子组定义（按行身份保存；旧文件缺省为 []）
  protectedPairs: ProtectedPair[], // 数据集级保护对 + 锚点（按行身份保存；缺省为 []）
}

ReviewSubgroup = {
  id: "grp_<uuid>",               // 稳定 ID（跨运行继承时不变）
  labelId,                        // 子组标签；优先级高于簇标签
  seedLineNumbers: number[],      // 创建时的两侧种子（按行身份保留，供继承/再拆分）
  lineNumbers: number[],          // 子组成员（含种子；完整覆盖被拆的簇）
  originRunId, originClusterId,   // 只记录来源运行与原 HDBSCAN 簇；不伪造新的簇
  createdAt, updatedAt, note,
}

ProtectedPair = {
  id: "pair_<uuid>",
  sides: [{ labelId, anchors: number[] }, { labelId, anchors: number[] }], // 每侧 ≥1 个已确认锚点
  createdAt, updatedAt, note,
}
```

- `RunReviewState` 新增 `subgroupIds: string[]`（**本运行生效**的子组 ID 快照）与 `subgroupsCarried: boolean`。
  子组定义只在 `state.subgroups` 存一份；某运行是否使用它由 `subgroupIds` 决定。
- **旧运行不被后来拆分改写**：在运行 B 新建/重拆子组只会改 B 的 `subgroupIds`，运行 A 的 `subgroupIds` 不变。
- **重跑继承**：某个运行第一次初始化复核状态时（`GET review` / `getEffectiveLabels` / 保护检查 / 首次动作都会懒初始化），
  从「最近一个带有非空 `subgroupIds` 的先前运行」按行身份复制这些子组 ID 到新运行的 `subgroupIds`；
  子组 ID、种子、标签、成员行保持不变（`originRunId` 仍是旧运行），并追加一条 `subgroups-carried` 审计。
  旧簇的 `clusters[*].labelId` 绝不复制到新运行；新运行的簇绑定从空开始，必须重新复核。
  没有先前子组时不继承任何东西。
- 行级覆写、标签体系、锚点、保护对本来就是数据集级，按行身份天然保留。
- 语义注意：继承来的子组在新运行里仍然生效（`override > subgroup > cluster > none`），所以它们继续把成员行标成子组标签；
  若新聚类的某个未拆分组（簇去掉子组覆盖后的剩余成员）同时包含保护对两侧锚点，就会重新触发 `cluster-mixed` 阻断。
  如果新聚类只是把两个**已经由继承子组正确分开**的锚点放进同一个 HDBSCAN 簇，则不会阻断（簇已被子组拆分）。
  新运行里再次 `apply-split` 同一簇会替换**本运行**中与该簇重叠的适用子组（包括继承来的），新子组是新 ID、`originRunId = 当前运行`。

## 7.2 最终标签解析（05/06 唯一入口）

`getEffectiveLabels(runId)`（`@workbench/api`）现在按以下优先级逐行解析，每条记录仍最多一个 `labelId`：

| 优先级 | 来源 `source` | 条件 |
|---|---|---|
| 1 | `override` | `rowOverrides` 有该行；`labelId=null` 即 `explicitlyUnclassified=true` |
| 2 | `subgroup` | 该行属于本运行 `subgroupIds` 中的某个子组（`subgroupId` 给出子组 ID） |
| 3 | `cluster` | 非噪声簇且该运行的簇绑定 `labelId != null` |
| 4 | `none` | 其他（含未覆写噪声、未复核簇） |

- `EffectiveLabelAssignment` 新增 `subgroupId: string | null`（只要该行属于某个生效子组就会给出，与 `source` 无关），`source` 增加 `'subgroup'`；`overridden` 仍只表示行级覆写；`explicitlyUnclassified` 只表示显式未归类覆写。
- 噪声行不会因簇标签得到标签；但如果它被行覆写，或按行身份继承/落在人工确认的子组里，则按 override / subgroup 得到人工确认标签（这是人工确认而非自动簇标签）。
- `getEffectiveLabels` 首次读取时会像 `GET review` 一样懒初始化该运行的复核状态（包括继承子组与懒生成样本），然后返回与 `clustering.lineNumbers` 顺序一致的全部行。
- **05 的训练行集合**：`getEffectiveLabels(runId).filter(a => a.labelId !== null)`；未确认/未复核/仅建议/被拒绝的记录 `labelId === null`，`source === 'none'`。样本原文用 `review.clusters[*].samples[*].text` 或 `buildViewText` 重算；向量用运行自己的 `combined-embeddings` 制品（`run.artifacts.combined.cacheKey`，`CombinedEmbeddingsArtifactSchema`，`lineNumbers` 与 `vectors` 对齐）——**不要用 UMAP/2D 坐标**。

## 7.3 种子拆分

- **预览**（只读、无副作用）：`previewRunSplit(runId, { clusterId, sides })`（`@workbench/api`）或 `POST /api/runs/[id]/split-preview`，请求 `SplitPreviewRequestSchema`，响应 `{ preview: SplitPreview }`。
  预览**不会**创建标签、子组或写审计；`revision` 不变。
- **确认**：`POST /api/runs/[id]/review` 的 `apply-split` 动作（`{ action:'apply-split', clusterId, sides, note? }`）。
  确认时用同一输入重新计算同一分区（确定性），随后才写状态。
- `sides` 恰好两项：`[{ seedLineNumbers: number[] (1..10), labelId? , label? }, ...]`；每侧必须且只能给 `labelId` 或 `label`（`LabelDraftSchema`）。
  - `labelId` 必须是已存在标签（否则 404）。
  - `label` 是新建/更新同名标签的草稿：**只有确认时才 upsert**（同名则更新定义，不建副本）；预览只回显名称，`labelId=null`（若已有同名标签则预览给出其已有 ID）。
  - 两侧标签必须不同（按规范化名称/id）；同一行不能同时作为两侧种子；种子行必须都属于该簇（否则 400；运行里不存在该行 404）。
  - 种子之外必须至少还有 1 条簇成员，否则 400（「没有其他成员，无法拆分」）。
- **分组算法**（`nearest-seed-centroid-cosine-v1`）：用该运行的 `combined-embeddings` 加权向量（与聚类同一表示；不用 UMAP 坐标、不再调用嵌入模型）。
  每侧质心 = 该侧种子向量的均值再 L2 归一化；种子固定留在自己一侧，其余簇成员按对两个质心的余弦相似度取较大者（完全相等时归侧 0，确定性）；
  簇的全部成员恰好被分到两个子组（不重不漏）。两侧质心余弦 ≥ 1−1e-9（无法区分）时返回可读 400；成员或种子缺少向量 / 零向量也返回可读错误。
  预览给出每组 `lineNumbers`、`count`、`seedLineNumbers`、`labelId/labelName`，以及最靠近该侧质心的最多 3 条代表记录 `{lineNumber, preview, similarity}`，并带 `embedding: { source:'combined-embeddings', cacheKey, dimension }`。
- **确认后**：为每侧新建 `ReviewSubgroup`（`grp_<uuid>`，稳定 ID；`originRunId`、`originClusterId` 保留原 HDBSCAN 簇），把它们加入本运行 `subgroupIds`；先移出本运行中与待拆簇成员有交集的旧子组 ID（仅本运行）。写 `split-applied` 审计（含两侧标签名/条数/种子行与备注）；若新建了标签另有 `label-created`/`label-updated` 审计。
- 已确认簇标签可以继续保留；子组标签在解析时优先于它。行级覆写仍最高，未被覆写的子组行 `source='subgroup'`。
- **审阅后补的改标签动作**：`update-subgroup-label { action, subgroupId, labelId, note? }`（`POST /api/runs/[id]/review`）。只允许当前运行 `subgroupIds` 生效的子组；更新 `ReviewSubgroup.labelId/updatedAt`，写 `subgroup-label-updated` 审计（摘要含旧/新名称、成员数并提醒 override 仍优先），最终标签立即按 `override > subgroup > cluster` 重算，保护报告同步重评（改错会触发 `anchor-mismatch` 等阻断）。UI 的生效子组卡片有标签下拉与「修改子组标签」按钮。
- 限制：只支持两侧；不能直接删除单个子组或合并子组（可对同一簇再次 `apply-split` 重新划分子组；撤回保护对请用保护动作）。

## 7.4 保护对与锚点

保护对是数据集级（跨运行共享），锚点按快照行号保存。动作（都走 `POST /api/runs/[id]/review`，返回最新 `review`）：

| action | 字段 | 校验与效果 |
|---|---|---|
| `create-protected-pair` | `sides: [{labelId, anchors}, {labelId, anchors}], note?` | 两标签存在且不同；每侧 `anchors` 1..20 个且不重复、不跨侧重叠；**每个锚点行必须是当前运行里最终标签正好等于该侧标签的已确认记录**（否则 400 可读错误；行不在当前运行 400；标签不存在 404）。同一对标签（无序）只能有一个保护对（409）。写 `protected-pair-created`。 |
| `update-protected-pair` | `pairId, sides, note?` | 同上校验并替换两侧标签/锚点；不能与其他保护对重复；写 `protected-pair-updated`（摘要记录旧锚点→新锚点）。`note` 省略保留原备注；提供空串则清空。 |
| `remove-protected-pair` | `pairId, note?` | 删除保护对（其锚点随之移除，不影响行标签）；写 `protected-pair-removed`（含原锚点）。不存在 404。 |

- 「已确认」的判定完全来自 `getEffectiveLabels`（override / subgroup / cluster 均可；仅草稿建议、未复核簇、未覆写噪声不行）。因此改标签后锚点校验才可通过；改掉锚点标签后冲突检查会报 `anchor-mismatch`。
- 锚点自动建议：`ProtectionReport.anchorSuggestions: [{ labelId, labelName, lineNumbers }]`，对每个有已确认行的标签最多给 3 个行号（优先该标签簇的当前样本卡，再是子组种子，再是其他已确认行）。界面用它渲染可选锚点，并允许输入其他已确认行号；建议本身不是锚点，只有创建/更新动作才落盘。
- `RunReviewView` 新增：`subgroups: ReviewSubgroup[]`（本运行生效）、`protectedPairs: ProtectedPair[]`、`protection: ProtectionReport | null`（未完成聚类时 null）。

## 7.5 共享硬冲突检查（05 发布前调用）

**入口（`@workbench/api`，均为只读计算 + 懒初始化当前运行状态）：**

```ts
getEffectiveLabels(runId): EffectiveLabelAssignment[]
getProtectionReport(runId): ProtectionReport
getPublishGate(runId): PublishGate          // { allowed, blockers, protection, ... }
assertPublishAllowed(runId): PublishGate    // 不通过时抛 ServiceError('CONFLICT', 可读信息, { blockers })
```

HTTP：`GET /api/runs/[id]/protection` → `{ protection: ProtectionReport }`（与 review 里的 `.protection` 完全同源同算法）。
`getPublishGate` / `assertPublishAllowed` 目前只在服务端 API 导出（05 可直接复用；如需给浏览器再包一层路由即可）。

**保护对（A × B）的冲突种类 `ProtectionConflict.kind`：**

1. `cluster-mixed` —— 某个非噪声簇中**未被任何生效子组覆盖的剩余成员**同时包含 A、B 两侧的锚点（未拆分混簇）。`resolutions` 含 `split-cluster`、`override-row`、`remove-pair`。
2. `subgroup-mixed` —— 某个本运行生效的子组同时包含 A、B 两侧的锚点。`resolutions` 含 `override-row`、`remove-pair`。
3. `anchor-mismatch` —— 保护对声明的锚点行不在本次运行结果里，或它当前的最终标签 ≠ 声明标签（例如后来把该行覆写成别标签、改绑簇、或在新运行里尚未重新确认）。`resolutions` 含 `override-row`、`rebind-cluster`、`remove-pair`。
4. `row-contradiction` —— 某行被**行级覆写**为 A 或 B，但它所属的簇/子组标签是保护对另一侧（覆写与所属组标签跨保护对矛盾；无子组时看簇标签，有子组时看子组标签）。`resolutions` 含 `override-row`、`rebind-cluster`、`remove-pair`。

**审阅后修正的严重程度**：每条冲突有 `severity: 'blocking' | 'warning'`。前三类（`cluster-mixed`、`subgroup-mixed`、`anchor-mismatch`）是 `blocking`；`row-contradiction` 是非锚点行覆写警告，保留在冲突列表和 UI 警告区但**不单独阻断发布**（不再额外增加 spec 之外的无条件 blocker）。一条保护对可能同时有 blocking 与 warning。

每条冲突有稳定 ID（`conf_<pairId>_<kind>_<cluster>_<subgroup>_<lines>`）、`pairId`、`kind`、`severity`、`labelIds`、`clusterId | null`、`subgroupId | null`、`lineNumbers`（具体冲突行）、`sideAAnchors` / `sideBAnchors`、`message`（中文可读）、`resolutions`。
`ProtectionReport` = `{ runId, snapshotId, checkedAt, pairs: ProtectedPairView[], conflicts, blocking, confirmedRowCount, confirmedLabelCount, anchorSuggestions }`；
`blocking === conflicts.some(c => c.severity === 'blocking')`，不再等于 `conflicts.length > 0`。`ProtectedPairView` 给出全部 `conflictIds`，以及 `blockingConflictIds` / `warningIds` 供 UI 与门禁区分。

**判定要点 / 何时不阻断：**

- 没有保护对，或保护对存在但没有 blocking 冲突 → 保护约束「已生效」（UI 明示；可能仍列 warning）。
- 两侧锚点被拆进**不同**的生效子组、且各自最终标签正确、没有覆写矛盾 → `cluster-mixed`/`subgroup-mixed` 解除，`anchor-mismatch` 也不报 → `blocking=false`。
- 未拆的簇一旦同时含两侧锚点就阻断（即使这些锚点的最终标签被行覆写「暂时」改对，也算混簇）。
- 非保护标签的行、未确认行、噪声本身都不参与混簇判定（锚点失配除外）。非锚点行覆写即使跨保护对也只产生 warning，不额外阻断；若它被设为保护锚点，则锚点归属本身由 `anchor-mismatch` 检查。
- 继承来的子组在重跑中继续生效，也会继续把锚点分开（见 7.1 的语义说明）；若新聚类把一个未拆分组又混入两侧锚点，会重新阻断。

**发布门禁（`PublishGate`）**：`blockers` 目前会产出
- `{ code:'no-confirmed-labels' }`：`confirmedLabelCount === 0`（没有任何已确认标签行）时阻断；
- `{ code:'protected-pair-conflict', pairId, conflictId }`：每个 **blocking** 保护冲突各一条（message 为对应冲突消息）；`row-contradiction` 警告不会产生 blocker。

`allowed === blockers.length === 0`。**05 必须调用 `getPublishGate(runId)`（或 `assertPublishAllowed` / `getProtectionReport`）并在其后追加自己的锚点分类检查**：
用该运行冻结分类器对 `gate.protection.pairs[*].sides[*].anchors` 中的每个锚点行预测，若预测标签不是锚点声明的 `labelId`（或不确定/未知）→ 同样必须阻断发布。
锚点行与标签可从 `getProtectionReport(runId).pairs[].sides[].{labelId, anchors}` 拿到；已确认训练行来自 `getEffectiveLabels(runId)`（`labelId !== null`）。
本票**没有**实现发布、预测器、在线预测，也没有实现「分类器对锚点预测错误」的检查。

## 7.6 审计与测试

- 新增审计动作：`split-applied`、`update-subgroup-label` 对应的 `subgroup-label-updated`、`protected-pair-created`、`protected-pair-updated`、`protected-pair-removed`、`subgroups-carried`（都沿用 `AuditEvent` 形状，含 `note` 可选、倒序返回）。`split-applied` 的摘要记录簇、两侧标签、条数、种子行；保护对事件摘要记录标签与锚点变化；撤回记录原锚点；子组改标签摘要记录旧/新标签名。
- 新增测试（公开 API / 路由服务边界，假嵌入与假 ML 服务）：
  - `apps/web/tests/review-split.test.ts`：预览无副作用（不建标签/子组/审计、revision 不变）、两组合并不重不漏、种子归各自侧、同输入可复现、HTTP 预览契约；确认后子组稳定 ID、标签优先于簇、override 仍最高、审计；错误矩阵（种子不属于簇/不存在、同标签、同名草稿、重叠种子、整簇都是种子、坏标签）；再次应用拆分。
  - `apps/web/tests/review-protection.test.ts`：保护对要求两个不同标签且双方锚点已确认；创建/更新锚点/撤回与审计；共享校验 `cluster-mixed`/`row-contradiction`/`subgroup-mixed`/`anchor-mismatch` 与拆分后解除；门禁（无确认标签、仅 blocking 冲突产生 blocker、`assertPublishAllowed` 抛错、非锚点 row-contradiction 只是 warning 且 `getPublishGate().allowed=true`）；重跑保留覆写/子组/种子/锚点/保护对、旧簇标签不沿用、旧运行不被改写；重跑合并簇重新阻断并在新运行重新拆分后解除。
  - `apps/web/tests/review-taxonomy.test.ts`：共享标签按 ID 改名后其他簇、子组、行覆写、保护对与锚点仍用同一 ID/新名称，同名冲突 409；修改子组标签后最终标签、override 优先级、保护冲突重评与审计。

## 7.7 本票限制 / 交接备注

- 只支持把簇拆成**两个**子组；没有「合并子组」「撤销拆分」「删除单个子组」动作；对同簇再次 `apply-split` 会重新划分并在本运行替换重叠子组。
- 子组按行身份跨运行继承（包括成员在新运行里变成噪声的行仍按其子组标签计入人工确认）；继承是运行首次初始化时的一次性快照，之后旧运行的改动不会回流到已初始化的运行。
- 锚点属于保护对；不能只删某一侧锚点而保留保护对（「撤回保护」会删整对，随后可重建）。更新锚点时两侧都必须仍有 ≥1 个已确认锚点。
- 保护检查是应用层的冲突检测 + 阻断，不是 HDBSCAN 原生约束；`anchorSuggestions` 只是 UI 建议（最多 3 行/标签），可能不含某个特定已确认行；可在 UI 输入其他已确认行号。
- 05 的锚点分类检查、无确认标签 / 阈值 / 冻结分类器 / 预测版本等不在本票范围内（已由票 05 补齐，见
  [docs/predictor-test.md](predictor-test.md)）。
