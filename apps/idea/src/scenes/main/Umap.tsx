import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { motion } from "motion/react";
import { EventCard } from "../../components/EventCard";
import { EventRail } from "../../components/EventRail";
import { SceneFrame } from "../../components/SceneFrame";
import { useDeck } from "../../lib/deckContext";
import { usePrefersReducedMotion } from "../../lib/hooks";
import { EventScatter } from "../../visuals/LibraryScatter";
import { VectorGrid } from "../../visuals/VectorGrid";

const EXPO_EASE: [number, number, number, number] = [0.16, 1, 0.3, 1];
const DOT_HALF = 6.5;

type UmapPhase = "grid" | "source" | "target" | "label";

interface FlightPoints {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
}

export function Umap() {
  const { selectedEvent, libraryData } = useDeck();
  const reduced = usePrefersReducedMotion();
  const section =
    selectedEvent.library === "assistant" ? libraryData.assistant : libraryData.human;
  const vector = selectedEvent.vector ?? [];
  const [points, setPoints] = useState<FlightPoints | null>(null);
  const [phase, setPhase] = useState<UmapPhase>(reduced ? "label" : "grid");
  const gridRef = useRef<HTMLDivElement>(null);
  const sourceRef = useRef<HTMLDivElement>(null);
  const plotRef = useRef<HTMLDivElement>(null);

  const currentPhase: UmapPhase = reduced ? "label" : phase;

  useEffect(() => {
    if (reduced) {
      setPhase("label");
      return;
    }
    setPhase("grid");
    const timers = [
      window.setTimeout(() => setPhase("source"), 1250),
      window.setTimeout(() => setPhase("target"), 1550),
      window.setTimeout(() => setPhase("label"), 2350),
    ];
    return () => {
      for (const timer of timers) window.clearTimeout(timer);
    };
  }, [selectedEvent.order, reduced]);

  const measure = useCallback(() => {
    const grid = gridRef.current;
    const source = sourceRef.current;
    const plot = plotRef.current;
    if (!grid || !source || !plot) return;
    const gridRect = grid.getBoundingClientRect();
    const sourceRect = source.getBoundingClientRect();
    const plotRect = plot.getBoundingClientRect();
    const [x, y] = selectedEvent.umap ?? [50, 50];
    const toX = plotRect.left - gridRect.left + ((x + 12) / 124) * plotRect.width;
    const toY = plotRect.top - gridRect.top + ((y + 12) / 124) * plotRect.height;
    const fromX = sourceRect.left - gridRect.left + sourceRect.width / 2;
    const fromY = sourceRect.top - gridRect.top + sourceRect.height / 2;
    setPoints({ fromX, fromY, toX, toY });
  }, [selectedEvent.umap]);

  useLayoutEffect(() => {
    measure();
  }, [measure, currentPhase]);

  useEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;
    const observer = new ResizeObserver(() => measure());
    observer.observe(grid);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [measure]);

  const dotColor = selectedEvent.library === "assistant" ? "var(--ochre)" : "var(--red)";

  return (
    <SceneFrame
      className="umap-page"
      title={
        <>
          把 1024 维，<span className="accent">摊成一张图</span>
        </>
      }
      lede={
        <>
          匹配时，当前输入先变成一串 1024 个数字（向量）；标签库里每个标签也有一串 1024
          个数字，叫<span className="em">“标签中心”</span>
          ，是这个标签所有成员向量的平均值。把输入向量与每个中心比较方向有多接近（余弦相似度），分数最高且达到最低分（阈值）的中心，就是这条输入的标签。
        </>
      }
      footnote="UMAP 坐标与点位置为示意；分簇使用 5–10 维降维坐标，展示使用这张 2D 图，匹配使用 1024 维向量。"
    >
      <div className="umap">
        <div className="umap-grid" ref={gridRef}>
          <div className="umap-left">
            <EventCard
              event={selectedEvent}
              compact
              matched={currentPhase === "label"}
            />

            <div className="umap-collapse-block" ref={sourceRef}>
              <div className="umap-collapse-head">
                <span>1024 维</span>
                <span className="mono">→ 一个点</span>
              </div>
              {!reduced && (currentPhase === "grid" || currentPhase === "source") ? (
                <motion.div
                  key={selectedEvent.order}
                  className="umap-vector"
                  initial={{ opacity: 0, scale: 0.98 }}
                  animate={{ opacity: [0, 1, 1, 0], scale: [0.98, 1, 1, 0.12] }}
                  transition={{
                    duration: 1.35,
                    times: [0, 0.18, 0.58, 1],
                    ease: EXPO_EASE,
                  }}
                >
                  <VectorGrid
                    vector={vector}
                    columns={64}
                    reveal={false}
                    readout={false}
                    ariaLabel="当前输入的 1024 维示意向量，收缩成一个点"
                  />
                </motion.div>
              ) : null}
              {currentPhase === "label" ? (
                <span className="umap-collapse-status">已落到右图</span>
              ) : null}
            </div>

            <p className="umap-caption">
              红点与标签位置都是 2D 示意；标签由 1024 维向量匹配得出。
            </p>

            <EventRail />
          </div>

          <div className="umap-right">
            <div className="umap-plot-head">
              <span>标签库的 UMAP 投影</span>
              <span className="mono">
                示意 2D · {section.points.length} 个点
              </span>
            </div>
            <div className="umap-plot" ref={plotRef}>
              <EventScatter
                section={section}
                event={selectedEvent}
                showCurrent={false}
                hideLabelId={currentPhase === "label" ? selectedEvent.labelId ?? null : null}
              />
            </div>
            <div className="umap-legend">
              <span>
                <span className="umap-legend-dot is-ghost" />
                标签库示意语料
              </span>
              <span>
                <span className="umap-legend-dot is-center" />
                标签位置（2D）
              </span>
              <span>
                <span className="umap-legend-dot is-current" />
                这条输入
              </span>
            </div>
          </div>

          {points && currentPhase !== "grid" ? (
            <motion.span
              key={selectedEvent.order}
              className="umap-flight-dot"
              aria-hidden="true"
              style={{ background: dotColor }}
              initial={
                reduced
                  ? false
                  : {
                      opacity: 0,
                      scale: 0.45,
                      x: points.fromX - DOT_HALF,
                      y: points.fromY - DOT_HALF,
                    }
              }
              animate={{
                opacity: 1,
                scale: 1,
                x:
                  (currentPhase === "source" ? points.fromX : points.toX) - DOT_HALF,
                y:
                  (currentPhase === "source" ? points.fromY : points.toY) - DOT_HALF,
              }}
              transition={{
                duration: currentPhase === "source" ? 0.22 : 0.8,
                ease: EXPO_EASE,
              }}
            />
          ) : null}

          {points && currentPhase === "label" ? (
            <span
              className="umap-stamp-anchor"
              style={{ left: points.toX, top: points.toY }}
            >
              {reduced ? (
                <span className="umap-stamp">{selectedEvent.label ?? "未定"}</span>
              ) : (
                <motion.span
                  className="umap-stamp"
                  initial={{ opacity: 0, y: 6, rotate: -2 }}
                  animate={{ opacity: 1, y: 0, rotate: -1 }}
                  transition={{ duration: 0.45, ease: EXPO_EASE }}
                >
                  {selectedEvent.label ?? "未定"}
                </motion.span>
              )}
            </span>
          ) : null}
        </div>
      </div>
    </SceneFrame>
  );
}
