import { SceneFrame } from "../../components/SceneFrame";
import { useDeck } from "../../lib/deckContext";

const typeLabels: Record<string, string> = {
  direct: "直接字段",
  tool: "工具输出",
  inferred: "文本推断",
};

export function Evidence() {
  const { atlas } = useDeck();
  const { evidenceRows } = atlas.grouping;

  return (
    <SceneFrame
      title={
        <>
          人、仓库、分支，<span className="accent">从哪里来</span>
        </>
      }
      lede={
        <>
          以下都是样本内计数。日志里没有 repo / branch
          的结构化字段；它们从请求头、工作目录、工具输出和文件路径里
          <span className="em">推断</span>出来，所以要标明证据强弱。
        </>
      }
      footnote="检索用的会话键：只读 maas 时没有稳定的会话字段，检索键只写 trace，不用目录前缀冒充 session。"
    >
      <div className="evidence">
        <div className="evidence-table" role="table" aria-label="归集证据（样本内）">
          <div className="evidence-head" role="row">
            <span role="columnheader">字段</span>
            <span role="columnheader">抽到了什么</span>
            <span role="columnheader">从哪来</span>
            <span role="columnheader">证据类型</span>
          </div>
          {evidenceRows.map((row, index) => (
            <div
              className="evidence-row"
              role="row"
              key={row.field}
              style={{ animationDelay: `${index * 65}ms` }}
            >
              <span className="evidence-field" role="rowheader">
                {row.field}
              </span>
              <div className="evidence-value-cell" role="cell">
                <span className="evidence-value">{row.value}</span>
                <span className="evidence-note">{row.note}</span>
              </div>
              <span className="evidence-from" role="cell">
                {row.from}
              </span>
              <span role="cell" className={`evidence-type is-${row.type}`}>
                <span className="evidence-type-dot" aria-hidden="true" />
                {typeLabels[row.type] ?? row.type}
              </span>
            </div>
          ))}
        </div>

        <div className="evidence-priority">
          <span className="evidence-priority-label">证据优先级</span>
          <ol className="evidence-priority-list">
            <li>
              <span className="evidence-priority-num">01</span>
              显式字段
            </li>
            <li>
              <span className="evidence-priority-num">02</span>
              工具输出
            </li>
            <li>
              <span className="evidence-priority-num">03</span>
              文本推断
            </li>
            <li>
              <span className="evidence-priority-num">04</span>
              unknown
            </li>
          </ol>
          <span className="evidence-priority-note">
            没有证据就写 unknown；不要用目录前缀、文件名或猜测补齐。
          </span>
        </div>
      </div>
    </SceneFrame>
  );
}
