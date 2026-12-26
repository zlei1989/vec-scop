import { useDeck } from "../lib/deckContext";

export function LibrarySwitch({ compact = false }: { compact?: boolean }) {
  const { libraryMode, setLibraryMode, libraryData } = useDeck();
  return (
    <div
      className={`library-switch${compact ? " is-compact" : ""}`}
      role="group"
      aria-label="切换标签库"
    >
      <span className="library-switch-label">正在建</span>
      <button
        type="button"
        className={`library-switch-btn${libraryMode === "human" ? " is-active" : ""}`}
        aria-pressed={libraryMode === "human"}
        onClick={() => setLibraryMode("human")}
      >
        <span>人类输入</span>
        <span className="library-switch-count mono">
          {libraryData.human.totalInputs}
        </span>
      </button>
      <button
        type="button"
        className={`library-switch-btn${libraryMode === "assistant" ? " is-active" : ""}`}
        aria-pressed={libraryMode === "assistant"}
        onClick={() => setLibraryMode("assistant")}
      >
        <span>模型输出</span>
        <span className="library-switch-count mono">
          {libraryData.assistant.totalInputs}
        </span>
      </button>
    </div>
  );
}
