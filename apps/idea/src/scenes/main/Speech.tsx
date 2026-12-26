import { useMemo } from "react";
import { Icon } from "../../components/Icon";
import { SceneFrame } from "../../components/SceneFrame";
import { useDeck } from "../../lib/deckContext";
import { numberSemanticEvents } from "../../lib/sequence";
import type { AtlasEvent } from "../../lib/types";
import type { NumberedSemanticEvent } from "../../lib/sequence";

function sourceMark(event: AtlasEvent): string {
  if (event.via === "tool_answer") return "工具内回答";
  if (event.via === "plan_approval") return "计划批准";
  if (event.msg === "final") return "最终回答";
  return `msg ${event.msg}`;
}

interface EventListProps {
  title: string;
  kind: "human" | "assistant";
  events: NumberedSemanticEvent[];
  selectedOrder: number;
  onSelect: (order: number) => void;
}

function EventList({ title, kind, events, selectedOrder, onSelect }: EventListProps) {
  return (
    <section className="speech-list" aria-label={`${title}，共 ${events.length} 个事件`}>
      <header className="speech-list-head">
        <span className="speech-list-title">
          <span className={`speech-list-dot is-${kind}`} aria-hidden="true" />
          {title}
        </span>
        <span className="speech-list-count mono">{events.length} 段</span>
      </header>
      <div className="speech-rows">
        {events.map(({ event, code }) => {
          const active = event.order === selectedOrder;
          return (
            <button
              key={event.order}
              type="button"
              className={`speech-row is-${kind}${active ? " is-active" : ""}`}
              onClick={() => onSelect(event.order)}
              aria-pressed={active}
              title={event.text}
            >
              <span className="speech-row-index mono">{code}</span>
              <span className="speech-row-text">{event.text}</span>
              <span className="speech-row-source">{sourceMark(event)}</span>
              <span className="speech-row-pending">待标注</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

export function Speech() {
  const {
    atlas,
    libraryData,
    selectedEventOrder,
    selectEvent,
    setLibraryMode,
    goTo,
  } = useDeck();

  const numbered = useMemo(
    () => numberSemanticEvents(atlas.events),
    [atlas.events],
  );
  const human = numbered.filter((item) => item.kind === "human");
  const assistant = numbered.filter((item) => item.kind === "assistant");

  return (
    <SceneFrame
      title={
        <>
          人说的和模型说的，<span className="accent">都要打标</span>
        </>
      }
      lede={
        <>
          工具调用已有动作标签；人的输入和模型输出还没有语义标签。它们分别和两张标签库比对；
          <span className="em">两列各自计数，不按轮次配对</span>
          。点任意一行，后面的向量、UMAP 和匹配都跟着换。
        </>
      }
      footnote="「人类输入」不只有 role=user：工具内的人工回答与计划批准也算。模型输出只取可见文本，不取 reasoning。人类 H1–H7 与模型输出 A1–A8 是各自角色内的序号，不一一配对。"
    >
      <div className="speech">
        <div className="speech-libraries" aria-label="标签库参照系">
          <span className="speech-libraries-label">参照系 · 另一条流水线</span>
          <button
            type="button"
            className="speech-library"
            onClick={() => {
              setLibraryMode("human");
              goTo("library", "lib-intro");
            }}
          >
            <span className="speech-library-name">人类话语标签库</span>
            <span className="speech-library-meta">
              {libraryData.human.clusterCount} 标签 · {libraryData.human.totalInputs} 条示意输入
            </span>
            <Icon name="arrowRight" size={13} />
          </button>
          <button
            type="button"
            className="speech-library"
            onClick={() => {
              setLibraryMode("assistant");
              goTo("library", "lib-intro");
            }}
          >
            <span className="speech-library-name">模型话语标签库</span>
            <span className="speech-library-meta">
              {libraryData.assistant.clusterCount} 标签 · {libraryData.assistant.totalInputs} 条示意正文
            </span>
            <Icon name="arrowRight" size={13} />
          </button>
        </div>

        <div className="speech-lists">
          <EventList
            title="人类输入"
            kind="human"
            events={human}
            selectedOrder={selectedEventOrder}
            onSelect={selectEvent}
          />
          <EventList
            title="模型输出"
            kind="assistant"
            events={assistant}
            selectedOrder={selectedEventOrder}
            onSelect={selectEvent}
          />
        </div>
      </div>
    </SceneFrame>
  );
}
