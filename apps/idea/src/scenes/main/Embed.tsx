import { useMemo } from "react";
import { EventCard } from "../../components/EventCard";
import { SceneFrame } from "../../components/SceneFrame";
import { useDeck } from "../../lib/deckContext";
import { VectorGrid } from "../../visuals/VectorGrid";
import { EventRail } from "../../components/EventRail";

export function Embed() {
  const { selectedEvent } = useDeck();
  const vector = selectedEvent.vector ?? [];

  const stats = useMemo(() => {
    let min = Infinity;
    let max = -Infinity;
    let sum = 0;
    let squares = 0;
    for (const value of vector) {
      min = Math.min(min, value);
      max = Math.max(max, value);
      sum += value;
      squares += value * value;
    }
    return {
      min: Number.isFinite(min) ? min : 0,
      max: Number.isFinite(max) ? max : 0,
      mean: vector.length ? sum / vector.length : 0,
      norm: Math.sqrt(squares),
    };
  }, [vector]);

  const firstDims = vector.slice(0, 8);

  return (
    <SceneFrame
      title={
        <>
          把一句话，变成 <span className="accent">1024 个数字</span>
        </>
      }
      lede={
        <>
          Qwen3-Embedding-0.6B 把整段文本压成一个{" "}
          <span className="em">1024 维向量</span>。数值是示意值；维度、分区和比较流程按方案设定。
        </>
      }
      footnote="向量数值为示意；文本、角色与 1024 维接口形状是演示的骨架。正值为暖红，负值为冷蓝。"
    >
      <div className="embed">
        <div className="embed-grid">
          <div className="embed-left">
            <EventCard event={selectedEvent} compact />
            <dl className="embed-facts">
              <div>
                <dt>模型</dt>
                <dd>Qwen3-Embedding-0.6B</dd>
              </div>
              <div>
                <dt>维度</dt>
                <dd>1024</dd>
              </div>
              <div>
                <dt>归一化</dt>
                <dd>L2</dd>
              </div>
              <div>
                <dt>输入</dt>
                <dd>{selectedEvent.kind === "human" ? "人类输入事件" : "模型输出"}</dd>
              </div>
            </dl>
            <p className="embed-hint">
              向量不是可读文本。它只回答一件事：和别的向量有多近。
            </p>
          </div>

          <div className="embed-right">
            <div className="embed-plate-head">
              <span className="embed-plate-kicker">Qwen3-Embedding-0.6B</span>
              <span className="embed-plate-badge">示意</span>
              <span className="embed-plate-meta mono">
                待匹配 · vector[{vector.length}]
              </span>
            </div>
            <div className="embed-grid-wrap">
              <VectorGrid
                key={selectedEvent.order}
                vector={vector}
                columns={64}
                ariaLabel={`当前选择的${selectedEvent.kind === "human" ? "人类" : "模型"}事件，1024 维示意向量。`}
              />
            </div>
            <div className="embed-stats">
              <span>
                <span className="embed-stat-label">L2 范数</span>
                <span className="mono">{stats.norm.toFixed(4)}</span>
              </span>
              <span>
                <span className="embed-stat-label">均值</span>
                <span className="mono">{stats.mean.toFixed(4)}</span>
              </span>
              <span>
                <span className="embed-stat-label">最小</span>
                <span className="mono">{stats.min.toFixed(4)}</span>
              </span>
              <span>
                <span className="embed-stat-label">最大</span>
                <span className="mono">{stats.max.toFixed(4)}</span>
              </span>
            </div>
            <div className="embed-dims mono">
              <span className="embed-dims-label">d01—d08</span>
              <span>{firstDims.map((value) => value.toFixed(3)).join("  ")}</span>
            </div>
          </div>
        </div>
        <EventRail />
      </div>
    </SceneFrame>
  );
}
