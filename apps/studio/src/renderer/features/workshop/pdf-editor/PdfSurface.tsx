import { useEffect, useRef, useState, type PointerEvent } from "react";
import { observer } from "mobx-react-lite";
import { useStore } from "../../../stores/useStore";
import PdfTextLayer from "./PdfTextLayer";
import PdfTextEditor from "./PdfTextEditor";
import usePdfDetail from "./usePdfDetail";
import { paint, raster } from "./pdfCanvas";
import type { Mark, Sheet } from "../WorkshopStore";

function PdfSurface({ sheet }: { sheet: Sheet }) {
  const { workshop: w } = useStore();
  const ref = useRef<HTMLCanvasElement>(null);
  const drag = useRef<Mark | null>(null);
  const [failed, setFailed] = useState(false);
  const [image, setImage] = useState<Awaited<ReturnType<typeof raster>>>();
  const { source, number, rotation } = sheet;
  const zoom = w.zoom;
  const detail = usePdfDetail(sheet, zoom, image?.scale, drag);
  useEffect(() => {
    setImage(undefined);
    setFailed(false);
  }, [source, number, rotation]);
  useEffect(() => {
    let active = true;
    drag.current = null;

    void raster({ source, number, rotation, marks: [] }, 2).then(
      (result) => {
        if (active) {
          setImage(result);
          setFailed(false);
        }
      },
      () => {
        if (active) setFailed(true);
      },
    );

    return () => {
      active = false;
    };
  }, [source, number, rotation]);
  function draw(mark?: Mark) {
    const canvas = ref.current;
    if (!canvas || !image) return;
    canvas.getContext("2d")?.drawImage(image.canvas, 0, 0);
    const marks = mark ? [...sheet.marks, mark] : sheet.marks;
    paint(canvas, marks, rotation, image.scale);
    detail.redraw.current?.(marks);
  }
  useEffect(() => {
    draw();
  }, [sheet, image]);
  if (!image)
    return (
      <p className="m-auto text-main-400">
        {failed ? "Не удалось отобразить страницу." : "Отрисовка страницы…"}
      </p>
    );
  function point(event: PointerEvent<HTMLCanvasElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    return {
      x: ((event.clientX - box.left) * image!.width) / box.width,
      y: ((event.clientY - box.top) * image!.height) / box.height,
    };
  }
  return (
    <div
      data-pdf-page
      className="relative m-auto flex-none shadow-lg"
      style={{ width: image.width * zoom, height: image.height * zoom }}
    >
      <canvas
        ref={ref}
        width={image.canvas.width}
        height={image.canvas.height}
        className={`block h-full w-full touch-none ${w.tool === "replace" ? "cursor-default" : w.tool === "text" ? "cursor-text" : "cursor-crosshair"}`}
        aria-label="Страница PDF"
        onPointerDown={(e) => {
          if (!e.isPrimary || e.button !== 0 || w.busy) return;
          if (w.tool === "replace") return;
          const mark = {
            tool: w.tool,
            text: "",
            size: w.size,
            color: w.color,
            points: [point(e)],
            rotation,
          };
          if (w.tool === "text") {
            e.preventDefault();
            w.selectText(mark);
            return;
          }
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = mark;
        }}
        onPointerMove={(e) => {
          if (drag.current && e.isPrimary) {
            drag.current.points.push(point(e));
            draw(drag.current);
          }
        }}
        onPointerCancel={() => {
          drag.current = null;
          draw();
        }}
        onPointerUp={(e) => {
          const mark = drag.current;
          if (!mark || !e.isPrimary) return;
          drag.current = null;
          mark.points.push(point(e));
          w.add(mark);
        }}
      />
      <canvas
        ref={detail.layer}
        hidden
        aria-hidden="true"
        className="pointer-events-none absolute max-w-none"
      />
      {w.tool === "replace" ? <PdfTextLayer sheet={sheet} zoom={zoom} /> : null}
      {w.replacement ? <PdfTextEditor mark={w.replacement} zoom={zoom} /> : null}
    </div>
  );
}
export default observer(PdfSurface);
