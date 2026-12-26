import { beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "@/lib/settings";
import { createMemoryStore, type Store } from "@/lib/server/store";
import { normaliseOrderId, normalisePhone, runTool } from "@/lib/server/tools";
import type { Call } from "@/lib/types";

let store: Store;
let call: Call;

/** Pretend the customer says something, then Aria asks for a tool. */
async function say(customerText: string, tool: string, args: object) {
  call.turn += 1;
  return runTool(tool, JSON.stringify(args), { store, call, customerText });
}
const verify = (order_id: string, phone_last4: string) => say("details", "get_order_details", { order_id, phone_last4 });
const status = async (id: string) => (await store.getOrder(id))?.status;

beforeEach(async () => {
  store = createMemoryStore();
  call = await store.createCall(DEFAULT_SETTINGS);
});

describe("cleaning up what was heard", () => {
  it.each(["ORD-103", "ord 103", "103", "Order 103", "ORD१०३", "1 0 3"])("reads %s as ORD-103", (raw) => {
    expect(normaliseOrderId(raw)).toBe("ORD-103");
  });
  it.each(["", undefined, "ORD-1034", "hello", "ABC-103"])("rejects %s", (raw) => {
    expect(normaliseOrderId(raw)).toBeNull();
  });
  it("needs exactly four phone digits", () => {
    expect(normalisePhone("1 1 7 7")).toBe("1177");
    expect(normalisePhone("117")).toBeNull();
    expect(normalisePhone("9876541177")).toBeNull();
  });
});

describe("get_order_details", () => {
  it("shares details only when both match, and never the phone digits", async () => {
    const r = await verify("ORD-101", "4321");
    expect(r.ok).toBe(true);
    expect(r.data.customer).toBe("Priya Sharma");
    expect(JSON.stringify(r.data)).not.toContain("4321");
  });
  it("gives the same answer for a wrong phone and an unknown order", async () => {
    const wrongPhone = await verify("ORD-101", "0000");
    const unknownOrder = await verify("ORD-999", "4321");
    expect(wrongPhone.data).toEqual(unknownOrder.data);
    expect(JSON.stringify(wrongPhone.data)).not.toContain("Priya");
  });
  it("locks after five wrong attempts, even if the sixth is right", async () => {
    for (let i = 0; i < 5; i++) await verify("ORD-101", "0000");
    expect((await verify("ORD-101", "4321")).detail).toBe("TOO_MANY_ATTEMPTS");
  });
  it("works out the policy windows", async () => {
    expect((await verify("ORD-102", "8890")).data.policy).toMatchObject({ return_window_open: false, damage_report_window_open: false });
    expect((await verify("ORD-104", "5602")).data.policy).toMatchObject({ return_window_open: true, damage_report_window_open: false });
    expect((await verify("ORD-106", "2468")).data.policy).toMatchObject({ return_window_open: true, damage_report_window_open: true });
  });
  it("survives broken arguments from the AI", async () => {
    for (const bad of ["{not json", "null", "[]", ""]) {
      expect((await runTool("get_order_details", bad, { store, call, customerText: "" })).ok).toBe(false);
    }
  });
});

describe("cancel_order", () => {
  it("refuses a caller who is not verified", async () => {
    expect((await say("yes", "cancel_order", { order_id: "ORD-103" })).detail).toBe("NOT_VERIFIED");
  });
  it("being verified for one order does not unlock another", async () => {
    await verify("ORD-101", "4321");
    expect((await say("yes", "cancel_order", { order_id: "ORD-103" })).detail).toBe("NOT_VERIFIED");
  });
  it.each([
    ["ORD-101", "4321"],
    ["ORD-102", "8890"],
    ["ORD-105", "7345"],
  ])("refuses %s because it is not in Processing", async (id, phone) => {
    await verify(id, phone);
    await say("cancel it", "cancel_order", { order_id: id });
    expect((await say("yes", "cancel_order", { order_id: id })).detail).toBe("NOT_CANCELLABLE");
    expect(await status(id)).not.toBe("Cancelled");
  });
  it("cannot cancel in the same turn it was first asked, even if called twice", async () => {
    await verify("ORD-103", "1177");
    await say("yes please cancel it", "cancel_order", { order_id: "ORD-103" });
    const again = await runTool("cancel_order", '{"order_id":"ORD-103"}', { store, call, customerText: "yes please cancel it" });
    expect(again.detail).toBe("CONFIRMATION_REQUIRED");
    expect(await status("ORD-103")).toBe("Processing");
  });
  it.each(["no wait", "नहीं, मत करो", "hmm what about delivery?"])("does not treat '%s' as a yes", async (answer) => {
    await verify("ORD-103", "1177");
    await say("cancel it", "cancel_order", { order_id: "ORD-103" });
    expect((await say(answer, "cancel_order", { order_id: "ORD-103" })).detail).toBe("CONFIRMATION_REQUIRED");
    expect(await status("ORD-103")).toBe("Processing");
  });
  it.each(["Yes", "haan kar do", "हाँ, cancel कर दो", "जी"])("cancels after '%s' and the change is real", async (answer) => {
    await verify("ORD-103", "1177");
    await say("cancel it", "cancel_order", { order_id: "ORD-103" });
    const r = await say(answer, "cancel_order", { order_id: "ORD-103" });
    expect(r.ok).toBe(true);
    expect((await verify("ORD-103", "1177")).data.status).toBe("Cancelled");
  });
});

describe("transfer_to_human", () => {
  it("fills in the verified customer", async () => {
    await verify("ORD-106", "2468");
    await say("it is broken", "transfer_to_human", { reason: "Damaged", summary: "Bottle broke", order_id: "ORD-106" });
    expect(call.handoff).toMatchObject({ customer: "Imran Khan", order_id: "ORD-106" });
  });
  it("does not reveal a name to an unverified caller", async () => {
    await say("get me a person", "transfer_to_human", { reason: "Asked", summary: "x", order_id: "ORD-106" });
    expect(call.handoff).toMatchObject({ customer: "Not verified", order_id: "ORD-106 (not verified)" });
  });
});
