import { useMemo, useState } from "react";
import { CodeBlock } from "../../components/CodeBlock";
import { Plate } from "../../components/Plate";
import { SceneFrame } from "../../components/SceneFrame";
import { useDeck } from "../../lib/deckContext";
import { RoleTape } from "../../visuals/Tape";
import { formatCount } from "../../lib/sequence";

function clip(text: string, length: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > length ? `${clean.slice(0, length)}…` : clean;
}

type CodeTab = "a" | "b";

export function Shape() {
  const { atlas } = useDeck();
  const { main, comparison } = atlas.samples;
  const { structure } = atlas;
  const [tab, setTab] = useState<CodeTab>("a");

  const chatCode = useMemo(() => {
    const sample = structure.main.sample;
    const system = sample.find((item) => item.index === 0);
    const user = sample.find((item) => item.index === 2);
    const readAssistant = sample.find(
      (item) =>
        item.role === "assistant" &&
        item.toolCalls?.some((call) => call.name === "read"),
    );
    const readTool = sample.find(
      (item) => item.role === "tool" && item.index === 14,
    );
    const patchAssistant = sample.find(
      (item) =>
        item.role === "assistant" &&
        item.toolCalls?.some((call) => call.name === "apply_patch"),
    );
    const patchTool = sample.find(
      (item) => item.role === "tool" && item.index === 215,
    );
    const readCall = readAssistant?.toolCalls?.[0];
    const patchCall = patchAssistant?.toolCalls?.[0];
    const readPath = clip(String(readCall?.args.file_path ?? "…"), 44);
    const patchFiles = Array.isArray(patchCall?.args.files)
      ? (patchCall?.args.files as string[])
      : [];
    const patchArgs = {
      files: patchFiles.slice(0, 1).map((file) => clip(file, 42)),
      input: "*** Begin Patch …",
    };

    return [
      "{",
      `  "model": ${JSON.stringify(main.upstreamModel ?? "…")},`,
      '  "stream": true,',
      '  "messages": [',
      `    { "role": "system", "content": "… ${formatCount(
        system?.chars ?? 0,
      )} 字" },`,
      `    { "role": "user", "content": [{ "type": "text", "text": ${JSON.stringify(
        clip(user?.contentPreview ?? "", 38),
      )} }] },`,
      `    { "role": "assistant", "tool_calls": [{ "type": "function", "function": { "name": "read", "arguments": { "file_path": ${JSON.stringify(
        readPath,
      )} } } }] },`,
      `    { "role": "tool", "tool_call_id": "call_…", "content": "… ${formatCount(
        readTool?.chars ?? 0,
      )} 字" },`,
      `    { "role": "assistant", "content": ${JSON.stringify(
        patchAssistant?.contentPreview ?? "",
      )}, "tool_calls": [{ "type": "function", "function": { "name": "apply_patch", "arguments": ${JSON.stringify(
        patchArgs,
      )} } }] },`,
      `    { "role": "tool", "tool_call_id": "call_…", "content": "… ${formatCount(
        patchTool?.chars ?? 0,
      )} 字" }`,
      "  ],",
      `  "tools": ["… ${main.toolDefinitions ?? 0} 个工具定义"],`,
      '  "reasoning_effort": "max"',
      "}",
    ].join("\n");
  }, [main, structure.main.sample]);

  const responsesCode = useMemo(() => {
    const sample = structure.comparison.sample;
    const userMessage = sample.find(
      (item) => item.type === "message" && item.role === "user",
    );
    const reasoning = sample.find((item) => item.type === "reasoning");
    const assistantMessage = sample.find(
      (item) => item.type === "message" && item.role === "assistant",
    );
    const functionCall = sample.find((item) => item.type === "function_call");
    const functionOutput = sample.find(
      (item) => item.type === "function_call_output",
    );
    return [
      "{",
      `  "model": ${JSON.stringify(comparison.upstreamModel ?? "…")},`,
      `  "instructions": "… ${formatCount(
        comparison.counts.instructionsChars ?? 0,
      )} 字",`,
      '  "input": [',
      `    { "type": "message", "role": "user", "content": [{ "type": "input_text", "text": ${JSON.stringify(
        clip(userMessage?.textPreview ?? "", 38),
      )} }] },`,
      `    { "type": "reasoning", "content": [{ "type": "reasoning_text", "text": "… ${formatCount(
        reasoning?.chars ?? 0,
      )} 字" }] },`,
      `    { "type": "message", "role": "assistant", "content": [{ "type": "output_text", "text": ${JSON.stringify(
        clip(assistantMessage?.textPreview ?? "", 40),
      )} }] },`,
      `    { "type": "function_call", "name": ${JSON.stringify(
        functionCall?.name ?? "…",
      )}, "arguments": ${JSON.stringify(functionCall?.args ?? {})} },`,
      `    { "type": "function_call_output", "output": "… ${formatCount(
        functionOutput?.chars ?? 0,
      )} 字" }`,
      "  ],",
      `  "tools": ["… ${comparison.toolDefinitions ?? 0} 个工具定义"]`,
      "}",
    ].join("\n");
  }, [comparison, structure.comparison.sample]);

  const systemCount =
    structure.main.roleCounts.find((item) => item.role === "system")?.count ?? 0;
  const assistantCount =
    structure.main.roleCounts.find((item) => item.role === "assistant")?.count ?? 0;
  const toolCount =
    structure.main.roleCounts.find((item) => item.role === "tool")?.count ?? 0;

  return (
    <SceneFrame
      title={
        <>
          一条代表结构，<span className="accent">长这样</span>
        </>
      }
      lede={
        <>
          两份 maas-in 出现<span className="em">两种真实结构</span>：Chat Completions 与
          Responses。字段来自日志：arguments 原为 JSON 字符串，工具结果只留长度。
        </>
      }
      footnote="字段级摘录。示例内容已截断、脱敏；参数在此展开显示，原始日志里 arguments 是字符串。"
    >
      <div className="shape">
        <div className="shape-ribbon">
          <div className="shape-ribbon-head">
            <span className="shape-ribbon-title">样本内 775 条消息的角色分布</span>
            <span className="shape-ribbon-note">
              人类 4 条是 role=user；工具里另有 3 次人工回答 / 批准，会在顺序数组里提升为人类事件。
            </span>
          </div>
          <RoleTape
            strip={structure.main.categoryStrip}
            ariaLabel="样本内 775 条消息的角色序列：系统 1 条、人类 4 条、注入 23 条、模型 346 条、工具 401 条。"
            height={10}
          />
          <div className="role-legend" aria-label="角色图例">
            <span className="role-legend-item">
              <span className="legend-dot is-system" />
              系统 {systemCount}
            </span>
            <span className="role-legend-item">
              <span className="legend-dot is-human" />
              人类 {structure.main.humanEnvelope.human}
            </span>
            <span className="role-legend-item">
              <span className="legend-dot is-injected" />
              注入 {structure.main.humanEnvelope.injected}
            </span>
            <span className="role-legend-item">
              <span className="legend-dot is-assistant" />
              模型 {assistantCount}
            </span>
            <span className="role-legend-item">
              <span className="legend-dot is-tool" />
              工具 {toolCount}
            </span>
          </div>
        </div>

        <div className="shape-grid">
          <div className="shape-code-pane">
            <div className="shape-tabs" role="tablist" aria-label="选择请求结构">
              <button
                type="button"
                role="tab"
                aria-selected={tab === "a"}
                className={`shape-tab${tab === "a" ? " is-active" : ""}`}
                onClick={() => setTab("a")}
              >
                <span className="shape-tab-name">Chat Completions</span>
                <span className="shape-tab-meta mono">样本内 775 条消息</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === "b"}
                className={`shape-tab${tab === "b" ? " is-active" : ""}`}
                onClick={() => setTab("b")}
              >
                <span className="shape-tab-name">Responses</span>
                <span className="shape-tab-meta mono">样本内 61 项 input</span>
              </button>
            </div>
            <Plate
              tone="dark"
              label={tab === "a" ? "真实字段 · Chat Completions" : "真实字段 · Responses"}
              note="字段摘录 · 内容截断"
              className="shape-code-plate"
            >
              <div role="tabpanel" aria-label={tab === "a" ? "Chat Completions 结构" : "Responses 结构"}>
                <CodeBlock
                  key={tab}
                  className="code-wrap"
                  code={tab === "a" ? chatCode : responsesCode}
                  ariaLabel={
                    tab === "a"
                      ? "Chat Completions 请求结构摘录"
                      : "Responses 请求结构摘录"
                  }
                />
              </div>
            </Plate>
          </div>

          <aside className="shape-map" aria-labelledby="shape-map-title">
            <h2 id="shape-map-title">同一个链条，两种写法</h2>
            <ul className="shape-map-list">
              {structure.mapping.map((row) => (
                <li key={row.chat} className="shape-map-row">
                  <code className="shape-map-chat">{row.chat}</code>
                  <span className="shape-map-arrow" aria-hidden="true">
                    →
                  </span>
                  <code className="shape-map-responses">{row.responses}</code>
                </li>
              ))}
            </ul>
            <p className="shape-map-note">
              Responses 这一份的网关入口是 Chat，落盘的 maas-in 已转成 Responses。顺序数组只收人类话语、模型输出与工具动作；system、注入、工具结果与
              reasoning 不进数组。
            </p>
          </aside>
        </div>
      </div>
    </SceneFrame>
  );
}
