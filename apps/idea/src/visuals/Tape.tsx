import type { CSSProperties } from "react";

export interface TapeMark {
  key: string;
  color: string;
  opacity?: number;
}

interface MarkTapeProps {
  marks: TapeMark[];
  ariaLabel: string;
  height?: number;
  className?: string;
}

export function MarkTape({
  marks,
  ariaLabel,
  height = 12,
  className = "",
}: MarkTapeProps) {
  const count = Math.max(1, marks.length);
  const style: CSSProperties = { height };
  return (
    <div
      className={`mark-tape${className ? ` ${className}` : ""}`}
      role="img"
      aria-label={ariaLabel}
    >
      <svg
        className="tape-svg"
        style={style}
        viewBox={`0 0 ${count} 12`}
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        {marks.map((mark, index) => (
          <rect
            key={mark.key}
            x={index}
            y={0}
            width={0.78}
            height={12}
            fill={mark.color}
            opacity={mark.opacity ?? 1}
          />
        ))}
      </svg>
    </div>
  );
}

const ROLE_COLORS: Record<string, string> = {
  S: "#b3a496",
  U: "#c73525",
  H: "#c73525",
  I: "#e8beb7",
  A: "#b07a37",
  T: "#171614",
};

export function RoleTape({
  strip,
  ariaLabel,
  height,
}: {
  strip: string;
  ariaLabel: string;
  height?: number;
}) {
  const marks: TapeMark[] = Array.from(strip).map((char, index) => ({
    key: `${index}-${char}`,
    color: ROLE_COLORS[char] ?? "#b3a496",
    opacity: char === "I" ? 0.78 : 1,
  }));
  return <MarkTape marks={marks} ariaLabel={ariaLabel} height={height} />;
}
