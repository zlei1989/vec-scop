import { useMemo } from "react";
import { SceneFrame } from "../../components/SceneFrame";
import { useDeck } from "../../lib/deckContext";
import type { GroupLog, GroupPerson } from "../../lib/types";

function uniqueLogs(person: GroupPerson): GroupLog[] {
  const seen = new Set<string>();
  const logs: GroupLog[] = [];
  for (const repo of person.repos) {
    for (const log of repo.logs) {
      if (seen.has(log.id)) continue;
      seen.add(log.id);
      logs.push(log);
    }
  }
  return logs;
}

function PersonBlock({ person, index }: { person: GroupPerson; index: number }) {
  const logs = uniqueLogs(person);
  const repoCount = person.repos.length;
  const unknownRepos = person.repos.filter((repo) => !repo.branchKnown).length;
  const knownBranches = Array.from(
    new Set(
      person.repos
        .filter((repo) => repo.branchKnown)
        .map((repo) => repo.branch),
    ),
  );
  const branchKnown = repoCount > 0 && unknownRepos === 0;
  const branchLabel = branchKnown ? knownBranches.join(" / ") : "unknown";
  const repoEvidence =
    unknownRepos > 0
      ? "工作目录 / package.json 能识别仓库；日志里没有 branch 查询输出，分支留 unknown"
      : "工作目录 / 文件路径 / package.json 与 git remote 识别仓库；同一 remote 的旧 clone 按 remote 去重";
  return (
    <article
      className={`group-person${person.excluded ? " is-excluded" : ""}`}
      style={{ animationDelay: `${index * 90}ms` }}
    >
      <header className="group-person-head">
        <span className="group-person-dot" aria-hidden="true" />
        <h2 className="group-person-name">{person.name}</h2>
        <span className="group-person-role">{person.role}</span>
        <span className="group-person-erp mono">{person.erp}</span>
      </header>

      {person.excluded ? (
        <div className="group-excluded">
          <span className="group-excluded-label">没有研发仓库</span>
          <span>{person.reason}</span>
        </div>
      ) : (
        <div className="group-person-body">
          <div className="group-repos">
            <div className="group-col-label">
              <span>仓库 / 分支</span>
              <span className="group-col-meta mono">{repoCount} 个仓库</span>
            </div>
            <div className="group-repo">
              <div className="group-repo-head">
                <span className="group-repo-tick" aria-hidden="true" />
                <span className="group-repo-name">仓库</span>
                <span className="group-repo-kind">聚合</span>
                <span className="group-branch-wrap">
                  <span className="group-branch-label">分支</span>
                  {branchKnown ? (
                    <span className="group-branch">{branchLabel}</span>
                  ) : (
                    <span className="group-unknown">unknown</span>
                  )}
                </span>
              </div>
              <div className="group-repo-evidence">
                <span>{repoEvidence}</span>
              </div>
            </div>
          </div>

          <div className="group-logs">
            <div className="group-col-label">
              <span>日志集</span>
              <span className="group-col-meta mono">
                {logs.length} {logs.length === 1 ? "份" : "份"}
              </span>
            </div>
            {logs.map((log) => (
              <div className="group-log" key={log.id}>
                <div className="group-log-head">
                  <span className="group-log-kind">
                    {log.kind === "session" ? "session" : "trace"}
                  </span>
                  <span className="group-log-name mono">{log.name}</span>
                </div>
                <div className="group-log-meta">
                  <span>{log.messages} {log.unit ?? "条消息"}</span>
                  <span>{log.toolCalls} 次调用</span>
                </div>
                <p className="group-log-note">{log.note}</p>
              </div>
            ))}
            {!logs.length ? (
              <div className="group-log is-empty">没有可用日志集</div>
            ) : null}
          </div>
        </div>
      )}
    </article>
  );
}

export function GroupTree() {
  const { atlas } = useDeck();
  const { people, coverage, note } = atlas.grouping;

  const order = useMemo(() => {
    const main = people.filter((person) => person.id === "A");
    const rest = people.filter((person) => person.id !== "A");
    return [...main, ...rest];
  }, [people]);

  return (
    <SceneFrame
      title={
        <>
          挂回<span className="accent">树上</span>
        </>
      }
      lede={
        <>
          工程师 A 的这一次调用归集到 <span className="em">2 个仓库</span>
          ，分支均为 main；工程师 B 归集到 1 个仓库，
          <span className="em">分支证据缺失</span>。树的形状由日志里的证据决定，不靠补全。
        </>
      }
      footnote={note}
    >
      <div className="group-tree">
        {order.map((person, index) => (
          <PersonBlock key={person.id} person={person} index={index} />
        ))}

        <div className="group-coverage">
          <span className="coverage-scope">样本内</span>
          {coverage.map((item) => (
            <div className="coverage-item" key={item.label}>
              <span className="coverage-label">{item.label}</span>
              <span className="coverage-value">{item.value}</span>
            </div>
          ))}
        </div>
      </div>
    </SceneFrame>
  );
}
