import {
  DATA_EXPORT_ID,
  DATA_IMPORT_ID,
  DATA_EXPORT_TITLE,
  DATA_IMPORT_TITLE,
  DATA_EXPORT_HINT,
  DATA_IMPORT_HINT,
  DATA_EXPORT_ACTION,
  DATA_SELECT_FILE,
} from "./dataTransferCopy";
import DataTransferSettings from "./DataTransferSettings";
import { observer } from "mobx-react-lite";
import { useEffect, useRef, useState, type RefObject } from "react";
import { ScrollArea } from "@kiyotakkkka/zvs-uikit-lib";
import {
  mdiAccountCircleOutline,
  mdiAccountMultipleOutline,
  mdiBellOutline,
  mdiBrain,
  mdiChevronDown,
  mdiCogOutline,
  mdiDevices,
  mdiFileExportOutline,
  mdiFileImportOutline,
  mdiHarddisk,
  mdiInformationOutline,
  mdiMicrophoneOutline,
  mdiPackageVariantClosed,
  mdiPaletteOutline,
  mdiPulse,
  mdiRefresh,
  mdiTune,
  mdiWeb,
} from "@mdi/js";
import Button from "../../ui/atoms/buttons/Button";
import IconButton from "../../ui/atoms/buttons/IconButton";
import Chip from "../../ui/atoms/Chip";
import Icon from "../../ui/atoms/Icon";
import SegmentedControl from "../../ui/atoms/SegmentedControl";
import SelectInput from "../../ui/atoms/SelectInput";
import TextInput from "../../ui/atoms/TextInput";
import Toggle from "../../ui/atoms/Toggle";
import TextComposer from "../../ui/molecules/TextComposer";
import PreferenceContainer from "../../ui/molecules/PreferenceContainer";
import AppLogo from "../../ui/atoms/AppLogo";
import Reveal from "../../ui/motion/Reveal";
import VoicePackSelect from "../voice/VoicePackSelect";
import { MeterBar, StackedBar, percent } from "../../ui/molecules/StackedBar";
import ActivePill from "../../ui/motion/ActivePill";
import FadeIn from "../../ui/motion/FadeIn";
import { useStore } from "../../stores/useStore";
import { HOLIDAYS, HOLIDAY_MODES } from "../../app/holiday";
import { HolidayLandscape } from "../../ui/holiday/HolidayLandscape";
import {
  FONT_FAMILIES,
  FONT_SIZES,
  FX_LEVELS,
  FX_PRESETS,
  type PreferenceSection,
} from "../../stores/UiStore";
import {
  APP_DESCRIPTION,
  APP_NAME,
  APP_ROW_LABELS,
  DIAGNOSTICS_ROW,
  DIAGNOSTICS_TITLE,
  FONT_FAMILY_HINT,
  FONT_FAMILY_LABEL,
  FONT_FAMILY_OPTIONS,
  FONT_SIZE_HINT,
  FONT_SIZE_LABEL,
  FONT_SIZE_OPTIONS,
  BACKGROUND_BLUR_HINT,
  BACKGROUND_BLUR_LABEL,
  FX_EFFECTS_HINT,
  FX_EFFECTS_LABEL,
  FX_HINT,
  FX_LABEL,
  FX_LEVEL_OPTIONS,
  FX_MOTION_HINT,
  FX_MOTION_LABEL,
  FX_OPTIONS,
  FX_OS_NOTE,
  GENERAL_ROWS,
  SANDBOX_ROW,
  INSTALLATION_TITLE,
  NOTIFICATION_KIND_ROWS,
  NOTIFICATIONS_ROW,
  POINTER_CURSOR_HINT,
  POINTER_CURSOR_LABEL,
  HOLIDAY_LABEL,
  HOLIDAY_NAMES,
  HOLIDAY_OPTIONS,
  PREFERENCE_GROUPS,
  PREFERENCES_TITLE,
  RAIL_PICKER_HINT,
  RAIL_PICKER_LABEL,
  SETTINGS_MANAGE,
  SECTION_HINTS,
  SECTION_LABELS,
  THEME_HINT,
  THEME_LABEL,
  THEME_OPTIONS,
  TOGGLE_OFF,
  TOGGLE_ON,
  appRows,
  fontSizeLabel,
  type InfoRow,
  type ToggleRowCopy,
} from "./preferencesPresentation";
import PreferencesSearch from "./PreferencesSearch";
import SettingRow from "./SettingRow";
import StorageResetRow from "./StorageResetRow";
import SettingsSubPage from "./SettingsSubPage";
import DevicePreferences from "../device/DevicePreferences";
import FolderPermissions from "../permissions/FolderPermissions";
import {
  FOLDER_PERMISSIONS_HINT,
  FOLDER_PERMISSIONS_ID,
  FOLDER_PERMISSIONS_TITLE,
} from "../permissions/permissionsPresentation";
import BrowserPreferences from "../browser/BrowserPreferences";
import ThemePalettes from "./ThemePalettes";
import ComponentsTab from "../toolchain/ComponentsTab";
import HostCheck from "../diagnostics/HostCheck";
import { SUBAGENT_CONCURRENCY_MAX, SUBAGENT_CONCURRENCY_MIN } from "@zvs/shared";
import ModelFields, { availableModelOptions } from "../chat/ModelFields";
import PreferredModelList from "./PreferredModelList";
import {
  ASSISTANT_SECTION_TITLE,
  AUTO_COMPACT_ROW,
  RECAPS_ROW,
  SUMMARIZER_MODEL_LABEL,
  SUMMARIZER_MODELS_EMPTY,
  SUMMARIZER_MODELS_ROW,
  SUMMARIZER_PROVIDER_LABEL,
  SUMMARIZER_ROW,
} from "../assistant/assistantCopy";
import {
  SUBAGENT_ACCOUNT_NOTE,
  SUBAGENT_CONCURRENCY_ROW,
  SUBAGENT_MODEL_LABEL,
  SUBAGENT_MODELS_EMPTY,
  SUBAGENT_MODELS_ROW,
  SUBAGENT_NO_PROVIDERS,
  SUBAGENT_PROVIDER_LABEL,
  SUBAGENT_SETTINGS_ROW,
  SUBAGENTS_ROW,
} from "../subagents/subagentCopy";
import {
  JUDGE_CLEAR,
  JUDGE_MODEL,
  JUDGE_MODEL_LABEL,
  JUDGE_NO_PROVIDERS,
  JUDGE_NONE,
  JUDGE_PROVIDER,
  JUDGE_PROVIDER_LABEL,
  JUDGE_ROW,
} from "../execPolicy/execPolicyCopy";
import {
  STORAGE_BREAKDOWN,
  STORAGE_CATEGORY_FILLS,
  STORAGE_CATEGORY_LABELS,
  STORAGE_CLEAR,
  STORAGE_CLEAR_CACHE,
  STORAGE_CLEAR_CACHE_HINT,
  STORAGE_CLEAR_CONFIRM,
  STORAGE_CLEAR_CONSEQUENCE,
  STORAGE_CLEAR_ID,
  STORAGE_LOADING,
  STORAGE_PART_FILLS,
  STORAGE_PART_LABELS,
  STORAGE_REFRESH,
  STORAGE_TITLE,
  storageSize,
} from "./storageCopy";
import MemoryFacts from "../memory/MemoryFacts";
import RuleList from "../execPolicy/RuleList";
import { RULES_ROW } from "../execPolicy/rulesCopy";
import {
  VOICE_CHOOSE,
  VOICE_DEVICE_MISSING,
  VOICE_DEVICE_ROW,
  VOICE_DOWNLOADING,
  VOICE_INSTALL,
  VOICE_MODEL_ROW,
  VOICE_PACK,
  VOICE_NO_MODEL,
  VOICE_NO_MODELS,
  VOICE_RECOMMENDED,
  VOICE_REFRESH,
} from "../voice/voiceCopy";
import { formatBytes } from "../downloads/downloadPresentation";
import { ENABLED_ROW, MEMORY_RECORDS_ROW, MEMORY_SAVED, MODEL_ROW } from "../memory/memoryCopy";
import ArchivedConversations from "../chat/archive/ArchivedConversations";
import { ARCHIVE_ROW } from "../chat/archive/archiveCopy";
import NotesLibrary from "../chat/notes/NotesLibrary";
import { NOTES_ROW } from "../chat/notes/notesCopy";
import { aboutSettingId, SETTING_ENTRIES, SETTING_IDS, type AboutGroup } from "./settingsIndex";
import {
  PROFILE_ABOUT_MAX,
  PROFILE_STYLE_MAX,
  TOOL_CALLS_MAX,
  TOOL_CALLS_MIN,
} from "./ProfileStore";
import {
  ABOUT_NEW_DIALOGS,
  ABOUT_PLACEHOLDER,
  ABOUT_ROW,
  CANCEL,
  CUSTOM_STYLE_EMPTY,
  CUSTOM_STYLE_LABEL,
  CUSTOM_STYLE_PLACEHOLDER,
  SAVE,
  STYLE_DESCRIPTIONS,
  STYLE_OPTIONS,
  STYLE_ROW,
  TOOL_CALLS_COUNT_LABEL,
  TOOL_CALLS_MODE_OPTIONS,
  TOOL_CALLS_ROW,
} from "./profileCopy";

const REVEAL_MS = 3200;
const REVEAL_ATTEMPTS = 10;

const SECTION_ICONS: Record<PreferenceSection, string> = {
  general: mdiCogOutline,
  profile: mdiAccountCircleOutline,
  appearance: mdiPaletteOutline,
  notifications: mdiBellOutline,
  memory: mdiBrain,
  data: mdiHarddisk,
  about: mdiInformationOutline,
  diagnostics: mdiPulse,
  components: mdiPackageVariantClosed,
  voice: mdiMicrophoneOutline,
  browser: mdiWeb,
  device: mdiDevices,
};

const InfoTableRows = observer(function InfoTableRows({
  group,
  rows,
}: {
  readonly group: AboutGroup;
  readonly rows: readonly InfoRow[];
}) {
  const { ui } = useStore();
  return (
    <dl className="m-0 divide-y divide-line text-[13px]">
      {rows.map((row) => {
        const id = aboutSettingId(group, row.label);
        return (
          <div
            key={row.label}
            className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-3.5"
          >
            <dt
              data-setting={id}
              data-setting-highlighted={ui.preferenceTarget === id || undefined}
              className="rounded-control text-main-400"
            >
              {row.label}
            </dt>
            <dd
              data-setting-highlighted={ui.preferenceTarget === id || undefined}
              className="m-0 min-w-0 rounded-control text-right wrap-break-word text-main-100 select-text"
            >
              {row.value}
            </dd>
          </div>
        );
      })}
    </dl>
  );
});

const AppearanceSection = observer(function AppearanceSection() {
  const { ui } = useStore();
  return (
    <div className="grid grid-cols-1 gap-6">
      <PreferenceContainer title="Цветовая схема">
        <SettingRow
          id={SETTING_IDS.theme}
          label={THEME_LABEL}
          hint={THEME_HINT}
          footer={<ThemePalettes />}
        >
          <SegmentedControl
            label={THEME_LABEL}
            value={ui.theme}
            options={THEME_OPTIONS}
            onChange={ui.setTheme}
          />
        </SettingRow>
        <SettingRow id={SETTING_IDS.railPicker} label={RAIL_PICKER_LABEL} hint={RAIL_PICKER_HINT}>
          <Toggle
            label={ui.railThemePicker ? "Показан" : "Скрыт"}
            checked={ui.railThemePicker}
            onChange={ui.setRailThemePicker}
          />
        </SettingRow>
      </PreferenceContainer>
      <PreferenceContainer title="Интерфейс">
        <SettingRow id={SETTING_IDS.fontFamily} label={FONT_FAMILY_LABEL} hint={FONT_FAMILY_HINT}>
          <div className="w-52">
            <SelectInput
              label={FONT_FAMILY_LABEL}
              value={ui.fontFamily}
              options={FONT_FAMILY_OPTIONS}
              onChange={(value) => {
                const family = FONT_FAMILIES.find((option) => option === value);
                if (family !== undefined) ui.setFontFamily(family);
              }}
              menuPlacement="bottom-right"
            />
          </div>
        </SettingRow>
        <SettingRow
          id={SETTING_IDS.fontSize}
          label={FONT_SIZE_LABEL}
          hint={`${FONT_SIZE_HINT} Сейчас: ${fontSizeLabel(ui.fontSize)}.`}
        >
          <SegmentedControl
            label={FONT_SIZE_LABEL}
            value={String(ui.fontSize)}
            options={FONT_SIZE_OPTIONS}
            onChange={(value) => {
              const size = FONT_SIZES.find((option) => String(option) === value);
              if (size !== undefined) ui.setFontSize(size);
            }}
          />
        </SettingRow>
        <SettingRow
          id={SETTING_IDS.pointerCursor}
          label={POINTER_CURSOR_LABEL}
          hint={POINTER_CURSOR_HINT}
        >
          <Toggle
            accessibleLabel={POINTER_CURSOR_LABEL}
            label={ui.pointerCursor ? TOGGLE_ON : TOGGLE_OFF}
            checked={ui.pointerCursor}
            onChange={ui.setPointerCursor}
          />
        </SettingRow>
        <SettingRow
          id={SETTING_IDS.holiday}
          label={HOLIDAY_LABEL}
          hint={
            ui.effects === "none" && ui.holiday.mode !== "none"
              ? "Для праздничного оформления включите визуальные эффекты."
              : ui.holiday.mode === "custom"
                ? "Можно выбрать только одно оформление."
                : "В режиме «Авто» оформление выбирается автоматически в зависимости от текущей даты."
          }
        >
          <SegmentedControl
            label={HOLIDAY_LABEL}
            value={ui.holiday.mode}
            options={HOLIDAY_OPTIONS}
            onChange={(value) => {
              const mode = HOLIDAY_MODES.find((option) => option === value);
              if (mode) ui.setHoliday({ mode });
            }}
          />
        </SettingRow>
        {ui.holiday.mode === "custom" &&
          HOLIDAYS.map((choice) => {
            const checked = ui.holiday.choice === choice;
            return (
              <SettingRow
                key={choice}
                id={SETTING_IDS[choice]}
                label={HOLIDAY_NAMES[choice]}
                hint={
                  choice === "newYear"
                    ? "Зимняя деревня, гирлянда и снегопад."
                    : "Замок в лунном свете, тыквы и летучие мыши."
                }
              >
                <HolidayLandscape placement="preview" preview={choice} />
                <Toggle
                  accessibleLabel={HOLIDAY_NAMES[choice]}
                  checked={checked}
                  label={checked ? TOGGLE_ON : TOGGLE_OFF}
                  onChange={(enabled) => ui.setHoliday({ choice: enabled ? choice : null })}
                />
              </SettingRow>
            );
          })}
      </PreferenceContainer>
      <PreferenceContainer title="Эффекты интерфейса">
        <SettingRow
          id={SETTING_IDS.backgroundBlur}
          label={BACKGROUND_BLUR_LABEL}
          hint={BACKGROUND_BLUR_HINT}
        >
          <Toggle
            accessibleLabel={BACKGROUND_BLUR_LABEL}
            label={ui.backgroundBlur ? TOGGLE_ON : TOGGLE_OFF}
            checked={ui.backgroundBlur}
            onChange={ui.setBackgroundBlur}
          />
        </SettingRow>
        <SettingRow
          id={SETTING_IDS.fx}
          label={FX_LABEL}
          hint={ui.fxPreset === null && ui.osReducedMotion ? `${FX_HINT} ${FX_OS_NOTE}` : FX_HINT}
        >
          <SegmentedControl
            label={FX_LABEL}
            value={ui.fxShown}
            options={FX_OPTIONS}
            onChange={(value) => {
              const preset = FX_PRESETS.find((option) => option === value);
              if (preset !== undefined) ui.setFxPreset(preset);
            }}
          />
        </SettingRow>
        {ui.fxPreset === "custom" ? (
          <>
            <SettingRow id={SETTING_IDS.fxMotion} label={FX_MOTION_LABEL} hint={FX_MOTION_HINT}>
              <SegmentedControl
                label={FX_MOTION_LABEL}
                value={ui.customMotion}
                options={FX_LEVEL_OPTIONS}
                onChange={(value) => {
                  const level = FX_LEVELS.find((option) => option === value);
                  if (level !== undefined) ui.setCustomMotion(level);
                }}
              />
            </SettingRow>
            <SettingRow id={SETTING_IDS.fxEffects} label={FX_EFFECTS_LABEL} hint={FX_EFFECTS_HINT}>
              <SegmentedControl
                label={FX_EFFECTS_LABEL}
                value={ui.customEffects}
                options={FX_LEVEL_OPTIONS}
                onChange={(value) => {
                  const level = FX_LEVELS.find((option) => option === value);
                  if (level !== undefined) ui.setCustomEffects(level);
                }}
              />
            </SettingRow>
          </>
        ) : null}
      </PreferenceContainer>
    </div>
  );
});

const ToggleSettingRow = observer(function ToggleSettingRow({
  row,
  disabled = false,
  checked: checkedOverride,
}: {
  readonly row: ToggleRowCopy;
  readonly disabled?: boolean;
  readonly checked?: boolean;
}) {
  const { appSettings } = useStore();
  const checked = checkedOverride ?? appSettings.values[row.key];
  return (
    <SettingRow id={row.key} label={row.label} hint={row.hint} error={appSettings.errors[row.key]}>
      <Toggle
        label={checked ? TOGGLE_ON : TOGGLE_OFF}
        checked={checked}
        disabled={disabled || appSettings.pending[row.key] !== undefined}
        onChange={(value) => void appSettings.set(row.key, value)}
      />
    </SettingRow>
  );
});

const SandboxSettingRow = observer(function SandboxSettingRow() {
  const { appSettings } = useStore();
  const { key, label, hint, options } = SANDBOX_ROW;
  return (
    <SettingRow id={key} label={label} hint={hint} error={appSettings.sandboxError}>
      <SegmentedControl
        label={label}
        value={appSettings.sandbox}
        options={options.map((option) => ({
          ...option,
          disabled: !appSettings.loaded || appSettings.sandboxPending,
        }))}
        onChange={(mode) => void appSettings.setSandbox(mode)}
      />
    </SettingRow>
  );
});

const ToolCallsRow = observer(function ToolCallsRow() {
  const { profile } = useStore();
  return (
    <SettingRow
      id={TOOL_CALLS_ROW.key}
      label={TOOL_CALLS_ROW.label}
      hint={TOOL_CALLS_ROW.hint}
      error={profile.errors.toolCalls ?? profile.errors.toolCallsUnlimited}
    >
      <div className="flex flex-col items-end gap-2.5">
        <SegmentedControl
          label={TOOL_CALLS_ROW.label}
          value={profile.toolCallsUnlimited ? "unlimited" : "limited"}
          options={TOOL_CALLS_MODE_OPTIONS}
          onChange={(mode) => void profile.setToolCallsUnlimited(mode === "unlimited")}
        />
        {profile.toolCallsUnlimited ? null : (
          <div className="w-24">
            <TextInput
              aria-label={TOOL_CALLS_COUNT_LABEL}
              mono
              type="number"
              min={TOOL_CALLS_MIN}
              max={TOOL_CALLS_MAX}
              step={1}
              value={profile.toolCallsDraft}
              disabled={profile.pending.toolCalls !== undefined}
              onChange={(event) => profile.setToolCallsDraft(event.target.value)}
              onBlur={() => void profile.commitToolCalls()}
              onKeyDown={(event) => {
                if (event.key === "Enter") event.currentTarget.blur();
              }}
            />
          </div>
        )}
      </div>
    </SettingRow>
  );
});

const JudgeModelRow = observer(function JudgeModelRow() {
  const { execPolicy } = useStore();
  const empty = execPolicy.loaded && execPolicy.providers.length === 0;
  return (
    <SettingRow
      id={JUDGE_ROW.key}
      label={JUDGE_ROW.label}
      hint={JUDGE_ROW.hint}
      stacked
      footer={
        empty ? <p className="m-0 text-[12px] text-main-500">{JUDGE_NO_PROVIDERS}</p> : undefined
      }
    >
      <div className="flex items-end gap-3">
        <div className="grid min-w-0 flex-1 grid-cols-2 gap-3">
          <ModelFields
            providerTitle={JUDGE_PROVIDER}
            providerLabel={JUDGE_PROVIDER_LABEL}
            providerValue={execPolicy.judgeProviderId ?? ""}
            providerOptions={execPolicy.providers.map((provider) => ({
              value: provider.id,
              label: provider.name,
            }))}
            providerDisabled={execPolicy.providers.length === 0}
            onProviderChange={(id) => void execPolicy.selectJudgeProvider(id)}
            modelTitle={JUDGE_MODEL}
            modelLabel={JUDGE_MODEL_LABEL}
            modelValue={execPolicy.judgeModelId ?? ""}
            modelOptions={availableModelOptions(execPolicy.judgeProvider)}
            modelDisabled={execPolicy.judgeProvider === undefined}
            onModelChange={(id) => void execPolicy.setJudgeModel(id)}
            placeholder={JUDGE_NONE}
          />
        </div>
        <Button
          tone="ghost"
          disabled={execPolicy.judgeProviderId === null}
          onClick={() => void execPolicy.clearJudge()}
        >
          {JUDGE_CLEAR}
        </Button>
      </div>
    </SettingRow>
  );
});

const CONCURRENCY_OPTIONS = Array.from(
  { length: SUBAGENT_CONCURRENCY_MAX - SUBAGENT_CONCURRENCY_MIN + 1 },
  (_, index) => {
    const value = String(SUBAGENT_CONCURRENCY_MIN + index);
    return { value, label: value, icon: mdiAccountMultipleOutline };
  },
);

const SubagentSettings = observer(function SubagentSettings() {
  const { subagents } = useStore();
  return (
    <PreferenceContainer title={SUBAGENT_SETTINGS_ROW.label}>
      <PreferredModelList
        list={subagents}
        copy={{
          row: SUBAGENT_MODELS_ROW,
          empty: SUBAGENT_MODELS_EMPTY,
          noProviders: SUBAGENT_NO_PROVIDERS,
          providerLabel: SUBAGENT_PROVIDER_LABEL,
          modelLabel: SUBAGENT_MODEL_LABEL,
        }}
      />
      <SettingRow
        id={SUBAGENT_CONCURRENCY_ROW.key}
        label={SUBAGENT_CONCURRENCY_ROW.label}
        hint={
          subagents.accountListed
            ? `${SUBAGENT_CONCURRENCY_ROW.hint} ${SUBAGENT_ACCOUNT_NOTE}.`
            : SUBAGENT_CONCURRENCY_ROW.hint
        }
      >
        <SegmentedControl
          label={SUBAGENT_CONCURRENCY_ROW.label}
          value={String(subagents.concurrency)}
          options={CONCURRENCY_OPTIONS}
          onChange={(value) => void subagents.setConcurrency(Number(value))}
        />
      </SettingRow>
    </PreferenceContainer>
  );
});

const SubagentsRow = observer(function SubagentsRow({
  onManage,
}: {
  readonly onManage: () => void;
}) {
  const { subagents } = useStore();
  return (
    <>
      <SettingRow
        id={SUBAGENTS_ROW.key}
        label={SUBAGENTS_ROW.label}
        hint={SUBAGENTS_ROW.hint}
        error={subagents.error ?? undefined}
      >
        <Toggle
          label={subagents.enabled ? TOGGLE_ON : TOGGLE_OFF}
          checked={subagents.enabled}
          onChange={(value) => void subagents.setEnabled(value)}
        />
      </SettingRow>

      <Reveal show={subagents.enabled}>
        <SettingRow
          id={SUBAGENT_SETTINGS_ROW.key}
          label={SUBAGENT_SETTINGS_ROW.label}
          hint={SUBAGENT_SETTINGS_ROW.hint}
        >
          <Button tone="primary" size="sm" onClick={onManage}>
            <Icon path={mdiTune} />
            {SETTINGS_MANAGE}
          </Button>
        </SettingRow>
      </Reveal>
    </>
  );
});

const AssistantSwitchRow = observer(function AssistantSwitchRow({
  row,
  checked,
  onChange,
}: {
  readonly row: { readonly key: string; readonly label: string; readonly hint: string };
  readonly checked: boolean;
  readonly onChange: (value: boolean) => void;
}) {
  const { assistant } = useStore();
  return (
    <SettingRow id={row.key} label={row.label} hint={row.hint}>
      <Toggle
        label={checked ? TOGGLE_ON : TOGGLE_OFF}
        checked={checked}
        disabled={!assistant.loaded}
        onChange={onChange}
      />
    </SettingRow>
  );
});

const AssistantRows = observer(function AssistantRows({
  onManage,
}: {
  readonly onManage: () => void;
}) {
  const { assistant } = useStore();
  return (
    <>
      <SettingRow
        id={SUMMARIZER_ROW.key}
        label={SUMMARIZER_ROW.label}
        hint={SUMMARIZER_ROW.hint}
        error={assistant.error ?? undefined}
      >
        <Button tone="primary" size="sm" onClick={onManage}>
          <Icon path={mdiTune} />
          {SETTINGS_MANAGE}
        </Button>
      </SettingRow>
      <AssistantSwitchRow
        row={AUTO_COMPACT_ROW}
        checked={assistant.autoCompact}
        onChange={(value) => void assistant.setAutoCompact(value)}
      />
      <AssistantSwitchRow
        row={RECAPS_ROW}
        checked={assistant.recaps}
        onChange={(value) => void assistant.setRecaps(value)}
      />
    </>
  );
});

const GeneralSection = observer(function GeneralSection() {
  const [page, setPage] = useState<
    "main" | "folders" | "rules" | "judge" | "subagents" | "summarizer"
  >("main");
  const { appSettings, profile, execPolicy, subagents, assistant } = useStore();
  useEffect(() => {
    void appSettings.load();
    void profile.load();
    void execPolicy.load();
    void subagents.load();
    void assistant.load();
  }, [appSettings, profile, execPolicy, subagents, assistant]);
  if (page === "folders") return <FolderPermissions onBack={() => setPage("main")} />;
  if (page === "rules")
    return (
      <SettingsSubPage title={RULES_ROW.label} hint={RULES_ROW.hint} onBack={() => setPage("main")}>
        <RuleList store={execPolicy} />
      </SettingsSubPage>
    );
  if (page === "summarizer")
    return (
      <SettingsSubPage
        title={SUMMARIZER_ROW.label}
        hint={SUMMARIZER_ROW.hint}
        onBack={() => setPage("main")}
      >
        <PreferenceContainer title={SUMMARIZER_ROW.label}>
          <PreferredModelList
            list={assistant}
            copy={{
              row: SUMMARIZER_MODELS_ROW,
              empty: SUMMARIZER_MODELS_EMPTY,
              noProviders: SUBAGENT_NO_PROVIDERS,
              providerLabel: SUMMARIZER_PROVIDER_LABEL,
              modelLabel: SUMMARIZER_MODEL_LABEL,
            }}
          />
        </PreferenceContainer>
      </SettingsSubPage>
    );
  if (page === "subagents")
    return (
      <SettingsSubPage
        title={SUBAGENT_SETTINGS_ROW.label}
        hint={SUBAGENT_SETTINGS_ROW.hint}
        onBack={() => setPage("main")}
      >
        <SubagentSettings />
      </SettingsSubPage>
    );
  if (page === "judge")
    return (
      <SettingsSubPage title={JUDGE_ROW.label} hint={JUDGE_ROW.hint} onBack={() => setPage("main")}>
        <PreferenceContainer title={JUDGE_ROW.label}>
          <JudgeModelRow />
        </PreferenceContainer>
      </SettingsSubPage>
    );
  return (
    <div className="flex flex-col gap-4">
      <PreferenceContainer title="Работа приложения">
        {GENERAL_ROWS.map((row) => (
          <ToggleSettingRow key={row.key} row={row} />
        ))}
      </PreferenceContainer>
      <PreferenceContainer title={ASSISTANT_SECTION_TITLE}>
        <ToolCallsRow />
        <SandboxSettingRow />
        <SettingRow
          id={FOLDER_PERMISSIONS_ID}
          label={FOLDER_PERMISSIONS_TITLE}
          hint={FOLDER_PERMISSIONS_HINT}
        >
          <Button tone="primary" size="sm" onClick={() => setPage("folders")}>
            <Icon path={mdiTune} />
            {SETTINGS_MANAGE}
          </Button>
        </SettingRow>
        <SettingRow id={RULES_ROW.key} label={RULES_ROW.label} hint={RULES_ROW.hint}>
          <Button tone="primary" size="sm" onClick={() => setPage("rules")}>
            <Icon path={mdiTune} />
            {SETTINGS_MANAGE}
          </Button>
        </SettingRow>
        <SettingRow id={JUDGE_ROW.key} label={JUDGE_ROW.label} hint={JUDGE_ROW.hint}>
          <Button tone="primary" size="sm" onClick={() => setPage("judge")}>
            <Icon path={mdiTune} />
            {SETTINGS_MANAGE}
          </Button>
        </SettingRow>
        <AssistantRows onManage={() => setPage("summarizer")} />
      </PreferenceContainer>
      <PreferenceContainer title="Делегирование задач">
        <SubagentsRow onManage={() => setPage("subagents")} />
      </PreferenceContainer>
    </div>
  );
});

const ProfileSection = observer(function ProfileSection() {
  const { profile } = useStore();
  useEffect(() => {
    void profile.load();
  }, [profile]);
  return (
    <div>
      <PreferenceContainer title="Персонализация">
        <SettingRow
          id={STYLE_ROW.key}
          label={STYLE_ROW.label}
          hint={STYLE_ROW.hint}
          error={profile.errors.style ?? profile.errors.custom}
          stacked
        >
          <div className="flex">
            <SegmentedControl
              label={STYLE_ROW.label}
              value={profile.style}
              options={STYLE_OPTIONS}
              onChange={(style) => void profile.setStyle(style)}
            />
          </div>
          <p className="m-0 text-[12px] text-main-400">{STYLE_DESCRIPTIONS[profile.style]}</p>
          {profile.style === "custom" ? (
            <>
              <TextComposer
                label={CUSTOM_STYLE_LABEL}
                placeholder={CUSTOM_STYLE_PLACEHOLDER}
                value={profile.customDraft}
                max={PROFILE_STYLE_MAX}
                submitLabel={SAVE}
                canSubmit={profile.customDirty}
                disabled={profile.pending.custom !== undefined}
                onChange={profile.setCustomDraft}
                onSubmit={() => void profile.saveCustom()}
                {...(profile.customDirty
                  ? { cancelLabel: CANCEL, onCancel: profile.resetCustom }
                  : {})}
              />
              {profile.custom.length === 0 ? (
                <p className="m-0 text-[12px] text-main-500">{CUSTOM_STYLE_EMPTY}</p>
              ) : null}
            </>
          ) : null}
        </SettingRow>
        <SettingRow
          id={ABOUT_ROW.key}
          label={ABOUT_ROW.label}
          hint={ABOUT_ROW.hint}
          error={profile.errors.about}
          stacked
        >
          <div className="flex">
            <Chip tone="accent">
              <Icon path={mdiInformationOutline} size={12} />
              {ABOUT_NEW_DIALOGS}
            </Chip>
          </div>
          <TextComposer
            label={ABOUT_ROW.label}
            placeholder={ABOUT_PLACEHOLDER}
            value={profile.aboutDraft}
            max={PROFILE_ABOUT_MAX}
            minRows={3}
            submitLabel={SAVE}
            canSubmit={profile.aboutDirty}
            disabled={profile.pending.about !== undefined}
            onChange={profile.setAboutDraft}
            onSubmit={() => void profile.saveAbout()}
            {...(profile.aboutDirty ? { cancelLabel: CANCEL, onCancel: profile.resetAbout } : {})}
          />
        </SettingRow>
      </PreferenceContainer>
    </div>
  );
});

const NotificationsSection = observer(function NotificationsSection() {
  const { appSettings } = useStore();
  useEffect(() => {
    void appSettings.load();
  }, [appSettings]);
  return (
    <div>
      <PreferenceContainer title="События приложения">
        <ToggleSettingRow
          row={NOTIFICATIONS_ROW}
          disabled={NOTIFICATION_KIND_ROWS.some(
            (row) => appSettings.pending[row.key] !== undefined,
          )}
        />
        {NOTIFICATION_KIND_ROWS.map((row) => (
          <ToggleSettingRow
            key={row.key}
            row={row}
            checked={appSettings.values[NOTIFICATIONS_ROW.key] && appSettings.values[row.key]}
            disabled={
              !appSettings.values[NOTIFICATIONS_ROW.key] ||
              appSettings.pending[NOTIFICATIONS_ROW.key] !== undefined
            }
          />
        ))}
      </PreferenceContainer>
    </div>
  );
});

const MemorySection = observer(function MemorySection() {
  const [page, setPage] = useState<"main" | "facts" | "notes">("main");
  const { appSettings } = useStore();
  useEffect(() => {
    void appSettings.load();
  }, [appSettings]);
  const enabled = appSettings.values[ENABLED_ROW.key];
  if (page === "notes") return <NotesLibrary onBack={() => setPage("main")} />;
  if (page === "facts")
    return (
      <SettingsSubPage
        title={MEMORY_RECORDS_ROW.label}
        hint={MEMORY_RECORDS_ROW.hint}
        onBack={() => setPage("main")}
      >
        <MemoryFacts />
      </SettingsSubPage>
    );
  return (
    <div className="flex flex-col gap-4">
      <PreferenceContainer title="Управление памятью">
        <ToggleSettingRow
          row={ENABLED_ROW}
          disabled={appSettings.pending[MODEL_ROW.key] !== undefined}
        />
        <ToggleSettingRow
          row={MODEL_ROW}
          checked={enabled && appSettings.values[MODEL_ROW.key]}
          disabled={!enabled || appSettings.pending[ENABLED_ROW.key] !== undefined}
        />
      </PreferenceContainer>
      <PreferenceContainer title={MEMORY_SAVED}>
        <SettingRow
          id={MEMORY_RECORDS_ROW.key}
          label={MEMORY_RECORDS_ROW.label}
          hint={MEMORY_RECORDS_ROW.hint}
        >
          <Button tone="primary" size="sm" onClick={() => setPage("facts")}>
            <Icon path={mdiTune} />
            {SETTINGS_MANAGE}
          </Button>
        </SettingRow>
        <SettingRow id={NOTES_ROW.key} label={NOTES_ROW.label} hint={NOTES_ROW.hint}>
          <Button tone="primary" size="sm" onClick={() => setPage("notes")}>
            <Icon path={mdiTune} />
            {SETTINGS_MANAGE}
          </Button>
        </SettingRow>
      </PreferenceContainer>
    </div>
  );
});

const VoiceModelAdvice = observer(function VoiceModelAdvice() {
  const { voice } = useStore();
  const model = voice.recommended;
  if (model === undefined || voice.selectedModelRef === model.ref) return null;
  const pending =
    model.state === "downloading" ||
    model.state === "queued" ||
    (model.state === "installed" && voice.installPending);
  return (
    <div className="flex items-center gap-4 rounded-card border border-line bg-tile px-3.5 py-3">
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-[12px] text-main-500">{VOICE_RECOMMENDED}</span>
        <span className="text-[13px] font-medium text-main-100">
          {model.displayName} · {formatBytes(model.sizeBytes)}
        </span>
        <span className="text-[12px] text-main-500">{voice.reason}</span>
      </div>
      {pending ? (
        <span role="status" className="flex-none text-[12px] text-main-400">
          {VOICE_DOWNLOADING}
        </span>
      ) : model.state === "installed" ? (
        <Button
          tone="secondary"
          size="sm"
          disabled={voice.modelBusy}
          onClick={() => void voice.selectModel(model.ref)}
        >
          {VOICE_CHOOSE}
        </Button>
      ) : (
        <Button
          tone="primary"
          size="sm"
          disabled={voice.modelBusy}
          onClick={() => void voice.installModel(model.ref)}
        >
          {VOICE_INSTALL}
        </Button>
      )}
    </div>
  );
});

const VoiceModelRow = observer(function VoiceModelRow() {
  const { voice } = useStore();
  const installed = voice.installedModels;
  const options = [
    { value: "", label: installed.length > 0 ? VOICE_NO_MODEL : VOICE_NO_MODELS },
    ...installed.map((model) => ({ value: model.ref, label: model.displayName })),
  ];
  return (
    <SettingRow
      id={VOICE_MODEL_ROW.key}
      label={VOICE_MODEL_ROW.label}
      hint={VOICE_MODEL_ROW.hint}
      error={voice.modelError ?? undefined}
      footer={<VoiceModelAdvice />}
    >
      <div className="w-64">
        <SelectInput
          label={VOICE_MODEL_ROW.label}
          value={voice.selectedModel?.ref ?? ""}
          options={options}
          disabled={installed.length === 0 || voice.modelBusy}
          onChange={(value) => void voice.selectModel(value.length > 0 ? value : null)}
          menuPlacement="bottom-right"
        />
      </div>
    </SettingRow>
  );
});

const VoiceSection = observer(function VoiceSection() {
  const { voice } = useStore();
  useEffect(() => {
    void voice.refresh();
    void voice.loadModels();
    void voice.loadPacks();
  }, [voice]);
  const options = [
    { value: "", label: voice.systemLabel },
    ...voice.devices.map((device) => ({ value: device.id, label: device.name })),
    ...(voice.deviceId !== null && voice.selected === undefined
      ? [{ value: voice.deviceId, label: VOICE_DEVICE_MISSING }]
      : []),
  ];
  return (
    <div className="flex flex-col gap-4">
      <PreferenceContainer title="Распознавание речи">
        <SettingRow
          id={VOICE_DEVICE_ROW.key}
          label={VOICE_DEVICE_ROW.label}
          hint={VOICE_DEVICE_ROW.hint}
          error={voice.error ?? undefined}
        >
          <div className="flex items-center gap-2">
            <div className="w-64">
              <SelectInput
                label={VOICE_DEVICE_ROW.label}
                value={voice.deviceId ?? ""}
                options={options}
                disabled={!voice.loaded || voice.saving}
                onChange={(value) => void voice.select(value.length > 0 ? value : null)}
                menuPlacement="bottom-right"
              />
            </div>
            <IconButton
              path={mdiRefresh}
              label={VOICE_REFRESH}
              size="md"
              iconSize={17}
              disabled={voice.loading}
              onClick={() => void voice.refresh()}
            />
          </div>
        </SettingRow>
        <VoiceModelRow />
      </PreferenceContainer>
      <PreferenceContainer title="Голосовой чат">
        <SettingRow
          id="voice.output.pack"
          label={VOICE_PACK}
          hint="Голос для озвучивания ответов."
          error={voice.packError ?? undefined}
        >
          <VoicePackSelect store={voice} />
        </SettingRow>
      </PreferenceContainer>
    </div>
  );
});

const DataSection = observer(function DataSection() {
  const [transfer, setTransfer] = useState<"export" | "import" | null>(null);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const { storage } = useStore();
  useEffect(() => {
    void storage.load();
  }, [storage]);
  if (archiveOpen) return <ArchivedConversations onBack={() => setArchiveOpen(false)} />;
  if (transfer !== null)
    return (
      <DataTransferSettings
        key={transfer}
        importing={transfer === "import"}
        onBack={() => setTransfer(null)}
      />
    );
  const usage = storage.usage;
  const total = usage?.totalBytes ?? 0;
  const parts = storage.categories.map((item) => ({
    key: item.category,
    value: item.bytes,
    fill: STORAGE_CATEGORY_FILLS[item.category],
  }));
  return (
    <div className="flex flex-col gap-4">
      <section className="space-y-3.5 rounded-card border border-line bg-tile p-3.5 text-[12px] text-main-300">
        <div className="space-y-2">
          <div className="flex items-baseline gap-2">
            <p className="m-0 flex-1 text-[13px] font-semibold text-main-50">{STORAGE_TITLE}</p>
            <span className="font-mono text-[12px] font-semibold text-main-100 tabular-nums">
              {usage === null ? STORAGE_LOADING : storageSize(total)}
            </span>
          </div>
          <StackedBar parts={parts} total={total} className="h-2" />
        </div>
        {usage === null ? null : (
          <div>
            <div className="flex items-baseline justify-between">
              <p className="m-0 font-semibold text-main-100">{STORAGE_BREAKDOWN}</p>
              <Button
                tone="ghost"
                size="sm"
                disabled={storage.loading || storage.clearing}
                onClick={() => void storage.load(true)}
              >
                {STORAGE_REFRESH}
              </Button>
            </div>
            <ul className="m-0 mt-1 list-none divide-y divide-line p-0">
              {storage.categories.map((item) => {
                const expandable = item.parts.length > 0;
                const open = expandable && storage.isExpanded(item.category);
                const row = (
                  <>
                    <span
                      className={`size-2 shrink-0 rounded-full ${STORAGE_CATEGORY_FILLS[item.category]}`}
                    />
                    <span className="min-w-0 flex-1 truncate text-main-300">
                      {STORAGE_CATEGORY_LABELS[item.category]}
                    </span>
                    {expandable ? (
                      <Icon
                        path={mdiChevronDown}
                        size={14}
                        className={`shrink-0 text-main-500 group-hover/row:text-main-200 anim-on:transition-transform ${open ? "rotate-180" : ""}`}
                      />
                    ) : null}
                    <MeterBar
                      value={item.bytes}
                      total={total}
                      fill={STORAGE_CATEGORY_FILLS[item.category]}
                      className="w-24"
                    />
                    <span className="w-16 shrink-0 text-right font-mono text-[11px] text-main-400 tabular-nums">
                      {storageSize(item.bytes)}
                    </span>
                    <span className="w-9 shrink-0 text-right font-mono text-[11px] text-main-500">
                      {percent(item.bytes, total)}
                    </span>
                  </>
                );
                return (
                  <li key={item.category}>
                    {expandable ? (
                      <button
                        type="button"
                        aria-expanded={open}
                        onClick={() => storage.toggle(item.category)}
                        className="group/row flex w-full cursor-pointer items-center gap-2 py-1.5 text-left text-[12px]"
                      >
                        {row}
                      </button>
                    ) : (
                      <div className="flex items-center gap-2 py-1.5">{row}</div>
                    )}
                    <Reveal show={open}>
                      <ul className="m-0 mb-1.5 ml-4 list-none border-l border-line p-0 pl-3">
                        {item.parts.map((part) => (
                          <li key={part.part} className="flex items-center gap-2 py-1">
                            <span
                              className={`size-1.5 shrink-0 rounded-full ${STORAGE_PART_FILLS[part.part]}`}
                            />
                            <span className="min-w-0 flex-1 truncate text-[11.5px] text-main-400">
                              {STORAGE_PART_LABELS[part.part]}
                            </span>
                            <MeterBar
                              value={part.bytes}
                              total={item.bytes}
                              fill={STORAGE_PART_FILLS[part.part]}
                              className="w-24"
                            />
                            <span className="w-16 shrink-0 text-right font-mono text-[11px] text-main-400 tabular-nums">
                              {storageSize(part.bytes)}
                            </span>
                            <span className="w-9 shrink-0 text-right font-mono text-[11px] text-main-500">
                              {percent(part.bytes, item.bytes)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </Reveal>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </section>
      <PreferenceContainer title="Управление данными">
        <SettingRow id={ARCHIVE_ROW.key} label={ARCHIVE_ROW.label} hint={ARCHIVE_ROW.hint}>
          <Button tone="primary" size="sm" onClick={() => setArchiveOpen(true)}>
            <Icon path={mdiTune} />
            {SETTINGS_MANAGE}
          </Button>
        </SettingRow>
        <SettingRow id={DATA_EXPORT_ID} label={DATA_EXPORT_TITLE} hint={DATA_EXPORT_HINT}>
          <Button tone="primary" size="sm" onClick={() => setTransfer("export")}>
            <Icon path={mdiFileExportOutline} />
            {DATA_EXPORT_ACTION}
          </Button>
        </SettingRow>
        <SettingRow id={DATA_IMPORT_ID} label={DATA_IMPORT_TITLE} hint={DATA_IMPORT_HINT}>
          <Button tone="primary" size="sm" onClick={() => setTransfer("import")}>
            <Icon path={mdiFileImportOutline} />
            {DATA_SELECT_FILE}
          </Button>
        </SettingRow>
        <SettingRow
          id={STORAGE_CLEAR_ID}
          label={STORAGE_CLEAR_CACHE}
          hint={STORAGE_CLEAR_CACHE_HINT}
          error={storage.error ?? undefined}
        >
          <Button
            tone="danger-soft"
            disabled={storage.clearing || storage.resetting}
            needConfirm
            modalSetup={{
              title: STORAGE_CLEAR_CONFIRM,
              content: STORAGE_CLEAR_CONSEQUENCE,
              confirmLabel: STORAGE_CLEAR,
            }}
            onClick={() => void storage.clearCache()}
          >
            {STORAGE_CLEAR}
          </Button>
        </SettingRow>
        <StorageResetRow storage={storage} />
        {storage.notice === null ? null : (
          <p role="status" className="m-0 pt-1 text-[12px] text-main-500">
            {storage.notice}
          </p>
        )}
      </PreferenceContainer>
    </div>
  );
});

const AboutSection = observer(function AboutSection() {
  return (
    <div className="flex flex-col gap-7">
      <div
        data-setting={aboutSettingId("app", APP_ROW_LABELS.name)}
        className="flex items-center gap-5 rounded-card border border-line bg-tile p-6"
      >
        <AppLogo size={64} />
        <div className="flex min-w-0 flex-col gap-2">
          <span className="text-[22px] leading-tight font-semibold tracking-[-0.02em] text-main-50">
            {APP_NAME}
          </span>
          <p className="m-0 text-[13px] leading-relaxed text-main-400">{APP_DESCRIPTION}</p>
        </div>
      </div>
      <PreferenceContainer title={INSTALLATION_TITLE}>
        <InfoTableRows group="app" rows={appRows()} />
      </PreferenceContainer>
      <section className="flex flex-col gap-3">
        <h3 className="m-0 text-[13px] font-medium text-main-100">{DIAGNOSTICS_TITLE}</h3>
        <HostCheck />
      </section>
    </div>
  );
});

function useRevealTarget(container: RefObject<HTMLElement | null>) {
  const { ui } = useStore();
  const target = ui.preferenceTarget;
  const section = ui.preferences;
  useEffect(() => {
    if (target === null) return;
    const entry = SETTING_ENTRIES.find((item) => item.id === target);
    let attempts = 0;
    let timer: ReturnType<typeof setTimeout>;
    const find = (id: string) =>
      container.current?.querySelector<HTMLElement>(`[data-setting="${id}"]`) ?? null;
    const reveal = () => {
      const element = find(target);
      if (element === null && entry?.fallback !== undefined && find(entry.fallback) !== null) {
        ui.revealPreference(entry.section, entry.fallback);
        return;
      }
      if (element === null) {
        attempts += 1;
        timer = setTimeout(attempts < REVEAL_ATTEMPTS ? reveal : ui.clearPreferenceTarget, 100);
        return;
      }
      element.scrollIntoView({ block: "center", behavior: "smooth" });
      timer = setTimeout(ui.clearPreferenceTarget, REVEAL_MS);
    };
    timer = setTimeout(reveal, 0);
    return () => clearTimeout(timer);
  }, [container, target, section, ui]);
}

function PreferencesWorkspace() {
  const { ui } = useStore();
  const section = ui.preferences;
  const content = useRef<HTMLDivElement | null>(null);
  useRevealTarget(content);
  return (
    <div className="flex min-h-0 flex-1 flex-row">
      <nav
        aria-label={PREFERENCES_TITLE}
        className="relative z-30 flex min-h-0 w-60 flex-none flex-col gap-3 px-4 py-3"
      >
        <PreferencesSearch />
        <ScrollArea className="min-h-0 flex-1">
          {PREFERENCE_GROUPS.map((group, index) => (
            <div key={group.label} className="flex flex-col gap-0.5">
              <span
                className={`px-2.5 pb-1.5 text-[12px] text-main-500 ${index === 0 ? "" : "pt-4"}`}
              >
                {group.label}
              </span>
              {group.sections.map((item) => (
                <button
                  key={item}
                  type="button"
                  aria-current={section === item ? "page" : undefined}
                  onClick={() => ui.selectPreference(item)}
                  className={`relative flex h-10 items-center gap-2.5 rounded-control px-2.5 text-left text-[13px] ${
                    section === item
                      ? "font-medium text-main-50"
                      : "text-main-300 hover:bg-main-850 hover:text-main-100"
                  }`}
                >
                  {section === item ? (
                    <ActivePill
                      layoutId="preferences-section"
                      className="rounded-control bg-accent-soft"
                    />
                  ) : null}
                  <Icon path={SECTION_ICONS[item]} size={16} className="relative flex-none" />
                  <span className="relative">{SECTION_LABELS[item]}</span>
                </button>
              ))}
            </div>
          ))}
        </ScrollArea>
      </nav>
      <div ref={content} className="flex min-w-0 flex-1 flex-col">
        <ScrollArea className="min-h-0 flex-1 px-6 py-3">
          <div className={`mx-auto w-full ${section === "about" ? "max-w-200" : "max-w-240"}`}>
            <header className="mb-8 flex flex-col gap-2">
              <h2 className="m-0 text-[28px] leading-tight font-semibold tracking-[-0.02em] text-main-50">
                {SECTION_LABELS[section]}
              </h2>
              <p className="m-0 text-[13px] text-main-400">{SECTION_HINTS[section]}</p>
            </header>
            <FadeIn key={section}>
              <div className="pt-2">
                {section === "general" ? <GeneralSection /> : null}
                {section === "profile" ? <ProfileSection /> : null}
                {section === "appearance" ? <AppearanceSection /> : null}
                {section === "notifications" ? <NotificationsSection /> : null}
                {section === "memory" ? <MemorySection /> : null}
                {section === "data" ? <DataSection /> : null}
                {section === "about" ? <AboutSection /> : null}
                {section === "diagnostics" ? (
                  <div className="rounded-card border border-line bg-tile px-4">
                    <ToggleSettingRow row={DIAGNOSTICS_ROW} />
                  </div>
                ) : null}
                {section === "voice" ? <VoiceSection /> : null}
                {section === "browser" ? <BrowserPreferences /> : null}
                {section === "device" ? <DevicePreferences /> : null}
                {section === "components" ? (
                  <div data-setting={SETTING_IDS.components}>
                    <ComponentsTab />
                  </div>
                ) : null}
              </div>
            </FadeIn>
          </div>
        </ScrollArea>
      </div>
    </div>
  );
}

export default observer(PreferencesWorkspace);
