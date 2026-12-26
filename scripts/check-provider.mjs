// Proves, with your own key, that Sarvam can do what this project needs.
// Run: npm run check        Cost: under one rupee.
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.SARVAM_BASE_URL ?? "https://api.sarvam.ai";
const key = process.env.SARVAM_API_KEY;
if (!key) {
  console.error("SARVAM_API_KEY is empty. Add it to .env.local first.");
  process.exit(1);
}

async function post(path, body) {
  const isForm = body instanceof FormData;
  const response = await fetch(base + path, {
    method: "POST",
    headers: { "api-subscription-key": key, ...(isForm ? {} : { "Content-Type": "application/json" }) },
    body: isForm ? body : JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`${response.status} ${(await response.text()).slice(0, 200)}`);
  return response;
}

function wav(pcm, rate) {
  const h = Buffer.alloc(44);
  h.write("RIFF", 0); h.writeUInt32LE(36 + pcm.length, 4); h.write("WAVEfmt ", 8); h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28);
  h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write("data", 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

async function speak(text, pace) {
  const started = performance.now();
  const response = await post("/text-to-speech/stream", {
    text, pace, model: "bulbul:v4-flash", speaker: "ishita_enhi_customer",
    language_code: /\p{Script=Devanagari}/u.test(text) ? "hi-IN" : "en-IN",
    output_audio_codec: "linear16", speech_sample_rate: 16000,
  });
  const parts = [];
  let first = 0;
  for await (const chunk of response.body) {
    first ||= performance.now() - started;
    parts.push(chunk);
  }
  const pcm = Buffer.concat(parts);
  return { pcm, first: Math.round(first), seconds: pcm.length / 32000 };
}

let failures = 0;
async function check(name, work) {
  try {
    const { ok, note } = await work();
    if (!ok) failures++;
    console.log(`${ok ? "PASS" : "LOOK"}  ${name}: ${note}`);
  } catch (error) {
    failures++;
    console.log(`FAIL  ${name}: ${error.message}`);
  }
}

mkdirSync("check-output", { recursive: true });
const LINES = {
  English: "Where is my order? My order number is one zero three.",
  Hindi: "नमस्ते, मेरा सामान कब तक आएगा?",
  Hinglish: "मेरा order अभी तक deliver नहीं हुआ, please check कर दीजिए।",
};

// Say each line, then listen to it, which tests both directions.
await Promise.all(Object.entries(LINES).map(([language, line]) =>
  check(`${language} speaking and hearing`, async () => {
    const audio = await speak(line, 1);
    writeFileSync(`check-output/${language}.wav`, wav(audio.pcm, 16000));
    const form = new FormData();
    form.append("file", new Blob([wav(audio.pcm, 16000)], { type: "audio/wav" }), "a.wav");
    form.append("model", "saaras:v4");
    form.append("mode", "codemix");
    form.append("language_code", "unknown");
    const started = performance.now();
    const { transcript } = await (await post("/speech-to-text", form)).json();
    return { ok: Boolean(transcript), note: `first sound ${audio.first} ms, heard in ${Math.round(performance.now() - started)} ms as "${transcript}"` };
  }),
));

await check("Speed control", async () => {
  const [slow, fast] = await Promise.all([speak(LINES.English, 0.7), speak(LINES.English, 1.3)]);
  writeFileSync("check-output/slow-0.7x.wav", wav(slow.pcm, 16000));
  writeFileSync("check-output/fast-1.3x.wav", wav(fast.pcm, 16000));
  return { ok: slow.seconds > fast.seconds * 1.4, note: `0.7x lasts ${slow.seconds.toFixed(1)}s, 1.3x lasts ${fast.seconds.toFixed(1)}s` };
});

await check("Tool calling in Hinglish", async () => {
  const started = performance.now();
  const body = await (await post("/v2/chat/completions", {
    model: process.env.SARVAM_CHAT_MODEL ?? "sarvam-105b-conversations",
    messages: [
      { role: "system", content: "You are a support agent. Use get_order_details when you have the order ID and phone digits." },
      { role: "user", content: "मेरा order कहाँ है? Order ID 101 है, phone के last four digits 4321" },
    ],
    tools: [{ type: "function", function: { name: "get_order_details", description: "Look up an order", parameters: { type: "object", properties: { order_id: { type: "string" }, phone_last4: { type: "string" } }, required: ["order_id", "phone_last4"] } } }],
  })).json();
  const tool = body.choices?.[0]?.message?.tool_calls?.[0]?.function;
  return { ok: tool?.name === "get_order_details", note: tool ? `${tool.name} ${tool.arguments} in ${Math.round(performance.now() - started)} ms` : "the model answered without using the tool" };
});

console.log(failures ? `\n${failures} item(s) need a look.` : "\nAll good. Listen to the files in check-output.");
process.exitCode = failures ? 1 : 0;
