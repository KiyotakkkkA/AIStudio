import {
  mdiCancel,
  mdiCalendarClock,
  mdiCircleHalfFull,
  mdiCircleSlice8,
  mdiMonitor,
  mdiTune,
  mdiWeatherNight,
  mdiWhiteBalanceSunny,
} from "@mdi/js";
import { APP_CHANNEL, APP_VERSION } from "../../app/appEnv";
import type { PaletteMode } from "../../app/palettes";
import {
  DEFAULT_FONT_SIZE,
  FONT_SIZES,
  type FontFamily,
  type FontSize,
  type FxLevel,
  type FxPreset,
  type PreferenceSection,
  type ThemeMode,
} from "../../stores/UiStore";
import { VOICE_INPUT } from "../voice/voiceCopy";
import { DEVICE_TITLE, DEVICE_HINT } from "../device/deviceCopy";
import { BROWSER_SECTION_HINT } from "../browser/browserSettingsCopy";
import type { AppSettingKey } from "./AppSettingsStore";

export const APP_NAME = "AI Studio Desktop";
export const APP_DESCRIPTION = "Ваше личное рабочее пространство.";
export const INSTALLATION_TITLE = "Сведения об установке";

const RELEASE_CHANNEL_LABELS: Readonly<Record<string, string>> = {
  "PRE-RELEASE": "Предварительная версия",
  RELEASE: "Стабильная версия",
  STABLE: "Стабильная версия",
  BETA: "Бета-версия",
  ALPHA: "Альфа-версия",
  DEV: "Версия для разработки",
};

export function releaseChannelLabel(channel: string): string {
  return RELEASE_CHANNEL_LABELS[channel.toUpperCase()] ?? channel;
}

export const APP_VERSION_LABEL = `v${APP_VERSION} · ${releaseChannelLabel(APP_CHANNEL)}`;

export const SETTINGS_MANAGE = "Управление";
export const PREFERENCES_TITLE = "Параметры";
export const SEARCH_LABEL = "Поиск параметров";
export const SEARCH_PLACEHOLDER = "Поиск";
export const SEARCH_EMPTY = "Ничего не найдено";
const PREFERENCES_GROUP = "Приложение";
export const DIAGNOSTICS_TITLE = "Диагностика";
export const SETTINGS_PAGE_TITLE = PREFERENCES_TITLE;
export const SETTINGS_PAGE_SUBTITLE = "Приложение, расширения и встроенный браузер";

export const SECTION_LABELS: Record<PreferenceSection, string> = {
  general: "Общие",
  profile: "Профиль",
  appearance: "Внешний вид",
  notifications: "Уведомления",
  memory: "Память",
  data: "Данные",
  about: "О приложении",
  diagnostics: DIAGNOSTICS_TITLE,
  browser: "Браузер",
  device: DEVICE_TITLE,
  components: "Компоненты",
  voice: VOICE_INPUT,
};

const EXTENSIONS_GROUP = "Расширения";

export const PREFERENCE_GROUPS: readonly {
  readonly label: string;
  readonly sections: readonly PreferenceSection[];
}[] = [
  {
    label: PREFERENCES_GROUP,
    sections: [
      "general",
      "profile",
      "appearance",
      "notifications",
      "memory",
      "data",
      "about",
      "diagnostics",
    ],
  },
  { label: EXTENSIONS_GROUP, sections: ["browser", "device", "components", "voice"] },
];

export const SECTION_HINTS: Record<PreferenceSection, string> = {
  general: "Запуск, работа в фоне, ограничения генерации и проверка действий.",
  profile: "Стиль ответов модели и сведения о пользователе.",
  appearance: "Тема, шрифт, размер текста и эффекты интерфейса.",
  notifications: "Системные уведомления о событиях приложения.",
  memory: "Сохранённые сведения, полученные в диалогах.",
  data: "Место на диске, занятое данными приложения, и очистка кэша.",
  about: "Справка об установленном приложении",
  diagnostics: "Параметры журналирования работы приложения.",
  components: "Среды выполнения для MCP-серверов.",
  voice: "Настройка распознавания голоса и управление голосовым вводом.",
  browser: BROWSER_SECTION_HINT,
  device: DEVICE_HINT,
};

export const TOGGLE_ON = "Включено";
export const TOGGLE_OFF = "Выключено";

export interface ToggleRowCopy {
  readonly key: AppSettingKey;
  readonly label: string;
  readonly hint: string;
}

export const DIAGNOSTICS_ROW: ToggleRowCopy = {
  key: "diagnostics.extended",
  label: "Разрешить приложению собирать расширенные диагностические данные",
  hint: "Запись дополнительных сведений в журналы.",
};

export const GENERAL_ROWS: readonly ToggleRowCopy[] = [
  {
    key: "app.autostart",
    label: "Автозапуск",
    hint: "Запуск приложения при входе в Windows.",
  },
  {
    key: "app.tray",
    label: "Значок в области уведомлений",
    hint: "При закрытии окна приложение продолжает работать в области уведомлений.",
  },
];

export const SANDBOX_ROW = {
  key: "app.sandbox",
  label: "Использование песочницы при выполнении команд",
  hint: "Определяет режим работы ассистента при выполнении команд, при полном отключении песочницы команды выполняются под правами текущего пользователя.",
  options: [
    { value: "read-only", label: "Только чтение" },
    { value: "workspace-write", label: "Запись в проект" },
    { value: "native", label: "Без песочницы" },
  ],
} as const;

export const NOTIFICATIONS_ROW: ToggleRowCopy = {
  key: "notifications.enabled",
  label: "Уведомления",
  hint: "Системные уведомления о событиях приложения.",
};

export const NOTIFICATION_KIND_ROWS: readonly ToggleRowCopy[] = [
  {
    key: "notifications.approval",
    label: "Уведомление: Запрос подтверждения",
    hint: "Инструмент ожидает разрешения на выполнение.",
  },
  {
    key: "notifications.turn",
    label: "Уведомление: Завершение ответа",
    hint: "Модель завершила ответ в диалоге.",
  },
  {
    key: "notifications.download",
    label: "Уведомление: Завершение загрузки",
    hint: "Модель или компонент загружены.",
  },
];

export const AUTOSTART_FAILED = "Не удалось изменить автозапуск.";
export const SETTING_SAVE_FAILED = "Не удалось сохранить настройку.";

export const THEME_LABEL = "Тема";
export const THEME_HINT = "Цветовой режим интерфейса.";
export const THEME_OPTIONS: readonly { value: ThemeMode; label: string; icon: string }[] = [
  { value: "light", icon: mdiWhiteBalanceSunny, label: "Светлая" },
  { value: "dark", icon: mdiWeatherNight, label: "Тёмная" },
  { value: "system", icon: mdiMonitor, label: "Системная" },
];

export const PALETTES_LABEL = "Расширенные настройки темы";
export const PALETTES_HINT =
  "Палитра для каждой темы. Выбранная палитра применяется, когда включена её тема.";
export const PALETTE_GROUPS: readonly { mode: PaletteMode; label: string }[] = [
  { mode: "dark", label: "Тёмная" },
  { mode: "light", label: "Светлая" },
];

export const RAIL_PICKER_LABEL = "Переключатель темы в панели навигации";
export const RAIL_PICKER_HINT = "Отображение переключателя над профилем в левой панели.";

export const FONT_FAMILY_LABEL = "Шрифт";
export const FONT_FAMILY_HINT = "Гарнитура текста интерфейса.";
export const FONT_FAMILY_OPTIONS: readonly { value: FontFamily; label: string }[] = [
  { value: "onest", label: "Onest" },
  { value: "system", label: "Системный" },
  { value: "mono", label: "JetBrains Mono" },
];

export const FONT_SIZE_LABEL = "Размер шрифта";
export const FONT_SIZE_HINT = "Масштаб текста и элементов интерфейса.";

export const POINTER_CURSOR_LABEL = "Курсор-указатель";
export const HOLIDAY_LABEL = "Включить праздничные оформления";
export const HOLIDAY_OPTIONS = [
  { value: "none", icon: mdiCancel, label: "Нет" },
  { value: "custom", icon: mdiTune, label: "Пользовательские" },
  { value: "auto", icon: mdiCalendarClock, label: "Авто" },
];
export const HOLIDAY_NAMES = { newYear: "Новый год", halloween: "Хэллоуин" };
export const POINTER_CURSOR_HINT = "Вид курсора «рука» при наведении на интерактивные элементы.";

export const BACKGROUND_BLUR_LABEL = "Размытие фона";
export const BACKGROUND_BLUR_HINT =
  "Полупрозрачные заголовок окна, боковая навигация, меню и фон диалоговых окон.";

export const FX_LABEL = "Эффекты";
export const FX_HINT = "Анимации переходов и состояний.";
export const FX_OS_NOTE = "Уровень выбран по настройке анимаций Windows.";
export const FX_OPTIONS: readonly { value: FxPreset; label: string; icon: string }[] = [
  { value: "none", icon: mdiCancel, label: "Нет" },
  { value: "reduced", icon: mdiCircleHalfFull, label: "Ограниченные" },
  { value: "full", icon: mdiCircleSlice8, label: "Полные" },
  { value: "custom", icon: mdiTune, label: "Пользовательские" },
];

export const FX_LEVEL_OPTIONS: readonly { value: FxLevel; label: string; icon: string }[] = [
  { value: "none", icon: mdiCancel, label: "Нет" },
  { value: "reduced", icon: mdiCircleHalfFull, label: "Ограниченные" },
  { value: "full", icon: mdiCircleSlice8, label: "Полные" },
];

export const FX_MOTION_LABEL = "Анимации";
export const FX_MOTION_HINT =
  "Появление, раскрытие и перемещение элементов, индикаторы выполнения и ожидания.";
export const FX_EFFECTS_LABEL = "Визуальные эффекты";
export const FX_EFFECTS_HINT =
  "Тени и глубина, подсветка активных элементов, размытие под окнами, акцентные рамки.";

const FONT_STACKS: Record<FontFamily, string | null> = {
  onest: null,
  system: '"Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif',
  mono: "var(--font-mono)",
};

export function fontStack(family: FontFamily): string | null {
  return FONT_STACKS[family];
}

export function interfaceZoom(size: FontSize): number {
  return size / DEFAULT_FONT_SIZE;
}

export function fontSizeLabel(size: FontSize): string {
  return size === DEFAULT_FONT_SIZE ? `${String(size)} px · обычный` : `${String(size)} px`;
}

export const FONT_SIZE_OPTIONS = FONT_SIZES.map((size) => ({
  value: String(size),
  label: String(size),
}));

export interface InfoRow {
  readonly label: string;
  readonly value: string;
}

export const APP_ROW_LABELS = {
  name: "Приложение",
  version: "Версия приложения",
} as const;

export function appRows(): InfoRow[] {
  return [{ label: APP_ROW_LABELS.version, value: APP_VERSION_LABEL }];
}
