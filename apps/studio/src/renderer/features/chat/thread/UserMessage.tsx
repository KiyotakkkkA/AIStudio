import { useState } from "react";
import { observer } from "mobx-react-lite";
import type { DocumentSelectionDto, ImageAttachmentDto, MessageDto } from "@zvs/shared";
import Button from "../../../ui/atoms/buttons/Button";
import TextArea from "../../../ui/atoms/TextArea";
import MessageActions from "../../../ui/molecules/MessageActions";
import PluginMark from "../../plugins/PluginMark";
import { pluginChipLabel } from "../../plugins/pluginPresentation";
import ChatAttachments from "../ChatAttachments";
import { commandText } from "../chatCommands";
import type ChatStore from "../ChatStore";
import SelectionQuotes from "../SelectionQuotes";
import { USER_MESSAGE_CLASS } from "./userMessageClass";

const MessageEditor = observer(function MessageEditor({
  store,
  message,
  onClose,
}: {
  readonly store: ChatStore;
  readonly message: MessageDto;
  readonly onClose: () => void;
}) {
  const [text, setText] = useState(message.content);
  const empty =
    !text.trim() && (message.images?.length ?? 0) === 0 && (message.files?.length ?? 0) === 0;
  return (
    <div className="zvs-solid w-[min(78vw,620px)] space-y-2 rounded-card bg-main-900 p-2.5 shadow-pop">
      <TextArea
        aria-label="Редактировать сообщение"
        value={text}
        onChange={(event) => setText(event.target.value)}
        autoFocus
      />
      <div className="flex justify-end gap-2">
        <Button onClick={onClose}>Отмена</Button>
        <Button
          tone="primary"
          disabled={empty || store.generating || store.otherChatRunning}
          onClick={() => {
            void store.editMessage(message.id, text).then((edited) => edited && onClose());
          }}
        >
          Отправить
        </Button>
      </div>
    </div>
  );
});

export default observer(function UserMessage({
  store,
  message,
  editing,
  onEdit,
  onCloseEdit,
  onOpenQuote,
  onOpenImage,
}: {
  readonly store: ChatStore;
  readonly message: MessageDto;
  readonly editing: boolean;
  readonly onEdit: (id: string) => void;
  readonly onCloseEdit: () => void;
  readonly onOpenQuote: (selection: DocumentSelectionDto) => void;
  readonly onOpenImage: (image: ImageAttachmentDto) => void;
}) {
  return (
    <div className="group flex w-full flex-col items-end">
      <SelectionQuotes onOpen={onOpenQuote} selections={message.selections ?? []} />
      <div className="flex min-w-0 max-w-[78%] flex-col items-end">
        <ChatAttachments
          images={message.images ?? []}
          files={message.files ?? []}
          owner={message.conversationId}
          load={store.loadImage}
          onOpenImage={onOpenImage}
        />
        {editing ? (
          <MessageEditor store={store} message={message} onClose={onCloseEdit} />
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
                  <span key={plugin.accountId} className="inline-flex items-center gap-1">
                    <PluginMark kind={plugin.kind} size="xs" />
                    {pluginChipLabel(plugin)}
                  </span>
                ))}
              </span>
            ) : null}
            {message.content && <div className={USER_MESSAGE_CLASS}>{message.content}</div>}
          </>
        )}
        <div className="mt-1 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
          <MessageActions
            content={message.content}
            isUser
            onEdit={store.otherChatRunning ? undefined : () => onEdit(message.id)}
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
  );
});
