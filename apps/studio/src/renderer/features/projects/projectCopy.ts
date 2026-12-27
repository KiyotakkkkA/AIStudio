import { AppErrorCode } from "@zvs/shared";
import { isIpcError } from "@zvs/ipc";
import { plural } from "../connections/connectionPresentation";

export const PROJECTS = "Проекты";
export const NEW_PROJECT = "Новый проект";
export const PROJECT_SETTINGS = "Настройки проекта";
export const PROJECT_ACTIONS = "Действия проекта";
export const PROJECT_DIALOG = "Новый диалог в проекте";
export const PROJECT_DELETE = "Удалить проект";
export const PROJECT_NO_DIALOGS = "Диалогов нет.";
export const MOVE_TO_PROJECT = "Переместить в проект";
export const LEAVE_PROJECT = "Без проекта";

export const PROJECT_TABS_LABEL = "Разделы проекта";
export const TAB_GENERAL = "Основное";
export const TAB_FILES = "Файлы";
export const TAB_MEMORY = "Память";

export const NAME_LABEL = "Название";
export const DESCRIPTION_LABEL = "Описание";
export const INSTRUCTIONS_LABEL = "Инструкции";
export const INSTRUCTIONS_HELP = "Применяются во всех диалогах проекта.";
export const FOLDER_LABEL = "Рабочая папка";
export const FOLDER_HELP = "Назначается диалогам, создаваемым в проекте.";
export const FOLDER_CHOOSE = "Выбрать папку";
export const FOLDER_CHANGE = "Сменить папку";
export const FOLDER_REMOVE = "Отключить папку";
export const STORES_LABEL = "Хранилища";
export const STORES_HELP = "Подключаются к диалогам, создаваемым в проекте.";

export const FILES_ADD = "Добавить файлы";
export const FILES_REMOVE = "Удалить файл";
export const FILES_LOADING = "Загрузка файлов проекта";
export const PROJECT_FILES = "Файлы проекта";
export const FILES_OPEN = "Открыть файл";
export const FILES_EMPTY = "Файлов нет";
export const FILES_EMPTY_HINT = "Файлы проекта доступны для чтения во всех его диалогах.";

export const CREATE = "Создать";
export const SAVE = "Сохранить";
export const CANCEL = "Отмена";
export const CLOSE = "Закрыть";

export const LOAD_ERROR = "Не удалось загрузить проекты.";
export const SAVE_ERROR = "Не удалось сохранить проект.";

const HOST_WORDED = new Set<AppErrorCode>([
  AppErrorCode.CONFLICT,
  AppErrorCode.NOT_FOUND,
  AppErrorCode.VALIDATION_FAILED,
  AppErrorCode.LIMIT_EXCEEDED,
  AppErrorCode.PERMISSION_DENIED,
  AppErrorCode.NATIVE_ERROR,
]);

export function projectErrorCopy(error: unknown): string {
  return isIpcError(error) && HOST_WORDED.has(error.code) && error.message.length > 0
    ? error.message
    : SAVE_ERROR;
}

export function deleteProjectBody(name: string, dialogs: number): string {
  const kept =
    dialogs === 0
      ? ""
      : ` В общем списке останется ${plural(dialogs, "диалог", "диалога", "диалогов")}.`;
  return `Инструкции, файлы, заметки и память проекта «${name}» будут удалены без возможности восстановления.${kept} Рабочая папка не изменяется.`;
}
