import { SECTION_LABELS } from "../features/preferences/preferencesPresentation";
import { SETTING_ENTRIES } from "../features/preferences/settingsIndex";
import type { PreferenceSection } from "../stores/UiStore";
import type { ConversationId } from "@zvs/shared";

export type SearchKind =
  | "action"
  | "file"
  | "setting"
  | "tool"
  | "secret"
  | "provider"
  | "conversation"
  | "skill"
  | "plugin"
  | "connector"
  | "service"
  | "page";

export type SearchTarget =
  | { readonly type: "action"; readonly run: () => void }
  | { readonly type: "setting"; readonly section: PreferenceSection; readonly id: string }
  | { readonly type: "conversation"; readonly id: ConversationId }
  | { readonly type: "route"; readonly path: string }
  | { readonly type: "entity"; readonly path: string; readonly select: () => void };

export interface SearchEntry {
  readonly key: string;
  readonly kind: SearchKind;
  readonly label: string;
  readonly detail?: string;
  readonly aliases?: readonly string[];
  readonly target: SearchTarget;
}

export interface SearchMatch extends SearchEntry {
  readonly highlight?: readonly [number, number];
}

const RESULT_LIMIT = 12;

function normalize(value: string) {
  return value.toLocaleLowerCase("ru-RU").replaceAll("ё", "е");
}

const settings: SearchEntry[] = SETTING_ENTRIES.map(({ id, label, section }) => ({
  key: "setting:" + id,
  kind: "setting",
  label,
  detail: SECTION_LABELS[section],
  target: { type: "setting", section, id },
}));

export function recentResults(
  keys: readonly string[],
  entries: readonly SearchEntry[],
): SearchEntry[] {
  const byKey = new Map([...settings, ...entries].map((item) => [item.key, item]));
  return keys
    .flatMap((key) => {
      const item = byKey.get(key);
      return item ? [item] : [];
    })
    .slice(0, 5);
}

// Allow one insertion, deletion, replacement or adjacent transposition.
function near(word: string, term: string) {
  if (term.length < 4 || Math.abs(word.length - term.length) > 1) return false;
  let i = 0;
  while (i < word.length && word[i] === term[i]) i++;
  if (word.length !== term.length)
    return (
      word.slice(i + Number(word.length > term.length)) ===
      term.slice(i + Number(term.length > word.length))
    );
  return (
    word.slice(i + 1) === term.slice(i + 1) ||
    (word[i] === term[i + 1] && word[i + 1] === term[i] && word.slice(i + 2) === term.slice(i + 2))
  );
}

export function findStudioResults(
  query: string,
  entries: readonly SearchEntry[],
  history: ReadonlySet<string> = new Set(),
): SearchMatch[] {
  const text = query.trim();
  const mode = text.startsWith(">") ? "action" : text.startsWith("@") ? "file" : null;
  const needle = normalize(mode ? text.slice(1).trim() : text);
  if (!mode && !needle) return [];
  const terms = needle.split(/\s+/);
  const matches: { score: number; match: SearchMatch }[] = [];
  for (const entry of mode ? entries : [...settings, ...entries]) {
    if (mode ? entry.kind !== mode : entry.kind === "file") continue;
    const label = normalize(entry.label);
    const start = label.indexOf(needle);
    if (!needle) matches.push({ score: 0, match: entry });
    else if (start !== -1)
      matches.push({
        score: label === needle ? 0 : start === 0 ? 1 : 2,
        match: { ...entry, highlight: [start, start + needle.length] },
      });
    else if (entry.target.type === "conversation" && history.has(entry.target.id))
      matches.push({ score: 3, match: { ...entry, detail: "В сообщениях" } });
    else {
      const fields = [label, ...(entry.aliases ?? []).map(normalize)];
      if (terms.every((term) => fields.some((field) => field.includes(term))))
        matches.push({ score: 3, match: entry });
      else if (
        terms.every(
          (term) =>
            label.includes(term) || label.split(/[^\p{L}\p{N}]+/u).some((word) => near(word, term)),
        )
      )
        matches.push({ score: 4, match: entry });
    }
  }
  return matches
    .sort((a, b) => a.score - b.score)
    .slice(0, RESULT_LIMIT)
    .map((item) => item.match);
}

export type SearchSource = () => Promise<readonly SearchEntry[]>;

export function loadSearchSources(
  sources: readonly SearchSource[],
  publish: (snapshot: {
    readonly entries: readonly SearchEntry[];
    readonly pending: number;
    readonly failed: number;
  }) => void,
): () => void {
  const batches: (readonly SearchEntry[])[] = sources.map(() => []);
  let pending = sources.length;
  let failed = 0;
  let disposed = false;
  const update = () => {
    if (!disposed) publish({ entries: batches.flat(), pending, failed });
  };
  update();
  sources.forEach((load, index) => {
    void Promise.resolve()
      .then(load)
      .then(
        (entries) => {
          batches[index] = entries;
        },
        () => {
          failed += 1;
        },
      )
      .finally(() => {
        pending -= 1;
        update();
      });
  });
  return () => {
    disposed = true;
  };
}
