import type { AtlasData, AtlasEvent, LibraryKey, SemanticTop } from "./types";

export interface SequenceSegment {
  key: string;
  kind: AtlasEvent["kind"];
  label: string;
  library?: LibraryKey;
  labelId?: string;
  events: AtlasEvent[];
  firstOrder: number;
  lastOrder: number;
}

export function isSemanticEvent(event: AtlasEvent): boolean {
  return event.kind === "human" || event.kind === "assistant";
}

export function semanticEvents(events: AtlasEvent[]): AtlasEvent[] {
  return events.filter(isSemanticEvent);
}

export interface NumberedSemanticEvent {
  event: AtlasEvent;
  kind: "human" | "assistant";
  index: number;
  code: string;
}

/**
 * Chronological semantic events with role-local numbering (H1… / A1…).
 * These numbers identify events inside their own role; Hn and An are not a
 * pair. Human inputs and assistant outputs have different counts.
 */
export function numberSemanticEvents(events: AtlasEvent[]): NumberedSemanticEvent[] {
  let human = 0;
  let assistant = 0;
  const numbered: NumberedSemanticEvent[] = [];
  for (const event of events) {
    if (event.kind === "human") {
      human += 1;
      numbered.push({
        event,
        kind: "human",
        index: human,
        code: `H${human}`,
      });
    } else if (event.kind === "assistant") {
      assistant += 1;
      numbered.push({
        event,
        kind: "assistant",
        index: assistant,
        code: `A${assistant}`,
      });
    }
  }
  return numbered;
}

export function firstSemanticEvent(events: AtlasEvent[]): AtlasEvent {
  const found = events.find(isSemanticEvent);
  if (!found) throw new Error("dataset has no semantic events");
  return found;
}

export function firstSemanticEventOfKind(
  events: AtlasEvent[],
  library: LibraryKey,
): AtlasEvent {
  const found = events.find(
    (event) => isSemanticEvent(event) && event.library === library,
  );
  if (!found) throw new Error(`dataset has no ${library} semantic events`);
  return found;
}

export function mergeSequence(events: AtlasEvent[]): SequenceSegment[] {
  const segments: SequenceSegment[] = [];
  for (const event of events) {
    const previous = segments[segments.length - 1];
    const sameBucket =
      previous &&
      previous.kind === event.kind &&
      previous.label === event.label &&
      (event.library ?? null) === (previous.library ?? null);
    if (previous && sameBucket) {
      previous.events.push(event);
      previous.lastOrder = event.order;
      continue;
    }
    segments.push({
      key: `${event.kind}:${event.label ?? event.order}`,
      kind: event.kind,
      label: event.label ?? "未标注",
      library: event.library,
      labelId: event.labelId,
      events: [event],
      firstOrder: event.order,
      lastOrder: event.order,
    });
  }
  return segments;
}

export function countByLabel(events: AtlasEvent[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const event of events) {
    const label = event.label ?? "未标注";
    counts[label] = (counts[label] ?? 0) + 1;
  }
  return counts;
}

export function humanLabelCounts(atlas: AtlasData): Record<string, number> {
  return countByLabel(atlas.events.filter((event) => event.kind === "human"));
}

export function assistantLabelCounts(atlas: AtlasData): Record<string, number> {
  return countByLabel(atlas.events.filter((event) => event.kind === "assistant"));
}

export function topLabels(event: AtlasEvent): SemanticTop[] {
  return event.top ?? [];
}

export function eventText(event: AtlasEvent): string {
  if (event.kind === "tool") return event.target ? `${event.label}：${event.target}` : event.label ?? "";
  return event.label ?? "";
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes)) return "—";
  if (bytes >= 1_000_000) return `${(bytes / 1_000_000).toFixed(2)} MB`;
  if (bytes >= 1_000) return `${(bytes / 1_000).toFixed(1)} KB`;
  return `${bytes} B`;
}

export function formatCount(value: number): string {
  return new Intl.NumberFormat("zh-CN").format(value);
}

export function shortText(text: string, max = 16): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max)}…` : clean;
}
