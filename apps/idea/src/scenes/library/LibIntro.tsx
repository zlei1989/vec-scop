import { Icon } from "../../components/Icon";
import { LibraryBar } from "../../components/LibraryBar";
import { SceneFrame } from "../../components/SceneFrame";
import { useDeck } from "../../lib/deckContext";
import { LibraryScatter } from "../../visuals/LibraryScatter";

const steps = [
  {
    id: "lib-extract",
    title: "抽取输入",
    desc: "保留人类输入和模型输出；排除系统指令、注入、工具结果和 reasoning。",
  },
  {
    id: "lib-embed",
    title: "Qwen3 向量",
    desc: "每条输入变成一串 1024 个数字（向量），表示语义。",
  },
  {
    id: "lib-umap",
    title: "UMAP",
    desc: "降到 5–10 维交给 HDBSCAN 找簇；另画一张 2D 图看分布。",
  },
  {
    id: "lib-density",
    title: "HDBSCAN",
    desc: "在 5–10 维空间里找密度高的簇；点太稀成为噪声，minClusterSize = 5。",
    focus: true,
  },
  {
    id: "lib-name",
    title: "LLM 命名",
    desc: "每簇抽几条例句，让 LLM 起短名、写一句定义。",
  },
  {
    id: "lib-store",
    title: "入库",
    desc: "保存名称、定义、成员和 1024 维标签中心（成员向量的平均值）。",
  },
];

export function LibIntro() {
  const { libraryData, libraryMode, goTo } = useDeck();
  const section = libraryData[libraryMode];

  return (
    <SceneFrame
      className="lib-page"
      title={
        <>
          另一条流水线：<span className="accent">标签库</span>
        </>
      }
      lede={
        <>
          建库时，先把一批输入按意思分组、给每组起名，再保存每组{" "}
          <span className="em">1024 维向量的平均值</span>
          （标签中心）。以后新输入算自己的 1024 维向量，和这些中心比对，就能得到标签。
        </>
      }
      footnote="语料、向量、簇与命名均为示意。建库时用 5–10 维坐标分簇；入库的是 1024 维标签中心；2D 图用于展示。"
    >
      <div className="lib-intro">
        <LibraryBar />

        <div className="lib-intro-grid">
          <div className="lib-intro-left">
            <p className="lib-onboard-line">
              同一套流程，分别建人类 / 模型两张库。点任意一步可以跳进去看。
            </p>
            <ol className="lib-steps">
              {steps.map((step, index) => (
                <li key={step.id}>
                  <button
                    type="button"
                    className={`lib-step${step.focus ? " is-focus" : ""}`}
                    onClick={() => goTo("library", step.id)}
                  >
                    <span className="lib-step-num mono">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <span className="lib-step-body">
                      <span className="lib-step-title">
                        {step.title}
                        {step.focus ? <span className="lib-step-tag">重点</span> : null}
                      </span>
                      <span className="lib-step-desc">{step.desc}</span>
                    </span>
                    <Icon name="arrowRight" size={13} />
                  </button>
                </li>
              ))}
            </ol>
            <p className="lib-intro-note">
              标签只做语义索引，不构成等级证据；名字由 LLM 直接生成，这个演示没有人工复核。
            </p>
          </div>

          <aside className="lib-preview">
            <div className="lib-preview-head">
              <span>2D 分布预览</span>
              <span className="mono">示意 · 尚未分簇</span>
            </div>
            <LibraryScatter
              section={section}
              mode="umap"
              className="lib-preview-scatter"
              ariaLabel={`${section.title}的 2D 分布预览，${section.totalInputs} 个示意点，尚未着色。`}
            />
            <div className="lib-preview-foot">
              <span>{section.totalInputs} 条示意输入</span>
              <span>另一张库在顶部切换</span>
            </div>
          </aside>
        </div>
      </div>
    </SceneFrame>
  );
}
