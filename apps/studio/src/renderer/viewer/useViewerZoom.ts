import { useLayoutEffect, useRef } from "react";
import type ViewerStore from "../stores/ViewerStore";
import { clampZoom } from "./viewerModel";

function anchor(element: Element, event: WheelEvent) {
  const rect = element.getBoundingClientRect();
  const x = event.clientX,
    y = event.clientY;
  const left = rect.width ? Math.max(0, Math.min(1, (x - rect.left) / rect.width)) : 0;
  const top = rect.height ? Math.max(0, Math.min(1, (y - rect.top) / rect.height)) : 0;
  return (area: HTMLElement) => {
    const next = element.getBoundingClientRect();
    area.scrollLeft += next.left + left * next.width - x;
    area.scrollTop += next.top + top * next.height - y;
  };
}

export default function useViewerZoom(viewer: ViewerStore, ready = true) {
  const ref = useRef<HTMLDivElement>(null);
  const restore = useRef<((area: HTMLElement) => void) | null>(null);
  const zoom = viewer.zoom;
  useLayoutEffect(() => {
    const area = ref.current;
    if (!area || !ready) return;
    let delta = 0,
      last = 0;
    const wheel = (event: WheelEvent) => {
      if (!event.ctrlKey) return;
      event.preventDefault();
      if (!event.deltaY || event.buttons) return;
      const content = area.querySelector("[data-zoom-content]");
      if (!content || !content.clientWidth || !content.clientHeight) return;
      // Match Workshop's wheel steps and accumulate precision trackpad deltas.
      if (event.timeStamp - last > 180 || Math.sign(delta) !== Math.sign(event.deltaY)) delta = 0;
      last = event.timeStamp;
      delta += event.deltaY;
      if (event.deltaMode === 0 && Math.abs(delta) < 32) return;
      const next = clampZoom(viewer.zoom - Math.sign(delta) * 0.25);
      delta = 0;
      if (next === viewer.zoom) return;
      const page =
        event.target instanceof Element
          ? event.target.closest("[data-viewer-page],section.docx")
          : null;
      const fallback = anchor(content, event);
      const restorePage = page && anchor(page, event);
      // A virtualized PDF page may leave the rendered range during zoom.
      restore.current = (area) =>
        page?.isConnected && restorePage ? restorePage(area) : fallback(area);
      viewer.setZoom(next);
    };
    area.addEventListener("wheel", wheel, { passive: false });
    return () => area.removeEventListener("wheel", wheel);
  }, [viewer, ready]);
  useLayoutEffect(() => {
    if (ref.current) restore.current?.(ref.current);
    restore.current = null;
  }, [zoom]);
  return ref;
}
