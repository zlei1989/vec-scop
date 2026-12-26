import type { CSSProperties } from "react";

export type IconName =
  | "arrowLeft"
  | "arrowRight"
  | "check"
  | "close"
  | "dash"
  | "fullscreen"
  | "replay";

const paths: Record<IconName, string> = {
  arrowLeft: "M13 8H3M7.5 3.5 3 8l4.5 4.5",
  arrowRight: "M3 8h10M8.5 3.5 13 8l-4.5 4.5",
  check: "m3 8.4 3.1 3.1L13 4.7",
  close: "m3.2 3.2 9.6 9.6M12.8 3.2 3.2 12.8",
  dash: "M3 8h10",
  fullscreen: "M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10",
  replay: "M13.2 8a5.2 5.2 0 1 1-1.8-4M13.2 2.6v3.2H10",
};

interface IconProps {
  name: IconName;
  size?: number;
  className?: string;
  style?: CSSProperties;
}

export function Icon({ name, size = 16, className, style }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={className}
      style={style}
    >
      <path
        d={paths[name]}
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
