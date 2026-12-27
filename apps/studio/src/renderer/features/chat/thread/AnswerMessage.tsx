import { useMemo } from "react";
import { observer } from "mobx-react-lite";
import type { ChatToolCallDto, DocumentSelectionDto, MessageDto } from "@zvs/shared";
import { answerArtifacts } from "../artifacts";
import { BRANCH_IN_NEW_DIALOG, CREATE_BRANCH } from "../branching";
import ChatArtifacts from "../ChatArtifacts";
import ChatMessage from "../ChatMessage";
import type ChatStore from "../ChatStore";
import { ToolCallItems } from "../ChatToolCalls";

const renderToolItems = (calls: readonly ChatToolCallDto[]) => <ToolCallItems calls={calls} />;

export default observer(function AnswerMessage({
  store,
  message,
  reply,
  selections,
}: {
  readonly store: ChatStore;
  readonly message: MessageDto;
  readonly reply: string | undefined;
  readonly selections: readonly DocumentSelectionDto[] | undefined;
}) {
  const artifacts = useMemo(() => answerArtifacts(message.toolCalls), [message.toolCalls]);
  return (
    <div data-message-id={message.id} className="scroll-mt-6">
      <ChatMessage
        messageId={message.id}
        onAnswers={
          store.readyForTurn && !message.partial
            ? (text) => store.sendAnswers(message.id, text)
            : undefined
        }
        reply={reply}
        completedAt={message.createdAt + message.durationMs}
        content={message.content}
        recap={message.recap}
        reasoning={message.reasoning}
        rounds={message.rounds}
        sources={message.sources}
        selections={selections}
        stores={store.stores}
        partial={message.partial}
        toolCalls={message.toolCalls}
        renderToolItems={renderToolItems}
        artifacts={<ChatArtifacts artifacts={artifacts} actions={store.artifacts} />}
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
  );
});
