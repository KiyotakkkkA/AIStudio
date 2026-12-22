import { mdiCheck, mdiContentCopy, mdiCodeTags, mdiGraphOutline, mdiArrowExpandAll } from "@mdi/js";
import { ScrollArea, Tooltip } from "@kiyotakkkka/zvs-uikit-lib";
import {
  CodeView as KitCodeView,
  type CodeViewProps,
  type CodeViewContentProps,
} from "@kiyotakkkka/zvs-uikit-lib/code-view";
import { useEffect, useState } from "react";
import Button from "../atoms/buttons/Button";
import IconButton from "../atoms/buttons/IconButton";
import PreviewLightbox from "./PreviewLightbox";
import Icon from "../atoms/Icon";
import MermaidPreview from "./MermaidPreview";

type Props = Pick<CodeViewProps, "code" | "language" | "fileName"> &
  Pick<CodeViewContentProps, "loadingFallback"> & { streaming?: boolean };

export default function CodeView({ loadingFallback, streaming = false, ...props }: Props) {
  const mermaid = props.language?.toLowerCase() === "mermaid";
  const [showCode, setShowCode] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(props.code);
      setCopied(true);
    } catch {
      // Keep the kit's fallback for webviews without clipboard access.
      const field = document.createElement("textarea");
      field.value = props.code;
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

  const diagram = mermaid && !showCode;
  const copyLabel = copied ? "Скопировано" : "Копировать код";
  const copyButton = (
    <Button tone="ghost" size="sm" aria-label={copyLabel} onClick={() => void copy()}>
      <Icon path={copied ? mdiCheck : mdiContentCopy} size={15} />
      <span className="hidden sm:inline">{copied ? "Скопировано" : "Копировать"}</span>
    </Button>
  );
  const actions = (
    <div className="flex shrink-0 items-center gap-1">
      {expanded ? (
        <Tooltip placement="top-right" label={copyLabel}>
          {copyButton}
        </Tooltip>
      ) : (
        copyButton
      )}
      {mermaid && (
        <IconButton
          tooltip={expanded ? "top-right" : "top-center"}
          label={diagram ? "Показать код" : "Показать диаграмму"}
          path={diagram ? mdiCodeTags : mdiGraphOutline}
          onClick={() => setShowCode(!showCode)}
        />
      )}
      {!expanded && (
        <IconButton
          label={diagram ? "Развернуть диаграмму" : "Развернуть код"}
          path={mdiArrowExpandAll}
          aria-haspopup="dialog"
          onClick={() => setExpanded(true)}
        />
      )}
    </div>
  );

  function body(modal: boolean) {
    const maxHeight = modal ? "calc(100vh - 11rem)" : 1000;
    const fallback =
      modal && loadingFallback != null ? (
        <ScrollArea orientation="both" style={{ maxHeight }}>
          {loadingFallback}
        </ScrollArea>
      ) : (
        loadingFallback
      );
    const content = streaming ? (
      <div
        className={modal ? "p-3" : "overflow-auto p-3"}
        style={modal ? undefined : { maxHeight }}
      >
        {fallback}
      </div>
    ) : (
      <KitCodeView.Content loadingFallback={fallback} maxHeight={maxHeight} />
    );
    return diagram ? (
      <MermaidPreview code={props.code} streaming={streaming} modal={modal}>
        {content}
      </MermaidPreview>
    ) : (
      content
    );
  }

  return (
    <KitCodeView {...props} code={streaming ? "" : props.code} downloadable={false}>
      <KitCodeView.Header actions={actions} />
      {body(false)}
      <PreviewLightbox
        open={expanded}
        label={diagram ? "Диаграмма Mermaid" : "Просмотр кода"}
        closeLabel="Закрыть просмотр"
        close={() => setExpanded(false)}
      >
        <div className="w-[calc(100vw-5rem)] overflow-hidden rounded-xl border border-main-700 bg-main-900 shadow-pop">
          <KitCodeView.Header actions={actions} />
          {body(true)}
        </div>
      </PreviewLightbox>
    </KitCodeView>
  );
}
