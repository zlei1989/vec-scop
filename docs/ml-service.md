# 票 02：本地 Qwen / UMAP / HDBSCAN 计算服务与运行数据

本文记录票 02 的计算服务协议、运行数据形状、组合向量公式、缓存键与重试语义，
供票 03–05 复用。文中的路径都相对数据目录（默认仓库根 `data/`，可用 `LABELING_DATA_DIR` 覆盖）。

## 1. 边界与启动

- **浏览器只访问 Next.js**：所有 `/api/*`（包括 SSE）都在 Next 的 Node 路由层。浏览器不直接调用 Python，也不接触嵌入向量；浏览器拿到的运行详情只有摘要、2D 点坐标、标签和文本预览。
- **Python 服务只监听回环地址**：模型侧代码、启动/停止脚本、依赖和基准资料统一在 `apps/model`（见 `apps/model/README.md`）。`apps/model/app.py` 是 FastAPI 应用，`apps/model/run.py` 强制绑定 `127.0.0.1`，端口取 `LABELING_ML_PORT`（默认 `8765`）。Next 端通过 `LABELING_ML_URL`（默认 `http://127.0.0.1:${LABELING_ML_PORT:-8765}`）访问它。
- **模型只在本地加载**：模型 id 固定为 `Qwen/Qwen3-Embedding-0.6B`，默认路径 `apps/model/models/Qwen3-Embedding-0.6B`，可用 `LABELING_MODEL_PATH` 覆盖。服务设置 `HF_HUB_OFFLINE=1`、`TRANSFORMERS_OFFLINE=1`，并用 `local_files_only=True` 打开模型；不存在任何联网下载、远程嵌入或随机假向量路径。真实运行使用 sentence-transformers 的 `encode_document`（不添加 query 指令），文档/库内/新输入都走同一模式。
- **CUDA 是默认，CPU 必须明确选择**：`cuda` 固定 `bfloat16` + SDPA；`cpu` 固定 `float32` + eager（同一份本地权重）。GPU 不可用或 OOM 时只返回可读错误，不静默降级。服务把模型的 `max_seq_length` 上限固定为 **2048 token**（4 GiB 显存的安全上限）。

启动方式：

```powershell
# 同时启动 Next (127.0.0.1:3084) 与本地计算服务 (127.0.0.1:8765)
pnpm dev

# 分开调试
pnpm dev:web
pnpm dev:ml
pnpm ml:stop      # 读取 data/ml-service.pid，并先通过 /health 与 pid 校验身份后结束
```

`pnpm dev:ml` 默认用 `apps/model/.venv` 的解释器。worktree 或其它位置可显式指定已有环境（不要复制/重下模型）：

```powershell
$env:LABELING_PYTHON = 'D:\Github\数据打标\apps\model\.venv\Scripts\python.exe'
$env:LABELING_MODEL_PATH = 'D:\Github\数据打标\apps\model\models\Qwen3-Embedding-0.6B'
pnpm dev:ml
```

依赖版本记录在 `apps/model/requirements.txt`（`fastapi==0.168.4`、`uvicorn==0.58.0`、`umap-learn==0.6.1`、`scikit-learn==1.10.0`）与 `apps/model/requirements.lock.txt`（`pip freeze`）。HDBSCAN 使用 scikit-learn 自带实现。模型相关环境变量示例见 `apps/model/.env.example`。

## 2. Python HTTP 协议（camelCase JSON）

所有错误使用同一形状，HTTP 状态码表达类别；`hint` 是给用户的可操作建议：

```json
{ "error": { "code": "OUT_OF_MEMORY", "message": "CUDA 显存不足…", "hint": "减小批量或明确选择 CPU…" } }
```

常见 code：`INVALID_REQUEST`、`MODEL_UNAVAILABLE`、`MODEL_NOT_LOADED`、`CUDA_UNAVAILABLE`、`OUT_OF_MEMORY`、`MODEL_LOAD_FAILED`、`INFERENCE_FAILED`、`UMAP_FAILED`、`HDBSCAN_FAILED`、`INTERNAL_ERROR`。Next 的 `MlClientError` 会把 code、message、hint 原样转成失败阶段的 `error` 文本（`message\nhint`）。

### `GET /health`

不加载模型（只读模型目录、权重指纹与 CUDA 可用性），首次调用会计算一次权重 SHA-256（约 1.2 GB 流式读取），之后缓存。

```json
{
  "ok": true,
  "service": "labeling-ml",
  "serviceVersion": "1.0.0",
  "protocolVersion": 1,
  "pid": 1234,
  "model": {
    "id": "Qwen/Qwen3-Embedding-0.6B",
    "path": "…/apps/model/models/Qwen3-Embedding-0.6B",
    "exists": true,
    "localOnly": true,
    "dimension": 1024,
    "maxSeqLength": 2048,
    "weightsSha256": "0437e45c…",
    "loaded": false,
    "loadedDevice": null,
    "loadedDtype": null,
    "loadError": null
  },
  "cuda": { "available": true, "deviceName": "NVIDIA GeForce RTX 2050", "totalMemoryBytes": 4294508544, "torchVersion": "2.11.0+cu128" },
  "libraries": { "torch": "…", "sentenceTransformers": "…", "umap": "…", "scikitLearn": "…", "numpy": "…" },
  "problems": []
}
```

`ok=false` 时 `problems` 逐条给出原因（模型目录/权重/必需文件缺失等）。`loaded` 初始为 false 是正常的：模型在第一次真正嵌入时加载。`GET /model/status` 返回 `{model, cuda, libraries}`。

### `POST /model/load`

请求 `{ "device": "cuda" | "cpu", "dtype": "bfloat16" | "float32" }`；只接受 `cuda+bfloat16` 与 `cpu+float32`。
返回 `{ model, cuda, libraries }`。同设备/精度重复调用是幂等的；切换设备/精度会释放旧模型再加载。加载、嵌入、UMAP、HDBSCAN 都由进程内的锁串行化，4 GiB 显存不会同时驻留两份模型。

### `POST /embed`

```json
{ "texts": ["视角文本 1", "…"], "batchSize": 4, "device": "cuda", "dtype": "bfloat16" }
```

`texts` 1–512 条；`batchSize` 1–64；`device`/`dtype` 可省略（省略时要求模型已加载）。响应：

```json
{
  "vectors": [[0.0, "… 1024 维"]],
  "dimension": 1024,
  "count": 2,
  "tokenCounts": [18, 24],
  "tokenTruncated": [false, false],
  "model": { "loaded": true, "loadedDevice": "cuda", "loadedDtype": "bfloat16", "…": "…" }
}
```

- 向量按输入顺序返回，**每个向量都严格 L2 归一化**：模型在 BF16 下归一化只有近似精度（实测范数偏差可达 1e-3），所以 Python 在返回前用 float64 重新归一化并转回 float32。Next 端会验证维度一致且 `|‖v‖ − 1| ≤ 1e-3`，否则拒绝这次嵌入（阶段失败、可重试）。
- `tokenCounts` 是对完整输入文本（不截断）分词后的 token 数；`tokenTruncated[i]=true` 表示超过 `max_seq_length`，模型会在嵌入时截断。Node 会把字符截断与 token 截断 OR 起来，逐行写入视角制品的 `charTruncated` / `tokenTruncated`。
- 文本构造与字符截断由 Next 负责（见 `fields-newline-join-v1`）；服务不会自行添加任何字段名或 query 指令。

### `POST /umap`

```json
{ "vectors": [[…]], "nNeighbors": 15, "minDist": 0.1, "nComponents": 10, "metric": "cosine", "seed": 42 }
```

- 需要 ≥ 3 行且每行维度一致、有限。服务内部把有效参数钳制为 `n_neighbors = min(nNeighbors, max(2, N−1))`、`n_components = min(nComponents, max(1, N−1))`，并在响应的 `effective` 里报告实际使用值。Next 在创建运行时要求有效 `n_components ≥ 2`（默认 10）。
- `fit_transform` 使用 `random_state=seed`、`n_jobs=1`。优先 `init='spectral'`；极小/不连通数据上谱初始化失败时自动改用 `init='random'`（`effective.init` 与 `fallback` 字段记录；Node 将其写入运行提示）。
- 响应：`{ coordinates: number[N][effective.nComponents], effective: { nNeighbors, nComponents, minDist, metric, seed, init }, umapVersion, fallback }`。
- **聚类 UMAP（n_components 默认 10）与 2D 展示 UMAP 是两次独立调用**；只有聚类坐标进入 HDBSCAN。

### `POST /hdbscan`

```json
{
  "coordinates": [[…]],
  "minClusterSize": 5,
  "minSamples": null,
  "clusterSelectionMethod": "eom",
  "clusterSelectionEpsilon": 0,
  "allowSingleCluster": false
}
```

响应 `{ labels: number[N], probabilities: number[N], clusterCount, noiseCount, sklearnVersion }`：

- `labels[i] = -1` 表示噪声（不是标签，也不是失败）；其余为 `0..k−1` 的簇编号。`clusterCount` 是不同非负标签的数量。
- `probabilities[i]` 是 sklearn `HDBSCAN.probabilities_`（0..1 的成员强度，保留给后续复核/抽样使用，**不是**概率校准或类别权重）。
- 需要 `minClusterSize ≤ N`；`minSamples=null` 交给 sklearn 自动（默认同 `min_cluster_size`）。`metric` 固定 euclidean。

## 3. Next 编排、阶段与缓存

运行配置创建后不可修改。阶段按固定顺序执行：`embed → reduce → cluster → visualize`，每个阶段记录 `status`（`pending|running|completed|failed|cancelled`）、`progress`（0..1）、`detail`、`error`、起止时间、`durationMs`、`cacheKey`、`cacheHit`。

队列在 `globalThis[Symbol.for('labeling-workbench.run-runner.v1')]`，单进程内**串行执行**所有运行（4 GiB GPU 上避免多个运行互相抢显存/切换模型）。同一 run 在队列或执行中时，再次 retry 会得到 `409 CONFLICT`。已完成 run 的 retry 也返回 409（需要调整参数时新建运行）。`GET /api/runs/[id]` 读取到非终态但本进程队列里没有该 run（服务重启/被杀）时，会把正在执行的阶段标为 failed、run 标为 failed（`failedStage` 指向该阶段），错误信息说明中断且可重试；已有缓存制品不删除。

每个阶段先算缓存键，命中则直接复用本地制品（**不调用 Python**），并记录 `cacheHit=true`；未命中才调用计算服务。缓存是内容寻址的、跨 run 复用（`data/cache/<kind>/<cacheKey>.json`），键为 SHA-256 前 32 位十六进制：

| 制品 kind | 缓存键包含（`canonicalJson` 后哈希） |
|---|---|
| `view-embeddings` | `version`、`serviceVersion`、模型 `{id, weightsSha256, dimension, device, dtype, batchSize}`、`textRule`、`maxCharsPerView`、`textsDigest`（该视角所有记录构造文本的 SHA-256）。**不含**视角名称/权重/字段路径本身，因此改权重或改名不会重算该视角嵌入。 |
| `combined-embeddings` | `version`、`vectorFormula`、按配置顺序的活跃视角 `sourceKeys`、各视角 `weights`（>0）、`lineNumbers`。 |
| `cluster-coordinates` | `version`、`combinedKey`、有效 UMAP 参数 `{nNeighbors, nComponents, minDist, metric, seed}`、`umapVersion`、`serviceVersion`。 |
| `hdbscan-assignments` | `version`、`reductionKey`、完整 HDBSCAN 参数、`sklearnVersion`、`serviceVersion`。 |
| `visualization-coordinates` | `version`、`combinedKey`、展示 UMAP 参数 `{nNeighbors, nComponents:2, minDist, metric, seed}`、`umapVersion`、`serviceVersion`。 |

由此：改视角权重只让 combined 及其下游失效（各视角嵌入复用）；改 HDBSCAN 参数只重算 cluster（embed/reduce/visualize 复用）；改 2D 展示参数只重算 visualize（embed/reduce/cluster 复用）。视角文本内容的改变会改变该视角的 `textsDigest`，只重算该视角嵌入及下游。

失败语义：某阶段抛出/返回错误时，该阶段 `status=failed`、`error` 为可读文本（必要时包含多行 hint）；run `status=failed`、`failedStage=<阶段>`、`error` 同上；后续阶段保持 `pending`。重试通过 `POST /api/runs/[id]/retry`：保留 `completed` 阶段，把其余阶段重置为 `pending` 后重新入队；已完成阶段接着跑时会标记 `cacheHit=true` 并直接复用，不会重复调用计算服务。失败阶段内已经完成的视角嵌入也会保留（embed 阶段逐个视角写缓存），所以 embed 中途失败后重试只重算缺失视角。

**重试不改配置、不覆盖旧运行**；调整权重/参数请用 `POST /api/runs` 新建运行，`/runs?from=<runId>` 只是前端预填。

## 4. 组合向量与文本构造（票 04/05 必须复用）

文本构造规则 `fields-newline-join-v1`（`buildViewText(record, fields, maxCharsPerView)`）：

1. 按视角 `fields` 的顺序，用 `readFieldPath` 取值并格式化为文本；空白字符串、null、缺失值跳过，并计入 `missingFields`。
2. 非空值 `trim()` 后用换行符 `\n` 连接（不添加字段名或任何标签）。
3. 整段长度超过 `maxCharsPerView`（默认 1200，范围 200–2000，按 UTF-16 code unit）时保留前 `maxCharsPerView` 个字符并标记 `truncated`。
4. 文本为空时 `missing=true`（该记录仍然参与嵌入，会用空字符串经过同一模型编码）；创建运行时，权重 > 0 的视角必须在快照里至少有一条可用文本，否则 400 并提示该视角不能作为聚类信号。

合并公式（`COMBINED_VECTOR_FORMULA`）：

```text
对每个 weight_i > 0 的视角（按运行配置中的视角顺序，零权重视角不占据维度）：
  e_i = L2norm(embed_i)                       # 输入嵌入本身已由服务归一化，此步仍显式归一化
  c   = concat_i (weight_i * e_i)
C = L2norm(c)                                 # 合并后的聚类向量，再整体 L2 归一化
```

`@workbench/api` 导出 `buildViewText`、`combineWeightedVectors`、`normalizeVector`、`l2Norm`、`snapshotContentDigest`、`viewEmbeddingCacheKey`、`combinedEmbeddingCacheKey`、`reductionCacheKey`、`clusteringCacheKey`、`visualizationCacheKey`。票 04/05 在 Node 服务端构造新输入嵌入时必须使用同一个 `buildViewText`、同一模型（`/embed` 的 document 模式、相同权重/字段顺序）和 `combineWeightedVectors`，不要另写一套公式；在线预测不经过 UMAP/HDBSCAN，也不能用 2D 坐标。

`RunRecord.config` 里包含 `views: [{ id: "view_1", name, fields, weight }]`（按数组顺序即拼接顺序）。`RunRecord.snapshot.contentDigest` 是快照参与记录（`lineNumber` + `rawJson`）的 SHA-256 前 32 位；`RunRecord.snapshot.id` 用来找原始快照。

## 5. 本地文件与数据形状

```text
data/
  runs/<runId>/run.json                       # RunRecord（小对象，含配置、阶段、制品引用；无大数组）
  cache/view-embeddings/<cacheKey>.json       # 每个视角一个；向量 N×D
  cache/combined-embeddings/<cacheKey>.json   # 合并聚类向量 N×(Σ活跃视角维度)
  cache/cluster-coordinates/<cacheKey>.json   # 聚类 UMAP 坐标 N×n_components
  cache/hdbscan-assignments/<cacheKey>.json   # 标签 + 成员强度 N
  cache/visualization-coordinates/<cacheKey>.json # 2D 展示坐标 N×2
  ml-service.pid                              # pnpm dev:ml 写入（ml:stop 读取）
```

所有数组行与 `lineNumbers` 一一对应（`index i ↔ snapshot.records` 中 `lineNumber === lineNumbers[i]` 的记录），N = 该快照有效记录数（`stats.recordCount`）。快照记录本身是 `data/snapshots/<snapshotId>/snapshot.json`，行身份为快照 + `lineNumber`。

### 视角嵌入 `view-embeddings`

```ts
{
  schemaVersion: 1, kind: "view-embeddings", cacheKey, createdAt,
  textRule: "fields-newline-join-v1", maxCharsPerView,
  model: { id, weightsSha256, dimension, device, dtype, batchSize, serviceVersion },
  lineNumbers: number[N], dimension: D, normalized: true,
  vectors: number[N][D],             // 每行 L2 归一化
  missing: boolean[N],               // 文本为空
  charTruncated: boolean[N],         // 超过 maxCharsPerView
  tokenTruncated: boolean[N],        // 超过模型 2048 token 上限（服务端实际会截断）
  tokenCounts: number[N]             // 完整文本的 token 数
}
```

### 合并向量 `combined-embeddings`

```ts
{
  schemaVersion: 1, kind: "combined-embeddings", cacheKey, createdAt,
  lineNumbers: number[N], dimension: Dc, normalized: true,
  vectorFormula: "l2norm(concat_i(weight_i * l2norm(embed_i)))",
  sourceKeys: string[K],             // 活跃视角的 view-embeddings cacheKey（按顺序）
  weights: number[K],                // 对应视角权重（>0）
  partDimensions: number[K],         // 各视角维度
  vectors: number[N][Dc]             // 整体 L2 归一化
}
```

### 聚类坐标 `cluster-coordinates`

```ts
{
  schemaVersion: 1, kind: "cluster-coordinates", cacheKey, createdAt,
  lineNumbers: number[N], dimensions: number, coordinates: number[N][dimensions],
  requested: { nNeighbors, minDist, nComponents, metric },
  effective: { nNeighbors, nComponents, minDist, metric, seed, init: "spectral"|"random" },
  umapVersion: string
}
```

### HDBSCAN 指派 `hdbscan-assignments`

```ts
{
  schemaVersion: 1, kind: "hdbscan-assignments", cacheKey, createdAt,
  lineNumbers: number[N],
  labels: number[N],                 // -1 = 噪声；>=0 簇编号
  probabilities: number[N],          // 成员强度 0..1（sklearn probabilities_）
  clusterCount, noiseCount,          // 与 labels 本地计数一致
  params: { minClusterSize, minSamples, clusterSelectionMethod, clusterSelectionEpsilon, allowSingleCluster },
  sklearnVersion: string
}
```

### 2D 展示坐标 `visualization-coordinates`

```ts
{
  schemaVersion: 1, kind: "visualization-coordinates", cacheKey, createdAt,
  lineNumbers: number[N], dimensions: 2, coordinates: number[N][2],
  requested: { nNeighbors, minDist, metric },
  effective: { nNeighbors, nComponents: 2, minDist, metric, seed, init },
  umapVersion: string
}
```

### 运行记录 `RunRecord`（`runs/<runId>/run.json`）

关键字段：`schemaVersion: 1`、`id`（`run_<uuid>`）、`createdAt`、`updatedAt`、`revision`（每次持久化递增，SSE 用来判变化）、`snapshot: { id, filename, recordCount, contentDigest }`、`config`（见下）、`status`、`stages[4]`、`failedStage`、`error`、`cancelRequestedAt: string|null`、`warnings[]`、`stats`、`artifacts`、`model`、`runtime`。`snapshot.recordCount` 与 `stats.recordCount` 都只统计本次实际参与的有效记录；`snapshot.contentDigest` 对参与记录的原始 JSON 计算。

```ts
config = {
  snapshotId, views: [{ id, name, fields: string[], weight }],
  membership: { excludedLineNumbers: number[] }, // 用户显式排除的有效来源行
  seed,
  model: { id, device, dtype, batchSize, maxCharsPerView },
  umap: { nNeighbors, minDist, nComponents, metric },
  visualization: { nNeighbors, minDist, metric },
  hdbscan: { minClusterSize, minSamples: number|null, clusterSelectionMethod: "eom"|"leaf", clusterSelectionEpsilon, allowSingleCluster },
}
stats = { recordCount, combinedDimension: number|null, clusterCount: number|null, noiseCount: number|null, noiseRatio: number|null }
```

`artifacts` 是各制品的引用：

```ts
{
  views: [{ viewId, skipped, cacheKey|null, path|null, dimension|null, recordCount, missingCount, truncatedCount }],
  combined: { cacheKey, path, recordCount, byteSize, dimension, viewIds, weights, vectorFormula } | null,
  reduction: { cacheKey, path, recordCount, byteSize, dimensions, requested, effective } | null,
  clustering: { cacheKey, path, recordCount, byteSize, clusterCount, noiseCount } | null,
  visualization: { cacheKey, path, recordCount, byteSize, dimensions: 2, requested, effective } | null,
}
```

`path` 是相对数据目录的 POSIX 路径（如 `cache/hdbscan-assignments/<key>.json`），`byteSize` 是制品文件大小。`skipped=true` 表示该视角权重为 0（未嵌入，字段统计仍记录）。`model` 记录 `{ id, device, dtype, dimension, maxSeqLength, weightsSha256, batchSize, maxCharsPerView, serviceVersion }`，`runtime` 记录 `{ serviceVersion, libraries }`。失败的 run 也保留已经生成的部分 artifacts/views。

### 浏览器运行详情 `RunDetail`

`GET /api/runs/[id]` 与 SSE 返回 `RunRecord` 加上：

- `points: [{ lineNumber, x, y, cluster, probability, preview }]`（2D 展示坐标 + 标签 + 成员强度 + 前 180 字符的文本预览；不包含嵌入向量）
- `clusters: [{ id, size, meanProbability, representatives: [{ lineNumber, preview, probability }] }]`（按大小降序；代表成员是按成员强度降序的前 5 条）
- `noiseMembers: [{ lineNumber, preview, probability }]`（最多前 20 条噪声预览；`stats.noiseCount` 是完整数量）
- `truncation: { evaluatedRowCount, truncatedRowCount, rows: [{ lineNumber, charTruncated, tokenTruncated, views: [{ viewId, viewName, charTruncated, tokenTruncated }] }] }`（逐行字符/token 截断标记；不列出未截断行）
- `detailError: string|null`（完成但制品缺失/损坏时的可读提醒）

列表接口 `GET /api/runs` 只返回 `RunRecord[]`（无 `points/clusters`、无向量）。浏览器永远拿不到 `vectors` / `coordinates` 大数组。

## 6. Next HTTP 路由（浏览器唯一入口）

| 方法与路径 | 说明 |
|---|---|
| `GET /api/runs` | `{ runs: RunRecord[] }`，按创建时间倒序；会先对账孤立运行 |
| `POST /api/runs` | 请求 `CreateRunRequest`；创建并后台启动；返回 201 `{ run: RunDetail }`。`snapshotId` + `views` 必填，其余参数缺省用 `RUN_DEFAULTS`。**若预检发现 flagged 有效行（记录级 empty/overlong 或所选活跃视角缺字段/空文本/字符截断），必须显式带 `membership.excludedLineNumbers`（`[]` 表示全部包含，列行号表示排除）；省略会 400，绝不静默丢弃** |
| `POST /api/runs/preview` | 请求 `{ snapshotId, views, maxCharsPerView?, previewCount? }`；返回每个视角的 `missingCount/truncatedCount/usable/missingByField` 与若干样本的完整构造文本、缺失字段、截断标记；不发嵌入 |
| `POST /api/runs/preflight` | 请求 `{ snapshotId, views, maxCharsPerView?, excludedLineNumbers? }`；返回每条有效记录的 `missing-field` / `empty-view-text` / `char-truncated` 发现（带行号/视角/字段/原文长度）与记录级 `snapshotFindings`；`flaggedLineNumbers` 汇总需要用户选择的 flagged 行。只读，不创建运行 |
| `GET /api/runs/[id]` | `{ run: RunDetail }`（404 `{ error }`）；必要时对账重启中断 |
| `POST /api/runs/[id]/retry` | 失败/取消后从失败阶段重试，返回 202 `{ run }`；执行中或已完成返回 409 `CONFLICT` |
| `POST /api/runs/[id]/cancel` | 协作式取消，返回 202 `{ run }`。排队任务立即 `cancelled` 并移出队列；执行中先记录 `cancelRequestedAt`，在当前阶段结束后的安全边界把 run 与未完成阶段持久化为 `cancelled`，已完成阶段/缓存保留，随后可重试。已完成 409；已取消幂等返回 |
| `GET /api/runs/[id]/stream` | SSE：`event: run`，`data: { run: RunDetail }`；revision 变化就推送，每 15 秒心跳注释；同源 EventSource 订阅 |
| `GET /api/ml/health` | `{ health: { reachable, url, checkedAt, health: MlHealth|null, error: string|null } }`；永不抛错 |

创建请求的默认值（`RUN_DEFAULTS`）：`seed=42`、`model={device:"cuda", dtype:"bfloat16", batchSize:4, maxCharsPerView:1200}`、`umap={nNeighbors:15, minDist:0.1, nComponents:10, metric:"cosine"}`、`visualization={nNeighbors:15, minDist:0.15, metric:"cosine"}`、`hdbscan={minClusterSize:5, minSamples:null, clusterSelectionMethod:"eom", clusterSelectionEpsilon:0, allowSingleCluster:false}`。`dtype` 由设备决定（请求只能显式选择 `device`；同时给错配的 `dtype` 会被契约拒绝）。创建前服务端校验：快照存在且**参与记录** ≥ 3、排除列表只能包含快照有效行、字段存在、至少一个视角权重 >0、活跃视角至少有一条可用文本、`minClusterSize ≤ 参与 recordCount`、计算服务可达、模型存在且权重指纹可读、所选设备可用；失败返回 400/404/503 并带可读 `error`（不创建运行）。创建后的嵌入/UMAP/HDBSCAN 错误是 run 的失败阶段，可重试。

服务状态在浏览器端通过 `useMlHealth` 轮询（6 秒）并显示；这不阻塞 SSE 的阶段推送。`/runs` 列表在存在 queued/running 时做温和的 SWR 轮询，详情页同时以 SSE 更新并保留 3 秒轮询兜底。

## 7. 复现与验证

```powershell
pnpm test        # 确定性假计算服务：完整链路、权重/合并公式、噪声、失败→重试→缓存跳过、SSE、对账中断
pnpm typecheck
pnpm build

# 真实本地 Qwen 烟雾（一次约 25 秒，需先启动 pnpm dev:ml；默认 pnpm test 会跳过）
$env:LABELING_REAL_ML_SMOKE = '1'
pnpm exec vitest run apps/web/tests/real-ml.smoke.test.ts
```

2026-12-25 本次实测（RTX 2050 4 GiB，CUDA BF16，24 条合成数据、2 视角、3 个批次）：
`run_e45fa91d-176a-41c7-b986-8613bb2993cd` 全部 4 阶段 completed；模型维度 1024、权重指纹
`0437e45c94563b09e13cb7a64478fc406947a93cb34a7e05870fc8dcd48e23fd`、合并维度 2048；实际阶段耗时 embed 19,984 ms、reduce 4,341 ms、cluster 263 ms、visualize 68 ms；HDBSCAN 得到 2 个簇、0 条噪声。首次真实调用还会触发 UMAP/numba JIT 编译。模型加载只在第一次嵌入时发生。

## 8. 本票限制与后续票接口

- 票 02 当时未实现 LLM 命名、复核标签、样本抽样、种子拆分、保护标签对、预测器、测试历史与导出；票 03 已补齐抽样/LLM 命名/人工复核（见 [docs/labeling-review.md](labeling-review.md)），票 04 已补齐拆分与保护对（同上），票 05 已补齐不可变预测版本、在线预测、`/test` 测试页与人工反馈（见 [docs/predictor-test.md](predictor-test.md)），**票 06 已补齐标注 JSONL 导出、统一审计/纠错池页面，并用真实本地 Qwen 完成了真实浏览器端到端验收**（见 [docs/e2e-acceptance.md](e2e-acceptance.md) 与 README）。
- 取消是**协作式的阶段边界取消**（`POST /api/runs/[id]/cancel` + 运行页按钮）：不会硬中断进行中的嵌入/UMAP 远程调用；排队任务立即取消并移出队列。若进程重启时已有 `cancelRequestedAt`，对账为 `cancelled`；否则未完成 run 仍标为 failed 并可重试（缓存保留）。后台队列是单进程串行。多进程/多实例同时读写同一数据目录未加锁，不适合这样运行。
- 视角预览只返回前几行文本；真正送入模型的完整文本按 `fields-newline-join-v1` 在 Node 构造。超长文本的规则是**按字符上限截断而不是滑窗切块**；另受模型 2048-token 上限约束，触发时 `tokenTruncated` 会逐行标记。`maxCharsPerView` 最大 2000、`max_seq_length` 2048 是 4 GiB 显存的安全设置；调大批量/字符数可能 OOM，错误会给出可操作提示（减小批量/字符数或明确切换 CPU）。
- 默认所有有效记录都参与，但带记录级/字段级校验标记的有效行必须在运行前检查里明确选择包含或排除（写入 `config.membership.excludedLineNumbers`，不静默丢弃）；无效行不参与。权重 >0 的全缺失视角不能运行（提示设置权重 0 或改字段）。没有文档形态字段時界面只提示“无法保证分开相关类别”，不会凭空生成文档形态信息。实际运行详情用 `truncation.rows` 逐行暴露字符/token 截断，不再只有聚合数。
- 嵌入/UMAP/坐标数组以 JSON 存在本地缓存（体积大于二进制格式，但便于后续票读取与排查）；大数组不会发给浏览器列表接口。缓存暂无淘汰/清理 UI，可按 `data/cache/` 目录手工清理（内容寻址、可重建）。
- HDBSCAN 参数变更/随机种子相同并不保证极小样本下的簇稳定；运行记录保存了 request/effective 参数与库版本以便追溯。`probabilities_` 是成员强度，不是校准概率。
- 票 02 的浏览器页面通过 Next 构建、组件类型检查与假服务/Sse 路由测试验证；完整的“真实浏览器从导入到测试结果页”验收已由票 06 用真实本地 Qwen 完成（[docs/e2e-acceptance.md](e2e-acceptance.md)）。真实 Qwen 烟雾测试走真实服务与 Node 编排（不经过浏览器），是浏览器验收的补充。
