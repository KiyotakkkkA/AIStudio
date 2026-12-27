import { observer } from "mobx-react-lite";
import { useState, type ReactNode } from "react";
import { Dropdown } from "@kiyotakkkka/zvs-uikit-lib";
import {
  mdiBriefcaseOutline,
  mdiChevronDown,
  mdiChevronRight,
  mdiCogOutline,
  mdiDeleteOutline,
  mdiDotsVertical,
  mdiPlus,
  mdiSquareEditOutline,
} from "@mdi/js";
import type { ConversationDto, ProjectDto } from "@zvs/shared";
import Icon from "../../ui/atoms/Icon";
import IconButton from "../../ui/atoms/buttons/IconButton";
import IconDropdownButton from "../../ui/atoms/buttons/IconDropdownButton";
import {
  ActionMenu,
  ActionMenuItem,
  ActionMenuSeparator,
  MENU_WIDTH,
} from "../../ui/molecules/ActionMenu";
import Alert from "../../ui/molecules/Alert";
import ConfirmModal from "../../ui/molecules/ConfirmModal";
import type ChatStore from "../chat/ChatStore";
import FolderWarning from "../chat/FolderWarning";
import { FOLDER_RECONNECT } from "../chat/workingFolderCopy";
import type ProjectStore from "./ProjectStore";
import {
  NEW_PROJECT,
  PROJECTS,
  PROJECT_ACTIONS,
  PROJECT_DELETE,
  PROJECT_DIALOG,
  PROJECT_NO_DIALOGS,
  PROJECT_SETTINGS,
  deleteProjectBody,
} from "./projectCopy";

export default observer(function ProjectSection({
  projects,
  chat,
  renderRow,
}: {
  readonly projects: ProjectStore;
  readonly chat: ChatStore;
  readonly renderRow: (conversation: ConversationDto) => ReactNode;
}) {
  const [removing, setRemoving] = useState<ProjectDto | null>(null);
  const filtering = chat.query.trim().length > 0;
  const groups = projects.items
    .map((project) => ({
      project,
      rows: chat.visibleConversations.filter(
        (item) => item.projectId === project.id && !item.pinned,
      ),
    }))
    .filter((group) => !filtering || group.rows.length > 0);
  if (filtering && groups.length === 0) return null;
  return (
    <section className="mb-3">
      <header className="flex items-center pt-2 pr-1 pl-3">
        <h2 className="min-w-0 flex-1 text-meta font-medium tracking-wide text-main-400">
          {PROJECTS}
        </h2>
        <IconButton
          label={NEW_PROJECT}
          tooltip="bottom-right"
          path={mdiPlus}
          onClick={projects.openNew}
        />
      </header>
      {projects.error === null ? null : <Alert className="mx-1 my-1">{projects.error}</Alert>}
      {groups.map(({ project, rows }) => {
        const open = filtering || !projects.collapsed.has(project.id);
        const drafting = chat.active === null && chat.projectId === project.id;
        return (
          <div key={project.id}>
            <div
              className={`group mb-0.5 flex h-8.5 items-center rounded-control pr-1 pl-1.5 anim-on:transition-colors anim-on:duration-150 ${
                drafting
                  ? "bg-accent-soft text-main-50"
                  : "text-main-200 hover:bg-main-850 hover:text-main-100"
              }`}
            >
              <button
                type="button"
                aria-expanded={open}
                title={
                  project.folderAccess === "unreachable"
                    ? `${project.name}\n${FOLDER_RECONNECT}`
                    : project.description || project.name
                }
                onClick={() => projects.toggle(project.id)}
                className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 self-stretch text-left"
              >
                <Icon
                  path={open ? mdiChevronDown : mdiChevronRight}
                  size={14}
                  className="flex-none text-main-500"
                />
                <Icon path={mdiBriefcaseOutline} size={15} className="flex-none text-main-400" />
                <span className="truncate text-ui">{project.name}</span>
              </button>
              {project.folderAccess === "unreachable" ? <FolderWarning /> : null}
              <div className="flex flex-none items-center">
                <IconButton
                  label={PROJECT_DIALOG}
                  tooltip="right-center"
                  className="invisible size-6 group-focus-within:visible group-hover:visible"
                  path={mdiSquareEditOutline}
                  disabled={chat.sending}
                  onClick={() => chat.newProjectChat(project.id)}
                />
                <Dropdown menuWidth={MENU_WIDTH} menuPlacement="bottom-right">
                  <IconDropdownButton
                    label={PROJECT_ACTIONS}
                    tooltip="right-center"
                    path={mdiDotsVertical}
                    size="xs"
                    className="invisible group-focus-within:visible group-hover:visible"
                  />
                  <ActionMenu label={PROJECT_ACTIONS}>
                    <ActionMenuItem
                      icon={mdiCogOutline}
                      onClick={() => projects.openSettings(project.id)}
                    >
                      {PROJECT_SETTINGS}
                    </ActionMenuItem>
                    <ActionMenuSeparator />
                    <ActionMenuItem
                      icon={mdiDeleteOutline}
                      danger
                      onClick={() => setRemoving(project)}
                    >
                      {PROJECT_DELETE}
                    </ActionMenuItem>
                  </ActionMenu>
                </Dropdown>
              </div>
            </div>
            {open ? (
              <div className="ml-3 border-l border-line pl-1.5">
                {rows.map(renderRow)}
                {rows.length === 0 ? (
                  <p className="m-0 px-2.5 py-1.5 text-meta text-main-500">{PROJECT_NO_DIALOGS}</p>
                ) : null}
              </div>
            ) : null}
          </div>
        );
      })}
      <ConfirmModal
        open={removing !== null}
        title={PROJECT_DELETE}
        confirmLabel={PROJECT_DELETE}
        content={
          removing === null
            ? null
            : deleteProjectBody(
                removing.name,
                chat.conversations.filter((item) => item.projectId === removing.id).length,
              )
        }
        onCancel={() => setRemoving(null)}
        onConfirm={() => {
          if (removing === null) return;
          setRemoving(null);
          void projects.remove(removing.id);
        }}
      />
    </section>
  );
});
