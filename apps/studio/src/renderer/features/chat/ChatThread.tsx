import { ImageLightbox } from "./ImageAttachments";
import useQuoteNavigation from "./useQuoteNavigation";
import SelectionQuotes from "./SelectionQuotes";
import ChatAttachments from "./ChatAttachments";
import type { MessageDto, ImageAttachmentDto } from "@zvs/shared";
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import { observer } from "mobx-react-lite";
import { Dropdown, ScrollArea } from "@kiyotakkkka/zvs-uikit-lib";
import Button from "../../ui/atoms/buttons/Button";
import {
  mdiChartBoxOutline,
  mdiCheck,
  mdiBookOutline,
  mdiBriefcaseOutline,
  mdiCodeJson,
  mdiSourceBranch,
  mdiConsole,
  mdiExportVariant,
  mdiLanguageMarkdownOutline,
  mdiDatabaseOutline,
  mdiDockLeft,
  mdiFolderOutline,
  mdiLockOutline,
  mdiNoteTextOutline,
  mdiPinOutline,
  mdiTuneVariant,
  mdiWeb,
} from "@mdi/js";
import Chip from "../../ui/atoms/Chip";
import AssistantAvatar from "../../ui/atoms/AssistantAvatar";
import Icon from "../../ui/atoms/Icon";
import IconButton from "../../ui/atoms/buttons/IconButton";
import TextArea from "../../ui/atoms/TextArea";
import ChatMessage from "./ChatMessage";
import ChatFlow from "./ChatFlow";
import CompactionMark from "./CompactionMark";
import GenerationStatus from "../../ui/molecules/GenerationStatus";
import { AUTO_COMPACTING, COMPACTING, COMPACTION_STOPPED } from "./compactionCopy";
import MessageActions from "../../ui/molecules/MessageActions";
import ChatComposer from "./ChatComposer";
import type { ExecPolicyBinding } from "../execPolicy/ExecPolicyMenu";
import type { VoiceBinding } from "../voice/VoiceMenu";
import ChatApprovals from "./ChatApprovals";
import ChatFolderBlock from "./ChatFolderBlock";
import ChatWorkingFolder from "./ChatWorkingFolder";
import ChatGoalBar from "./ChatGoalBar";
import ChatQueueBar from "./ChatQueueBar";
import FolderAccessModal from "./FolderAccessModal";
import { ToolCallItems } from "./ChatToolCalls";
import { questionSelections } from "./citations";
import { answerArtifacts } from "./artifacts";
import ChatArtifacts from "./ChatArtifacts";
import { scrollToMessage, shouldPinToBottom } from "./scroll";
import { commandText } from "./chatCommands";
import type ChatStore from "./ChatStore";
import type { SidePanel } from "./ChatStore";
import { CONTEXT_PANEL, FILES_PANEL, PANEL_GROUP_LABEL } from "./explorer/explorerCopy";
import BackgroundShellsIndicator from "../backgroundShells/BackgroundShellsIndicator";
import { TERMINAL_PANEL } from "../terminal/terminalCopy";
import { BROWSER_PANEL } from "../browser/browserCopy";
import MemoryDropdown from "../memory/MemoryDropdown";
import { AnimatePresence, motion } from "motion/react";
import FadeIn from "../../ui/motion/FadeIn";
import { useFx, useTransition } from "../../ui/motion/fx";
import { toolTitle } from "./toolCallCopy";
import { SHOW_CONVERSATIONS } from "./conversationListCopy";
import Alert from "../../ui/molecules/Alert";
import PanelButton from "./PanelButton";
import { NOTES_PANEL } from "./notes/notesCopy";
import { PROJECT_SETTINGS } from "../projects/projectCopy";
import IconDropdownButton from "../../ui/atoms/buttons/IconDropdownButton";
import { ActionMenu, ActionMenuItem } from "../../ui/molecules/ActionMenu";
import { EXPORT, EXPORT_FORMATS } from "./ConversationExport";
import Skeleton from "../../ui/atoms/Skeleton";
import { LoadingStatus, SkeletonLines } from "../../ui/molecules/LoadingSkeleton";
import PinnedNavigator from "./PinnedNavigator";
import { PINS_PANEL, currentPin, pinPreview } from "./pinnedMessages";
import { BRANCH_IN_NEW_DIALOG, CREATE_BRANCH } from "./branching";
import ProcessEventCard from "../backgroundShells/ProcessEventCard";
import ChatStatsView from "./stats/ChatStatsView";
import { STATS_EXPORT_GROUP, STATS_TOGGLE } from "./stats/chatStatsCopy";
import PluginMark from "../plugins/PluginMark";
import { pluginChipLabel } from "../plugins/pluginPresentation";
import { useStore } from "../../stores/useStore";
import { alwaysAllowable } from "./approvalModel";

const USER_MESSAGE_CLASS =
  "max-w-full rounded-card rounded-br-md bg-main-800 px-4 py-3 text-message leading-relaxed text-main-50 wrap-break-word whitespace-pre-wrap";

const TABS = "Вкладки";

const ThreadScrollArea = motion.create(ScrollArea);

export default observer(function ChatThread({
  store,
  policy,
  voice,
}: {
  readonly store: ChatStore;
  readonly policy?: ExecPolicyBinding;
  readonly voice?: VoiceBinding;
}) {
  const { browserSettings, projects, ui } = useStore();
  const project = store.project;
  const viewport = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);
  const activeId = store.active?.id;
  const openQuote = useQuoteNavigation(store, viewport, pinned);
  const [jump, setJump] = useState(false);
  const answerSelections = questionSelections(store.active?.messages ?? []);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState("");
  const [pinAt, setPinAt] = useState<string | null>(null);
  const pinJump = useRef<{ scrolling: boolean } | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [preview, setPreview] = useState<ImageAttachmentDto | null>(null);
  const statsOpen = store.stats.open;
  const empty = !store.loading && !store.active?.messages.length && !store.generating;
  const { motion: level } = useFx();
  const pop = useTransition("reveal");
  const updateBottomFollowing = (element: HTMLDivElement) => {
    pinned.current =
      !pinJump.current &&
      shouldPinToBottom(element.scrollTop, element.clientHeight, element.scrollHeight);
    setJump(!pinned.current);
  };
  const scrollLatest = () => {
    const element = viewport.current;
    if (element) element.scrollTop = element.scrollHeight;
  };
  useLayoutEffect(() => {
    const top = activeId ? store.readingPositions.get(activeId) : undefined;
    pinned.current = top === undefined;
    setJump(!pinned.current);
    setPreview(null);
    if (top !== undefined && viewport.current) viewport.current.scrollTop = top;
    else scrollLatest();
    return () => {
      pinJump.current = null;
    };
  }, [store, activeId, store.revealed, store.opening]);
  useLayoutEffect(() => {
    if (pinned.current) scrollLatest();
  }, [
    store.liveText,
    store.active?.messages.length,
    store.generating,
    store.liveSources.length,
    store.liveToolCalls,
  ]);
  const pinIds = store.pinnedMessages.map((message) => message.id).join(",");
  const trackPin = () => {
    const element = viewport.current;
    if (!element || pinJump.current) return;
    const top = element.getBoundingClientRect().top;
    const tops = pinIds.split(",").flatMap((id) => {
      const target = element.querySelector(`[data-message-id="${id}"]`);
      return target ? [{ id, top: target.getBoundingClientRect().top - top }] : [];
    });
    setPinAt(currentPin(tops, element.clientHeight / 3));
  };
  useLayoutEffect(trackPin, [pinIds, store.active?.id]);
  const resumePinTracking = () => {
    pinJump.current = null;
    if (viewport.current) updateBottomFollowing(viewport.current);
    trackPin();
  };
  const jumpToPin = async (id: string) => {
    const request = { scrolling: false };
    pinJump.current = request;
    setPinAt(id);
    pinned.current = false;
    const revealed = await store.revealMessage(id);
    if (pinJump.current !== request) return;
    if (!revealed) {
      resumePinTracking();
      return;
    }
    requestAnimationFrame(() => {
      if (pinJump.current !== request) return;
      const element = viewport.current;
      const target = element?.querySelector<HTMLElement>(`[data-message-id="${id}"]`);
      if (!element || !target) {
        resumePinTracking();
        return;
      }
      request.scrolling = scrollToMessage(element, target, level === "full" ? "smooth" : "auto");
      if (!request.scrolling) {
        pinJump.current = null;
        updateBottomFollowing(element);
      }
    });
  };
  const loadOlder = async () => {
    const element = viewport.current;
    if (!element) return;
    const height = element.scrollHeight;
    pinned.current = false;
    if (await store.loadOlder()) {
      requestAnimationFrame(() => {
        if (viewport.current === element) element.scrollTop += element.scrollHeight - height;
      });
    }
  };
  useLayoutEffect(() => {
    if (statsOpen || focusId === null) return;
    const target = viewport.current?.querySelector(`[data-message-id="${focusId}"]`);
    pinned.current = false;
    target?.scrollIntoView({ block: "start" });
    setFocusId(null);
  }, [statsOpen, focusId]);
  const artifactTarget = store.artifactTarget;
  useEffect(() => {
    const element = viewport.current;
    if (!artifactTarget || !element) return;
    const message = Array.from(element.querySelectorAll<HTMLElement>("[data-message-id]")).find(
      (node) => node.dataset.messageId === artifactTarget.messageId,
    );
    const tile =
      Array.from(message?.querySelectorAll<HTMLElement>("[data-artifact-id]") ?? []).find(
        (node) => node.dataset.artifactId === artifactTarget.artifactId,
      ) ?? message;
    if (!tile) return;
    pinned.current = false;
    tile.scrollIntoView({ block: "center", behavior: level === "full" ? "smooth" : "auto" });
    if (level !== "none" && typeof tile.animate === "function")
      tile.animate([{ backgroundColor: "var(--color-accent-soft)", offset: 0 }], {
        duration: 1600,
        easing: "ease-out",
      });
    if (window.matchMedia?.("(max-width: 1100px)").matches) store.closePanel("context");
  }, [artifactTarget, level, store]);
  useEffect(() => {
    if (!content.current || typeof ResizeObserver === "undefined") return;
    const resize = new ResizeObserver(() => {
      if (pinned.current) scrollLatest();
    });
    resize.observe(content.current);
    return () => resize.disconnect();
  }, []);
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
    <section
      aria-label="Лента чата"
      className="@container/thread flex min-h-0 min-w-0 flex-1 flex-col"
    >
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
            active={statsOpen}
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
      {statsOpen ? (
        <ChatStatsView
          store={store}
          onOpenMessage={(id) => {
            store.stats.close();
            setFocusId(id);
          }}
        />
      ) : null}
      <div className={`relative min-h-0 flex-1 flex-col ${statsOpen ? "hidden" : "flex"}`}>
        {empty && !statsOpen && <ChatFlow viewport={viewport} palette={ui.palette} />}
        <ThreadScrollArea
          ref={viewport}
          layoutScroll
          showScrollbar={false}
          onScroll={(event) => {
            updateBottomFollowing(event.currentTarget);
            if (activeId && !store.loading && event.currentTarget.clientHeight > 0) {
              if (pinned.current) store.readingPositions.delete(activeId);
              else store.readingPositions.set(activeId, event.currentTarget.scrollTop);
            }
            trackPin();
          }}
          onScrollEnd={(event) => {
            if (!pinJump.current?.scrolling) return;
            // Keep the selected pin until the reader scrolls again.
            pinJump.current = null;
            updateBottomFollowing(event.currentTarget);
          }}
          className="min-h-0 flex-1 px-6 pt-7 [overflow-anchor:none]"
        >
          <div ref={content} className="mx-auto w-full max-w-4xl space-y-7 pb-6">
            {store.active?.older !== undefined && !store.opening && (
              <div className="flex justify-center">
                <Button disabled={store.loadingOlder} onClick={() => void loadOlder()}>
                  {store.loadingOlder ? "Загрузка…" : "Загрузить предыдущие сообщения"}
                </Button>
              </div>
            )}
            {store.opening && (
              <LoadingStatus label="Загрузка диалога…" className="space-y-7">
                <div className="flex justify-end">
                  <Skeleton rounded="xl" className="h-10 w-[46%]" />
                </div>
                <div className="flex gap-3">
                  <Skeleton rounded="full" className="size-7 flex-none" />
                  <SkeletonLines count={4} className="flex-1 pt-1" />
                </div>
                <div className="flex justify-end">
                  <Skeleton rounded="xl" className="h-10 w-[32%]" />
                </div>
              </LoadingStatus>
            )}
            {empty && (
              <div className="flex flex-col items-center py-20 text-center">
                <AssistantAvatar
                  size={56}
                  className="zvs-greeting mb-4 fx-full:drop-shadow-[0_8px_20px_rgb(180_80_20/0.3)]"
                />
                <h2 className="mb-1.5 text-page font-semibold tracking-[-0.02em] text-main-50">
                  Начните диалог
                </h2>
                <p className="max-w-100 text-ui leading-relaxed text-main-400">
                  Выберите модель и подключите векторные хранилища для поиска по документам.
                </p>
              </div>
            )}
            {store.active?.messages.map((message, index, messages) => (
              <Fragment key={message.id}>
                {message.role === "event" ? (
                  <div key={message.id} data-message-id={message.id}>
                    {message.event !== undefined && <ProcessEventCard event={message.event} />}
                  </div>
                ) : message.role === "user" ? (
                  <div key={message.id} className="group flex w-full flex-col items-end">
                    <SelectionQuotes onOpen={openQuote} selections={message.selections ?? []} />
                    <div className="flex min-w-0 max-w-[78%] flex-col items-end">
                      <ChatAttachments
                        images={message.images ?? []}
                        files={message.files ?? []}
                        owner={message.conversationId}
                        load={store.loadImage}
                        onOpenImage={setPreview}
                      />
                      {editingId === message.id ? (
                        <div className="zvs-solid w-[min(78vw,620px)] space-y-2 rounded-card bg-main-900 p-2.5 shadow-pop">
                          <TextArea
                            aria-label="Редактировать сообщение"
                            value={editingText}
                            onChange={(event) => setEditingText(event.target.value)}
                            autoFocus
                          />
                          <div className="flex justify-end gap-2">
                            <Button onClick={() => setEditingId(null)}>Отмена</Button>
                            <Button
                              tone="primary"
                              disabled={
                                (!editingText.trim() &&
                                  (message.images?.length ?? 0) === 0 &&
                                  (message.files?.length ?? 0) === 0) ||
                                store.generating ||
                                store.otherChatRunning
                              }
                              onClick={() => {
                                void store
                                  .editMessage(message.id, editingText)
                                  .then((edited) => edited && setEditingId(null));
                              }}
                            >
                              Отправить
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <>
                          {message.commands.length > 0 || message.plugins.length > 0 ? (
                            <span className="mb-1 flex flex-wrap justify-end gap-x-2 gap-y-0.5 text-caption text-main-400">
                              {message.commands.map((command) => (
                                <span key={command} className="font-mono">
                                  {commandText(command)}
                                </span>
                              ))}
                              {message.plugins.map((plugin) => (
                                <span
                                  key={plugin.accountId}
                                  className="inline-flex items-center gap-1"
                                >
                                  <PluginMark kind={plugin.kind} size="xs" />
                                  {pluginChipLabel(plugin)}
                                </span>
                              ))}
                            </span>
                          ) : null}
                          {message.content && (
                            <div className={USER_MESSAGE_CLASS}>{message.content}</div>
                          )}
                        </>
                      )}
                      <div className="mt-1 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
                        <MessageActions
                          content={message.content}
                          isUser={message.role === "user"}
                          onEdit={
                            store.otherChatRunning
                              ? undefined
                              : () => {
                                  setEditingId(message.id);
                                  setEditingText(message.content);
                                }
                          }
                          onRefresh={
                            store.otherChatRunning
                              ? undefined
                              : () => void store.refreshMessage(message.id, message.content)
                          }
                          onDelete={() => void store.deleteMessage(message.id)}
                        />
                      </div>
                    </div>
                  </div>
                ) : (
                  <div key={message.id} data-message-id={message.id} className="scroll-mt-6">
                    <ChatMessage
                      messageId={message.id}
                      onAnswers={
                        store.readyForTurn && !message.partial
                          ? (text) => store.sendAnswers(message.id, text)
                          : undefined
                      }
                      reply={nextUserMessage(messages, index)}
                      completedAt={message.createdAt + message.durationMs}
                      content={message.content}
                      recap={message.recap}
                      reasoning={message.reasoning}
                      rounds={message.rounds}
                      sources={message.sources}
                      selections={answerSelections.get(message.id)}
                      stores={store.stores}
                      partial={message.partial}
                      toolCalls={message.toolCalls}
                      renderToolItems={(calls) => <ToolCallItems calls={calls} />}
                      artifacts={
                        <ChatArtifacts
                          artifacts={answerArtifacts(message.toolCalls)}
                          actions={store.artifacts}
                        />
                      }
                      usage={`${message.usageEstimated ? "~" : ""}${message.tokensIn} вход. · ${message.tokensOut} выход. · ${(message.durationMs / 1000).toFixed(1)} с`}
                      pinned={message.pinned}
                      onPin={() => void store.pinMessage(message.id, !message.pinned)}
                      branch={{
                        label: CREATE_BRANCH,
                        newDialogLabel: BRANCH_IN_NEW_DIALOG,
                        disabled: store.generating || store.branching,
                        onNewDialog: () => void store.branchConversation(message.id),
                      }}
                    />
                  </div>
                )}
                {store.active?.compactions
                  .filter((compaction) => compaction.boundaryMessageId === message.id)
                  .map((compaction) => (
                    <CompactionMark
                      key={compaction.id}
                      compaction={compaction}
                      latest={compaction.id === store.active?.compactions.at(-1)?.id}
                      disabled={store.generating || store.undoingCompaction}
                      onUndo={() => void store.undoCompaction(compaction.id)}
                    />
                  ))}
              </Fragment>
            ))}
            {(store.pendingUserText ||
              store.pendingUserImages.length > 0 ||
              store.pendingUserFiles.length > 0) && (
              <div className="flex w-full animate-zvs-rise flex-col items-end">
                <SelectionQuotes onOpen={openQuote} selections={store.pendingUserSelections} />
                <div className="flex min-w-0 max-w-[78%] flex-col items-end">
                  <ChatAttachments
                    images={store.pendingUserImages}
                    files={store.pendingUserFiles}
                    owner={store.active?.id}
                    load={store.loadImage}
                    onOpenImage={setPreview}
                  />
                  {store.pendingUserText && (
                    <div className={USER_MESSAGE_CLASS}>{store.pendingUserText}</div>
                  )}
                </div>
              </div>
            )}
            {store.compacting && (
              <FadeIn>
                <div className="flex justify-center">
                  <GenerationStatus label={COMPACTING} since={store.runStartedAt} />
                </div>
              </FadeIn>
            )}
            {(store.generating || store.liveText) && !store.compacting && (
              <FadeIn>
                <ChatMessage
                  content={store.liveText}
                  reasoning={store.liveReasoning}
                  rounds={store.liveRounds}
                  sources={store.liveSources}
                  selections={store.liveSelections}
                  stores={store.stores}
                  generating={store.generating}
                  status={generationPhase(store)}
                  since={store.runStartedAt}
                  artifacts={
                    <ChatArtifacts
                      artifacts={answerArtifacts(store.liveToolCalls)}
                      actions={store.artifacts}
                    />
                  }
                  partial={store.outcome !== "ok"}
                  toolCalls={store.liveToolCalls}
                  renderToolItems={(calls) => (
                    <ToolCallItems
                      calls={calls}
                      approvalFor={store.approvalFor}
                      onDecide={(id, approve) => void store.decideApproval(id, approve)}
                      {...(policy === undefined
                        ? {}
                        : {
                            always: {
                              available: (approval) => alwaysAllowable(approval, policy.store.mode),
                              allow: (id, scope) => void store.allowAlways(id, scope),
                            },
                          })}
                      onAnswerAccess={(id, answer) => void store.answerAccess(id, answer)}
                      questionFor={store.questionFor}
                      onAnswer={(id, answers) => void store.answerQuestion(id, answers)}
                      onSkip={(id) => void store.skipQuestion(id)}
                      subagents={{
                        stepsFor: store.subagents.callsFor,
                        onStop: (runId) => void store.stopSubagent(runId),
                        stopping: store.stoppingSubagents,
                      }}
                    />
                  )}
                />
              </FadeIn>
            )}
            {store.outcome === "cancelled" && (
              <p
                role="status"
                className="inline-flex rounded-full bg-warn-soft px-3 py-1 text-caption text-warn"
              >
                {store.compactionEnded
                  ? COMPACTION_STOPPED
                  : "Генерация остановлена. Частичный ответ сохранён."}
              </p>
            )}
            {store.error && (
              <FadeIn>
                <Alert
                  title={store.error}
                  action={
                    store.canRetry ? (
                      <Button
                        size="sm"
                        onClick={store.retry}
                        disabled={!store.available || store.loading}
                      >
                        Повторить сообщение
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        onClick={() => void store.mount()}
                        disabled={store.generating || store.loading}
                      >
                        Перезагрузить чат
                      </Button>
                    )
                  }
                />
              </FadeIn>
            )}
          </div>
        </ThreadScrollArea>
        {store.pinsShown && (
          <PinnedNavigator
            items={store.pinnedMessages.map((message) => ({
              id: message.id,
              label: message.content.trim()
                ? pinPreview(message.content)
                : (message.images?.[0]?.name ?? pinPreview(message.content)),
            }))}
            current={pinAt}
            onSelect={(id) => void jumpToPin(id)}
          />
        )}
        <ImageLightbox image={preview} load={store.loadImage} close={() => setPreview(null)} />
      </div>
      <AnimatePresence>
        {jump && !statsOpen && (
          <motion.div
            initial={{ opacity: 0, y: level === "full" ? 10 : 0 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: level === "full" ? 10 : 0 }}
            transition={pop}
            className="pointer-events-none relative z-10 -mt-12 flex justify-center pb-2"
          >
            <span className="pointer-events-auto rounded-control shadow-pop">
              <Button
                onClick={() => {
                  pinned.current = true;
                  setJump(false);
                  scrollLatest();
                }}
              >
                К последнему сообщению ↓
              </Button>
            </span>
          </motion.div>
        )}
      </AnimatePresence>
      {store.otherChatRunning ? (
        <div role="status" className="mx-auto w-full max-w-4xl shrink-0 px-6 pt-3 pb-4">
          <div className="mx-auto flex w-[92%] items-center justify-center gap-2 rounded-2xl border border-line bg-main-850 px-4 py-5 text-center text-ui text-main-300">
            <Icon path={mdiLockOutline} size={16} className="shrink-0" />
            <span>В другом диалоге идёт генерация ответа</span>
          </div>
        </div>
      ) : store.folderUnreachable && !store.generating ? (
        <ChatFolderBlock store={store} />
      ) : (
        <>
          <div className="mx-auto w-full max-w-4xl shrink-0 px-6 pt-3">
            <div className="mx-auto flex w-[92%] flex-col divide-y divide-line overflow-clip rounded-t-[18px] border border-b-0 border-line bg-main-850">
              <ChatApprovals store={store} />
              <ChatWorkingFolder store={store} />
              <ChatGoalBar store={store} />
              <ChatQueueBar store={store} />
            </div>
          </div>
          <FolderAccessModal store={store} />
          <ChatComposer
            onOpenQuote={openQuote}
            store={store}
            {...(policy === undefined ? {} : { policy })}
            {...(voice === undefined ? {} : { voice })}
          />
        </>
      )}
    </section>
  );
});

function generationPhase(store: ChatStore): string {
  if (store.standaloneApprovals.length > 0 || store.folderRequest !== null)
    return "Ожидает подтверждения";
  if (store.liveToolCalls.some((call) => call.status === "awaiting-approval"))
    return "Ожидает подтверждения";
  if (store.questions.length > 0) return "Ожидает ответа";
  if (store.autoCompacting) return AUTO_COMPACTING;
  const running = store.liveToolCalls.find((call) => call.status === "running");
  if (running) return toolTitle(running.key);
  if (store.liveText) return "Генерация ответа";
  if (store.liveReasoning) return "Размышления";
  return "Обработка запроса";
}

function nextUserMessage(messages: readonly MessageDto[], index: number): string | undefined {
  for (const message of messages.slice(index + 1)) {
    if (message.role === "assistant") return undefined;
    if (message.role === "user") return message.content;
  }
  return undefined;
}
