import { motion, useReducedMotion } from "motion/react";
import { Icon } from "../../components/Icon";
import { FLOWS } from "../../deck";
import { useDeck } from "../../lib/deckContext";
import type { FlowKey } from "../../lib/types";

const EXPO_EASE: [number, number, number, number] = [0.16, 1, 0.3, 1];

const chapters: Array<{
  number: string;
  label: string;
  flow: FlowKey;
  sceneId: string;
}> = [
  { number: "01", label: FLOWS.main.label, flow: "main", sceneId: "overview" },
  { number: "02", label: FLOWS.standard.label, flow: "standard", sceneId: "assessment-overview" },
  { number: "03", label: FLOWS.library.label, flow: "library", sceneId: "lib-intro" },
];

export function Cover() {
  const { goTo, openDirectory, toggleFullscreen, isFullscreen } = useDeck();
  const reduceMotion = Boolean(useReducedMotion());

  return (
    <section className="home" aria-labelledby="cover-title">
      <div className="home-grid">
        <div className="home-copy">
          <h1 className="cover-title" id="cover-title">
            <motion.span
              className="cover-title-line"
              initial={reduceMotion ? false : { opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                duration: reduceMotion ? 0 : 0.62,
                ease: EXPO_EASE,
              }}
            >
              从日志，
            </motion.span>
            <motion.span
              className="cover-title-line cover-title-accent"
              initial={reduceMotion ? false : { opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                duration: reduceMotion ? 0 : 0.62,
                delay: reduceMotion ? 0 : 0.08,
                ease: EXPO_EASE,
              }}
            >
              到等级。
            </motion.span>
          </h1>

          <motion.span
            className="cover-rule"
            aria-hidden="true"
            initial={reduceMotion ? false : { scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={{
              duration: reduceMotion ? 0 : 0.8,
              delay: reduceMotion ? 0 : 0.15,
              ease: EXPO_EASE,
            }}
          />

          <motion.p
            className="cover-subtitle"
            initial={reduceMotion ? false : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{
              duration: reduceMotion ? 0 : 0.5,
              delay: reduceMotion ? 0 : 0.18,
              ease: EXPO_EASE,
            }}
          >
            把一次真实的模型调用，拆成一条可以复核的证据链。
          </motion.p>

          <motion.div
            className="cover-actions"
            initial={reduceMotion ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{
              duration: reduceMotion ? 0 : 0.5,
              delay: reduceMotion ? 0 : 0.26,
              ease: EXPO_EASE,
            }}
          >
            <button type="button" className="btn btn-primary cover-start" onClick={() => goTo("main", "overview")}>
              开始
              <Icon name="arrowRight" size={15} />
            </button>
          </motion.div>
        </div>

        <nav className="home-nav" aria-label="章节导航">
          {chapters.map((chapter, index) => (
            <motion.button
              key={chapter.number}
              type="button"
              className="home-chapter"
              onClick={() => goTo(chapter.flow, chapter.sceneId)}
              initial={reduceMotion ? false : { opacity: 0, x: 22 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{
                duration: reduceMotion ? 0 : 0.5,
                delay: reduceMotion ? 0 : 0.24 + index * 0.07,
                ease: EXPO_EASE,
              }}
            >
              <span className="home-chapter-index" aria-hidden="true">
                {chapter.number}
              </span>
              <span className="home-chapter-title">{chapter.label}</span>
              <Icon name="arrowRight" size={18} />
            </motion.button>
          ))}
        </nav>
      </div>

      <motion.div
        className="home-tools"
        role="group"
        aria-label="页面工具"
        initial={reduceMotion ? false : { opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{
          duration: reduceMotion ? 0 : 0.45,
          delay: reduceMotion ? 0 : 0.42,
          ease: EXPO_EASE,
        }}
      >
        <button
          type="button"
          className="home-tool"
          onClick={openDirectory}
          aria-label="打开目录"
          aria-haspopup="dialog"
          aria-keyshortcuts="M"
          title="打开目录 (M)"
        >
          <kbd>M</kbd>
          <span>目录</span>
        </button>
        <button
          type="button"
          className="home-tool"
          onClick={toggleFullscreen}
          aria-label={isFullscreen ? "退出全屏" : "进入全屏"}
          aria-pressed={isFullscreen}
          aria-keyshortcuts="F"
          title={isFullscreen ? "退出全屏 (F)" : "进入全屏 (F)"}
        >
          <kbd>F</kbd>
          <span>{isFullscreen ? "退出全屏" : "全屏"}</span>
        </button>
      </motion.div>
    </section>
  );
}
