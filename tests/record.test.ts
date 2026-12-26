import { beforeEach, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS } from "@/lib/settings";
import { createMemoryStore, type Store } from "@/lib/server/store";

const fillForm = vi.fn();
vi.mock("@/lib/server/sarvam", () => ({ fillForm, ProviderError: class extends Error {}, chatStream: vi.fn(), speak: vi.fn() }));
const { finishCall } = await import("@/lib/server/record");

let store: Store;
let id: string;
const load = async () => (await store.getCall(id))!;
const says = (role: "user" | "assistant", content: string) =>
  store.addMessage({ call_id: id, turn: 1, role, content, tool_calls: null, tool_call_id: null, tool_name: null });

beforeEach(async () => {
  fillForm.mockReset();
  store = createMemoryStore();
  id = (await store.createCall(DEFAULT_SETTINGS)).id;
});

it("takes facts from code, not from the AI", async () => {
  await says("user", "cancel please");
  await store.updateCall(id, { tools_used: ["cancel_order"], handoff: { customer: "x", order_id: null, reason: "r", summary: "s" } });
  fillForm.mockResolvedValue({ customer_intent: "CANCEL_ORDER", resolved: true, customer_sentiment: "NEUTRAL", call_summary: "ok", customer_verified: true });
  await finishCall(store, await load(), null, {});
  expect((await load()).record).toMatchObject({ call_id: "CALL-0001", customer_verified: false, resolution_status: "ESCALATED", tools_used: ["cancel_order"] });
});

it("still saves a record when the AI fails or answers nonsense", async () => {
  await says("user", "hello");
  fillForm.mockResolvedValue({ customer_intent: "BANANA" });
  await finishCall(store, await load(), null, {});
  expect((await load()).record?.call_summary).toContain("read the transcript");
});

it("does not use the AI for a silent call, and saves only once", async () => {
  await says("assistant", "Hi, this is Aria.");
  await finishCall(store, await load(), "", {});
  await finishCall(store, await load(), null, {});
  expect(fillForm).not.toHaveBeenCalled();
  expect((await load()).record?.customer_intent).toBe("NO_SPEECH");
});
