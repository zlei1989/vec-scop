import { LibraryBar } from "../../components/LibraryBar";
import { SceneFrame } from "../../components/SceneFrame";
import { useDeck } from "../../lib/deckContext";
import { LibraryScatter } from "../../visuals/LibraryScatter";

export function LibUmap() {
  const { libraryData, libraryMode } = useDeck();
  const section = libraryData[libraryMode];

  return (
    <SceneFrame
      className="lib-page"
      title={
        <>
          UMAP：把 1024 维<span className="accent">摊开</span>
        </>
      }
      lede={
        <>
          UMAP 把同一批 1024 维向量降到<span className="em">两组坐标</span>
          ：5–10 维给 HDBSCAN 找簇，2D 给这张分布图。5–10 维更容易看出密度，2D
          方便人看位置。
        </>
      }
      footnote="UMAP 坐标与点位置为示意；分簇使用 5–10 维坐标，展示使用这张 2D 图，匹配使用 1024 维向量。"
    >
      <div className="lib-umap">
        <LibraryBar />

        <div className="lib-umap-grid">
          <section className="lib-plot" aria-label="当前标签库的二维点图">
            <header className="lib-plot-head">
              <div>
                <span className="lib-plot-title">当前库的 UMAP 投影</span>
                <span className="lib-plot-sub">每个点 = 一条输入的向量</span>
              </div>
              <span className="lib-plot-meta mono">示意 2D</span>
            </header>
            <LibraryScatter
              section={section}
              mode="umap"
              ariaLabel={`${section.title}的 UMAP 投影，${section.totalInputs} 个点，尚未分簇。`}
            />
          </section>

          <aside className="lib-umap-side">
            <h2>现在只是一团点。</h2>
            <p className="lib-side-copy">
              每个点是一条输入在 2D 图上的位置；图的远近只帮人看分布。
            </p>
            <div className="lib-umap-stats">
              <div>
                <span className="lib-umap-stat-num">{section.totalInputs}</span>
                <span>条输入 = {section.totalInputs} 个点</span>
              </div>
              <div>
                <span className="lib-umap-stat-num">2D</span>
                <span>只用于展示</span>
              </div>
            </div>
            <div className="lib-umap-rule">
              <span className="lib-umap-rule-mark" aria-hidden="true" />
              <span>找簇看 5–10 维坐标；这张 2D 图负责展示。</span>
            </div>
          </aside>
        </div>
      </div>
    </SceneFrame>
  );
}
