import type { ReactNode } from "react";

interface PlateProps {
  children: ReactNode;
  label?: ReactNode;
  note?: ReactNode;
  tone?: "dark" | "paper";
  className?: string;
  marks?: boolean;
}

export function Plate({
  children,
  label,
  note,
  tone = "paper",
  className = "",
  marks = true,
}: PlateProps) {
  return (
    <div className={`plate-wrap${marks ? " has-marks" : ""}`}>
      {marks ? (
        <>
          <span className="crop crop-tl" aria-hidden="true" />
          <span className="crop crop-tr" aria-hidden="true" />
          <span className="crop crop-bl" aria-hidden="true" />
          <span className="crop crop-br" aria-hidden="true" />
        </>
      ) : null}
      <div className={`plate plate-${tone} ${className}`.trim()}>
        {label || note ? (
          <div className="plate-head">
            {label ? <span className="plate-label">{label}</span> : <span />}
            {note ? <span className="plate-note">{note}</span> : null}
          </div>
        ) : null}
        <div className="plate-body">{children}</div>
      </div>
    </div>
  );
}
