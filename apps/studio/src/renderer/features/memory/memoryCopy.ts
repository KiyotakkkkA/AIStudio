import { AppErrorCode, type MemoryDto } from "@zvs/shared";
import { isIpcError } from "@zvs/ipc";
import { plural } from "../connections/connectionPresentation";

export const MEMORY_TOOL = "chat.memory";

export const MEMORY_PANEL = "Память";
export const PANEL_ACCOUNT = "Общая память";
export const PANEL_PROJECT = "Этот проект";
export const PANEL_DIALOG = "Этот диалог";
export const PANEL_EMPTY = "Записей нет.";
export const PANEL_MANAGE = "Управление памятью";
export const PANEL_OFF = "Использование памяти отключено.";

export const ENABLED_ROW = {
  key: "memory.enabled",
  label: "Разрешить использовать факты о вас",
  hint: "Использование сохранённых фактов при формировании ответа.",
} as const;

export const MODEL_ROW = {
  key: "memory.model",
  label: "Разрешить изменять факты о вас",
  hint: "Добавление, изменение и удаление записей памяти моделью.",
} as const;

export const MEMORY_RECORDS_ROW = {
  key: "memory.records",
  label: "Память",
  hint: "Просмотр, добавление и удаление фактов из общей памяти, памяти проектов и диалогов.",
} as const;

export const MEMORY_SAVED = "Сохранённые сведения";

export const SCOPE_TABS_LABEL = "Область памяти";
export const ACCOUNT_TAB = "Общая";
export const PROJECT_TAB = "Проекты";
export const DIALOG_TAB = "Диалоги";
export const ACCOUNT_HINT = "Факты о пользователе. Доступны во всех диалогах.";
export const PROJECT_HINT = "Факты одного проекта. Доступны во всех его диалогах.";
export const DIALOG_HINT = "Факты одного диалога. Удаляются вместе с ним.";
export const ACCOUNT_PLACEHOLDER = "Новая запись общей памяти";
export const PROJECT_PLACEHOLDER = "Новый факт для проекта";
export const DIALOG_PLACEHOLDER = "Новый факт для выбранного диалога";
export const PROJECT_PICKER = "Выберите проект";
export const DIALOG_PICKER = "Выберите диалог";
export const ADD = "Добавить";
export const SAVE = "Сохранить";
export const CANCEL = "Отмена";
export const EDIT = "Изменить";
export const REMOVE = "Удалить";
export const MOVE = "Переместить";
export const MOVE_TO_ACCOUNT = "Общая память";
export const CLEAR = "Очистить";
export const ACCOUNT_EMPTY_TITLE = "Общая память пуста";
export const ACCOUNT_EMPTY = "Записи общей памяти доступны во всех диалогах.";
export const DIALOG_EMPTY_TITLE = "Память диалогов пуста";
export const DIALOG_EMPTY = "Записи добавляются в память выбранного диалога.";
export const PROJECT_EMPTY_TITLE = "Память проектов пуста";
export const PROJECT_EMPTY = "Записи добавляются в память выбранного проекта.";
export const PROJECT_FACTS_TITLE = "Память проекта пуста";
export const PROJECT_FACTS_HINT = "Записи доступны во всех диалогах проекта.";
export const NO_PROJECTS = "Нет проектов для добавления записей памяти.";
export const NO_DIALOGS = "Нет диалогов для добавления записей памяти.";
export const LOADING = "Загрузка памяти…";
export const SOURCE_USER = "Вручную";
export const SOURCE_MODEL = "Модель";

export const CLEAR_ACCOUNT_TITLE = "Очистить общую память";
export const CLEAR_PROJECT_TITLE = "Очистить память проекта";
export const CLEAR_DIALOG_TITLE = "Очистить память диалога";
export const CLEAR_CONSEQUENCE = "Записи будут удалены без возможности восстановления.";
export const REMOVE_TITLE = "Удалить запись";

export const LOAD_ERROR = "Не удалось загрузить память.";
const SAVE_ERROR = "Не удалось сохранить запись.";
export const ALREADY_REMOVED = "Запись уже удалена.";

const HOST_WORDED = new Set<AppErrorCode>([AppErrorCode.CONFLICT]);

export function memoryErrorCopy(error: unknown): string {
  if (!isIpcError(error)) return SAVE_ERROR;
  if (HOST_WORDED.has(error.code) && error.message.length > 0) return error.message;
  if (error.code === AppErrorCode.NOT_FOUND) return ALREADY_REMOVED;
  return SAVE_ERROR;
}

export function factsLabel(count: number): string {
  return plural(count, "запись", "записи", "записей");
}

export function memoryDate(memory: MemoryDto): string {
  return new Date(memory.updatedAt).toLocaleString("ru-RU", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function field(value: unknown, name: string): unknown {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)[name]
    : undefined;
}

export function memoryCallSummary(argumentsValue: unknown): string | null {
  const action = field(argumentsValue, "action");
  const content = field(argumentsValue, "content");
  const ref = field(argumentsValue, "ref");
  if (action === "save" && typeof content === "string") return `сохранено: «${content}»`;
  if (action === "update" && typeof content === "string") return `изменено: «${content}»`;
  if (action === "move" && typeof ref === "string") return `перемещена запись ${ref}`;
  if (action === "list") return "просмотр записей";
  if (action === "forget" && typeof ref === "string") return `удалена запись ${ref}`;
  return null;
}
