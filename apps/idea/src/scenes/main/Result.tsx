import { Icon } from "../../components/Icon";
import { SceneFrame } from "../../components/SceneFrame";
import { useDeck } from "../../lib/deckContext";
import { evaluateLevels } from "../../lib/levels";

export function Result() {
  const { atlas, goTo, setLibraryMode } = useDeck();
  const result = evaluateLevels(atlas);
  const l2 = result.checks.find((check) => check.id === "L2");
  const l3 = result.checks.find((check) => check.id === "L3");
  const l4 = result.checks.find((check) => check.id === "L4");

  return (
    <SceneFrame
      title={
        <>
          候选 <span className="accent">{result.candidate}</span>
        </>
      }
      lede={
        <>
          按演示规则逐级过关：L2 通过，L3 未通过，L4 未体现，L5 不成立。它是一份
          <span className="em">候选</span>，不是正式等级。
        </>
      }
      footnote="演示规则 + 单个任务 + 无人工复核 → 只给候选。正式评估还要在 3 个同类任务里稳定成立，并补上复核与交付证据。"
    >
      <div className="result">
        <div className="result-grid">
          <section className="result-card" aria-label="候选等级 L2">
            <div className="result-card-top">
              <span className="result-stamp">候选</span>
            </div>
            <div className="result-letter">{result.candidate}</div>
            <h2 className="result-name">{l2?.name}</h2>
            <p className="result-desc">
              任务在一段长会话里推进，出现多轮工具执行，人频繁在中间纠偏、审批。
            </p>
            <div className="result-evidence">
              <span>
                <strong>{atlas.samples.main.counts.messages}</strong> 条消息
              </span>
              <span>
                <strong>{atlas.actions.totalToolCalls}</strong> 次工具调用
              </span>
              <span>
                <strong>{result.humanEvents}</strong> 个人类事件
              </span>
            </div>
          </section>

          <div className="result-why">
            <div className="result-why-head">
              <h2>为什么没有更高</h2>
              <span className="mono">向上逐级看</span>
            </div>
            <div className="result-why-row">
              <span className="result-why-id">L3</span>
              <div>
                <span className="result-why-title">能力包复用</span>
                <span className="result-why-text">
                  {l3?.conditions[0]?.note}；未见能力包换输入复用；{result.testBuildCount} 次测试
                  / 构建，闭环未单独核验。
                </span>
              </div>
            </div>
            <div className="result-why-row">
              <span className="result-why-id">L4</span>
              <div>
                <span className="result-why-title">任务图与并行</span>
                <span className="result-why-text">
                  样本里看不到任务图、多个独立任务并行或合并后整套检查；判为「未体现」。
                </span>
              </div>
            </div>
            <div className="result-why-row">
              <span className="result-why-id">L5</span>
              <div>
                <span className="result-why-title">目标级自主交付</span>
                <span className="result-why-text">
                  已有目标设定；但未见明确的验收标准与边界，也未见计划修改、长段无人介入、
                  交付 / 审计，更没有三个同类任务。
                </span>
              </div>
            </div>
            <p className="result-why-note">
              {l4?.verdict === "未体现"
                ? "「未体现」是这次没有机会或证据；不是能力上的「不具备」。"
                : null}
            </p>
          </div>
        </div>

        <div className="result-caveats">
          <span>样本内</span>
          <span>单任务</span>
          <span>无人工复核</span>
          <span>能力复用未体现</span>
          <span>并行未体现</span>
          <span>标签库名由 LLM 直出，未人工复核</span>
        </div>

        <div className="result-actions">
          <button
            type="button"
            className="result-action-primary"
            onClick={() => {
              setLibraryMode("human");
              goTo("library", "lib-intro");
            }}
          >
            看标签库怎么建
            <Icon name="arrowRight" size={15} />
          </button>
          <button
            type="button"
            className="result-action-secondary"
            onClick={() => goTo("home")}
          >
            回到封面
          </button>
          <button
            type="button"
            className="result-action-link"
            onClick={() => goTo("main", "climb")}
          >
            重看判定
          </button>
        </div>
      </div>
    </SceneFrame>
  );
}
