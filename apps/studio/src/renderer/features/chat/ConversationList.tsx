import { observer } from "mobx-react-lite";
import {
  mdiBriefcaseOutline,
  mdiChatOutline,
  mdiAlertOutline,
  mdiArchiveArrowDownOutline,
  mdiClockOutline,
  mdiClose,
  mdiCodeJson,
  mdiDeleteOutline,
  mdiDockLeft,
  mdiExportVariant,
  mdiFolderOutline,
  mdiLanguageMarkdownOutline,
  mdiPencilOutline,
  mdiPinOffOutline,
  mdiPinOutline,
  mdiSquareEditOutline,
} from "@mdi/js";
import { Floating, Modal, ScrollArea } from "@kiyotakkkka/zvs-uikit-lib";
import { useState } from "react";
import { AnimatePresence, motion, useIsPresent } from "motion/react";
import { useFx, useTransition } from "../../ui/motion/fx";
import Button from "../../ui/atoms/buttons/Button";
import Icon from "../../ui/atoms/Icon";
import IconButton from "../../ui/atoms/buttons/IconButton";
import RowMenu, { type RowMenuEntry } from "../../ui/molecules/RowMenu";
import TextInput from "../../ui/atoms/TextInput";
import { useToast } from "../../ui/molecules/toast";
import ConfirmModal from "../../ui/molecules/ConfirmModal";
import type { ConversationDto } from "@zvs/shared";
import FolderWarning from "./FolderWarning";
import { FOLDER_RECONNECT } from "./workingFolderCopy";
import type ChatStore from "./ChatStore";
import type ProjectStore from "../projects/ProjectStore";
import ProjectSection from "../projects/ProjectSection";
import { LEAVE_PROJECT, MOVE_TO_PROJECT } from "../projects/projectCopy";
import { ARCHIVE_CONVERSATION, ARCHIVE_DONE, ARCHIVE_UNDO } from "./archive/archiveCopy";
import {
  CONVERSATION_ACTIONS,
  CONVERSATION_MENU,
  HIDE_CONVERSATIONS,
  REMOVE_CONVERSATION,
  REMOVE_CONVERSATION_TITLE,
  RENAME_CONVERSATION,
  conversationActionsLabel,
  removeConversationBody,
} from "./conversationListCopy";
import { PINNED_GROUP, PIN_CONVERSATION, UNPIN_CONVERSATION } from "./pinnedMessages";
import { EXPORT, EXPORT_FORMATS } from "./ConversationExport";

const updatedAtFormat = new Intl.DateTimeFormat("ru-RU", {
  dateStyle: "medium",
  timeStyle: "short",
});

export default observer(function ConversationList({
  store,
  projects,
}: {
  readonly store: ChatStore;
  readonly projects: ProjectStore;
}) {
  const notify = useToast();
  const [renameTarget, setRenameTarget] = useState<ConversationDto | null>(null);
  const [renameTitle, setRenameTitle] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<ConversationDto | null>(null);
  const { motion: level } = useFx();
  const isPresent = useIsPresent();
  const settle = useTransition("layout");
  const reveal = useTransition("reveal");
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const week = new Date(today);
  week.setDate(week.getDate() - ((week.getDay() + 6) % 7));
  const unpinned = store.visibleConversations.filter(
    (item) => !item.pinned && projects.find(item.projectId ?? null) === null,
  );
  const groups = [
    { name: PINNED_GROUP, rows: store.visibleConversations.filter((item) => item.pinned) },
    { name: "Сегодня", rows: unpinned.filter((item) => item.updatedAt >= +today) },
    {
      name: "Ранее на этой неделе",
      rows: unpinned.filter((item) => item.updatedAt < +today && item.updatedAt >= +week),
    },
    { name: "Ранее", rows: unpinned.filter((item) => item.updatedAt < +week) },
  ];
  const pin = (conversation: ConversationDto) =>
    void store.pinConversation(conversation.id, !conversation.pinned).then((ok) => {
      if (ok)
        notify({
          group: "pin:" + conversation.id,
          message: conversation.pinned ? "Диалог откреплён" : "Диалог закреплён",
          detail: conversation.title,
          action: {
            label: "Отменить",
            run: () => {
              if (
                store.conversations.some(
                  (item) => item.id === conversation.id && item.pinned !== conversation.pinned,
                )
              )
                void store.pinConversation(conversation.id, conversation.pinned);
            },
          },
        });
    });
  const archive = (conversation: ConversationDto) =>
    void store.archiveConversation(conversation.id, true).then((ok) => {
      if (ok)
        notify({
          group: "archive:" + conversation.id,
          message: ARCHIVE_DONE,
          detail: conversation.title,
          action: {
            label: ARCHIVE_UNDO,
            run: () => {
              if (store.conversations.some((item) => item.id === conversation.id && item.archived))
                void store.archiveConversation(conversation.id, false);
            },
          },
        });
    });
  const entries = (conversation: ConversationDto): RowMenuEntry[] => {
    const targets = [
      ...projects.items.filter((project) => project.id !== conversation.projectId),
      ...(conversation.projectId === undefined ? [] : [{ id: null, name: LEAVE_PROJECT }]),
    ];
    return [
      {
        key: "rename",
        icon: mdiPencilOutline,
        label: RENAME_CONVERSATION,
        run: () => {
          setRenameTarget(conversation);
          setRenameTitle(conversation.title);
        },
      },
      { key: "after-rename", separator: true },
      {
        key: "pin",
        icon: conversation.pinned ? mdiPinOffOutline : mdiPinOutline,
        label: conversation.pinned ? UNPIN_CONVERSATION : PIN_CONVERSATION,
        run: () => pin(conversation),
      },
      ...(targets.length === 0
        ? []
        : [
            {
              key: "project",
              icon: mdiBriefcaseOutline,
              label: MOVE_TO_PROJECT,
              items: targets.map((target) => ({
                key: target.id ?? "none",
                icon: target.id === null ? mdiClose : mdiBriefcaseOutline,
                label: target.name,
                run: () => void store.moveToProject(conversation.id, target.id),
              })),
            },
          ]),
      {
        key: "export",
        icon: mdiExportVariant,
        label: EXPORT,
        disabled: store.exports.busy,
        items: EXPORT_FORMATS.map((option) => ({
          key: option.format,
          icon: option.format === "json" ? mdiCodeJson : mdiLanguageMarkdownOutline,
          label: option.label,
          run: () => void store.exports.export(conversation.id, option.format),
        })),
      },
      {
        key: "archive",
        icon: mdiArchiveArrowDownOutline,
        label: ARCHIVE_CONVERSATION,
        disabled: store.isRunning(conversation.id),
        run: () => archive(conversation),
      },
      { key: "before-remove", separator: true },
      {
        key: "remove",
        icon: mdiDeleteOutline,
        label: REMOVE_CONVERSATION,
        danger: true,
        run: () => setDeleteTarget(conversation),
      },
    ];
  };
  const row = (conversation: ConversationDto) => {
    return (
      <motion.div
        onClick={() => void store.select(conversation.id)}
        key={conversation.id}
        layout={level === "full" ? "position" : false}
        initial={{ opacity: 0, height: 0 }}
        animate={{ opacity: 1, height: "auto" }}
        exit={{ opacity: 0, height: 0 }}
        transition={settle}
        className="overflow-hidden"
      >
        <RowMenu
          label={CONVERSATION_MENU}
          tooltip={CONVERSATION_ACTIONS}
          buttonLabel={conversationActionsLabel(conversation.title)}
          entries={entries(conversation)}
          className={`group relative mb-0.5 flex h-8.5 w-full cursor-pointer items-center rounded-control pr-1 pl-2.5 anim-on:transition-colors anim-on:duration-150 ${
            store.active?.id === conversation.id
              ? "bg-accent-soft text-main-50"
              : "text-main-300 hover:bg-main-850 hover:text-main-100"
          }`}
        >
          <Floating
            anchor="right-center"
            fixOnClick={false}
            className="min-w-0 flex-1 self-stretch"
          >
            <Floating.Trigger className="w-full min-w-0 items-center gap-2.5 text-left">
              <span
                aria-hidden="true"
                className="zvs-thread-mark"
                data-active={store.active?.id === conversation.id}
                data-running={store.isRunning(conversation.id)}
              />
              <span className="truncate text-ui">{conversation.title}</span>
            </Floating.Trigger>
            <Floating.Content className="w-72 translate-x-6 rounded-xl border border-line/60 bg-main-900 p-0 text-left shadow-md shadow-black/10">
              <p className="line-clamp-3 mx-3.5 my-2.5 text-ui/4.5 font-medium wrap-anywhere text-main-100">
                {conversation.title}
              </p>
              <div className="flex flex-col gap-2 border-t border-line/50 px-3.5 py-2.5 text-meta/4 text-main-400">
                <div className="flex items-center gap-2">
                  <Icon path={mdiClockOutline} size={14} />
                  <span>{updatedAtFormat.format(conversation.updatedAt)}</span>
                </div>
                {conversation.workingFolder && (
                  <div className="flex items-start gap-2">
                    <Icon path={mdiFolderOutline} size={14} className="shrink-0" />
                    <span className="min-w-0 wrap-anywhere">{conversation.workingFolder}</span>
                  </div>
                )}
                {conversation.workingFolderAccess === "unreachable" && (
                  <div className="flex items-start gap-2 text-warn">
                    <Icon path={mdiAlertOutline} size={14} className="shrink-0" />
                    <span className="min-w-0">{FOLDER_RECONNECT}</span>
                  </div>
                )}
              </div>
            </Floating.Content>
          </Floating>
          {conversation.workingFolderAccess === "unreachable" ? <FolderWarning /> : null}
        </RowMenu>
      </motion.div>
    );
  };
  return (
    <motion.aside
      aria-label="Диалоги"
      initial={level === "none" ? false : { x: "-100%", opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      exit={level === "none" ? { x: 0, opacity: 1 } : { x: "-100%", opacity: 0 }}
      transition={reveal}
      className={
        isPresent
          ? "col-start-1 row-start-1 flex h-full min-h-0 w-full flex-col bg-window-sidebar"
          : "absolute inset-y-0 left-0 z-10 flex w-66 flex-col bg-main-800 shadow-pop max-[850px]:w-50"
      }
    >
      <div className="flex h-14 shrink-0 items-center gap-2.5 pr-2.5 pl-4">
        <span className="flex size-7 flex-none items-center justify-center text-main-300">
          <Icon path={mdiChatOutline} size={15} />
        </span>
        <h1 className="min-w-0 flex-1 truncate text-section font-semibold tracking-[-0.025em] text-main-50">
          Чат
        </h1>
        <IconButton
          label="Новый чат"
          tooltip="bottom-center"
          path={mdiSquareEditOutline}
          iconSize={17}
          disabled={store.sending}
          onClick={store.newChat}
        />
        <IconButton
          label={HIDE_CONVERSATIONS}
          tooltip="bottom-center"
          path={mdiDockLeft}
          iconSize={17}
          onClick={store.toggleList}
        />
      </div>
      <div className="shrink-0 px-3 pb-2">
        <TextInput
          preset="search"
          aria-label=""
          placeholder="Поиск по диалогам"
          value={store.query}
          onChange={(event) => store.setQuery(event.target.value)}
        />
      </div>
      <ScrollArea className="min-h-0 flex-1 px-2 pt-1 pb-3">
        <ProjectSection projects={projects} chat={store} renderRow={row} />
        {groups.map(
          (group) =>
            group.rows.length > 0 && (
              <section key={group.name} className="mb-3">
                <h2 className="px-3 pt-3 pb-1 text-meta font-medium tracking-wide text-main-400">
                  {group.name}
                </h2>
                <AnimatePresence initial={false}>{group.rows.map(row)}</AnimatePresence>
              </section>
            ),
        )}
        {!store.loading && !store.searching && store.visibleConversations.length === 0 && (
          <p className="px-2.5 py-3 text-caption text-main-500">
            {store.query ? "Подходящих диалогов нет." : "Диалогов пока нет."}
          </p>
        )}
      </ScrollArea>
      <Modal
        open={renameTarget !== null}
        onClose={() => setRenameTarget(null)}
        label="Переименовать диалог"
        className="w-110 max-w-[92vw] overflow-hidden rounded-card border border-line bg-main-900 p-0 shadow-pop"
      >
        <div className="px-5 pt-5">
          <h2 className="text-section font-semibold tracking-[-0.01em] text-main-50">
            Переименовать диалог
          </h2>
        </div>
        <div className="mt-3 px-5">
          <TextInput
            aria-label="Название диалога"
            value={renameTitle}
            autoFocus
            onChange={(event) => setRenameTitle(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Enter" || !renameTarget) return;
              event.preventDefault();
              void store
                .saveConversationTitle(renameTarget.id, renameTitle)
                .then(() => setRenameTarget(null));
            }}
          />
        </div>
        <div className="mt-5 flex justify-end gap-2 bg-main-850 px-5 py-3">
          <Button tone="secondary" onClick={() => setRenameTarget(null)}>
            Отмена
          </Button>
          <Button
            tone="primary"
            disabled={!renameTitle.trim() || store.generating}
            onClick={() => {
              if (!renameTarget) return;
              void store
                .saveConversationTitle(renameTarget.id, renameTitle)
                .then(() => setRenameTarget(null));
            }}
          >
            Сохранить
          </Button>
        </div>
      </Modal>
      <ConfirmModal
        open={deleteTarget !== null}
        title={REMOVE_CONVERSATION_TITLE}
        content={deleteTarget === null ? null : removeConversationBody(deleteTarget.title)}
        confirmLabel={REMOVE_CONVERSATION}
        cancelLabel="Отмена"
        tone="danger"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (!deleteTarget) return;
          void store.removeConversation(deleteTarget.id).then(() => setDeleteTarget(null));
        }}
      />
    </motion.aside>
  );
});
