'use client';

import type { RunCluster, RunPoint } from '@vec-scope/contracts';
import { clusterColor, clusterLabel, formatProbability } from '../_lib/run-ui';

const WIDTH = 760;
const HEIGHT = 480;
const PADDING = 34;

/**
 * 2D 展示散点：坐标来自独立的展示 UMAP。点按簇着色，噪声固定为灰色；
 * 点击点或簇列表可高亮查看成员。SVG 本身不参与任何聚类计算。
 */
export function ScatterPlot({
  points,
  clusters,
  selectedCluster,
  onSelectCluster,
}: {
  points: RunPoint[];
  clusters: RunCluster[];
  selectedCluster: number | null;
  onSelectCluster: (clusterId: number) => void;
}) {
  if (points.length === 0) {
    return (
      <div className="flex h-[320px] items-center justify-center rounded-xl border border-dashed border-border bg-background/40 text-[13px] text-muted-foreground">
        暂无可展示的二维坐标。
      </div>
    );
  }
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const xMin = Math.min(...xs);
  const xMax = Math.max(...xs);
  const yMin = Math.min(...ys);
  const yMax = Math.max(...ys);
  const spanX = xMax - xMin || 1;
  const spanY = yMax - yMin || 1;
  const scale = Math.min((WIDTH - PADDING * 2) / spanX, (HEIGHT - PADDING * 2) / spanY);
  const offsetX = (WIDTH - spanX * scale) / 2;
  const offsetY = (HEIGHT - spanY * scale) / 2;
  const project = (point: RunPoint): [number, number] => [
    offsetX + (point.x - xMin) * scale,
    HEIGHT - (offsetY + (point.y - yMin) * scale),
  ];
  const radius = points.length > 600 ? 2.3 : points.length > 200 ? 3.2 : 4.2;
  const dimmed = (clusterId: number): boolean =>
    selectedCluster !== null && clusterId !== selectedCluster;

  return (
    <div className="overflow-hidden rounded-xl border border-border-subtle bg-background/50">
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="block h-auto w-full"
        role="img"
        aria-label={`二维 UMAP 展示散点：${points.length} 个点，${clusters.length} 个候选簇；灰色为噪声。点击点可查看所在簇。`}
      >
        <text x={14} y={20} className="fill-muted-foreground text-[11px]" style={{ fontSize: 11 }}>
          2D UMAP · 仅用于展示，不参与 HDBSCAN
        </text>
        {points.map((point) => {
          const [cx, cy] = project(point);
          const isDimmed = dimmed(point.cluster);
          return (
            <circle
              key={point.lineNumber}
              cx={cx}
              cy={cy}
              r={radius}
              fill={clusterColor(point.cluster)}
              fillOpacity={isDimmed ? 0.14 : 0.85}
              stroke={selectedCluster === point.cluster ? '#17211b' : 'transparent'}
              strokeWidth={selectedCluster === point.cluster ? 1.1 : 0}
              className="cursor-pointer transition-opacity"
              onClick={() => onSelectCluster(point.cluster)}
            >
              <title>
                {`行 ${point.lineNumber} · ${clusterLabel(point.cluster)} · 成员强度 ${formatProbability(point.probability)}\n${point.preview}`}
              </title>
            </circle>
          );
        })}
        {selectedCluster !== null
          ? points
              .filter((point) => point.cluster === selectedCluster)
              .map((point) => {
                const [cx, cy] = project(point);
                return (
                  <circle
                    key={`selected-${point.lineNumber}`}
                    cx={cx}
                    cy={cy}
                    r={radius + 1}
                    fill={clusterColor(point.cluster)}
                    fillOpacity={0.92}
                    stroke="#ffffff"
                    strokeWidth={1}
                    className="pointer-events-none"
                  />
                );
              })
          : null}
      </svg>
    </div>
  );
}
