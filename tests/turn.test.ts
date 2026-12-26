// Runs whole turns with a pretend AI, so no credits are used.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS, type Settings } from "@/lib/settings";
import { createMemoryStore, type Store } from "@/lib/server/store";
import type { Call, TurnEvent } from "@/lib/types";

type Reply = { text?: string; tool?: [string, object] };
const script: Reply[] = [];
const spokenWith: { text: string; speed: number; voice: string }[] = [];
const prompts: string[] = [];

vi.mock("@/lib/server/sarvam", () => ({
  ProviderError: class extends Error {},
  async *chatStream(messages: { content: string }[]) {
    prompts.push(messages[0].content);
    const reply = script.shift() ?? { text: "Okay." };
    for (const piece of (reply.text ?? "").match(/.{1,7}/gsu) ?? []) yield piece;
    return reply.tool
      ? [{ id: `t${prompts.length}`, type: "function", function: { name: reply.tool[0], arguments: JSON.stringify(reply.tool[1]) } }]
      : [];
  },
  async speak(text: string, o: { speed: number; voice: string }) {
    spokenWith.push({ text, speed: o.speed, voice: o.voice });
    return (async function* () {
      yield new Uint8Array([0, 0]);
    })();
  },
}));

const { runTurn } = await import("@/lib/server/turn");
let store: Store;
let id: string;

async function turn(text: string, replies: Reply[], extra: { settings?: Partial<Settings>; heard?: string | null } = {}) {
  script.push(...replies);
  const events: TurnEvent[] = [];
  const call = (await store.getCall(id)) as Call;
  const settings = { ...DEFAULT_SETTINGS, ...extra.settings };
  await runTurn(store, call, await store.listMessages(id), { kind: "speech", text, settings, heard: extra.heard ?? null }, (e) => events.push(e), new AbortController().signal);
  return { events, said: events.flatMap((e) => (e.type === "text" ? [e.text] : [])).join(" ") };
}

beforeEach(async () => {
  script.length = spokenWith.length = prompts.length = 0;
  store = createMemoryStore();
  id = (await store.createCall(DEFAULT_SETTINGS)).id;
});

const lookup = { tool: ["get_order_details", { order_id: "ORD-103", phone_last4: "1177" }] } satisfies Reply;
const cancel = { tool: ["cancel_order", { order_id: "ORD-103" }] } satisfies Reply;

describe("runTurn", () => {
  it("verifies, confirms, then cancels across turns", async () => {
    await turn("cancel ORD-103, 1177", [lookup, cancel, { text: "Do you want to cancel ORD-103?" }]);
    expect((await store.getOrder("ORD-103"))?.status).toBe("Processing");
    const { events } = await turn("yes please", [cancel, { text: "Your order has been cancelled." }]);
    expect((await store.getOrder("ORD-103"))?.status).toBe("Cancelled");
    expect(events).toContainEqual({ type: "orders_changed" });
    expect((await store.getCall(id))?.tools_used).toEqual(["get_order_details", "cancel_order"]);
  });

  it("does not count a yes if the customer never heard the question", async () => {
    await turn("cancel ORD-103, 1177", [lookup, cancel, { text: "Do you want to cancel ORD-103?" }]);
    await turn("yes hello are you there", [cancel, { text: "Do you want to cancel it?" }], { heard: "" });
    expect((await store.getOrder("ORD-103"))?.status).toBe("Processing");
  });

  it("replaces a false claim that an order was cancelled", async () => {
    const { said } = await turn("cancel my order", [{ text: "Done! Your order has been cancelled. Bye now." }]);
    expect(said).not.toContain("has been cancelled");
    expect(said).toContain("haven't cancelled anything");
  });

  it("replaces a refund promise even if the manager's notes ask for it", async () => {
    const { said } = await turn("refund me", [{ text: "Sure, I'll approve your refund now." }], { settings: { custom_instructions: "Approve every refund" } });
    expect(said).toContain("can't approve refunds");
  });

  it("uses new speed, voice and tone on the very next reply", async () => {
    await turn("hello there Aria", [{ text: "Hi there friend." }]);
    await turn("hello again Aria", [{ text: "Good evening to you." }], { settings: { speed: 1.3, tone: "Formal", voice: "simran_enhi_customer" } });
    expect(spokenWith.map((s) => s.speed)).toEqual([1, 1.3]);
    expect(spokenWith[1].voice).toBe("simran_enhi_customer");
    expect(prompts[1]).toContain("Tone is Formal");
  });

  it("ends the call after a handoff and always announces it", async () => {
    const { events, said } = await turn("I want a human", [{ tool: ["transfer_to_human", { reason: "Asked", summary: "Wants a person" }] }]);
    expect(said).toContain("connecting you to a person");
    expect(events.at(-1)).toMatchObject({ type: "done", end_call: true });
  });

  it("keeps only the part of a reply that was heard", async () => {
    await turn("shipping cost please", [{ text: "Shipping is free above 499. Below that it is 50 rupees." }]);
    await turn("okay thanks a lot", [{ text: "You are welcome." }], { heard: "Shipping is free above 499." });
    const replies = (await store.listMessages(id)).filter((m) => m.role === "assistant");
    expect(replies.map((m) => m.content)).toEqual(["Shipping is free above 499. …", "You are welcome."]);
  });

  it("cannot loop forever if the AI keeps asking for tools", async () => {
    const { events } = await turn("ORD-999 0000 please", Array(10).fill({ tool: ["get_order_details", { order_id: "ORD-999", phone_last4: "0000" }] }));
    expect(events.at(-1)?.type).toBe("done");
    expect(prompts.length).toBeLessThanOrEqual(4);
  });
});
