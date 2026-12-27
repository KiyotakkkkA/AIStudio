import { Fragment, memo, useEffect, useState, type CSSProperties } from "react";
import { cachedLines, highlight, type CodeLine } from "./highlighter";

const ITALIC = 1;
const BOLD = 2;

export function splitLines(code: string): string[] {
  return code.split(/\r\n|\n/);
}

function tokenStyle(token: CodeLine[number]): CSSProperties {
  const fontStyle = token.fontStyle ?? 0;
  return {
    color: token.color,
    fontStyle: fontStyle > 0 && fontStyle & ITALIC ? "italic" : undefined,
    fontWeight: fontStyle > 0 && fontStyle & BOLD ? 600 : undefined,
  };
}

const Line = memo(function Line({
  text,
  tokens,
}: {
  readonly text: string;
  readonly tokens: CodeLine | undefined;
}) {
  return (
    <span className="zvs-code-line">
      {tokens === undefined
        ? text
        : tokens.map((token) => (
            <span key={token.offset} style={tokenStyle(token)}>
              {token.content}
            </span>
          ))}
    </span>
  );
});

export default memo(function CodeLines({
  code,
  language,
  streaming = false,
}: {
  readonly code: string;
  readonly language: string;
  readonly streaming?: boolean;
}) {
  const [result, setResult] = useState<{
    readonly code: string;
    readonly language: string;
    readonly lines: readonly CodeLine[] | null;
  } | null>(null);

  useEffect(() => {
    if (streaming) return;
    let cancelled = false;
    void highlight(code, language).then((lines) => {
      if (!cancelled) setResult({ code, language, lines });
    });
    return () => {
      cancelled = true;
    };
  }, [code, language, streaming]);

  const current = result?.code === code && result.language === language ? result.lines : null;
  const highlighted = streaming ? null : (current ?? cachedLines(code, language));
  const lines = splitLines(code);
  const gutter = { "--zvs-code-gutter": `${String(lines.length).length}ch` } as CSSProperties;

  return (
    <pre className="m-0 w-max min-w-full font-mono text-code leading-relaxed whitespace-pre text-main-100">
      <code className="zvs-code-lines" style={gutter}>
        {lines.map((text, index) => (
          <Fragment key={index}>
            {index > 0 ? "\n" : null}
            <Line text={text} tokens={highlighted?.[index]} />
          </Fragment>
        ))}
      </code>
    </pre>
  );
});
