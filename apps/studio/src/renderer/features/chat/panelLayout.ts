import type { SidePanel } from "./ChatStore";

export type Tool = SidePanel | "terminal";
export type Edge = "left" | "right" | "top" | "bottom";
export type Placement = { tool: Tool; edge: Edge | "float" };
export type Rect = { left: number; top: number; width: number; height: number };
export type Divider = {
  id: string;
  box: Rect;
  vertical: boolean;
  min: number;
  max: number;
  value: number;
  reversed: boolean;
};
export const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(value, max));
const gap = 8;

export function panelLayout(
  bounds: Rect,
  tools: Tool[],
  placements: Placement[],
  sizes: Record<string, number>,
  browserWidth: number,
  terminalHeight: number,
) {
  const boxes = new Map<Tool | "chat", Rect>();
  const dividers: Divider[] = [];
  function split(
    box: Rect,
    id: string,
    edge: Edge,
    initial: number,
    minimum: number,
    reserve: number,
  ): [Rect, Rect] {
    const vertical = edge === "left" || edge === "right";
    const reversed = edge === "right" || edge === "bottom";
    const length = vertical ? "width" : "height";
    const offset = vertical ? "left" : "top";
    const available = Math.max(0, box[length] - gap);
    const min = Math.min(minimum, Math.floor((available * minimum) / (minimum + reserve)));
    const max = Math.max(min, available - reserve);
    const value = clamp(sizes[id] ?? initial, min, max);
    const rest = available - value;
    dividers.push({
      id,
      vertical,
      reversed,
      min,
      max,
      value,
      box: { ...box, [offset]: box[offset] + (reversed ? rest : value), [length]: gap },
    });
    return [
      { ...box, [offset]: box[offset] + (reversed ? rest + gap : 0), [length]: value },
      { ...box, [offset]: box[offset] + (reversed ? 0 : value + gap), [length]: rest },
    ];
  }
  const automatic = tools.filter((tool) => !placements.some((p) => p.tool === tool));
  const tiles = automatic.filter((tool) => tool !== "terminal");
  let main = bounds;
  // The most recently docked edge spans the entire workspace.
  for (const { tool, edge } of placements) {
    if (!tools.includes(tool) || edge === "float") continue;
    const horizontal = edge === "bottom" || edge === "top";
    const [panel, rest] = split(
      main,
      tool + edge,
      edge,
      horizontal ? main.height * 0.35 : main.width * 0.32,
      horizontal ? 155 : 240,
      horizontal ? 310 : 460,
    );
    boxes.set(tool, panel);
    main = rest;
  }
  if (automatic.includes("terminal")) {
    const [panel, rest] = split(main, "terminal", "bottom", terminalHeight, 150, 300);
    boxes.set("terminal", panel);
    main = rest;
  }
  if (tiles.length) {
    const narrow = main.width < 700;
    const columns = tiles.length > 2;
    const wide = tiles.includes("browser");
    const width = wide ? browserWidth : tiles.includes("git") ? 780 : columns ? 620 : 312;
    const [dock, rest] = narrow
      ? split(main, "below", "bottom", main.height * 0.48, 180, 260)
      : split(
          main,
          wide ? "browser" : tiles.includes("git") ? "git" : columns ? "double" : "rail",
          "right",
          width,
          columns ? 460 : 240,
          450,
        );
    main = rest;
    function stack(rect: Rect, first: Tool, second: Tool | undefined, id: string) {
      if (!second) {
        boxes.set(first, rect);
        return;
      }
      const [top, bottom] = split(rect, id, "top", rect.height / 2, 150, 150);
      boxes.set(first, top);
      boxes.set(second, bottom);
    }
    const [one, two, three, four, five] = tiles;
    if (one && three) {
      const [left, right] = split(dock, "columns", "left", dock.width / 2, 220, 220);
      stack(left, one, two, "first");
      if (five && four) {
        const [top, rest] = split(right, "third", "top", right.height / 3, 130, 260);
        boxes.set(three, top);
        stack(rest, four, five, "second");
      } else stack(right, three, four, "second");
    } else if (one) stack(dock, one, two, "first");
  }
  boxes.set("chat", main);
  return { boxes, dividers };
}
