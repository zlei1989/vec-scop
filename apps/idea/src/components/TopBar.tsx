import { FLOW_ORDER, FLOWS } from "../deck";
import { useDeck } from "../lib/deckContext";

export function TopBar() {
  const {
    flow,
    switchFlow,
    openDirectory,
    isFullscreen,
    toggleFullscreen,
  } = useDeck();

  return (
    <header className="topbar">
      <div className="page-width topbar-inner">
        <nav className="flow-switch" aria-label="切换页面">
          {FLOW_ORDER.map((key) => {
            const item = FLOWS[key];
            const active = key === flow;
            return (
              <button
                key={key}
                type="button"
                className={`flow-switch-btn${active ? " is-active" : ""}`}
                onClick={() => switchFlow(key)}
                aria-current={active ? "page" : undefined}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="topbar-hints">
          <button
            type="button"
            className="key-hint"
            onClick={openDirectory}
            aria-keyshortcuts="M"
            aria-label="打开目录"
            title="打开目录 (M)"
          >
            <kbd>M</kbd>
            <span>目录</span>
          </button>
          <button
            type="button"
            className="key-hint"
            onClick={toggleFullscreen}
            aria-keyshortcuts="F"
            aria-label={isFullscreen ? "退出全屏" : "进入全屏"}
            aria-pressed={isFullscreen}
            title={isFullscreen ? "退出全屏 (F)" : "进入全屏 (F)"}
          >
            <kbd>F</kbd>
            <span>{isFullscreen ? "退出全屏" : "全屏"}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
