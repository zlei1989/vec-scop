import { useMemo } from "react";
import { LibraryBar } from "../../components/LibraryBar";
import { SceneFrame } from "../../components/SceneFrame";
import { useDeck } from "../../lib/deckContext";
import { formatCount } from "../../lib/sequence";

export function LibExtract() {
  const { atlas, libraryData, libraryMode } = useDeck();
  const section = libraryData[libraryMode];
  const { humanEnvelope, assistantEnvelope, roleCounts } = atlas.structure.main;
  const humanEvents = atlas.events.filter((event) => event.kind === "human").length;
  const assistantEvents = atlas.events.filter(
    (event) => event.kind === "assistant",
  ).length;
  const toolCount =
    roleCounts.find((item) => item.role === "tool")?.count ?? 0;
  const systemCount =
    roleCounts.find((item) => item.role === "system")?.count ?? 0;

  const samples = useMemo(() => {
    const picked: string[] = [];
    const seen = new Set<string>();
    for (const point of section.points) {
      if (!point.labelId || point.noise || seen.has(point.labelId)) continue;
      seen.add(point.labelId);
      picked.push(point.text);
      if (picked.length === 5) break;
    }
    const noise = section.points.find((point) => point.noise);
    if (noise) picked.push(noise.text);
    return picked;
  }, [section.points]);

  return (
    <SceneFrame
      className="lib-page"
      title={
        <>
          先把输入<span className="accent">抽出来</span>
        </>
      }
      lede={
        <>
          建库输入来自一份<span className="em">示意语料</span>
          ：保留人类输入和模型输出，排除系统指令、注入、工具结果和 reasoning。
        </>
      }
      footnote="示意语料与主线样本是两套数据，共用同一套抽取规则；右侧主线样本数量仅作对照。语料、向量与命名均为示意。"
    >
      <div className="lib-extract">
        <LibraryBar />

        <div className="lib-extract-grid">
          <section className="lib-source" aria-labelledby="lib-source-title">
            <header className="lib-source-head">
              <div>
                <h2 id="lib-source-title">{section.title}</h2>
              </div>
              <span className="lib-source-count">
                <span className="mono">{section.totalInputs}</span> 条输入
              </span>
            </header>
            <div className="lib-sample-list">
              {samples.map((text, index) => (
                <div className="lib-sample" key={`${text}-${index}`}>
                  <span className="lib-sample-num mono">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <span className="lib-sample-text">{text}</span>
                </div>
              ))}
            </div>
            <p className="lib-source-note">
              这里只抽了少量输入做展示；示意语料本身包含完整输入集。语料不与主线样本
              的真实日志混用。
            </p>
          </section>

          <section className="lib-rules" aria-labelledby="lib-rules-title">
            <header className="lib-rules-head">
              <h2 id="lib-rules-title">抽取规则</h2>
              <span className="mono">主线样本 对照</span>
            </header>

            <div className="lib-include">
              <span className="lib-rule-label">保留</span>
              <ul className="lib-rule-list">
                <li>
                  <span>人类直接输入</span>
                  <span className="mono">{humanEnvelope.human}</span>
                  <span>role=user，排除注入</span>
                </li>
                <li>
                  <span>工具内回答 / 计划批准</span>
                  <span className="mono">
                    {Math.max(0, humanEvents - humanEnvelope.human)}
                  </span>
                  <span>从工具结果提升</span>
                </li>
                <li>
                  <span>模型输出</span>
                  <span className="mono">{assistantEvents}</span>
                  <span>含最终回答</span>
                </li>
              </ul>
            </div>

            <div className="lib-exclude">
              <span className="lib-rule-label">排除</span>
              <ul className="lib-rule-list">
                <li>
                  <span>system prompt</span>
                  <span className="mono">{systemCount}</span>
                  <span>系统指令</span>
                </li>
                <li>
                  <span>注入的消息</span>
                  <span className="mono">{humanEnvelope.injected}</span>
                  <span>提醒 / 通知 / 模式</span>
                </li>
                <li>
                  <span>工具结果正文</span>
                  <span className="mono">{formatCount(toolCount)}</span>
                  <span>其中 3 次人工回答已提升</span>
                </li>
                <li>
                  <span>reasoning</span>
                  <span className="mono">{assistantEnvelope.withReasoning}</span>
                  <span>模型内部推理</span>
                </li>
              </ul>
            </div>

            <p className="lib-rules-note">
              抽取看内容：人类输入和模型输出进入建库；工具里的回答与计划批准会提升为人类输入事件。
            </p>
          </section>
        </div>
      </div>
    </SceneFrame>
  );
}
