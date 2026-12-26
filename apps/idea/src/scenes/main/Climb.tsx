import { Icon } from "../../components/Icon";
import { SceneFrame } from "../../components/SceneFrame";
import { useDeck } from "../../lib/deckContext";
import { evaluateLevels, type ConditionState, type LevelCheck } from "../../lib/levels";

function statusIcon(check: LevelCheck): "check" | "close" | "dash" {
  if (check.status === "base" || check.status === "pass") return "check";
  if (check.status === "unseen") return "dash";
  return "close";
}

const conditionLabels: Record<ConditionState, string> = {
  yes: "是",
  no: "否",
  partial: "部分",
  unknown: "未知",
};

export function Climb() {
  const { atlas } = useDeck();
  const result = evaluateLevels(atlas);
  const ladder = [...result.checks].reverse();

  return (
    <SceneFrame
      title={
        <>
          从 L1 往上，<span className="accent">逐级过关</span>
        </>
      }
      lede={
        <>
          从 L1 往上逐级对照；这次只评<span className="em">一个任务</span>
          ，结论只能叫候选。
        </>
      }
    >
      <div className="climb">
        <div className="climb-left">
          <div className="climb-arrow">
            <span className="climb-arrow-line" aria-hidden="true" />
            <span>从 L1 往上</span>
          </div>
          <ol className="climb-ladder">
            {ladder.map((check) => (
              <li
                key={check.id}
                className={`climb-step is-${check.status}${
                  check.id === result.candidate ? " is-candidate" : ""
                }`}
              >
                <span className="climb-step-marker">
                  <Icon name={statusIcon(check)} size={14} />
                </span>
                <span className="climb-step-id">{check.id}</span>
                <span className="climb-step-name">{check.name}</span>
                <span className="climb-step-verdict">{check.verdict}</span>
              </li>
            ))}
          </ol>
          <div className="climb-candidate">
            <span className="climb-candidate-kicker">停在</span>
            <span className="climb-candidate-level">{result.candidate}</span>
            <span className="climb-candidate-meta">
              单任务 · 未经人工复核
            </span>
          </div>
        </div>

        <div className="climb-right">
          <div className="climb-checks-head">
            <span>逐级看到的条件</span>
            <span className="mono">1 个任务 · 1 段会话</span>
          </div>
          {result.checks.map((check) => (
            <section
              key={check.id}
              className={`climb-check is-${check.status}`}
              aria-label={`${check.id} ${check.name}：${check.verdict}`}
            >
              <header className="climb-check-head">
                <span className="climb-check-id">{check.id}</span>
                <span className="climb-check-name">{check.name}</span>
                <span className="climb-check-verdict">{check.verdict}</span>
              </header>
              <ul className="climb-conditions">
                {check.conditions.map((condition) => (
                  <li key={condition.text} className={`is-${condition.state}`}>
                    <span className="climb-condition-mark" aria-hidden="true" />
                    <span className="climb-condition-text">
                      {condition.text}
                      {condition.note ? (
                        <span className="climb-condition-note"> · {condition.note}</span>
                      ) : null}
                    </span>
                    <span className="climb-condition-state">
                      {conditionLabels[condition.state]}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </SceneFrame>
  );
}
