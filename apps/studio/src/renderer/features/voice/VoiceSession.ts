import { makeAutoObservable, reaction, runInAction } from "mobx";
import type ChatStore from "../chat/ChatStore";
import type VoiceStore from "./VoiceStore";
import { VOICE_NOTHING_HEARD, VOICE_RECOGNITION_FAILED } from "./voiceCopy";

export type TalkPhase =
  "off" | "preparing" | "listening" | "recognizing" | "waiting" | "speaking" | "paused";

export function voiceAction(text: string, hasPayload: boolean) {
  return text.trim() === "" && !hasPayload;
}

// Ignore isolated clicks and allow natural pauses within an utterance.
export class Endpoint {
  private speech = 0;
  private quiet = 0;
  private elapsed = 0;
  private noise = 50;
  read(level: number) {
    this.elapsed++;
    if (level > Math.max(180, this.noise * 3)) {
      this.speech++;
      this.quiet = 0;
    } else {
      if (!this.speech) this.noise = 0.9 * this.noise + 0.1 * level;
      if (++this.quiet >= 3 && this.speech < 2) this.speech = 0;
    }
    if (this.speech >= 2 && (this.quiet >= 9 || this.elapsed >= 600)) return "send";
    return this.speech < 2 && this.elapsed >= 150 ? "timeout" : "listen";
  }
}

export function phrases(text: string) {
  const plain = text
    .replace(/```[\s\S]*?```/gu, " ")
    .replace(/\[([^\]]+)\]\([^)]+\)/gu, "$1")
    .replace(/https?:\/\/\S+|[*_`#>]/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();
  const result: string[] = [];
  let rest = plain;
  while (rest) {
    const part = rest.slice(0, 400);
    const stop = part.search(/[.!?…](?=\s|$)/u);
    const boundary =
      stop >= 0 ? stop + 1 : rest.length <= 400 ? rest.length : part.lastIndexOf(" ");
    const end = boundary > 0 ? boundary : 400;
    const chunk = rest.slice(0, end).trim();
    if (/[\p{L}\p{N}]/u.test(chunk)) result.push(chunk);
    rest = rest.slice(end).trim();
  }
  return result;
}

export default class VoiceSession {
  phase: TalkPhase = "off";
  level = 0;
  issue: string | null = null;
  private epoch = 0;
  private audio: AudioContext | null = null;
  private source: AudioBufferSourceNode | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private unwatch: (() => void) | undefined;
  private scopeWatch: (() => void) | undefined;
  constructor(
    private readonly voice: VoiceStore,
    private readonly chat: ChatStore,
  ) {
    makeAutoObservable<
      VoiceSession,
      "epoch" | "timer" | "source" | "audio" | "unwatch" | "scopeWatch" | "voice" | "chat"
    >(
      this,
      {
        epoch: false,
        timer: false,
        source: false,
        audio: false,
        unwatch: false,
        scopeWatch: false,
        voice: false,
        chat: false,
      },
      { autoBind: true },
    );
  }
  get active() {
    return this.phase !== "off";
  }
  private current(id: number) {
    return id === this.epoch && this.active;
  }
  async start() {
    if (
      this.active ||
      !this.chat.readyForTurn ||
      !this.voice.chatReady ||
      this.voice.phase !== "idle"
    )
      return;
    this.phase = "preparing";
    this.issue = null;
    const id = ++this.epoch;
    this.scopeWatch = reaction(() => this.chat.voiceScope, this.close);
    try {
      this.audio = new AudioContext();
      await this.audio.resume();
      if (!this.current(id)) return;
      await this.voice.synthesize("");
      if (this.current(id)) await this.listen();
    } catch {
      if (this.current(id))
        this.pause("Не удалось подготовить голос. Проверьте голосовой пакет и uv.");
    }
  }
  async listen() {
    if (!this.active || !this.chat.readyForTurn) return;
    const id = ++this.epoch;
    this.issue = null;
    this.phase = "preparing";
    await this.voice.startRecording();
    if (!this.current(id)) {
      await this.voice.cancelRecording();
      return;
    }
    if (this.voice.phase !== "recording") {
      this.pause(this.voice.recordError ?? VOICE_RECOGNITION_FAILED);
      return;
    }
    runInAction(() => {
      this.phase = "listening";
    });
    void this.sample(id, new Endpoint());
  }
  private async sample(id: number, endpoint: Endpoint) {
    try {
      const level = await this.voice.recordingLevel();
      if (!this.current(id) || this.phase !== "listening") return;
      runInAction(() => {
        this.level = Math.min(1, level / 2500);
      });
      const action = endpoint.read(level);
      if (action === "send") {
        void this.submit();
        return;
      }
      if (action === "timeout") {
        this.pause(VOICE_NOTHING_HEARD);
        return;
      }
      this.timer = setTimeout(() => void this.sample(id, endpoint), 100);
    } catch {
      if (this.current(id) && this.phase === "listening") this.pause(VOICE_RECOGNITION_FAILED);
    }
  }
  async submit() {
    if (this.phase !== "listening") return;
    clearTimeout(this.timer);
    const id = this.epoch;
    this.phase = "recognizing";
    this.level = 0;
    const text = await this.voice.stopRecording();
    if (!this.current(id)) return;
    if (!text.trim()) {
      this.pause(this.voice.recordError ?? VOICE_NOTHING_HEARD);
      return;
    }
    const previous = this.chat.active?.messages.findLast(
      (message) => message.role === "assistant",
    )?.id;
    runInAction(() => {
      this.phase = "waiting";
    });
    const sent = await this.chat.sendVoice(text);
    if (!this.current(id)) return;
    if (!sent) {
      this.pause(this.chat.error ?? "Не удалось отправить сообщение.");
      return;
    }
    const finished = () => {
      if (this.chat.generating || this.chat.loading) return;
      this.unwatch?.();
      const last = this.chat.active?.messages.findLast((m) => m.role === "assistant");
      if (this.chat.outcome !== "ok" || !last || last.id === previous) {
        this.pause(this.chat.error ?? "Ответ не получен.");
        return;
      }
      void this.read(id, last.content);
    };
    this.unwatch = reaction(() => [this.chat.generating, this.chat.loading], finished);
    finished();
  }
  private async read(id: number, answer: string) {
    this.phase = "speaking";
    try {
      for (const sentence of phrases(answer)) {
        const wav = await this.voice.synthesize(sentence);
        if (!this.current(id) || !this.audio) return;
        const data = Uint8Array.from(atob(wav), (c) => c.charCodeAt(0));
        const buffer = await this.audio.decodeAudioData(data.buffer);
        if (!this.current(id)) return;
        const source = this.audio.createBufferSource();
        source.buffer = buffer;
        source.connect(this.audio.destination);
        this.source = source;
        const samples = buffer.getChannelData(0);
        const start = this.audio.currentTime;
        const meter = () => {
          if (this.source !== source || !this.audio) return;
          const offset = Math.floor((this.audio.currentTime - start) * buffer.sampleRate);
          const frame = samples.subarray(offset, offset + 512);
          const rms = Math.sqrt(frame.reduce((n, s) => n + s * s, 0) / Math.max(frame.length, 1));
          runInAction(() => {
            this.level = Math.min(1, rms * 7);
          });
          this.timer = setTimeout(meter, 50);
        };
        await new Promise<void>((resolve) => {
          source.onended = () => resolve();
          source.start();
          meter();
        });
        if (!this.current(id)) return;
        this.source = null;
        clearTimeout(this.timer);
        runInAction(() => {
          this.level = 0;
        });
      }
      if (this.current(id)) await this.listen();
    } catch {
      if (this.current(id)) this.pause("Не удалось озвучить ответ.");
    }
  }
  pause(issue: string | null = null) {
    ++this.epoch;
    this.unwatch?.();
    clearTimeout(this.timer);
    this.source?.stop();
    this.source = null;
    this.issue = issue;
    this.level = 0;
    this.phase = "paused";
    void this.voice.cancelRecording();
  }
  close() {
    if (!this.active) return;
    this.scopeWatch?.();
    this.pause();
    this.phase = "off";
    void this.audio?.close();
    this.audio = null;
  }
}
