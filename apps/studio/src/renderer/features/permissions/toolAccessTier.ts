import type { AccessListDto, ToolDto, ToolTier } from "@zvs/shared";

type AccessRow = Pick<
  AccessListDto["tools"][number],
  "id" | "tool" | "displayName" | "scope" | "tier"
>;

export function accessRows(
  tools: readonly Pick<ToolDto, "key" | "displayName">[],
  grants: readonly AccessRow[],
): AccessRow[] {
  const global = new Set(grants.filter((row) => row.scope === "global").map((row) => row.tool));
  const rows = [...grants];
  for (const tool of tools) {
    if (!global.has(tool.key)) {
      rows.push({
        id: `default:${tool.key}`,
        tool: tool.key,
        displayName: tool.displayName,
        scope: "global",
        tier: "ask",
      });
    }
  }
  return rows.sort(
    (a, b) =>
      a.tool.localeCompare(b.tool) || Number(b.scope === "global") - Number(a.scope === "global"),
  );
}

const tiers: readonly ToolTier[] = ["auto", "ask", "off"];

export function accessTier(
  tool: Pick<ToolDto, "enabled" | "available" | "tier"> | undefined,
  global: ToolTier | undefined,
  scoped: ToolTier,
): ToolTier | null {
  if (!tool) return null;
  if (!tool.enabled || !tool.available) return "off";
  return (
    tiers[
      Math.max(tiers.indexOf(tool.tier), tiers.indexOf(global ?? "ask"), tiers.indexOf(scoped))
    ] ?? "off"
  );
}
