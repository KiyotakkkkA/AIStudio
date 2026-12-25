export const SEND_ANSWERS = "Отправить ответы";
export const SENDING_ANSWERS = "Отправка…";
export const ANSWERS_SENT = "Ответы отправлены";
export const SEND_FAILED = "Не удалось отправить ответы. Повторите попытку.";
export const OPTIONAL_FIELD = "необязательно";
export const CHOOSE_OPTION = "Выберите вариант";
export const RESET_PANEL = "Сбросить";
export const WIDGET_FAILED = "Не удалось отобразить компонент";
export const WIDGET_SOURCE = "Исходный код";
export const REQUEST_FIX = "Запросить исправление";
export const FIX_REQUESTED = "Запрос отправлен";
export const PROS = "Преимущества";
export const CONS = "Недостатки";
export const QUIZ_CORRECT = "Верно";
export const QUIZ_WRONG = "Неверно";
export const CHECK_ANSWER = "Проверить";
export const TIMELINE_STATUS = {
  done: "Завершено",
  active: "Выполняется",
  planned: "Запланировано",
} as const;

export function remainingAnswers(count: number): string {
  return `Осталось обязательных полей: ${count.toLocaleString("ru-RU")}`;
}

export function rangeHint(min: number | undefined, max: number | undefined): string {
  const from = min?.toLocaleString("ru-RU");
  const to = max?.toLocaleString("ru-RU");
  if (from !== undefined && to !== undefined) return `Допустимые значения: от ${from} до ${to}`;
  if (from !== undefined) return `Минимальное значение: ${from}`;
  return to === undefined ? "Введите число" : `Максимальное значение: ${to}`;
}

export function checkedCount(done: number, total: number): string {
  return `${done.toLocaleString("ru-RU")} из ${total.toLocaleString("ru-RU")}`;
}

export function fixRequest(error: string): string {
  return `Исправьте компонент zvs-ui и отправьте его повторно.\nОшибка: ${error}`;
}
