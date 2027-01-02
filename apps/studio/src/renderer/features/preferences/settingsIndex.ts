import {
  DATA_EXPORT_ID,
  DATA_IMPORT_ID,
  DATA_EXPORT_TITLE,
  DATA_IMPORT_TITLE,
} from "./dataTransferCopy";
import {
  DEVICE_ENABLED_ID,
  DEVICE_ENABLED_LABEL,
  APP_PERMISSIONS_ID,
  APP_PERMISSIONS_TITLE,
} from "../device/deviceCopy";
import type { PreferenceSection } from "../../stores/UiStore";
import { JUDGE_ROW } from "../execPolicy/execPolicyCopy";
import {
  AUTO_COMPACT_ROW,
  RECAPS_ROW,
  SUMMARIZER_MODELS_ROW,
  SUMMARIZER_ROW,
} from "../assistant/assistantCopy";
import {
  SUBAGENT_CONCURRENCY_ROW,
  SUBAGENT_MODELS_ROW,
  SUBAGENTS_ROW,
  SUBAGENT_SETTINGS_ROW,
} from "../subagents/subagentCopy";
import { ARCHIVE_ROW } from "../chat/archive/archiveCopy";
import { NOTES_ROW } from "../chat/notes/notesCopy";
import { ENABLED_ROW, MEMORY_RECORDS_ROW, MODEL_ROW } from "../memory/memoryCopy";
import { ABOUT_ROW, STYLE_ROW, TOOL_CALLS_ROW } from "./profileCopy";
import {
  STORAGE_RESET_LABEL,
  STORAGE_RESET_ID,
  STORAGE_CLEAR_CACHE,
  STORAGE_CLEAR_ID,
} from "./storageCopy";
import { VOICE_DEVICE_ROW, VOICE_MODEL_ROW, VOICE_PACK } from "../voice/voiceCopy";
import {
  BROWSER_ENABLED_ID,
  BROWSER_ENABLED_LABEL,
  FULL_URL_ID,
  FULL_URL_LABEL,
  LOCAL_LINKS_ID,
  LOCAL_LINKS_LABEL,
  WEB_LINKS_ID,
  WEB_LINKS_LABEL,
} from "../browser/browserSettingsCopy";
import { SITES_ID, SITES_TITLE } from "../browser/browserSitesCopy";
import {
  ASK_DOWNLOAD_ID,
  ASK_DOWNLOAD_LABEL,
  CLEAR_DATA_ID,
  CLEAR_DATA_LABEL,
  DOWNLOAD_DIR_ID,
  DOWNLOAD_DIR_LABEL,
  DOWNLOAD_HISTORY_ID,
  DOWNLOAD_HISTORY_LABEL,
  FORMS_ID,
  FORMS_LABEL,
  PASSWORDS_ID,
  PASSWORDS_LABEL,
} from "../browser/browserDataCopy";
import {
  BOOKMARKS_ID,
  BOOKMARKS_LABEL,
  HISTORY_ID,
  HISTORY_LABEL,
} from "../browser/browserLibraryCopy";
import { RULES_ROW } from "../execPolicy/rulesCopy";
import { EXTENSIONS_ID, EXTENSIONS_LABEL } from "../browser/browserExtensionsCopy";
import {
  FOLDER_PERMISSIONS_ID,
  FOLDER_PERMISSIONS_TITLE,
} from "../permissions/permissionsPresentation";
import {
  APP_ROW_LABELS,
  BACKGROUND_BLUR_LABEL,
  DIAGNOSTICS_ROW,
  FONT_FAMILY_LABEL,
  FONT_SIZE_LABEL,
  FX_EFFECTS_LABEL,
  FX_LABEL,
  FX_MOTION_LABEL,
  GENERAL_ROWS,
  SANDBOX_ROW,
  NOTIFICATION_KIND_ROWS,
  NOTIFICATIONS_ROW,
  PALETTES_LABEL,
  POINTER_CURSOR_LABEL,
  HOLIDAY_LABEL,
  HOLIDAY_NAMES,
  RAIL_PICKER_LABEL,
  SECTION_LABELS,
  THEME_LABEL,
} from "./preferencesPresentation";

export interface SettingEntry {
  readonly id: string;
  readonly section: PreferenceSection;
  readonly label: string;
  readonly fallback?: string;
}

export interface SettingMatch {
  readonly entry: SettingEntry;
  readonly start: number;
  readonly end: number;
}

export const SETTING_IDS = {
  theme: "appearance.theme",
  palettes: "appearance.palettes",
  railPicker: "appearance.railPicker",
  fontFamily: "appearance.fontFamily",
  fontSize: "appearance.fontSize",
  pointerCursor: "appearance.pointerCursor",
  holiday: "appearance.holiday",
  newYear: "appearance.newYear",
  halloween: "appearance.halloween",
  backgroundBlur: "appearance.backgroundBlur",
  fx: "appearance.fx",
  fxMotion: "appearance.fxMotion",
  fxEffects: "appearance.fxEffects",
  components: "components.runtimes",
} as const;

const SEARCH_LIMIT = 8;

export type AboutGroup = "app";

export function aboutSettingId(group: AboutGroup, label: string): string {
  return `about.${group}.${label}`;
}

export const SETTING_ENTRIES: readonly SettingEntry[] = [
  ...GENERAL_ROWS.map((row) => ({ id: row.key, section: "general" as const, label: row.label })),
  { id: TOOL_CALLS_ROW.key, section: "general", label: TOOL_CALLS_ROW.label },
  { id: SANDBOX_ROW.key, section: "general", label: SANDBOX_ROW.label },
  { id: FOLDER_PERMISSIONS_ID, section: "general", label: FOLDER_PERMISSIONS_TITLE },
  { id: RULES_ROW.key, section: "general", label: RULES_ROW.label },
  { id: JUDGE_ROW.key, section: "general", label: JUDGE_ROW.label },
  { id: SUMMARIZER_ROW.key, section: "general", label: SUMMARIZER_ROW.label },
  {
    id: SUMMARIZER_MODELS_ROW.key,
    section: "general",
    label: SUMMARIZER_MODELS_ROW.label,
    fallback: SUMMARIZER_ROW.key,
  },
  { id: AUTO_COMPACT_ROW.key, section: "general", label: AUTO_COMPACT_ROW.label },
  { id: RECAPS_ROW.key, section: "general", label: RECAPS_ROW.label },
  { id: SUBAGENTS_ROW.key, section: "general", label: SUBAGENTS_ROW.label },
  {
    id: SUBAGENT_SETTINGS_ROW.key,
    section: "general",
    label: SUBAGENT_SETTINGS_ROW.label,
    fallback: SUBAGENTS_ROW.key,
  },
  {
    id: SUBAGENT_MODELS_ROW.key,
    section: "general",
    label: SUBAGENT_MODELS_ROW.label,
    fallback: SUBAGENTS_ROW.key,
  },
  {
    id: SUBAGENT_CONCURRENCY_ROW.key,
    section: "general",
    label: SUBAGENT_CONCURRENCY_ROW.label,
    fallback: SUBAGENTS_ROW.key,
  },
  { id: STYLE_ROW.key, section: "profile", label: STYLE_ROW.label },
  { id: ABOUT_ROW.key, section: "profile", label: ABOUT_ROW.label },
  { id: SETTING_IDS.theme, section: "appearance", label: THEME_LABEL },
  {
    id: SETTING_IDS.palettes,
    section: "appearance",
    label: PALETTES_LABEL,
    fallback: SETTING_IDS.theme,
  },
  { id: SETTING_IDS.railPicker, section: "appearance", label: RAIL_PICKER_LABEL },
  { id: SETTING_IDS.fontFamily, section: "appearance", label: FONT_FAMILY_LABEL },
  { id: SETTING_IDS.fontSize, section: "appearance", label: FONT_SIZE_LABEL },
  { id: SETTING_IDS.pointerCursor, section: "appearance", label: POINTER_CURSOR_LABEL },
  { id: SETTING_IDS.holiday, section: "appearance", label: HOLIDAY_LABEL },
  {
    id: SETTING_IDS.newYear,
    section: "appearance",
    label: HOLIDAY_NAMES.newYear,
    fallback: SETTING_IDS.holiday,
  },
  {
    id: SETTING_IDS.halloween,
    section: "appearance",
    label: HOLIDAY_NAMES.halloween,
    fallback: SETTING_IDS.holiday,
  },
  { id: SETTING_IDS.backgroundBlur, section: "appearance", label: BACKGROUND_BLUR_LABEL },
  { id: SETTING_IDS.fx, section: "appearance", label: FX_LABEL },
  {
    id: SETTING_IDS.fxMotion,
    section: "appearance",
    label: FX_MOTION_LABEL,
    fallback: SETTING_IDS.fx,
  },
  {
    id: SETTING_IDS.fxEffects,
    section: "appearance",
    label: FX_EFFECTS_LABEL,
    fallback: SETTING_IDS.fx,
  },
  { id: NOTIFICATIONS_ROW.key, section: "notifications", label: NOTIFICATIONS_ROW.label },
  ...NOTIFICATION_KIND_ROWS.map((row) => ({
    id: row.key,
    section: "notifications" as const,
    label: row.label,
    fallback: NOTIFICATIONS_ROW.key,
  })),
  { id: ENABLED_ROW.key, section: "memory", label: ENABLED_ROW.label },
  { id: MEMORY_RECORDS_ROW.key, section: "memory", label: MEMORY_RECORDS_ROW.label },
  { id: NOTES_ROW.key, section: "memory", label: NOTES_ROW.label },
  { id: MODEL_ROW.key, section: "memory", label: MODEL_ROW.label, fallback: ENABLED_ROW.key },
  { id: ARCHIVE_ROW.key, section: "data", label: ARCHIVE_ROW.label },
  { id: DATA_EXPORT_ID, section: "data", label: DATA_EXPORT_TITLE },
  { id: DATA_IMPORT_ID, section: "data", label: DATA_IMPORT_TITLE },
  { id: STORAGE_CLEAR_ID, section: "data", label: STORAGE_CLEAR_CACHE },
  { id: STORAGE_RESET_ID, section: "data", label: STORAGE_RESET_LABEL },
  { id: DIAGNOSTICS_ROW.key, section: "diagnostics", label: DIAGNOSTICS_ROW.label },
  { id: SETTING_IDS.components, section: "components", label: SECTION_LABELS.components },
  { id: VOICE_DEVICE_ROW.key, section: "voice", label: VOICE_DEVICE_ROW.label },
  { id: VOICE_MODEL_ROW.key, section: "voice", label: VOICE_MODEL_ROW.label },
  { id: "voice.output.pack", section: "voice", label: VOICE_PACK },
  { id: DEVICE_ENABLED_ID, section: "device", label: DEVICE_ENABLED_LABEL },
  { id: APP_PERMISSIONS_ID, section: "device", label: APP_PERMISSIONS_TITLE },
  { id: BROWSER_ENABLED_ID, section: "browser", label: BROWSER_ENABLED_LABEL },
  { id: WEB_LINKS_ID, section: "browser", label: WEB_LINKS_LABEL },
  { id: LOCAL_LINKS_ID, section: "browser", label: LOCAL_LINKS_LABEL },
  { id: FULL_URL_ID, section: "browser", label: FULL_URL_LABEL },
  { id: CLEAR_DATA_ID, section: "browser", label: CLEAR_DATA_LABEL },
  { id: HISTORY_ID, section: "browser", label: HISTORY_LABEL },
  { id: BOOKMARKS_ID, section: "browser", label: BOOKMARKS_LABEL },
  { id: PASSWORDS_ID, section: "browser", label: PASSWORDS_LABEL },
  { id: FORMS_ID, section: "browser", label: FORMS_LABEL },
  { id: DOWNLOAD_DIR_ID, section: "browser", label: DOWNLOAD_DIR_LABEL },
  { id: ASK_DOWNLOAD_ID, section: "browser", label: ASK_DOWNLOAD_LABEL },
  { id: DOWNLOAD_HISTORY_ID, section: "browser", label: DOWNLOAD_HISTORY_LABEL },
  { id: EXTENSIONS_ID, section: "browser", label: EXTENSIONS_LABEL },
  { id: SITES_ID, section: "browser", label: SITES_TITLE },
  ...Object.values(APP_ROW_LABELS).map((label) => ({
    id: aboutSettingId("app", label),
    section: "about" as const,
    label,
  })),
];

export function searchSettings(
  query: string,
  entries: readonly SettingEntry[] = SETTING_ENTRIES,
): SettingMatch[] {
  const needle = query.trim().toLocaleLowerCase("ru-RU");
  if (needle.length === 0) return [];
  return entries
    .flatMap((entry) => {
      const start = entry.label.toLocaleLowerCase("ru-RU").indexOf(needle);
      return start === -1 ? [] : [{ entry, start, end: start + needle.length }];
    })
    .sort((left, right) => Number(left.start !== 0) - Number(right.start !== 0))
    .slice(0, SEARCH_LIMIT);
}
