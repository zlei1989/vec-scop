# MaaS 模型日志解析报告（五步研发等级演示用）

> **页面口径补记（2026-12-26，去重页已重写）：** 模型每次调用都会把该会话此前的全部消息重新放进请求；同一会话的第 3 次调用已经包含第 1、2 次的请求与响应。本文关于“三个目录各只有最后一次调用、早期请求文件缺失”的文件事实仍成立，但不能推出“没有重叠”或“前面的调用不必去重”。当前页面每个会话只读最后一次调用的 `maas-in` / `maas-out` 两份；最后请求里的 346 条历史 assistant 输出已属此前调用（至少 347 次调用），只处理一次。524,164 prompt tokens 中 523,904 命中前缀缓存（99.95%）。页面不虚构早期请求文件。

- 分析日期：2026-12-26
- 范围：三个给定目录（只读），未修改任何日志，未写应用代码。
- 证据约定：`msgN` = `user-in.log` 的 `messages` 数组 **0-based** 下标；`itemN` = `maas-in.log` 的 `input` 数组下标；`hooks/1|2` = 余额查询 / 用量上报两个 Hook；数值中“字符”是解码后的字符串长度，“字节”是文件或 body 的 UTF-8 字节数，`KiB` 按 1024。
- 结论先说：**这三个目录是“单次模型请求的请求日志快照”，不是完整会话目录。** 每个目录只有 1 次逻辑模型调用；会话的早期调用请求没有包含在这三个目录里，但可以从消息历史中看到它们留下的 assistant 消息（wwERVJ5t 至少 346 条，即至少 347 次调用的下界）。模型请求本身携带累计上下文，所以最后请求已经包含此前调用；文件层没有早期请求可删，不等于没有重叠，当前页面按每会话只读最后一次调用（见上方补记）。文件内部仍做响应元数据回显清理、注入型 user 消息与逐字重复工具回执的去噪；页面取数只读 `maas-in` / `maas-out`，user 腿不参与。

---

## 0. 结论速览

| 项 | MsYU5AOO（zhaohongyang1） | wwERVJ5t（zhanglei1120） | DbPzOGje（zhouyang429） |
|---|---|---|---|
| 目录性质 | 最终请求 trace，1 次模型调用 | 最终请求 trace，1 次模型调用 | 会话标题生成侧调用，1 次模型调用 |
| 目录内模型请求 | 1（user-in/maas-in 两条腿） | 1（两条腿） | 1（两条腿） |
| attempt | 1（无 `attempts/`） | 1（无 `attempts/`） | 1（无 `attempts/`） |
| 对话长度 | 3 个用户轮次 / 38 条消息 | 4 个人类输入 / 27 条 user-role / 775 条消息 | 1 条 user 消息 |
| 请求工具调用 | 19 | 401 | 0 |
| 工具定义数 | 34（实际用到 11） | 37（实际用到 11） | 0 |
| 会话 ID | `ext.sessionId`，稳定 | 无（只推断到请求 trace） | `ext.sessionId`，但只是标题生成侧调用 |
| 仓库 / 分支 | react19-demo / 未知 | llm_gateway、llm_gateway_control_plane / 均 main | 无 / 无 |
| 对话中可推算的调用次数 | ≥16（15 条历史 assistant + 本次） | ≥347（346 条历史 assistant + 本次） | 1（主会话请求不在样本中） |
| 最终回答 | 365 字符 | 1,933 字符 | 标题 6 字符 |
| 适合做主线？ | **建议主线**（用户点名、体量可控） | 建议做重载对照/标签补充 | 不建议；是标题生成，不是研发会话 |

三处必须先修正的认知：

1. **每个目录不是“一个会话的所有请求”。** 目录名是网关请求 trace ID。三个目录都只有一个模型请求；对话的早期请求未被收进来。证据：`maas-in` 头 `x-exchange-attempt: 1`；无 `attempts/` 子目录；`user-in` 的 `messages` 是累计历史；wwERVJ5t 含 346 条更早的 assistant 消息。
2. **wwERVJ5t 没有“2 个 POST”。** `maas-in.log` 只有第 1 行一个真实 `POST http://ai-api.jdcloud.com/v1/chat/completions`；body 里另有 87 处字面量 `POST `，来自历史消息里的代码/测试/文档（如 `POST /api/stat/query-exchange-log`）。user-in 的 body 也有同样 87 处。这些都位于历史消息的代码/测试/文档/工具输出里（如日志格式说明、接口路径、测试夹具），不是第二个请求。
3. **“去掉前几轮重复、保留最长最完整”在这三份样本里已经由导出完成。** 目录内只有最终/最长快照；没有早期请求目录可供删除。页面第 1 步应改成“保留最终累计快照 + 同一调用双路去重”，或者补齐早期请求日志后再演示跨请求去重。不要用“27 轮请求”这类未在文件中出现的表述。

---

## 1. 文件格式、请求、模型与 ID

### 1.1 文件清单与大小（字节）

| 目录 | maas-in | maas-out | user-in | user-out | hooks 合计 | 目录合计 |
|---|---:|---:|---:|---:|---:|---:|
| MsYU5AOO | 148,321 | 121,504 | 148,244 | 4,245 | 4,162 | 426,476 |
| wwERVJ5t | 1,999,858 | 143,748 | 2,000,150 | 125,610 | 4,162 | 4,273,528 |
| DbPzOGje | 1,336 | 7,980 | 1,755 | 2,449 | 4,127 | 17,647 |

每目录 8 个文件：4 个主文件 + `hooks/1`（query-token-balance）和 `hooks/2`（token-usage）各 in/out。

### 1.2 HTTP 头 / 体

- 主日志是 **HTTP 头块 + 空行 + 单行 JSON（或 SSE）**。`user-in.log` 第 1 行是请求行，`maas-in.log` 第 1 行是请求行；头块后的空行之后只有一行 body。解析方不能按“行 = 一条消息”读。
- `user-in`：`POST /v1/chat/completions HTTP/1.1`（网关入口 host `pre-jw-llmg.jd.com`，三个样本同）。
- `maas-in`：
  - MsYU5AOO / DbPzOGje：`POST http://ai-api.jdcloud.com/v1/responses HTTP/1.1`
  - wwERVJ5t：`POST http://ai-api.jdcloud.com/v1/chat/completions HTTP/1.1`
- `maas-in` 头里有 `erp`、`trace-id`、`x-exchange-attempt: 1`，`authorization` 在样本中**已被打码**。
- `user-in` 头里有 `authorization`（已打码）、`host`，JingleAI 的 `ext` 在 body 里而不是头里。
- 全部 6 个响应文件（3 个目录 × user-out / maas-out）都是 **SSE**：
  - `user-out` 全部是 Chat Completions 风格 `data: {...}\n\n`，最后 `data: [DONE]`。
  - `maas-out`：MsYU5AOO / DbPzOGje 是 Responses API 风格 `event: ...` + `data: ...`，以 `response.completed` 结束；wwERVJ5t 是 Chat Completions 风格 `data:` + `[DONE]`。
  - 头中 `content-type: text/event-stream`（`maas-out` 带 `; charset=utf-8`）。
  - 所有主响应 HTTP 都 200，没有整包 JSON 响应；hooks 是整包 JSON。
- 文件中的 hooks 响应头带 `content-encoding: gzip` 但 body 可直接读 JSON，说明这三份是**解压/导出的分析副本**，不是生产根目录的 `.gz` 原文件。生产格式（对话内 wwERVJ5t 的文档）还包含 `.gz`、`attempts/{n}/`、`web-tool/{k}/`；这三个目录都没有。
- `content-length` 与 body 字节数吻合（例如 MsYU user-in content-length 147,604，body 147,604）。

### 1.3 请求 JSON 结构

**Chat Completions 风格**（三个 `user-in`，以及 wwERVJ5t 的 `maas-in`）：

```jsonc
{
  "model": "auto | deepseek-v4.1-flash",
  "messages": [
    { "role": "system", "content": "..." },
    { "role": "user", "content": "..." },              // JingleAI 也有分段数组
    { "role": "assistant", "content": null,
      "reasoning_content": "...",                     // 部分 assistant 消息有
      "tool_calls": [{ "id": "call_...", "type": "function",
        "function": { "name": "read", "arguments": "{\"file_path\":\"...\"}" } }] },
    { "role": "tool", "tool_call_id": "call_...", "content": "..." }
  ],
  "stream": true,
  "stream_options": { "include_usage": true },
  "max_completion_tokens": 384000,
  "tools": [ /* Chat 风格 function schema */ ],
  "reasoning_effort": "max",                          // 仅 wwERVJ5t
  "store": false,                                     // 仅 wwERVJ5t
  "ext": { "trace_id": "...", "pin": "<ERP>",         // 仅 JingleAI user-in
           "app_name": "JingleAI", "app_version": "...", "sessionId": "..." }
}
```

**Responses 风格**（MsYU5AOO / DbPzOGje 的 `maas-in`）：

```jsonc
{
  "model": "jd/deepseek-v4.1-flash-1214",
  "stream": true,
  "tools": [ /* 34 个 */ ],
  "max_output_tokens": 384000,                        // DbPz 为 16384
  "reasoning": { "effort": "high" },
  "instructions": "<原系统提示 + 132 字身份规则>",
  "input": [
    { "type": "message", "role": "user",
      "content": [{ "type": "input_text", "text": "..." }] },
    { "type": "message", "role": "assistant",
      "content": [{ "type": "output_text", "text": "..." }] },
    { "type": "reasoning", "content": [{ "type": "reasoning_text", "text": "..." }],
      "summary": [] },
    { "type": "function_call", "name": "read", "call_id": "call_...",
      "arguments": "{\"path\":\"...\"}" },
    { "type": "function_call_output", "call_id": "call_...", "output": "..." }
  ]
}
```

- 系统提示不再以 `messages[0]` 出现，而是 `instructions`；工具调用/结果从 assistant/tool 消息拆成独立的 `function_call` / `function_call_output`。
- **注意字段差异**：JingleAI 的 `read/write` 用 `path`，DSH 的 `read/write` 用 `file_path`；`apply_patch` 用 `input` 中的 `*** Update File:`；部分旧接口用 `arguments` 字符串。规则提取必须同时接受这些键。
- `tools` 定义在两个方向腿中数量相同：MsYU 34、ww 37、DbPz 0；但每个会话实际只用到 11 种工具。

### 1.4 每个目录到底有几个请求

| 计数口径 | MsYU5AOO | wwERVJ5t | DbPzOGje |
|---|---:|---:|---:|
| 逻辑模型调用 | 1 | 1 | 1（标题生成） |
| 网关请求 trace | 1 | 1 | 1 |
| 请求腿（user-in / maas-in） | 2 | 2 | 2 |
| 响应腿（user-out / maas-out） | 2 | 2 | 2 |
| 主报文 HTTP 200 响应 | 2 | 2 | 2 |
| Hook 请求 | 2 | 2 | 2 |
| 上游 attempt | 1 | 1 | 1 |
| 目录内真实模型请求记录 | 1 | 1 | 1 |
| 对话中可推算的累计调用（下界） | ≥16 | ≥347 | 1（本目录）；主会话未知 |
| 目录内实际 `POST` 请求行 | 2（user-in、maas-in）+2 hooks | 2+2 | 2+2 |
| body 内字面量 `POST ` 出现 | 0 | 87（user-in、maas-in 各） | 0 |

- “≥16 / ≥347”是按 **历史 assistant 消息条数 + 本次调用** 的下界：每条 assistant 消息都对应一次更早的模型响应，前置系统/工具定义会在每次调用中重新发送。实际可能更多（重试、被截断的更早上下文不存在）。**这种跨请求重复只能推测，无法用这三份文件量化字节数。**
- `hooks/2` 的 `stepCount` 分别为 3 / 27 / 1，恰好等于各请求 `role=user` 消息的条数（含 ww 的 23 条注入消息）。它不是会话中可见的模型步数：ww 的时间提醒里出现过 `turn 1, step 209`、`turn 2, step 52`、`turn 3, step 22`。**不要把 `stepCount` 当成“轮次/模型步数”展示；`toolCallCount` 全为 0，也与实际 19/401 个工具调用不符。**

### 1.5 模型、时间、工具数

| 目录 | 请求时间（`x-exchange-request-time`，+08） | 上游时间戳（date，UTC） | user-in 模型 | maas-in 模型 | 响应的 model | max tokens | reasoning | tools |
|---|---|---|---|---:|---:|---:|---:|
| MsYU5AOO | 2026-12-25 11:35:57 | 03:35:57 | auto | jd/deepseek-v4.1-flash-1214 | DeepSeek-V4.1-Flash-1214 | 384k | high | 34 |
| wwERVJ5t | 2026-12-25 10:28:23 | 02:28:25 | deepseek-v4.1-flash | DeepSeek-V4.1-Flash-a | deepseek-v4-1-flash-261017 | 384k | max | 37 |
| DbPzOGje | 2026-12-25 11:27:04 | 03:27:04 | auto | jd/deepseek-v4.1-flash-1214 | DeepSeek-V4.1-Flash-1214 | 128 completion / 16k output | high | 0 |

- 两个 JingleAI 请求都被网关从 Chat Completions 转成 Responses API 发往上游；wwERVJ5t 的 DSH 请求保持 Chat Completions。
- JingleAI 的 `user-in` 有 `ext.app_version`（MsYU 2026.12.24-alpha.1-dev；DbPz 2026.12.22-alpha.2-dev）；ww 的 user-agent 是 `deepseek-harness/0.3.0-rc.5`。
- DbPz 的 user-in 有 `chat_template_kwargs.enable_thinking=false`，但 `text/event-stream` 输出里仍有 50 个 reasoning token 和 161 字符 reasoning；不要把“关思考”当事实，以响应 usage 为准。

### 1.6 请求/响应标识与稳定性

| 标识 | 出现位置 | MsYU5AOO | wwERVJ5t | DbPzOGje | 稳定性 |
|---|---|---|---|---|---|
| 目录 trace（网关 requestId） | 目录名、`maas-in.trace-id`、`user-out.x-request-id`、hook `x-request-id` | `MsYU5AOO_<uuid>` | `wwERVJ5t_<uuid>` | `DbPzOGje_<uuid>` | 每个请求 1 个；**可稳定标识请求，不可当作会话** |
| 前端/客户端 trace | `user-in.ext.trace_id` | 另一 UUID | 无 ext | 另一 UUID | 只在 JingleAI 有；与目录 trace 不同 |
| 会话/对话 ID | `user-in.ext.sessionId`、hook `x-session-id` | `conv-1798169562329-…` | **无** | `<UUID>` | JingleAI 稳定；DSH 取不到 |
| 上游请求 ID | `maas-out.request-id`、`x-maas-request-id`、hook `providerTraceId` | 有 | 有 | 有 | 稳定标识上游调用 |
| 上游身份 | `erp` 头、hook `providerUserId` | zhaohongyang1 | zhanglei1120 | zhouyang429 | 稳定 |
| 个人 pin | `user-in.ext.pin` | zhaohongyang1 | 无 | zhouyang429 | JingleAI 稳定 |
| 项目/仓库 | 系统提示 `<environment>`、user 上下文、文件路径 | 有 | 有 | 无 | 文本推断，不是结构化字段 |
| 分支 | git 命令输出 | 无 | main / main | 无 | 推断，且只有 ww 有 |
| attempt | `maas-in.x-exchange-attempt` | 1 | 1 | 1 | 明确是尝试序号；本批全为 1 |

- **会话前缀与 session/conversation id 没有任何可见关系。** 目录的前缀（`MsYU5AOO`、`wwERVJ5t`、`DbPzOGje`）与后缀 UUID 是网关请求 trace 的组成部分；`ext.sessionId` 是另一个命名空间（`conv-<13位毫秒时间>-<随机>` 或 UUID）。`user-in.ext.trace_id` 也不是目录 trace。不要把三者混用。
- MsYU 的 conversation ID 内嵌的时间是 2026-12-25 11:32:42（+08），比请求时间 11:35:57 早约 3 分 15 秒；这不是请求时间，但可作为会话创建时间的线索。
- 网关文档（出现在 ww 的工具输出中）说明：如果客户端通过 `x-claude-code-session-id` 提供 requestId，网关可以复用它作为 traceId，从而让同一会话的多个请求共享同一个 trace。**这三份样本的头里没有这个头**；ww 的 DSH 客户端不在请求里发送任何会话 ID，所以不能依赖目录 trace 来跨请求分组。
- 能稳定取到的：ERP（maas-in 头；JingleAI 还有 ext.pin）、请求时间、模型、attempt、工具定义、调用/结果、上游 request id。取不到/只能推断的：非 JingleAI 会话的 conversation id、分支（只有 ww 通过 git 输出推断出 main）、结构化仓库字段。

---

## 2. 消息序列、重复与“去重后”数字

### 2.1 消息构成

**MsYU5AOO（user-in，38 条）**

| 角色 | 条数 | 内容字符 | reasoning 字符 | 工具调用 / 结果 |
|---|---:|---:|---:|---:|
| system | 1 | 15,954 | 0 | 0 |
| user | 3 | 10,234（注入上下文 10,179；人类原文 54；分段连接换行 1） | 0 | 0 |
| assistant | 15（6 条有文本，14 条有 reasoning，13 条带 tool_calls） | 910 | 9,921 | 19 个调用 / 7,916 字符参数 |
| tool | 19 | 33,334 | 0 | 19 个结果 |
| 合计 | **38** | **61,023** | **9,921** | **19 / 19** |

同一请求的 `maas-in` 是 61 个 input items：`message` 9（3 个 user + 6 个 assistant 文本）、`reasoning` 14、`function_call` 19、`function_call_output` 19。逐项 hash 核对结果：3 个 user 文本、6 个 assistant 文本、14 个 reasoning、19 个工具名+参数、19 个结果**全部相同**；`instructions` 比 user-in 的 system 长 132 字符（只是追加身份规则）。

**wwERVJ5t（user-in / maas-in 均为 775 条）**

| 角色 | 条数 | 内容字符 | reasoning 字符 | 工具调用 / 结果 |
|---|---:|---:|---:|---:|
| system | 1 | 9,106（maas 为 9,253，追加 147 字规则） | 0 | 0 |
| user | 27（人类 4；注入 23） | 19,071（人类 143；注入 18,928） | 0 | 0 |
| assistant | 346（7 条有文本，268 条有 reasoning，344 条带 tool_calls） | 7,185 | 528,025 | 401 个调用 / 292,571 字符参数 |
| tool | 401 | 692,878 | 0 | 401 个结果 |
| 合计 | **775** | — | — | **401 / 401** |

**DbPzOGje**

- user-in：1 条 user（281 字符，标题生成提示词）；无 system，无 assistant/tool。
- maas-in：`instructions` 1 条 131 字符身份规则 + `input` 1 条 user；无 tools。
- 响应是标题 `桌面回归测试`（6 字符）；reasoning 161 字符；usage 216/54/50。这**不是研发会话**，是“对话列表标题生成器”的侧调用。它的 `ext.sessionId` 很可能指向某个主对话，但主对话请求不在本次样本中；这一点只能标 unknown。

### 2.2 系统提示 / 工具定义 / 历史轮次在哪里重复

**目录内真实请求层（user-in / maas-in）**

| 维度 | MsYU5AOO | wwERVJ5t | DbPzOGje |
|---|---|---|---|
| 系统提示 | user-in 1 份（15,954）；maas-in 1 份（16,086，含身份规则） | user-in 1 份（9,106）；maas-in 1 份（9,253，含身份规则） | 无 user-in 系统；maas-in 1 份身份规则（131） |
| 工具定义 | user-in 34；maas-in 34 | user-in 37；maas-in 37 | 无 |
| 历史消息 | user-in 38 条；maas-in 61 items | user-in 775 条；maas-in 775 条 | user-in 1 条；maas-in 1 条 |

- `maas-in` 是否包含 `user-in` 的全部消息：**是（内容等价），并且多了身份规则**。MsYU 61 items 与 38 条逐项对照后内容相同；ww 的 775 条逐条 hash 仅 system 不同；DbPz 的 1 条相同。**没有第二个模型请求**；称为“请求 1 / 请求 2”会误导。它们是同一个调用的两个方向腿。
- **没有更早请求快照，所以样本中没有可在文件层删除的“前几轮重复请求”。** 历史是单份累计数组；`messages` 中的早期轮次不是第二份重复文件，而是保持上下文所必需的。ww 中“27 条 user 角色消息”也不是 27 个人类轮次。
- **只在响应层发现额外回显（JingleAI 的 Responses 输出）**：
  - MsYU 的 `maas-out` body 92,655 字符，最终答案只有 365 字符；其中 `instructions` 在 `response.created`、`response.in_progress`、`response.completed` 各出现 1 次（3×16,086 字符），`response.completed` 还回显 34 个 tool schema（37,356 字符）。粗略约 85,614/92,655 字符是系统提示/工具定义回显。
  - DbPz 的 `maas-out` 同样把 131 字身份规则回显 3 次；无工具回显。
  - ww 的 `maas-out` 是 Chat Completions 风格，**不回显** instructions/tools。
  - 最终答案在 `user-out` 和 `maas-out` 各 1 份；MsYU 365 字符，ww 1,933 字符，DbPz 6 字符。MsYU `maas-out` 121,504 字节 vs `user-out` 4,245 字节，差的就是回显与事件元数据。
  - 如果页面只展示“精简代表结构”，应从 `user-out` 取答案，剥离 `maas-out` 的 `instructions` / `tools`；或在 UI 中折叠为“系统提示(15,954 字) / 工具定义(34 项) / 答案(365 字)”。

- 按每个样本的 4 个主报文统计的重复出现次数：
  - MsYU：系统提示 **5 次**（user-in 1 + maas-in 1 + maas-out 3；其中 maas 版本多身份规则）、工具定义 **3 次**、最终答案 **2 次**、历史消息 **2 次**。
  - ww：系统提示 **2 次**、工具定义 **2 次**、最终答案 **2 次**、历史消息 **2 次**。
  - DbPz：身份规则 **4 次**（maas-in 1 + maas-out 3）、最终答案 **2 次**、标题提示词 **2 次**（user-in + maas-in）。

### 2.3 人类输入与注入消息（wwERVJ5t 用）

27 条 `role=user` 的分类：

| 类别 | 条数 | 字符 | 说明 |
|---|---:|---:|---|
| 人类原文 | **4** | **143** | msg2、msg483、msg628、msg694 |
| 系统提醒（system-reminder） | 17 | 15,077 | 其中时间提醒 10、会话上下文更新 4、技能目录 1、工作区指令 1、plan mode inactive 1 |
| 后台任务完成通知 | 4 | 3,700 | msg319、411、556、772 |
| 计划模式提示 | 1 | 44 | msg1 “The user switched this session to plan mode.” |
| 审批策略变更通知 | 1 | 107 | msg345 |
| 合计 | 27 | 19,071 | 人类只占 0.75% |

四个人类原文（短引）：

1. msg2：“联合项目 llm_gateway_control_plane 一起开发，在`钩子错误详情`增加`原文`+`下载`按钮。方便我回去日志进行排查问题。”
2. msg483：“重试”
3. msg628：“llm_gateway_control_plane 项目没有改”
4. msg694：“把`原文`和`下载`移动到表格里的`操作`列，和其它类似页面的交互保持一致”

另外，还有 **不是 role=user、但应归入人类决策/反馈** 的三类工具结果：

- msg136 的 `ask_user_question` → msg137 返回：`raw_source` 自定义回答“和其它`原文`一致，写进 logDir 并压缩”；`placement` 选择“放在「钩子错误详情」抽屉内”。
- msg200 的 `exit_plan_mode` → msg201 返回：“Plan approved — plan mode exited; carry out the plan starting with your next step.”（人批准了计划）。
- msg678 的 `ask_user_question` → msg679 返回：`which_target` 自定义回答“页面上没有找到下载和原文按钮”。

因此 ww 的“人类介入事件”不是 4 条，而是 **4 条人类消息 + 2 次澄清回答 + 1 次计划批准**，共 7 个可标注事件。若第 4 步只扫 `role=user`，会漏掉最关键的澄清与验收信号。

**逐字重复**：ww 的 775 条消息中 exact duplicate 组 20 组、涉及 70 条消息、多出 50 条副本、共 7,151 字符；主要是 `Success. Updated the following files: ...` 这类写入回执，以及一遍 npm 警告。重复工具调用（同工具同参数）为 0。除这些外，系统提醒是“结构相似但内容不同”，不是逐字重复。

### 2.4 定义：“去掉前几轮重复、保留最长最完整”

建议分成两个独立规则，避免把“去重”和“去噪”混在一个口径里：

**规则 A（请求快照层，真正的去重）**

1. 按“会话/逻辑请求”分组；本样本只有 1 个逻辑调用，没有早期快照，所以无需也无法做跨请求去重。
2. 同一逻辑请求的 user-in / maas-in 是两层请求腿；选一条用于语义抽取。若必须符合“最长”：按 body 字节取较大者：
   - MsYU：maas-in 61 items / 148,066 B（比 user-in 的 38 条 / 147,604 B 长 462 B）。语义内容等价。
   - ww：maas-in 775 条 / 1,999,597 B（比 user-in 775 条 / 1,999,447 B 长 150 B）。
   - DbPz：user-in 1 条 / 1,117 B（比 maas-in 1,083 B 长 34 B）。
   - 合计：保留 2,148,780 B；删除 2,148,134 B 的重复/另一条腿 body。**注意：这不是“前几轮”去重，而是同一次调用的双路记录去重。**
3. 响应层：以 `user-out` 作为干净答案；需要模型侧元数据时再读 `maas-out`，但剥离 instructions/tools 回显。MsYU 4 个主文件合计 422,314 B，里面最终答案只有 365 字符；ww 4 个主文件合计 4,269,366 B，里面大部分是历史/工具输出，不能只看答案比例就当成噪声。
4. 早期请求的重复：只能按“每个会话保留最后一条请求快照”的原则处理；本样本没有早期快照。若以后有，**保留时间最后/消息最全的一条，丢弃被它前缀覆盖的早期快照**；同时不要按 attempt 序号把同一请求的多个尝试都计入证据。

**规则 B（页面展示层，去噪不是去重）**

- 从 `role=user` 中排除：`<system-reminder>`、plan-mode 通知、审批策略变更、后台任务通知；同时从 JingleAI 的 user content 分段中拆出 10,179 字符的“参考上下文/延迟工具清单”，只保留真正的本轮请求。MsYU 的人类原文只有 54 字符（10+16+28），ww 是 143 字符。
- 不要把 `stepCount`、`toolCallCount` 当摘要统计；它们与可见事实冲突。
- 对 MsYU，若要展示 `maas-out`，折叠 `instructions`/`tools` 回显；对 JingleAI，`user-out` 比 `maas-out` 干净得多。 

**去重/去噪后规模（可复核）**

| 处理 | MsYU5AOO | wwERVJ5t | DbPzOGje |
|---|---:|---:|---:|
| 原始 user-in 消息数 | 38 | 775 | 1 |
| 原始请求腿 body 字节 | 147,604（user）/148,066（maas） | 1,999,447 / 1,999,597 | 1,117 / 1,083 |
| 保留一条请求腿（最长规则） | 61 items / 148,066 B | 775 条 / 1,999,597 B | 1 条 / 1,117 B |
| 去掉注入型 user 消息后 | 38 条（无注入型独立消息；需裁 user msg24 的上下文段） | **752 条** / 1,977,085 B | 1 条 / 1,117 B |
| 注入型 user 消息 | 0（但有 1 个 10,179 字上下文段） | **23 条 / 18,928 字符** | 0 |
| 再去掉 reasoning_content 后 | 136,023 B（裁上下文后 123,141 B） | 1,405,198 B | 1,117 B |
| 裁掉 MsYU 的上下文段 | **38 条 / 134,722 B**（user 原文 54 字符） | — | — |
| 去人肉/工具后事件序列 | 29 个事件（3 人类 + 19 工具 + 7 助手文本含最终答案） | 401 个工具调用仍需展开，不适合直接铺时间轴 | 0 个工具事件 |

- **ww 775 → 752 条**只移除了 23 条注入型 user 消息；移除后 compact JSON 为 1,977,085 B（1,930.7 KiB），再移除 528,025 字符 reasoning_content 后为 1,405,198 B（1,372.3 KiB）。这些是“去噪/压缩”，不是“请求去重”。 
- ww 还有 346 条更早 assistant 消息、401 个工具结果；**早期请求的字节数无法从样本得出**。如果必须在动画里讲“重复轮次”，请标成“346 条历史 assistant 消息（推算 ≥347 次调用）”，不要标“346 轮重复请求的字节数”。 
- 缓存证据与历史重放一致：ww 最终调用 prompt 524,164 tokens，其中 cache_read 523,904（99.95%，非缓存仅 260）；MsYU 37,657 中 36,608 缓存（97.21%，非缓存 1,049）。这说明大量“前文重发”实际走缓存；不要把它当文件里的重复字节。

### 2.5 最终回答（从 user-out 提取）

| 目录 | 字符 | 关键内容 |
|---|---:|---|
| MsYU5AOO | 365 | “示例已在右侧运行预览中打开，标注按钮已出现……”；交付 `preview-demo/visual-clarify-demo.html`，茶室经营看板三方案对比示例 |
| wwERVJ5t | 1,933 | “已按要求把「原文」「下载」移到表格操作列……”；说明并行会话覆盖、测试、文档 |
| DbPzOGje | 6 | “桌面回归测试” |

- ww/ MsYU 的 `maas-out` 中答案与 `user-out` 一致；`maas-out` 只是多了 SSE 事件元数据（和 JingleAI 的 instructions/tools 回显）。
- ww 的 `user-out` 还带 2,401 字符 reasoning_content（在 chunk 里），MsYU 的 user-out 没有 reasoning 文本（用量中 1 个 reasoning token），DbPz 有 161 字符 reasoning。

---

## 3. 人类消息、语义标签、工具调用与动作

### 3.1 MsYU5AOO（zhaohongyang1，react19-demo）

**人类请求（3 条）**

1. msg1（10 字符）：“有没有视觉澄清的工具” → 能力探索/需求澄清。
2. msg18（16 字符）：“用 A2UI 的 pick 场景” → 方案选择/方向确认（采纳了上一轮助手推荐）。
3. msg24 第 2 个 content part（28 字符）：“open_runtime_preview 这个出一个示例” → 目标设定/示例交付。第 1 个 part 是 10,179 字符的参考上下文（环境、项目、MCP 延迟工具清单），不是人类原话；其中“本轮用户请求”标签后没有具体请求，真正请求在第二个 part。**按 `role=user` 整段去量文本会把它算成 10,208 字符的“人类输入”，需裁掉。**
   - 若预置向量标签必须包含“方向转向/反馈”，MsYU 没有；它只有需求澄清→方案选择→目标设定/交付。A2UI pick 发出后（msg21）没有用户选择记录，不能把 msg24 当成 pick 答案；这里标 unknown。

**工具调用（19 个，全部列出）**

| 顺序 | msg | 工具 | 关键参数 | 建议标签 |
|---:|---:|---|---|---|
| 1 | 2 | tool_search | query=`vision_specialized` | 查找工具 |
| 2 | 2 | skill_query | action=search_skills, keyword=视觉 | 查找技能 |
| 3 | 2 | skill_query | action=search_skills, keyword=澄清 | 查找技能 |
| 4 | 6 | grep | pattern=澄清, path=skill-runtime 目录 | 检索文本 |
| 5 | 6 | tool_search | query=`a2ui_list_capabilities` | 查找工具 |
| 6 | 9 | a2ui_list_capabilities | {} | 查询 A2UI 能力 |
| 7 | 9 | read | path=…/skill-runtime/.../workbench-host-api/SKILL.md | 读文件 |
| 8 | 12 | conversation_history | query=视觉澄清 | 查会话历史 |
| 9 | 12 | skill_query | keyword=clarify | 查找技能 |
| 10 | 15 | grep | pattern=视觉澄清\|视觉化澄清\|clarif | 检索文本 |
| 11 | 19 | a2ui_get_dto_schema | scene=pick | 查询界面 Schema |
| 12 | 21 | a2ui_render | scene=pick, title=视觉澄清，4 个方向选项 | 渲染界面 |
| 13 | 25 | tool_search | query=`open_runtime_preview` | 查找工具 |
| 14 | 27 | ls | path=react19-demo | 列目录 |
| 15 | 29 | read | path=react19-demo/package.json | 读文件 |
| 16 | 29 | read | path=react19-demo/index.html | 读文件 |
| 17 | 32 | ls | path=react19-demo/dist | 列目录 |
| 18 | 34 | write | path=preview-demo/visual-clarify-demo.html（内容 5,649 字符 HTML） | 写文件 |
| 19 | 36 | open_runtime_preview | path=…/visual-clarify-demo.html, targetStack=html, title=视觉澄清示例 · 茶室经营看板改版方向 | 打开预览 |

- 工具分布：查找工具/技能 6、读/检索/列目录 7（read 3 + grep 2 + ls 2）、查询能力/Schema 2、渲染界面 1、写文件 1、查历史 1、打开预览 1。**没有 bash，没有测试，没有执行指令**；若要演示“执行指令”标签，必须引入 ww 或另取样本。
- 动作叙事：查工具/技能 → 找到 A2UI pick 能力 → 渲染一张“视觉澄清”选择卡 → 用户要求给 open_runtime_preview 做示例 → 读取 react19-demo → 写独立 HTML “茶室经营看板改版方向”三方案 → 打开运行预览并标注 → 回答“示例已在右侧运行预览中打开”。 
- 结果：write 成功；open_runtime_preview 返回 `ok:true`、tabId、浏览器预览 URL（URL 含本地路径，需脱敏）；A2UI render 返回 `precise`、surfaceId。没有测试/验收工具，最后的“成功”是预览打开，不是自动化验证。
- 分支：未知。工作目录在系统提示 `<environment>` 与 msg24 上下文中给出；`package.json` 的 name 为 `react19-demo`。没有执行任何 git 命令。

### 3.2 wwERVJ5t（zhanglei1120，llm_gateway / llm_gateway_control_plane）

**人类消息 + 人类决策**

| 事件 | msg | 文本/回答 | 建议语义标签 |
|---|---:|---|---|
| 人类消息 | 2 | “联合项目 llm_gateway_control_plane 一起开发，在`钩子错误详情`增加`原文`+`下载`按钮。方便我回去日志进行排查问题。” | 目标设定/任务目标（双仓库、功能、目的都明确） |
| 人类消息 | 483 | “重试” | 过程反馈/重试 |
| 人类消息 | 628 | “llm_gateway_control_plane 项目没有改” | 验收反馈/质疑（后续证实是旧 clone/线上构建问题） |
| 人类消息 | 694 | “把`原文`和`下载`移动到表格里的`操作`列，和其它类似页面的交互保持一致” | 方向转向/需求变更 |
| 人类回答 | 137（tool ask_user_question 结果） | “和其它`原文`一致，写进 logDir 并压缩”；“放在「钩子错误详情」抽屉内” | 需求澄清（数据源、落盘形式、按钮位置） |
| 人类回答 | 201（tool exit_plan_mode 结果） | “Plan approved” | 计划批准/方案确认 |
| 人类回答 | 679（tool ask_user_question 结果） | “页面上没有找到下载和原文按钮” | 验收反馈/复现问题 |

**工具调用（401 个，按工具名）**

| 工具 | 次数 | 关键参数/用途 |
|---|---:|---|
| bash | 286 | 读/查文件、跑测试、git、curl 线上 JS、python 改文档 |
| apply_patch | 78 | 30 个不同文件路径；集中在两个仓库的代码/测试/文档 |
| read | 18 | 11 个不同文件（含 hook-error-detail-drawer.vue、ExchangeLogQueryServiceImpl.java 等） |
| grep | 5 | “钩子错误详情”“原文”“下载”等，对两个仓库 |
| todo_write | 4 | 计划/任务列表 |
| job_output | 4 | 读取后台测试/构建输出 |
| ask_user_question | 2 | 见上：原文口径/位置；用户到底看的是哪一处 |
| exit_plan_mode | 1 | 提交“钩子错误详情新增原文+下载”的实施计划 |
| job_list | 1 | 后台任务 |
| write | 1 | `ExchangeLogCatalog.java` |
| list_agents | 1 | 查看子代理 |
| 合计 | **401** | 调用与 tool 结果 401:401 配对 |

bash 细分（按命令首项规则，约数）：文件/环境查看 199、验证/构建/测试 36、版本控制查询 35、python 脚本改写文档 10、HTTP 抓取 5、其他 1。项目目录内读写：**41 个不同文件路径被写入/改动（apply_patch 30 个 + write 1 个 + bash 脚本改文档 10 个）**，11 个文件被 read（共 18 次）。代码/测试/文档的范围包括：
- 网关：`lib/exchange-log.js`、`lib/logging.js`、`test/exchange-log.test.js`、README、docs；
- 控制面：`ExchangeLogQueryServiceImpl.java`、`DwdHookErrorRepository.java`、多个后端 DTO/测试、前端 `hook-error-log.vue`、`hook-error-detail-drawer.vue`、`exchange-log-drawer.vue` 及其单测、ADR 0021/0029、GLOSSARY、stat-api 文档。

**动作叙事**：

1. msg2 进入 plan mode；阅读两个仓库；msg136 问用户“原文”指什么以及按钮放哪；msg137 得到“写进 logDir 并压缩 / 放详情抽屉”。
2. msg200 提交计划，msg201 人批准。
3. 跨两个仓库实现（网关 hook 原文写入 + 控制面回查/抽屉/下载），期间跑 node/mvn/vitest/vue-tsc/eslint/prettier，多次后台任务；最终 msg627 汇报完成。
4. 用户 msg628 说“项目没有改”；agent 查 git（main、17cfd0b9、HEAD bc7b5f26、origin/main、clone2 停在 08dd8c4、worktree token-quota/production-test），问用户看到哪里；用户 msg679 说“页面上没有找到按钮”；agent curl 线上 standalone 和微前端 JS，确认按钮其实已在线上（但在详情抽屉底部）。
5. 用户 msg694 要求移到列表操作列；agent 修改、补测、改文档，最后交付（最终答案在 user-out，1,933 字符）。

**验证/工具标签**：执行指令（bash）很多；读文件（read）18；写文件（apply_patch/write）79；检索（grep）5；向用户澄清 2；计划/审批 5；后台任务/子代理 6。与 MsYU 不同，它覆盖了全部三类“读/写/执行”，也覆盖了澄清、反馈、方向转向。代价是 775 条消息、2 MB、401 个工具调用，且大量是内部路径/生产域名。

### 3.3 DbPzOGje（zhouyang429）

- 唯一 user 消息是 `你是一个对话列表标题生成器...`（281 字符），含“用户输入：桌面回归测试。只回答你这一轮的名字，不要调用任何工具。”；模型回答“桌面回归测试”。没有 `tools`，没有 dev 动作，没有仓库/分支。
- 这个目录不能作为“研发会话”样例，也不能作为“人→仓库→分支”的一个仓库节点。它最多能做“纯自动化/标题生成噪声，不应计入研发任务”的判例。它的 `sessionId` 可能是某个主会话 ID，但主会话正文不在样本中，标记为 unknown。

### 3.4 规则化工具标签

可以用“工具名 → 动作类别”的确定性规则，再加参数提取：

| 标签 | 规则 | 目标提取 |
|---|---|---|
| 读文件 | `read`、`read_image`（可选） | `file_path` 或 `path` |
| 检索文本 | `grep`、`glob` | `pattern` + `path` |
| 列目录 | `ls`、`glob` | `path` |
| 写文件 | `write`、`edit`、`apply_patch`（`update_plan` 不属此类） | `path`/`file_path`；apply_patch 解析 `*** (Add/Update/Delete/Move) File:` |
| 执行指令 | `bash` | 优先 `description`，否则命令首段；再把“测试/构建 / git / curl / python 改写 / 文件查看”作为二级标签 |
| 向用户澄清 | `ask_user_question` | `questions[].header` + 答案（把 tool 结果解析回人类事件） |
| 提交计划/计划管理 | `exit_plan_mode`、`todo_write`、`create_goal` | 计划标题/条目 |
| 查找工具/技能 | `tool_search`、`skill_query` | `query` / `keyword` |
| 渲染/打开界面 | `a2ui_render`、`open_runtime_preview`、`browser_execute` | `scene`/`title`/`path`/URL |
| 查历史/后台/代理 | `conversation_history`、`job_output`、`job_list`、`list_agents` | 查询词 / job_id / agent |

注意事项：

- JingleAI 的 `read`/`write` 用 `path`，DSH 用 `file_path`；`arguments` 可能是对象字符串；需要两种 schema 兼容。
- 若只按工具名，bash 内用 `sed/cat/head/tail/grep` 做的读文件也会被标成“执行指令”。建议页面显示“执行指令：sed…”，或把 bash 的二级意图（测试/查看/版本控制/HTTP/脚本改写）单独展示；不要凭空把 bash 全部叫读文件。
- apply_patch 一次可改多个文件，应拆成多个“写文件”标签或一个“写文件：文件列表”。ww 的 78 次 apply_patch 涉及 30 个不同路径（另有 write 1 个、bash 改文档 10 个，合计 41 个）。 
- `ask_user_question` 的工具结果中包含人类选择/自定义答案，不是普通工具输出；建议在语义步骤中提升为人类事件（并标注证据来自 msg137/679）。 
- “执行指令”在 MsYU 是 0；在 DbPz 是 0；在 ww 是 286 bash。工具定义的 34/37 个与“用到的 11 个”应区分。
- 工具调用/结果配对可用 `tool_call_id`；MsYU Responses 转换后为 `call_id`。配对率 19:19 / 401:401，全部完整。

### 3.5 第 4 步语义标签建议（仅建议，不是日志事实）

| 目录 | 人类原文/决策 | 建议标签（候选） | 证据 | 备注 |
|---|---|---|---|---|
| MsYU | 有没有视觉澄清的工具 | 需求澄清 / 能力咨询 | msg1 | 未形成可交付目标 |
| MsYU | 用 A2UI 的 pick 场景 | 方案选择 / 方向确认 | msg18 | 来自助手的建议，不是“方向转向” |
| MsYU | open_runtime_preview 这个出一个示例 | 目标设定 / 交付要求 | msg24 第 2 part | 工具+交付物明确 |
| ww | 增加原文+下载（联合两仓库） | 目标设定 | msg2 | 入口层级目标 |
| ww | 写进 logDir 并压缩；放详情抽屉 | 需求澄清 | msg137 | tool 结果，需提升为人类事件 |
| ww | Plan approved | 计划批准 | msg201 | 方案确认/approve |
| ww | 重试 | 过程反馈/重试 | msg483 | 无新目标 |
| ww | 项目没有改 | 验收反馈/质疑 | msg628 | 后被证实是 clone/构建差异 |
| ww | 页面上没找到按钮 | 验收反馈/复现 | msg679 | tool 结果 |
| ww | 移到操作列 | 方向转向/需求变更 | msg694 | 明确的交互方案改变 |
| DbPz | （标题生成提示词，无人类研发请求） | 排除或“标题生成” | user msg | 不能当研发目标 |

- 以上是候选映射；实际标签应以 Qwen3-Embedding + UMAP/预置向量集的结果为准，本分析不伪造相似度。
- 如果预设标签集只有“目标设定/方向转向/需求澄清”，MsYU 只能覆盖其中两类（甚至只能算需求澄清+目标设定）；ww 能覆盖目标设定、需求澄清、验收反馈、方向转向。若页面第 4 步要展示“四个标签都有”，ww 必须作为对照样本或主线。

---

## 4. 仓库、分支、工作目录与三层分组

### 4.1 日志里有没有结构化字段？

**没有。** 请求 JSON 顶层没有 `repo`/`branch`/`cwd`/`git` 字段。可用的只是文本/工具证据：

- 工作目录：
  - MsYU：系统提示 `<environment>` 中有 `工作目录：/Users/<user>/WebstormProjects/demos/react19-demo` 和 `当前用户 ERP`；msg24 的上下文再次给出；package.json 的 name 为 `react19-demo`。
  - ww：msg4 的 system-reminder 中有 `Current working directory: "/Users/<user>/Coding/ftdev_ai4se/llm_gateway"`；所有 bash 多数显式 `cd` 到两个仓库；ctrl plane 的 clone2、worktrees 也出现。
- 仓库名：优先从工具调用路径和 cwd 推断，并与 git 输出对照；不要仅凭字符串 `llm_gateway` 匹配（clone2、worktree 都包含）。
- 分支：只有 ww 在 msg28 执行 `git branch --show-current`，msg29/30 输出两个仓库均为 `main`；msg637 再显示 `## main...origin/main`。MsYU 和 DbPz 没有 git 命令。**没有 checkout/switch 事件**；ww 中出现 `git checkout` 只是在推理中假设“是否有人切换分支/看错 clone”，不是执行记录。

### 4.2 真实值（已找到）

| 会话 | 人（ERP） | 仓库 | 分支 | 证据 |
|---|---|---|---|---|
| MsYU5AOO | zhaohongyang1 | `react19-demo`（业务项目/工作区） | **unknown**（无 git 证据） | 系统提示 `<environment>`、msg24 环境上下文、msg30 package.json、msg28 ls |
| wwERVJ5t | zhanglei1120 | `llm_gateway`；`llm_gateway_control_plane` | **main / main** | msg4 cwd；msg29/30 git branch；msg643 remote；msg633 clone2 |
| DbPzOGje | zhouyang429 | **unknown** | **unknown** | 只有标题生成请求，无 cwd/工具 |

wwERVJ5t 的额外仓库事实（用于识别口径）：

- 两个仓库都位于 `/Users/<user>/Coding/ftdev_ai4se/`；主工作目录是 `llm_gateway`，但本请求在会话中同时改了 `llm_gateway_control_plane`。
- `llm_gateway_control_plane2` 是同一 git remote 的另一份 clone，停在 08dd8c4，不代表另一个仓库；不能按目录路径按仓库计数。msg643 显示两个 clone 的 origin 都是内部 Git 服务器的 `ftdev_ai4se/llm_gateway_control_plane.git`。
- `.worktrees/token-quota`、`.worktrees/production-test` 是 worktree 目录，不是切换到的分支；当前分支仍 main。`git branch -vv` 里还有多条 `backup/*` 分支和 3 个 stash，但都不是本次会话使用的分支。没有分支切换点。
- MsYU 不是 git 任务；不要为了三层展示给它硬填 branch。页面应显示 `unknown`，或者不使用它的分支节点。

### 4.3 会话前缀与 session/conversation id 的关系

- **没有关系。** 目录名是网关的请求 trace（`<8字符随机>_<UUID>`）；会话 ID 是另一层：
  - JingleAI：`user-in.ext.sessionId`；hooks 用 `x-session-id`；两者一致。MsYU 为 `conv-…`，DbPz 为 UUID。
  - DSH：user-in 没有 `ext`，hooks 没有 `x-session-id`；本样本无法取到会话 ID。目录 trace 只能当单请求 ID。
- 目录 trace 在 `maas-in` 的 `trace-id`、`user-out.x-request-id`、hook `x-request-id` 中一致；但 `user-in.ext.trace_id` 是另一个 UUID。`providerTraceId`/`maas-out.request-id` 又是上游请求 ID。四类 ID 不可互换。
- 网关文档（ww 内工具输出）确实允许客户端用 `x-claude-code-session-id` 作为 requestId，从而让同一会话复用 traceId；这三个样本没有用这个头。对 DSH 而言，不能把 trace 当会话。
- 如果要实现“人→仓库→分支”树，检索用的会话键应优先采用 app 层的 `ext.sessionId`；缺失时只能以“请求 trace + 人工合并”或新的日志字段补足。目录前缀不可作为 session key。

### 4.4 三层分组演示是否足够

| 维度 | 现有覆盖 |
|---|---|
| 人（ERP） | 3 个：zhaohongyang1、zhanglei1120、zhouyang429；每人只在 1 个目录出现 |
| 真实研发会话 | 2 个（MsYU、ww）；DbPz 是标题生成侧调用，不是研发任务 |
| 仓库节点 | 3 个：react19-demo、llm_gateway、llm_gateway_control_plane；按 remote 去重后 ww 的 clone2 不新增 |
| 分支节点 | 仅 1 个已知值：main（ww 的两个仓库都是 main）；MsYU/DbPz 未知 |
| 会话→仓库 | MsYU 1→1；ww 1→2；DbPz 0 |
| 会话→分支 | ww 1→main；其他 unknown |
| 同仓库多会话 | 0 |
| 同分支多会话 | 0 |
| 分支切换 | 0 |
| 跨会话同一人 | 0（每 ERP 仅 1 目录） |

结论：

- **可以做“树形布局演示”，但不足以支撑有说服力的多会话/多分支分组演示。** 现在的覆盖只有 3 个人、3 个仓库、1 个分支值；分支层有两个 unknown，且没有任何分支承载 2 个以上会话。若页面需要展示“某个分支下聚合了多个会话”“同一人跨分支对比”“分支切换点”，现有样本无法提供真实数据，不能用假数据填充。
- 目录本身是**单请求 trace**，不是完整会话；即便分支/Git 信息补齐，要统计“每会话多少请求”仍需补齐同会话的早期请求 trace。否则页面只能展示“每会话最终请求快照”，不能展示会话全貌。
- 若只是视觉上展示三层嵌套，可以：3 个 ERP → 各挂仓库（MsYU: react19-demo/branch unknown；ww: 两个 repo/main；DbPz: 无 repo）→ 分支节点。但要标注覆盖和 unknown，否则会误导。
- 建议后续取数：同一 ERP 至少 3–5 个完整会话（含所有请求 trace），同一仓库至少两个分支或多个会话；或者在日志里补 `repo`/`branch`/`conversation_id` 字段。ww 的 git/线上核查是很好的“分支/仓库一致性”样例，但它仍只是一个最终请求。

---

## 5. 主线选择

| 维度 | MsYU5AOO | wwERVJ5t | DbPzOGje |
|---|---|---|---|
| 用户点名 | 是 | 否 | 否 |
| 页面体量 | 38 msg / 19 工具 / 3 轮 | 775 msg / 401 工具 / 4 人类输入 | 1 msg / 0 工具 |
| 第 1 步日志结构 | 双路 4 文件 + Responses 回显；148 KB | 775 条 / 2 MB；历史最完整；≥347 次调用痕迹 | 太小，只有标题调用 |
| 第 2 步仓库/分支 | 1 repo / branch unknown | 2 repo / main；更丰富，但无分支切换 | 无 |
| 第 3 步读/写/执行 | 读文件、写文件、查询、渲染、预览；**无执行指令** | 读/写/执行都有；工具类型全面 | 无 |
| 第 4 步语义标签 | 需求澄清/方案选择/目标设定 | 目标设定/澄清/反馈/方向转向/计划批准 | 无 |
| 第 5 步判定证据 | 无测试/执行/纠偏；只有预览成功 | 测试、构建、git、跨仓库、用户反馈、方向变更，证据丰富 | 无 |
| 隐私/噪声 | 中（ERP、home path、ERP 在系统提示、少量内部） | 高（内部仓库/生产域名/git remote/大量内部代码和文档） | 低 |
| 适合？ | **主线**（读感好、可控） | **重载对照/标签补充**；不建议直接做唯一主线 | **排除** |

**建议**：**以 MsYU5AOO 作为 5 步交互页的主线**（用户点名、3 个轮次、19 个工具调用、148 KB、单仓库、稳定 sessionId，足够展示日志结构、工具标签、语义标签与顺序数组）；**wwERVJ5t 作为可切换的“对照/重载样本”**，专门补：

- 第 1 步的“775 条 / 1.91 MiB / ≥347 次调用痕迹 / 23 条注入 / 99.95% cache”；
- 第 3 步的“执行指令（bash 286 次）”“read/write/execute 三类齐全”；
- 第 4 步的“验收反馈、方向转向、计划批准”和“ask_user_question 的回答需提升为人类事件”；
- 第 2 步的“main 分支、两个仓库、clone2 需按 remote 去重”。

**条件**：如果产品硬性要求“一条会话同时覆盖读/写/执行 + 方向转向 + 反馈 + 分支”，MsYU5AOO 不满足，必须改用 wwERVJ5t 作主线；但需要在页面中折叠 775 条历史（如只展示按动作标签压缩后的时间轴），并做更严格的内部信息脱敏。DbPzOGje 绝不能做主线。

---

## 6. 推荐的页面数据结构（MsYU5AOO，脱敏占位版）

下面是“分析后可直接给页面用”的字段级结构，不含任何 key/token。`label` 是规则/语义步骤的建议值，应标记 `pending`；页面运行 Qwen3-Embedding 后再覆盖。未列入日志的事实用 `unknown`。

```jsonc
{
  "schemaVersion": "log-pipeline-page/1.0",
  "sampleId": "sample-01",
  "sampleRole": "mainline",
  "source": {
    "kind": "maas-interaction-log-export",
    "traceId": "MsYU5AOO_{{uuid}}",
    "requestTime": "2026-12-25T11:35:57+08:00",
    "attempt": 1,
    "app": "JingleAI",
    "appVersion": "2026.12.24-alpha.1-dev",
    "person": "{{person-anon}}",
    "erp": "{{erp-anon}}",
    "conversationId": "conv-{{ts}}-{{rand}}",
    "conversationIdStable": true,
    "model": {
      "requested": "auto",
      "upstream": "jd/deepseek-v4.1-flash-1214",
      "responded": "DeepSeek-V4.1-Flash-1214"
    },
    "stream": true,
    "toolDefinitions": 34,
    "toolsActuallyUsed": 11
  },
  "files": {
    "userIn": "user-in.log",
    "maasIn": "maas-in.log",
    "maasOut": "maas-out.log",
    "userOut": "user-out.log",
    "hooks": 2
  },
  "counts": {
    "messagesRaw": 38,
    "messagesNormalized": 38,
    "maasInputItems": 61,
    "humanTurns": 3,
    "humanTypedChars": 54,
    "injectedContextChars": 10179,
    "assistantTextMessages": 6,
    "assistantWithToolCalls": 13,
    "assistantWithReasoning": 14,
    "toolCalls": 19,
    "toolResults": 19,
    "reasoningChars": 9921,
    "systemPromptChars": 15954,
    "inferredEarlierModelCallsLowerBound": 16,
    "finalAnswerChars": 365
  },
  "dedupe": {
    "logicalModelCalls": 1,
    "requestLegs": ["user-in", "maas-in"],
    "keptLegForMessages": "user-in",
    "removedLegForMessages": "maas-in",
    "removedLegBodyBytes": 148066,
    "longestLeg": "maas-in",
    "longestLegItems": 61,
    "longestLegBodyBytes": 148066,
    "contentEquivalentAcrossLegs": true,
    "responseEchoToStrip": ["instructions", "tools", "usage"],
    "separateLegsAreAttempts": false,
    "notes": [
      "没有早期请求快照，无法做跨请求去重",
      "x-exchange-attempt=1，无 attempts/",
      "maas-out 的 instructions 出现 3 次，tools 34 个"
    ]
  },
  "grouping": {
    "person": "{{person-anon}}",
    "repo": "react19-demo",
    "branch": "unknown",
    "repoEvidence": [
      "system prompt <environment> workdir",
      "msg24 context project context",
      "msg30 package.json name"
    ],
    "branchEvidence": [],
    "coverage": {
      "conversations": 1,
      "repos": 1,
      "branchesKnown": 0
    }
  },
  "turns": [
    {
      "turn": 1,
      "human": {
        "order": 1,
        "msg": 1,
        "text": "有没有视觉澄清的工具",
        "semanticCandidate": "需求澄清",
        "labelSource": "embedding-pending",
        "confidence": "pending"
      },
      "events": [
        { "order": 2, "kind": "assistant_text", "msg": 2,
          "text": "我先查一下现有工具和技能里有没有与“视觉澄清”相关的。" },
        { "order": 3, "kind": "tool", "msg": 2, "tool": "tool_search",
          "label": "查找工具", "target": "vision_specialized" },
        { "order": 4, "kind": "tool", "msg": 2, "tool": "skill_query",
          "label": "查找技能", "target": "视觉" },
        { "order": 5, "kind": "tool", "msg": 2, "tool": "skill_query",
          "label": "查找技能", "target": "澄清" },
        { "order": 6, "kind": "tool", "msg": 6, "tool": "grep",
          "label": "检索文本", "target": "澄清 @ skills" },
        { "order": 7, "kind": "tool", "msg": 6, "tool": "tool_search",
          "label": "查找工具", "target": "a2ui_list_capabilities" },
        { "order": 8, "kind": "tool", "msg": 9, "tool": "a2ui_list_capabilities",
          "label": "查询能力", "target": "A2UI" },
        { "order": 9, "kind": "tool", "msg": 9, "tool": "read",
          "label": "读文件", "target": "{{skillPath}}/workbench-host-api/SKILL.md" },
        { "order": 10, "kind": "tool", "msg": 12, "tool": "conversation_history",
          "label": "查历史", "target": "视觉澄清" },
        { "order": 11, "kind": "tool", "msg": 12, "tool": "skill_query",
          "label": "查找技能", "target": "clarify" },
        { "order": 12, "kind": "tool", "msg": 15, "tool": "grep",
          "label": "检索文本", "target": "视觉澄清|视觉化澄清|clarif @ skills" },
        { "order": 13, "kind": "assistant_text", "msg": 17,
          "text": "目前没有名为「视觉澄清」的专用工具……推荐 A2UI 的 pick 场景" }
      ]
    },
    {
      "turn": 2,
      "human": {
        "order": 14,
        "msg": 18,
        "text": "用 A2UI 的 pick 场景",
        "semanticCandidate": "方案选择",
        "labelSource": "embedding-pending",
        "confidence": "pending"
      },
      "events": [
        { "order": 15, "kind": "assistant_text", "msg": 19,
          "text": "好，我先获取 pick 场景的 DTO 结构，然后为你渲染一张澄清选择卡。" },
        { "order": 16, "kind": "tool", "msg": 19,
          "tool": "a2ui_get_dto_schema", "label": "查询界面 Schema", "target": "pick" },
        { "order": 17, "kind": "tool", "msg": 21,
          "tool": "a2ui_render", "label": "渲染界面", "target": "pick / 视觉澄清" },
        { "order": 18, "kind": "assistant_text", "msg": 23,
          "text": "这张卡片就是 A2UI 的 pick 场景示例……" }
      ]
    },
    {
      "turn": 3,
      "human": {
        "order": 19,
        "msg": 24,
        "text": "open_runtime_preview 这个出一个示例",
        "contextPartChars": 10179,
        "semanticCandidate": "目标设定",
        "labelSource": "embedding-pending",
        "confidence": "pending"
      },
      "events": [
        { "order": 20, "kind": "assistant_text", "msg": 25,
          "text": "我先加载 open_runtime_preview 工具，再看它需要哪些参数，然后给你做一个示例。" },
        { "order": 21, "kind": "tool", "msg": 25, "tool": "tool_search",
          "label": "查找工具", "target": "open_runtime_preview" },
        { "order": 22, "kind": "tool", "msg": 27, "tool": "ls",
          "label": "列目录", "target": "react19-demo" },
        { "order": 23, "kind": "tool", "msg": 29, "tool": "read",
          "label": "读文件", "target": "react19-demo/package.json" },
        { "order": 24, "kind": "tool", "msg": 29, "tool": "read",
          "label": "读文件", "target": "react19-demo/index.html" },
        { "order": 25, "kind": "tool", "msg": 32, "tool": "ls",
          "label": "列目录", "target": "react19-demo/dist" },
        { "order": 26, "kind": "assistant_text", "msg": 34,
          "text": "接下来我会在工作区写一个本地 HTML 示例页……" },
        { "order": 27, "kind": "tool", "msg": 34, "tool": "write",
          "label": "写文件", "target": "preview-demo/visual-clarify-demo.html" },
        { "order": 28, "kind": "tool", "msg": 36, "tool": "open_runtime_preview",
          "label": "打开预览", "target": "preview-demo/visual-clarify-demo.html" },
        { "order": 29, "kind": "final_answer", "source": "user-out.log",
          "chars": 365, "text": "示例已在右侧运行预览中打开，标注按钮已出现……" }
      ]
    }
  ],
  "unknowns": [
    "branch",
    "user answer to the A2UI pick (not captured)",
    "whether the final request is the complete session or a sampled call",
    "true conversation width (earlier requests missing)"
  ],
  "privacy": {
    "redacted": ["person/ERP", "home path", "conversation ID", "request trace", "auth headers", "system prompt"],
    "safeToShow": ["repo name if internal", "branch main where known", "tool label/target (repo-relative)"]
  }
}
```

**取舍理由**

- 用 MsYU 主线而不用 ww：同样的结构能力（system/tool/多轮/tool_calls）下，38 vs 775 条消息、19 vs 401 个工具调用，页面能完整展示事件序列而不用抽样；`sessionId` 也稳定。用户点名的就是它。
- 删掉上下文块（10,179 字符）、保持 3 条真实请求：第 4 步应嵌入的是“需求澄清/方案选择/目标设定”，不是一大段 MCP 工具清单。保留 `contextPartChars` 便于证据追溯。
- 去掉 reasoning/工具结果细节：第 3 步要的是动作标签；19 个工具目标已足够。最终答案给 `user-out` 的 365 字符。
- 不允许假造：A2UI pick 的答案没在日志里；branch 没在日志里；A2UI 卡不是“人类输入”。这些全部标 unknown。
- 如果页面必须展示“执行指令/方向转向/验收反馈”，用第 5 节建议的 ww 对照，而不是在 MsYU 上硬加标签。

**ww 的补充片段（只作为标签补充，不改变主线）**

```jsonc
{
  "sampleId": "sample-02",
  "role": "contrast",
  "person": "{{person-b}}",
  "repo": ["llm_gateway", "llm_gateway_control_plane"],
  "branch": "main",
  "counts": { "messages": 775, "humanTypedMessages": 4, "injectedUserMessages": 23,
              "toolCalls": 401, "inferredEarlierModelCallsLowerBound": 347 },
  "humanEvents": [
    { "msg": 2, "type": "typed", "label": "目标设定" },
    { "msg": 137, "type": "ask-user-answer", "label": "需求澄清" },
    { "msg": 201, "type": "plan-approved", "label": "计划批准" },
    { "msg": 483, "type": "typed", "label": "重试/过程反馈" },
    { "msg": 628, "type": "typed", "label": "验收反馈" },
    { "msg": 679, "type": "ask-user-answer", "label": "验收反馈/复现" },
    { "msg": 694, "type": "typed", "label": "方向转向" }
  ]
}
```

---

## 7. 隐私与敏感点

**原则：本报告没有输出任何 token/密钥；下面只给类型、出现次数、字段名和形状。** 样本里的 `authorization` 头本身已经是打码形态；真正的 `billingToken` UUID 和 `pfinder` 头值是未打码的，必须由页面脱敏。

### 7.1 敏感类型计数（每个目录 8 个文件，含 hooks）

| 类型 | MsYU5AOO | wwERVJ5t | DbPzOGje | 说明 |
|---|---:|---:|---:|---|
| ERP / 个人登录名（distinct） | 1 | 1 | 1 | zhaohongyang1 / zhanglei1120 / zhouyang429；作为路径用户名大量出现 |
| ERP 出现次数 | 479（5 文件） | 1,688（6 文件） | 5（4 文件） | 含 home path、git author、输出回显 |
| 含用户名的 home path | 283 | 1,318 | 0 | `…/Users/<erp>/…` |
| 对话/会话 ID（有效值） | 1 | 0 | 1 | 仅 JingleAI；ww 无 |
| `x-session-id` 头 | 2 | 0 | 2 | 仅 hooks 中 JingleAI |
| `authorization` 头（已打码） | 4 | 4 | 4 | user-in、maas-in、hooks 各 2；全部有 `*` 掩码 |
| `providerApiKey`（已打码） | 1 | 1 | 1 | 打码值 |
| `billingToken`（未打码 UUID） | 2 次 / 1 个值 | 2 次 / 1 个值 | 2 次 / 1 个值 | 真实 UUID，页面必须替换为 `<billing-token>` |
| `pfinder` 头（未打码） | 2 | 2 | 2 | 148 字符不透明值；按敏感处理 |
| 内网 IP（10.x） | 14 | 14 | 14 | header/hook；页面删除或伪化 |
| 内部 API/前端域名 | 2–3 处 | 136 处（其中 134 来自对话内容） | 2–3 处 | ww 对话涉及线上 JS 抓取 |
| 内部 Git remote / 仓库 | 1 repo | 1 remote、3 repo/clone | 0 | clone2 同 remote，不新增仓库 |
| 邮箱 | 0 | 0（仅有 `git@coding.jd.com` SSH 串） | 0 | 没有用户邮箱 |
| 手机号 | 0 | 0 | 0 | 未发现 |
| 真实姓名 | 0 | 0 | 0 | 仅有 ERP 登录名；中文名正则命中全是“周期/张表”等误报 |
| 客户业务数据 / 客户个人数据 | 0 | 0 | 0 | 本批是开发者会话与代码/文档；未发现订单、客户名单、联系方式等 |
| 测试夹具里的 token 形态 | 0 | 假 `sk-*` 4 处、`Bearer <值>` 14 处（两个腿各一份） | 0 | 不是真实 key，但脱敏器仍应扫 |
| 内部系统 URL/SSO/工单等 | 0 | 4 处 SSO host 提及 | 0 | 无实际 ticket 值；内部安全机制说明 |
| 内部 commit / ADR / 文件路径 | 少量 | 大量 | 0 | 页面若对外应视为内部数据 |

补充：

- `billingToken` 的值是 1 个真实 UUID/会话，出现在 `hooks/1/out` 和 `hooks/2/in`（2 处）；`providerApiKey` 只有打码值。`authorization` 值在所有原始日志中已被预处理打码（`pk-…****…` / `***…(len=53)`），但页面仍不应展示该行。
- `pfinder` 头是 148 字符的不透明串；是否属于凭证未知，按秘密处理。`providerTraceId`、`traceId`、`x-request-id` 是运维标识，建议 masking 后显示末 4–6 位。
- 系统提示本身包含 ERP、工作目录、内存/技能策略、内部工具名；不要把 system prompt 原文直接渲染到页面。第 1 步若要“代表性结构”，请折叠为长度、字段名和脱敏片段。
- 生产域名 `jw-llmgc.jd.com` 在 ww 对话中出现 136 次（它是线上 JS 核查对象）；此外还有内部 git host、API host、pre 域名、内网 IP。页面对外时应全部替换。
- 最容易漏的不是用户口述内容，而是**工具输出**：代码、测试输出、git remote、文件路径、系统提示都包含内部标识；以及**响应回显**（JingleAI `maas-out` 的 instructions/tools）。

### 7.2 页面脱敏建议

1. 先做一次预处理脱敏，再进入 Qwen3-Embedding/UMAP：ERP→`person-<hash>`，home path→`{{home}}`，sessionId→`{{conv}}`，request trace→`trace-<hash>`，internal host→`{{internal-host}}`，repo remote→`{{git-remote}}`，IP→`<ip>`，billingToken/pfinder/providerApiKey/authorization→`<secret>`。 
2. 保持分组用的稳定伪名（同一 ERP 映射同一个 hash），否则无法演示“人→仓库→分支”。
3. `maas-out` 的 instructions/tools 回显先剥离再展示；`user-in/maas-in` 中只保留消息/tool_calls，不展示 system prompt 全文。
4. 展示 tool 目标时用仓库相对路径，不展示 `/Users/<erp>/…`；展示 repo 时若对外，用 `repo-A/repo-B`。
5. 页面上的“示例答案”来自 `user-out` 的 365/1,933/6 字符，经确认无客户数据；仍要脱敏其中的本地绝对路径和内部域名。
6. 系统提示、工具 schema、git 历史、内部镜像、commit 作者都是内部研发资产；对外部观看者应默认不展示。

---

## 8. 第 1 步“去重”动画可用的真实数据

下面是可核验的“真数据”，并标明哪些是去重、哪些是去噪、哪些只是推测。

### 8.1 可直接上屏的数字

| 可讲点 | MsYU5AOO | wwERVJ5t | DbPzOGje |
|---|---:|---:|---:|
| 逻辑模型调用 / 目录 | 1 | 1 | 1 |
| 请求 trace / 目录 | 1 | 1 | 1 |
| 请求腿 / 调用 | 2 | 2 | 2 |
| 主响应腿 / 调用 | 2 | 2 | 2 |
| 上游 attempt / 无 `attempts/` | 1 | 1 | 1 |
| 目录内真实 `POST` 请求行 vs body 内字面量 | 2 vs 0 | 2 vs 87（每份 body） | 2 vs 0 |
| 消息数（user-in / 模型视图） | 38 / 61 items | 775 / 775 | 1 / 1 |
| 真实人类输入（字符） | 3 条 / 54 字符 | 4 条 / 143 字符 | 0 条研发输入（标题提示词） |
| 注入型 user 消息（字符） | 0 条独立消息 + 1 个 10,179 字上下文段 | 23 条 / 18,928 字符 | 0 |
| 工具调用 / 结果 | 19 / 19 | 401 / 401 | 0 / 0 |
| 系统提示重复次数（4 主文件） | 5 | 2 | 4（身份规则） |
| 工具定义重复次数（4 主文件） | 3 | 2 | 0 |
| 最终答案重复次数 | 2 | 2 | 2 |
| 逐字重复消息组 | 0 | 20 组 / 70 条 / 多 50 条 / 7,151 字符 | 0 |
| 历史 assistant 消息 → 累计调用下界 | 15 → ≥16 | 346 → ≥347 | 0 → 1（本目录） |
| 最终请求缓存命中 | 36,608/37,657 = 97.21% | 523,904/524,164 = 99.95% | 0/216 |
| 4 主文件总大小 | 422,314 B | 4,269,366 B（4.07 MiB） | 13,520 B |
| 最终答案长度 | 365 字符 | 1,933 字符 | 6 字符 |

注：ww 4 主文件精确合计 2,000,150+1,999,858+143,748+125,610 = 4,269,366 B；msyu 4 主文件 148,244+148,321+121,504+4,245 = 422,314 B；DbPz 1,755+1,336+7,980+2,449 = 13,520 B。这里表里的“4.27 MB”是十进制近似；不要和“消息 JSON”混淆。

### 8.2 推荐动画脚本

1. **“3 个目录 → 3 次逻辑调用”**：先并列 3 个 trace；每个显示 1 个请求 trace / 2 条请求腿 / 2 条响应腿 / 2 个 hooks。强调 `x-exchange-attempt: 1`、无 `attempts/`，因此没有可删的历史重试轮次。这个步骤是诚实的“没有前几轮可删”，不要把 87 个 `POST` 文本当请求。
2. **“同一次调用的两向落盘”**：把 user-in（147,604 B）和 maas-in（148,066 B）配对；两者的消息内容 hash 相同，maas-in 仅多 132 字身份规则。保留 1 条；删掉的重复 body 是 148,066 B（若按最长规则保留 maas）。总计三个会话：4,296,914 B → 2,148,780 B（-2,148,134 B）。如果页面用 user-in 作为更易读的消息数组，则对 MsYU 是保留 147,604 B、删 148,066 B；对 ww 是保留 775 条用户侧。两种都成立，但要在 UI 明确“按什么规则保留”。 
3. **“最长最完整的是 ww 的最终请求”**：775 条、1,999,597 B（最长腿）、27 条 user-role、401 个工具调用；`inferredEarlierModelCallsLowerBound: 347`。用“775 条/至少 347 次调用痕迹”替代“27 轮重复请求”。 
4. **“响应里又重复了一遍”**（JingleAI 特有）：MsYU 的 `maas-out` 92,655 字符中，instructions 出现 3 次（16,086×3）、工具定义 34 个（37,356 字符回显）、最终答案只有 365 字符；动画可展示“答案 365 vs 回显 85,614”。ww 的 Chat 输出没有这个回显（0），可做对比。 
5. **“真正重复的消息很少，噪声主要是注入”**：ww 775 条里，23 条注入 user 消息（18,928 字符）、4 条人类（143 字符）；exact duplicate 只有 20 组、多出 50 条（7,151 字符）。移除 23 条后是 752 条、1,977,085 B。这个层次应标成“去噪”，不是“去重”。 
6. **“缓存代替了大部分重发”**：ww 最终 call 的 cache_read 523,904/524,164（99.95%）、MsYU 36,608/37,657（97.21%）；用来说明“历史重发在计费/性能上可能很便宜”，同时不要误把缓存 token 当重复文件字节。 
7. **“最终快照不是完整会话”**：在页面上标 `request snapshot`，不要叫“会话”；ww 的 346 条历史 assistant 与 MsYU 的 15 条说明本会话还有更早调用；早期请求请求体不在样本，无法给出它们的大小和重复字节。 
8. **MsYU 对比**：38 条 / 19 工具 / 3 人类输入；`maas-out` 的回显更大，但答案只有 365 字符。可作为主线的“精简前后”动画。 

### 8.3 不要这样讲

- 不要说“wwERVJ5t 有 2 个 POST 请求”——它有 1 个真实 POST（user-in 和 maas-in 是两条腿），body 里有 87 处文本 `POST`。
- 不要说“27 轮请求重复”。27 是 user-role 消息条数，其中 23 条是注入；人类轮次是 4 个，历史 assistant 至少 346 条。
- 不要说“去重后提取出 775 条里的 4 条人类输入，所以其余都丢了”——移除注入/工具/历史会影响上下文，页面上的“事件序列”应标注是展示视图，而不是模型输入。 
- 不要把 MsYU 的 A2UI pick 当已收到人类选择；日志里没有答案。
- 不要把 DbPzOGje 当研发会话或仓库节点。

---

## 9. 复核方法、限制与缺口

### 9.1 复核方式

- 解析：`raw.split(b'\n\n', 1)` 取头/体；body 一次 `json.loads`。SSE 按行扫描 `event:`/`data:`，Chat 取 `choices[0].delta`，Responses 取 `response.completed` 或 `response.output_text.done`。
- 计数：`Counter(m["role"] for m in messages)`；工具调用：遍历 assistant `tool_calls`，工具结果按 role=tool；MsYU 的 maas-in 按 `input[].type` 统计 message/reasoning/function_call/function_call_output。
- hash 校验：MsYU user-in 与 maas-in 的 3 个 user 文本、6 个 assistant 文本、14 个 reasoning、19 个工具名+参数、19 个结果逐一 md5 相同；ww 的 775 条中除 system 外逐条相同但 maas 的 system 多 147 字符。 
- `x-exchange-attempt` 只在 maas-in 头出现，全为 1；`find` 确认无 `attempts/`。 
- 逐字重复：对 `messages` 的 (role, content) 做 md5 分组；工具输出 20 组、多 50 条；工具调用（name+args）重复 0。 
- SSE 用量与 hooks 对账：MsYU 1,049+36,608=37,657；ww 260+523,904=524,164；DbPz 216；completion 178/1,625/54。 
- 复现数字时务必区分：文件字节 / body 字节 / 消息字符 / JSON items；本报告均已标注。

### 9.2 数据缺口（页面必须显示 unknown 或改文案）

1. 三个目录都是单请求 trace，不是完整会话；早期请求缺失。ww 从 346 条历史 assistant 推算 ≥347 次调用，MsYU ≥16 次；但它们的请求体、系统提示/工具重发总量不可从样本计算。 
2. 非 JingleAI 的会话 ID：ww 没有 ext/sessionId/x-session-id；不能按目录 trace 跨请求分组。 
3. 分支：MsYU/DbPz 无 git；ww 只有 main，没有 checkout/switch。 
4. DbPz 是标题生成侧调用，主会话正文缺失；它不能代表 zhouyang429 的研发活动。 
5. A2UI pick 的人类选择没有出现在日志中；MsYU 的“需求澄清→方案选择”链路在这里断了。 
6. ww 的 `stepCount`、`toolCallCount` 与可见消息/调用不一致，不能用作排序/判级的硬指标；以消息与工具输出为准。
7. 样本是明文、无日期层级的导出形态（生产是 `.gz` + 可能 `attempts/`/`web-tool/`）；若 pipeline 直接用生产根目录，需要另写解压、attempt 选择和目录层级解析。 
8. 可扩展性：ww 401 个工具调用若全部上屏会噎住页面；需要按标签聚合/分页。MsYU 更适合作为 29 个事件的完整时间轴。

### 9.3 页面文案修订建议（对应用户的“去重”原意）

- 第 1 步标题可从“去掉前几轮重复内容、保留最长最完整”改成：
  - “同一次模型调用，网关落盘两条请求腿；保留最长/最完整的一条。”
  - “最终请求已包含历史；早期请求未采样。”
  - “同一调用在响应里回显的系统提示/工具定义剥离。”
  - “注入型上下文不进入人类序列。”
- 若用户坚持要演示“前几轮重复”，需要补采同一会话的早期请求 trace（或从完整网关日志读取 `attempts/` 及更早请求）。当前三份数据不足以证明/计量“前几轮重复请求的字节数”。
- 第 2 步的“人→仓库→分支”应加入覆盖提示：3 人、3 仓库、1 个已知分支、无同分支多会话；否则会让人以为这是一棵有统计意义的树。
- 第 4 步需要把 `ask_user_question` 的回答、`exit_plan_mode` 的批准从工具结果提升为人类事件；否则 ww 会丢掉“需求澄清/计划批准/验收反馈”。 
- 第 5 步不要用 hook 的 `stepCount`/`toolCallCount` 作为判级输入；本报告不输出等级。

---

## 附：关键证据索引

| 事实 | 证据位置 |
|---|---|
| 每个目录 1 个真实 POST、1 个 attempt、无 attempts | 各 `maas-in.log` 第 1 行、`x-exchange-attempt: 1`；目录无 `attempts/` |
| ww body 内 87 个 `POST` 文本非请求 | `wwERVJ5t/maas-in.log`、`user-in.log` body；第 1 行才是请求行 |
| MsYU 38 条 / 3 人类 / 19 工具 | `MsYU5AOO/user-in.log` messages 索引 1、18、24 与 role 统计 |
| ww 775 条 / 4 人类（143 字符）/ 23 注入（18,928 字符） | `wwERVJ5t/user-in.log` msg2、483、628、694 与 user 分类；role=user 27 条 |
| ww 401 工具 / 346 assistant / 268 reasoning | 同上，tool_call 与字段统计 |
| MsYU 61 items = 38 消息内容等价 | maas-in input 统计与逐项 md5 对照 |
| ww 775 条中仅 system 不同（+147 字） | maas-in 与 user-in 消息 hash 比较 |
| 分支 main / 仓库 | ww msg28 命令、msg29/30 输出；msg637/638；msg643 remote；msg4 cwd |
| clone2 / worktree / backup | ww msg633、msg637、msg641 |
| 系统提示/工具回显 | MsYU maas-out 的 `instructions` ×3、`tools` ×34；DbPz 同样 instructions ×3；ww maas-out 为 Chat |
| 人类决策在工具结果中 | ww msg136/137、200/201、678/679 |
| A2UI pick 无答案 | MsYU msg21/22 渲染，后续 msg18 与 msg24 之间没有 pick 响应 |
| 最终答案 | MsYU/ww user-out 内容长度 365/1,933；DbPz 6 |
| 用量/缓存 | user-out 末条 usage；hooks/2 使用量；三者对账 |
| 敏感计数 | 全目录扫描的清单与掩码/未掩码判断（本报告不重复任何值） |
