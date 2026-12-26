import type { AtlasEvent } from "../lib/types";

function sourceLabel(event: AtlasEvent): string {
  if (event.msg === "final") return "响应 · 最终回答";
  if (event.via === "tool_answer") return `工具内回答 · msg ${event.msg}`;
  if (event.via === "plan_approval") return `计划批准 · msg ${event.msg}`;
  if (event.via === "response") return "响应 · 最终回答";
  return `msg ${event.msg}`;
}

interface EventCardProps {
  event: AtlasEvent;
  matched?: boolean;
  compact?: boolean;
  accentColor?: string;
}

export function EventCard({
  event,
  matched = false,
  compact = false,
  accentColor,
}: EventCardProps) {
  const isHuman = event.kind === "human";
  const color = accentColor ?? (isHuman ? "var(--red)" : "var(--ochre)");
  return (
    <article
      className={`event-card${compact ? " is-compact" : ""} ${
        isHuman ? "is-human" : "is-assistant"
      }`}
      style={{ ["--event-accent" as string]: color }}
    >
      <header className="event-card-head">
        <span className="event-card-kind">
          <span className="event-card-mark" aria-hidden="true" />
          {isHuman ? "人类输入" : "模型输出"}
        </span>
        <span className="event-card-source mono">{sourceLabel(event)}</span>
      </header>
      <p className="event-card-text">{event.text ?? ""}</p>
      <footer className="event-card-foot">
        <span className="event-card-chars mono">
          {event.chars ?? event.text?.length ?? 0} 字
        </span>
        {matched ? (
          <span className="event-card-label is-matched" aria-label={`标签：${event.label}`}>
            {event.label}
          </span>
        ) : (
          <span className="event-card-label is-pending">待匹配</span>
        )}
      </footer>
    </article>
  );
}
