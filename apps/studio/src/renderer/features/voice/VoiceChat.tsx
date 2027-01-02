import { useEffect } from "react";
import { observer } from "mobx-react-lite";
import { mdiMicrophone, mdiPause, mdiSend, mdiStop, mdiClose } from "@mdi/js";
import IconButton from "../../ui/atoms/buttons/IconButton";
import type ChatStore from "../chat/ChatStore";
import VoiceSphere from "./VoiceSphere";
import type VoiceSession from "./VoiceSession";
import { VOICE_CHAT, VOICE_RECOGNIZING } from "./voiceCopy";

const status = {
  off: "",
  preparing: "Подготовка голоса…",
  listening: "Говорите",
  recognizing: VOICE_RECOGNIZING,
  waiting: "Обработка запроса…",
  speaking: "Озвучивание ответа",
  paused: "Пауза",
};

export default observer(function VoiceChat({
  session,
  store,
}: {
  readonly session: VoiceSession;
  readonly store: ChatStore;
}) {
  useEffect(() => {
    const exit = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) session.close();
    };
    window.addEventListener("keydown", exit);
    return () => window.removeEventListener("keydown", exit);
  }, [session]);
  return (
    <section aria-label={VOICE_CHAT} className="mx-auto w-full max-w-4xl shrink-0 px-6 pt-2 pb-4">
      <div className="flex items-center gap-3 rounded-[18px] border border-line bg-main-850 px-4 py-2">
        {store.generating || store.loading || store.active?.messages.length ? (
          <div className="h-16 shrink-0">
            <VoiceSphere session={session} />
          </div>
        ) : null}
        <div className="min-w-0 flex-1">
          <div className="text-caption text-main-400">{VOICE_CHAT}</div>
          <div role="status" className="text-ui font-medium text-main-100">
            {session.issue ?? status[session.phase]}
          </div>
        </div>
        <VoiceControls session={session} store={store} />
      </div>
    </section>
  );
});

const VoiceControls = observer(function VoiceControls({
  session,
  store,
}: {
  readonly session: VoiceSession;
  readonly store: ChatStore;
}) {
  const listening = session.phase === "listening";
  const paused = session.phase === "paused";
  return (
    <div className="flex shrink-0 items-center justify-center gap-2">
      {store.generating ? (
        <IconButton
          size="md"
          label="Остановить ответ"
          path={mdiStop}
          tone="danger"
          disabled={!store.run || store.stopping}
          onClick={() => void store.stop()}
        />
      ) : (
        <>
          <IconButton
            size="md"
            label={paused ? "Продолжить запись" : "Приостановить"}
            path={paused ? mdiMicrophone : mdiPause}
            disabled={!paused && !listening && session.phase !== "speaking"}
            onClick={() => {
              if (paused) void session.listen();
              else session.pause();
            }}
          />
          {listening && (
            <IconButton
              size="md"
              tone="primary"
              path={mdiSend}
              label="Отправить запись"
              onClick={() => void session.submit()}
            />
          )}
        </>
      )}
      <IconButton
        size="md"
        tone="danger"
        path={mdiClose}
        label="Завершить голосовой чат"
        onClick={session.close}
      />
    </div>
  );
});
