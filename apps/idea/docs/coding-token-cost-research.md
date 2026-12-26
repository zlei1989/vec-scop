# 用 DeepSeek / 智谱 GLM / 月之暗面 Kimi 生成 10 万行代码：Token 与人民币成本调研

- 调研日期：2026-12-25
- 价格与页面访问日期：2026-12-25（除特别注明外）
- 币种：人民币；单价单位：元 / 百万 tokens（MTok）
- 口径：**“交付 10 万行”指进入最终 commit / 交付物的 10 万行代码**；tokens 为模型 API 计费的输入 + 输出（含缓存命中/未命中；不含搜索、文件解析、OCR、语音等额外费用）；不含人工时间成本。

---

## 0. 结论摘要

### 0.1 Token 量（10 万行代码）

| 情景 | tokens / 行（总） | 10 万行总 tokens | 输入 tokens | 输出 tokens | 输入占比 | 输出占比 |
|---|---:|---:|---:|---:|---:|---:|
| 轻量：小型单文件 agent（TokenSave medium） | 373 | 37.30M | 35.547M | 1.7531M | 95.30% | 4.70% |
| 中位：真实仓库 vibe coding（SWE-chat v2 中位） | 27,000 | 2.70B | 2.673B | 27.0M | 99.00% | 1.00% |
| 均值：真实仓库 vibe coding（SWE-chat v2 均值） | 168,000 | 16.80B | 16.632B | 168.0M | 99.00% | 1.00% |

> **版本更正**：SWE-chat v1（2026-04-22）曾给“vibe coding 中位 204K tokens / 100 committed lines（≈2,040 tokens/行）、$0.13/100 行、整体留存 44.3%、vibe 59%”；当前 **v2（2026-10-01，COLM 2026）** 已修订为 **2.7M / 100 committed lines、$2.71/100 行、整体留存 59.4%、vibe 65.0%**。本报告采用 v2；引用 v1 会低估约 13 倍。

### 0.2 按量 API 成本（元 / 10 万行，2026-12-25 刊例价）

| 模型 | 轻量 37.30M | 中位 2.70B | 均值 16.8B |
|---|---:|---:|---:|
| DeepSeek deepseek-flash（峰 / 闲） | 35 / 17 | 847 / 423 | 5,269 / 2,635 |
| DeepSeek deepseek-v4-pro（峰 / 闲） | 145 / 72 | 3,856 / 1,928 | 23,995 / 11,998 |
| 智谱 GLM-5.3-Flash | 19 | 843 | 5,244 |
| 智谱 GLM-5.4 | 180 | 7,706 | 47,947 |
| 月之暗面 Kimi K3.1 Pro | 282 | 8,438 | 52,505 |

注：
- 计算假设：中位/均值情景输出占 1%，缓存命中率 90%；轻量情景输出占 4.7%，缓存命中率 72%。详见 §1、§4。
- DeepSeek 峰/闲：高峰为工作日 9:00–12:00、14:00–18:00（北京时间），其余时段及周末/法定节假日为空闲，空闲价为高峰价 5 折。
- Kimi K2.7 Code 已停止向新注册用户提供、预计 2026 年 12 月底全面下线，不建议作为新项目选项；K3.2 Flash 已用于 Kimi Code 产品但 API 尚未开放，不能按 API 价折算。详见 §2.3。
- 以上均为 **按量 API 刊例价**，不含 Coding Plan 订阅；订阅折算见 §4.6。

### 0.3 一句话对比

按 token 单价，**DeepSeek Flash 最低、GLM-5.4 与 Kimi K3.1 Pro 最高**（中位情景：DS Flash 空闲约 423 元，GLM-5.4 约 7,706 元，K3.1 Pro 约 8,438 元）；但 agentic 真实仓库成本的关键变量不是单价，而是 **每行总 token（373 → 27,000 → 168,000，跨越两个数量级）** 与 **缓存命中率**，以及交付成功率/返工率。

---

## 1. 口径、假设与三种模式

### 1.1 为什么区分三种模式

| 模式 | 典型行为 | 输入/输出特征 | 对本报告的用途 |
|---|---|---|---|
| 单轮生成 | 一次 prompt 输出整文件/整批代码 | 输入为需求+少量上下文；输出为代码本身 | 对应“每行 10–15 输出 token”的直觉；成本最低 |
| 交互式补全 / 聊天 | 多轮问答、逐段补全 | 输入:输出接近 1:1 或略高 | 不能直接按 100k 行做 agent 预算 |
| Agentic 多轮 | 读仓库、调工具、改文件、跑测试、返工 | 每轮重发全部历史；输入远大于输出（约 20:1 到 200:1） | 本报告主口径 |

### 1.2 三个情景的假设（本报告主表）

| 情景 | tokens/行（总） | 输出占比 | 缓存命中率 | 来源 / 说明 |
|---|---:|---:|---:|---|
| 轻量 | 373 | 4.7% | 72% | TokenSave Claude Opus 5.5 medium 单次任务：133,428 total / 6,299 output / 358 行；缓存 72% 取 Claude Code 同任务两次 65.3%–77.2% 的中间值。**下限参考**，小型单文件任务。 |
| 中位 | 27,000 | 1% | 90% | SWE-chat v2：vibe coding 中位 2.7M tokens / 100 committed lines。**输出占 1% 与缓存 90% 为假设**（论文未公布 token 类型拆分，依据 §3 的其他实证）。 |
| 均值 | 168,000 | 1% | 90% | SWE-chat v2 Figure 29：vibe coding 均值 μ=16.8M tokens / 100 committed lines。均值受长尾/极端任务拉动。 |

**为什么中位/均值用 1% 输出、90% 缓存：**
- 输出占比：arXiv:2604.22750 的 agentic coding 实测输出仅占 1–5%；OpenHands SWE-bench 约 0.9%；Turns, Not Lines 为 0.5%（0.23–1.08%）。1% 是中间偏保守值。
- 缓存命中：OpenHands SWE-bench 实测 95.6%；arXiv:2604.22750 缓存读占 95%；GLM Coding Plan 官方额度参考按 95%/96%/98% 给；DeepSeek 线上披露 96%。90% 是保守基准。
- 若按“每行 10–15 输出 token、输入:输出 20:1 或 40:1”计算，100k 行只有 25.2M–49.2M tokens（见 §4.7），**低于轻量实测 37.3M，更远低于真实仓库中位 2.70B**。该假设只适合描述“纯内容输出”，不适合 agentic 预算。

### 1.3 计算边界

- 所有成本 = **输入缓存未命中 × 未命中单价 + 输入缓存命中 × 命中单价 + 输出 × 输出单价**；缓存“写入”按各厂商规则处理（详见 §2）。
- 人民币，不含税；不含平台额外工具调用费；不含批处理折扣、限时优惠、错峰折扣（DeepSeek 错峰在成本表中单列）。
- 100k 行按“最终交付行”计；SWE-chat 的 per-committed-line 指标已包含 agent 返工/被丢弃输出对应的 token，因此不再额外乘留存率。若用“agent 生成行”做分母，需要另乘 1/留存率（整体约 59.4%，见 §3.3）。

---

## 2. 官方 API 定价（2026-12-25）

### 2.1 DeepSeek

**当前模型名：`deepseek-flash`（DeepSeek-V4.1-Flash-1214）、`deepseek-v4-pro`（DeepSeek-V4-Pro-0813）。**

`deepseek-chat` / `deepseek-reasoner` 已于 **2026-07-24** 停止使用；V4 预览页原文：“旧有的 API 接口的两个模型名 deepseek-chat 与 deepseek-reasoner 将于三个月后（2026-07-24）停止使用”。当前阶段二者曾分别指向 deepseek-v4-flash 的非思考/思考模式；现在请使用新模型名。

| 模型（API model） | 版本 | 上下文 / 最大输出 | 输入（缓存命中，峰 / 闲） | 输入（缓存未命中，峰 / 闲） | 输出（峰 / 闲） |
|---|---|---:|---:|---:|---:|
| `deepseek-flash` | DeepSeek-V4.1-Flash-1214 | 1M / 384K | 0.04 / 0.02 | 2 / 1 | 8 / 4 |
| `deepseek-v4-pro` | DeepSeek-V4-Pro-0813 | 1M / 384K | 0.30 / 0.15 | 9 / 4.5 | 27 / 13.5 |

单位：元 / 百万 tokens。

**官方规则（原文）：**
- “空闲时段价格为高峰时段价格的一半。北京时间周一至周五（不含中国法定节假日）9:00 - 12:00、14:00 - 18:00 为高峰时段；其余时段，包括周末及中国法定节假日全天均为空闲时段。”
- 上下文缓存：“DeepSeek API 上下文硬盘缓存技术对所有用户默认开启，用户无需修改代码即可享用。”缓存“尽力而为，不保证 100% 缓存命中”；`usage` 中返回 `prompt_cache_hit_tokens` / `prompt_cache_miss_tokens`。
- 模型名注意：旧模型名 `deepseek-v4-flash`、`deepseek-v4-flash-vision-exp` 已下线，请求由 V4.1-Flash-1214 提供服务并按 Flash 价格计费。
- **无 Coding Plan 订阅制**；API 按量计费，主要优惠是空闲时段 5 折。
- 另有 Search / Fetch API（每千次 5 元）、文件解析/OCR（每千页 1.5 元）等；本报告不涉及。

来源：[DeepSeek 模型 & 价格](https://api-docs.deepseek.com/zh-cn/quick_start/pricing/)、[上下文硬盘缓存](https://api-docs.deepseek.com/zh-cn/guides/kv_cache/)、[DeepSeek-V4 预览版公告](https://api-docs.deepseek.com/zh-cn/news/news260424/)，访问日期 2026-12-25。

### 2.2 智谱 GLM

**当前旗舰编码模型：GLM-5.4；同代还有 GLM-5.3、GLM-5.3-Flash、GLM-5.3-FlashX。**

| 模型 | 上下文 | 输入（缓存未命中） | 缓存命中 | 输出 | 缓存存储 |
|---|---:|---:|---:|---:|---|
| GLM-5.4 | 1M | 8 | 2 | 28 | 限时免费 |
| GLM-5.3 | 1M | 8 | 2 | 28 | 限时免费 |
| GLM-5.3-Flash | 1M | 0.8 | 0.23 | 2.8 | 限时免费 |
| GLM-5.3-FlashX | 1M | 2 | 0.57 | 7 | 限时免费 |
| GLM-5.2 | 1M | 8 | 2 | 28 | 限时免费 |
| GLM-5.1 | 200K | 6（输入 <32K）/ 8（≥32K） | 1.3 / 2 | 24 / 28 | 限时免费 |
| GLM-5 | 200K | 4（<32K）/ 6（≥32K） | 1 / 1.5 | 18 / 22 | 限时免费 |
| GLM-4.7 | 200K | 2 / 3 / 4（分档） | 0.4 / 0.6 / 0.8 | 8 / 14 / 16 | 限时免费 |
| GLM-4.6 | 200K | 当前定价表未列 | — | — | — |

GLM-4.7 分档说明：输入 <32K 且输出 <0.2K 为 2/0.4/8；输入 <32K 且输出 ≥0.2K 为 3/0.6/14；输入 32K–200K 为 4/0.8/16。GLM-4.6 在“模型概览”中仍有条目（200K 上下文、128K 输出），但当前 API 定价表未列出其单价，**无法给出当前官方人民币报价**。

**官方规则（原文）：**
- “调用费用 = 未命中缓存的输入费用 + 缓存命中费用 + 输出费用 + 缓存存储费用”；“缓存存储当前限时免费”。
- 支持 Batch API 的模型按标准价格 5 折。
- GLM Coding Plan 所有套餐支持 GLM-5.4、GLM-5.3、GLM-5.3-Flash；套餐按积分抵扣，公式：`模型消耗积分数 =（输入 Token × Input 系数 + 缓存命中 Token × Cached Input 系数 + 输出 Token × Output 系数）/ 10000`。
- GLM-5.4 / 5.3 / 5.3-Flash 的抵扣系数分别为：4.6 / 1.1 / 16；6.9 / 1.7 / 24；1.15 / 0.28 / 4（Flash 当前限时 5 折系数；原价 2.3 / 0.56 / 8）。
- 高峰时段：每周一至周五 14:00–18:00（UTC+8）；非高峰按基础积分 50% 抵扣。

来源：[API 定价](https://docs.bigmodel.cn/cn/guide/start/pricing.md)、[模型概览](https://docs.bigmodel.cn/cn/guide/start/model-overview.md)、[GLM Coding Plan 套餐概览](https://docs.bigmodel.cn/cn/coding-plan/overview.md)、[GLM Coding Plan 常见问题](https://docs.bigmodel.cn/cn/coding-plan/faq.md)，访问日期 2026-12-25。

### 2.3 Kimi（月之暗面）

**当前 API 在售编码模型：Kimi K3.1 Pro（旗舰）、Kimi K3。** K3.2 Flash 已用于 Kimi Code 产品，但 API 平台“暂未上线，如有采购需求请联系销售”，不能按 API 价折算。

| 模型 | 上下文 | 输入 | 缓存命中 | 输出 | 缓存写入 5m / 1h | 状态 |
|---|---:|---:|---:|---:|---:|---|
| `kimi-k3.1-pro` | 1,048,576 | 13 | 1.3 | 68 | 13 / 26 | 当前旗舰 |
| `kimi-k3.1-pro-highspeed` | 1,048,576 | 26 | 1.3 | 136 | 26 / 52 | 当前在售；Kimi Code 需 Pro+ |
| `kimi-k3` | 1,048,576 | 20 | 2 | 100 | 20 / 40 | 当前在售，较贵 |
| `kimi-k3.2-flash` | 1,048,576 | 2 | 0.04 | 8 | 2 / 4 | API 暂未开放 |
| `kimi-k2.7-code` | 262,144 | 6.5 | 1.3 | 27 | — | 已停止新用户，预计 2026-12 底全面下线 |
| `kimi-k2.7-code-highspeed` | 262,144 | 13 | 2.6 | 54 | — | 同上 |
| `kimi-k2.6` | 262,144 | 6.5 | 1.1 | 27 | — | 同上 |
| `kimi-k2.5` / `kimi-k2-thinking` | 262,144 | — | — | — | — | 已下线 |

单位：元 / 百万 tokens。

**官方规则（原文）：**
- “Kimi API 对重复的请求前缀自动启用上下文缓存计费，缓存有效期（time-to-live，TTL）默认为 5min”；“缓存命中价格是缓存未命中价格的 1/10”。K3 系列缓存写入单独计费：5m / 1h 两档，默认 5m。
- K3 系列均支持 1,048,576 tokens 上下文；K2 系列 262,144 tokens。
- K2 系列：“将于 2026 年 10 月 31 日起停止向新注册用户开放……计划在 12 月底下线所有 K2 系列模型”。模型列表中 `kimi-k2.7-code` 注明“已停止向新注册用户提供，11 月 1 日前注册的用户仍可继续使用，预计于 2026 年 12 月底全面下线”；`kimi-k2.5`、`kimi-k2-thinking` 已下线。
- “Kimi API 开放平台提供的模型推理服务是「按量计费」模式，不提供订阅制方案，请注意与 Kimi 会员、Kimi Code 等产品区分。”
- Batch API：`kimi-k3.1-pro` 与 `kimi-k3` 支持，费用为标准价格 60%。

来源：[模型推理价格说明](https://platform.kimi.com/docs/pricing/chat)、[模型列表](https://platform.kimi.com/docs/models.md)、[上下文缓存最佳实践](https://platform.kimi.com/docs/guide/context-caching.md)、[Kimi K3.1 Pro 价格页](https://www.kimi.com/resources/kimi-k3-1-pro-pricing)，访问日期 2026-12-25。

### 2.4 Coding Plan / 会员订阅（非 API 按量）

#### GLM Coding Plan（个人版）

| 套餐 | 月费（元） | 5 小时积分 | 每周积分 | 可用模型 |
|---|---:|---:|---:|---|
| Lite | 118 | 2,000 | 10,000 | GLM-5.4 / 5.3 / 5.3-Flash |
| Pro | 538 | 12,000 | 60,000 | 同上，6 倍 Lite 额度 |
| Max | 1,078 | 28,000 | 140,000 | 同上，14 倍 Lite 额度 |

- 官方优惠：包季 8 折、包年 7 折（官方公众号 2026-07-30 文章：Lite 118 / 94.4 / 82.6；Pro 538 / 430.4 / 376.6；Max 1078 / 862.4 / 754.6，依次为包月/包季折月/包年折月）。官网订阅页当前展示 ¥94.4 / ¥430.4 / ¥862.4 一组（8 折）与 ¥118 / ¥538 / ¥1,078 原价。
- 仅能在官方支持的工具/环境中使用（如 Claude Code、Codex、OpenCode、ZCode 等 20+ 工具）；在自建应用、网站、SaaS 中调用 API 不能使用 Coding 套餐额度，需用标准 API。
- 可用额度参考（官方，GLM-5.4，95% 缓存命中）：Lite 0.72–1.46 亿 tokens/周；Pro 4.4–8.70 亿/周；Max 10.14–20.28 亿/周。区间上下限对应全非高峰/全高峰。

来源：[GLM Coding Plan 套餐概览](https://docs.bigmodel.cn/cn/coding-plan/overview.md)、[GLM Coding Plan 产品页](https://www.bigmodel.cn/glm-coding)、[官方公众号文章](https://mp.weixin.qq.com/s/wTPYjrZZ70VnTIfr_A_ajw)，访问日期 2026-12-25（公众号文章抓取触发环境验证，价格与官网订阅页/文档交叉核对）。

#### Kimi Code（Kimi 会员中的开发者服务）

| 套餐 | 连续包月 | 连续包年总价 | 年付折合每月 | Kimi Code |
|---|---:|---:|---:|---|
| Go | 49 | 468 | 39 | 不包含 |
| Plus | 99 | 948 | 79 | 支持 |
| Pro | 199 | 1,908 | 159 | 支持 |
| Max | 699 | 6,708 | 559 | 支持 |
| Ultra | 1,399 | 13,428 | 1,119 | 支持 |

- Kimi Code 是 Kimi 会员权益的一部分，与网页端等共享“月度额度池”；有滚动 5 小时用量限额，**无周限额**；Plus 及以上可用 K3.1 Pro/K3，Pro 及以上才可用 1M 上下文与 Highspeed。
- **未公开以 token 计的月度额度**（页面只给“额度池/百分比”和“以控制台为准”），因此无法严格折算“每 10 万行需要多少订阅额度”。
- 超额可开 Extra Usage：按实际用量从余额扣，官方说明“价格接近 Kimi Open Platform API”；重度使用升级订阅通常更划算。

来源：[Kimi 会员收费与套餐](https://www.kimi.com/help/membership/membership-pricing)、[Kimi Code 会员权益](https://www.kimi.com/code/docs/en/kimi-code/membership.html)、[Kimi 编程套餐指南](https://www.kimi.com/resources/coding-plan)，访问日期 2026-12-25。

---

## 3. Token 消耗实证（重点）

### 3.1 一行代码本身有多少 token（内容密度）

TokenSave 用同一组两个程序（inventory / Dijkstra）在 10 种语言中各写一遍，统计字符、行数与各 tokenizer 的输入 token：

| 语言 | 字符/行 | Claude 5.5 tokens/行 | GPT o200k tokens/行 |
|---|---:|---:|---:|
| Python | 27.0 | 11.0 | 7.6 |
| Ruby | 22.7 | 10.8 | 7.5 |
| JavaScript | 25.4 | 11.4 | 7.7 |
| TypeScript | 28.4 | 12.5 | 8.4 |
| PHP | 26.6 | 11.6 | 8.1 |
| Rust | 28.7 | 12.8 | 8.4 |
| Java | 33.1 | 12.6 | 7.9 |
| C++ | 27.9 | 11.2 | 7.8 |
| Go | 21.6 | 10.8 | 6.8 |
| C | 27.4 | 12.5 | 8.7 |
| **加权平均** | **26.8** | **11.7** | **7.9** |

- 依据：同一份代码，Claude 5.5 约 2.29 字符/token，GPT o200k 约 3.41 字符/token；每行 21.6–33.1 字符。因此“每行 10–15 输出 token”对 Claude 类 tokenizer 是合理的**内容密度**上界，GPT 类更低（约 7–9）。
- 另有 Turns, Not Lines 的 28 文件、2,743 行 Go 模块实测：各语言端口 27.8–45.7 bytes/行，比上述小样本略长；大项目里每行内容 token 可能略高。
- **限制**：上述是“输入 token 计数”，不是“模型输出生成一行所需的 output token”；DeepSeek/GLM/Kimi 分词器没有公开的逐行代码测量，本报告用 Claude/GPT 两组 tokenizer 作为代理。**“每行 10–15 token”是内容口径，不是 agent 输出口径**。

来源：[TokenSave: Token cost by programming language](https://zenodo.org/records/23446564)（2026-10-18），访问日期 2026-12-25。

### 3.2 三种模式的 input:output 实测

arXiv:2604.22750（Bai et al., 2026-12-10）在 SWE-bench Verified + OpenHands 对 12 个前沿模型、每任务 4 次重复运行：

| 模式 | 平均 token/任务 | 输入:输出 | 输出占比 |
|---|---:|---:|---:|
| code reasoning（单轮、无工具） | 1.19K | 0.16 : 1 | 86.2% |
| code chat（多轮对话） | 3.39K | 1.33 : 1 | 42.9% |
| agentic coding（多轮工具循环） | 2.00M | 105.69 : 1 | 0.94% |

- agentic 模式的输入份额为 99.06%；论文正文口径为“输入 tokens 比输出 tokens 多 100 倍以上”。
- 跨环境（OpenHands mini-SWE-agent、τ²-bench、ClawEval）输入份额 96.6%–98.9%。
- 成本结构：输出仅占 1–5% 的 token，却占 **26% 的美元成本**（OpenHands 设置；其他设置 40–53%），因为缓存输入按 1/10 价格计费。
- 缓存是最大单一杠杆：无缓存折扣时，同样 Sonnet 5 runs 的成本是 $4.09 vs $0.74/任务，约 **5.5 倍**。
- SWE-bench 平均 **2.00M tokens/任务**；12 个模型均值从 GPT-6 Astra 707.2K 到 Opus 5 2,266.8K 不等。

来源：[How Do AI Agents Spend Your Money?](https://arxiv.org/abs/2604.22750)（v4，2026-12-10），访问日期 2026-12-25。

### 3.3 Agentic 真实仓库数据

#### SWE-chat v2（当前版本）

- 近 18,000 个会话、229,000+ 用户 prompt、200 万次 agent 工具调用；707 个公开 GitHub 仓库。
- 关键指标（v2，2026-10-01）：
  - vibe coding 会话中位 **2.7M tokens / 100 committed lines**（=27,000 tokens/行）；均值 **16.8M / 100**（=168,000 tokens/行）。组内对照：human-only 均值 17.9M，collaborative 7.5M，vibe 16.8M。
  - vibe coding 成本中位 **$2.71 / 100 committed lines**（v1 为 $0.13；均值约 $15.9/100 行，见 v2 Figure 7；human-only 为 $16.4）。
  - 代码留存：整体 **59.4%** 的 agent 生产代码进入用户 commit；vibe 为 **65.0%**（v1 为 44.3% / 59%）。
  - human-only / collaborative / vibe 的 token 量分别为 17.9M / 7.5M / 16.8M 每 100 行（均值）。
- v1（2026-04-22）曾给 204K/100 行；v2 已修订，**引用 v1 会低估约 13 倍**。

来源：[SWE-chat: Coding Agent Interactions From Real Users in the Wild](https://arxiv.org/abs/2604.20779)（v2，2026-10-01；v1 为 2026-04-22），访问日期 2026-12-25。

#### Turns, Not Lines（Zenodo 21980218）

- 把一份 2,743 行 Go 模块用 7 种语言重写，Sonnet 5 七个端口合计 **136.0M tokens / 7,268 行 ≈ 18,713 tokens/行**；Haiku 4.5 合计 203.3M / 7,314 行 ≈ 27,796 tokens/行。
- **输出 token 仅占总消耗 0.5%**（各端口 0.23%–1.08%）；成本 ≈ 轮次 × 平均上下文。
- 同一 Python 端口重复三次：10.37M / 12.16M / 14.97M tokens，波动 44%；行数 945 / 965 / 932，波动仅 4%。
- 限制：13/14 个单元格只跑一次；一个模块、一个领域、两个 Claude 模型；不能当作语言排名或精确预算，但可作“真实模块级 agent 工作”的独立量级证据。

来源：[Turns, Not Lines](https://zenodo.org/records/21980218)（2026-08-17），访问日期 2026-12-25。

#### TokenSave：Claude Code / Codex 小任务实测

- Claude Opus 5.5，一个小游戏（brick-breaker）任务：
  - medium：133,428 total / 6,299 output / 358 行 → **372.7 tokens/行**，输出占 4.72%，输入:输出约 20.2:1。
  - high：222,854 / 12,376 / 523 行 → 426.1 tokens/行，输出占 5.55%。
  - xhigh：472,082 / 32,435 / 639 行 → 738.8 tokens/行，输出占 6.87%。
  - max：2,504,957 / 160,033 / 1,121 行 → 2,234.6 tokens/行，输出占 6.39%。
- Claude Code vs Codex 同任务：Claude Code 输入 101,440 + 输出 8,204 / 507 行 → 216.3 tokens/行，输出占 7.5%；两次运行缓存命中 65.3% / 77.2%（CSV 的 `cached_input_tokens / input_tokens`）。
- 限制：单任务、小文件、单次运行；v3（2026-10-23）三次复跑的均值明显低于首轮（如 Opus medium 三次复跑平均约 72.3K tokens / 347 行 ≈ 208 tokens/行；首轮为 133.4K / 358 行 ≈ 373 tokens/行）。**本报告把 373 tokens/行作为轻量情景的保守参考；复跑均值更低（约 208），但该数字只适用于小文件/单任务，不能外推到真实仓库。**

来源：[Claude effort levels](https://zenodo.org/records/23589126)（2026-10-23 v3）、[Claude Code vs Codex](https://zenodo.org/records/23448343)（2026-10-18），访问日期 2026-12-25。

#### OpenHands Index：SWE-bench 500 实例

- 500 个实例合计：prompt tokens 948,474,910；其中 cache read 906,985,378（**95.6%**），非缓存输入 41,489,532；completion tokens 8,342,922。
- 每实例平均：输入约 1.897M，输出 16,686；输入:输出 **113.7 : 1**。
- 该 PR 按某模型价目表算出总成本 $46.3375，平均 $0.0927/实例（单价：未命中 $0.27/M、命中 $0.03/M、输出 $0.95/M）；本报告只用其 token 计数与缓存比例。
- 注意：SWE-bench 是“读仓库、修 bug”的维护任务，不是从零生成 10 万行；不能直接把“tokens/实例”当“tokens/新行”。

来源：[OpenHands/openhands-index-results PR #579](https://github.com/OpenHands/openhands-index-results/pull/579)（2026-02-11），访问日期 2026-12-25。

#### SWE-bench 的“维护型极端”换算

- 对 SWE-bench Verified 500 条官方数据，统计 `patch` 字段：新增行均值 **9.9**（中位 4，P90 24），删除行均值 4.4，改动行（增+删）均值 14.3。
- 用 arXiv:2604.22750 的 2.00M tokens/任务除以 9.9 新增行 ≈ **20.2 万 tokens/新增行**。
- 这是“维护型”极端值（需要仓库探索、复现、测试、定位），不能拿来给“从零生成 10 万行”定价；但它说明：真实仓库 agent 的 per-line 成本可以比内容 token 高 4 个数量级。

来源：[SWE-bench Verified 数据集](https://huggingface.co/datasets/princeton-nlp/SWE-bench_Verified)（通过 datasets-server 取 500 行，2026-12-25 计算）；[arXiv:2604.22750](https://arxiv.org/abs/2604.22750)。

### 3.4 缓存命中率实证汇总

| 来源 | 场景 | 缓存命中率 |
|---|---:|---:|
| TokenSave（Claude Code 同任务，2 次） | 小型单文件 | 65.3% / 77.2% |
| OpenHands Index（SWE-bench 500 实例） | 真实仓库修 bug | 95.6% |
| arXiv:2604.22750 | SWE-bench + OpenHands | 缓存读 ≈ 95% 的 tokens |
| GLM Coding Plan 官方额度参考 | 编码套餐 | 按 95% / 96% / 98% 分档 |
| DeepSeek 线上披露（DeepInfer 发布） | 生产请求 | 平均输入 77K tokens，缓存命中 96% |
| Kimi | — | 未公布命中率；默认 TTL 5min，命中价 1/10 |

- 差异原因：任务短、前缀不稳定、工具结果/时间戳变化 → 命中低（65–77%）；长会话、稳定 system prompt + 工具定义 + 仓库前缀 → 95%+。缓存是“前缀匹配”，不是语义匹配；TTL 到期（Kimi 5m/1h）或前缀任意位置变化会导致后续全部失效。
- DeepSeek 官方知乎专栏（2026-10-20，DeepInfer 发布，https://zhuanlan.zhihu.com/p/2095560295930508953）称平均输入 77K tokens、缓存命中率 96%；该链接本报告直接抓取返回 403，数字依据官方发布与多方转载交叉核对，作为量级参考。
- Kimi 的缓存写入单独计价（5m/1h），DeepSeek 自动启用、无单独写入费（未命中/命中两档）；GLM 缓存存储当前限时免费，未命中/命中两档。**跨厂商比价必须按各自的计费结构分别计算，不能只比“输入单价”。**

### 3.5 每行 token 的合理区间（结论）

| 口径 | 总 tokens/行 | 输出 tokens/行 | 输出占比 | 输入:输出 |
|---|---:|---:|---:|---:|
| 纯内容：一次性输出整文件（按 10–15 输出 token + 输入 20–40 倍） | 210–615 | 10–15 | 2.4%–4.8% | 20:1–40:1 |
| 轻量：小文件单任务 agent（TokenSave medium） | 373 | 17.5 | 4.7% | 20.3:1 |
| Turns, Not Lines：真实模块端口 | 18,713 | 93.6 | 0.5% | 199:1 |
| SWE-chat v2 中位：真实仓库 vibe coding | 27,000 | 270（按 1%） | 1%（假设） | 99:1 |
| SWE-chat v2 均值：真实仓库 vibe coding | 168,000 | 1,680（按 1%） | 1%（假设） | 99:1 |
| SWE-bench 维护型极端（2.00M / 9.9 新增行） | ≈202,000 | 2,000–10,000（按 1–5%） | 1–5% | 19:1–99:1 |

**结论：**
- “每行 10–15 token”只适用于**代码内容本身**（输出侧），不适用于 agent 的完整 token 消耗；真实仓库 agent 的 **总 token/行** 从 373（小文件下限）到 27,000（中位）再到 168,000（均值），跨度约 450 倍。
- **输入:输出**从 chat 的 1.33:1、轻量 agent 的 20:1，到真实仓库 agent 的约 100:1–200:1。题目里“20:1 / 40:1”对应轻量/短会话，**不是** agentic 长任务的中心值。
- 若只按“每行 10–15 输出 token、输入 20–40 倍”做预算，会系统性低估：因为每轮都要重发历史上下文、工具定义、仓库片段，且 agent 会读文件/重试/自我覆盖。

---

## 4. 计算过程（可复现）

### 4.1 公式

设：
- `L = 100,000` 行；
- `t` = 总 tokens/行；`s` = 输出占比；`h` = 输入缓存命中率；
- `T = L × t`；`O = T × s`；`I = T − O`；`H = I × h`；`M = I × (1−h)`；
- 单价 `P_miss`、`P_hit`、`P_out`（元/百万 tokens）。

**成本（元） =（M × P_miss + H × P_hit + O × P_out）/ 1,000,000。**

> 对 Kimi K3 系列，默认 5m TTL：未命中部分按输入价计费，首次写入按 5m 写入价（等于输入价）；本计算把非命中输入统一按输入价计，等价于默认 5m。若大量使用 1h TTL，写入成本约为 2 倍输入价，需要另行上调。
> 对 DeepSeek 与 GLM，未命中输入价即“输入单价”；缓存命中按命中价；GLM 缓存存储免费（限时），DeepSeek 无单独写入费。
> 对 DeepSeek 空闲价 = 高峰价 × 0.5。对 GLM 套餐，积分抵扣在非高峰按 50%，本报告套餐测算保守按全部高峰计。

### 4.2 三个情景的 token 拆解

| 情景 | t（tokens/行） | T（总） | O（输出） | I（输入） | 输入占比 | H（缓存命中） | M（缓存未命中） |
|---|---:|---:|---:|---:|---:|---:|---:|
| 轻量 | 373 | 37.30M | 1.7531M | 35.5469M | 95.30% | 25.5938M | 9.9531M |
| 中位 | 27,000 | 2.7000B | 27.0M | 2.6730B | 99.00% | 2.4057B | 267.3M |
| 均值 | 168,000 | 16.8000B | 168.0M | 16.6320B | 99.00% | 14.9688B | 1.6632B |

- 轻量：`T = 100,000 × 373 = 37,300,000`；`O = 37.3M × 4.7% = 1.7531M`。
- 中位：`T = 100,000 × 27,000 = 2,700,000,000`；`O = 27.0M`（按 1%）。
- 均值：`T = 100,000 × 168,000 = 16,800,000,000`；`O = 168.0M`（按 1%）。

### 4.3 成本主表（元 / 10 万行，2026-12-25 刊例价）

| 模型 | 轻量 37.30M | 中位 2.70B | 均值 16.8B |
|---|---:|---:|---:|
| DeepSeek deepseek-flash（峰 / 闲） | 35 / 17 | 847 / 423 | 5,269 / 2,635 |
| DeepSeek deepseek-v4-pro（峰 / 闲） | 145 / 72 | 3,856 / 1,928 | 23,995 / 11,998 |
| 智谱 GLM-5.3-Flash | 19 | 843 | 5,244 |
| 智谱 GLM-5.4 | 180 | 7,706 | 47,947 |
| 月之暗面 Kimi K3.1 Pro | 282 | 8,438 | 52,505 |

**脚注（其他 Kimi 模型，同假设）：**
- Kimi K3.2 Flash：API 未开放，无法按 API 价折算；上表不含。
- Kimi K3（20/2/100，较 K3.1 Pro 更贵）：轻量约 426 元、中位约 12,857 元、均值约 80,002 元。
- Kimi K2.7 Code（6.5/1.3/27，需老用户且预计 2026-12 底下线）：轻量约 145 元、中位约 5,594 元、均值约 34,806 元；不建议新项目使用。

**中位情景的成本结构：**
- 输出 token 仅 1%，但输出成本占：DS Flash 25.5%、DS V4 Pro 18.9%、GLM-5.3-Flash 9.0%、GLM-5.4 9.8%、Kimi K3.1 Pro 21.8%。即“输出 token 少”不等于“输出不花钱”。
- 缓存命中率从 72% 提升到 96%，中位情景成本大致下降：DS Flash 峰 1,790 → 532 元；GLM-5.4 10,593 → 6,744 元；K3.1 Pro 14,068 → 6,562 元。**缓存是最大杠杆。**

### 4.4 缓存命中率敏感性（中位 2.70B，输出 1%）

| 缓存命中率 | DeepSeek Flash 峰（元） | GLM-5.4（元） | Kimi K3.1 Pro（元） |
|---:|---:|---:|---:|
| 72% | 1,790 | 10,593 | 14,068 |
| 80% | 1,371 | 9,310 | 11,566 |
| 90% | 847 | 7,706 | 8,438 |
| 95% | 585 | 6,904 | 6,875 |
| 96% | 532 | 6,744 | 6,562 |

### 4.5 订阅折算：GLM Coding Plan（100k 行/月）

官方积分公式与 GLM-5.4 系数（4.6 / 1.1 / 16）下，100k 行所需积分：

| 情景 | 所需积分（GLM-5.4） | Lite 月额度覆盖 | Pro 月额度覆盖 | Max 月额度覆盖 |
|---|---:|---:|---:|---:|
| 轻量 37.30M | 10,199 | 42.5 万行/月 | 254.7 万行/月 | 594.4 万行/月 |
| 中位 2.70B | 430,785 | 1.0 万行/月 | 6.0 万行/月 | 14.1 万行/月 |
| 均值 16.8B | 2,680,440 | 0.16 万行/月 | 0.97 万行/月 | 2.26 万行/月 |

- 月额度按官方“每周积分 × 4.33”估算（Lite 10k、Pro 60k、Max 140k/周）；全部按高峰积分（保守），非高峰积分消耗减半。
- 5 小时限额：Lite 2,000、Pro 12,000、Max 28,000 积分/5h；即使月总量够，突发流量仍可能触发 5h/周限额。

**与 API 对比（100k 行/月，GLM-5.4 刊例价）：**

| 情景 | 需要套餐 | 套餐月费 | GLM-5.4 API | 结论 |
|---|---:|---:|---:|---|
| 轻量 | Lite（覆盖 42.5 万行） | 118 | 180 | 套餐便宜约 34% |
| 中位 | Max（覆盖 14.1 万行） | 1,078 | 7,706 | 套餐便宜约 7.1 倍 |
| 均值 | 单账号无法覆盖（Max 仅 2.26 万行/月） | 1,078 仅覆盖 22.6% | 47,947 | 需 API/超额或拉长 4.4 个月 |

- 若只比较 GLM-5.3-Flash（API 轻量 19 / 中位 843 / 均值 5,244 元）：轻量/中位用 API 更便宜；均值下 4.4 个月 Max（¥4,742）才略低于 Flash API ¥5,244，但无法在 1 个月内交付 10 万行。
- 结论：**用 GLM-5.4 做 agentic 编码时，Coding Plan 在中位/均值显著划算；但它是“工具内订阅”，不是可随意接入自建 API 的通用折扣，且受 5h/周限额约束。均值情景 100k 行/月超出单账号月额度，必须混合 API 或拉长周期。**

### 4.6 订阅折算：Kimi Code

- Kimi Code 套餐：Plus ¥99、Pro ¥199、Max ¥699、Ultra ¥1,399/月（年付折合 79/159/559/1,119）。
- **无公开 token 月额度**，无法像 GLM 那样折算“覆盖多少行”。Kimi Code 与 Kimi 会员共享月度额度池；5h 滚动限额，无周限额；额度耗尽可能需要等待或买 Extra Usage（接近 API 价）。
- 参考 API 成本：K3.1 Pro 轻量 282、中位 8,438、均值 52,505 元/10 万行。若订阅额度能覆盖大部分用量，Plus/Pro/Max 的价格远低于 API；但**这是未公开额度，不能据此断言“划算”**。对自建 API 自动化，Kimi 没有订阅折扣，只能按量或购买 Extra Usage。
- 官方建议：重度使用升级订阅通常更划算；实际以 Kimi Code 控制台额度为准。

### 4.7 内容口径对照（不进入主预算）

如果坚持“每行 10–15 输出 token、输入:输出 20:1 / 40:1、缓存 90%”：

| 假设 | 总 tokens | 输入 / 输出 | DS Flash 峰 | GLM-5.4 | K3.1 Pro |
|---|---:|---:|---:|---:|---:|
| 12 output/行，20:1，缓存 90% | 25.2M | 24M / 1.2M | 15 | 96 | 141 |
| 12 output/行，40:1，缓存 90% | 49.2M | 48M / 1.2M | 21 | 158 | 200 |

这是**纯内容/单轮生成的理论下限**，不含 agent 工具循环；它比轻量实测 37.3M 还低，说明“每行 10–15 输出 token”不能作为 agentic 预算。

### 4.8 “订阅是否划算”简短结论（100k 行/月）

- **DeepSeek**：没有订阅，只有按量；空闲时段 5 折。按 token 单价最低，中位情景空闲约 423 元（Flash），但需自行评估模型能力/返工。
- **GLM**：若使用 GLM-5.4 且任务是真实仓库 agentic 编码，**订阅明显划算**：轻量用 Lite（¥118 vs API ¥180），中位用 Max（¥1,078 vs API ¥7,706），均值单账号月额度不够（Max 仅覆盖约 2.26 万行/月），需 API/超额或拉长 4.4 个月。若只用 GLM-5.3-Flash，轻量/中位按量更便宜。
- **Kimi**：API 无订阅；Kimi Code 是会员产品，价格低但 token 额度未公开，无法严格折算。按 API 价 K3.1 Pro 中位约 8,438 元/10 万行，高于 GLM-5.4 与 DS；若订阅额度足够，则可能大幅降低，但需先确认额度与工具限制。
- **重要限制**：Coding Plan 仅限官方支持的工具/环境；API 自动化不能使用套餐额度。订阅的 5h/周限额、非高峰/高峰积分、模型切换和限时优惠都可能改变结论。

---

## 5. 局限说明

1. **版本风险**：SWE-chat 从 v1 到 v2 同一指标修订约 13 倍；其他论文也可能有未发现的修订，引用时请核对版本日期。
2. **输出占比假设**：SWE-chat v2 未公布 input/output/cache 拆分；本报告中位/均值使用“输出 1%、缓存 90%”假设。若实际输出占 0.5%（Turns, Not Lines 口径），成本中输出部分会更低、输入部分更高；若缓存只有 72%（轻量口径），中位成本会上升约 1.4–1.5 倍（见 §4.4）。
3. **均值 vs 中位**：SWE-chat 的 16.8M/100 行是均值，受长尾任务拉动；中位 2.7M 更代表“典型任务”。两者相差 6.2 倍，预算时应同时看。
4. **维护型 vs 生成型**：SWE-bench 2.00M/任务、9.9 新增行 ≈ 20 万 tokens/行，是“读仓库修 bug”的极端值；不能直接用于从零生成 10 万行，但可作为上界提醒。
5. **分词器差异**：内容 token 密度用 Claude 5.5 / GPT o200k 测量；DeepSeek/GLM/Kimi 的 tokenizer 对代码的逐行密度没有公开一手测量，实际可能相差 ±20%–30%。
6. **留存率/返工**：SWE-chat 的 59.4%（整体）/65.0%（vibe）是代码留存；本报告按“committed lines”计 token，已包含返工消耗，但没有按模型质量调整“同样 10 万交付行需要多少重试”。便宜但留存低的模型，有效成本可能更高。
7. **订阅额度**：Kimi Code 未公开 token 额度；GLM 月额度按周额度×4.33、全高峰保守估算；5h/周限额和突发流量未建模；套餐限指定工具。
8. **价格与优惠**：限时缓存存储免费、GLM Flash 5 折系数、Kimi Batch 6 折、DeepSeek 空闲 5 折、套餐包季/包年折扣，都会改变结果；本报告主表按 2026-12-25 刊例价、常规时段、非批处理。
9. **质量未比较**：本报告只算 token/人民币，不比较代码正确率、安全性、可维护性；SWE-chat 还显示 vibe coding 安全漏洞率约 0.47/1,000 行，是 human-only 的 3.8 倍，选择时需一并考虑。
10. **行定义**：空行、注释、配置、测试、生成物是否计入“行”会显著影响每行 token；本报告按各数据源原始定义（多数含配置文件，排除生成物）。

---

## 6. 来源清单（访问日期均为 2026-12-25）

### 6.1 官方定价与规则

| 来源 | URL | 用途 |
|---|---|---|
| DeepSeek 模型 & 价格 | https://api-docs.deepseek.com/zh-cn/quick_start/pricing/ | 模型名、价格、峰/闲、缓存价、上下文 |
| DeepSeek 上下文硬盘缓存 | https://api-docs.deepseek.com/zh-cn/guides/kv_cache/ | 缓存自动开启、命中字段、尽力而为 |
| DeepSeek-V4 预览版公告 | https://api-docs.deepseek.com/zh-cn/news/news260424/ | deepseek-chat/reasoner 于 2026-07-24 停止 |
| DeepSeek V4.1-Flash-1214 公告 | https://api-docs.deepseek.com/zh-cn/news/news261214/ | 当前版本与 agent 能力 |
| GLM API 定价 | https://docs.bigmodel.cn/cn/guide/start/pricing.md | GLM 各型号单价、缓存免费 |
| GLM 模型概览 | https://docs.bigmodel.cn/cn/guide/start/model-overview.md | 上下文/最大输出 |
| GLM Coding Plan 套餐概览 | https://docs.bigmodel.cn/cn/coding-plan/overview.md | 积分、系数、限额、95–98% 缓存参考 |
| GLM Coding Plan 常见问题 | https://docs.bigmodel.cn/cn/coding-plan/faq.md | 支持模型、工具限制 |
| GLM Coding Plan 产品页 | https://www.bigmodel.cn/glm-coding | Lite/Pro/Max 价格与积分 |
| 智谱官方公众号文章 | https://mp.weixin.qq.com/s/wTPYjrZZ70VnTIfr_A_ajw | 包季 8 折、包年 7 折价格（2026-07-30） |
| Kimi 模型推理价格 | https://platform.kimi.com/docs/pricing/chat | K3/K2 价格、自动缓存、无订阅 |
| Kimi 模型列表 | https://platform.kimi.com/docs/models.md | K2.7/K2.5/K2-thinking 下线状态 |
| Kimi 上下文缓存 | https://platform.kimi.com/docs/guide/context-caching.md | TTL、缓存写入、命中 1/10 |
| Kimi K3.1 Pro 价格页 | https://www.kimi.com/resources/kimi-k3-1-pro-pricing | K3.1 Pro / Highspeed 价格与计费说明 |
| Kimi 会员收费与套餐 | https://www.kimi.com/help/membership/membership-pricing | Go/Plus/Pro/Max/Ultra 价格 |
| Kimi Code 会员权益 | https://www.kimi.com/code/docs/en/kimi-code/membership.html | Kimi Code 档位、额度规则、Extra Usage |
| Kimi 编程套餐指南 | https://www.kimi.com/resources/coding-plan | 四档价格与模型权限 |
| DeepInfer（DeepSeek 官方推理框架） | https://github.com/deepseek-ai/DeepInfer | 官方生产统计入口 |
| DeepSeek 官方知乎发布 | https://zhuanlan.zhihu.com/p/2095560295930508953 | 77K 输入 / 96% 缓存命中（直接抓取 403，经转载交叉核对） |

### 6.2 Token / 成本实证

| 来源 | URL | 用途 |
|---|---|---|
| SWE-chat（v2） | https://arxiv.org/abs/2604.20779 | 真实仓库中位/均值 tokens per 100 committed lines、留存率 |
| SWE-chat（v1，已被 v2 修订） | https://arxiv.org/abs/2604.20779v1 | 204K/100 行、$0.13/100 行的旧口径 |
| Turns, Not Lines | https://zenodo.org/records/21980218 | 输出 0.5%、18.7K tokens/行、重跑 44% 波动 |
| Claude effort levels（TokenSave） | https://zenodo.org/records/23589126 | 373/426/739/2,235 tokens/行、输出 4.7–6.9% |
| Claude Code vs Codex（TokenSave） | https://zenodo.org/records/23448343 | 216 tokens/行、缓存 65–77% |
| Token cost by programming language | https://zenodo.org/records/23446564 | 10 语言字符/行、tokens/行 |
| How Do AI Agents Spend Your Money? | https://arxiv.org/abs/2604.22750 | 2.00M/task、输入:输出 105.69:1、输入份额、缓存 95%、输出成本 19–26% |
| OpenHands Index PR #579 | https://github.com/OpenHands/openhands-index-results/pull/579 | SWE-bench 500 实例 cache 95.6%、输入:输出 113.7:1 |
| SWE-bench Verified | https://huggingface.co/datasets/princeton-nlp/SWE-bench_Verified | 500 条 patch 行数统计（新增 9.9 行） |
| SWE-bench 原论文 | https://arxiv.org/abs/2310.06770 | 数据集与任务性质参考 |

---

## 7. 附录

### 7.1 关键原文摘录

- DeepSeek：“DeepSeek API 上下文硬盘缓存技术对所有用户默认开启，用户无需修改代码即可享用。”“空闲时段价格为高峰时段价格的一半。”
- GLM：“所有套餐均支持 GLM-5.4、GLM-5.3、GLM-5.3-Flash。”“非高峰时段内，模型调用按基础积分消耗的 50% 抵扣。”
- Kimi：“Kimi API 对重复的请求前缀自动启用上下文缓存计费，缓存有效期（time-to-live，TTL）默认为 5min。”“Kimi API 开放平台提供的模型推理服务是「按量计费」模式，不提供订阅制方案。”
- SWE-chat v2：“Vibe-coded sessions consume a median of 2.7M tokens per 100 committed lines of code”；“Only 59.4% of all agent-produced code survives into user commits”；“During vibe coding sessions, users are more accepting, committing 65.0% of the lines the agent wrote.”
- Turns, Not Lines：“Output tokens account for 0.5% of consumption”；“Three identical re-runs of a single cell then differed by 44% in tokens.”
- arXiv:2604.22750：“an agentic coding task consumes 2.00M tokens, roughly 1,700× as many as a single-round reasoning task and 600× as many as a multi-round chat”；“input tokens ... outnumber output tokens by more than 100 to 1”；“cache reads are 95% of tokens”；“without cache discounts, the same Sonnet 5 runs would cost 5.5× as much ($4.09 vs. $0.74 per task).”

### 7.2 SWE-bench patch 行数统计（可复现）

数据：SWE-bench Verified test split 500 条，使用 Hugging Face datasets-server 拉取 `patch` 字段。
代码逻辑：
```python
a = sum(1 for l in patch.splitlines() if l.startswith('+') and not l.startswith('+++'))
d = sum(1 for l in patch.splitlines() if l.startswith('-') and not l.startswith('---'))
```
结果：新增行均值 9.9（中位 4，P90 24，最大 202）；删除行均值 4.4；改动行均值 14.3（中位 7）；涉及文件均值 1.2。
换算：2.00M tokens/任务 ÷ 9.9 新增行 ≈ 202,020 tokens/新增行。

### 7.3 快速换算公式

```
成本(元) = [ I*(1-h)*P_miss + I*h*P_hit + O*P_out ] / 1,000,000
I = (100000 * t) * (1 - s)
O = (100000 * t) * s
```

### 7.4 价格日期与汇率

- 所有人民币价格为 2026-12-25 官方页面刊例价，不含税；未使用汇率换算。
- 价格可能随时调整；DeepSeek 的峰/闲时段、GLM 的套餐/限时优惠、Kimi 的模型下线计划都以官方最新页面为准。
