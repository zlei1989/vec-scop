import { SceneFrame } from "../../components/SceneFrame";
import { useDeck } from "../../lib/deckContext";
import type { Sample } from "../../lib/types";
import { formatCount, formatBytes } from "../../lib/sequence";

const POOL_FILES = [
  {
    key: "maas-in.log",
    direction: "JSON · 网关 → 上游",
    kind: "用户请求",
  },
  {
    key: "maas-out.log",
    direction: "SSE · 上游 → 网关",
    kind: "模型响应",
  },
] as const;

function PoolCall({ sample, index }: { sample: Sample; index: number }) {
  return (
    <article className="pool-call">
      <header className="pool-call-head">
        <span className="pool-call-index mono">
          调用 {String(index + 1).padStart(2, "0")}
        </span>
        <span className="pool-call-meta mono">2 份日志</span>
      </header>

      <div className="pool-flow">
        {POOL_FILES.map((file, fileIndex) => (
          <div
            key={file.key}
            className="call-card"
            style={{ animationDelay: `${(index * 2 + fileIndex) * 55}ms` }}
          >
            <div className="call-card-top">
              <span className="call-card-file mono">{file.key}</span>
              <span className="call-card-kind">{file.kind}</span>
            </div>
            <span className="call-card-dir">{file.direction}</span>
            <span
              className="call-card-size"
              title={`${formatCount(sample.files?.[file.key] ?? 0)} bytes`}
            >
              {formatBytes(sample.files?.[file.key] ?? 0)}
            </span>
          </div>
        ))}
        <span className="pool-badge" aria-hidden="true">
          <span className="pool-badge-num">1</span>
          <span>次调用</span>
        </span>
      </div>
    </article>
  );
}

export function Raw() {
  const { atlas } = useDeck();
  const calls = [
    atlas.samples.main,
    atlas.samples.comparison,
    atlas.samples.excluded,
  ];

  return (
    <SceneFrame
      title={
        <>
          两份日志，<span className="accent">一次调用</span>
        </>
      }
      lede={
        <>
          用户每次请求 MaaS，都会保存为两份文件：一份{" "}
          <span className="em">maas-in 是用户请求</span>，一份{" "}
          <span className="em">maas-out 是模型响应</span>。取数只读这两份，user
          侧日志不参与。
        </>
      }
    >
      <div className="raw">
        <div className="raw-pool">
          {calls.map((sample, index) => (
            <PoolCall key={sample.key} sample={sample} index={index} />
          ))}
        </div>
      </div>
    </SceneFrame>
  );
}
