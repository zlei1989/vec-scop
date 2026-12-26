# 主线样本、对照与“单次请求快照”的限制

> Superseded in part by ADR 0004 (2026-12-26): the page now reads only each directory's `maas-in` / `maas-out`; user-side files and the user/maas request-leg comparison are no longer used.

> Clarified by ADR 0005 (2026-12-26): these directories contain only the last call's file snapshot, but that request carries the earlier calls' messages inside its cumulative history. The absence of earlier request files limits byte-level verification; it does not mean there is no overlap. The first step now reads the last call's two maas files and treats the earlier content as already included.


三个目录都只是最终请求的快照（每个目录一次逻辑调用），更早的请求没有落盘；其中 `wwERVJ5t` 含 775 条消息、401 个工具调用和 7 个人类输入事件，覆盖读、写、执行与纠偏，是唯一能撑起完整演示的样本。因此以工程师 A（`wwERVJ5t`）为主线，工程师 B（`MsYU5AOO`，Responses 结构）为格式与覆盖面的对照，工程师 C 的标题生成调用排除。代价是主线使用 Chat Completions 真实结构，而用户最初点名的两份 `maas` 文件是 Responses 结构，所以页面把两者并置并给出字段映射；同时第 1 步只能展示双路去重、响应回显剥离和注入消息清理，不能声称删除了“前几轮重复请求”。
