import { useMemo } from "react";
import { observer } from "mobx-react-lite";
import type { ChatToolCallDto } from "@zvs/shared";
import GenerationStatus from "../../../ui/molecules/GenerationStatus";
import FadeIn from "../../../ui/motion/FadeIn";
import type { ExecPolicyBinding } from "../../execPolicy/ExecPolicyMenu";
import { alwaysAllowable } from "../approvalModel";
import { answerArtifacts } from "../artifacts";
import ChatArtifacts from "../ChatArtifacts";
import ChatMessage from "../ChatMessage";
import type ChatStore from "../ChatStore";
import { ToolCallItems, type ToolCallItemsProps } from "../ChatToolCalls";
import { AUTO_COMPACTING, COMPACTING } from "../compactionCopy";
import { toolTitle } from "../toolCallCopy";

type ToolHandlers = Omit<ToolCallItemsProps, "calls">;

function toolHandlers(store: ChatStore, policy: ExecPolicyBinding | undefined): ToolHandlers {
  return {
    approvalFor: store.approvalFor,
    onDecide: (id, approve) => void store.decideApproval(id, approve),
    ...(policy === undefined
      ? {}
      : {
          always: {
            available: (approval) => alwaysAllowable(approval, policy.store.mode),
            allow: (id, scope) => void store.allowAlways(id, scope),
          },
        }),
    onAnswerAccess: (id, answer) => void store.answerAccess(id, answer),
    questionFor: store.questionFor,
    onAnswer: (id, answers) => void store.answerQuestion(id, answers),
    onSkip: (id) => void store.skipQuestion(id),
  };
}

const LiveToolItems = observer(function LiveToolItems({
  store,
  calls,
  handlers,
}: {
  readonly store: ChatStore;
  readonly calls: readonly ChatToolCallDto[];
  readonly handlers: ToolHandlers;
}) {
  return (
    <ToolCallItems
      calls={calls}
      {...handlers}
      subagents={{
        stepsFor: store.subagents.callsFor,
        onStop: (runId) => void store.stopSubagent(runId),
        stopping: store.stoppingSubagents,
      }}
    />
  );
});

export default observer(function LiveAnswer({
  store,
  policy,
}: {
  readonly store: ChatStore;
  readonly policy?: ExecPolicyBinding;
}) {
  const handlers = useMemo(() => toolHandlers(store, policy), [store, policy]);
  const renderToolItems = useMemo(
    () => (calls: readonly ChatToolCallDto[]) => (
      <LiveToolItems store={store} calls={calls} handlers={handlers} />
    ),
    [store, handlers],
  );
  const toolCalls = store.liveToolCalls;
  const artifacts = useMemo(() => answerArtifacts(toolCalls), [toolCalls]);
  if (store.compacting)
    return (
      <FadeIn>
        <div className="flex justify-center">
          <GenerationStatus label={COMPACTING} since={store.runStartedAt} />
        </div>
      </FadeIn>
    );
  if (!store.generating && !store.liveText) return null;
  return (
    <FadeIn key="answer">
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
        artifacts={<ChatArtifacts artifacts={artifacts} actions={store.artifacts} />}
        partial={store.outcome !== "ok"}
        toolCalls={toolCalls}
        renderToolItems={renderToolItems}
      />
    </FadeIn>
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
