import { useRef } from "react";
import { motion } from "motion/react";
import { FLOWS, FLOW_ORDER } from "../deck";
import { useDeck } from "../lib/deckContext";
import { useDialogFocus } from "../lib/useDialogFocus";
import { Kbd } from "./Kbd";

function ChapterTitle({ chapter }: { chapter: string }) {
  const match = /^(\d+)\s+(.*)$/.exec(chapter);
  if (!match) return <span>{chapter}</span>;
  return (
    <>
      <span className="toc-chapter-num">{match[1]}</span>
      <span>{match[2]}</span>
    </>
  );
}

export function Directory() {
  const { flow, scene, goTo, closeOverlay } = useDeck();
  const containerRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  useDialogFocus(containerRef, closeRef);

  return (
    <motion.div
      className="overlay directory-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="directory-title"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18, ease: "easeOut" }}
    >
      <div className="overlay-scroll" ref={containerRef}>
        <div className="page-width overlay-inner">
          <header className="overlay-head">
            <div>
              <h2 id="directory-title" className="overlay-title">
                目录
              </h2>
              <p className="overlay-sub">
                首页、评估过程、评估标准，或标签库构建。按 <Kbd>M</Kbd> 或 <Kbd>Esc</Kbd>{" "}
                关闭。
              </p>
            </div>
            <button
              type="button"
              className="overlay-close"
              onClick={closeOverlay}
              ref={closeRef}
            >
              关闭 <Kbd>Esc</Kbd>
            </button>
          </header>

          {FLOW_ORDER.map((flowKey) => {
            const item = FLOWS[flowKey];
            const isCompact = flowKey === "home" || flowKey === "library" || flowKey === "standard";
            return (
              <section
                key={flowKey}
                className={`directory-section${isCompact ? " directory-section-library" : ""}`}
              >
                <div className="directory-section-head">
                  <h3>{item.label}</h3>
                  <span className="directory-section-meta">
                    {item.scenes.length} 幕
                  </span>
                </div>

                {isCompact ? (
                  <div className="directory-library-grid">
                    {item.scenes.map((entry, index) => {
                      const active = flow === flowKey && scene.id === entry.id;
                      return (
                        <button
                          key={entry.id}
                          type="button"
                          className={`toc-scene toc-scene-compact${active ? " is-active" : ""}`}
                          onClick={() => goTo(flowKey, entry.id)}
                          aria-current={active ? "page" : undefined}
                        >
                          <span className="toc-index">
                            {String(index + 1).padStart(2, "0")}
                          </span>
                          <span className="toc-title">{entry.title}</span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="directory-chapters">
                    {item.chapters.map((chapter) => {
                      const entries = item.scenes.filter(
                        (entry) => entry.chapter === chapter,
                      );
                      return (
                        <div className="toc-chapter" key={chapter}>
                          <h4 className="toc-chapter-title">
                            <ChapterTitle chapter={chapter} />
                          </h4>
                          <ol className="toc-list">
                            {entries.map((entry) => {
                              const sceneNumber =
                                item.scenes.findIndex((it) => it.id === entry.id) + 1;
                              const active =
                                flow === flowKey && scene.id === entry.id;
                              return (
                                <li key={entry.id}>
                                  <button
                                    type="button"
                                    className={`toc-scene${active ? " is-active" : ""}`}
                                    onClick={() => goTo(flowKey, entry.id)}
                                    aria-current={active ? "page" : undefined}
                                  >
                                    <span className="toc-index">
                                      {String(sceneNumber).padStart(2, "0")}
                                    </span>
                                    <span className="toc-title">{entry.title}</span>
                                  </button>
                                </li>
                              );
                            })}
                          </ol>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}

          <footer className="directory-foot">
            <span>真实结构 · 示意数值 · 演示规则</span>
            <span>标签库只作匹配参照，不是等级证据。</span>
          </footer>
        </div>
      </div>
    </motion.div>
  );
}
