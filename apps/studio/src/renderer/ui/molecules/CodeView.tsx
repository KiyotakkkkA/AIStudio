import { mdiCheck, mdiContentCopy } from "@mdi/js";
import {
  CodeView as KitCodeView,
  type CodeViewProps,
  type CodeViewContentProps,
} from "@kiyotakkkka/zvs-uikit-lib/code-view";
import { useEffect, useState } from "react";
import Button from "../atoms/buttons/Button";
import Icon from "../atoms/Icon";
import MermaidPreview from "./MermaidPreview";

type Props = Pick<CodeViewProps, "code" | "language" | "fileName"> &
  Pick<CodeViewContentProps, "loadingFallback"> & { streaming?: boolean };

export default function CodeView({ loadingFallback, streaming = false, ...props }: Props) {
  const mermaid = props.language?.toLowerCase() === "mermaid";
  const [showCode, setShowCode] = useState(false);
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

  const content = <KitCodeView.Content loadingFallback={loadingFallback} />;
  return (
    <KitCodeView {...props} downloadable={false}>
      <KitCodeView.Header
        actions={
          <>
            {mermaid && (
              <Button tone="ghost" size="sm" onClick={() => setShowCode(!showCode)}>
                {showCode ? "Диаграмма" : "Код"}
              </Button>
            )}
            <Button
              tone="ghost"
              size="sm"
              aria-label={copied ? "Скопировано" : "Копировать код"}
              onClick={() => void copy()}
            >
              <Icon path={copied ? mdiCheck : mdiContentCopy} size={15} />
              <span className="hidden sm:inline">{copied ? "Скопировано" : "Копировать"}</span>
            </Button>
          </>
        }
      />
      {mermaid && !showCode ? (
        <MermaidPreview code={props.code} streaming={streaming}>
          {content}
        </MermaidPreview>
      ) : (
        content
      )}
    </KitCodeView>
  );
}
