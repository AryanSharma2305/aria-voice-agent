// Runs one call in the browser: listens to the microphone, sends each thing the
// customer says to the server, and plays Aria's reply.
import type { MicVAD } from "@ricky0123/vad-web";
import { Player } from "@/lib/client/player";
import { toWav } from "@/lib/client/wav";
import type { Settings } from "@/lib/settings";
import type { Handoff, TurnEvent } from "@/lib/types";

export type Status = "idle" | "connecting" | "listening" | "thinking" | "speaking" | "ending";

export type Line = {
  id: number;
  role: "customer" | "aria" | "tool";
  text: string;
  at: number;
  ms?: number; // Aria's response time
  ok?: boolean; // for tool lines
  interrupted?: boolean;
};

export type CallView = {
  status: Status;
  label: string;
  lines: Line[];
  handoff: Handoff | null;
  error: string | null;
  micOn: boolean;
};

export const IDLE: CallView = { status: "idle", label: "", lines: [], handoff: null, error: null, micOn: false };

// Tuning. These numbers decide how the call feels.
const PAUSE_MS = 500; // silence that means "I have finished talking"
const EARLY_MS = 200; // after this much silence, start transcribing just in case
const SILENCE_MS = 10_000; // quiet time before Aria checks in, then before she hangs up
const NO_REPLY_MS = 20_000; // give up on the server after this
const LISTENING = { positiveSpeechThreshold: 0.5, negativeSpeechThreshold: 0.35, minSpeechMs: 160 };
// Harder to trigger while Aria talks, so background noise does not cut her off.
const INTERRUPTING = { positiveSpeechThreshold: 0.75, negativeSpeechThreshold: 0.5, minSpeechMs: 320 };

type Callbacks = {
  onChange: (view: CallView) => void;
  onOrdersChanged: () => void;
  onEnded: (callId: string) => void;
};

async function readError(response: Response): Promise<string> {
  const body = await response.json().catch(() => null);
  return body?.error ?? `The server had a problem (${response.status}). Please try again.`;
}

export class CallSession {
  private view: CallView = { ...IDLE, status: "connecting" };
  private player = new Player();
  private vad: MicVAD | null = null;
  private mic: MediaStream | null = null;
  private callId = "";
  private nextLineId = 1;

  private request: AbortController | null = null; // the reply now being received
  private replying = false; // true until the current reply is received AND played
  private replyLine = 0; // the transcript line of the current reply, 0 if none yet
  private customerSpeaking = false;
  private hearing: Promise<void> = Promise.resolve(); // turns speech into text in order
  private waitingForText = 0;
  private frames: Float32Array[] = []; // microphone sound, kept for early transcription
  private inSpeech = false;
  private quietMs = 0;
  private early: Promise<string> | null = null; // text requested before the pause was over
  private silenceTimer = 0;
  private checkedIn = false;
  private over = false;
  private latencies: Record<string, number> = {};

  constructor(
    public settings: Settings, // the control panel replaces this during the call
    private callbacks: Callbacks,
  ) {}

  private update(patch: Partial<CallView>) {
    this.view = { ...this.view, ...patch };
    this.callbacks.onChange(this.view);
  }

  private addLine(line: Omit<Line, "id" | "at">): number {
    const id = this.nextLineId++;
    this.update({ lines: [...this.view.lines, { ...line, id, at: Date.now() }] });
    return id;
  }

  private editLine(id: number, patch: Partial<Line>) {
    this.update({ lines: this.view.lines.map((l) => (l.id === id ? { ...l, ...patch } : l)) });
  }

  // ---- Starting and ending ------------------------------------------------

  async start(useMic: boolean) {
    this.update({});
    try {
      await this.player.unlock();
      if (useMic) await this.openMic(); // ask first, so a blocked mic wastes no call
      const [response] = await Promise.all([
        fetch("/api/call/start", { method: "POST", body: JSON.stringify(this.settings) }),
        useMic ? this.loadVoiceDetector() : null,
      ]);
      if (!response.ok) throw new Error(await readError(response));
      const { id, label } = await response.json();
      this.callId = id;
      if (this.over) return this.saveCall(); // End was pressed while connecting
      this.update({ label, micOn: useMic });
      window.addEventListener("pagehide", this.saveOnExit);
      await this.vad?.start();
      void this.reply("greeting", "");
    } catch (error) {
      this.release();
      this.over = true;
      const message = error instanceof TypeError ? "Cannot reach the server. Check your internet connection." : (error as Error).message;
      this.update({ status: "idle", error: message });
    }
  }

  private async openMic() {
    try {
      this.mic = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
      });
    } catch (error) {
      const name = (error as DOMException).name;
      throw new Error(
        name === "NotAllowedError"
          ? "The microphone is blocked. Click the icon beside the web address, allow the microphone, then start again."
          : name === "NotFoundError"
            ? "No microphone was found. Connect one, or start without a microphone and type."
            : "The microphone could not be opened. Another app may be using it.",
      );
    }
    this.mic.getAudioTracks()[0].onended = () => this.update({ error: "The microphone was disconnected. You can type instead.", micOn: false });
  }

  private async loadVoiceDetector() {
    const { MicVAD } = await import("@ricky0123/vad-web");
    this.vad = await MicVAD.new({
      ...LISTENING,
      model: "v5",
      baseAssetPath: "/vad/",
      onnxWASMBasePath: "/vad/",
      startOnLoad: false,
      redemptionMs: PAUSE_MS,
      preSpeechPadMs: 300,
      getStream: async () => this.mic!,
      onFrameProcessed: ({ isSpeech }, frame) => this.guessTheEnd(isSpeech, frame),
      onSpeechStart: () => {
        this.inSpeech = true;
        window.clearTimeout(this.silenceTimer);
      },
      onSpeechRealStart: () => this.customerStarted(),
      onVADMisfire: () => {
        this.forgetSpeech();
        this.carryOn(); // too short to be speech
      },
      onSpeechEnd: (audio) => this.customerStopped(audio),
    }).catch((error) => {
      console.error(error);
      throw new Error("The voice detector could not load. Refresh the page and try again.");
    });
  }

  async end() {
    if (this.over) return;
    this.over = true;
    const heard = this.heardSoFar();
    this.release();
    if (!this.callId) return this.update({ status: "idle" });
    this.update({ status: "ending" });
    await this.saveCall(heard);
  }

  private endBody = (heard: string | null) => JSON.stringify({ call_id: this.callId, heard, latencies: this.latencies });

  private async saveCall(heard: string | null = null) {
    try {
      const response = await fetch("/api/call/end", { method: "POST", body: this.endBody(heard) });
      if (!response.ok) throw new Error(await readError(response));
      this.update({ status: "idle" });
      this.callbacks.onEnded(this.callId);
    } catch (error) {
      this.update({ status: "idle", error: `The call ended but its record was not saved. ${(error as Error).message}` });
    }
  }

  /** If the tab is closed in the middle of a call, still save the record. */
  private saveOnExit = () => {
    if (!this.over) navigator.sendBeacon("/api/call/end", this.endBody(this.heardSoFar()));
  };

  private release() {
    window.clearTimeout(this.silenceTimer);
    window.removeEventListener("pagehide", this.saveOnExit);
    this.request?.abort();
    this.player.close();
    void this.vad?.destroy().catch(() => {});
    this.mic?.getTracks().forEach((t) => {
      t.onended = null;
      t.stop();
    });
  }

  // ---- Listening ----------------------------------------------------------

  /** The customer is really talking: hold Aria at once, but keep her reply for now. */
  private customerStarted() {
    this.customerSpeaking = true;
    window.clearTimeout(this.silenceTimer);
    void this.player.pause();
    this.update({ status: "listening" });
  }

  /**
   * We wait PAUSE_MS to be sure the customer has finished. Instead of wasting that
   * time, start transcribing after EARLY_MS. If they carry on talking, throw it away.
   */
  private guessTheEnd(speech: number, frame: Float32Array) {
    this.frames.push(frame.slice());
    if (!this.inSpeech) {
      this.frames = this.frames.slice(-10); // about 300 ms, so the first word is not clipped
      return;
    }
    if (speech >= LISTENING.negativeSpeechThreshold) {
      this.quietMs = 0;
      this.early = null;
      return;
    }
    this.quietMs += (frame.length / 16_000) * 1000;
    if (this.quietMs < EARLY_MS || this.early || !this.customerSpeaking) return;
    const audio = new Float32Array(this.frames.reduce((n, f) => n + f.length, 0));
    this.frames.reduce((at, f) => (audio.set(f, at), at + f.length), 0);
    this.early = this.transcribe(audio);
    this.early.catch(() => {}); // if it fails, customerStopped() reports it
  }

  private forgetSpeech() {
    this.frames = [];
    this.inSpeech = false;
    this.quietMs = 0;
    this.early = null;
  }

  private customerStopped(audio: Float32Array) {
    const text = this.early ?? this.transcribe(audio);
    text.catch(() => {}); // reported below, when its turn comes
    this.forgetSpeech();
    this.customerSpeaking = false;
    const stoppedAt = performance.now() - PAUSE_MS;
    this.waitingForText++;
    this.update({ status: "thinking" });
    // One at a time, so two quick sentences can never swap places.
    this.hearing = this.hearing.then(async () => {
      let words = "";
      try {
        words = await text;
      } catch (error) {
        if (!this.over) this.update({ error: (error as Error).message });
      }
      this.waitingForText--;
      if (this.over) return;
      if (words) void this.reply("speech", words, stoppedAt);
      else this.carryOn(); // it was only noise
    });
  }

  private async transcribe(audio: Float32Array): Promise<string> {
    const form = new FormData();
    form.append("audio", toWav(audio));
    form.append("call_id", this.callId);
    form.append("language", this.settings.language);
    const response = await fetch("/api/transcribe", { method: "POST", body: form, signal: AbortSignal.timeout(NO_REPLY_MS) }).catch(() => {
      throw new Error("Aria could not hear that. Check your internet connection and say it again.");
    });
    if (!response.ok) throw new Error(await readError(response));
    return (await response.json()).text;
  }

  /** False alarm: let Aria continue from exactly where she stopped. */
  private carryOn() {
    this.customerSpeaking = false;
    if (this.over || this.waitingForText > 0) return;
    void this.player.resume();
    if (this.replying) this.update({ status: this.player.finished ? "thinking" : "speaking" });
    else this.nowListening();
  }

  /** Typing works like speaking. Useful when there is no microphone. */
  sendText(text: string) {
    if (this.over || !this.callId || !text.trim()) return;
    void this.reply("speech", text.trim(), performance.now());
  }

  private nowListening() {
    this.vad?.setOptions(LISTENING);
    this.update({ status: "listening" });
    window.clearTimeout(this.silenceTimer);
    this.silenceTimer = window.setTimeout(() => {
      const kind = this.checkedIn ? "goodbye" : "checkin";
      this.checkedIn = true;
      void this.reply(kind, "");
    }, SILENCE_MS);
  }

  // ---- Replying -----------------------------------------------------------

  private heardSoFar = () => (this.replying ? this.player.heard() : null);

  private async reply(kind: "greeting" | "speech" | "checkin" | "goodbye", text: string, askedAt?: number) {
    window.clearTimeout(this.silenceTimer);
    const heard = this.heardSoFar();
    if (heard !== null) {
      this.editLine(this.replyLine, { interrupted: true });
    }
    this.request?.abort();
    this.player.clear();
    if (this.customerSpeaking) void this.player.pause();
    else void this.player.resume();

    const request = new AbortController();
    this.request = request;
    this.replying = true;
    if (kind === "speech") {
      this.checkedIn = false;
      this.addLine({ role: "customer", text });
    }
    this.update({ status: this.customerSpeaking ? "listening" : "thinking", error: null });

    this.replyLine = 0;
    let said = "";
    let ms: number | undefined;
    let done: Extract<TurnEvent, { type: "done" }> | null = null;
    let watchdog = 0;
    const stillAlive = () => {
      window.clearTimeout(watchdog);
      watchdog = window.setTimeout(() => request.abort("timeout"), NO_REPLY_MS);
    };

    try {
      stillAlive();
      const response = await fetch("/api/turn", {
        method: "POST",
        signal: request.signal,
        body: JSON.stringify({ call_id: this.callId, kind, text, heard, settings: this.settings }),
      });
      if (!response.ok) throw new Error(await readError(response));

      for await (const event of readEvents(response.body!)) {
        if (this.request !== request) return;
        stillAlive();
        if (event.type === "text") {
          said = `${said} ${event.text}`.trim();
          this.player.beginSentence(event.text);
          if (this.replyLine) this.editLine(this.replyLine, { text: said });
          else this.replyLine = this.addLine({ role: "aria", text: said, ms });
        } else if (event.type === "audio") {
          const delay = this.player.add(event.pcm);
          if (ms === undefined && askedAt !== undefined) {
            ms = Math.round(performance.now() + delay - askedAt);
            this.editLine(this.replyLine, { ms });
          }
          if (!this.customerSpeaking && this.waitingForText === 0 && this.view.status !== "speaking") {
            this.vad?.setOptions(INTERRUPTING);
            this.update({ status: "speaking" });
          }
        } else if (event.type === "tool") {
          this.addLine({ role: "tool", text: `${event.name}: ${event.detail}`, ok: event.ok });
        } else if (event.type === "orders_changed") {
          this.callbacks.onOrdersChanged();
        } else if (event.type === "handoff") {
          this.update({ handoff: event.handoff });
        } else if (event.type === "error") {
          throw new Error(event.message);
        } else {
          done = event;
        }
      }
      if (!done) throw new Error("The connection dropped. Please say that again.");
      if (ms !== undefined) this.latencies[done.turn] = ms;
      window.clearTimeout(watchdog);

      // Everything has arrived. Wait for it to finish playing.
      while (!this.player.finished || this.customerSpeaking || this.waitingForText > 0) {
        await new Promise((resolve) => setTimeout(resolve, 50));
        if (this.request !== request || this.over) return;
      }
      this.replying = false;
      if (done.end_call) await this.end();
      else this.nowListening();
    } catch (error) {
      if (this.request !== request || this.over) return; // replaced by a newer reply
      this.replying = false;
      const timedOut = request.signal.aborted;
      const message = timedOut
        ? "Aria is taking too long to answer. Please try again."
        : error instanceof TypeError
          ? "Cannot reach the server. Check your internet connection."
          : (error as Error).message;
      this.update({ error: message });
      this.nowListening();
    } finally {
      window.clearTimeout(watchdog);
    }
  }
}

/** Splits the server's stream into events, one per line. */
async function* readEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<TurnEvent> {
  const reader = body.pipeThrough(new TextDecoderStream() as ReadableWritablePair<string, Uint8Array>).getReader();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return;
    buffer += value;
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) if (line) yield JSON.parse(line) as TurnEvent;
  }
}
