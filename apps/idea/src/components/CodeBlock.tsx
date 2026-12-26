import { Fragment } from "react";
import type { ReactNode } from "react";

const TOKEN_RE =
  /("(?:\\.|[^"\\])*")|(\b(?:true|false|null)\b)|(-?\d+(?:\.\d+)?)|([{}[\],:])|(\s+)/g;

/** Keep long paths readable in wrapped code plates by allowing breaks at slashes. */
function breakableText(text: string, keyBase: string): ReactNode[] {
  const parts = text.split("/");
  return parts.map((part, index) => (
    <Fragment key={`${keyBase}-${index}`}>
      {part}
      {index < parts.length - 1 ? (
        <>
          /<wbr />
        </>
      ) : null}
    </Fragment>
  ));
}

function highlightLine(line: string, lineIndex: number): ReactNode[] {
  const nodes: ReactNode[] = [];
  let cursor = 0;

  for (const match of line.matchAll(TOKEN_RE)) {
    const index = match.index ?? 0;
    if (index > cursor) nodes.push(line.slice(cursor, index));
    const token = match[0];
    const key = `${lineIndex}-${index}`;

    if (match[1]) {
      const rest = line.slice(index + token.length);
      const isKey = /^\s*:/.test(rest);
      nodes.push(
        <span key={key} className={isKey ? "code-key" : "code-string"}>
          {breakableText(token, key)}
        </span>,
      );
    } else if (match[2]) {
      nodes.push(
        <span key={key} className="code-atom">
          {token}
        </span>,
      );
    } else if (match[3]) {
      nodes.push(
        <span key={key} className="code-number">
          {token}
        </span>,
      );
    } else if (match[4]) {
      nodes.push(
        <span key={key} className="code-punc">
          {token}
        </span>,
      );
    } else {
      nodes.push(token);
    }
    cursor = index + token.length;
  }

  if (cursor < line.length) nodes.push(line.slice(cursor));
  return nodes;
}

interface CodeBlockProps {
  code: string;
  className?: string;
  ariaLabel?: string;
  numbered?: boolean;
}

export function CodeBlock({
  code,
  className = "",
  ariaLabel,
  numbered = true,
}: CodeBlockProps) {
  const lines = code.split("\n");
  return (
    <pre
      className={`code-block${className ? ` ${className}` : ""}`}
      aria-label={ariaLabel}
      tabIndex={0}
    >
      <code>
        {lines.map((line, index) => (
          <span className="code-line" key={index}>
            {numbered ? (
              <span className="code-line-no" aria-hidden="true">
                {String(index + 1).padStart(2, "0")}
              </span>
            ) : null}
            <span className="code-line-content">
              {line ? highlightLine(line, index) : "\u00a0"}
            </span>
          </span>
        ))}
      </code>
    </pre>
  );
}
