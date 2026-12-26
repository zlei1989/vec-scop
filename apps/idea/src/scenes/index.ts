import type { ComponentType } from "react";
import type { FlowKey } from "../lib/types";
import { PlaceholderScene } from "../components/PlaceholderScene";
import { Cover } from "./main/Cover";
import { Overview } from "./main/Overview";
import { Raw } from "./main/Raw";
import { Dedupe } from "./main/Dedupe";
import { Shape } from "./main/Shape";
import { Evidence } from "./main/Evidence";
import { GroupTree } from "./main/GroupTree";
import { ToolRules } from "./main/ToolRules";
import { Speech } from "./main/Speech";
import { Embed } from "./main/Embed";
import { Umap } from "./main/Umap";
import { Match } from "./main/Match";
import { SequenceScene } from "./main/SequenceScene";
import { Gates } from "./main/Gates";
import { Climb } from "./main/Climb";
import { Result } from "./main/Result";
import { LibIntro } from "./library/LibIntro";
import { LibExtract } from "./library/LibExtract";
import { LibEmbed } from "./library/LibEmbed";
import { LibUmap } from "./library/LibUmap";
import { LibDensity } from "./library/LibDensity";
import { LibClusters } from "./library/LibClusters";
import { LibName } from "./library/LibName";
import { LibStore } from "./library/LibStore";
import { Standard } from "./standard/Standard";

export type SceneComponent = ComponentType;

/**
 * Scene components are registered here. Every scene in FLOWS has a real
 * component in the finished build; PlaceholderScene is only a safety fallback.
 */
export const SCENE_COMPONENTS: Record<FlowKey, Record<string, SceneComponent>> = {
  home: {
    cover: Cover,
  },
  main: {
    overview: Overview,
    raw: Raw,
    dedupe: Dedupe,
    shape: Shape,
    evidence: Evidence,
    tree: GroupTree,
    actions: ToolRules,
    speech: Speech,
    embed: Embed,
    umap: Umap,
    match: Match,
    sequence: SequenceScene,
    gates: Gates,
    climb: Climb,
    result: Result,
  },
  library: {
    "lib-intro": LibIntro,
    "lib-extract": LibExtract,
    "lib-embed": LibEmbed,
    "lib-umap": LibUmap,
    "lib-density": LibDensity,
    "lib-clusters": LibClusters,
    "lib-name": LibName,
    "lib-store": LibStore,
  },
  standard: {
    "assessment-overview": Standard,
    "standard-l1": Standard,
    "standard-l2": Standard,
    "standard-l3": Standard,
    "standard-l4": Standard,
    "standard-l5": Standard,
    "standard-appendix": Standard,
  },
};

export function getSceneComponent(flow: FlowKey, sceneId: string): SceneComponent {
  return SCENE_COMPONENTS[flow][sceneId] ?? PlaceholderScene;
}
