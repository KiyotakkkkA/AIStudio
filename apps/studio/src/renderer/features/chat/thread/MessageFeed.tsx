import { Fragment, useCallback, useState } from "react";
import { observer } from "mobx-react-lite";
import type { DocumentSelectionDto, ImageAttachmentDto } from "@zvs/shared";
import ProcessEventCard from "../../backgroundShells/ProcessEventCard";
import type ChatStore from "../ChatStore";
import { questionSelections } from "../citations";
import CompactionMark from "../CompactionMark";
import AnswerMessage from "./AnswerMessage";
import { answerReplies } from "./feedModel";
import UserMessage from "./UserMessage";

export default observer(function MessageFeed({
  store,
  onOpenQuote,
  onOpenImage,
}: {
  readonly store: ChatStore;
  readonly onOpenQuote: (selection: DocumentSelectionDto) => void;
  readonly onOpenImage: (image: ImageAttachmentDto) => void;
}) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const closeEdit = useCallback(() => setEditingId(null), []);
  const active = store.active;
  if (active === null) return null;
  const { messages, compactions } = active;
  const selections = questionSelections(messages);
  const replies = answerReplies(messages);
  const latest = compactions.at(-1)?.id;
  return messages.map((message) => (
    <Fragment key={message.id}>
      {message.role === "event" ? (
        <div data-message-id={message.id}>
          {message.event !== undefined && <ProcessEventCard event={message.event} />}
        </div>
      ) : message.role === "user" ? (
        <UserMessage
          store={store}
          message={message}
          editing={editingId === message.id}
          onEdit={setEditingId}
          onCloseEdit={closeEdit}
          onOpenQuote={onOpenQuote}
          onOpenImage={onOpenImage}
        />
      ) : (
        <AnswerMessage
          store={store}
          message={message}
          reply={replies.get(message.id)}
          selections={selections.get(message.id)}
        />
      )}
      {compactions
        .filter((compaction) => compaction.boundaryMessageId === message.id)
        .map((compaction) => (
          <CompactionMark
            key={compaction.id}
            compaction={compaction}
            latest={compaction.id === latest}
            disabled={store.generating || store.undoingCompaction}
            onUndo={() => void store.undoCompaction(compaction.id)}
          />
        ))}
    </Fragment>
  ));
});
