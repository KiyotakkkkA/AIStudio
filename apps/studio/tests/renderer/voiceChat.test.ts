import { test, expect, vi } from "vitest";
import { observable, runInAction } from "mobx";
import type ChatStore from "../../src/renderer/features/chat/ChatStore.ts";
import type VoiceStore from "../../src/renderer/features/voice/VoiceStore.ts";
import VoiceSession from "../../src/renderer/features/voice/VoiceSession.ts";
import { Endpoint, phrases, voiceAction } from "../../src/renderer/features/voice/VoiceSession.ts";

test("only an empty composer with no payload opens voice chat", () => {
  expect(voiceAction("  ", false)).toBe(true);
  expect(voiceAction("test", false)).toBe(false);
  expect(voiceAction("", true)).toBe(false);
});
test("an isolated click cannot submit a turn, speech followed by silence can", () => {
  const meter = new Endpoint();
  meter.read(600);
  for (let i = 0; i < 12; i++) expect(meter.read(0)).toBe("listen");
  meter.read(550);
  meter.read(700);
  for (let i = 0; i < 8; i++) expect(meter.read(15)).toBe("listen");
  expect(meter.read(15)).toBe("send");
});
test("silence pauses listening without sending", () => {
  const meter = new Endpoint();
  for (let i = 0; i < 149; i++) meter.read(10);
  expect(meter.read(0)).toBe("timeout");
});

test("a spoken turn waits for playback and switching conversations releases the mic", async () => {
  vi.useFakeTimers();
  const start = vi.fn();
  const speak = vi.fn((text: string) => Promise.resolve(text ? "AA==" : ""));
  const send = vi.fn(() => Promise.resolve(true));
  const cancel = vi.fn(() => Promise.resolve());
  const chat = observable({
    readyForTurn: true,
    voiceScope: 1,
    active: { messages: [] as { id: string; role: string; content: string }[] },
    generating: true,
    loading: false,
    outcome: "ok",
    sendVoice: send,
  });
  const voice = {
    chatReady: true,
    phase: "idle",
    synthesize: speak,
    startRecording: async () => {
      start();
      voice.phase = "recording";
    },
    stopRecording: async () => {
      voice.phase = "idle";
      return "Вопрос";
    },
    recordingLevel: async () => 0,
    cancelRecording: cancel,
  };
  let ended: (() => void) | undefined;
  vi.stubGlobal(
    "AudioContext",
    class {
      currentTime = 0;
      async resume() {}
      async close() {}
      async decodeAudioData() {
        return { getChannelData: () => new Float32Array(1), sampleRate: 22050 };
      }
      createBufferSource() {
        return {
          connect() {},
          start() {},
          set onended(callback: () => void) {
            ended = callback;
          },
        };
      }
    },
  );
  const session = new VoiceSession(voice as unknown as VoiceStore, chat as unknown as ChatStore);
  try {
    await session.start();
    await session.submit();
    expect(send).toHaveBeenCalledWith("Вопрос");
    expect(session.phase).toBe("waiting");
    runInAction(() => {
      chat.active.messages.push({ id: "1", role: "assistant", content: "Ответ." });
      chat.generating = false;
    });
    await vi.advanceTimersByTimeAsync(1);
    expect(speak).toHaveBeenLastCalledWith("Ответ.");
    expect(start).toHaveBeenCalledTimes(1);
    ended?.();
    await vi.advanceTimersByTimeAsync(1);
    expect(start).toHaveBeenCalledTimes(2);
    runInAction(() => {
      chat.voiceScope++;
    });
    expect(session.active).toBe(false);
    expect(cancel).toHaveBeenCalledOnce();
  } finally {
    session.close();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  }
});
test("spoken segments omit code, keep link titles and bound long text", () => {
  expect(phrases("Начало. [Текст](https://example.com) ```secret```")).toEqual([
    "Начало.",
    "Текст",
  ]);
  expect(phrases("я".repeat(900)).map((s) => s.length)).toEqual([400, 400, 100]);
});
