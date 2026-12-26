import { useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import { polygonHull } from "d3-polygon";
import { shortText } from "../lib/sequence";
import type { AtlasEvent, LibraryLabel, LibraryPoint, LibrarySection } from "../lib/types";

const MARGIN = 12;
const VIEW = 100 + MARGIN * 2;
const VIEW_BOX = `${-MARGIN} ${-MARGIN} ${VIEW} ${VIEW}`;

type ScatterMode = "umap" | "density" | "clusters" | "named";

interface GeometryEntry {
  label: LibraryLabel;
  index: number;
  hull: string | null;
  points: LibraryPoint[];
}

function hullPath(points: LibraryPoint[]): string | null {
  if (points.length < 3) return null;
  const hull = polygonHull(points.map((point) => [point.x, point.y] as [number, number]));
  if (!hull || hull.length < 3) return null;
  return (
    hull
      .map(([x, y], index) => `${index === 0 ? "M" : "L"}${x.toFixed(2)} ${y.toFixed(2)}`)
      .join(" ") + " Z"
  );
}

function DensityLayer({ points }: { points: LibraryPoint[] }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;

    function draw() {
      if (!wrap || !canvas) return;
      const rect = wrap.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.round(rect.width * dpr));
      canvas.height = Math.max(1, Math.round(rect.height * dpr));
      const context = canvas.getContext("2d");
      if (!context) return;
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      context.clearRect(0, 0, rect.width, rect.height);
      const scale = rect.width / VIEW;
      const radius = 10.5 * scale;
      for (const point of points) {
        const x = (point.x + MARGIN) * scale;
        const y = (point.y + MARGIN) * scale;
        const gradient = context.createRadialGradient(x, y, 0, x, y, radius);
        gradient.addColorStop(0, "rgba(199, 53, 37, 0.075)");
        gradient.addColorStop(0.5, "rgba(199, 53, 37, 0.036)");
        gradient.addColorStop(1, "rgba(199, 53, 37, 0)");
        context.fillStyle = gradient;
        context.beginPath();
        context.arc(x, y, radius, 0, Math.PI * 2);
        context.fill();
      }
    }

    const observer = new ResizeObserver(draw);
    observer.observe(wrap);
    draw();
    return () => observer.disconnect();
  }, [points]);

  return (
    <div className="scatter-density-wrap" ref={wrapRef}>
      <canvas ref={canvasRef} className="scatter-density" aria-hidden="true" />
    </div>
  );
}

interface LibraryScatterProps {
  section: LibrarySection;
  mode?: ScatterMode;
  selectedLabelId?: string | null;
  className?: string;
  ariaLabel?: string;
}

export function LibraryScatter({
  section,
  mode = "umap",
  selectedLabelId = null,
  className = "",
  ariaLabel,
}: LibraryScatterProps) {
  const [hovered, setHovered] = useState<LibraryPoint | null>(null);
  const [pinned, setPinned] = useState<LibraryPoint | null>(null);
  const hitRefs = useRef<Array<SVGCircleElement | null>>([]);
  const labelById = useMemo(
    () => new Map(section.labels.map((label) => [label.id, label])),
    [section.labels],
  );

  const geometry = useMemo<GeometryEntry[]>(() => {
    return section.labels.map((label, index) => {
      const points = section.points.filter((point) => point.labelId === label.id);
      return { label, index, hull: hullPath(points), points };
    });
  }, [section.labels, section.points]);

  useEffect(() => {
    setPinned(null);
    setHovered(null);
  }, [section.key]);

  const colored = mode === "clusters" || mode === "named";
  const showLabels = mode === "clusters" || mode === "named";
  const showHulls = mode === "clusters" || mode === "named";
  const labelText = (label: LibraryLabel, index: number) =>
    mode === "clusters" ? `簇 ${String(index + 1).padStart(2, "0")}` : label.name;
  const readout = hovered ?? pinned;
  const pinnedIndex = pinned
    ? section.points.findIndex((point) => point.id === pinned.id)
    : -1;
  const focusIndex = pinnedIndex >= 0 ? pinnedIndex : 0;

  const focusPoint = (index: number) => {
    const point = section.points[index];
    if (!point) return;
    setPinned(point);
    hitRefs.current[index]?.focus();
  };

  const handleHitKeyDown = (
    event: ReactKeyboardEvent<SVGCircleElement>,
    index: number,
  ) => {
    const total = section.points.length;
    if (!total) return;
    const point = section.points[index];
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      event.stopPropagation();
      setPinned(point);
      return;
    }
    let next = index;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      next = (index + 1) % total;
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      next = (index - 1 + total) % total;
    } else if (event.key === "Home") {
      next = 0;
    } else if (event.key === "End") {
      next = total - 1;
    } else {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    focusPoint(next);
  };

  return (
    <div
      className={`scatter scatter-${mode}${className ? ` ${className}` : ""}`}
      role="group"
      aria-roledescription="可交互散点图"
      aria-label={
        ariaLabel ??
        `${section.title}散点图：${section.points.length} 个示意点，${section.clusterCount} 个簇，${section.noiseCount} 个噪声点。按 Tab 进入，用方向键切换点。`
      }
    >
      {mode === "density" ? <DensityLayer points={section.points} /> : null}

      <svg
        className="scatter-svg"
        viewBox={VIEW_BOX}
        preserveAspectRatio="xMidYMid meet"
        role="presentation"
      >
        {showHulls
          ? geometry.map(({ label, hull }) => {
              if (!hull) return null;
              const dimmed = Boolean(selectedLabelId && selectedLabelId !== label.id);
              return (
                <path
                  key={`hull-${label.id}`}
                  d={hull}
                  className={`scatter-hull${dimmed ? " is-dimmed" : ""}${
                    selectedLabelId === label.id ? " is-selected" : ""
                  }`}
                  aria-hidden="true"
                  style={{
                    fill: label.color,
                    stroke: label.color,
                  }}
                />
              );
            })
          : null}

        {section.points.map((point, index) => {
          const label = point.labelId ? labelById.get(point.labelId) : undefined;
          const dimmed = Boolean(
            selectedLabelId && point.labelId && selectedLabelId !== point.labelId,
          );
          if (point.noise) {
            return (
              <circle
                key={point.id}
                cx={point.x}
                cy={point.y}
                r={0.62}
                className={`scatter-point scatter-noise${
                  selectedLabelId ? " is-dimmed" : ""
                }`}
                aria-hidden="true"
              />
            );
          }
          return (
            <circle
              key={point.id}
              cx={point.x}
              cy={point.y}
              r={
                colored
                  ? point.core
                    ? 0.82
                    : 0.58
                  : 0.66
              }
              className={`scatter-point${colored ? " is-colored" : " is-neutral"}${
                dimmed ? " is-dimmed" : ""
              }`}
              aria-hidden="true"
              style={{
                fill: colored ? label?.color ?? "#2a2520" : "#2a2520",
                opacity: colored ? (dimmed ? 0.22 : point.core ? 0.9 : 0.58) : 0.58,
                animationDelay: `${Math.min(0.5, index * 0.006)}s`,
              }}
            />
          );
        })}

        {section.points.map((point, index) => (
          <circle
            key={`hit-${point.id}`}
            ref={(node) => {
              hitRefs.current[index] = node;
            }}
            cx={point.x}
            cy={point.y}
            r={2.4}
            className="scatter-hit"
            role="button"
            tabIndex={index === focusIndex ? 0 : -1}
            aria-label={`${point.noise ? "噪声点" : "示意点"}：${shortText(
              point.text,
              72,
            )}`}
            onClick={() => setPinned(point)}
            onFocus={() => setPinned(point)}
            onKeyDown={(event) => handleHitKeyDown(event, index)}
            onPointerEnter={() => setHovered(point)}
            onPointerLeave={() =>
              setHovered((current) => (current?.id === point.id ? null : current))
            }
          />
        ))}

        {showLabels
          ? geometry.map(({ label, index }) => {
              const dimmed = Boolean(selectedLabelId && selectedLabelId !== label.id);
              return (
                <text
                  key={`label-${label.id}`}
                  x={label.center2d[0] + label.labelOffset[0]}
                  y={label.center2d[1] + label.labelOffset[1]}
                  textAnchor={label.labelAnchor as "start" | "middle" | "end"}
                  dominantBaseline="middle"
                  className={`scatter-label${dimmed ? " is-dimmed" : ""}${
                    selectedLabelId === label.id ? " is-selected" : ""
                  }`}
                  aria-hidden="true"
                >
                  {labelText(label, index)}
                </text>
              );
            })
          : null}

        {showLabels
          ? geometry.map(({ label }) => (
              <circle
                key={`label-dot-${label.id}`}
                cx={label.center2d[0]}
                cy={label.center2d[1]}
                r={1.35}
                className={`scatter-label-dot${
                  selectedLabelId && selectedLabelId !== label.id ? " is-dimmed" : ""
                }`}
                aria-hidden="true"
                style={{ fill: label.color, stroke: label.color }}
              />
            ))
          : null}
      </svg>

      <div className="scatter-hover" aria-live="polite">
        {readout ? (
          <span>
            {readout.noise ? "噪声 · " : ""}
            {readout.text}
          </span>
        ) : (
          <span className="scatter-hover-idle">点一个点看原文 · 方向键切换</span>
        )}
      </div>
    </div>
  );
}

interface EventScatterProps {
  section: LibrarySection;
  event: AtlasEvent;
  focusLabelId?: string | null;
  hideLabelId?: string | null;
  className?: string;
  showCurrent?: boolean;
}

export function EventScatter({
  section,
  event,
  focusLabelId = null,
  hideLabelId = null,
  className = "",
  showCurrent = true,
}: EventScatterProps) {
  const labelById = useMemo(
    () => new Map(section.labels.map((label) => [label.id, label])),
    [section.labels],
  );
  const eventPoint = event.umap ?? [50, 50];
  const focus = focusLabelId ? labelById.get(focusLabelId) : null;

  return (
    <div
      className={`scatter scatter-event${className ? ` ${className}` : ""}`}
      role="img"
      aria-label={`${section.title}的标签位置与输入落点。标签位置是一组示意语料在二维图上的中心；落点只是示意，匹配仍按 1024 维向量计算。`}
    >
      <svg
        className="scatter-svg"
        viewBox={VIEW_BOX}
        preserveAspectRatio="xMidYMid meet"
        role="presentation"
      >
        {section.points
          .filter((point) => !point.noise)
          .map((point) => {
            const label = point.labelId ? labelById.get(point.labelId) : undefined;
            return (
              <circle
                key={point.id}
                cx={point.x}
                cy={point.y}
                r={0.52}
                className="scatter-point is-ghost"
                style={{ fill: label?.color ?? "#2a2520" }}
              />
            );
          })}

        {section.labels.map((label) => {
          if (label.id === hideLabelId) return null;
          const focused = focus?.id === label.id;
          return (
            <g key={`center-${label.id}`} className={focused ? "is-focused" : undefined}>
              <circle
                cx={label.center2d[0]}
                cy={label.center2d[1]}
                r={focused ? 2.2 : 1.25}
                className={`scatter-center${focused ? " is-focused" : ""}`}
                style={{ stroke: label.color, fill: label.color }}
              />
              <text
                x={label.center2d[0] + label.labelOffset[0]}
                y={label.center2d[1] + label.labelOffset[1]}
                textAnchor={label.labelAnchor as "start" | "middle" | "end"}
                dominantBaseline="middle"
                className={`scatter-label${focused ? " is-selected" : ""}`}
              >
                {label.name}
              </text>
            </g>
          );
        })}

        {focus ? (
          <line
            x1={eventPoint[0]}
            y1={eventPoint[1]}
            x2={focus.center2d[0]}
            y2={focus.center2d[1]}
            className="scatter-link"
          />
        ) : null}

        {showCurrent ? (
          <>
            <circle
              cx={eventPoint[0]}
              cy={eventPoint[1]}
              r={2.8}
              className="scatter-current-ring"
              style={{ stroke: event.library === "assistant" ? "#b07a37" : "#c73525" }}
            />
            <circle
              cx={eventPoint[0]}
              cy={eventPoint[1]}
              r={1.6}
              className="scatter-current"
              style={{ fill: event.library === "assistant" ? "#b07a37" : "#c73525" }}
            />
          </>
        ) : null}
      </svg>
    </div>
  );
}
