import type { BrowserTab } from "@zvs/shared";

export const TABS_LABEL = "Вкладки браузера";
export const NEW_TAB = "Новая вкладка";
export const NEW_TAB_RIGHT = "Новая вкладка справа";
export const RELOAD_TAB = "Обновить";
export const DUPLICATE_TAB = "Дублировать";
export const PIN_TAB = "Закрепить";
export const UNPIN_TAB = "Открепить";
export const MUTE_TAB = "Отключить звук вкладки";
export const UNMUTE_TAB = "Включить звук вкладки";
export const COPY_ADDRESS = "Копировать адрес";
export const CLOSE_TAB = "Закрыть вкладку";
export const CLOSE_OTHER_TABS = "Закрыть другие вкладки";
export const CLOSE_RIGHT_TABS = "Закрыть вкладки справа";
export const REOPEN_TAB = "Открыть закрытую вкладку";
export const TAB_MENU = "Действия с вкладкой";

export function closeTabLabel(title: string): string {
  return `Закрыть вкладку «${title}»`;
}

export function tabHint(tab: BrowserTab): string {
  return tab.url.length === 0 ? tab.title : `${tab.title}\n${tab.url}`;
}
