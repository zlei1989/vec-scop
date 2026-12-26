import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, PointerEvent } from "react";
import { usePrefersReducedMotion } from "../lib/hooks";

interface VectorGridProps {
  vector: number[];
  columns?: number;
  ariaLabel?: string;
  className?: string;
  readout?: boolean;
  reveal?: boolean;
  animateKey?: string | number;
}

type RGB = [number, number, number];

const BASE_CELL: RGB = [58, 49, 42];
const POSITIVE: RGB = [233, 108, 91];
const NEGATIVE: RGB = [113, 145, 168];

function mix(from: RGB, to: RGB, amount: number): string {
  const r = Math.round(from[0] + (to[0] - from[0]) * amount);
  const g = Math.round(from[1] + (to[1] - from[1]) * amount);
  const b = Math.round(from[2] + (to[2] - from[2]) * amount);
  return `rgb(${r}, ${g}, ${b})`;
}

export function VectorGrid({
  vector,
  columns = 64,
  ariaLabel,
  className = "",
  readout = true,
  reveal = true,
  animateKey,
}: VectorGridProps) {
  const reduced = usePrefersReducedMotion();
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const progressRef = useRef(0);
  const hoverRef = useRef<number | null>(null);
  const sizeRef = useRef({ width: 0, height: 0, dpr: 1 });
  const rafRef = useRef<number | null>(null);
  const [hover, setHover] = useState<number | null>(null);

  const rows = Math.max(1, Math.ceil(vector.length / columns));
  const maxAbs = useMemo(() => {
    let max = 0;
    for (const value of vector) max = Math.max(max, Math.abs(value));
    return max || 1;
  }, [vector]);

  const paint = useCallback(
    (progress: number, hovered: number | null) => {
      const canvas = canvasRef.current;
      const { width, height, dpr } = sizeRef.current;
      if (!canvas || !width || !height) return;
      const context = canvas.getContext("2d");
      if (!context) return;
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      context.clearRect(0, 0, width, height);
      const cellWidth = width / columns;
      const cellHeight = height / rows;
      const gap = Math.max(0.55, Math.min(cellWidth, cellHeight) * 0.13);
      const visibleCount = Math.ceil(vector.length * Math.max(0, Math.min(1, progress)));

      for (let index = 0; index < visibleCount; index += 1) {
        const value = vector[index] ?? 0;
        const amount = Math.pow(Math.min(1, Math.abs(value) / maxAbs), 0.62);
        const color =
          value >= 0
            ? mix(BASE_CELL, POSITIVE, amount)
            : mix(BASE_CELL, NEGATIVE, amount);
        const x = (index % columns) * cellWidth;
        const y = Math.floor(index / columns) * cellHeight;
        context.fillStyle = color;
        context.fillRect(x + gap / 2, y + gap / 2, cellWidth - gap, cellHeight - gap);
        if (hovered === index) {
          context.strokeStyle = "#f7f1e7";
          context.lineWidth = Math.max(1, Math.min(cellWidth, cellHeight) * 0.18);
          context.strokeRect(
            x + gap / 2,
            y + gap / 2,
            cellWidth - gap,
            cellHeight - gap,
          );
        }
      }
    },
    [columns, maxAbs, rows, vector],
  );

  useEffect(() => {
    const wrapper = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrapper || !canvas) return;

    function resize() {
      if (!wrapper || !canvas) return;
      const rect = wrapper.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      sizeRef.current = { width: rect.width, height: rect.height, dpr };
      canvas.width = Math.max(1, Math.round(rect.width * dpr));
      canvas.height = Math.max(1, Math.round(rect.height * dpr));
      paint(progressRef.current, hoverRef.current);
    }

    const observer = new ResizeObserver(resize);
    observer.observe(wrapper);
    resize();
    return () => observer.disconnect();
  }, [paint]);

  useEffect(() => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    if (reduced || !reveal) {
      progressRef.current = 1;
      paint(1, hoverRef.current);
      return;
    }
    const started = performance.now();
    const duration = 1050;
    const fromProgress = 0;

    function tick(now: number) {
      const elapsed = Math.min(1, (now - started) / duration);
      const eased = 1 - Math.pow(1 - elapsed, 3);
      progressRef.current = fromProgress + (1 - fromProgress) * eased;
      paint(progressRef.current, hoverRef.current);
      if (elapsed < 1) rafRef.current = requestAnimationFrame(tick);
    }

    progressRef.current = 0;
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [animateKey, paint, reduced, reveal, vector]);

  useEffect(() => {
    hoverRef.current = hover;
    paint(progressRef.current, hover);
  }, [hover, paint]);

  function onPointerMove(event: PointerEvent<HTMLCanvasElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width;
    const y = (event.clientY - rect.top) / rect.height;
    if (x < 0 || x > 1 || y < 0 || y > 1) {
      setHover(null);
      return;
    }
    const column = Math.min(columns - 1, Math.floor(x * columns));
    const row = Math.min(rows - 1, Math.floor(y * rows));
    const index = row * columns + column;
    setHover(index < vector.length ? index : null);
  }

  const style: CSSProperties = {
    aspectRatio: `${columns} / ${rows}`,
  };

  return (
    <div
      className={`vector-grid${className ? ` ${className}` : ""}`}
      style={style}
      ref={wrapRef}
    >
      <canvas
        ref={canvasRef}
        className="vector-grid-canvas"
        role="img"
        aria-label={
          ariaLabel ??
          `${vector.length} 维向量热力图，示意值。正值为暖红，负值为冷蓝。`
        }
        onPointerMove={onPointerMove}
        onPointerLeave={() => setHover(null)}
      />
      {readout ? (
        <div className={`vector-readout${hover !== null ? " is-active" : ""}`}>
          {hover !== null ? (
            <>
              <span>dim {String(hover + 1).padStart(4, "0")}</span>
              <span>{(vector[hover] ?? 0).toFixed(4)}</span>
            </>
          ) : (
            <span>悬停单个格子读数值</span>
          )}
        </div>
      ) : null}
    </div>
  );
}
