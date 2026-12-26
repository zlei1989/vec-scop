import type { FlowKey } from "./lib/types";

export interface SceneMeta {
  id: string;
  title: string;
  nav: string;
  chapter: string;
  nextLabel?: string;
}

export interface FlowMeta {
  key: FlowKey;
  label: string;
  short: string;
  chapters: string[];
  scenes: SceneMeta[];
}

export const FLOWS: Record<FlowKey, FlowMeta> = {
  home: {
    key: "home",
    label: "首页",
    short: "首页",
    chapters: ["首页"],
    scenes: [
      { id: "cover", title: "从日志，到等级", nav: "首页", chapter: "首页" },
    ],
  },
  main: {
    key: "main",
    label: "评估过程",
    short: "主线",
    chapters: ["序", "01 取数", "02 归集", "03 动作", "04 语义", "05 判定"],
    scenes: [
      { id: "overview", title: "整条链，和它的参照系", nav: "总览", chapter: "序" },
      { id: "raw", title: "两份日志，一次调用", nav: "一次调用", chapter: "01 取数" },
      { id: "dedupe", title: "只读两份，剥掉重叠", nav: "重叠", chapter: "01 取数" },
      { id: "shape", title: "一条代表结构，长这样", nav: "结构", chapter: "01 取数" },
      { id: "evidence", title: "人、仓库、分支，从哪里来", nav: "证据", chapter: "02 归集" },
      { id: "tree", title: "挂回树上", nav: "归集", chapter: "02 归集" },
      { id: "actions", title: "工具调用，翻译成人话", nav: "规则", chapter: "03 动作" },
      { id: "speech", title: "人说的和模型说的，都要打标", nav: "话语", chapter: "04 语义" },
      { id: "embed", title: "把一句话，变成 1024 个数字", nav: "向量", chapter: "04 语义" },
      { id: "umap", title: "把 1024 维，摊成一张图", nav: "UMAP", chapter: "04 语义" },
      { id: "match", title: "和标签库比一比", nav: "匹配", chapter: "04 语义" },
      { id: "sequence", title: "于是，有了一条顺序数组", nav: "数组", chapter: "04 语义" },
      { id: "gates", title: "五级门槛，先摆在桌上", nav: "门槛", chapter: "05 判定" },
      { id: "climb", title: "从 L1 往上，逐级过关", nav: "过关", chapter: "05 判定" },
      { id: "result", title: "候选 L2", nav: "结论", chapter: "05 判定" },
    ],
  },
  library: {
    key: "library",
    label: "标签库构建",
    short: "标签库",
    chapters: ["标签库构建"],
    scenes: [
      { id: "lib-intro", title: "另一条流水线：标签库", nav: "起点", chapter: "标签库构建" },
      { id: "lib-extract", title: "先把输入抽出来", nav: "抽取", chapter: "标签库构建" },
      { id: "lib-embed", title: "全部变成向量", nav: "向量", chapter: "标签库构建" },
      { id: "lib-umap", title: "UMAP：把 1024 维摊开", nav: "UMAP", chapter: "标签库构建" },
      { id: "lib-density", title: "HDBSCAN：先看密度", nav: "密度", chapter: "标签库构建" },
      { id: "lib-clusters", title: "HDBSCAN：簇与噪声", nav: "分簇", chapter: "标签库构建" },
      { id: "lib-name", title: "让 LLM 给每簇起名", nav: "命名", chapter: "标签库构建" },
      { id: "lib-store", title: "存起来，成为标签库", nav: "入库", chapter: "标签库构建" },
    ],
  },
  standard: {
    key: "standard",
    label: "评估标准",
    short: "标准",
    chapters: ["评估标准"],
    scenes: [
      {
        id: "assessment-overview",
        title: "评分标准：五级怎么分",
        nav: "评分标准",
        chapter: "评估标准",
      },
      {
        id: "standard-l1",
        title: "L1：AI 辅助程序员",
        nav: "L1",
        chapter: "评估标准",
      },
      {
        id: "standard-l2",
        title: "L2：对话式 AI 程序员",
        nav: "L2",
        chapter: "评估标准",
      },
      {
        id: "standard-l3",
        title: "L3：工程化 AI 程序员",
        nav: "L3",
        chapter: "评估标准",
      },
      {
        id: "standard-l4",
        title: "L4：AI 并行交付工程师",
        nav: "L4",
        chapter: "评估标准",
      },
      {
        id: "standard-l5",
        title: "L5：AI 自主交付工程师",
        nav: "L5",
        chapter: "评估标准",
      },
      {
        id: "standard-appendix",
        title: "附录：参考资料与证据边界",
        nav: "附录",
        chapter: "评估标准",
      },
    ],
  },
};

export const FLOW_ORDER: FlowKey[] = ["home", "main", "standard", "library"];

export function findSceneIndex(flow: FlowKey, sceneId: string): number {
  const index = FLOWS[flow].scenes.findIndex((scene) => scene.id === sceneId);
  return index >= 0 ? index : 0;
}

export function hashFor(flow: FlowKey, sceneId: string): string {
  // The standalone home is the site root: no hash.
  if (flow === "home") return "";
  return `#/${flow}/${sceneId}`;
}

export interface ParsedHash {
  flow: FlowKey;
  sceneId: string;
  index: number;
}

export function parseHash(hash: string): ParsedHash | null {
  const raw = hash.replace(/^#\/?/, "").trim();
  if (!raw) return { flow: "home", sceneId: "cover", index: 0 };
  // Legacy home address; App rewrites it to the site root.
  if (raw === "main/cover") return { flow: "home", sceneId: "cover", index: 0 };
  const [flowPart, scenePart] = raw.split("/");
  if (!(flowPart in FLOWS)) return null;
  const flow = flowPart as FlowKey;
  const scenes = FLOWS[flow].scenes;
  const index = scenePart ? scenes.findIndex((scene) => scene.id === scenePart) : 0;
  if (index < 0) return null;
  return { flow, sceneId: scenes[index].id, index };
}
