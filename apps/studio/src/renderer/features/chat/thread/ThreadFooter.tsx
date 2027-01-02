import { observer } from "mobx-react-lite";
import { mdiLockOutline } from "@mdi/js";
import type { DocumentSelectionDto } from "@zvs/shared";
import Icon from "../../../ui/atoms/Icon";
import { ComposerOrnament } from "../../../ui/holiday/HolidayScene";
import type { ExecPolicyBinding } from "../../execPolicy/ExecPolicyMenu";
import type { VoiceBinding } from "../../voice/VoiceMenu";
import VoiceChat from "../../voice/VoiceChat";
import ChatApprovals from "../ChatApprovals";
import ChatComposer from "../ChatComposer";
import ChatFolderBlock from "../ChatFolderBlock";
import ChatGoalBar from "../ChatGoalBar";
import ChatQueueBar from "../ChatQueueBar";
import type ChatStore from "../ChatStore";
import ChatWorkingFolder from "../ChatWorkingFolder";
import FolderAccessModal from "../FolderAccessModal";

export default observer(function ThreadFooter({
  store,
  policy,
  voice,
  onOpenQuote,
}: {
  readonly store: ChatStore;
  readonly policy?: ExecPolicyBinding;
  readonly voice?: VoiceBinding;
  readonly onOpenQuote: (selection: DocumentSelectionDto) => void;
}) {
  if (voice?.session.active) {
    return (
      <>
        <div className="mx-auto w-full max-w-4xl shrink-0 px-6">
          <ChatApprovals store={store} />
          <ChatGoalBar store={store} />
          <ChatQueueBar store={store} />
        </div>
        <FolderAccessModal store={store} />
        <VoiceChat session={voice.session} store={store} />
      </>
    );
  }
  return store.otherChatRunning ? (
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
        <ComposerOrnament running={store.generating} />
        <div className="mx-auto flex w-[92%] flex-col divide-y divide-line overflow-clip rounded-t-[18px] border border-b-0 border-line bg-main-850">
          <ChatApprovals store={store} />
          <ChatWorkingFolder store={store} />
          <ChatGoalBar store={store} />
          <ChatQueueBar store={store} />
        </div>
      </div>
      <FolderAccessModal store={store} />
      <ChatComposer
        onOpenQuote={onOpenQuote}
        store={store}
        {...(policy === undefined ? {} : { policy })}
        {...(voice === undefined ? {} : { voice })}
      />
    </>
  );
});
