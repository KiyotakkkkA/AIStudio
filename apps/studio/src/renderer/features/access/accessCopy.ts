export const SCOPE_ONCE = "Один раз";
export const SCOPE_CONVERSATION = "В этом диалоге";
export const SCOPE_ALWAYS = "Всегда";

export const SITES_EMPTY = "Исключений для сайтов нет.";
export const SITE_DEFAULTS = "По умолчанию";
export const SITE_REVOKE = "Удалить исключение";
export const APPS_EMPTY = "Разрешений для приложений нет.";
export const APP_REVOKE = "Отозвать";
export const APP_REVOKE_TITLE = "Отозвать разрешение";

export const LIST_LOADING = "Загрузка…";

export function appScope(conversation: string | null): string {
  return conversation === null ? SCOPE_ALWAYS : `${SCOPE_CONVERSATION}: «${conversation}»`;
}
