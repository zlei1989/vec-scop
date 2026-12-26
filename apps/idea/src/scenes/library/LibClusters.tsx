import { useEffect, useState } from "react";
import { LibraryBar } from "../../components/LibraryBar";
import { SceneFrame } from "../../components/SceneFrame";
import { useDeck } from "../../lib/deckContext";
import { LibraryScatter } from "../../visuals/LibraryScatter";

export function LibClusters() {
  const { libraryData, libraryMode } = useDeck();
  const section = libraryData[libraryMode];
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    setSelectedId(null);
  }, [libraryMode]);

  const selectedIndex = section.labels.findIndex((label) => label.id === selectedId);
  const selectedLabel = selectedIndex >= 0 ? section.labels[selectedIndex] : null;

  return (
    <SceneFrame
      className="lib-page"
      title={
        <>
          HDBSCAN：<span className="accent">簇与噪声</span>
        </>
      }
      lede={
        <>
          HDBSCAN 在 5–10 维空间里分出 {section.clusterCount} 个簇和{" "}
          {section.noiseCount} 个噪声点。每个簇是一组挤在一起、彼此可达的输入；
          <span className="em">点一个簇</span>，看它的成员。
        </>
      }
      footnote="簇编号是 HDBSCAN 的输出；名字在下一步由 LLM 生成。噪声是密度不足的点。入库时，成员的 1024 维向量求平均，成为标签中心。"
    >
      <div className="lib-clusters">
        <LibraryBar showClusters showNoise />

        <div className="lib-clusters-grid">
          <section className="lib-plot" aria-label="当前标签库的 HDBSCAN 簇图">
            <header className="lib-plot-head">
              <div>
                <span className="lib-plot-title">簇与噪声</span>
                <span className="lib-plot-sub">颜色 = 簇；空心 = 噪声</span>
              </div>
              <span className="lib-plot-meta mono">
                {section.clusterCount} 簇 · {section.noiseCount} 噪声
              </span>
            </header>
            <LibraryScatter
              section={section}
              mode="clusters"
              selectedLabelId={selectedId}
              ariaLabel={`${section.title}的簇图：${section.clusterCount} 个簇，${section.noiseCount} 个噪声点。`}
            />
          </section>

          <aside className="lib-clusters-side">
            <h2>簇，与没进簇的点</h2>
            <p className="lib-side-copy">
              每个簇是一组语义相近的输入；噪声是周围太空的点。
            </p>

            <div className="lib-cluster-grid">
              {section.labels.map((label, index) => (
                <button
                  key={label.id}
                  type="button"
                  className={`lib-cluster-chip${selectedId === label.id ? " is-active" : ""}`}
                  onClick={() =>
                    setSelectedId((current) => (current === label.id ? null : label.id))
                  }
                  aria-pressed={selectedId === label.id}
                >
                  <span
                    className="lib-cluster-dot"
                    style={{ background: label.color }}
                    aria-hidden="true"
                  />
                  <span>簇 {String(index + 1).padStart(2, "0")}</span>
                  <span className="mono">{label.count}</span>
                </button>
              ))}
            </div>

            <div className="lib-cluster-legend">
              <span>
                <span className="lib-cluster-legend-dot is-core" />
                大点 · 簇核心
              </span>
              <span>
                <span className="lib-cluster-legend-dot is-member" />
                小点 · 簇成员
              </span>
              <span>
                <span className="lib-cluster-legend-dot is-noise" />
                空心 · 噪声 {section.noiseCount}
              </span>
            </div>

            {selectedLabel ? (
              <div className="lib-cluster-pick">
                <span className="lib-cluster-pick-kicker">
                  簇 {String(selectedIndex + 1).padStart(2, "0")} · {selectedLabel.count} 个成员
                </span>
                <ul>
                  {selectedLabel.examples.slice(0, 2).map((example) => (
                    <li key={example}>{example}</li>
                  ))}
                </ul>
                <span className="lib-cluster-pick-tag">还没有名字</span>
              </div>
            ) : (
              <p className="lib-cluster-hint">点一个簇，看它里面的文本。</p>
            )}
          </aside>
        </div>
      </div>
    </SceneFrame>
  );
}
