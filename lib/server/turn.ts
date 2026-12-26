// One turn of the conversation, from the customer's words to Aria's spoken reply.
// Read this file first: everything else is a helper for it.
import { detectLanguage } from "@/lib/language";
import { checkSentence, takeSentences } from "@/lib/server/guard";
import { buildSystemPrompt, languageReminder, LINES } from "@/lib/server/prompt";
import { chatStream, ProviderError, speak, type ChatMessage } from "@/lib/server/sarvam";
import type { Store } from "@/lib/server/store";
import { runTool, TOOL_DEFINITIONS } from "@/lib/server/tools";
import type { Settings } from "@/lib/settings";
import type { Call, Language, Message, TurnEvent } from "@/lib/types";

export type TurnKind = "greeting" | "speech" | "checkin" | "goodbye";

export type TurnInput = {
  kind: TurnKind;
  text: string;
  settings: Settings;
  /** If the last reply was cut off: the part the customer really heard. Otherwise null. */
  heard: string | null;
};

const MAX_TOOL_ROUNDS = 4;

/** Rebuilds the conversation in the format the AI expects. */
export function toChatHistory(messages: Message[]): ChatMessage[] {
  const answered = new Set(messages.map((m) => m.tool_call_id).filter(Boolean));
  const history: ChatMessage[] = [];
  for (const m of messages) {
    if (m.role === "tool") {
      history.push({ role: "tool", tool_call_id: m.tool_call_id ?? "", content: m.content });
    } else if (m.tool_calls) {
      // Skip a tool request that never got an answer; the AI would reject the history.
      if (m.tool_calls.every((t) => answered.has(t.id))) {
        history.push({ role: "assistant", content: null, tool_calls: m.tool_calls });
      }
    } else {
      const last = history.at(-1);
      // If the customer paused and carried on, join both parts into one message.
      if (last?.role === m.role && !last.tool_calls) last.content = `${last.content} ${m.content}`;
      else history.push({ role: m.role, content: m.content });
    }
  }
  return history;
}

/** After an interruption, make the saved reply match what the customer actually heard. */
export async function correctInterruptedReply(store: Store, call: Call, messages: Message[], heard: string | null) {
  if (heard === null) return;
  const last = messages.at(-1);
  const reply = last?.role === "assistant" && !last.tool_calls ? last : null;
  const text = heard.trim();
  if (reply && text) {
    reply.content = `${text} …`;
    await store.updateMessage(reply.id, reply.content);
  } else if (reply) {
    messages.pop();
    await store.deleteMessage(reply.id);
  } else if (text) {
    const row = { call_id: call.id, turn: call.turn, role: "assistant" as const, content: `${text} …`, tool_calls: null, tool_call_id: null, tool_name: null };
    const id = await store.addMessage(row);
    messages.push({ ...row, id, created_at: new Date().toISOString() });
  }
  // They never heard "do you want to cancel?", so their next "yes" must not count.
  if (!text && call.pending_cancel) {
    call.pending_cancel = null;
    await store.updateCall(call.id, { pending_cancel: null });
  }
}

export async function runTurn(
  store: Store,
  call: Call,
  messages: Message[],
  input: TurnInput,
  send: (event: TurnEvent) => void,
  signal: AbortSignal,
): Promise<void> {
  const { settings, kind } = input;
  await correctInterruptedReply(store, call, messages, input.heard);

  // 1. Which language should this reply be in?
  const detected = kind === "speech" ? detectLanguage(input.text, call.language) : call.language;
  const language: Language = settings.language === "Auto-detect" ? (detected ?? "English") : settings.language;

  // 2. Start saving what the customer said. The AI starts thinking meanwhile, but
  //    no tool runs and no reply is stored until this save has succeeded.
  const patch: Partial<Call> = { settings, language: kind === "speech" ? detected : call.language };
  if (kind === "speech") patch.turn = call.turn + 1;
  Object.assign(call, patch);
  const saves: Promise<unknown>[] = [store.updateCall(call.id, patch)];
  if (kind === "speech") {
    const row = { call_id: call.id, turn: call.turn, role: "user" as const, content: input.text, tool_calls: null, tool_call_id: null, tool_name: null };
    messages.push({ ...row, id: 0, created_at: new Date().toISOString() });
    saves.push(store.addMessage(row));
  }
  const saved = Promise.all(saves);
  saved.catch(() => {}); // the error is raised wherever we await it

  // 3. A speaking queue. Each sentence starts being turned into audio at once,
  //    but audio is always sent in the right order.
  const spoken: string[] = [];
  let queue: Promise<void> = Promise.resolve();
  const say = (sentence: string) => {
    spoken.push(sentence);
    const audio = speak(sentence, { voice: settings.voice, speed: settings.speed, signal });
    audio.catch(() => {}); // the error is handled below, when its turn comes
    queue = queue.then(async () => {
      const chunks = await audio;
      send({ type: "text", text: sentence });
      for await (const pcm of chunks) send({ type: "audio", pcm: Buffer.from(pcm).toString("base64") });
    });
    queue.catch(() => {});
  };

  // 4. Decide what to say.
  let handedOff = false;
  if (kind !== "speech") {
    say(LINES[kind][language]);
  } else {
    handedOff = await think();
  }
  await queue;
  await saved;

  // 5. Save the reply, unless the customer has already moved on to another turn.
  if (!signal.aborted && (await store.getCall(call.id))?.turn === call.turn) {
    await store.addMessage({ call_id: call.id, turn: call.turn, role: "assistant", content: spoken.join(" "), tool_calls: null, tool_call_id: null, tool_name: null });
  }
  send({ type: "done", turn: call.turn, end_call: handedOff || kind === "goodbye" });

  /** Talks to the AI, running tools as needed. Returns true if the call was handed to a person. */
  async function think(): Promise<boolean> {
    let transferred = false;
    for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
      const history = toChatHistory(messages);
      const newest = history.findLast((m) => m.role === "user");
      if (newest) newest.content += languageReminder(language); // for the AI only, never saved
      const stream = chatStream([{ role: "system", content: buildSystemPrompt(settings, language) }, ...history], {
        tools: TOOL_DEFINITIONS,
        allowTools: !transferred && round < MAX_TOOL_ROUNDS - 1,
        maxTokens: settings.reply_length === "Short" ? 200 : 400,
        signal,
      });

      let buffer = "";
      let next = await stream.next();
      for (; !next.done; next = await stream.next()) {
        buffer += next.value;
        const { sentences, rest } = takeSentences(buffer);
        buffer = rest;
        for (const s of sentences) if (!(await saySafely(s))) return transferred;
      }
      if (buffer.trim() && !(await saySafely(buffer.trim()))) return transferred;

      const toolCalls = next.value;
      if (toolCalls.length === 0) break;

      // Fill the silence while the tool runs and the AI writes its answer.
      const slow = toolCalls.some((t) => t.function.name !== "transfer_to_human");
      if (spoken.length === 0 && slow) say(LINES.checking[language]);

      await saved;
      const rows: Omit<Message, "id" | "created_at">[] = [
        { call_id: call.id, turn: call.turn, role: "assistant", content: "", tool_calls: toolCalls, tool_call_id: null, tool_name: null },
      ];
      for (const t of toolCalls) {
        const result = await runTool(t.function.name, t.function.arguments, { store, call, customerText: input.text });
        send({ type: "tool", name: t.function.name, ok: result.ok, detail: result.detail });
        result.events.forEach(send);
        if (t.function.name === "transfer_to_human" && result.ok) transferred = true;
        rows.push({ call_id: call.id, turn: call.turn, role: "tool", content: JSON.stringify(result.data), tool_calls: null, tool_call_id: t.id, tool_name: t.function.name });
      }
      for (const row of rows) {
        await store.addMessage(row);
        messages.push({ ...row, id: 0, created_at: new Date().toISOString() });
      }
      if (transferred) {
        say(LINES.connecting[language]); // fixed line, so the handoff is always announced
        return true;
      }
    }
    if (spoken.length === 0) say(LINES.sorry[language]);
    return transferred;
  }

  /** Speaks a sentence if it is allowed. Returns false if it had to be replaced. */
  async function saySafely(sentence: string): Promise<boolean> {
    const problem = checkSentence(sentence);
    if (problem === "refund_promise") {
      say(LINES.noRefund[language]);
      return false;
    }
    if (problem === "says_cancelled") {
      // Fine if it is true, so look at the real orders before deciding.
      const orders = await Promise.all(call.verified_orders.map((id) => store.getOrder(id)));
      if (!orders.some((o) => o?.status === "Cancelled")) {
        say(LINES.notCancelled[language]);
        return false;
      }
    }
    say(sentence);
    return true;
  }
}

export const friendlyError = (error: unknown): string =>
  error instanceof ProviderError ? error.message : "Something went wrong on our side. Please try again.";
