// The only file that talks to Sarvam AI: hearing (speech-to-text), thinking (chat)
// and speaking (text-to-speech). The API key is read here and never leaves the server.
import type { ToolCall } from "@/lib/types";

const baseUrl = () => process.env.SARVAM_BASE_URL ?? "https://api.sarvam.ai";
const chatModel = () => process.env.SARVAM_CHAT_MODEL ?? "sarvam-105b-conversations";
const TIMEOUT_MS = 12_000;

/** An error whose message is safe and useful to show on screen. */
export class ProviderError extends Error {}

function explain(status: number): string {
  if (status === 402) return "The voice provider's credits have run out. Please contact the site owner.";
  if (status === 401 || status === 403) return "The voice provider rejected the API key. Check SARVAM_API_KEY.";
  if (status === 429) return "The voice provider is busy right now. Please try again in a moment.";
  return "The voice provider is having a problem. Please try again.";
}

async function call(path: string, init: RequestInit, signal?: AbortSignal): Promise<Response> {
  const key = process.env.SARVAM_API_KEY;
  if (!key) throw new ProviderError("SARVAM_API_KEY is not set on the server.");

  for (let attempt = 1; ; attempt++) {
    const timeout = AbortSignal.timeout(TIMEOUT_MS);
    let status = 0;
    try {
      const response = await fetch(baseUrl() + path, {
        ...init,
        method: "POST",
        headers: { ...init.headers, "api-subscription-key": key },
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
      if (response.ok) return response;
      status = response.status;
      console.error(`Sarvam ${path} failed with ${status}:`, (await response.text()).slice(0, 300));
    } catch (error) {
      if (signal?.aborted) throw error; // the customer interrupted, not a fault
      if (timeout.aborted) throw new ProviderError("The voice provider took too long to answer. Please try again.");
      console.error(`Sarvam ${path} could not be reached:`, error);
    }
    // Retry once, and only for problems that can fix themselves.
    const temporary = status === 0 || status === 429 || status >= 500;
    if (!temporary || attempt === 2) throw new ProviderError(explain(status));
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
}

const json = (body: unknown): RequestInit => ({
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

// ---- Hearing -------------------------------------------------------------

const KEYTERMS = [
  "Aria", "Aura Skincare", "order ID", "ORD", "ORD-101", "ORD-102", "ORD-103", "ORD-104", "ORD-105", "ORD-106",
  "Vitamin C Serum", "Hydrating Sunscreen", "Green Tea Face Wash", "Night Repair Cream", "Skincare Gift Box", "Rose Toner",
  "COD", "refund", "cancel",
];

export async function transcribe(audio: Blob, language: string, signal?: AbortSignal): Promise<string> {
  const form = new FormData();
  form.append("file", audio, "speech.wav");
  form.append("model", "saaras:v4");
  form.append("mode", "codemix"); // Hindi in Devanagari, English words in English
  form.append("language_code", language === "English" ? "en-IN" : language === "Auto-detect" ? "unknown" : "hi-IN");
  form.append("keyterms", JSON.stringify(KEYTERMS));
  const response = await call("/speech-to-text", { body: form }, signal);
  const result = (await response.json()) as { transcript?: string };
  return (result.transcript ?? "").trim();
}

// ---- Thinking ------------------------------------------------------------

export type ChatMessage = {
  role: "system" | "user" | "assistant" | "tool";
  content: string | null;
  tool_calls?: ToolCall[];
  tool_call_id?: string;
};

/** Streams the reply. Yields text as it is written; returns any tools the AI asked for. */
export async function* chatStream(
  messages: ChatMessage[],
  options: { tools: unknown[]; allowTools: boolean; maxTokens: number; signal?: AbortSignal },
): AsyncGenerator<string, ToolCall[]> {
  const response = await call(
    "/v2/chat/completions",
    json({
      model: chatModel(),
      messages,
      tools: options.tools,
      tool_choice: options.allowTools ? "auto" : "none",
      parallel_tool_calls: false,
      temperature: 0.3,
      max_tokens: options.maxTokens,
      stream: true,
    }),
    options.signal,
  );

  const toolCalls: ToolCall[] = [];
  const decoder = new TextDecoder();
  let buffer = "";
  for await (const bytes of response.body as unknown as AsyncIterable<Uint8Array>) {
    buffer += decoder.decode(bytes, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (!line.startsWith("data:")) continue;
      const payload = line.slice(5).trim();
      if (!payload || payload === "[DONE]") continue;
      const delta = JSON.parse(payload).choices?.[0]?.delta;
      if (delta?.content) yield delta.content as string;
      // A tool call arrives in pieces: first its name, then its arguments bit by bit.
      for (const piece of delta?.tool_calls ?? []) {
        const i: number = piece.index ?? 0;
        toolCalls[i] ??= { id: "", type: "function", function: { name: "", arguments: "" } };
        if (piece.id) toolCalls[i].id = piece.id;
        if (piece.function?.name) toolCalls[i].function.name = piece.function.name;
        if (piece.function?.arguments) toolCalls[i].function.arguments += piece.function.arguments;
      }
    }
  }
  return toolCalls.filter(Boolean).map((t, i) => ({ ...t, id: t.id || `call_${Date.now()}_${i}` }));
}

/** Asks for one structured answer by making the AI fill in a single form. */
export async function fillForm(system: string, user: string, name: string, parameters: object): Promise<unknown> {
  const response = await call(
    "/v2/chat/completions",
    json({
      model: chatModel(),
      messages: [{ role: "system", content: system }, { role: "user", content: user }],
      tools: [{ type: "function", function: { name, description: "Save the answer", parameters } }],
      tool_choice: { type: "function", function: { name } },
      temperature: 0,
      max_tokens: 400,
    }),
  );
  const body = await response.json();
  return JSON.parse(body.choices?.[0]?.message?.tool_calls?.[0]?.function?.arguments ?? "null");
}

// ---- Speaking ------------------------------------------------------------

export const SAMPLE_RATE = 24_000;

/** Rewrites IDs and prices so they are read out the way a person would say them. */
export function toSpeakable(text: string): string {
  const spaced = (s: string) => s.split("").join(" ");
  return text
    .replace(/[*_#`]/g, "")
    .replace(/\bORD[-\s]?(\d{3})\b/gi, (_, d: string) => `O R D ${spaced(d)}`)
    .replace(/\b(BD|DL)-(\d+)\b/g, (_, a: string, d: string) => `${spaced(a)} ${spaced(d)}`)
    .replace(/₹\s?([\d,]+)/g, (_, n: string) => `${n.replace(/,/g, "")} rupees`);
}

/** Starts speaking `text`. The returned stream gives raw 16-bit audio as it is made. */
export async function speak(
  text: string,
  options: { voice: string; speed: number; signal?: AbortSignal },
): Promise<AsyncIterable<Uint8Array>> {
  const response = await call(
    "/text-to-speech/stream",
    json({
      text: toSpeakable(text),
      model: "bulbul:v4-flash",
      speaker: options.voice,
      language_code: /\p{Script=Devanagari}/u.test(text) ? "hi-IN" : "en-IN",
      pace: options.speed, // this is the Speed slider
      output_audio_codec: "linear16",
      speech_sample_rate: SAMPLE_RATE,
    }),
    options.signal,
  );
  return wholeSamples(response.body as unknown as AsyncIterable<Uint8Array>);
}

/** Each audio sample is 2 bytes. Network chunks can split one in half, so carry the spare byte over. */
export async function* wholeSamples(chunks: AsyncIterable<Uint8Array>): AsyncGenerator<Uint8Array> {
  let spare = new Uint8Array(0);
  for await (const chunk of chunks) {
    const joined = new Uint8Array(spare.length + chunk.length);
    joined.set(spare);
    joined.set(chunk, spare.length);
    const usable = joined.length - (joined.length % 2);
    spare = joined.slice(usable);
    if (usable) yield joined.subarray(0, usable);
  }
}
