import type { CSSProperties } from "react";
import { SceneFrame } from "../../components/SceneFrame";
import { useDeck } from "../../lib/deckContext";
import { formatBytes, formatCount } from "../../lib/sequence";

interface OverlapRow {
  call: string;
  context: string | null;
  response: string;
  width: string;
  contextShare?: number;
  final?: boolean;
}

const OVERLAP_ROWS: OverlapRow[] = [
  { call: "第 1 次", context: null, response: "响应 1", width: "58%" },
  {
    call: "第 2 次",
    context: "第 1 次全部",
    response: "响应 2",
    width: "80%",
    contextShare: 72,
  },
  {
    call: "第 3 次",
    context: "第 1、2 次全部",
    response: "响应 3",
    width: "100%",
    contextShare: 80,
    final: true,
  },
];

export function Dedupe() {
  const { atlas } = useDeck();
  const { main, comparison } = atlas.dedupe;
  const finalCall = atlas.samples.main;
  const promptTokens = finalCall.usage?.promptTokens ?? 0;
  const cachedTokens = finalCall.usage?.cachedTokens ?? main.cacheRead ?? 0;
  const uncachedTokens = Math.max(promptTokens - cachedTokens, 0);
  const cacheRatio =
    main.cacheRatio ??
    (promptTokens > 0 ? cachedTokens / promptTokens : null);
  const cachePercent =
    cacheRatio == null ? null : Math.round(cacheRatio * 10000) / 100;
  const readFiles = [
    {
      name: "maas-in.log",
      kind: "请求",
      detail: `${formatCount(main.messagesRaw)} 条消息`,
      bytes: finalCall.files?.["maas-in.log"] ?? 0,
    },
    {
      name: "maas-out.log",
      kind: "响应",
      detail: `最终答案 ${formatCount(finalCall.counts.finalAnswerChars)} 字`,
      bytes: finalCall.files?.["maas-out.log"] ?? 0,
    },
  ];

  return (
    <SceneFrame
      title={
        <>
          只读两份，<span className="accent">剥掉重叠</span>
        </>
      }
      lede={
        <>
          模型每次调用都会带上此前的全部上下文：同一会话里，第 3 次调用已经包含第 1、2
          次的全部内容。每个会话
          <span className="em">只读最后一次调用的 maas-in / maas-out</span>
          ，前面的调用不再读。
        </>
      }
      footnote="样本内口径：三个日志集都只导出了各自最后一次调用；左图第 1/2/3 次为机制示意。"
    >
      <div className="dedupe">
        <div className="dedupe-summary">
          <div className="dedupe-summary-item">
            <span className="dedupe-summary-value">{formatCount(main.messagesRaw)}</span>
            <span className="dedupe-summary-label">条消息 · 最后一份请求</span>
          </div>
          <div className="dedupe-summary-item">
            <span className="dedupe-summary-value">
              {formatCount(main.earlierAssistantMessages)}
            </span>
            <span className="dedupe-summary-label">条模型消息 · 此前调用的输出</span>
          </div>
          <div className="dedupe-summary-item">
            <span className="dedupe-summary-value">≥{formatCount(main.earlierCallsLowerBound)}</span>
            <span className="dedupe-summary-label">次调用 · 含本次</span>
          </div>
          <div className="dedupe-summary-note">
            样本内日志集 01 的最后请求；前面调用的内容都在里面
          </div>
        </div>

        <div className="dedupe-panels">
          <section className="dedupe-panel" aria-labelledby="overlap-title">
            <header className="dedupe-panel-head">
              <span className="dedupe-panel-index">①</span>
              <h2 id="overlap-title">同一会话的请求，一层套一层</h2>
              <span className="dedupe-panel-tag">机制示意</span>
            </header>
            <figure className="overlap-figure">
              <div className="overlap-head" aria-hidden="true">
                <span>调用</span>
                <span>请求里带的内容</span>
                <span>响应</span>
              </div>
              <ol className="overlap-ladder" aria-label="同一会话第 1 到第 3 次调用：后一次请求包含前面的请求与响应">
                {OVERLAP_ROWS.map((row) => (
                  <li
                    key={row.call}
                    className={`overlap-row${row.final ? " is-final" : ""}`}
                  >
                    <span className="overlap-call">{row.call}</span>
                    <span className="overlap-track" style={{ width: row.width }}>
                      {row.context ? (
                        <span
                          className="overlap-seg is-context"
                          style={{ flexBasis: `${row.contextShare ?? 0}%` } as CSSProperties}
                        >
                          {row.context}
                        </span>
                      ) : null}
                      <span className="overlap-seg is-new">新增</span>
                    </span>
                    <span className="overlap-response">{row.response}</span>
                  </li>
                ))}
              </ol>
              <div className="overlap-legend" aria-label="图例">
                <span>
                  <i className="overlap-swatch is-context" aria-hidden="true" />
                  此前调用已经带过
                </span>
                <span>
                  <i className="overlap-swatch is-new" aria-hidden="true" />
                  本次新增
                </span>
                <span>
                  <i className="overlap-swatch is-read" aria-hidden="true" />
                  只读最后一次
                </span>
              </div>
            </figure>
          </section>

          <section className="dedupe-panel" aria-labelledby="last-two-title">
            <header className="dedupe-panel-head">
              <span className="dedupe-panel-index">②</span>
              <h2 id="last-two-title">只读最后两份</h2>
              <span className="dedupe-panel-tag">样本内 · 日志集 01</span>
            </header>
            <div className="read-pair">
              {readFiles.map((file) => (
                <div className="read-file" key={file.name}>
                  <span className="read-file-name mono">{file.name}</span>
                  <span className="read-file-kind">{file.kind}</span>
                  <span className="read-file-detail">{file.detail}</span>
                  <span className="read-file-size mono" title={`${file.bytes} bytes`}>
                    {formatBytes(file.bytes)}
                  </span>
                </div>
              ))}
            </div>
            <p className="dedupe-note">
              这 {formatCount(main.messagesRaw)} 条消息只扫一次，和最终响应一起得到{" "}
              {formatCount(atlas.events.length)} 个事件。此前调用的{" "}
              {formatCount(main.earlierAssistantMessages)} 条模型输出已经在这份请求里，只算一次。
            </p>
            {cachePercent != null && promptTokens > 0 ? (
              <div
                className="cache-meter"
                role="group"
                aria-label={`最后一份请求的 prompt ${formatCount(promptTokens)} tokens，其中 ${formatCount(cachedTokens)} 命中缓存，占 ${cachePercent}%`}
              >
                <div className="cache-meter-head">
                  <span>最后一份请求的 prompt</span>
                  <span className="mono">{formatCount(promptTokens)} tokens</span>
                </div>
                <div className="cache-meter-bar" aria-hidden="true">
                  <span
                    className="cache-meter-fill"
                    style={{ width: `${Math.min(cachePercent, 100)}%` }}
                  />
                </div>
                <div className="cache-meter-foot">
                  <span>
                    <i className="cache-swatch" aria-hidden="true" />
                    {formatCount(cachedTokens)} 命中缓存 · {cachePercent}%
                  </span>
                  <span>{formatCount(uncachedTokens)} 未命中</span>
                </div>
              </div>
            ) : null}
          </section>
        </div>

        <div className="dedupe-foot">
          <p className="dedupe-minor">
            <span className="dedupe-minor-label">另计 · 份内清洗</span>
            {formatCount(main.injectedMessages)} 条注入型 user、{main.duplicateGroups} 组逐字重复（
            {main.duplicateCopies} 条副本）、另一份 maas-out 回显 instructions ×
            {comparison.instructionsEchoes} / tools ×{comparison.toolsEchoed}；这些不是跨调用重叠。
          </p>
        </div>
      </div>
    </SceneFrame>
  );
}
