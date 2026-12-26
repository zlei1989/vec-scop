import { motion } from "motion/react";
import { Icon } from "../../components/Icon";
import { SceneFrame } from "../../components/SceneFrame";
import { useDeck } from "../../lib/deckContext";
import { formatCount } from "../../lib/sequence";

const EXPO_EASE: [number, number, number, number] = [0.16, 1, 0.3, 1];

const LIBRARY_STEPS = [
  { id: "lib-extract", label: "抽取输入" },
  { id: "lib-embed", label: "Qwen3 向量" },
  { id: "lib-umap", label: "UMAP" },
  { id: "lib-density", label: "HDBSCAN" },
  { id: "lib-name", label: "LLM 命名" },
  { id: "lib-store", label: "入库" },
];

export function Overview() {
  const { atlas, libraryData, goTo } = useDeck();
  const counts = atlas.samples.main.counts;
  const actionKinds = atlas.actions.actionCounts.length;
  const callCount = 3;

  const nodes = [
    {
      number: "01",
      name: "取数",
      line: "只读 maas-in / maas-out",
      output: `${callCount} 次调用 · ${callCount * 2} 份日志`,
      target: "raw",
    },
    {
      number: "02",
      name: "归集",
      line: "挂回人、仓库和分支",
      output: "人 · 仓库 · 分支",
      target: "evidence",
    },
    {
      number: "03",
      name: "动作",
      line: "工具调用翻成人话",
      output: `${formatCount(counts.toolCalls ?? 0)} 次 → ${actionKinds} 类动作`,
      target: "actions",
    },
    {
      number: "04",
      name: "语义",
      line: "和标签库比一比",
      output: `${counts.semanticEvents ?? 0} 段话语 → 两座标签库`,
      target: "speech",
    },
    {
      number: "05",
      name: "判定",
      line: "从 L1 往上过关",
      output: "候选 L2",
      target: "gates",
      result: true,
    },
  ];

  return (
    <SceneFrame
      className="overview-page"
      title={
        <>
          整条链，和它的<span className="accent">参照系</span>
        </>
      }
      lede={
        <>
          全量约亿级日志，这里只抽 <span className="em">3 个最终请求</span>做演示：评估过程从混在一起的 maas 日志走到候选等级；第 4
          步用的标签库，由<span className="em">另一条流水线</span>单独构建。点任意一步可以跳进去。
        </>
      }
      footnote="口径：主线只演示样本内 3 次最终请求；标签库 118 / 78 条为示意语料。两类数字不混用，也不外推成全量结论。"
    >
      <div className="overview">
        <div className="pipeline">
          <span className="pipeline-track" aria-hidden="true" />
          <div className="pipeline-nodes">
            {nodes.map((node, index) => (
              <motion.button
                key={node.number}
                type="button"
                className={`pipeline-node${node.result ? " is-result" : ""}`}
                onClick={() => goTo("main", node.target)}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: 0.42,
                  delay: 0.08 + index * 0.06,
                  ease: EXPO_EASE,
                }}
              >
                <span className="pipeline-node-top">
                  <span className="pipeline-dot" aria-hidden="true" />
                  <span className="pipeline-node-num">{node.number}</span>
                </span>
                <span className="pipeline-node-name">{node.name}</span>
                <span className="pipeline-node-line">{node.line}</span>
                <span className="pipeline-node-output">{node.output}</span>
              </motion.button>
            ))}
          </div>
        </div>

        <section
          className="overview-library"
          aria-labelledby="overview-library-title"
        >
          <header className="overview-library-head">
            <span className="overview-library-kicker">另一条流水线</span>
            <h2 id="overview-library-title">标签库构建</h2>
            <span className="overview-library-meta">
              人类 {libraryData.human.totalInputs} · 模型{" "}
              {libraryData.assistant.totalInputs} · 示意语料
            </span>
            <button
              type="button"
              className="overview-library-enter"
              onClick={() => goTo("library", "lib-intro")}
            >
              看这条流水线
              <Icon name="arrowRight" size={14} />
            </button>
          </header>
          <ol className="overview-library-steps">
            {LIBRARY_STEPS.map((step, index) => (
              <li key={step.id}>
                <button
                  type="button"
                  className="overview-library-step"
                  onClick={() => goTo("library", step.id)}
                >
                  <span className="overview-library-step-num mono">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <span>{step.label}</span>
                </button>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </SceneFrame>
  );
}
