import type { PDFPageProxy, OPS } from "pdfjs-dist";
import type { Mark } from "../WorkshopStore";

type Content = Awaited<ReturnType<PDFPageProxy["getTextContent"]>>;
type Operators = Awaited<ReturnType<PDFPageProxy["getOperatorList"]>>;
type PdfOps = Pick<
  typeof OPS,
  | "save"
  | "restore"
  | "setFont"
  | "showText"
  | "setFillRGBColor"
  | "paintFormXObjectBegin"
  | "paintFormXObjectEnd"
>;
interface Face {
  loadedName?: string;
  name?: string;
  fallbackName?: string;
  systemFontInfo?: { css: string };
  bold?: boolean;
  black?: boolean;
  italic?: boolean;
  missingFile?: boolean;
  disableFontFace?: boolean;
  isType3Font?: boolean;
}
interface FontInfo {
  glyphs: Map<string, string>;
  family: string;
  weight: number;
  italic: boolean;
}
export interface RunStyle extends FontInfo {
  background?: string;
  limit: number;
}

function fontInfo(face: Face): FontInfo {
  const name = face.name?.replace(/^[A-Z]{6}\+/, "") ?? "";
  const family = name.replace(/[-,].*$/, "").replace(/[^\p{L}0-9 ]/gu, "");
  const fallback =
    face.systemFontInfo?.css ??
    [family && '"' + family + '"', face.fallbackName || "sans-serif"].filter(Boolean).join(", ");
  const loaded = face.loadedName;
  const embedded = loaded && !face.missingFile && !face.disableFontFace && !face.isType3Font;
  return {
    family: embedded ? '"' + loaded + '", ' + fallback : fallback,
    italic: !!face.italic || /italic|oblique/i.test(name),
    weight: face.black
      ? 900
      : face.bold || /bold/i.test(name)
        ? 700
        : /light/i.test(name)
          ? 300
          : 400,
    glyphs: new Map(),
  };
}

// PDF.js remaps subset fonts to private character codes. Recover the mapping
// from the same text operators used to paint the source, scoped to each font.
export function sourceStyles(
  page: PDFPageProxy,
  content: Content,
  operators: Operators,
  ops: PdfOps,
) {
  const fonts = new Map<string, FontInfo>();
  const colors = new Map<string, { text: string; offset: number; ink: string[] }>();
  const stack: { font: string; color: string }[] = [];
  let state = { font: "", color: "#000000" };
  for (const [index, op] of operators.fnArray.entries()) {
    const args = operators.argsArray[index] as unknown[] | null;
    if (op === ops.save || op === ops.paintFormXObjectBegin) stack.push({ ...state });
    else if (op === ops.restore || op === ops.paintFormXObjectEnd) state = stack.pop() ?? state;
    else if (op === ops.setFont && typeof args?.[0] === "string") state.font = args[0];
    else if (op === ops.setFillRGBColor && typeof args?.[0] === "string") state.color = args[0];
    else if (op === ops.showText && Array.isArray(args?.[0])) {
      const id = state.font;
      let info = fonts.get(id);
      if (!info) {
        const face = page.commonObjs.has(id) ? (page.commonObjs.get(id) as Face) : {};
        info = fontInfo(face);
        fonts.set(id, info);
      }
      const stream = colors.get(id) ?? { text: "", offset: 0, ink: [] as string[] };

      for (const glyph of args[0] as (
        number | { unicode?: string; fontChar?: string; isInFont?: boolean }
      )[]) {
        if (typeof glyph === "number" || !glyph.unicode) continue;
        const normalized = glyph.unicode.replace(/\s/g, "");
        stream.text += normalized;
        for (let p = 0; p < normalized.length; p++) stream.ink.push(state.color);
        if (glyph.fontChar && glyph.isInFont !== false && [...glyph.unicode].length === 1)
          info.glyphs.set(glyph.unicode, glyph.fontChar);
      }
      colors.set(id, stream);
    }
  }
  const result = new Map<number, { font: FontInfo; color: string }>();
  const active = new Map<string, string>();
  for (const [i, item] of content.items.entries()) {
    if (!("str" in item) || !item.str.trim()) continue;
    const id = item.fontName;
    const stream = colors.get(id);
    const font = fonts.get(id) ?? fontInfo({ fallbackName: content.styles[id]?.fontFamily });
    if (stream) {
      const value = item.str.replace(/\s/g, "");
      const at = stream.text.indexOf(value, stream.offset);
      if (at >= 0) {
        active.set(id, stream.ink[at] ?? "#000000");
        stream.offset = at + value.length;
      }
    }
    result.set(i, { font, color: active.get(id) ?? "#000000" });
  }
  return result;
}

export function encodeGlyphs(text: string, style: RunStyle) {
  return Array.from(text, (char) => style.glyphs.get(char) ?? char).join("");
}

export function replacementLayout(ctx: CanvasRenderingContext2D, mark: Mark) {
  const style = mark.style;
  const width = mark.points[1]!.x - mark.points[0]!.x;
  const css = style
    ? (style.italic ? "italic " : "") + style.weight + " " + mark.size + "px " + style.family
    : mark.size + "px sans-serif";
  ctx.font = css;
  ctx.fontKerning = "none";
  const encode = (s: string) => (style ? encodeGlyphs(s, style) : s);
  const original = ctx.measureText(encode(mark.originalText ?? ""));
  const text = encode(mark.text);
  const measured = ctx.measureText(text).width;
  const ratio = original.width > 0 ? width / original.width : 1;
  const scaleX = measured > 0 ? Math.min(ratio, (style?.limit ?? width) / measured) : ratio;
  return { text, scaleX, width: scaleX * measured, original };
}

export function drawReplacement(ctx: CanvasRenderingContext2D, mark: Mark) {
  const first = mark.points[0]!,
    last = mark.points[1]!;
  const { text, scaleX, original } = replacementLayout(ctx, mark);
  const ascent = Math.max(mark.size * 0.8, original.actualBoundingBoxAscent || 0);
  const descent = Math.max(mark.size * 0.2, original.actualBoundingBoxDescent || 0);
  ctx.fillStyle = mark.style?.background ?? "#ffffff";
  ctx.fillRect(first.x, first.y - ascent, last.x - first.x, ascent + descent);
  ctx.fillStyle = mark.color;
  ctx.translate(first.x, first.y);
  ctx.scale(scaleX, 1);
  ctx.fillText(text, 0, 0);
}
// Sample a narrow strip on the unscaled page preview once, before the edit.
// The most frequent pixel is the paper color on flat fills, including dark panels.
export function withPaperColor(root: HTMLElement, run: Mark, zoom: number): Mark {
  if (!run.style) return run;
  const canvas = root.closest("[data-pdf-page]")?.querySelector("canvas");
  const ctx = canvas?.getContext("2d");
  if (!canvas || !ctx || !root.clientWidth || !root.clientHeight) return run;
  const first = run.points[0]!,
    last = run.points[1]!;
  const bounds = root.getBoundingClientRect();
  const sx = canvas.width / bounds.width,
    sy = canvas.height / bounds.height;
  const scale = 1 / zoom;
  const x = Math.max(0, Math.floor((first.x * sx) / scale)),
    y = Math.max(0, Math.floor(((first.y - run.size * 0.8) * sy) / scale));
  const w = Math.min(512, Math.ceil(((last.x - first.x) * sx) / scale), canvas.width - x);
  const h = Math.min(128, Math.ceil((run.size * sy) / scale), canvas.height - y);
  if (w < 1 || h < 1) return run;
  const pixels = ctx.getImageData(x, y, w, h).data;
  const counts = new Map<number, number>();
  let background = 0xffffff,
    max = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    const rgb = (pixels[i]! << 16) | (pixels[i + 1]! << 8) | pixels[i + 2]!;
    const count = (counts.get(rgb) ?? 0) + 1;
    counts.set(rgb, count);
    if (count > max) {
      max = count;
      background = rgb;
    }
  }
  return {
    ...run,
    style: { ...run.style, background: "#" + background.toString(16).padStart(6, "0") },
  };
}
