const FENCE = /^([ \t]*)(?:[-*+>][ \t]+|\d+[.)][ \t]+)*(`{3,}|~{3,}|\$\$+)(.*)$/u;
const LIST_ITEM = /^(?:[-*+]|\d{1,9}[.)])(?:[ \t]|$)/u;
const DOCUMENT_WIDE = /^[ \t>]*\[[^\]\n]+\]:/mu;
const RAW_BLOCK = /^[ \t>]*<(?:script|pre|style|textarea|!--|\?|![a-z]|!\[CDATA\[)/imu;

interface OpenFence {
  readonly marker: string;
  readonly nested: boolean;
}

function openedFence(line: string): OpenFence | null {
  const match = FENCE.exec(line);
  const marker = match?.[2];
  if (match === null || marker === undefined) return null;
  const info = match[3] ?? "";
  if (marker.startsWith("`") && info.includes("`")) return null;
  if (marker.startsWith("$") && info.includes("$")) return null;
  return { marker, nested: !line.startsWith(marker) };
}

function closesFence(line: string, fence: OpenFence): boolean {
  const text = line.trim();
  const symbol = fence.marker.charAt(0);
  return text.length >= fence.marker.length && [...text].every((char) => char === symbol);
}

export function markdownSegments(text: string): string[] {
  if (DOCUMENT_WIDE.test(text) || RAW_BLOCK.test(text)) return [text];
  const segments: string[] = [];
  let start = 0;
  let offset = 0;
  let fence: OpenFence | null = null;
  let blank = false;
  for (const line of text.split("\n")) {
    const empty = line.trim().length === 0;
    if (fence !== null) {
      if (closesFence(line, fence)) fence = null;
      else if (fence.nested && !empty && !/^[ \t>]/u.test(line)) break;
    } else {
      if (blank && !empty && offset > start && !/^[ \t]/u.test(line) && !LIST_ITEM.test(line)) {
        segments.push(text.slice(start, offset));
        start = offset;
      }
      fence = openedFence(line);
    }
    blank = empty;
    offset += line.length + 1;
  }
  segments.push(text.slice(start));
  return segments;
}
