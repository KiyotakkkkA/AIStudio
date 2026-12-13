import { useEffect, useRef } from "react";
import type { Sheet } from "../WorkshopStore";
import { raster } from "./pdfCanvas";

export default function PdfPreview({ sheet, selected }: { sheet: Sheet; selected: boolean }) {
  const slot = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let active = true;
    const container = slot.current;
    void raster(sheet, 1, false, 512).then(
      ({ canvas }) => {
        if (!active || !container) return;
        canvas.className = "max-h-full max-w-full object-contain shadow-sm";
        container.replaceChildren(canvas);
      },
      () => {
        if (active && container) container.textContent = "—";
      },
    );
    return () => {
      active = false;
      container?.replaceChildren();
    };
  }, [sheet]);
  return (
    <div
      ref={slot}
      className={`flex h-56 w-full items-center justify-center px-4 ${selected ? "[&_canvas]:ring-3 [&_canvas]:ring-info" : "opacity-70 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"}`}
      aria-hidden="true"
    />
  );
}
