import { ScrollArea } from "@kiyotakkkka/zvs-uikit-lib";
import { useCallback, useEffect, useEffectEvent, useState, type ReactNode } from "react";

type Frame = { blob: Blob; width: number; height: number; source: string };
type Props = { code: string; streaming: boolean; modal: boolean; children: ReactNode };

// A partial label or arrow can change the layout on every token. Preview only
// complete lines and temporarily close open flowchart groups for the parser.
function partialDiagram(code: string) {
  const lines = code.slice(0, code.lastIndexOf("\n") + 1).trimEnd();
  if (!/^\s*(?:flowchart|graph)\b/m.test(lines)) return lines;
  let depth = 0;
  for (const line of lines.split("\n")) {
    if (/^\s*subgraph\s/.test(line)) depth++;
    else if (/^\s*end\s*;?\s*$/.test(line) && depth) depth--;
  }
  return lines + "\nend".repeat(depth);
}

async function renderDiagram(code: string, dark: boolean) {
  const { default: mermaid } = await import("mermaid");
  const { svg } = await mermaid.render("diagram", code, {
    config: { securityLevel: "strict", theme: dark ? "dark" : "default" },
  });
  // Keep model-generated SVG out of the application DOM. The image has no
  // intrinsic pixel width, so use its viewBox for the full-size view.
  const bounds = /viewBox="([^"]+)"/.exec(svg)?.[1]?.split(/\s+/);
  return {
    blob: new Blob([svg], { type: "image/svg+xml" }),
    width: Number(bounds?.[2]),
    height: Number(bounds?.[3]),
    source: code,
  };
}

function DiagramImage({
  frame,
  previous,
  onError,
}: {
  frame: Frame;
  previous: boolean;
  onError: () => void;
}) {
  const attach = useCallback(
    (image: HTMLImageElement | null) => {
      if (!image) return;
      const url = URL.createObjectURL(frame.blob);
      image.src = url;
      return () => URL.revokeObjectURL(url);
    },
    [frame],
  );
  return (
    <img
      ref={attach}
      className={
        previous
          ? "absolute inset-0 h-full w-full object-contain object-top motion-safe:animate-[diagram-out_280ms_ease-out_forwards] motion-reduce:hidden"
          : "block w-full motion-safe:animate-[diagram-in_280ms_ease-out]"
      }
      alt={previous ? "" : "Диаграмма Mermaid"}
      onError={previous ? undefined : onError}
    />
  );
}

export default function MermaidPreview({ code, streaming, modal, children }: Props) {
  const [draft, setDraft] = useState(() => (streaming ? partialDiagram(code) : ""));
  const sample = useEffectEvent(() => setDraft(partialDiagram(code)));
  useEffect(() => {
    if (!streaming) return;
    const timer = window.setInterval(() => sample(), 400);
    return () => window.clearInterval(timer);
  }, [streaming]);

  const source = streaming ? draft : code;
  const [frames, setFrames] = useState<Frame[]>([]);
  const [failed, setFailed] = useState<string>();
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    if (frames.length < 2) return;
    const timer = window.setTimeout(() => setFrames(frames.slice(0, 1)), 300);
    return () => window.clearTimeout(timer);
  }, [frames]);

  useEffect(() => {
    if (!source && streaming) return;
    let cancelled = false;
    const dark = getComputedStyle(document.documentElement).colorScheme.includes("dark");
    void renderDiagram(source, dark)
      .then((frame) => {
        if (cancelled) return;
        setFailed(undefined);
        setFrames(([current]) =>
          current && current.source !== source ? [frame, current] : [frame],
        );
      })
      .catch(() => {
        if (!cancelled) setFailed(source);
      });
    return () => {
      cancelled = true;
    };
  }, [source, streaming]);

  if (!streaming && failed === source)
    return (
      <>
        <div role="status" className="px-4 pt-3 text-xs text-main-400">
          Не удалось построить диаграмму Mermaid. Проверьте исходный код.
        </div>
        {children}
      </>
    );
  const [preview] = frames;
  if (!preview)
    return (
      <div role="status" className="p-4 text-xs text-main-400">
        Построение диаграммы…
      </div>
    );

  const fit = modal && !expanded && preview.width > 0 && preview.height > 0;
  const diagram = (
    <button
      type="button"
      className={
        expanded
          ? "relative mx-auto block cursor-zoom-out"
          : "relative mx-auto block max-w-full cursor-zoom-in"
      }
      style={{
        width: fit
          ? `calc((100cqh - 2rem) * ${preview.width / preview.height})`
          : preview.width || undefined,
      }}
      aria-label={
        expanded ? "Вписать диаграмму в область просмотра" : "Показать диаграмму в исходном размере"
      }
      onClick={() => setExpanded(!expanded)}
    >
      {frames.map((frame, index) => (
        <DiagramImage
          key={frame.source}
          frame={frame}
          previous={index > 0}
          onError={() => setFailed(frame.source)}
        />
      ))}
    </button>
  );
  return modal ? (
    <ScrollArea
      orientation="both"
      className="flex h-full p-4 [&>button]:my-auto [&>button]:shrink-0"
    >
      {diagram}
    </ScrollArea>
  ) : (
    <div className="max-h-[70vh] overflow-auto p-4">{diagram}</div>
  );
}
