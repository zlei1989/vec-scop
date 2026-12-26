import { Fragment, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { CodeBlock } from "../../components/CodeBlock";
import { Plate } from "../../components/Plate";
import { SceneFrame } from "../../components/SceneFrame";
import { useDeck } from "../../lib/deckContext";
import { formatCount } from "../../lib/sequence";

/** Allow long object paths to wrap at their slashes instead of mid-word. */
function breakablePath(text: string): ReactNode {
  const parts = text.split("/");
  return parts.map((part, index) => (
    <Fragment key={index}>
      {part}
      {index < parts.length - 1 ? (
        <>
          /<wbr />
        </>
      ) : null}
    </Fragment>
  ));
}

export function ToolRules() {
  const { atlas } = useDeck();
  const { actions, samples } = atlas;
  const examples = actions.examples;
  const [activeTool, setActiveTool] = useState(examples[0]?.tool ?? "");
  const example = examples.find((item) => item.tool === activeTool) ?? examples[0];

  const activeRule = useMemo(
    () => actions.rules.find((rule) => rule.tools.includes(example?.tool ?? "")),
    [actions.rules, example?.tool],
  );

  if (!example) return null;

  const rawCode = JSON.stringify(example.args, null, 2);

  return (
    <SceneFrame
      title={
        <>
          工具调用，<span className="accent">翻译成人话</span>
        </>
      }
      lede={
        <>
          工具名 + 参数，按规则替换成动作标签。标签
          <span className="em">保留对象</span>：读哪个文件、写哪个文件、跑什么指令。
        </>
      }
      footnote={`${formatCount(samples.main.toolDefinitions ?? 0)} 个工具定义里，本样本实际用到 ${
        samples.main.toolsUsed ?? 0
      } 个。工具调用总数不是等级依据；读 / 写 / 执行是过程证据。`}
    >
      <div className="tool-rules">
        <section className="tool-rules-left" aria-labelledby="rules-title">
          <div className="tool-rules-head">
            <h2 id="rules-title">规则表</h2>
            <span className="tool-rules-meta mono">
              {formatCount(actions.totalToolCalls)} 次调用
            </span>
          </div>
          <div className="tool-rule-list">
            {actions.rules.map((rule) => {
              const active = activeRule?.label === rule.label;
              const ruleExample = examples.find((item) =>
                rule.tools.includes(item.tool),
              );
              return (
                <button
                  key={rule.label}
                  type="button"
                  className={`tool-rule-row${active ? " is-active" : ""}`}
                  onClick={() => {
                    if (ruleExample) setActiveTool(ruleExample.tool);
                  }}
                  aria-pressed={active}
                  disabled={!ruleExample}
                >
                  <span className="tool-rule-tools mono">
                    {rule.tools.join(" / ")}
                  </span>
                  <span className="tool-rule-label">
                    <span
                      className="tool-rule-dot"
                      style={{ background: rule.color }}
                      aria-hidden="true"
                    />
                    {rule.label}
                  </span>
                  <span className="tool-rule-target">{rule.target}</span>
                </button>
              );
            })}
          </div>
        </section>

        <section className="tool-rules-right" aria-label={`${example.label}示例`}>
          <div className="tool-transformation" key={example.tool}>
            <Plate
              tone="dark"
              label={`原始调用 · ${example.tool}`}
              note="arguments 展开"
              className="tool-raw-plate"
              marks={false}
            >
              <CodeBlock
                className="code-wrap"
                code={rawCode}
                numbered={false}
                ariaLabel={`${example.tool} 的参数`}
              />
            </Plate>
            <span className="tool-transform-arrow" aria-hidden="true">
              →
            </span>
            <div className="tool-result" aria-label={`替换结果：${example.label}：${example.target}`}>
              <span className="tool-result-cap">替换后</span>
              <span className="tool-result-line">
                <span
                  className="tool-result-label"
                  style={{ color: activeRule?.color ?? "var(--red)" }}
                >
                  {example.label}
                </span>
                <span className="tool-result-colon">：</span>
                <span className="tool-result-target">
                  {breakablePath(example.target)}
                </span>
              </span>
              <span className="tool-result-stamp">动作标签</span>
            </div>
          </div>
        </section>
      </div>
    </SceneFrame>
  );
}
