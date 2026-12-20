import type { GitChangesDto } from "@zvs/shared";

export type GitFile = GitChangesDto["local"][number];
export interface Tree {
  folders: Map<string, Tree>;
  files: GitFile[];
}
export function fileTree(files: GitFile[]): Tree {
  const root: Tree = { folders: new Map(), files: [] };
  for (const file of files) {
    let node = root;
    for (const name of file.path.split("/").slice(0, -1)) {
      let next = node.folders.get(name);
      if (!next) {
        next = { folders: new Map(), files: [] };
        node.folders.set(name, next);
      }
      node = next;
    }
    node.files.push(file);
  }
  return root;
}

export type Line = { number: number; text: string };
export type Row = { left?: Line; right?: Line; context?: boolean; gap?: number };
export function diffRows(patch: string): Row[] {
  const rows: Row[] = [];
  let old = 0,
    next = 0,
    active = false;
  let removed: Line[] = [],
    added: Line[] = [];
  function flush() {
    for (let i = 0; i < Math.max(removed.length, added.length); i++) {
      const left = removed[i],
        right = added[i];
      rows.push({ ...(left && { left }), ...(right && { right }) });
    }
    removed = [];
    added = [];
  }
  for (const line of patch.split("\n")) {
    const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
    if (hunk) {
      flush();
      const start = Number(hunk[1]);
      const gap = start - (active ? old : 1);
      if (gap > 0) rows.push({ gap });
      old = start;
      next = Number(hunk[2]);
      active = true;
    } else if (active) {
      const text = line.slice(1);
      if (line.startsWith("-")) removed.push({ number: old++, text });
      if (line.startsWith("+")) added.push({ number: next++, text });
      if (line.startsWith(" ")) {
        flush();
        rows.push({
          context: true,
          left: { number: old++, text },
          right: { number: next++, text },
        });
      }
    }
  }
  flush();
  return rows;
}
