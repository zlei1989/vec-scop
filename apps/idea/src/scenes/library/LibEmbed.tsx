import { LibraryBar } from "../../components/LibraryBar";
import { SceneFrame } from "../../components/SceneFrame";
import { useDeck } from "../../lib/deckContext";
import { formatCount } from "../../lib/sequence";
import { VectorGrid } from "../../visuals/VectorGrid";

export function LibEmbed() {
  const { libraryData, libraryMode } = useDeck();
  const section = libraryData[libraryMode];
  const { meta } = libraryData;
  const numberCount = section.totalInputs * meta.dims;

  return (
    <SceneFrame
      className="lib-page"
      title={
        <>
          全部变成<span className="accent">向量</span>
        </>
      }
      lede={
        <>
          每条输入交给 {meta.model}，得到一个 <span className="em">1024 维向量</span>
          。示意语料共 {section.totalInputs} 条，就有 {section.totalInputs}{" "}
          个向量；这里抽三条看。
        </>
      }
      footnote="模型名、向量数值与模型输出均为示意；这里不实际运行模型。"
    >
      <div className="lib-embed">
        <LibraryBar />

        <div className="lib-embed-grid">
          <section className="lib-embed-info" aria-labelledby="lib-embed-title">
            <h2 id="lib-embed-title">每条输入，一个 1024 维向量</h2>
            <div className="lib-embed-equation" aria-label={`${section.totalInputs} 条乘以 1024 维等于 ${formatCount(numberCount)} 个数字`}>
              <span className="lib-embed-eq-num">{section.totalInputs}</span>
              <span className="lib-embed-eq-op">条 ×</span>
              <span className="lib-embed-eq-num">{meta.dims}</span>
              <span className="lib-embed-eq-op">维 =</span>
              <span className="lib-embed-eq-num is-total">{formatCount(numberCount)}</span>
              <span className="lib-embed-eq-op">个数字</span>
            </div>
            <dl className="lib-embed-facts">
              <div>
                <dt>模型</dt>
                <dd>{meta.model}</dd>
              </div>
              <div>
                <dt>维度</dt>
                <dd>{meta.dims}</dd>
              </div>
              <div>
                <dt>归一化</dt>
                <dd>L2</dd>
              </div>
              <div>
                <dt>当前库</dt>
                <dd>{section.title}</dd>
              </div>
            </dl>
            <p className="lib-embed-note">
              一条输入 = 一个向量。后面的分簇、标签中心和匹配，都从这串数字开始。
            </p>
          </section>

          <section className="lib-embed-samples" aria-label="三条向量样例">
            {section.embedSamples.map((sample, index) => (
              <article className="lib-embed-sample" key={sample.id}>
                <div className="lib-embed-sample-copy">
                  <span className="lib-embed-sample-index mono">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <p>{sample.text}</p>
                </div>
                <div className="lib-embed-sample-vector">
                  <div className="lib-embed-sample-meta">
                    <span className="mono">1024 维</span>
                    <span>示意向量</span>
                  </div>
                  <VectorGrid
                    key={`${sample.id}-${libraryMode}`}
                    vector={sample.vector}
                    columns={64}
                    ariaLabel={`样例 ${index + 1} 的 1024 维示意向量`}
                  />
                </div>
              </article>
            ))}
          </section>
        </div>
      </div>
    </SceneFrame>
  );
}
