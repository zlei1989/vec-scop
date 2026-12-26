import { EventCard } from "../../components/EventCard";
import { EventRail } from "../../components/EventRail";
import { SceneFrame } from "../../components/SceneFrame";
import { useDeck } from "../../lib/deckContext";

const MATCH_THRESHOLD = 0.62;

export function Match() {
  const { selectedEvent, libraryData } = useDeck();
  const section =
    selectedEvent.library === "assistant" ? libraryData.assistant : libraryData.human;
  const top = selectedEvent.top ?? [];
  const labelColors = new Map(section.labels.map((label) => [label.id, label.color]));
  const winner = top[0];
  const runnerUp = top[1];
  const winnerOverThreshold = (winner?.score ?? 0) >= MATCH_THRESHOLD;
  const margin = winner && runnerUp ? winner.score - runnerUp.score : 0;

  return (
    <SceneFrame
      className="match-page"
      title={
        <>
          和标签库<span className="accent">比一比</span>
        </>
      }
      lede={
        <>
          把这条 1024
          维向量和标签库里的每个标签中心比余弦相似度：方向越接近，分数越高；取
          <span className="em">最高且达到最低分（阈值）</span>的标签。
        </>
      }
      footnote="相似度只用于找语义标签；标签不是等级证据。阈值与分数为演示值。"
    >
      <div className="match">
        <div className="match-grid">
          <div className="match-left">
            <EventCard event={selectedEvent} matched={winnerOverThreshold} />
            <EventRail />
          </div>

          <section className="match-panel" aria-labelledby="match-panel-title">
            <header className="match-panel-head">
              <h2 id="match-panel-title">最相近的三个标签</h2>
              <span className="match-threshold-tag mono">
                阈值 {MATCH_THRESHOLD.toFixed(2)}（演示）
              </span>
            </header>

            <ol className="match-list">
              {top.map((item, index) => {
                const color = labelColors.get(item.labelId) ?? "var(--ink)";
                const win = index === 0;
                return (
                  <li key={item.labelId} className={`match-row${win ? " is-win" : ""}`}>
                    <span className="match-rank mono">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <span className="match-name">
                      <span
                        className="match-name-dot"
                        style={{ background: color }}
                        aria-hidden="true"
                      />
                      {item.labelName}
                    </span>
                    <span className="match-track" aria-hidden="true">
                      <span
                        className="match-bar"
                        style={{
                          width: `${Math.max(0, Math.min(1, item.score)) * 100}%`,
                          background: color,
                        }}
                      />
                      <span
                        className="match-threshold-line"
                        style={{ left: `${MATCH_THRESHOLD * 100}%` }}
                      />
                    </span>
                    <span className="match-score mono">{item.score.toFixed(3)}</span>
                  </li>
                );
              })}
            </ol>

            <div className="match-result" aria-live="polite">
              <span className="match-result-cap">替换为</span>
              <span className="match-stamp">{selectedEvent.label}</span>
              <span className="match-result-meta">
                {winnerOverThreshold
                  ? `比第二名高 ${margin.toFixed(3)} · 已过阈值`
                  : "最高分未过阈值 → 落为其他 / 未定"}
              </span>
            </div>
          </section>
        </div>
      </div>
    </SceneFrame>
  );
}
