import { mdiCheck, mdiContentCopy, mdiCodeTags, mdiGraphOutline, mdiArrowExpandAll } from "@mdi/js";
import { ScrollArea } from "@kiyotakkkka/zvs-uikit-lib";
import { useEffect, useState } from "react";
import Button from "../atoms/buttons/Button";
import IconButton from "../atoms/buttons/IconButton";
import PreviewLightbox from "./PreviewLightbox";
import Icon from "../atoms/Icon";
import CodeLines, { splitLines } from "../code/CodeLines";
import { plural } from "../plural";
import MermaidPreview from "./MermaidPreview";

interface CodeViewProps {
  readonly code: string;
  readonly language?: string;
  readonly fileName?: string | undefined;
  readonly streaming?: boolean;
}

const LANGUAGE_NAMES: Readonly<Record<string, string>> = {
  js: "javascript",
  ts: "typescript",
  py: "python",
  sh: "bash",
  md: "markdown",
  yml: "yaml",
};

function languageLabel(language: string): string {
  const name = language.trim().toLowerCase();
  return (LANGUAGE_NAMES[name] ?? (name || "text")).toUpperCase();
}

export function lineCount(code: string): string {
  const count = splitLines(code).length;
  return plural(count, "строка", "строки", "строк");
}

export default function CodeView({
  code,
  language = "text",
  fileName,
  streaming = false,
}: CodeViewProps) {
  const mermaid = language.toLowerCase() === "mermaid";
  const [showCode, setShowCode] = useState(false);
  const [modalView, setModalView] = useState<"code" | "diagram" | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
    } catch {
      // Keep the kit's fallback for webviews without clipboard access.
      const field = document.createElement("textarea");
      field.value = code;
      field.style.cssText = "position:fixed;opacity:0";
      const previous = document.activeElement;
      document.body.append(field);
      try {
        field.select();
        setCopied(document.execCommand("copy"));
      } finally {
        field.remove();
        if (previous instanceof HTMLElement) previous.focus({ preventScroll: true });
      }
    }
  }

  const inlineDiagram = mermaid && !showCode;
  const copyLabel = copied ? "Скопировано" : "Копировать код";
  const copyButton = (
    <Button tone="ghost" size="sm" aria-label={copyLabel} onClick={() => void copy()}>
      <Icon path={copied ? mdiCheck : mdiContentCopy} size={15} />
      <span className="hidden sm:inline">{copied ? "Скопировано" : "Копировать"}</span>
    </Button>
  );
  function actions(modal: boolean) {
    const diagram = modal ? modalView === "diagram" : inlineDiagram;
    return (
      <div className="flex shrink-0 items-center gap-1">
        {copyButton}
        {mermaid && (
          <IconButton
            tooltip={modal ? "top-right" : "top-center"}
            label={diagram ? "Показать код" : "Показать диаграмму"}
            path={diagram ? mdiCodeTags : mdiGraphOutline}
            onClick={() =>
              modal ? setModalView(diagram ? "code" : "diagram") : setShowCode(!showCode)
            }
          />
        )}
        {!modal && (
          <IconButton
            label={diagram ? "Развернуть диаграмму" : "Развернуть код"}
            path={mdiArrowExpandAll}
            aria-haspopup="dialog"
            onClick={() => setModalView(diagram ? "diagram" : "code")}
          />
        )}
      </div>
    );
  }
  function body(modal: boolean) {
    const content = (
      <ScrollArea
        orientation="both"
        className={modal ? (mermaid ? "h-full p-4" : "min-h-0 flex-1 p-4") : "max-h-250 p-3"}
      >
        <CodeLines code={code} language={language} streaming={streaming} />
      </ScrollArea>
    );
    const preview = (
      <MermaidPreview code={code} streaming={streaming} modal={modal}>
        {content}
      </MermaidPreview>
    );
    if (!mermaid) return content;
    if (!modal) return inlineDiagram ? preview : content;
    const diagram = modalView === "diagram";
    return (
      <>
        <div
          inert={!diagram}
          aria-hidden={!diagram}
          className={`absolute inset-0 anim-on:transition-opacity duration-150 ${diagram ? "opacity-100" : "pointer-events-none opacity-0"}`}
        >
          {preview}
        </div>
        <div
          inert={diagram}
          aria-hidden={diagram}
          className={`absolute inset-0 anim-on:transition-opacity duration-150 ${diagram ? "pointer-events-none opacity-0" : "opacity-100"}`}
        >
          {content}
        </div>
      </>
    );
  }

  return (
    <div className="overflow-hidden rounded-xl border border-main-700/80 bg-main-900">
      <div className="flex min-h-10 items-center justify-between gap-3 border-b border-main-700/80 bg-main-800/60 px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="shrink-0 rounded-md bg-main-800 px-1.5 py-0.5 text-meta font-medium tracking-wide text-main-400">
            {languageLabel(language)}
          </span>
          {fileName ? (
            <span className="min-w-0 truncate text-caption text-main-400">{fileName}</span>
          ) : null}
        </div>
        {actions(false)}
      </div>
      {body(false)}
      <PreviewLightbox
        open={modalView !== null}
        label={fileName || (mermaid ? "Mermaid" : languageLabel(language))}
        detail={modalView === "code" ? lineCount(code) : undefined}
        actions={actions(true)}
        fill={mermaid}
        closeLabel="Закрыть просмотр"
        close={() => setModalView(null)}
      >
        {mermaid ? (
          <div className="relative min-h-0 flex-1 overflow-hidden [--text-code:14px] [container-type:size]">
            {body(true)}
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col [--text-code:14px]">{body(true)}</div>
        )}
      </PreviewLightbox>
    </div>
  );
}
