export const BACK = "Назад";
export const FORWARD = "Вперёд";
export const RELOAD_PAGE = "Обновить страницу";
export const STOP_LOADING = "Остановить загрузку";
export const HARD_RELOAD = "Обновить без кэша";
export const ADDRESS_LABEL = "Адрес";
export const ADDRESS_PLACEHOLDER = "Поиск в Google или адрес сайта";
export const PRINT_PAGE = "Печать…";
export const BROWSER_SETTINGS = "Параметры браузера";
export const BROWSER_MENU = "Меню браузера";
export const ZOOM_LABEL = "Масштаб";
export const ZOOM_IN = "Увеличить масштаб";
export const ZOOM_OUT = "Уменьшить масштаб";
export const ZOOM_RESET = "Сбросить масштаб";

export function zoomValue(zoom: number): string {
  return `${zoom.toLocaleString("ru-RU")} %`;
}
