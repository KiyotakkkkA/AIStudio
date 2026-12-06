import { LOCAL_BASE_URL } from "@zvs/shared";
import type {
  AdapterFamily,
  ModelCapability,
  ProbeOutcomeDto,
  ProbeResultDto,
  ProviderCapability,
  ProviderStatus,
  ProviderSummaryDto,
} from "@zvs/shared";
import { plural } from "../connections/connectionPresentation";
import type { StatusTone } from "../../ui/atoms/statusTone";

export const PROVIDER_TYPE_LABEL = "Тип подключения";

export const CAPABILITY_LABELS: Record<ProviderCapability, string> = {
  text: "Генерация текста",
  embedding: "Эмбеддинги",
  image: "Генерация изображений",
};

export const CAPABILITY_LIST_HEADINGS: Record<ProviderCapability, string> = {
  text: "Провайдеры генерации текста",
  embedding: "Провайдеры эмбеддингов",
  image: "Провайдеры изображений",
};

export const ADAPTER_LABELS: Record<AdapterFamily, string> = {
  openai: "OpenAI (подписка ChatGPT)",
  copilot: "GitHub Copilot (подписка)",
  "openai-compatible": "Совместимый с OpenAI (API)",
  anthropic: "Совместимый с Anthropic (API)",
  "qwen-web": "Qwen (веб)",
  "zai-web": "Z.ai (веб)",
  local: "Локальные модели",
};

export const MODEL_CAPABILITY_LABELS: Record<ModelCapability, string> = {
  tools: "инструменты",
  vision: "зрение",
  streaming: "стриминг",
  reasoning: "рассуждения",
  "adaptive-reasoning": "авторежим рассуждений",
  code: "код",
};

export const PARAMETER_LABELS = {
  temperature: "Температура",
  topK: "Top K",
  topP: "Top P",
  maxOutputTokens: "Бюджет ответа",
} as const;

const ADAPTER_BASE_URLS: Partial<Record<AdapterFamily, string>> = {
  openai: "https://api.openai.com/v1",
  "openai-compatible": "https://api.openai.com/v1",
  anthropic: "https://api.anthropic.com",
  copilot: "https://api.githubcopilot.com",
  "qwen-web": "https://chat.qwen.ai/api/v2",
  "zai-web": "https://chat.z.ai/api",
  local: LOCAL_BASE_URL,
};

export function suggestedBaseUrl(adapter: AdapterFamily): string {
  return ADAPTER_BASE_URLS[adapter] ?? "";
}

export function statusTone(status: ProviderStatus): StatusTone {
  switch (status) {
    case "ok":
      return "ok";
    case "degraded":
    case "needs-relink":
      return "warn";
    case "failed":
      return "err";
    default:
      return "idle";
  }
}

export const STATUS_LABELS: Record<ProviderStatus, string> = {
  unknown: "Не проверялся",
  ok: "Подключён",
  degraded: "Работает с ограничениями",
  failed: "Ошибка подключения",
  "needs-relink": "Нужна повторная привязка",
};

export function summaryLine(summary: ProviderSummaryDto): string {
  if (summary.statusDetail !== null && summary.statusDetail.length > 0) return summary.statusDetail;
  if (summary.status === "ok") {
    return `${STATUS_LABELS.ok} · ${modelsWord(summary.modelCount)}`;
  }
  return STATUS_LABELS[summary.status];
}

function modelsWord(count: number): string {
  return plural(count, "модель", "модели", "моделей");
}

export interface ProbeLine {
  readonly tone: StatusTone;
  readonly text: string;
  readonly detail: string | null;
  readonly relink: boolean;
}

export function probeLine(outcome: ProbeOutcomeDto): ProbeLine {
  switch (outcome.kind) {
    case "ok":
      return {
        tone: "ok",
        text: `200 OK · ${String(outcome.latencyMs)} мс · ${modelsWord(outcome.models.length)}`,
        detail: outcome.live ? null : "актуальный список моделей получен",
        relink: false,
      };
    case "ok-empty":
      return {
        tone: "warn",
        text: `200 OK · ${String(outcome.latencyMs)} мс · моделей нет`,
        detail: "Провайдер отвечает, но не вернул ни одной модели.",
        relink: false,
      };
    case "auth-failed":
      return {
        tone: "err",
        text: "Ключ отклонён",
        detail: "Проверьте выбранный секрет — учётные данные не приняты.",
        relink: false,
      };
    case "account-not-linked":
      return {
        tone: "warn",
        text: "Аккаунт не привязан",
        detail: "Привяжите аккаунт вендора для получения сессии.",
        relink: true,
      };
    case "session-expired":
      return {
        tone: "warn",
        text: "Сессия истекла — войдите заново",
        detail: "Сессия вендора истекла.",
        relink: true,
      };
    case "unreachable":
      return { tone: "err", text: "Провайдер недоступен", detail: outcome.detail, relink: false };
    case "rate-limited":
      return {
        tone: "warn",
        text: "Слишком много запросов",
        detail:
          outcome.retryAfter === undefined
            ? "Провайдер ограничил частоту запросов."
            : `Повторите запрос через ${String(outcome.retryAfter)} с.`,
        relink: false,
      };
    default:
      return { tone: "err", text: "Ошибка проверки", detail: outcome.detail, relink: false };
  }
}

export function checkedAgo(result: ProbeResultDto, now: number): string {
  const seconds = Math.max(0, Math.round((now - result.checkedAt) / 1000));
  if (seconds < 60) return "проверено только что";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `проверено ${String(minutes)} мин назад`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `проверено ${String(hours)} ч назад`;
  return `проверено ${String(Math.round(hours / 24))} дн. назад`;
}

export function sizeLabel(bytes: number): string {
  const gb = bytes / 1024 ** 3;
  if (gb >= 1) return `${String(Math.round(gb))} ГБ`;
  const mb = bytes / 1024 ** 2;
  return `${String(Math.round(mb))} МБ`;
}
