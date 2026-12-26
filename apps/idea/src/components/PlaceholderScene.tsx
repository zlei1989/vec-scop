import { useDeck } from "../lib/deckContext";
import { SceneFrame } from "./SceneFrame";

export function PlaceholderScene() {
  const { scene } = useDeck();
  return (
    <SceneFrame
      title={
        <>
          {scene.title}
          <span className="accent">。</span>
        </>
      }
      lede="这一幕还在排版。"
    >
      <div className="placeholder-block">
        <span>STAGE / {scene.id}</span>
      </div>
    </SceneFrame>
  );
}
