import { withPaperColor } from "./pdfFonts";
import type { Mark, Point } from "../WorkshopStore";

export interface FragmentEdit {
  run: Mark;
  start: number;
  end: number;
  text: string;
}
export interface PdfSelection {
  text: string;
  highlights: Mark[];
  fragments: FragmentEdit[];
}

export function readSelection(
  root: HTMLElement,
  editable: WeakMap<Element, Mark>,
  zoom: number,
  rotation: number,
  point: Point | null,
): PdfSelection | null {
  const selection = root.ownerDocument.getSelection();
  if (!selection || selection.isCollapsed || !selection.rangeCount) return null;
  const range = selection.getRangeAt(0);
  if (!root.contains(range.commonAncestorContainer)) return null;
  const text = selection.toString();
  if (!text.trim()) return null;
  // Fully selected spans can contribute both element and text rectangles.
  const seen = new Set<string>();
  const rects = Array.from(range.getClientRects()).filter((r) => {
    const key = [r.left, r.top, r.width, r.height].join(",");
    if (!r.width || !r.height || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  if (
    !rects.length ||
    (point &&
      !rects.some(
        (r) => point.x >= r.left && point.x <= r.right && point.y >= r.top && point.y <= r.bottom,
      ))
  )
    return null;
  const bounds = root.getBoundingClientRect();
  const highlights = rects.map((r): Mark => ({
    tool: "highlight",
    rotation,
    text: "",
    size: 0,
    color: "",
    points: [
      { x: (r.left - bounds.left) / zoom, y: (r.top - bounds.top) / zoom },
      { x: (r.right - bounds.left) / zoom, y: (r.bottom - bounds.top) / zoom },
    ],
  }));
  const fragments: FragmentEdit[] = [];
  for (const span of root.querySelectorAll("span")) {
    const node = span.firstChild;
    if (!node || node.nodeType !== Node.TEXT_NODE || !range.intersectsNode(node)) continue;
    const start = range.startContainer === node ? range.startOffset : 0;
    const end = range.endContainer === node ? range.endOffset : (node.textContent?.length ?? 0);
    const value = node.textContent?.slice(start, end) ?? "";
    if (!value.trim()) continue;
    const run = editable.get(span);
    if (!run) return { text, highlights, fragments: [] };
    fragments.push({ run: withPaperColor(root, run, zoom), start, end, text: value });
  }
  return { text, highlights, fragments };
}

export function selectionValue(fragments: FragmentEdit[]) {
  return fragments.map((part) => part.text).join("\n");
}

// Preserve the original line slots when only part of a selection changes.
// Pasted paragraphs without matching line breaks are distributed over the remaining slots.
export function replaceFragments(fragments: FragmentEdit[], value: string) {
  const lines = value.split("\n");
  let values = lines;
  if (lines.length !== fragments.length) {
    let start = 0,
      end = fragments.length,
      tail = lines.length;
    while (start < end && start < tail && fragments[start]?.text === lines[start]) start++;
    while (start < end && start < tail && fragments[end - 1]?.text === lines[tail - 1]) {
      end--;
      tail--;
    }
    if (start === end) {
      if (start > 0) start--;
      else {
        end++;
        tail++;
      }
    }
    const parts = fragments.slice(start, end);
    const words = lines.slice(start, tail).join(" ").split(/(\s+)/u).filter(Boolean);
    const total = parts.reduce((n, f) => n + f.text.length, 0);
    const length = words.join("").length;
    let offset = 0,
      consumed = 0,
      index = 0;
    const changed = parts.map(({ text }, i) => {
      offset += text.length;
      const limit = i === parts.length - 1 ? Infinity : (length * offset) / total;
      let result = "";
      while (index < words.length) {
        const token = words[index]!;
        if (consumed + token.length / 2 > limit) break;
        result += token;
        consumed += token.length;
        index++;
      }
      return result.trim();
    });
    values = [...lines.slice(0, start), ...changed, ...lines.slice(tail)];
  }
  return fragments.map(({ run, start, end }, index) => ({
    ...run,
    text: run.text.slice(0, start) + (values[index] ?? "") + run.text.slice(end),
  }));
}
