import {
  mdiBookOpenPageVariantOutline,
  mdiChip,
  mdiCubeOutline,
  mdiImageSearchOutline,
  mdiMicrophoneOutline,
  mdiPowerPlugOutline,
  mdiSortVariant,
  mdiVectorTriangle,
  mdiWaveform,
} from "@mdi/js";
import type {
  CatalogueItemDto,
  CatalogueItemState,
  DiskCategory,
  DownloadItemKind,
  DownloadStatus,
} from "@zvs/shared";
import type { StatusTone } from "../../ui/atoms/statusTone";
import { isToolchainRef, removalCopy } from "../toolchain/toolchainPresentation";

export const KIND_LABELS: Record<DownloadItemKind, string> = {
  model: "модель",
  embedding: "эмбеддинги",
  runtime: "движок",
  mcp: "MCP-сервер",
  skill: "набор навыков",
};

export type CatalogueKind = DownloadItemKind | "speech" | "vision" | "reranker" | "voice";

export const KIND_FILTER_LABELS: Record<CatalogueKind, string> = {
  model: "Модели генерации",
  speech: "Модели распознавания речи",
  vision: "Модели распознавания изображений",
  reranker: "Модели реранкеры",
  voice: "Голосовые пакеты",
  embedding: "Модели эмбеддингов",
  runtime: "Локальные движки",
  mcp: "MCP-серверы",
  skill: "Наборы навыков",
};

export const KIND_ICONS: Record<CatalogueKind, string> = {
  model: mdiCubeOutline,
  speech: mdiMicrophoneOutline,
  vision: mdiImageSearchOutline,
  reranker: mdiSortVariant,
  voice: mdiWaveform,
  embedding: mdiVectorTriangle,
  runtime: mdiChip,
  mcp: mdiPowerPlugOutline,
  skill: mdiBookOpenPageVariantOutline,
};

export type CatalogueSection = Exclude<CatalogueKind, "runtime"> | "engine" | "toolchain";

export const CATALOGUE_SECTIONS: readonly CatalogueSection[] = [
  "model",
  "speech",
  "vision",
  "reranker",
  "embedding",
  "engine",
  "voice",
  "toolchain",
  "mcp",
  "skill",
];

export const SECTION_LABELS: Record<CatalogueSection, string> = {
  model: KIND_FILTER_LABELS.model,
  speech: KIND_FILTER_LABELS.speech,
  vision: KIND_FILTER_LABELS.vision,
  reranker: KIND_FILTER_LABELS.reranker,
  embedding: KIND_FILTER_LABELS.embedding,
  engine: KIND_FILTER_LABELS.runtime,
  voice: KIND_FILTER_LABELS.voice,
  toolchain: "Среды выполнения",
  mcp: "MCP-серверы",
  skill: "Наборы навыков",
};

type CatalogueEntry = Pick<CatalogueItemDto, "kind" | "ref" | "tags">;

export function catalogueKind(item: CatalogueEntry): CatalogueKind {
  if (item.kind !== "model") return item.kind;
  if (item.ref.startsWith("curated:speech:")) return "speech";
  if (item.ref.startsWith("curated:voice:")) return "voice";
  if (item.ref.includes("reranker") || item.tags.includes("переранжирование")) return "reranker";
  if (item.tags.includes("OCR") || item.tags.includes("зрение")) return "vision";
  return "model";
}

export function sectionOf(item: CatalogueEntry): CatalogueSection {
  const kind = catalogueKind(item);
  if (kind !== "runtime") return kind;
  return isToolchainRef(item.ref) ? "toolchain" : "engine";
}

export function removalPrompt(
  item: Pick<CatalogueItemDto, "kind" | "ref" | "displayName">,
): string {
  if (isToolchainRef(item.ref)) return removalCopy(item.displayName);
  if (item.kind === "runtime")
    return "Распакованная сборка движка будет удалена с диска. Хранилища на этом движке останутся без локальных эмбеддингов.";
  return "Файл будет удалён с диска.";
}

export const STATE_LABELS: Record<CatalogueItemState, string> = {
  installed: "установлено",
  update: "обновление",
  available: "доступно",
  downloading: "загружается",
  queued: "в очереди",
};

export const STATE_FILTER_LABELS: Record<CatalogueItemState, string> = {
  installed: "Установлено",
  update: "Есть обновление",
  available: "Доступно",
  downloading: "Загружается",
  queued: "В очереди",
};

export const STATE_TONES: Record<CatalogueItemState, StatusTone> = {
  installed: "ok",
  update: "warn",
  available: "idle",
  downloading: "accent",
  queued: "idle",
};

export const STATUS_LABELS: Record<DownloadStatus, string> = {
  queued: "в очереди",
  running: "загружается",
  paused: "приостановлено",
  succeeded: "готово",
  failed: "ошибка",
  cancelled: "отменено",
};

export const STATUS_TONES: Record<DownloadStatus, StatusTone> = {
  queued: "idle",
  running: "accent",
  paused: "warn",
  succeeded: "ok",
  failed: "err",
  cancelled: "idle",
};

export const DISK_CATEGORY_LABELS: Record<DiskCategory, string> = {
  models: "Модели",
  embeddings: "Эмбеддинги",
  runtimes: "Локальные движки",
  mcp: "MCP-серверы",
  skills: "Наборы навыков",
  vectors: "Векторные индексы",
  other: "Прочее",
};

export const DISK_CATEGORY_ORDER: readonly DiskCategory[] = [
  "models",
  "embeddings",
  "runtimes",
  "vectors",
  "mcp",
  "skills",
  "other",
];

export const DISK_CATEGORY_COLORS: Record<DiskCategory, string> = {
  models: "bg-accent-dark",
  embeddings: "bg-accent-medium",
  runtimes: "bg-accent-light",
  vectors: "bg-main-400",
  mcp: "bg-main-500",
  skills: "bg-main-600",
  other: "bg-main-700",
};

const UNITS = ["Б", "КБ", "МБ", "ГБ", "ТБ"] as const;

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 Б";
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < UNITS.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const digits = unit === 0 ? 0 : value < 10 ? 1 : 0;
  return `${value.toFixed(digits)} ${UNITS[unit]}`;
}

export function formatRate(bytesPerSecond: number): string {
  if (bytesPerSecond <= 0) return "—";
  return `${formatBytes(bytesPerSecond)}/с`;
}

export function formatEta(milliseconds: number | undefined): string {
  if (milliseconds === undefined || !Number.isFinite(milliseconds)) return "—";
  const seconds = Math.round(milliseconds / 1000);
  if (seconds < 60) return `${String(Math.max(seconds, 1))} с`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${String(minutes)} мин`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${String(hours)} ч` : `${String(hours)} ч ${String(rest)} мин`;
}

export function percentOf(done: number, total: number): number {
  if (total <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((done / total) * 100)));
}

export function shortChecksum(algorithm: string, value: string): string {
  if (value.length <= 12) return `${algorithm}:${value}`;
  return `${algorithm}:${value.slice(0, 4)}…${value.slice(-4)}`;
}
