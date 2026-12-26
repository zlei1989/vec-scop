import { useEffect, useState } from "react";
import { LibraryBar } from "../../components/LibraryBar";
import { SceneFrame } from "../../components/SceneFrame";
import { useDeck } from "../../lib/deckContext";
import { LibraryScatter } from "../../visuals/LibraryScatter";

export function LibName() {
  const { libraryData, libraryMode } = useDeck();
  const section = libraryData[libraryMode];
  const [selectedId, setSelectedId] = useState<string>(section.labels[0]?.id ?? "");

  useEffect(() => {
    setSelectedId(section.labels[0]?.id ?? "");
  }, [libraryMode, section.labels]);

  const selectedLabel =
    section.labels.find((label) => label.id === selectedId) ?? section.labels[0];
  const selectedIndex = section.labels.findIndex((label) => label.id === selectedLabel?.id);

  if (!selectedLabel) return null;

  return (
    <SceneFrame
      className="lib-page lib-name-page"
      title={
        <>
          让 LLM <span className="accent">给每簇起名</span>
        </>
      }
      lede={
        <>
          每个簇抽几条例句，交给 LLM，起一个短名并写一句定义。
          <span className="em">名字直接入库，没有人工复核</span>
          ；匹配用的标签中心仍由成员的 1024 维向量求平均得到。
        </>
      }
      footnote="抽样文本、名称与定义均为示意；LLM 名字直接入库，未人工复核。名字用于阅读和检索；相似度计算使用 1024 维向量。标签只做语义索引，不用于定级。"
    >
      <div className="lib-name">
        <LibraryBar showClusters showNoise />

        <div className="lib-name-grid">
          <section className="lib-plot is-named" aria-label="带标签名的散点图">
            <header className="lib-plot-head">
              <div>
                <span className="lib-plot-title">命名后的簇</span>
                <span className="lib-plot-sub">颜色来自 HDBSCAN 的簇编号</span>
              </div>
              <span className="lib-plot-meta mono">点击右侧切换</span>
            </header>
            <LibraryScatter
              section={section}
              mode="named"
              selectedLabelId={selectedLabel.id}
              ariaLabel={`${section.title}：${section.clusterCount} 个簇，使用 LLM 命名后的标签。`}
            />
          </section>

          <aside className="lib-name-side">
            <h2>名字，直接从模型来</h2>
            <div className="lib-name-chips">
              {section.labels.map((label) => (
                <button
                  key={label.id}
                  type="button"
                  className={`lib-name-chip${selectedLabel.id === label.id ? " is-active" : ""}`}
                  onClick={() => setSelectedId(label.id)}
                  aria-pressed={selectedLabel.id === label.id}
                >
                  <span
                    className="lib-name-chip-dot"
                    style={{ background: label.color }}
                    aria-hidden="true"
                  />
                  {label.name}
                </button>
              ))}
            </div>

            <article className="lib-name-card">
              <div className="lib-name-card-head">
                <h3>{selectedLabel.name}</h3>
                <span className="lib-name-badge">LLM · 示意</span>
              </div>
              <p className="lib-name-meta">
                簇 {String(selectedIndex + 1).padStart(2, "0")} · {selectedLabel.count} 个成员
              </p>
              <p className="lib-name-definition">{selectedLabel.definition}</p>

              <div className="lib-name-flow">
                <div className="lib-name-flow-samples">
                  <span className="lib-name-flow-label">抽读的簇内文本</span>
                  <ul>
                    {selectedLabel.examples.slice(0, 3).map((example) => (
                      <li key={example}>{example}</li>
                    ))}
                  </ul>
                </div>
                <span className="lib-name-flow-arrow" aria-hidden="true">
                  →
                </span>
                <div className="lib-name-flow-result">
                  <span className="lib-name-flow-label">输出</span>
                  <strong>名称 + 定义</strong>
                  <span>没有人工复核，直接入库。</span>
                </div>
              </div>
            </article>

            <p className="lib-name-note">
              名字只是把簇翻成可读的词；它不是等级、难度或价值的判断。
            </p>
          </aside>
        </div>
      </div>
    </SceneFrame>
  );
}
