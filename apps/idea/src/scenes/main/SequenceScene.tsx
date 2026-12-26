import { useMemo } from "react";
import { Plate } from "../../components/Plate";
import { SceneFrame } from "../../components/SceneFrame";
import { useDeck } from "../../lib/deckContext";
import { mergeSequence, shortText } from "../../lib/sequence";
import type { AtlasEvent } from "../../lib/types";

const kindLabel: Record<string, string> = {
  human: "人类",
  assistant: "模型",
  tool: "工具",
};

function EventLine({ event }: { event: AtlasEvent }) {
  const isTool = event.kind === "tool";
  return (
    <div className="sequence-detail-row">
      <span className="sequence-detail-order mono">{String(event.order).padStart(3, "0")}</span>
      <span className={`sequence-detail-kind is-${event.kind}`}>
        {kindLabel[event.kind]}
      </span>
      <span className="sequence-detail-label">{isTool ? event.label : event.label}</span>
      <span className="sequence-detail-target">
        {isTool ? event.target : shortText(event.text ?? "", 56)}
      </span>
    </div>
  );
}

export function SequenceScene() {
  const { atlas, libraryData } = useDeck();
  const segments = useMemo(() => mergeSequence(atlas.events), [atlas.events]);

  const labelColors = useMemo(() => {
    const map = new Map<string, string>();
    for (const section of [libraryData.human, libraryData.assistant]) {
      for (const label of section.labels) map.set(label.id, label.color);
    }
    for (const item of atlas.actions.actionCounts) map.set(item.label, item.color);
    return map;
  }, [atlas.actions.actionCounts, libraryData]);

  const counts = useMemo(() => {
    return atlas.events.reduce(
      (acc, event) => {
        acc[event.kind] += 1;
        return acc;
      },
      { human: 0, assistant: 0, tool: 0 },
    );
  }, [atlas.events]);

  const visibleEvents = atlas.events.slice(0, 3);

  return (
    <SceneFrame
      title={
        <>
          于是，有了一条<span className="accent">顺序数组</span>
        </>
      }
      lede={
        <>
          把人类输入、模型输出和工具调用按时间顺序排开；
          <span className="em">合并连续同类</span>只是显示层，展开就是完整数组。
        </>
      }
      footnote={`合并显示只影响阅读；原始顺序 ${atlas.events.length} 个事件仍可展开。标签是语义索引，不是等级证据。`}
    >
      <div className="sequence">
        <div className="sequence-side">
          <div className="sequence-summary">
            <div className="sequence-summary-main">
              <span className="sequence-summary-num">{atlas.events.length}</span>
              <span>个事件</span>
            </div>
            <div className="sequence-summary-sub">
              <span className="sequence-summary-arrow">→</span>
              <span className="sequence-summary-num">{segments.length}</span>
              <span>段合并显示</span>
            </div>
          </div>

          <ul className="sequence-kinds">
            <li>
              <span className="sequence-kind-dot is-human" />
              人类 <span className="mono">{counts.human}</span>
            </li>
            <li>
              <span className="sequence-kind-dot is-assistant" />
              模型 <span className="mono">{counts.assistant}</span>
            </li>
            <li>
              <span className="sequence-kind-dot is-tool" />
              工具 <span className="mono">{counts.tool}</span>
            </li>
          </ul>

          <div className="sequence-mini">
            <span className="sequence-mini-label">数组前几项</span>
            <ol>
              {visibleEvents.map((event) => (
                <li key={event.order}>
                  <span className="mono">{String(event.order).padStart(3, "0")}</span>
                  <span>{event.kind === "tool" ? event.label : `${kindLabel[event.kind]} · ${event.label}`}</span>
                </li>
              ))}
            </ol>
          </div>

          <p className="sequence-note">
            顺序数组是第 5 步的输入；它保留角色、标签、对象与证据位置。系统提示、注入消息、工具结果正文与
            reasoning 不在这里。
          </p>
        </div>

        <div className="sequence-main">
          <Plate
            tone="paper"
            label="顺序数组 · 合并显示"
            note={`${atlas.events.length} 个事件 / ${segments.length} 段`}
            className="sequence-plate"
          >
            <div className="sequence-scroll" tabIndex={0} aria-label="按时间顺序合并显示的顺序数组">
              {segments.map((segment, index) => {
                const first = segment.events[0];
                const color =
                  (segment.kind === "tool"
                    ? labelColors.get(segment.label)
                    : segment.labelId
                      ? labelColors.get(segment.labelId)
                      : undefined) ?? "var(--ink)";
                return (
                  <details key={`${segment.key}-${segment.firstOrder}`} className="sequence-segment">
                    <summary className="sequence-summary-row">
                      <span className="sequence-number mono">
                        {String(index + 1).padStart(2, "0")}
                      </span>
                      <span
                        className={`sequence-kind is-${segment.kind}`}
                      >
                        {kindLabel[segment.kind]}
                      </span>
                      <span className="sequence-label" style={{ color }}>
                        {segment.label}
                      </span>
                      <span className="sequence-target">
                        {segment.kind === "tool"
                          ? `${first.target ?? ""}${segment.events.length > 1 ? ` 等 ${segment.events.length} 项` : ""}`
                          : shortText(first.text ?? "", 30)}
                      </span>
                      {segment.events.length > 1 ? (
                        <span className="sequence-mult mono">×{segment.events.length}</span>
                      ) : null}
                    </summary>
                    <div className="sequence-details">
                      {segment.events.map((event: AtlasEvent) => (
                        <EventLine key={event.order} event={event} />
                      ))}
                    </div>
                  </details>
                );
              })}
            </div>
          </Plate>
        </div>
      </div>
    </SceneFrame>
  );
}
