import { LibraryBar } from "../../components/LibraryBar";
import { SceneFrame } from "../../components/SceneFrame";
import { useDeck } from "../../lib/deckContext";
import { LibraryScatter } from "../../visuals/LibraryScatter";

export function LibDensity() {
  const { libraryData, libraryMode } = useDeck();
  const section = libraryData[libraryMode];
  const { meta } = libraryData;

  return (
    <SceneFrame
      className="lib-page"
      title={
        <>
          HDBSCAN：<span className="accent">先看密度</span>
        </>
      }
      lede={
        <>
          UMAP 已把每条输入降到 5–10 维。HDBSCAN
          在这些坐标里找<span className="em">足够密、彼此可达</span>
          的区域；点太稀，就会落到噪声里。
        </>
      }
      footnote="只固定展示 minClusterSize；其余 HDBSCAN 参数不在页面展示。分簇输入是 5–10 维降维坐标；这张图只显示密度。"
    >
      <div className="lib-density">
        <LibraryBar showMinCluster />

        <div className="lib-density-grid">
          <section className="lib-plot is-density" aria-label="当前标签库的密度图">
            <header className="lib-plot-head">
              <div>
                <span className="lib-plot-title">密度图</span>
                <span className="lib-plot-sub">背景越亮，附近的点越密</span>
              </div>
              <span className="lib-plot-meta mono">示意 · 尚未分簇</span>
            </header>
            <LibraryScatter
              section={section}
              mode="density"
              ariaLabel={`${section.title}的密度示意图：${section.totalInputs} 个示意点，背景亮度表示点的密集程度。`}
            />
          </section>

          <aside className="lib-hdbscan-panel">
            <h2>HDBSCAN</h2>
            <p>
              先看每个点周围有多密，再把密度相连的点归成簇。簇可以是任意形状，数量由数据决定。
            </p>
            <dl className="lib-hdbscan-facts">
              <div>
                <dt>minClusterSize</dt>
                <dd>{meta.minClusterSize}</dd>
              </div>
              <div>
                <dt>输入</dt>
                <dd>{section.totalInputs} 个 5–10 维向量</dd>
              </div>
              <div>
                <dt>当前图</dt>
                <dd>2D 投影 · 仅显示</dd>
              </div>
            </dl>
            <ul className="lib-hdbscan-points">
              <li>簇 = 足够密、彼此可达的一组点。</li>
              <li>噪声 = 周围太空的点，单独保留。</li>
              <li>分簇在 5–10 维空间完成；这张图负责展示密度。</li>
            </ul>
          </aside>
        </div>
      </div>
    </SceneFrame>
  );
}
