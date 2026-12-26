import { useEffect, useState } from "react";
import { LibraryBar } from "../../components/LibraryBar";
import { SceneFrame } from "../../components/SceneFrame";
import { useDeck } from "../../lib/deckContext";
import { VectorGrid } from "../../visuals/VectorGrid";

export function LibStore() {
  const { libraryData, libraryMode } = useDeck();
  const section = libraryData[libraryMode];
  const [selectedId, setSelectedId] = useState<string>(section.labels[0]?.id ?? "");

  useEffect(() => {
    setSelectedId(section.labels[0]?.id ?? "");
  }, [libraryMode, section.labels]);

  const selectedLabel =
    section.labels.find((label) => label.id === selectedId) ?? section.labels[0];

  if (!selectedLabel) return null;

  return (
    <SceneFrame
      className="lib-page lib-store-page"
      title={
        <>
          存起来，成为<span className="accent">标签库</span>
        </>
      }
      lede={
        <>
          每个标签保存名称、定义、成员和一个 <span className="em">1024 维标签中心</span>
          ：它是成员向量的平均值。新输入用 1024
          维向量与这些中心比较方向有多接近（余弦相似度），取分数最高且达到最低分（阈值）的标签。
        </>
      }
      footnote="语料、向量与命名均为示意；LLM 名字直接入库，未人工复核。噪声留在标签目录之外。分簇使用 5–10 维坐标；标签中心与匹配使用 1024 维向量；标签只做语义索引。"
    >
      <div className="lib-store">
        <LibraryBar showClusters showNoise />

        <div className="lib-store-grid">
          <section className="lib-catalog" aria-labelledby="lib-catalog-title">
            <header className="lib-catalog-head">
              <div>
                <h2 id="lib-catalog-title">{section.title}</h2>
              </div>
              <span className="lib-catalog-meta mono">
                {section.clusterCount} 标签 · {section.noiseCount} 噪声
              </span>
            </header>
            <div className="lib-catalog-list">
              {section.labels.map((label, index) => (
                <button
                  key={label.id}
                  type="button"
                  className={`lib-catalog-row${selectedLabel.id === label.id ? " is-active" : ""}`}
                  onClick={() => setSelectedId(label.id)}
                  aria-pressed={selectedLabel.id === label.id}
                >
                  <span className="lib-catalog-index mono">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <span
                    className="lib-catalog-dot"
                    style={{ background: label.color }}
                    aria-hidden="true"
                  />
                  <span className="lib-catalog-name">{label.name}</span>
                  <span className="lib-catalog-count mono">{label.count}</span>
                </button>
              ))}
            </div>
            <p className="lib-catalog-note">
              另存噪声点 {section.noiseCount} 个：它们保留作密度证据，不进入标签目录。
            </p>
          </section>

          <section className="lib-record" aria-label="标签记录">
            <header className="lib-record-head">
              <span className="lib-record-badge">已入库</span>
            </header>
            <div className="lib-record-title">
              <span
                className="lib-record-square"
                style={{ background: selectedLabel.color }}
                aria-hidden="true"
              />
              <h2>{selectedLabel.name}</h2>
            </div>
            <p className="lib-record-definition">{selectedLabel.definition}</p>

            <dl className="lib-record-fields">
              <div>
                <dt>成员</dt>
                <dd>{selectedLabel.count} 条示意输入</dd>
              </div>
              <div>
                <dt>标签中心</dt>
                <dd>1024 维 · 成员平均</dd>
              </div>
              <div>
                <dt>匹配</dt>
                <dd>余弦相似度 · 取最高</dd>
              </div>
              <div>
                <dt>来源</dt>
                <dd>示意语料 · 无人工复核</dd>
              </div>
            </dl>

            <div className="lib-record-vector">
              <div className="lib-record-vector-head">
                <span>标签中心[1024]</span>
                <span className="mono">示意</span>
              </div>
              <VectorGrid
                key={`${selectedLabel.id}-${libraryMode}`}
                vector={selectedLabel.centroid}
                columns={64}
                ariaLabel={`标签「${selectedLabel.name}」的 1024 维标签中心向量`}
              />
            </div>

            <div className="lib-record-example">
              <span className="lib-record-example-label">样例</span>
              <p>{selectedLabel.examples[0]}</p>
            </div>

          </section>
        </div>
      </div>
    </SceneFrame>
  );
}
