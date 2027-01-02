import { useEffect, useMemo } from "react";
import { observer } from "mobx-react-lite";
import { AnimatePresence } from "motion/react";
import { useStore } from "../../stores/useStore";
import PanelWorkspace from "./PanelWorkspace";
import ConversationList from "./ConversationList";
import ChatThread from "./ChatThread";
import ExplorerFileView from "./explorer/ExplorerFileView";
import NoteView from "./notes/NoteView";
import ProjectSettingsModal from "../projects/ProjectSettingsModal";
import ViewerDock from "../../viewer/ViewerDock";
import { THREAD_MIN_WIDTH } from "../../viewer/viewerModel";
import { JUDGE_ROW } from "../execPolicy/execPolicyCopy";
import { VOICE_DEVICE_ROW } from "../voice/voiceCopy";
import VoiceSession from "../voice/VoiceSession";

export default observer(function ChatWorkspace() {
  const { chat, projects, viewer, execPolicy, ui, voice } = useStore();
  useEffect(() => {
    void projects.load();
    const refresh = (): void => {
      void projects.load();
      void chat.refreshFolders();
    };
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [chat, projects]);
  useEffect(() => {
    void chat.mount();
    return chat.unmount;
  }, [chat]);
  useEffect(() => {
    void execPolicy.load();
    const refresh = (): void => void execPolicy.refresh();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [execPolicy]);
  const activeId = chat.active?.id ?? null;
  useEffect(() => {
    void chat.terminal.show(activeId);
    void chat.backgroundShells.show(activeId);
  }, [chat, activeId]);
  const policyBinding = useMemo(
    () => ({ store: execPolicy, setup: () => ui.revealPreference("general", JUDGE_ROW.key) }),
    [execPolicy, ui],
  );
  const voiceBinding = useMemo(
    () => ({
      store: voice,
      session: new VoiceSession(voice, chat),
      setup: () => ui.revealPreference("voice", VOICE_DEVICE_ROW.key),
    }),
    [voice, ui, chat],
  );
  useEffect(() => voiceBinding.session.close, [voiceBinding]);
  const file = chat.isPanelShown("files") && chat.explorer.openPath !== null;
  const note = chat.isPanelShown("notes") && chat.notes.viewOpen;
  return (
    <div
      className="chat-workspace-grid relative min-h-0 min-w-0 flex-1 overflow-hidden"
      data-list-open={chat.listOpen ? "true" : "false"}
    >
      <AnimatePresence initial={false}>
        {chat.listOpen ? (
          <ConversationList key="conversation-list" store={chat} projects={projects} />
        ) : null}
      </AnimatePresence>
      <PanelWorkspace>
        <div
          className="flex min-h-0 flex-1"
          style={{ minWidth: `min(50%, ${String(THREAD_MIN_WIDTH)}px)` }}
        >
          <ChatThread store={chat} policy={policyBinding} voice={voiceBinding} />
        </div>
        {viewer.isOpen ? (
          <ViewerDock />
        ) : file && (!note || chat.previewPanel === "files") ? (
          <ExplorerFileView explorer={chat.explorer} />
        ) : note ? (
          <NoteView notes={chat.notes} />
        ) : null}
      </PanelWorkspace>
      <ProjectSettingsModal />
    </div>
  );
});
