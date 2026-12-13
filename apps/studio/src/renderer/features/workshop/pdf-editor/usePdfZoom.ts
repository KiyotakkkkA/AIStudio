import { useLayoutEffect, useRef } from "react";
import type WorkshopStore from "../WorkshopStore";
import { stepZoom, anchorOffset, scrollDelta } from "./pdfZoom";

export default function usePdfZoom(store: WorkshopStore, expanded: boolean) {
  const viewport = useRef<HTMLDivElement>(null);
  const anchor = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const zoom = store.zoom,
    hasPage = !!store.page;
  useLayoutEffect(() => {
    const area = viewport.current;
    if (!area) return;
    let delta = 0,
      last = 0;
    function wheel(event: WheelEvent) {
      if (!event.ctrlKey) return;
      event.preventDefault();
      const rect = area?.querySelector("[data-pdf-page]")?.getBoundingClientRect();
      if (!rect?.width || !rect.height || store.busy || !event.deltaY || event.buttons) return;
      // Group the small deltas sent by precision trackpads into one toolbar step.
      if (event.timeStamp - last > 180 || Math.sign(delta) !== Math.sign(event.deltaY)) delta = 0;
      last = event.timeStamp;
      delta += event.deltaY;
      if (event.deltaMode === 0 && Math.abs(delta) < 32) return;
      const next = stepZoom(store.zoom, -delta);
      delta = 0;
      if (next === store.zoom) return;
      const { clientX: x, clientY: y } = event;
      anchor.current = {
        x,
        y,
        left: anchorOffset(x, rect.left, rect.width),
        top: anchorOffset(y, rect.top, rect.height),
      };
      store.configure({ zoom: next });
    }
    area.addEventListener("wheel", wheel, { passive: false });
    return () => area.removeEventListener("wheel", wheel);
  }, [store, hasPage, expanded]);
  useLayoutEffect(() => {
    const area = viewport.current,
      point = anchor.current;
    anchor.current = null;
    const rect = area?.querySelector("[data-pdf-page]")?.getBoundingClientRect();
    if (!area || !point || !rect) return;
    area.scrollLeft += scrollDelta(point.x, point.left, rect.left, rect.width);
    area.scrollTop += scrollDelta(point.y, point.top, rect.top, rect.height);
  }, [zoom]);
  return viewport;
}
