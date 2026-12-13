import type { sourceStyles } from "./pdfFonts";
import type { PDFPageProxy } from "pdfjs-dist";
import type { Mark, Sheet } from "../WorkshopStore";

export function textRuns(
  sheet: Sheet,
  page: PDFPageProxy,
  { items }: Awaited<ReturnType<PDFPageProxy["getTextContent"]>>,
  styles?: ReturnType<typeof sourceStyles>,
) {
  const runs: Mark[] = [];

  const viewport = page.getViewport({ scale: 1, rotation: (page.rotate + sheet.rotation) % 360 });

  for (const [index, item] of items.entries()) {
    if (!("str" in item) || !item.str.trim()) continue;
    const [a, b, , , tx, ty] = item.transform as [number, number, number, number, number, number];
    const [x, y] = viewport.convertToViewportPoint(tx, ty) as [number, number];
    const [dx, dy] = viewport.convertToViewportPoint(tx + a, ty + b) as [number, number];
    if (dx <= x || Math.abs(dy - y) > 0.1) continue;
    const size = dx - x,
      width = item.width * page.userUnit;
    const previous = sheet.marks.find((m) => m.item === index);
    const style = styles?.get(index);
    if (width > 0)
      runs.push({
        tool: "replace",
        item: index,
        originalText: item.str,
        text: previous?.text ?? item.str,
        rotation: sheet.rotation,
        color: style?.color ?? "#000000",
        ...(style
          ? { style: { ...style.font, limit: Math.max(width, viewport.width - x - size * 0.4) } }
          : {}),
        size,
        points: [
          { x, y },
          { x: x + width, y },
        ],
      });
  }
  // Respect adjacent columns while leaving room for edits in open space.
  const sorted = [...runs].sort((a, b) => a.points[0]!.y - b.points[0]!.y);
  for (const [index, run] of sorted.entries()) {
    if (!run.style) continue;
    const first = run.points[0]!,
      last = run.points[1]!;
    for (const step of [-1, 1]) {
      for (let j = index + step; j >= 0 && j < sorted.length; j += step) {
        const next = sorted[j]!.points[0]!;
        if (Math.abs(next.y - first.y) > run.size * 0.65) break;
        if (next.x >= last.x - 0.1)
          run.style.limit = Math.min(
            run.style.limit,
            Math.max(last.x - first.x, next.x - first.x - 1),
          );
      }
    }
  }
  return runs;
}

export function textBox(mark: Mark, zoom: number) {
  const first = mark.points[0]!,
    last = mark.points.at(-1)!;
  const insert = mark.tool === "text";
  return {
    left: first.x * zoom,
    top: (first.y - (insert ? 0 : mark.size * 0.85)) * zoom,
    width: insert ? 2 : (last.x - first.x) * zoom,
    height: mark.size * 1.1 * zoom,
  };
}

export function historyShortcut(event: KeyboardEvent) {
  if (
    event.defaultPrevented ||
    event.altKey ||
    event.isComposing ||
    !(event.ctrlKey || event.metaKey)
  )
    return null;
  if (
    event.target instanceof Element &&
    event.target.closest(
      'input,textarea,select,[contenteditable="true"],[role="textbox"],[role="dialog"],[role="menu"]',
    )
  )
    return null;
  const key = event.code || event.key.toLowerCase();
  if (key === "KeyZ" || key === "z") return event.shiftKey ? "redo" : "undo";
  if (key === "KeyY" || key === "y") return "redo";
  return null;
}
