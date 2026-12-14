import type { ChatToolCallDto } from "@zvs/shared";
import { PROCESS_TOOL_SHELL } from "./processCopy";
import { pluginToolKind } from "./toolCallCopy";

export const TOOL_ACTIVITY_LABELS: Readonly<Partial<Record<string, string>>> = {
  "fs.list": "Просмотр файлов в папке",
  "fs.read": "Чтение содержимого файлов",
  "fs.search": "Поиск совпадений в файлах",
  "fs.apply": "Применение изменений к файлам",
  [PROCESS_TOOL_SHELL]: "Запуск команды",
  "mail.send": "Отправка письма",
  "mail.search": "Поиск писем",
  "mail.read": "Чтение письма",
  "telegram.sendMessage": "Отправка сообщения",
  "telegram.sendFile": "Отправка файла в Telegram",
  "telegram.recentMessages": "Просмотр сообщений",
};
export const TOOL_ACTIVITY_FALLBACK = "Вызов инструмента";

function toolCallPurpose(call: ChatToolCallDto): string | null {
  const purpose = call.purpose?.trim();
  if (purpose) return purpose;

  const args = call.arguments;
  if (
    call.key === PROCESS_TOOL_SHELL &&
    typeof args === "object" &&
    args !== null &&
    !Array.isArray(args) &&
    typeof args.reason === "string" &&
    args.reason.trim()
  ) {
    return args.reason.trim();
  }
  return null;
}

export function toolCallSummary(call: ChatToolCallDto): {
  activity: string;
  argumentsPreview: string | null;
} {
  const purpose = toolCallPurpose(call);
  if (purpose !== null) return { activity: purpose, argumentsPreview: null };

  const kind = pluginToolKind(call.key);
  const key = kind === null ? call.key : `${kind}.${call.key.split(".").slice(2).join(".")}`;
  const fallback = TOOL_ACTIVITY_LABELS[key];
  const raw = typeof call.arguments === "string" ? call.arguments : JSON.stringify(call.arguments);
  return {
    activity: typeof fallback === "string" ? fallback : TOOL_ACTIVITY_FALLBACK,
    argumentsPreview: raw.length > 80 ? `${raw.slice(0, 80)}…` : raw,
  };
}
