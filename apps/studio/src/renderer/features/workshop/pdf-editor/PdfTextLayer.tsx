import { observer } from "mobx-react-lite";
import { useEffect, useRef, useState } from "react";

import { sourceStyles, replacementLayout } from "./pdfFonts";
import { textRuns } from "./pdfText";
import type { Sheet, Mark } from "../WorkshopStore";
import PdfSelectionMenu from "./PdfSelectionMenu";
import "./pdfSelection.css";

function PdfTextLayer({ sheet, zoom }: { sheet: Sheet; zoom: number }) {
  const layer = useRef<HTMLDivElement>(null);
  const [editable] = useState(() => new WeakMap<Element, Mark>());
  const [empty, setEmpty] = useState(false);

  useEffect(() => {
    const root = layer.current;
    if (!root) return;
    let active = true;
    let task: { cancel: () => void } | undefined;
    setEmpty(false);
    async function render(container: HTMLDivElement) {
      const { pdfLibrary } = await import("../../../viewer/pdf");
      const page = await sheet.source.pdf.getPage(sheet.number);
      const [content, operators] = await Promise.all([
        page.getTextContent(),
        page.getOperatorList().catch(() => null),
      ]);
      if (!active) return;
      const viewport = page.getViewport({
        scale: 1,
        rotation: (page.rotate + sheet.rotation) % 360,
      });
      const library = pdfLibrary();
      const runs = textRuns(
        sheet,
        page,
        content,
        operators ? sourceStyles(page, content, operators, library.OPS) : undefined,
      );
      const measure = document.createElement("canvas").getContext("2d");
      const byIndex = new Map(runs.map((run) => [run.item, run]));
      const items = content.items.map((item, index) => {
        const run = byIndex.get(index);
        if (!run || !("str" in item) || run.text === item.str) return item;
        const width = measure ? replacementLayout(measure, run).width / page.userUnit : item.width;
        return { ...item, str: run.text, width };
      });
      container.style.setProperty("--total-scale-factor", String(page.userUnit));
      const text = new library.TextLayer({
        textContentSource: { ...content, items },
        container,
        viewport,
      });
      task = text;
      await text.render();
      if (!active) return;
      let span = 0;
      content.items.forEach((item, index) => {
        if (!("str" in item)) return;
        const node = text.textDivs[span++],
          run = byIndex.get(index);
        if (!node || !run) return;
        editable.set(node, run);
      });
      setEmpty(!text.textDivs.length);
    }
    void render(root).catch(() => {
      if (active) setEmpty(true);
    });
    return () => {
      active = false;
      task?.cancel();
      root.replaceChildren();
    };
  }, [sheet, editable]);

  return (
    <PdfSelectionMenu editable={editable} rotation={sheet.rotation} zoom={zoom}>
      <div
        className="absolute inset-0 origin-top-left"
        style={{ transform: "scale(" + zoom + ")" }}
      >
        <div ref={layer} className="textLayer pdf-selection" />
      </div>
      {empty ? (
        <span
          role="status"
          className="pointer-events-none absolute inset-x-2 top-2 mx-auto w-fit rounded-control border border-line bg-main-900 px-3 py-1.5 text-xs text-main-300 shadow-pop"
        >
          Нет текста для выделения
        </span>
      ) : null}
    </PdfSelectionMenu>
  );
}
export default observer(PdfTextLayer);
