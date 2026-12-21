export const categories = ["added", "changed", "fixed", "removed"] as const;
type Category = (typeof categories)[number];

export type ChangeKind = "style" | "func";

interface ReleaseItem {
  kind: ChangeKind | null;
  text: string;
}

function parseItem(text: string): ReleaseItem {
  const match = /^\[(style|func)\]\s+(.+)$/u.exec(text);
  if (!match) return { kind: null, text };
  return { kind: match[1] === "style" ? "style" : "func", text: match[2] ?? text };
}

export interface Release {
  version: string;
  date: string;
  groups: { category: Category; items: ReleaseItem[] }[];
}

const dateLabel = new Intl.DateTimeFormat("ru-RU", { dateStyle: "long", timeZone: "UTC" });
const semver = /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/u;

function parseRelease(version: string, markdown: string): Release | null {
  if (!semver.test(version)) return null;
  const [heading, ...lines] = markdown.trim().split(/\r?\n/u);
  const iso = /^# (\d{4}-\d{2}-\d{2})$/u.exec(heading ?? "")?.[1];
  if (!iso) return null;
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime()) || !date.toISOString().startsWith(iso)) return null;

  // Only headings and plain list items are supported. Shared files never supply markup.
  const groups = categories.map((category) => ({ category, items: [] as string[] }));
  let current: string[] | undefined;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("#")) {
      current = groups.find((group) => line === "## " + group.category)?.items;
    } else if (current && /^[-*] /u.test(line)) {
      current.push(line.slice(2).trim());
    } else if (current?.length && /^\s/u.test(raw)) {
      current[current.length - 1] += " " + line;
    }
  }
  const populated = groups
    .filter((group) => group.items.length)
    .map(({ category, items }) => ({ category, items: items.map(parseItem) }));
  return populated.length ? { version, date: dateLabel.format(date), groups: populated } : null;
}

export function releasesFrom(files: Record<string, string>): Release[] {
  return Object.entries(files)
    .map(([version, markdown]) => parseRelease(version, markdown))
    .filter((release): release is Release => release !== null)
    .sort((a, b) => b.version.localeCompare(a.version, "en", { numeric: true }));
}
