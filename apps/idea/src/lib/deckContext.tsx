import { createContext, useContext } from "react";
import type { FlowMeta, SceneMeta } from "../deck";
import type {
  AtlasData,
  AtlasEvent,
  FlowKey,
  LibraryData,
  LibraryKey,
} from "./types";

export type OverlayKey = "directory" | null;

export interface DeckContextValue {
  flow: FlowKey;
  scene: SceneMeta;
  sceneIndex: number;
  sceneCount: number;
  flowMeta: FlowMeta;
  atlas: AtlasData;
  libraryData: LibraryData;
  selectedEvent: AtlasEvent;
  selectedEventOrder: number;
  selectEvent: (order: number) => void;
  libraryMode: LibraryKey;
  setLibraryMode: (mode: LibraryKey) => void;
  goNext: () => void;
  goPrev: () => void;
  goTo: (flow: FlowKey, sceneId?: string) => void;
  switchFlow: (flow: FlowKey) => void;
  replay: () => void;
  overlay: OverlayKey;
  openDirectory: () => void;
  closeOverlay: () => void;
  isFullscreen: boolean;
  toggleFullscreen: () => void;
}

export const DeckContext = createContext<DeckContextValue | null>(null);

export function useDeck(): DeckContextValue {
  const value = useContext(DeckContext);
  if (!value) throw new Error("useDeck must be used inside DeckContext.Provider");
  return value;
}
