import { useDeck } from "../lib/deckContext";
import { Icon } from "./Icon";

export function Footer() {
  const {
    flow,
    scene,
    sceneIndex,
    sceneCount,
    goNext,
    goPrev,
    replay,
  } = useDeck();

  const scope =
    flow === "main"
      ? { label: "样本内", title: "本页数字来自抽出的样本，不是全量日志" }
      : flow === "library"
        ? { label: "示意语料", title: "标签库语料、向量与命名均为示意，不是真实全量统计" }
        : null;

  const isFirst = sceneIndex === 0;
  const isLast = sceneIndex === sceneCount - 1;
  const nextLabel = isLast ? "下一步" : scene.nextLabel ?? "下一步";

  return (
    <footer className="site-footer" aria-label="页面导航">
      <div className="page-width footer-inner">
        <div className="page-count" aria-label={`第 ${sceneIndex + 1} 步，共 ${sceneCount} 步`}>
          <span className="page-count-current">
            {String(sceneIndex + 1).padStart(2, "0")}
          </span>
          <span className="page-count-sep">/</span>
          <span>{String(sceneCount).padStart(2, "0")}</span>
        </div>

        {scope ? (
          <span className="footer-scope" title={scope.title}>
            {scope.label}
          </span>
        ) : null}

        <div
          className="footer-progress"
          role="progressbar"
          aria-label="本流程进度"
          aria-valuemin={1}
          aria-valuemax={sceneCount}
          aria-valuenow={sceneIndex + 1}
        >
          {Array.from({ length: sceneCount }, (_, index) => (
            <span
              key={index}
              className={`footer-tick${
                index < sceneIndex
                  ? " is-past"
                  : index === sceneIndex
                    ? " is-current"
                    : ""
              }`}
              aria-hidden="true"
            />
          ))}
        </div>

        <div className="footer-actions">
          <button
            type="button"
            className="replay-btn"
            onClick={replay}
            aria-label="重播本步"
            title="重播本步 (R)"
          >
            <Icon name="replay" size={14} />
            <span>重播</span>
          </button>
          <nav className="footer-nav" aria-label="上一步与下一步">
            <button
              type="button"
              className="nav-btn"
              onClick={goPrev}
              disabled={isFirst}
              aria-label="上一步"
              aria-keyshortcuts="ArrowLeft"
            >
              <Icon name="arrowLeft" size={14} />
              <span>上一步</span>
            </button>
            <button
              type="button"
              className="nav-btn nav-btn-next"
              onClick={goNext}
              disabled={isLast}
              aria-label={nextLabel === "开始" ? "开始" : "下一步"}
              aria-keyshortcuts="ArrowRight"
            >
              <span>{nextLabel}</span>
              <Icon name="arrowRight" size={14} />
            </button>
          </nav>
        </div>
      </div>
    </footer>
  );
}
