import type { HighlighterCore, ThemedToken } from "shiki/core";

export type CodeLine = readonly ThemedToken[];

export const HIGHLIGHT_LIMIT = 100_000;
const LINE_LIMIT = 2_000;
const CACHE_LIMIT = 100;

const cache = new Map<string, readonly CodeLine[]>();
let engine: Promise<HighlighterCore> | null = null;

function cacheKey(code: string, language: string): string {
  return `${language}\0${code}`;
}

async function createEngine(): Promise<HighlighterCore> {
  const [{ createHighlighterCore }, { createJavaScriptRegexEngine }, { SYNTAX_THEME }] =
    await Promise.all([
      import("shiki/core"),
      import("shiki/engine/javascript"),
      import("./syntaxTheme"),
    ]);
  return createHighlighterCore({
    engine: createJavaScriptRegexEngine({ forgiving: true }),
    themes: [SYNTAX_THEME],
    langs: [],
  });
}

function loadEngine(): Promise<HighlighterCore> {
  engine ??= createEngine().catch((error: unknown) => {
    engine = null;
    throw error;
  });
  return engine;
}

export function cachedLines(code: string, language: string): readonly CodeLine[] | null {
  return cache.get(cacheKey(code, language.toLowerCase())) ?? null;
}

export async function highlight(
  code: string,
  languageName: string,
): Promise<readonly CodeLine[] | null> {
  const language = languageName.toLowerCase();
  const key = cacheKey(code, language);
  const known = cache.get(key);
  if (known !== undefined) return known;
  if (code.length > HIGHLIGHT_LIMIT) return null;
  try {
    const { bundledLanguages } = await import("shiki/langs");
    if (!Object.hasOwn(bundledLanguages, language)) return null;
    const highlighter = await loadEngine();
    await highlighter.loadLanguage(bundledLanguages[language as keyof typeof bundledLanguages]);
    const lines = highlighter.codeToTokensBase(code, {
      lang: language,
      theme: "zvs",
      tokenizeMaxLineLength: LINE_LIMIT,
    });
    cache.set(key, lines);
    const [oldest] = cache.keys();
    if (cache.size > CACHE_LIMIT && oldest !== undefined) cache.delete(oldest);
    return lines;
  } catch {
    return null;
  }
}
