# 取数只读 maas-in / maas-out，归集前不点名

## Context

原始快照目录中同时存在 user 侧与 maas 侧文件，早先版本因此把“四份日志、两条请求腿、保留最长”当作取数说明，并在第一幕就按主线 A / 对照 B / 排除 C 分组。这与产品要讲的顺序不符：取数阶段还是一堆混在一起的 maas 日志，尚未、也不应该对应到人；而且页面只应依赖网关发给上游的 `maas-in` 与上游返回的 `maas-out`。

## Decision

- 页面取数只读每个目录的 `maas-in.log` 与 `maas-out.log`；user-in / user-out 不参与生成、展示或证据。
- 去重口径：只读每个会话最后一次调用的 `maas-in` / `maas-out`；同一次调用内部再清理请求里的注入型消息、逐字重复，以及 `maas-out` 的 instructions / tools 回显。早期调用只出现在最后请求的嵌套上下文里，样本不另含更早请求文件，所以页面把 1/2/3 次调用标为机制示意。不再比较 user/maas 两条请求腿，也不做“保留最长”。
- 第一幕显示匿名日志池：3 次调用、每次两份 maas，先混在一起；封面、总览、取数三幕不出现 A / B / C。到归集证据页才挂回人、仓库和分支。
- 没有稳定会话 ID 证据：B 的日志集只保留 trace；检索键只写 trace，不补应用侧会话。
- 对照样本的日志以 Responses 的 `input` 计（61 项），不再引用 user 侧展开后的 38 条消息。

## Consequences

- 证据链少了一条会话级线索；这是限制，不补造。
- “保留最长”的双路请求体挑选消失；去重页改为“只读两份，剥掉重叠”，用每会话最后一次调用解释嵌套上下文。
- 仍保留三份最终快照、主线 A / 对照 B / C 排除的归集结论；这些从归集章节才开始出现。
- 本轮修正后重新通过构建、25 幕版式、17 项交互断言与 detector。

> Refined by ADR 0005 (2026-12-26): the title changed from “只读两份，剥掉重复” to “只读两份，剥掉重叠”. Model requests carry the full earlier context, so extraction now reads each session's last call only; intra-request cleanup remains as described above, but cross-call overlap is a separate layer. The “去重页改为只读两份，剥掉重复” consequence below is superseded by that title and rule.
