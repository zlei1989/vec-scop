import { useMemo } from "react";
import { useDeck } from "../lib/deckContext";
import { numberSemanticEvents, shortText } from "../lib/sequence";
import type { NumberedSemanticEvent } from "../lib/sequence";

function RailRow({
  label,
  kind,
  items,
  selectedEventOrder,
  onSelect,
}: {
  label: string;
  kind: "human" | "assistant";
  items: NumberedSemanticEvent[];
  selectedEventOrder: number;
  onSelect: (order: number) => void;
}) {
  return (
    <div className={`event-rail-row is-${kind}`}>
      <span className="event-rail-kind">
        {label} {items.length}
      </span>
      {items.map(({ event, code }) => {
        const active = event.order === selectedEventOrder;
        return (
          <button
            key={event.order}
            type="button"
            className={`event-pip is-${kind}${active ? " is-active" : ""}`}
            onClick={() => onSelect(event.order)}
            aria-pressed={active}
            title={shortText(event.text ?? "", 64)}
            aria-label={`${label}事件 ${code}：${shortText(event.text ?? "", 36)}`}
          >
            {code}
          </button>
        );
      })}
    </div>
  );
}

export function EventRail() {
  const { atlas, selectedEventOrder, selectEvent } = useDeck();
  const numbered = useMemo(
    () => numberSemanticEvents(atlas.events),
    [atlas.events],
  );
  const human = numbered.filter((item) => item.kind === "human");
  const assistant = numbered.filter((item) => item.kind === "assistant");

  return (
    <div
      className="event-rail"
      role="group"
      aria-label="按角色切换要查看的句子；人类与模型两行数量不同，不是一一配对"
    >
      <div className="event-rail-copy">
        <span className="event-rail-label">换一句</span>
        <span className="event-rail-hint">标签匹配会跟着更新</span>
      </div>
      <div className="event-rail-groups">
        <RailRow
          label="人类"
          kind="human"
          items={human}
          selectedEventOrder={selectedEventOrder}
          onSelect={selectEvent}
        />
        <RailRow
          label="模型"
          kind="assistant"
          items={assistant}
          selectedEventOrder={selectedEventOrder}
          onSelect={selectEvent}
        />
      </div>
    </div>
  );
}
