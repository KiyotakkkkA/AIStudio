import { drawReplacement } from "./pdfFonts";
import type { Mark, Sheet } from "../WorkshopStore";
export function paint(
  canvas: HTMLCanvasElement,
  marks: Mark[],
  rotation: number,
  scale: number,
  region?: { x: number; y: number; width: number; height: number },
) {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw Error("canvas");
  for (const mark of marks) {
    const first = mark.points[0],
      last = mark.points.at(-1);
    if (!first || !last) continue;
    const angle = (rotation - mark.rotation + 360) % 360;
    const { width: w, height: h } = region ?? canvas;
    ctx.save();
    if (region) ctx.translate(-region.x, -region.y);
    if (angle === 90) ctx.translate(w, 0);
    if (angle === 180) ctx.translate(w, h);
    if (angle === 270) ctx.translate(0, h);
    ctx.rotate((angle * Math.PI) / 180);
    ctx.scale(scale, scale);
    ctx.fillStyle = ctx.strokeStyle = mark.color;
    ctx.lineCap = ctx.lineJoin = "round";
    if (mark.tool === "replace") {
      drawReplacement(ctx, mark);
    } else if (mark.tool === "text") {
      ctx.font = mark.size + "px Arial";
      ctx.textBaseline = "top";
      mark.text
        .split("\n")
        .forEach((line, i) => ctx.fillText(line, first.x, first.y + i * mark.size * 1.2));
    } else if (mark.tool === "highlight" || mark.tool === "cover") {
      ctx.fillStyle = mark.tool === "cover" ? "#ffffff" : "rgba(255,211,0,0.4)";
      ctx.fillRect(first.x, first.y, last.x - first.x, last.y - first.y);
    } else {
      ctx.lineWidth = mark.tool === "signature" ? 1.6 : mark.size / 6;
      ctx.beginPath();
      ctx.moveTo(first.x, first.y);
      for (const p of mark.points) ctx.lineTo(p.x, p.y);
      ctx.stroke();
    }
    ctx.restore();
  }
}
export async function raster(sheet: Sheet, requested: number, overlay = false, maxSide = 8192) {
  const page = await sheet.source.pdf.getPage(sheet.number);
  const rotation = (page.rotate + sheet.rotation) % 360;
  const base = page.getViewport({ scale: 1, rotation });
  const scale = Math.min(
    requested,
    maxSide / Math.max(base.width, base.height),
    Math.sqrt(12000000 / (base.width * base.height)),
  );
  const viewport = page.getViewport({ scale, rotation });
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  if (!overlay) await page.render({ canvas, viewport }).promise;
  paint(canvas, sheet.marks, sheet.rotation, scale);
  return { canvas, scale, width: base.width, height: base.height, rotation };
}
