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
  const [modalView, setModalView] = useState<"code" | "diagram" | null>(null);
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
        {modal ? (
          <Tooltip placement="top-right" label={copyLabel}>
            {copyButton}
          </Tooltip>
        ) : (
          copyButton
        )}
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
    const maxHeight = modal ? "100cqh" : 1000;
    const fallback =
      modal && loadingFallback != null ? (
        <ScrollArea orientation="both" className="max-h-[calc(100cqh-1.5rem)]">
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
    const preview = (
      <MermaidPreview code={props.code} streaming={streaming} modal={modal}>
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
    <KitCodeView
      {...props}
      className="zvs-code-view"
      code={streaming ? "" : props.code}
      downloadable={false}
    >
      <KitCodeView.Header actions={actions(false)} />
      {body(false)}
      <PreviewLightbox
        open={modalView !== null}
        label={
          props.fileName || (mermaid ? "Mermaid" : props.language?.toUpperCase()) || "Просмотр кода"
        }
        actions={actions(true)}
        closeLabel="Закрыть просмотр"
        close={() => setModalView(null)}
      >
        <div className="zvs-code-view relative min-h-0 flex-1 overflow-hidden rounded-b-card [container-type:size]">
          {body(true)}
        </div>
      </PreviewLightbox>
    </KitCodeView>
  );
}
