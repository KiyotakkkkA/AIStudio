import { useEffect, useId, useRef, useState } from "react";
import { observer } from "mobx-react-lite";
import {
  mdiChevronDown,
  mdiClose,
  mdiConsoleLine,
  mdiDatabaseOutline,
  mdiPaperclip,
  mdiSend,
  mdiStop,
  mdiUpload,
} from "@mdi/js";
import { Dropdown, InputCheckBox, Modal } from "@kiyotakkkka/zvs-uikit-lib";
import Button from "../../ui/atoms/buttons/Button";
import IconButton from "../../ui/atoms/buttons/IconButton";
import Icon from "../../ui/atoms/Icon";
import IconDropdownButton from "../../ui/atoms/buttons/IconDropdownButton";
import TextArea from "../../ui/atoms/TextArea";
import SegmentedControl from "../../ui/atoms/SegmentedControl";
import Toggle from "../../ui/atoms/Toggle";
import { RETRIEVAL_MODES, retrievalHint } from "./retrievalModes";
import ChatAccountProviderSetup from "./ChatAccountProviderSetup";
import ChatCommandMenu, { COMMAND_MENU_ID, commandOptionId } from "./ChatCommandMenu";
import ChatModelGate from "./ChatModelGate";
import ComposerSignal from "./ComposerSignal";
import ModelFields, { availableModelOptions } from "./ModelFields";
import ExecPolicyMenu, { type ExecPolicyBinding } from "../execPolicy/ExecPolicyMenu";
import { REMOVE_COMMAND, REMOVE_PLUGIN, commandText } from "./chatCommands";
import PluginMark from "../plugins/PluginMark";
import { accountMark } from "../plugins/signInTypes";
import { pluginChipLabel } from "../plugins/pluginPresentation";
import { GOAL_EMPTY, GOAL_PLACEHOLDER } from "./goalCopy";
import { QUEUE_HINT } from "./queueCopy";
import SelectionQuotes from "./SelectionQuotes";
import { ImageLightbox } from "./ImageAttachments";
import ChatAttachments from "./ChatAttachments";
import { shouldPasteAttachments } from "./attachmentPaste";
import { UPLOAD_FILES, LOADING_FILES } from "./imageCopy";
import type { DocumentSelectionDto, ImageAttachmentDto } from "@zvs/shared";
import type ChatStore from "./ChatStore";
import VoiceMenu, { type VoiceBinding } from "../voice/VoiceMenu";
import { appendDictation } from "../voice/dictation";
import VoiceChatButton from "../voice/VoiceChatButton";
import { voiceAction } from "../voice/VoiceSession";

const MESSAGE_MAX = 100000;
const CHAT_FILE_DROP = "zvs:chat-file-drop";

interface FileDropWebView {
  postMessageWithAdditionalObjects?: (message: string, files: File[]) => void;
  addEventListener(type: "message", listener: (event: MessageEvent<unknown>) => void): void;
  removeEventListener(type: "message", listener: (event: MessageEvent<unknown>) => void): void;
}

function insidePopup(target: HTMLElement, form: HTMLElement): boolean {
  for (
    let node = target.closest<HTMLElement>("[id]");
    node !== null && node !== form;
    node = node.parentElement?.closest<HTMLElement>("[id]") ?? null
  ) {
    if (form.querySelector(`[aria-controls="${CSS.escape(node.id)}"]`)) return true;
  }
  return false;
}

export default observer(function ChatComposer({
  store,
  policy,
  onOpenQuote,
  voice,
}: {
  readonly store: ChatStore;
  readonly onOpenQuote?: (selection: DocumentSelectionDto) => void;
  readonly policy?: ExecPolicyBinding;
  readonly voice?: VoiceBinding;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const hintId = useId();
  const [storesOpen, setStoresOpen] = useState(false);
  const [preview, setPreview] = useState<ImageAttachmentDto | null>(null);
  const wasGenerating = useRef(store.generating);
  const webview = (window as Window & { chrome?: { webview?: FileDropWebView } }).chrome?.webview;

  useEffect(() => {
    if (wasGenerating.current && !store.generating) {
      formRef.current?.querySelector<HTMLTextAreaElement>("textarea")?.focus();
    }
    wasGenerating.current = store.generating;
  }, [store.generating]);
  const owner = store.active?.id;
  useEffect(() => setPreview(null), [owner]);
  useEffect(() => {
    if (!webview?.postMessageWithAdditionalObjects) return;
    const receiveFiles = ({ data }: MessageEvent<unknown>) => {
      if (
        formRef.current &&
        typeof data === "object" &&
        data !== null &&
        "type" in data &&
        data.type === CHAT_FILE_DROP &&
        "paths" in data &&
        Array.isArray(data.paths) &&
        data.paths.length > 0 &&
        data.paths.every((path): path is string => typeof path === "string")
      ) {
        void store.importAttachments(data.paths);
      }
    };
    webview.addEventListener("message", receiveFiles);
    return () => webview.removeEventListener("message", receiveFiles);
  }, [store, webview]);

  return (
    <div className="mx-auto w-full max-w-4xl shrink-0 px-6 pt-0 pb-4">
      {!store.available && !store.loading ? (
        <ChatModelGate store={store} />
      ) : (
        <form
          ref={formRef}
          onDragOver={(event) => {
            if (event.dataTransfer.types.includes("Files")) event.preventDefault();
          }}
          onDrop={(event) => {
            const files = Array.from(event.dataTransfer.files);
            if (files.length === 0) return;
            event.preventDefault();
            webview?.postMessageWithAdditionalObjects?.(CHAT_FILE_DROP, files);
          }}
          onSubmit={(event) => {
            event.preventDefault();
            void store.send();
          }}
          onClick={(event) => {
            const target = event.target as HTMLElement;
            if (target.closest("button, a, input, select, label")) return;
            if (insidePopup(target, event.currentTarget)) return;
            event.currentTarget.querySelector<HTMLTextAreaElement>("textarea")?.focus();
          }}
          className="zvs-composer relative space-y-3 rounded-frame border border-line-strong bg-tile p-3"
        >
          {store.generating && <ComposerSignal />}
          <SelectionQuotes
            onOpen={onOpenQuote}
            selections={store.composer.selections}
            onRemove={store.composer.removeSelection}
          />
          <ChatAttachments
            fullWidth
            images={store.composer.images}
            files={store.composer.files}
            owner={owner}
            load={store.loadImage}
            onOpenImage={setPreview}
            onRemoveImage={store.composer.removeImage}
            onRemoveFile={store.composer.removeFile}
          />
          <ImageLightbox image={preview} load={store.loadImage} close={() => setPreview(null)} />
          <ChatCommandMenu store={store} />
          {(store.attachedStoreIds.length > 0 || store.composer.hasAttachments) && (
            <div className="flex flex-wrap gap-1.5 px-1">
              {store.composer.commands.map((command) => (
                <span
                  key={command}
                  className="inline-flex h-7 items-center gap-1.5 rounded-full bg-accent-soft pr-1.5 pl-2.5 text-caption font-medium text-accent-medium"
                >
                  <Icon path={mdiConsoleLine} size={14} />
                  <span className="font-mono">{commandText(command)}</span>
                  <button
                    type="button"
                    aria-label={`${REMOVE_COMMAND} ${commandText(command)}`}
                    className="flex size-4.5 items-center justify-center rounded-full hover:bg-accent-dark hover:text-on-accent"
                    onClick={() => store.removeCommand(command)}
                  >
                    <Icon path={mdiClose} size={13} />
                  </button>
                </span>
              ))}
              {store.attachedPlugins.map((account) => (
                <span
                  key={account.id}
                  className="inline-flex h-7 items-center gap-1.5 rounded-full bg-main-800 pr-1.5 pl-1 text-caption font-medium text-main-100"
                >
                  <PluginMark
                    kind={account.kind}
                    mark={accountMark(account)}
                    size="xs"
                    className="rounded-full"
                  />
                  <span className="max-w-48 truncate">{pluginChipLabel(account)}</span>
                  <button
                    type="button"
                    aria-label={`${REMOVE_PLUGIN} ${pluginChipLabel(account)}`}
                    className="flex size-4.5 items-center justify-center rounded-full hover:bg-main-600"
                    onClick={() => store.removePlugin(account.id)}
                  >
                    <Icon path={mdiClose} size={13} />
                  </button>
                </span>
              ))}
              {store.stores
                .filter((item) => store.attachedStoreIds.includes(item.id))
                .map((item) => (
                  <span
                    key={item.id}
                    className="inline-flex h-7 items-center gap-1.5 rounded-full bg-accent-soft pr-1.5 pl-2.5 text-caption font-medium text-accent-medium"
                  >
                    <Icon path={mdiDatabaseOutline} size={14} />
                    <span className="max-w-40 truncate">{item.name}</span>
                    <button
                      type="button"
                      aria-label={`Отключить хранилище ${item.name}`}
                      className="flex size-4.5 items-center justify-center rounded-full hover:bg-accent-dark hover:text-on-accent"
                      onClick={() => void store.toggleStore(item.id)}
                    >
                      <Icon path={mdiClose} size={13} />
                    </button>
                  </span>
                ))}
            </div>
          )}
          <div className="px-0.5">
            <TextArea
              aria-label="Сообщение"
              noBorder
              placeholder={store.goalCommand ? GOAL_PLACEHOLDER : "Задайте вопрос…"}
              value={store.composer.text}
              maxLength={MESSAGE_MAX}
              disabled={store.loading}
              aria-invalid={store.goalEmpty || undefined}
              aria-describedby={store.goalEmpty || store.queueing ? hintId : undefined}
              aria-controls={store.commandMatches.length > 0 ? COMMAND_MENU_ID : undefined}
              aria-activedescendant={
                store.commandMatches.length > 0 ? commandOptionId(store.commandIndex) : undefined
              }
              onChange={(event) => store.typeText(event.target.value)}
              onPaste={(event) => {
                if (!event.nativeEvent.isTrusted || !shouldPasteAttachments(event.clipboardData)) {
                  return;
                }
                event.preventDefault();
                void store.importAttachments("clipboard");
              }}
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing) return;
                if (store.commandMatches.length > 0) {
                  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                    event.preventDefault();
                    store.moveCommand(event.key === "ArrowDown" ? 1 : -1);
                    return;
                  }
                  if (event.key === "Tab" || (event.key === "Enter" && !event.shiftKey)) {
                    event.preventDefault();
                    store.completeCommand();
                    return;
                  }
                  if (event.key === "Escape") {
                    event.preventDefault();
                    store.dismissCommands();
                    return;
                  }
                }
                if (
                  event.key === "Backspace" &&
                  store.composer.text.length === 0 &&
                  store.composer.hasAttachments
                ) {
                  event.preventDefault();
                  store.removeLastAttachment();
                  return;
                }
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  void store.send();
                }
              }}
            />
            {store.goalEmpty || store.queueing ? (
              <p
                id={hintId}
                role={store.goalEmpty ? "alert" : undefined}
                className={`m-0 px-1 pt-1 text-caption ${store.goalEmpty ? "text-err" : "text-main-400"}`}
              >
                {store.goalEmpty ? GOAL_EMPTY : QUEUE_HINT}
              </p>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-1">
            <Dropdown menuWidth={300} menuPlacement="top-left">
              <IconDropdownButton
                label="Прикрепить файлы"
                tooltip="top-center"
                path={mdiPaperclip}
              />
              <Dropdown.Menu
                role="menu"
                aria-label="Добавить контекст"
                rounded="rounded-lg"
                className="rounded-card border-line bg-main-900 p-1 shadow-pop"
              >
                <Dropdown.Item
                  role="menuitem"
                  rounded="rounded-lg"
                  className="text-ui text-main-100"
                  disabled={store.importingAttachments || store.generating || store.loading}
                  onClick={() => void store.importAttachments()}
                >
                  <span className="flex items-center gap-2">
                    <Icon path={mdiUpload} size={17} className="text-main-400" />
                    {store.importingAttachments ? LOADING_FILES : UPLOAD_FILES}
                  </span>
                </Dropdown.Item>
                <Dropdown.Item
                  role="menuitem"
                  rounded="rounded-lg"
                  className="text-ui text-main-100"
                  onClick={() => setStoresOpen(true)}
                >
                  <span className="flex items-center gap-2">
                    <Icon path={mdiDatabaseOutline} size={17} className="text-main-400" />
                    Подключить векторное хранилище
                  </span>
                </Dropdown.Item>
              </Dropdown.Menu>
            </Dropdown>
            <ChatAccountProviderSetup store={store} />
            {policy === undefined ? null : <ExecPolicyMenu {...policy} />}
            <span className="flex-1" />
            <Dropdown menuWidth={300} menuPlacement="top-right">
              <Dropdown.Trigger
                title="Провайдер и модель"
                icon={<Icon path={mdiChevronDown} size={15} className="shrink-0 text-main-500" />}
                className="h-8 w-auto max-w-64 min-w-0 gap-1 border-none bg-transparent px-2 text-ui text-main-200 hover:bg-main-700 hover:text-main-50"
              >
                <span className="flex min-w-0 items-center gap-1.5">
                  {store.provider ? (
                    <span className="hidden shrink-0 text-main-500 sm:inline">
                      {store.provider.name}
                    </span>
                  ) : null}
                  <span className="truncate font-medium">
                    {store.model?.displayName || store.model?.externalId || store.modelId}
                  </span>
                </span>
              </Dropdown.Trigger>
              <Dropdown.Menu
                role="menu"
                aria-label="Провайдер и модель"
                rounded=""
                className="space-y-4 rounded-card border-line bg-main-900 p-4 shadow-pop"
              >
                <ModelFields
                  providerTitle="Провайдер"
                  providerLabel="Провайдер чата"
                  providerValue={store.provider?.id ?? ""}
                  providerOptions={[
                    ...store.providers.map((provider) => ({
                      value: provider.id,
                      label: provider.name,
                    })),
                    ...store.accountChoices.map((choice) => ({
                      value: choice.value,
                      label: choice.label,
                    })),
                  ]}
                  providerDisabled={!store.canConfigure || store.connecting}
                  onProviderChange={(id) => {
                    const choice = store.accountChoices.find((item) => item.value === id);
                    if (choice) {
                      void store.connectAccount(choice.accountId);
                      return;
                    }
                    const provider = store.providers.find((item) => item.id === id);
                    if (provider) store.composer.selectProvider(provider);
                  }}
                  modelTitle="Модель"
                  modelLabel="Модель чата"
                  modelValue={store.model?.externalId ?? store.modelId}
                  modelOptions={availableModelOptions(store.provider)}
                  modelDisabled={!store.canConfigure}
                  onModelChange={store.composer.setModel}
                />
              </Dropdown.Menu>
            </Dropdown>
            {voice === undefined ? null : (
              <VoiceMenu
                {...voice}
                disabled={store.loading || store.generating}
                onText={(text) => {
                  if (text.trim().length === 0) return;
                  store.typeText(appendDictation(store.composer.text, text, MESSAGE_MAX));
                  formRef.current?.querySelector<HTMLTextAreaElement>("textarea")?.focus();
                }}
              />
            )}
            {store.generating ? (
              <IconButton
                tone="danger"
                size="md"
                path={mdiStop}
                label={store.stopping ? "Остановка…" : "Стоп"}
                disabled={!store.run || store.stopping}
                onClick={() => void store.stop()}
              />
            ) : voice &&
              voiceAction(
                store.composer.text,
                store.composer.hasAttachments || store.composer.selections.length > 0,
              ) ? (
              <VoiceChatButton binding={voice} disabled={!store.readyForTurn} />
            ) : (
              <IconButton
                type="submit"
                className="zvs-send"
                tone="primary"
                size="md"
                path={mdiSend}
                iconSize={16}
                label="Отправить"
                disabled={!store.canSend}
              />
            )}
          </div>
        </form>
      )}
      <Modal
        open={storesOpen}
        onClose={() => setStoresOpen(false)}
        label="Источники из хранилища"
        className="w-lg max-w-[92vw] overflow-hidden rounded-card border border-line bg-main-900 p-0 shadow-pop"
      >
        <div className="px-5 pt-5">
          <h2 className="text-section font-semibold tracking-[-0.01em] text-main-50">
            Источники из хранилища
          </h2>
          <p className="mt-1 text-ui text-main-500">
            {retrievalHint(store.retrievalMode, store.toolMode)}
          </p>
        </div>
        <div className="mt-4 space-y-2 px-5">
          {store.stores.map((item) => {
            const selected = store.attachedStoreIds.includes(item.id);
            return (
              <label
                key={item.id}
                className={`flex cursor-pointer items-start gap-3 rounded-card border p-4 ${
                  selected
                    ? "border-transparent bg-accent-soft"
                    : "border-transparent bg-main-800 hover:bg-main-700"
                }`}
              >
                <InputCheckBox
                  aria-label={`Выбрать хранилище: ${item.name}`}
                  checked={selected}
                  disabled={!store.canConfigure}
                  onChange={() => void store.toggleStore(item.id)}
                />
                <span className="min-w-0">
                  <span className="block text-ui font-semibold text-main-100">{item.name}</span>
                  <span className="mt-0.5 block text-caption text-main-500">
                    {item.description || "Описание не задано"} · {item.documents} документов
                  </span>
                </span>
              </label>
            );
          })}
          {store.stores.length === 0 && (
            <p className="rounded-card bg-main-800 py-6 text-center text-ui text-main-500">
              Хранилища не подключены.
            </p>
          )}
          <div className="rounded-card bg-main-800 p-4">
            <span className="mb-2 block text-caption font-medium text-main-300">
              Поиск по знаниям
            </span>
            <SegmentedControl
              label="Поиск по знаниям"
              value={store.retrievalMode}
              options={RETRIEVAL_MODES}
              onChange={(mode) => void store.setRetrievalMode(mode)}
            />
          </div>
          <div className="rounded-card bg-main-800 p-4">
            <Toggle
              id="chat-use-relations"
              checked={store.useRelations}
              disabled={!store.canConfigure}
              label="Использовать связи"
              onChange={() => void store.toggleRelations()}
            />
            <p className="mt-1.5 text-caption text-main-500">
              Связанные документы добавляются в контекст после основных источников и помечаются как
              связанные.
            </p>
          </div>
        </div>
        <div className="mt-5 flex justify-end bg-main-850 px-5 py-3">
          <Button tone="secondary" onClick={() => setStoresOpen(false)}>
            Готово
          </Button>
        </div>
      </Modal>
      <p className="mt-2 text-center text-meta text-main-500 [&_kbd]:font-mono">
        Enter — отправить · Shift+Enter — новая строка · / — команды
      </p>
    </div>
  );
});
