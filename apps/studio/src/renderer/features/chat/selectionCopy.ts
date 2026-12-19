import type { DocumentSelectionDto } from "@zvs/shared";

export const SELECTIONS_LABEL = "Прикреплённые фрагменты";
export const ASK_IN_CHAT = "Спросить в диалоге";
export const ANSWER_QUOTE_NAME = "Ответ ассистента";
const EXCERPT_PREVIEW = 48;

export function quoteText(selection: DocumentSelectionDto): string {
  // PDF selection includes the line endings of the printed page.
  if (selection.documentId === null || !/\.pdf$/iu.test(selection.name)) return selection.text;
  return selection.text
    .replace(/\r\n?/gu, "\n")
    .split(/\n(?:[ \t]*\n)+/u)
    .map((paragraph) =>
      paragraph
        .trim()
        .replace(/\u00ad[ \t]*\n[ \t]*/gu, "")
        .replace(/[ \t]*\n[ \t]*(?![ \t]|[•▪◦]|[-–—]\s|\d+[.)]\s)/gu, " "),
    )
    .join("\n\n");
}

export function selectionTitle(selection: DocumentSelectionDto): string {
  return selection.page === null
    ? selection.name
    : `${selection.name} · стр. ${selection.page.toLocaleString("ru-RU")}`;
}

export function excerptPreview(text: string, limit = EXCERPT_PREVIEW): string {
  const flat = text.replace(/\s+/gu, " ").trim();
  return flat.length <= limit ? flat : `${flat.slice(0, limit).trimEnd()}…`;
}

export function removeSelectionLabel(selection: DocumentSelectionDto): string {
  return `Открепить фрагмент: ${selectionTitle(selection)}`;
}
