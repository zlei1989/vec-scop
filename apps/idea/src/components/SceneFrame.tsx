import type { ReactNode } from "react";

interface SceneFrameProps {
  title: ReactNode;
  lede?: ReactNode;
  children: ReactNode;
  aside?: ReactNode;
  footnote?: ReactNode;
  className?: string;
  size?: "md" | "lg";
}

export function SceneFrame({
  title,
  lede,
  children,
  aside,
  footnote,
  className = "",
  size = "md",
}: SceneFrameProps) {
  return (
    <section className={`scene scene-${size} ${className}`.trim()}>
      <header className="scene-head">
        <div className="scene-heading-copy">
          <h1 className="scene-title">{title}</h1>
          {lede ? <p className="scene-lede">{lede}</p> : null}
        </div>
        {aside ? <div className="scene-aside">{aside}</div> : null}
      </header>
      <div className="scene-body">{children}</div>
      {footnote ? <p className="scene-footnote">{footnote}</p> : null}
    </section>
  );
}
