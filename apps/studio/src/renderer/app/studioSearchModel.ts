import { SECTION_LABELS } from "../features/preferences/preferencesPresentation";
import { searchSettings } from "../features/preferences/settingsIndex";
import type { PreferenceSection } from "../stores/UiStore";
import type { ConversationId } from "@zvs/shared";

export type SearchKind =
  | "setting"
  | "tool"
  | "secret"
  | "provider"
  | "conversation"
  | "skill"
  | "plugin"
  | "connector"
  | "page";

export type SearchTarget =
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

export function findStudioResults(query: string, entries: readonly SearchEntry[]): SearchMatch[] {
  const text = query.trim();
  if (text.length === 0) return [];
  const needle = normalize(text);
  const terms = needle.split(/\s+/);
  const settings = searchSettings(text).map(({ entry, start, end }) => ({
    score: normalize(entry.label) === needle ? 0 : start === 0 ? 1 : 2,
    match: {
      key: `setting:${entry.id}`,
      kind: "setting" as const,
      label: entry.label,
      detail: SECTION_LABELS[entry.section],
      target: { type: "setting" as const, section: entry.section, id: entry.id },
      highlight: [start, end] as const,
    },
  }));
  const matches = entries.flatMap((entry) => {
    const label = normalize(entry.label);
    const start = label.indexOf(needle);
    if (start !== -1) {
      return [
        {
          score: label === needle ? 0 : start === 0 ? 1 : 2,
          match: { ...entry, highlight: [start, start + needle.length] as const },
        },
      ];
    }
    const haystack = [label, ...(entry.aliases ?? []).map(normalize)];
    return terms.every((term) => haystack.some((field) => field.includes(term)))
      ? [{ score: 3, match: entry }]
      : [];
  });
  return [...settings, ...matches]
    .sort((left, right) => left.score - right.score)
    .slice(0, RESULT_LIMIT)
    .map(({ match }) => match);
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
