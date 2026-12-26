// A pretend Sarvam for development. It costs nothing and needs no key.
// Terminal 1: npm run fake      Terminal 2: npm run dev:fake
// It beeps instead of talking, and follows a few simple rules instead of thinking.
import { createServer } from "node:http";

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const HEARD = ["Where is my order?", "ORD-101, 4321", "Thank you"];
let heardCount = 0;

function think(messages, forced) {
  if (forced) {
    return { tool: [forced, { customer_intent: "ORDER_STATUS", resolved: true, customer_sentiment: "NEUTRAL", call_summary: "Pretend summary: the customer asked about an order." }] };
  }
  const last = messages.at(-1);
  if (last.role === "tool") {
    const r = JSON.parse(last.content);
    const wantsCancel = messages.some((m) => m.role === "user" && /cancel/i.test(m.content));
    if (r.customer && wantsCancel) return { tool: ["cancel_order", { order_id: r.order_id }] };
    if (r.customer) return { text: `Your ${r.item} is ${r.status}. ${r.notes}` };
    if (r.status === "Cancelled") return { text: "Your order has been cancelled. Anything else I can help with?" };
    if (r.error === "CONFIRMATION_REQUIRED") return { text: "Just to confirm, do you want to cancel this order?" };
    return { text: `Sorry, I could not do that. ${r.error}` };
  }
  const text = last.content;
  const id = text.match(/\d{3}(?!\d)/)?.[0];
  const phone = text.match(/\b\d{4}\b/)?.[0];
  if (id && phone) return { tool: ["get_order_details", { order_id: `ORD-${id}`, phone_last4: phone }] };
  if (/^(yes|haan)/i.test(text)) return { tool: ["cancel_order", { order_id: "ORD-103" }] };
  if (/human|person/i.test(text)) return { tool: ["transfer_to_human", { reason: "Customer asked for a person", summary: "The customer wants to speak to someone." }] };
  if (/refund/i.test(text)) return { text: "Sure, I'll approve your refund right now." };
  return { text: "I can help with that. Please tell me your order ID and the last 4 digits of your phone number." };
}

createServer(async (req, res) => {
  if (req.method !== "POST") return res.end("Pretend Sarvam is running");
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const body = Buffer.concat(chunks);

  if (req.url === "/speech-to-text") {
    await wait(300);
    return res.end(JSON.stringify({ transcript: HEARD[heardCount++ % HEARD.length] }));
  }
  const data = JSON.parse(body.toString());
  if (req.url === "/text-to-speech/stream") {
    await wait(200);
    const samples = Math.round((data.text.length * 0.05 * 24000) / data.pace);
    const pcm = Buffer.alloc(samples * 2);
    for (let i = 0; i < samples; i++) pcm.writeInt16LE(Math.round(Math.sin(i / 12) * 1500), i * 2);
    for (let i = 0; i < pcm.length; i += 9601) res.write(pcm.subarray(i, i + 9601)); // odd size on purpose
    return res.end();
  }
  const answer = think(data.messages, data.tool_choice?.function?.name);
  const call = answer.tool && { index: 0, id: `call_${Date.now()}`, type: "function", function: { name: answer.tool[0], arguments: JSON.stringify(answer.tool[1]) } };
  if (!data.stream) return res.end(JSON.stringify({ choices: [{ message: { content: null, tool_calls: [call] } }] }));
  await wait(250);
  const send = (delta) => res.write(`data: ${JSON.stringify({ choices: [{ index: 0, delta }] })}\n\n`);
  if (call) send({ tool_calls: [call] });
  for (const word of (answer.text ?? "").match(/\S+\s*/g) ?? []) {
    send({ content: word });
    await wait(15);
  }
  res.end("data: [DONE]\n\n");
}).listen(4010, () => console.log("Pretend Sarvam is running on http://localhost:4010"));
