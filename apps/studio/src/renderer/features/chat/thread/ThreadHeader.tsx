import { observer } from "mobx-react-lite";
import { Dropdown } from "@kiyotakkkka/zvs-uikit-lib";
import {
  mdiBookOutline,
  mdiBriefcaseOutline,
  mdiChartBoxOutline,
  mdiCheck,
  mdiCodeJson,
  mdiConsole,
  mdiDatabaseOutline,
  mdiDockLeft,
  mdiExportVariant,
  mdiFolderOutline,
  mdiLanguageMarkdownOutline,
  mdiNoteTextOutline,
  mdiPinOutline,
  mdiSourceBranch,
  mdiTuneVariant,
  mdiWeb,
} from "@mdi/js";
import { useStore } from "../../../stores/useStore";
import Chip from "../../../ui/atoms/Chip";
import Icon from "../../../ui/atoms/Icon";
import IconButton from "../../../ui/atoms/buttons/IconButton";
import IconDropdownButton from "../../../ui/atoms/buttons/IconDropdownButton";
import { ActionMenu, ActionMenuItem } from "../../../ui/molecules/ActionMenu";
import Alert from "../../../ui/molecules/Alert";
import BackgroundShellsIndicator from "../../backgroundShells/BackgroundShellsIndicator";
import { BROWSER_PANEL } from "../../browser/browserCopy";
import MemoryDropdown from "../../memory/MemoryDropdown";
import { PROJECT_SETTINGS } from "../../projects/projectCopy";
import { TERMINAL_PANEL } from "../../terminal/terminalCopy";
import type ChatStore from "../ChatStore";
import type { SidePanel } from "../ChatStore";
import { EXPORT, EXPORT_FORMATS } from "../ConversationExport";
import { SHOW_CONVERSATIONS } from "../conversationListCopy";
import { CONTEXT_PANEL, FILES_PANEL, PANEL_GROUP_LABEL } from "../explorer/explorerCopy";
import { NOTES_PANEL } from "../notes/notesCopy";
import PanelButton from "../PanelButton";
import { PINS_PANEL } from "../pinnedMessages";
import { STATS_EXPORT_GROUP, STATS_TOGGLE } from "../stats/chatStatsCopy";

const TABS = "Вкладки";

export default observer(function ThreadHeader({ store }: { readonly store: ChatStore }) {
  const { browserSettings, projects } = useStore();
  const project = store.project;
  const panel = (id: SidePanel, label: string, path: string) => ({
    id,
    label,
    path,
    active: store.isPanelShown(id),
    onClick: () => store.showPanel(id),
  });
  const tabs = [
    panel("context", CONTEXT_PANEL, mdiTuneVariant),
    ...(store.workingFolder === null ? [] : [panel("files", FILES_PANEL, mdiFolderOutline)]),
    ...(store.active === null && project === null
      ? []
      : [panel("notes", NOTES_PANEL, mdiNoteTextOutline)]),
    ...(browserSettings.enabled ? [panel("browser", BROWSER_PANEL, mdiWeb)] : []),
    ...(store.workingFolder === null ? [] : [panel("git", "Изменения Git", mdiSourceBranch)]),
    {
      id: "terminal",
      label: TERMINAL_PANEL,
      path: mdiConsole,
      active: store.terminal.open,
      onClick: () => void store.terminal.toggle(),
    },
  ];
  return (
    <>
      <header className="flex h-14 shrink-0 items-center gap-2.5 px-6 @max-[540px]/thread:gap-1 @max-[540px]/thread:px-3 @max-[440px]/thread:h-auto @max-[440px]/thread:flex-wrap @max-[440px]/thread:py-2">
        {store.listOpen ? null : (
          <IconButton
            label={SHOW_CONVERSATIONS}
            tooltip="bottom-left"
            path={mdiDockLeft}
            iconSize={17}
            className="-ml-2.5 rotate-180"
            onClick={store.toggleList}
          />
        )}
        {project === null ? null : (
          <IconButton
            label={project.name}
            aria-label={`${PROJECT_SETTINGS}: ${project.name}`}
            tooltip="bottom-left"
            path={mdiBriefcaseOutline}
            iconSize={17}
            className="-mr-1.5 -ml-1.5"
            onClick={() => projects.openSettings(project.id)}
          />
        )}
        <h2 className="min-w-0 flex-1 truncate text-section font-semibold text-main-100">
          {store.active?.title ?? "Новый диалог"}
        </h2>
        {store.attachedStoreIds.length > 0 ? (
          <span title={`Подключено хранилищ: ${String(store.attachedStoreIds.length)}`}>
            <Chip tone="accent">
              <Icon path={mdiDatabaseOutline} size={12} />
              {store.attachedStoreIds.length}
            </Chip>
          </span>
        ) : null}
        <div
          role="group"
          aria-label={PANEL_GROUP_LABEL}
          className="flex flex-none items-center gap-1"
        >
          <div className="hidden items-center gap-0.5 @min-[600px]/thread:flex">
            {tabs.map(({ id, label, path, active, onClick }) => (
              <PanelButton
                key={id}
                label={label}
                path={path}
                active={active}
                onClick={onClick}
                {...(id === "terminal"
                  ? {
                      activeClassName:
                        "bg-accent-soft text-accent-medium hover:bg-accent-soft hover:text-accent-light",
                    }
                  : {})}
              />
            ))}
          </div>
          <div className="flex @min-[600px]/thread:hidden">
            <Dropdown menuWidth={210} menuPlacement="bottom-center">
              <IconDropdownButton
                label={TABS}
                path={mdiBookOutline}
                size="sm"
                iconSize={16}
                tooltip="bottom-center"
                rounded="rounded-lg"
                className="aria-expanded:bg-main-700"
              />
              <ActionMenu label={TABS}>
                {tabs.map(({ id, label, path, active, onClick }) => (
                  <Dropdown.Item
                    key={id}
                    role="menuitemcheckbox"
                    aria-checked={active}
                    rounded="rounded-lg"
                    className="min-h-8 px-2.5 py-1 text-ui text-main-100"
                    onClick={onClick}
                  >
                    <span className="flex items-center gap-2">
                      <Icon path={path} size={16} className="flex-none text-main-400" />
                      <span className="flex-1 truncate">{label}</span>
                      {active && <Icon path={mdiCheck} size={16} className="flex-none" />}
                    </span>
                  </Dropdown.Item>
                ))}
              </ActionMenu>
            </Dropdown>
          </div>
        </div>
        <div
          role="group"
          aria-label={PANEL_GROUP_LABEL}
          className="flex flex-none items-center gap-1"
        >
          <BackgroundShellsIndicator
            store={store.backgroundShells}
            onOutput={store.openShellOutput}
          />
          <MemoryDropdown conversationId={store.active?.id ?? null} projectId={store.projectId} />
          {store.pinnedMessages.length > 0 && (
            <PanelButton
              label={PINS_PANEL}
              path={mdiPinOutline}
              active={store.pinsOpen}
              activeClassName="bg-accent-soft text-accent-medium hover:bg-accent-soft hover:text-accent-light"
              onClick={store.togglePins}
            />
          )}
        </div>
        <div
          role="group"
          aria-label={STATS_EXPORT_GROUP}
          className="flex flex-none items-center gap-1"
        >
          <PanelButton
            label={STATS_TOGGLE}
            path={mdiChartBoxOutline}
            active={store.stats.open}
            activeClassName="bg-accent-soft text-accent-medium hover:bg-accent-soft hover:text-accent-light"
            onClick={store.stats.toggle}
          />
          <Dropdown menuWidth={210} menuPlacement="bottom-right">
            <IconDropdownButton
              label={EXPORT}
              tooltip="bottom-center"
              path={mdiExportVariant}
              size="sm"
              iconSize={16}
              rounded=""
              className="rounded-control"
              toneClassName="bg-transparent text-main-400 hover:bg-main-700 hover:text-main-50"
              disabled={store.active === null || store.exports.busy}
            />
            <ActionMenu label={EXPORT}>
              {EXPORT_FORMATS.map((option) => (
                <ActionMenuItem
                  key={option.format}
                  icon={option.format === "json" ? mdiCodeJson : mdiLanguageMarkdownOutline}
                  onClick={() => {
                    if (store.active !== null)
                      void store.exports.export(store.active.id, option.format);
                  }}
                >
                  {option.label}
                </ActionMenuItem>
              ))}
            </ActionMenu>
          </Dropdown>
        </div>
      </header>
      {store.exports.notice === null ? null : (
        <div className="shrink-0 px-6 pb-2">
          <Alert
            bar
            tone={store.exports.notice.tone}
            title={store.exports.notice.title}
            onDismiss={store.exports.dismiss}
          >
            {store.exports.notice.detail === undefined ? null : (
              <span className="break-all">{store.exports.notice.detail}</span>
            )}
          </Alert>
        </div>
      )}
    </>
  );
});
