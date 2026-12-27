import { plural } from "../../../ui/plural";

export const ARCHIVE_ROW = {
  key: "data.archivedDialogs",
  label: "Архив диалогов",
  hint: "Просмотр, восстановление и удаление архивных диалогов.",
} as const;
export const ARCHIVE_CONVERSATION = "Архивировать";
export const ARCHIVE_DONE = "Диалог перемещён в архив";
export const ARCHIVE_UNDO = "Отменить";
export const ARCHIVE_RESTORE = "Восстановить";
export const ARCHIVE_RESTORED = "Диалог восстановлен";
export const ARCHIVE_REMOVE = "Удалить";
export const ARCHIVE_RETRY = "Обновить";
export const ARCHIVE_LOADING = "Загрузка архива диалогов";
export const ARCHIVE_EMPTY = "Архивных диалогов нет";
export const ARCHIVE_EMPTY_HINT = "Диалог перемещается в архив из меню «Действия».";
export const ARCHIVE_LOAD_ERROR = "Не удалось загрузить архив диалогов.";
export const ARCHIVE_RESTORE_ERROR = "Не удалось восстановить диалог.";
export const ARCHIVE_REMOVE_ERROR = "Не удалось удалить диалог.";

const updatedAt = new Intl.DateTimeFormat("ru-RU", { dateStyle: "medium", timeStyle: "short" });

export function archivedCount(count: number): string {
  return plural(count, "диалог", "диалога", "диалогов");
}

export function archivedDetail(timestamp: number, project: string | null): string {
  const date = updatedAt.format(timestamp);
  return project === null ? date : `${project} · ${date}`;
}
