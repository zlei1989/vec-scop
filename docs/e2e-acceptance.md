# 票 06：真实浏览器端到端验收记录

> 名称说明：这些验收记录在项目改名之前采集，文中及截图里的「标注台」是旧显示名；当前项目名为 **VecScope**（包名 `vec-scope`，workspace scope `@vec-scope/*`）。

- **验收日期**：2026-12-26（Asia/Shanghai），约 00:21–00:28。
- **结论**：**通过**。从真实浏览器上传 `fixtures/acceptance.jsonl` 开始，按正常界面完成导入 → 视角/权重 → 真实本地 Qwen 嵌入/UMAP/HDBSCAN → LLM 建议与人工复核 → 显式未归类 → 保护对 → 发布 → 三句留出测试 → 人工判定 → 刷新校验历史 → 下载导出 → 统一审计/纠错池。两个目标类别被确认为不同的「支付产品资料」「支付项目开发」，保护对显示「保护约束已生效」，两个留出句 `classified` 且主标签正确，无关句 `unknown`（可能不属于现有类别、带易混对提示）。

本文件记录的是实际运行结果。夹具、查询文本和期望来自规格 Testing Decisions，不在业务代码中写死；本文件夹中的 `evidence.json`、下载的 JSONL 和截图来自该次运行。

> **最终状态（ticket/08，2026-12-26）**：§13 记录了在 ticket/07 审阅修复后的代码（integration `db68190`）上重新走完的真实浏览器全流程（真实本地 Qwen 嵌入/UMAP/HDBSCAN，LLM 仅用 `/settings` 配置的本地 mock 命名）：上传 → 两视角 → 预检 → 运行 → LLM 草稿与人工确认 → 显式未归类 → 保护对 → 发布 → 三句留出测试 → 人工判定 → 刷新确认持久化 → 导出摘要/纠错池/审计，全部实际点击完成且结果符合规格；**`provisional=true`（暂定、训练内诊断，非独立验证）也已在 UI 中确认**。**§1–§11 的浏览器操作、截图与 UI 文案仍是 pre-review-fix 提交（票 06 完成时，约 `b73f49a`）的历史记录，不是最终行为描述；旧文中的「已校准/非暂定」表述只作历史记录保留。** ticket/07 修复摘要：① 阈值不再称「已校准/非暂定」，所有 predictor 都是 `provisional=true`；能从训练内留一诊断算出数值时仅标 `source='training-loo-diagnostic'`、`validation.independent=false`，否则 `not-calibrated`，并且 UI 明确「训练内诊断（非独立验证）」。② 标签改用 `update-label` 按 ID 改名；子组新增 `update-subgroup-label`。③ 导入/预检/显式运行成员选择、逐行截断、协作式取消、row-contradiction 仅 warning 等新行为已由自动化测试覆盖。④ 真实本地 Qwen 的三个 opt-in API 烟雾已重跑并通过，实际数值见 §12。修复后的浏览器 UI 已由 §13 完成全流程复验。

## 1. 环境、版本与启动方式

| 项 | 实测值 |
|---|---|
| 机器 | Windows 11；Intel Core i7-1260P / 15.7 GiB RAM / NVIDIA GeForce RTX 2050 4 GiB（与 Qwen 调研同机） |
| Node / pnpm | Node **v26.7.0**；pnpm **12.4.2** |
| Next | **Next.js 16.5.3**，生产构建 `pnpm build` 后 `pnpm start`（`127.0.0.1:3084`） |
| Python / 计算服务 | Python 3.12.10；`apps/model` 计算服务 `1.0.0`（当时的验收代码现统一在 `apps/model`）；torch `2.11.0+cu128`、sentence-transformers `6.3.0`、umap-learn `0.6.1`、scikit-learn `1.10.0`、numpy `2.5.5` |
| 嵌入模型 | `Qwen/Qwen3-Embedding-0.6B`，1024 维，本地文件；权重 SHA-256 `0437e45c94563b09e13cb7a64478fc406947a93cb34a7e05870fc8dcd48e23fd` |
| 设备 | CUDA / bfloat16（RTX 2050），batch 4，maxCharsPerView 1200，maxSeqLength 2048 |
| 计算服务 | `http://127.0.0.1:8765`（仅回环），PID 文件写在本次 `LABELING_DATA_DIR`；`/health` 报 `ok`、`cuda.available=true`、`problems=[]` |
| 数据目录 | worktree 内 `data/acceptance-20261226/`（被 `.gitignore` 忽略；未提交完整状态） |
| 浏览器 | Playwright MCP 驱动真实浏览器（Edge/Chromium 引擎）访问 `http://127.0.0.1:3084`，全部操作通过页面点击/输入/文件选择器完成；Playwright 截图保存在允许根后复制到 `docs/acceptance-evidence/` |
| LLM | 经 `/settings` 页面配置的本地确定性 OpenAI 兼容端点 `http://127.0.0.1:8790/v1`，模型名 `acceptance-mock-llm`，API Key 留空。端点脚本 `node scripts/acceptance-llm-mock.mjs --port 8790`（见 README；只用于可替换的 LLM 命名环节） |

启动命令（worktree `D:\Github\数据打标\.worktrees\t06`）：

```powershell
$env:LABELING_PYTHON = 'D:\Github\数据打标\apps\model\.venv\Scripts\python.exe'
$env:LABELING_MODEL_PATH = 'D:\Github\数据打标\apps\model\models\Qwen3-Embedding-0.6B'
$env:LABELING_ML_PORT = '8765'
$env:LABELING_DATA_DIR = 'D:\Github\数据打标\.worktrees\t06\data\acceptance-20261226'
pnpm dev:ml                                              # 终端 1：真实本地 Qwen 计算服务

$env:LABELING_DATA_DIR = 'D:\Github\数据打标\.worktrees\t06\data\acceptance-20261226'
$env:LABELING_ML_URL = 'http://127.0.0.1:8765'
pnpm start                                               # 终端 2：真实 Next 生产服务（先 pnpm build）

node scripts/acceptance-llm-mock.mjs --port 8790         # 终端 3：验收用 mock LLM
```

> 验收过程中修正了一处「非噪声簇成员无法行级覆写」的界面缺口，修改后重新 `pnpm typecheck && pnpm build` 并重启 Next；之后的数据和界面操作都在重启后的版本上完成。最终 `pnpm test` / `pnpm typecheck` / `pnpm build` 结果见 §10。

## 2. 固定夹具与留出查询

`fixtures/acceptance.jsonl`：26 行合成 JSONL（无隐私），每行 `id / title / docType / content / meta`：

- `docType="产品资料"` × 12（`prod-01..12`）：扫码收款、聚合支付费率、线上收银台、分账、开通指南、跨境收款、退款对账、常见问题、选型对比、门店手册、代收代付、费率与开通说明。语义围绕功能、费率、适用场景、开通与使用。
- `docType="项目开发"` × 12（`proj-01..12`）：支付中台方案、接口联调排期、收银台重构、网关上线、测试验收、里程碑周报、开发排期、退款联调、上线安排、需求分析、排期表、上线检查清单。语义围绕需求分析、接口联调、开发排期、里程碑、测试验收、上线实施。
- `docType="其他"` × 2（`misc-01..02`，第 25、26 行）：上海天气简报、周末展览资讯。它们不是两个目标类别，也不在留出查询里。
- 验收说明：**三条验收查询没有出现在夹具中**：

| 查询 | content（规格原文） | 填写字段 |
|---|---|---|
| 产品留出句 | `本文档介绍支付产品的功能、费率、适用场景和开通使用步骤。` | `docType=产品资料` |
| 项目留出句 | `本项目开发方案包含需求分析、接口联调、开发排期、里程碑、测试验收和上线实施。` | `docType=项目开发` |
| 无关句 | `今天上海天气晴朗，最高气温二十六度。` | `docType=其他` |

预期：前两句分别为 `classified`、主标签「支付产品资料」/「支付项目开发」且证据来自对应类别；无关句为 `ambiguous` 或 `unknown`，不能自信归入这两个支付标签。

## 3. 浏览器步骤与实际观察

1. **上传**（`/`）：点「选择文件」，通过浏览器文件选择器选 `fixtures/acceptance.jsonl`（页面显示 7.0 KB / 已读取 4,097 字符）；业务 ID 字段填 `id`；点「导入并生成快照」。
   - 快照 **`snap_7c8d09b2-17f9-456f-83f6-4617600be824`**。
   - 观察：总行数 **26**、有效记录 **26**、无效行 **0**、重复业务 ID **0**、发现字段 **6**；校验视图「校验通过」。  
   - 截图：`t06-01-import-empty.png`（导入前后初始页）、`t06-02-import-validation.png`。
2. **配置并启动运行**（`/runs`）：快照选 `acceptance.jsonl · 26 条`，计算设备 GPU CUDA/bfloat16，批量 4，每视角最大字符数 1200。
   - 视角 1「内容视角」：字段 `content`，权重 **1**。
   - 视角 2「文档形态视角」：把默认的 `title` 移除，换成 `docType`，权重从 0.5 改为 **1**。预览显示每视角缺失 0/26、截断 0；视角 2 实际文本是「产品资料」「项目开发」「其他」。页面提示文档形态只来自已选字段，不能凭空制造信号。
   - 高维聚类 UMAP：`n_neighbors=15, min_dist=0.1, n_components=10, metric=cosine`；随机种子 **42**。
   - HDBSCAN：`min_cluster_size=4, min_samples=2, eom, epsilon=0, allow_single_cluster=false`。
   - 展示 UMAP 保持默认 `15 / 0.15 / cosine`（只展示、不参与 HDBSCAN）。
   - 点「启动聚类运行」→ **`run_38f50777-e246-470f-8708-f25aafb81203`**。  
   - 截图：`t06-03-run-config.png`（全页配置与预览）。
3. **观察运行完成**（`/runs/run_38f50777-…`）：4 阶段全部完成（embed 1228 ms、reduce 74 ms、cluster 6 ms、visualize 70 ms；全部首次计算，无缓存命中），状态 **已完成**，参与记录 26、**候选簇 2、噪声 0**、合并向量维度 2048。
   - 2D 散点与簇列表：**簇 0 = 14 条**（平均成员强度 91%），**簇 1 = 12 条**（100%），噪声 0。`run.json` 的 `revision=28`、`model.device=cuda`、`model.weightsSha256=0437…`。
   - 簇成员（从散点/簇面板与样本卡核对）：簇 0 = 12 条「产品资料」+ 第 25/26 行两条「其他」；簇 1 = 12 条「项目开发」全部。**两个目标类没有被合并**（因此不需要对它们做种子拆分；拆分能力由自动化测试覆盖）。
4. **配置 LLM**（`/settings`）：Base URL 填 `http://127.0.0.1:8790/v1`，模型名 `acceptance-mock-llm`，API Key 留空，点「保存设置」→ 页面显示「已配置」「设置已保存」。随后刷新运行页，LLM 区显示「服务端模型 acceptance-mock-llm」和发送预览入口。  
   - 截图：`t06-04-settings-saved.png`。
5. **簇 0 的 LLM 建议与确认**：选中「簇 0」页签，看 10 条样本（随机/代表/差异，种子 42；其中样本 #4/#5 正是第 25/26 行「其他」）。点「请求 LLM 建议」→ 草稿「**支付产品资料**」、高置信、看起来较集中（`possibleMixed=false`）。点「接受建议」→ 簇 0 绑定标签「支付产品资料」，`acceptedSource=suggestion`。
   - 截图：`t06-05-suggestion-draft-cluster0.png`（草稿卡）。
6. **把混入簇 0 的无关行显式未归类**：展开簇 0 下方「行级覆写：把本簇个别成员改标或显式未归类」，成员行选 **25**，改为「显式未归类（labelId = null）」，填备注「验收：无关文本，显式未归类（不进入支付标签训练）」→「应用行级覆写」；对 **26** 重复。面板显示「已覆写 2 条」，两行均为「显式未归类」，备注保留。  
   - 截图：`t06-06-member-overrides.png`。
   - 说明：该控件是验收中补上的（此前只有噪声面板能做行级覆写，见 §9）。两条无关行因此不进入预测器的训练集；最终确认 **24 行 = 12 产品 + 12 项目**。
7. **簇 1 的 LLM 建议（编辑后接受）**：切到「簇 1」，点「请求 LLM 建议」→ 草稿「**支付项目开发**」、高置信、看起来较集中。点「编辑名称/定义后再接受」，在编辑表单里把定义补充为「…上线实施。 人工复核补充：包含接口联调清单与验收记录。」，复核备注填「验收：人工复核后接受，补充定义表述」，点「接受编辑后的标签」→ 簇 1 确认「支付项目开发」。
   - 此时标签体系有 2 个标签：「支付产品资料」和「支付项目开发」；两个簇各自绑定，互不为同一标签。
8. **建立受保护标签对**：在「不可合并保护对与发布阻断」中，默认标签 A = 支付产品资料（锚点候选行 2/6/4）与标签 B = 支付项目开发（锚点候选行 16/18/23）。页面默认选中锚点 **行 2** 与 **行 16**；备注填「验收：支付产品资料 × 支付项目开发 不可合并（锚点行 2 / 行 16）」，点「建立保护对」。
   - 页面出现绿色徽标 **「保护约束已生效」**，详情：「1 个保护对当前没有冲突（已确认 2 个标签 / 24 行）」，对显示「无冲突」，锚点：支付产品资料 行 2 · 支付项目开发 行 16。  
   - 截图：`t06-07-protection-active.png`。
9. **发布预测版本**：点「发布预测版本」→「已发布不可变预测版本」：**`pred_064c4b2d-68e7-45b0-8e30-4a220747370f`**（2026/12/26 00:24）；**2 个标签 / 24 条确认样本**，分类器 `cosine-nearest-neighbor-v1`，接受阈值 **0.730**，最小间隔 **0.102**，显示「已由留一验证校准」。  
   - 截图：`t06-08-predictor-published.png`。
10. **测试结果页**（`/test?predictor=pred_064c4b2d-…`，从发布成功提示进入）：版本摘要显示 2 个标签、24 条确认训练样本、留一验证已校准、1 对受保护标签、标签各 12 条；必需字段动态呈现为正文（`content`）与 `docType`。依次提交三条留出查询，观察如下表（§4）。每条用输入框/正文框实际填写并点「预测」。
11. **记录人工判定**：
    - 产品留出句：点「正确」，备注「验收：留出产品句已分类且主标签正确，证据来自支付产品资料。」→ 显示已记录、不可改写。
    - 项目留出句：点「正确」，备注「验收：留出项目句已分类且主标签正确，证据来自支付项目开发。」
    - 无关天气句：点「可能属于新类别」，新类别名填 `天气资讯`，备注「验收：无关天气句，更像天气资讯，不属于支付产品或项目开发。」→ 保存判定，显示「新标签：天气资讯」，进入纠错池。
    - **另外**做了一条故意误填的查询用于产生「标签不对」纠错（没有修改三条期望查询的结果）：正文仍是产品留出句，但 `docType` 填成 `项目开发` → 结果为「多个标签接近，待确认」（`ambiguous`），主候选「支付项目开发」0.781、次候选「支付产品资料」0.741，gap 0.040；点「标签不对」→ 已有标签选「支付产品资料」，备注「验收：故意把 docType 误填为「项目开发」，正文实际是支付产品资料，主标签应为支付产品资料。」→ 显示「标签不对 / 应为：支付产品资料」，进入纠错池。
    - 截图：`t06-09-test-product-classified.png`、`t06-10-test-project-classified.png`、`t06-11-test-weather-unknown.png`（含易混对警告与判定）。
12. **刷新后持久化**：刷新 `/test` 页面（重新加载），测试历史仍为 4 条；切「人工判错」显示 **2** 条（`wrong-label` 误填句 + `new-category` 天气句）；切「不确定结果」显示 **2** 条（天气 `unknown` 与误填句 `ambiguous`）；切回「全部」仍是 4 条，各带人工判定与备注、版本 ID。  
    - 截图：`t06-12-history-after-reload.png`。
13. **导出**：点导航「导出与审计」→ `/export`：默认选中该已完成运行；摘要 **26 条有效记录 / 人工确认 24 / 仅建议 0 / 未标注 2 / 噪声 0**，标签「支付产品资料 · 12 条」「支付项目开发 · 12 条」，版本 `runRevision 28`，29.2 KB，SHA-256 `06070e6b690eef876fc58442981877fa494bb78b18f2560399841cf8f7f3e29f`。预览前 20 行可见第 1–12 行产品簇、第 13–20 行项目簇。点「下载标注 JSONL」→ 浏览器下载 `labels-run_38f50777-e246-470f-8708-f25aafb81203.jsonl`（已保存在 `docs/acceptance-evidence/acceptance-export.jsonl`）。
    - 截图：`t06-13-export-page.png`。
14. **统一审计与纠错池**：同一 `/export` 页面下方：
    - 独立纠错池显示 **2 条待复核**（`wrong-label → 支付产品资料` / `new-category → 天气资讯`，均 pending，附备注、测试记录 ID、预测版本 ID）。
    - 审计记录显示 **共 25 条**，合并类别：`review` 13、`settings` 1、`publish` 1、`test` 4、`feedback` 4、`correction` 2；逐条有动作、时间、对象、摘要与原因/备注。页面出现「更新 LLM 设置」「创建标签」「建议成功」「接受簇标签」「设置行覆写」「建立保护对」「发布预测版本」「记录一次测试」「记录人工判定」「进入纠错池」等动作；设置事件里有 Base URL/模型与「API Key 未变」，没有 Key 明文。
    - 截图：`t06-14-corrections-pool.png`、`t06-15-audit-log.png`。

## 4. 三条留出查询的实际结果

阈值（预测版本冻结，非暂定）：`acceptThreshold = 0.730431`，`minGap = 0.101904`，来源 `loo-validation`。

| 查询 | 输入字段 | 测试记录 | 状态 | 候选（匹配分） | gap | 证据（标签 / 行 / 相似度） |
|---|---|---|---|---|---|---|
| 产品留出句 | `content=本文档介绍支付产品的功能、费率、适用场景和开通使用步骤。`；`docType=产品资料` | `tr_a275a23e-4f4e-4311-9194-88292210f98e` | **`classified` / 已分类** | **支付产品资料 0.934086**；支付项目开发 0.587648 | **0.346438** | 支付产品资料 行 12 / 0.934；行 8 / 0.893；行 2 / 0.890 |
| 项目留出句 | `content=本项目开发方案包含需求分析、接口联调、开发排期、里程碑、测试验收和上线实施。`；`docType=项目开发` | `tr_885b47b9-964a-4a53-80a5-a696fbf6894d` | **`classified` / 已分类** | **支付项目开发 0.883730**；支付产品资料 0.521692 | **0.362038** | 支付项目开发 行 13 / 0.884；行 14 / 0.881；行 23 / 0.862 |
| 无关天气句 | `content=今天上海天气晴朗，最高气温二十六度。`；`docType=其他` | `tr_002d6996-b140-41f0-94ef-670c13d467c8` | **`unknown` / 可能不属于现有类别** | 支付项目开发 0.413358；支付产品资料 0.412208 | **0.001150** | 支付项目开发 行 18 / 0.413；支付产品资料 行 12 / 0.412；行 8 / 0.410 |
| 故意误填（额外） | 产品留出句正文；`docType=项目开发` | `tr_975e5689-e3d5-47c7-bbdb-71d9810aa991` | **`ambiguous` / 多个标签接近，待确认** | 支付项目开发 0.781231；支付产品资料 0.741073 | **0.040158** | 支付项目开发 行 16 / 0.781；行 24 / 0.763；行 17 / 0.762 |

- 产品句：top1 ∈ 支付产品资料、`0.934 ≥ 0.730`，且 `gap 0.346 ≥ minGap 0.102` → `classified`。证据 3 条全部来自「支付产品资料」。
- 项目句：top1 ∈ 支付项目开发、`0.884 ≥ 0.730`，且 `gap 0.362 ≥ 0.102` → `classified`。证据 3 条全部来自「支付项目开发」。
- 天气句：最高分 `0.413 < 0.730` → `unknown`；同时前两名分数几乎相同（`gap 0.001 < 0.102`），页面额外显示「易混标签对：支付产品资料 × 支付项目开发」警告。**没有**被归入任一支付标签。
- 误填句用于验证边界与纠错：top1 0.781 ≥ 0.730，但 gap 0.040 < 0.102 → `ambiguous`，并触发易混对警告；人工判定「标签不对 → 支付产品资料」。三条规格要求的查询输入/预测没有被改动。

### 预测版本与锚点检查

- 留一验证：`evaluatedCount=24`，`correctTop1Count=24`，`accuracy=1`，`separability(J)=1`；`provisional=false`，`source=loo-validation`。
- 锚点检查（排除锚点自身后预测自己）均通过：
  - 行 2 → 支付产品资料，`classified`，score 0.925903，gap 0.315050；
  - 行 16 → 支付项目开发，`classified`，score 0.840928，gap 0.230075。
- 冻结标签：支付产品资料（12 条确认样本）；支付项目开发（12 条确认样本，定义含人工补充句）；保护对 1 个（侧 A 锚点 [2]，侧 B 锚点 [16]）。
- 已发布版本不可变；发布之后再做测试/判定/纠错不会改变该版本（自动化测试覆盖，本次页面也显示「不会自动重训或改变当前预测版本」）。

## 5. 导出的实际内容（下载文件校验）

下载文件 `docs/acceptance-evidence/acceptance-export.jsonl`（29,920 字节，SHA-256 `06070e6b690eef876fc58442981877fa494bb78b18f2560399841cf8f7f3e29f`）：

- **26 行**，一行一条来源快照有效记录，`sourceLineNumber` 1..26 连续；原顶层字段 `id/title/docType/content/meta` 与夹具逐值相等、顺序相同（程序校验通过 `originalPreserved=true`）；另加顶层 `__labeling`。
- 状态计数：**confirmed 24、suggestion-only 0、unlabeled 2、noise 0**；已确认标签：支付产品资料 12、支付项目开发 12。
- 第 25、26 行的 `__labeling` 为 `labelStatus="unlabeled"`、`labelId=null`、`labelName=null`、`labelSource="override"`、`overridden=true`、`explicitlyUnclassified=true`、`labelId=null`（无默认标签）；`clusterId=0`（原 HDBSCAN 簇仍在）、`subgroupId=null`。第 1–12 行为 `clusterId=0 / labelSource=cluster / 支付产品资料`；第 13–24 行为 `clusterId=1 / 支付项目开发`。
- 每行都含 `snapshotId`、`snapshotContentDigest`、`runId`、`runRevision=28`、`runStatus=completed`、`model`（Qwen 模型/权重指纹/维度/设备）等版本字段。
- 导出中没有 `apiKey`、没有测试记录/纠错条目混入；完整测试记录与纠错池在独立文件/页面。重复请求同一状态得到相同 JSONL 字节（SHA 与摘要一致）。
- 该次验收里没有 `suggestion-only` 与 `noise` 行（两份建议都被接受，HDBSCAN 没产生噪声）——这两个状态由 `apps/web/tests/export-audit.test.ts` 用假 ML/LLM 行为测试覆盖（suggestion-only 10 条、noise 3 条、显式未归类 1 条等）。

## 6. 统一审计与纠错池

- `/export` 页面显示统一审计 **25 条**：`review` 13、`settings` 1、`publish` 1、`test` 4、`feedback` 4、`correction` 2（见 `evidence.json` 的 `audit`）。`GET /api/audit?limit=2000` 可返回同数据；`category`、`snapshotId`、`runId`、`limit` 过滤有自动化测试覆盖。
- 复核侧事件（review）：样本生成、创建标签、建议请求/成功、接受簇标签、行覆写设置、保护对创建等，带簇/行/标签 ID 与备注。拆分 `split-applied` 与保护对的后续修改同样在统一审计的 review 类别里（本类事件由 `ReviewState.audit` 合并；`review-split.test.ts`/`review-protection.test.ts` 覆盖动作与审计，`getAuditLog` 直接映射同一状态事件）。
- 系统侧事件：`settings-updated`（detail 只含 baseUrl/model/previousBaseUrl/previousModel/apiKeyConfigured/apiKeyChanged，不含 Key 明文）；`predictor-published`（pred_…、标签数 2、训练 24、阈值）；`test-recorded` ×4；`test-feedback-recorded` ×4；`correction-created` ×2。
- 纠错池（`/api/corrections`，`/export` 页面）2 条 pending：
  - `cor_237a65fd-565b-4975-b247-d6874239f306`：`wrong-label`，预测「支付项目开发」→ 人工纠正「支付产品资料」，测试记录 `tr_975e5689…`；
  - `cor_f305792c-89fe-4d73-9aa1-c6459da2fd9f`：`new-category`，新类别「天气资讯」，测试记录 `tr_002d6996…`。
- 纠错仅进入待复核池，不会自动改写当前预测版本、训练集或聚类（自动化测试与页面提示一致）。

## 7. 验收中暴露并修复的问题

1. **非噪声簇成员无法在界面做行级覆写**：本次真实数据把 2 条无关文本（第 25/26 行）与 12 条产品资料聚成一个 14 条的簇。旧的 `override-row` 界面只在「噪声（-1）」面板出现，非噪声簇里的个别成员不能在正常 UI 中显式未归类/改标；若直接接受簇标签，会把无关行当「支付产品资料」训练，也可能让无关句被错误地高分归类。  
   - 修复：在 `apps/web/app/_components/run-review.tsx` 的簇复核面板加入 `ClusterMemberOverridePanel`（「行级覆写：把本簇个别成员改标或显式未归类」）。可从簇成员选行、选「显式未归类（labelId=null）」或已有标签、填审计备注、应用；并列出已覆写成员与「清除覆写」。后端复用既有 `override-row`/`clear-row-override` 动作与校验，不新增后门，也不在业务代码里写死标签。  
   - 验收中实际用它把第 25、26 行显式未归类；最终 24 条确认训练样本全部正确。
2. **导出的每个小时点都不同，摘要 SHA-256 与再次下载对不上**：初版把 `exportedAt` 写进了每行 `__labeling`，导致 `?summary=1` 再生成时 SHA 不同。修复：从导出行中移除 `exportedAt`（时间只保留在 summary），给定相同状态的 JSONL 逐字节稳定；摘要 SHA-256 与下载字节一致（测试断言）。
3. **显式未归类优先于未接受草稿**：初版把「被行级覆写为 null、但所属簇有 LLM 草稿」的行标成 `suggestion-only`；修复为 `unlabeled`（`explicitlyUnclassified=true`），且只有 `suggestion-only` 行带草稿摘要。测试覆盖。
4. **复核后运行页导出摘要不自动更新**：加入 SWR 摘要 key 的重新验证（复核动作成功后自动刷新导出摘要），同时保留手动「刷新摘要」。

没有改动验收夹具来绕过失败；没有在业务代码硬编码「支付」标签或跳过复核/保护/锚点/阈值门禁。真实 Qwen 始终用于嵌入与在线预测；mock LLM 只通过 `/settings` 配置，用于生成命名建议草稿，建议仍需人工接受/编辑。

## 8. 证据文件清单（`docs/acceptance-evidence/`）

| 文件 | 内容 |
|---|---|
| `t06-01-import-empty.png` | 初始数据与运行页（导入前） |
| `t06-02-import-validation.png` | 导入后的校验报告：26 总行 / 26 有效 / 0 无效 / 0 重复 / 6 字段 |
| `t06-03-run-config.png` | 运行配置全页（content×1、docType×1、UMAP 15/0.1/10、HDBSCAN 4/2、seed 42） |
| `t06-04-settings-saved.png` | `/settings` 保存后「已配置」 |
| `t06-05-suggestion-draft-cluster0.png` | 簇 0 LLM 草稿「支付产品资料」高置信、看起来较集中 |
| `t06-06-member-overrides.png` | 第 25、26 行显式未归类（行级覆写）证据 |
| `t06-07-protection-active.png` | 「保护约束已生效」：1 保护对 / 0 冲突 / 2 标签 / 24 行，锚点行 2、16 |
| `t06-08-predictor-published.png` | 已发布版本 pred_064c…：2 标签 / 24 样本 / 阈值 0.730 / 0.102 / 已校准 |
| `t06-09-test-product-classified.png` | 产品留出句：`classified`、支付产品资料 0.934、gap 0.346、证据行 12/8/2；人工判定「正确」 |
| `t06-10-test-project-classified.png` | 项目留出句：`classified`、支付项目开发 0.884、gap 0.362、证据行 13/14/23；人工判定「正确」 |
| `t06-11-test-weather-unknown.png` | 天气句：`unknown`，0.413/0.412，gap 0.001，易混对警告；新类别「天气资讯」 |
| `t06-12-history-after-reload.png` | 刷新后的测试历史（4 条）与筛选 |
| `t06-13-export-page.png` | 导出页摘要与预览（24 确认 / 2 未标注；SHA-256） |
| `t06-14-corrections-pool.png` | 纠错池 2 条 pending（wrong-label、new-category） |
| `t06-15-audit-log.png` | 统一审计（25 条，按时间倒序，动作/对象/备注） |
| `acceptance-export.jsonl` | 从浏览器实际下载的标注 JSONL（29,920 字节，SHA-256 `06070e6b…`） |
| `evidence.json` | 从运行/复核/预测版本/测试记录/审计/导出接口抓取的本次状态摘要（无 API Key） |

**未提交**：`data/acceptance-20261226/`（完整数据目录：快照、缓存向量、复核状态、预测版本、测试历史、审计事件、`llm-settings.json` 等；已被忽略，本次 mock 没有填 Key）和 `data/acceptance-logs/`。截图/证据来自真实浏览器；Playwright 原始 `filename` 路径位于允许根 `C:\Users\Zlei1\.dsh\profiles\desktop\.playwright-mcp\t06-*.png`，并已原样复制到本目录。

## 9. 复现

1. `pnpm install --frozen-lockfile`；按 §1 设置环境变量；`pnpm build`。
2. 起真实计算服务（`pnpm dev:ml`）、生产 Next（`pnpm start`）与 mock LLM（`node scripts/acceptance-llm-mock.mjs --port 8790`）；用新的 `LABELING_DATA_DIR`。
3. 按 §3 在浏览器操作：上传 `fixtures/acceptance.jsonl`（业务 ID `id`）→ `/runs` 配置 content×1 + docType×1、seed 42、HDBSCAN 4/2 → 等完成 → `/settings` 保存 mock → 簇 0 请求建议/接受 → 成员行 25/26 显式未归类 → 簇 1 请求建议/编辑定义后接受 → 建立保护对（默认锚点 2/16）→ 发布 → `/test?predictor=…` 填 §2 三句（`docType` 分别产品资料/项目开发/其他）→ 判定 → 刷新 → `/export` 看审计/纠错池并下载。
4. 可选自动化补充（需要真实计算服务；默认 `pnpm test` 会跳过）：

```powershell
$env:LABELING_REAL_ML_SMOKE = '1'
$env:LABELING_ML_URL = 'http://127.0.0.1:8765'
pnpm exec vitest run apps/web/tests/real-acceptance.smoke.test.ts
pnpm exec vitest run apps/web/tests/real-ml.smoke.test.ts apps/web/tests/real-predictor.smoke.test.ts
```

2026-12-26 pre-review-fix 三项真实 Qwen 烟雾当时全部通过；`real-acceptance.smoke.test.ts` 复现了同样的 2 簇结构、24 条训练、显式未归类 2 行、阈值 `0.730431 / 0.101904`、产品 0.934086（classified）、项目 0.883730（classified）、天气 0.413358（unknown）。本轮修复后的重跑结果见 §12。

## 10. 最终检查

| 命令 | 结果 |
|---|---|
| `pnpm test` | **18 个测试文件通过 / 3 个真实 Qwen 文件默认跳过（共 21 个文件）**；**78 passed / 3 skipped（共 81 个测试）** |
| `pnpm typecheck` | 全部 workspace 项目通过 |
| `pnpm build` | Next 生产构建成功（包含 `/export`、`/api/audit`、`/api/runs/[id]/export`） |
| 真实 Qwen 烟雾 | `real-ml`、`real-predictor`、`real-acceptance` 三文件均通过（`LABELING_REAL_ML_SMOKE=1`） |

最终构建后还重启过 Next 生产服务并再次打开运行页/测试页：导出摘要仍为 24 确认 / 2 未标注（未手动点刷新），测试历史仍为 4 条且两条判定在列，确认状态持久且最终构建可用。

## 11. 仍存在的风险 / 未在浏览器中覆盖的点

- 浏览器验收由本次会话的 Playwright MCP 手动驱动，**没有**提交项目内可一键重放的 Playwright 测试；可复现的是文档化步骤、截图、导出文件和 API 级真实 Qwen 烟雾。核心交互逻辑由 Vitest 的路由/服务测试覆盖。
- 阈值/聚类数值依赖固定的模型权重指纹、库版本、夹具与 seed；换模型/依赖版本或改夹具后需重跑，不应把本文数值当保证。
- 本次夹具的两个目标类已由真实聚类分开，**未实际走种子拆分**（按规格仅在仍是混合簇时才需要）。拆分/子组继承/再次拆分/保护冲突阻断由 `review-split.test.ts`、`review-protection.test.ts`、`predictor-publish.test.ts` 覆盖；统一审计的 review 类别直接合并 `ReviewState.audit`（包含 `split-applied`）。
- 本次没有 `noise` 行，也没有 `suggestion-only` 行；这两个导出状态与「仅建议」语义由自动化测试覆盖（假 ML/LLM）。
- 无关的两行会被真实 Qwen/HDBSCAN 并入产品簇；需要复核者像本次一样显式未归类。界面不会自动发现无关文本（这是规格的范围外/人工复核职责）。
- 单用户单进程假设不变；大样本下全量读取复盘状态/审计无分页；没有并发写锁。
- mock LLM 是关键词式的确定性命名替身，只用于验收；生产需要真实兼容端点，且 LLM 原始建议仍必须人工接受。
- `real-acceptance.smoke.test.ts` 断言了本次聚类结构（12+2 / 12）；审阅修复后已改为断言所有版本 `provisional=true`、`source='training-loo-diagnostic'`、`validation.independent=false`。换环境/版本仍可能需要更新聚类结构预期或改用浏览器人工复核。

## 12. ticket/07 审阅修复后复验（2026-12-26，真实本地 Qwen，API 级）

这些是修复完成后的实际命令输出（`LABELING_REAL_ML_SMOKE=1`、`LABELING_ML_URL=http://127.0.0.1:18876`；临时数据目录，不与 pre-fix 状态混用；三个文件均通过，结束后端口已释放）：

- **real-ml**：`run_4e775fe7-0f11-4f52-b280-67fe34201b78`，4 阶段 completed；模型维度 1024、合并维度 2048、2 簇 / 0 噪声；阶段耗时 embed 21,734 ms、reduce 4,743 ms、cluster 361 ms、visualize 176 ms。
- **real-predictor**：`run_9b62812d-54e0-417b-baab-c8d4ac5a15f6` → `pred_038254f7-f7f0-4b14-8d4e-29f6c6346e1f`；24 条训练（支付产品资料 16 / 支付项目开发 8）。阈值 **0.778353 / 0.200122**，`provisional=true`、`source='training-loo-diagnostic'`；`validation: {method:'leave-one-out', independent:false, evaluatedCount:24, correctTop1Count:24, accuracy:1, separability:1}`。预测：产品 `classified`，top1 支付产品资料 **0.838594**（第二 0.554836，gap **0.283758**）；项目 `classified`，top1 支付项目开发 **0.905639**（第二 0.473755，gap **0.431884**）；无关句 `unknown`，top1 0.272118 / top2 0.256076 / gap 0.016042。
- **real-acceptance**：`snap_b4ea8b71-1965-4a4b-ab69-50d89242d5ee` → `run_f44499fa-b451-4a88-b209-dbcca21d1ccd`；2 个簇（14 = 12 产品 + 2 其他；12 = 12 项目）、24 条训练、显式未归类 2 行。阈值 **0.730431 / 0.101904**，`provisional=true`、`source='training-loo-diagnostic'`、`independent=false`；诊断 24/24 top1（仅训练内诊断，不是泛化准确率）。产品留出句 `classified`：0.934086 / 第二 0.587648 / gap **0.346438**；项目留出句 `classified`：0.883730 / 第二 0.521692 / gap **0.362038**；天气句 `unknown`：0.413358 / 0.412208 / gap 0.00115。
- **自动化**：`pnpm test` 24 个文件中 21 passed / 3 skipped；**88 passed / 3 skipped**（新增 `review-taxonomy.test.ts`、`run-membership.test.ts`、`runs-cancel.test.ts` 等）。`pnpm typecheck` 全部 workspace 通过；`pnpm build` 通过（见交付结果）。
- **残留限制**：没有证据表明浏览器 UI 在本轮修复后被重新走完；本节只重跑 API 级真实 Qwen 烟雾。新的 UI 控件（预检/成员勾选、逐行截断、取消按钮、按 ID 改名、子组改标签、警告/阻断区分）由 TypeScript/构建与 Vitest 路由/服务测试验证，浏览器级交互复验仍需后续执行。

> 上述「本轮」指 ticket/07 的 API 级复验范围；该残留限制已由 §13 的 ticket/08 post-review-fix 最终浏览器验收解除（2026-12-26，真实本地 Qwen）。

## 13. ticket/08 post-review-fix 最终浏览器验收（2026-12-26，真实本地 Qwen，浏览器全流程）

- **结论：通过**。在已包含 ticket/07 审阅修复的 integration 提交 `db6819001d3c5a76b2c31933c9f29376b383f047` 上，用真实浏览器（Playwright MCP）按正常界面从上传 `fixtures/acceptance.jsonl` 开始，完成导入 → 两视角权重 → 预检 → 真实本地 Qwen 嵌入/UMAP/HDBSCAN → LLM 建议草稿 → 人工接受 → 成员行显式未归类 → 保护对 → 发布 → `/test` 三条留出测试 → 人工判定 → 刷新确认持久化 → `/export` 摘要/纠错池/审计。两个目标留出句为 `classified` 且主标签正确，无关天气句为 `unknown`（可能不属于现有类别），预测版本为暂定（训练内诊断，非独立验证），保护约束生效。**浏览器流程未发现需要修复的新 UI 缺陷；本轮没有改动产品代码、夹具、查询文本或规格。**
- **分支/基线**：worktree `D:\Github\数据打标\.worktrees\final-acceptance`，分支 `ticket/08-final-browser-acceptance`；验收开始时 HEAD 与本地 integration 分支 `integration/vec-scope` 同为 `db6819001d3c5a76b2c31933c9f29376b383f047`（本轮只有 docs/evidence 变更；`pnpm install --frozen-lockfile` 后未改代码）。
- **环境**：Node v26.7.0、pnpm 12.4.2、Next 16.5.3（`pnpm build` 后 `pnpm start`，http://127.0.0.1:3084）；Python 3.12.10、torch 2.11.0+cu128、sentence-transformers 6.3.0、umap-learn 0.6.1、scikit-learn 1.10.0、numpy 2.5.5；CUDA / bfloat16 / NVIDIA GeForce RTX 2050 4 GiB；模型 `Qwen/Qwen3-Embedding-0.6B` 本地文件（1024 维，权重 SHA-256 `0437e45c94563b09e13cb7a64478fc406947a93cb34a7e05870fc8dcd48e23fd`）；计算服务 127.0.0.1:8765（`/health` ok、`cuda.available=true`、`problems=[]`）；数据目录为全新 ignored 的 `data/final-acceptance-20261226/`；LLM mock 127.0.0.1:8790。
- **LLM**：仅在 `/settings` 正常界面配置 Base URL `http://127.0.0.1:8790/v1`、模型名 `acceptance-mock-llm`、API Key 留空，保存后显示「已配置」；命名建议由 `scripts/acceptance-llm-mock.mjs` 返回。嵌入、UMAP、HDBSCAN 与 `/test` 在线预测均为真实本地 Qwen，未用假嵌入。

### 13.1 实际浏览器步骤与观察

1. **上传与校验**：`/` 用文件选择器上传夹具（业务 ID 字段填 `id`）→ 校验通过；总行数 **26**、有效 **26**、无效 **0**、重复业务 ID **0**、发现字段 **6**、记录级提示 **0**。快照 **`snap_85f93354-d1b9-4faa-9b19-f57749b5fe0d`**（截图 `01-import-validation.png`）。
2. **运行配置与预检**：`/runs` 选该快照。视角 1「内容视角」= `content`、权重 **1**；视角 2「文档形态视角」先移除默认 `title`，改用 `docType`，权重从默认 0.5 改为 **1**。GPU/CUDA/bfloat16 默认，批量 4，每视角最大字符 1200。**预检：预检标记 0 行，本次将参与 26 行**（无需逐行选择；`membership.excludedLineNumbers=[]`）；两视角均缺失 0/26、截断 0。UMAP `n_neighbors=15 / min_dist=0.1 / n_components=10 / metric=cosine / seed=42`；HDBSCAN `min_cluster_size=4 / min_samples=2 / eom / epsilon=0 / allow_single_cluster=false`；2D 展示 UMAP 15 / 0.15 / cosine（仅展示）（截图 `02-run-config.png`）。
3. **真实本地 Qwen 运行结果**：`/runs/run_5772e79e-a1e2-4ff9-89bc-288bf33d9904` 状态 `completed`、revision 28；4 阶段均完成且 `cacheHit=false`：embed **21,812 ms**、reduce **4,635 ms**、cluster **270 ms**、visualize **66 ms**。参与 26，**候选簇 2、噪声 0**，合并向量 2048 维（1024×2 视角），0 条字符/token 截断。**簇 0 = 14 条（平均成员强度 91%）= 12 条产品资料 + 第 25/26 行两条「其他」；簇 1 = 12 条（100%）= 12 条项目开发**。两目标类未被合并，本次不需要种子拆分（截图 `03-run-completed.png`）。
4. **LLM 草稿与人工确认**：在 `/settings` 保存配置后重新打开运行页。簇 0 点「请求 LLM 建议」→ 草稿「**支付产品资料**」（高置信、看起来较集中）→ 填复核备注并点「接受建议」；簇 1 点「请求 LLM 建议」→ 草稿「**支付项目开发**」（高置信、看起来较集中）→ 点「接受建议」。两簇均 `acceptedSource='suggestion'`，为两个不同的已确认标签（各 12 条）；本轮直接接受草稿，未编辑定义（与 §3 pre-fix 的「编辑定义后接受」不同，不影响验收；截图 `05-suggestion-cluster0-draft.png`）。
5. **显式未归类**：簇 0 展开「行级覆写…」，对成员行 **25**、**26** 分别选「显式未归类（labelId = null）」并填备注「验收：无关文本，显式未归类（不进入支付标签训练）」→「应用行级覆写」。面板显示「已覆写 2 条」，两行均为显式未归类；发布区「已确认 24 行」。训练集 = 12 产品 + 12 项目（截图 `06-member-overrides.png`）。
6. **保护对**：标签 A = 支付产品资料（锚点行 2）、标签 B = 支付项目开发（锚点行 16），备注「验收：支付产品资料 × 支付项目开发 不可合并（锚点行 2 / 行 16）」→「建立保护对」。页面显示 **「保护约束已生效」**：「1 个保护对当前没有冲突（已确认 2 个标签 / 24 行）」；`blocking=false`、`conflicts=[]`，pair `pair_4bdf4b91-53bd-4a92-9851-34df0536499d`（截图 `07-protection-active.png`）。
7. **发布预测版本**：点「发布预测版本」→ **`pred_a7678cc7-51e4-417f-b79a-c0a946912251`**，2 个标签 / 24 条确认样本，`cosine-nearest-neighbor-v1`。UI 明确显示 **「暂定（训练内诊断，非独立验证；需人工确认）」**——这是修复后的预期正确状态。阈值 `acceptThreshold=0.730431`、`minGap=0.101904`，`provisional=true`、`source='training-loo-diagnostic'`、`validation={method:'leave-one-out', independent:false, evaluatedCount:24, correctTop1Count:24, accuracy:1, separability:1}`（训练内留一诊断，不是泛化准确率）。锚点自检通过：行 2 → 支付产品资料 `classified` 0.925903 / gap 0.315050；行 16 → 支付项目开发 `classified` 0.840928 / gap 0.230075（截图 `08-predictor-published.png`）。
8. **测试结果页**：从发布成功链接进入 `/test?predictor=pred_a7678cc7-51e4-417f-b79a-c0a946912251`。版本摘要：「2 个标签 / 24 条确认训练样本 / 暂定 · 训练内诊断（非独立验证） / 1 对受保护标签」；必需字段动态显示 `content`（正文）与 `docType`；接受阈值 0.730、最小间隔 0.102、阈值来源「训练内留一诊断（非独立验证）24/24 条 top1 命中」。逐条在正常表单输入并点「预测」，三条规格查询与一条额外误填查询的实际结果见 §13.2。
9. **人工判定 / 反馈**：产品句点「正确」并填备注「验收：留出产品句已分类且主标签正确，证据来自支付产品资料。」；项目句点「正确」并填备注「验收：留出项目句已分类且主标签正确，证据来自支付项目开发。」；天气句点「可能属于新类别」，新类别填 `天气资讯`，备注「验收：无关天气句，更像天气资讯，不属于支付产品或项目开发。」；额外误填句点「标签不对」→ 选已有标签 `支付产品资料`，备注「验收：故意把 docType 误填为「项目开发」，正文实际是支付产品资料，主标签应为支付产品资料。」。保存后显示判定已记录、不可改写。
10. **刷新持久化**：`/test?predictor=…` 整页刷新后，测试历史仍 **4 条**（时间倒序），状态/主标签/分数/gap/备注/判定均在；「人工判错」筛选 **2 条**（误填句 `标签不对 → 支付产品资料` + 天气句 `可能属于新类别 → 天气资讯`）；「不确定结果」筛选 **2 条**（天气 `unknown` + 误填 `ambiguous`）；「全部」4 条（截图 `12-history-after-reload.png`）。
11. **导出 / 纠错池 / 审计**：`/export?run=run_5772e79e…` 摘要：来源 26、人工确认 24、仅建议 0、未标注 2、噪声 0；`支付产品资料 · 12 条`、`支付项目开发 · 12 条`；runRevision 28；导出 29,920 字节、SHA-256 `7c6ea715c6f3f2539ee12de47c9312a425d4c279fc72abd6154af9b959b4a862`。核对同源导出的文件：26 行，`originalPreserved=true`，第 25/26 行 `labelStatus='unlabeled'`、`labelId=null`、`explicitlyUnclassified=true`、`labelSource='override'`、`clusterId=0`；其余 1–12 行 confirmed / 支付产品资料 / 簇 0，13–24 行 confirmed / 支付项目开发 / 簇 1（文件 `docs/acceptance-evidence-final/acceptance-export.jsonl`）。独立纠错池 **2 条 pending**：`cor_340990bc-9eff-403d-b22a-7551a54ec258`（wrong-label → 支付产品资料，测试记录 `tr_71edda5a-ebf5-4610-8e0d-efc2821c66c5`）、`cor_a1f22b46-5415-4275-a3d2-f7180124f5c9`（new-category → 天气资讯，测试记录 `tr_d9ec2422-10a2-41b4-9400-28f357c6a814`）。统一审计 **共 25 条**：review 13、settings 1、publish 1、test 4、feedback 4、correction 2（截图 `13-export-summary.png`、`14-corrections-pool.png`、`15-audit-log.png`）。

### 13.2 三条留出查询与额外误填查询的实际结果

预测版本冻结阈值（全部 `provisional=true`）：`acceptThreshold = 0.730431`，`minGap = 0.101904`，来源 `training-loo-diagnostic`（训练内留一诊断，非独立验证）。

| 查询 | 实际输入字段（`content`；`docType`） | 测试记录 | UI 状态 / 状态值 | 候选（匹配分） | gap | 证据（标签 / 行 / 相似度） |
|---|---|---|---|---|---|---|
| 产品留出句 | `本文档介绍支付产品的功能、费率、适用场景和开通使用步骤。`；`产品资料` | `tr_c386bcc2-7054-49a0-ae8e-b0c01ea47ebe` | **已分类 / `classified`**（暂定 · 需人工确认） | **支付产品资料 0.934086**；支付项目开发 0.587648 | **0.346438** | 支付产品资料 行 12 / 0.934086；行 8 / 0.892969；行 2 / 0.890365 |
| 项目留出句 | `本项目开发方案包含需求分析、接口联调、开发排期、里程碑、测试验收和上线实施。`；`项目开发` | `tr_faf55e07-6bbc-48e0-b289-d2639cfe6a8f` | **已分类 / `classified`**（暂定 · 需人工确认） | **支付项目开发 0.883730**；支付产品资料 0.521692 | **0.362038** | 支付项目开发 行 13 / 0.883730；行 14 / 0.881241；行 23 / 0.861880 |
| 无关天气句 | `今天上海天气晴朗，最高气温二十六度。`；`其他` | `tr_d9ec2422-10a2-41b4-9400-28f357c6a814` | **可能不属于现有类别 / `unknown`**（暂定 · 需人工确认） | 支付项目开发 0.413358；支付产品资料 0.412208 | **0.001150** | 支付项目开发 行 18 / 0.413358；支付产品资料 行 12 / 0.412208；行 8 / 0.409638 |
| 额外误填（故意把 `docType` 填错） | 产品留出句正文；`项目开发` | `tr_71edda5a-ebf5-4610-8e0d-efc2821c66c5` | **多个标签接近，待确认 / `ambiguous`**（暂定 · 需人工确认） | 支付项目开发 0.781231；支付产品资料 0.741073 | **0.040158** | 支付项目开发 行 16 / 0.781231；行 24 / 0.763497；行 17 / 0.761845 |

- **产品句**：top1 支付产品资料 `0.934086 ≥ 0.730431` 且 gap `0.346438 ≥ 0.101904` → `classified`；证据 3 条全部来自支付产品资料。已人工判定「正确」。
- **项目句**：top1 支付项目开发 `0.883730 ≥ 0.730431` 且 gap `0.362038 ≥ 0.101904` → `classified`；证据 3 条全部来自支付项目开发。已人工判定「正确」。
- **天气句**：最高分 `0.413358 < 0.730431` → `unknown`（**可能不属于现有类别**），并显示「易混标签对：支付产品资料 × 支付项目开发」警告（前两名仅差 `0.001150 < 0.101904`）。它**没有**被归入任一支付标签；UI 同时标注「暂定 · 需人工确认」。已人工判定「可能属于新类别 → 天气资讯」，进入纠错池。
- **额外误填句**：top1 `0.781231 ≥ 0.730431` 但 gap `0.040158 < 0.101904` → `ambiguous`，并有易混对警告；该句子仅用于验证「标签不对 → 已有标签」纠错路径，没有修改三条规格查询的输入/结果。已人工判定「标签不对 → 支付产品资料」，进入纠错池。

### 13.3 证据文件（`docs/acceptance-evidence-final/`）

- `01-import-validation.png`、`02-run-config.png`、`03-run-completed.png`、`04-settings-saved.png`、`05-suggestion-cluster0-draft.png`、`06-member-overrides.png`、`07-protection-active.png`、`08-predictor-published.png`：导入校验、运行配置/预检、运行完成、LLM 设置、草稿、显式未归类、保护约束、发布状态。
- `09-test-product-classified.png`、`09b-test-product-evidence-feedback.png`：产品留出句的状态/候选与 gap/证据/判定；`10-test-project-classified.png`、`10b-test-project-evidence-feedback.png`：项目留出句；`11-test-weather-unknown.png`、`11b-test-weather-status.png`：天气句的易混对警告/候选与状态；`11c-test-misfill-ambiguous.png`：额外误填句。
- `12-history-after-reload.png`：刷新后历史与判定；`13-export-summary.png`、`14-corrections-pool.png`、`15-audit-log.png`：导出摘要、纠错池、统一审计。
- `acceptance-export.jsonl`：本次实际导出字节（26 行，29,920 字节，SHA-256 `7c6ea715…b4a862`，`originalPreserved=true`）。
- `evidence.json`：本次浏览器验收的机器可读实际状态（快照/运行/配置/簇组成/复核与保护/预测版本/四条测试记录/纠错/审计计数/导出核对/截图清单）；不含 API Key。
- 原始 Playwright 截图位于允许根 `C:\Users\Zlei1\.dsh\profiles\desktop\.playwright-mcp\final-acceptance\`，已原样复制到本目录；完整数据目录 `data/final-acceptance-20261226/` 被 `.gitignore` 忽略、未提交（不提交缓存向量等大文件）。页面显示 SHA-256 与同源导出 API 取回字节的 SHA-256 一致；本轮没有通过浏览器下载按钮另存文件（导出核对使用页面显示与同源 API 字节）。

### 13.4 偏差与限制

- 本轮没有触发预检标记/显式成员选择分支：夹具在当前两视角下 0 条标记，页面显示 26 行全部参与；相关分支继续由自动化测试覆盖。
- 两目标类已分开（14/12），因此未走种子拆分；保护对与锚点检查实际生效。
- 直接接受了两条 LLM 草稿（未编辑定义）以聚焦修复后的验收路径；草稿的来源仍是 `/settings` 配置的确定性 mock，不是真实 LLM。
- 预测版本是**暂定**、阈值仅来自训练内留一诊断（`validation.independent=false`），不是独立验证；UI 已在版本摘要、结果区、历史与审计中明确提示。所有三条规格查询均带「暂定 · 需人工确认」，并已人工判定。

### 13.5 本轮最终检查（docs/evidence 变更后）

| 命令 | 结果 |
|---|---|
| `pnpm test` | **21 个文件通过 / 3 个默认跳过的 opt-in 真实 Qwen 烟雾文件（共 24）**；**88 passed / 3 skipped（共 91 个测试）**；退出码 0 |
| `pnpm typecheck` | 全部 workspace 项目通过；退出码 0 |
| `pnpm build` | Next 生产构建成功（`/`、`/runs`、`/runs/[id]`、`/test`、`/export`、`/settings` 与 API 路由）；退出码 0 |

本轮浏览器验收运行的代码即 `db68190`，上述检查完成后未再修改产品代码。服务、端口（3084/8765/8790）与后台任务在验收结束时停止；`data/final-acceptance-20261226/` 的完整状态与日志保留在本地但被 git 忽略。
