import { useLayoutEffect, useRef, type RefObject } from "react";
import { paint } from "./pdfCanvas";
import { visibleCrop } from "./pdfZoom";
import type { Mark, Sheet } from "../WorkshopStore";

// Keep the full page as a preview while PDF.js renders the visible area at screen resolution.
export default function usePdfDetail(
  sheet: Sheet,
  zoom: number,
  previewScale: number | undefined,
  drag: RefObject<Mark | null>,
) {
  const layer = useRef<HTMLCanvasElement>(null);
  const redraw = useRef<((marks: Mark[]) => void) | null>(null);
  const { source, number, rotation } = sheet;
  const latest = useRef(sheet);
  useLayoutEffect(() => {
    latest.current = sheet;
  }, [sheet]);
  useLayoutEffect(() => {
    const canvas = layer.current;
    const page = canvas?.parentElement;
    const area = page?.closest("[data-pdf-scroll]");
    if (!canvas || !area || !page || !previewScale) return;
    const density = window.devicePixelRatio || 1;
    if (zoom * density <= previewScale) return;
    let timer = 0,
      version = 0,
      task: { cancel: () => void } | undefined;
    const refresh = () => {
      window.clearTimeout(timer);
      task?.cancel();
      const id = ++version;
      timer = window.setTimeout(() => {
        const render = async () => {
          const pdfPage = await source.pdf.getPage(number);
          if (id !== version) return;
          const crop = visibleCrop(
            page.getBoundingClientRect(),
            area.getBoundingClientRect(),
            density,
          );
          if (!crop) return;
          const { left, top, width, height, ratio } = crop;
          const scale = zoom * ratio;
          const viewport = pdfPage.getViewport({
            scale,
            rotation: (pdfPage.rotate + rotation) % 360,
          });
          const buffer = document.createElement("canvas");
          buffer.width = Math.ceil(width * ratio);
          buffer.height = Math.ceil(height * ratio);
          const x = left * ratio,
            y = top * ratio;
          const renderTask = pdfPage.render({
            canvas: buffer,
            viewport,
            transform: [1, 0, 0, 1, -x, -y],
          });
          task = renderTask;
          await renderTask.promise;
          if (id !== version) return;
          task = undefined;
          canvas.width = buffer.width;
          canvas.height = buffer.height;
          Object.assign(canvas.style, {
            left: left + "px",
            top: top + "px",
            width: width + "px",
            height: height + "px",
          });
          redraw.current = (marks) => {
            canvas.getContext("2d")?.drawImage(buffer, 0, 0);
            paint(canvas, marks, rotation, scale, {
              x,
              y,
              width: viewport.width,
              height: viewport.height,
            });
          };
          const marks = latest.current.marks;
          redraw.current(drag.current ? [...marks, drag.current] : marks);
          canvas.hidden = false;
        };
        void render().catch(() => {
          if (id === version) canvas.hidden = true;
        });
      }, 75);
    };
    const resize = new ResizeObserver(refresh);
    resize.observe(area);
    area.addEventListener("scroll", refresh, { passive: true });
    refresh();
    return () => {
      version++;
      window.clearTimeout(timer);
      task?.cancel();
      area.removeEventListener("scroll", refresh);
      resize.disconnect();
      canvas.hidden = true;
      redraw.current = null;
    };
  }, [source, number, rotation, zoom, previewScale, drag]);
  return { layer, redraw };
}
