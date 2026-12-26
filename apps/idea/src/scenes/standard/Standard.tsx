import type { CSSProperties } from "react";
import { SceneFrame } from "../../components/SceneFrame";
import { useDeck } from "../../lib/deckContext";
import {
  CHAPTER_ONE,
  LEVEL_PAGES,
  REFERENCE_GROUPS,
  type LevelPage,
} from "./data";

function ScoreStandard() {
  return (
    <SceneFrame
      className="standard-page even-page"
      title={
        <>
          评分标准：<span className="accent">五级怎么分</span>
        </>
      }
      lede={CHAPTER_ONE.lede}
    >
      <div className="standard-score">
        <div className="standard-positions" aria-label="看四个位置">
          {CHAPTER_ONE.positions.map((position) => (
            <div className="standard-position" key={position.label}>
              <span className="standard-position-label">{position.label}</span>
              <span className="standard-position-note">{position.note}</span>
            </div>
          ))}
        </div>

        <p className="standard-score-bridge">
          把四个位置放到同一项任务里看，按 L1–L5 排开，就是下面这张五级评分表。
        </p>

        <div className="standard-levels-wrap">
          <table className="standard-levels">
            <thead>
              <tr>
                <th>等级 / 角色</th>
                <th>AI 做到哪一步</th>
                <th>人负责什么</th>
                <th>主要瓶颈</th>
              </tr>
            </thead>
            <tbody>
              {CHAPTER_ONE.rows.map((row) => (
                <tr key={row.level}>
                  <td>
                    <span className="standard-level-id">{row.level}</span>
                    <span className="standard-level-role">{row.role}</span>
                  </td>
                  <td data-label="AI 做到哪一步">{row.ai}</td>
                  <td data-label="人负责什么">{row.human}</td>
                  <td data-label="主要瓶颈">{row.limit}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="standard-score-band">
          <div className="standard-rule">
            <span className="standard-small-label">定级规则</span>
            <p>{CHAPTER_ONE.rule}</p>
          </div>
          <div className="standard-eval">
            <span className="standard-small-label">一次完整评估</span>
            <div className="standard-eval-actions">
              {CHAPTER_ONE.actions.map((action, index) => (
                <span className="standard-eval-action" key={action}>
                  {action}
                  {index < CHAPTER_ONE.actions.length - 1 ? (
                    <span className="standard-eval-arrow" aria-hidden="true">
                      →
                    </span>
                  ) : null}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </SceneFrame>
  );
}

function LevelChapter({ data }: { data: LevelPage }) {
  return (
    <SceneFrame
      className="standard-page level-page"
      title={
        <>
          <span className="accent">{data.level}</span>：{data.name}
        </>
      }
      lede={data.quote}
    >
      <div className="standard-level">
        <p className="standard-pass">
          <span className="standard-pass-label">过关线</span>
          <span>{data.passLine}</span>
        </p>

        <div className="standard-level-grid">
          <section className="standard-col" aria-label="接到任务">
            <h2 className="standard-col-title">接到任务</h2>
            <ol className="standard-steps">
              {data.steps.map((step, index) => (
                <li
                  className="standard-step"
                  key={step.title}
                  style={{ "--step-index": index } as CSSProperties}
                >
                  <span className="standard-step-index">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <div className="standard-step-card">
                    <h3 className="standard-step-title">{step.title}</h3>
                    <p className="standard-step-note">{step.note}</p>
                  </div>
                </li>
              ))}
            </ol>
          </section>

          <section className="standard-col" aria-label="工具要会">
            <h2 className="standard-col-title">工具要会</h2>
            <div className="standard-tools">
              {data.tools.map((tool) => (
                <div className="standard-tool" key={tool.label}>
                  <h3>{tool.label}</h3>
                  <p>{tool.note}</p>
                  <p className="standard-reps">{tool.reps}</p>
                </div>
              ))}
            </div>
          </section>

          <section className="standard-col" aria-label="模型日志">
            <h2 className="standard-col-title">模型日志</h2>
            <dl className="standard-logs">
              {data.logs.map((log) => (
                <div className="standard-log" key={log.label}>
                  <dt>{log.label}</dt>
                  <dd>{log.note}</dd>
                </div>
              ))}
            </dl>
          </section>
        </div>

        <div className="standard-level-foot">
          <p className="standard-level-note">
            <span className="standard-small-label">评分要点</span>
            <span>{data.score}</span>
          </p>
          <p className="standard-level-next">
            <span className="standard-small-label">{data.nextLabel}</span>
            <span>{data.next}</span>
          </p>
        </div>
      </div>
    </SceneFrame>
  );
}

function AppendixChapter() {
  return (
    <SceneFrame
      className="standard-page even-page"
      title={
        <>
          <span className="standard-title-phrase">附录：参考资料</span>
          <wbr />
          <span className="standard-title-phrase">
            与<span className="accent">证据边界</span>
          </span>
        </>
      }
      lede="平台存在、论文结果和真正可交付，是三件不同的事——这条边界有公开研究资料支撑。"
    >
      <div className="standard-appendix">
        <div className="standard-refs">
          {[REFERENCE_GROUPS.slice(0, 3), REFERENCE_GROUPS.slice(3)].map(
            (groups, columnIndex) => (
              <div className="standard-ref-column" key={columnIndex}>
                {groups.map((group) => (
                  <section className="standard-ref-group" key={group.title}>
                    <h2>{group.title}</h2>
                    <ul>
                      {group.refs.map((ref) => (
                        <li key={ref.href}>
                          <span className="standard-ref-who">{ref.who}</span>
                          <a href={ref.href} target="_blank" rel="noreferrer">
                            {ref.title}
                          </a>
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
            ),
          )}
      </div>
      </div>
    </SceneFrame>
  );
}

export function Standard() {
  const { scene } = useDeck();
  if (scene.id === "assessment-overview") return <ScoreStandard />;
  if (scene.id === "standard-appendix") return <AppendixChapter />;
  const level = LEVEL_PAGES[scene.id];
  if (level) return <LevelChapter data={level} />;
  return <ScoreStandard />;
}
