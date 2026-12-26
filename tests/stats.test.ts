import { expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "@/lib/settings";
import { followUpReason, summarise } from "@/lib/stats";
import type { Call, CallRecord } from "@/lib/types";

const make = (record: Partial<CallRecord>, rest: Partial<Call> = {}) =>
  ({
    settings: DEFAULT_SETTINGS, latencies: {}, handoff: null, follow_up_done: false, ...rest,
    record: { customer_intent: "ORDER_STATUS", resolution_status: "RESOLVED", customer_sentiment: "NEUTRAL", handed_off_to_human: false, ...record },
  }) as Call;

it("counts calls, reasons and typical response time", () => {
  const s = summarise([
    make({}, { latencies: { 1: 1000, 2: 3000 } }),
    make({ customer_intent: "CANCEL_ORDER" }, { latencies: { 1: 1200 } }),
    make({ resolution_status: "UNRESOLVED" }, { latencies: { 1: 1400 } }),
    make({ customer_intent: "NO_SPEECH", resolution_status: "UNRESOLVED" }),
  ]);
  expect(s).toMatchObject({ handled: 3, resolved: 2, typicalResponseMs: 1300 });
  expect(s.reasons[0]).toEqual({ intent: "ORDER_STATUS", total: 2 });
  expect(s.followUps).toHaveLength(1);
});

it("handles having no calls", () => {
  expect(summarise([])).toMatchObject({ handled: 0, resolvedShare: null, typicalResponseMs: null, reasons: [] });
});

it("asks for follow-up only when someone needs it, until it is ticked off", () => {
  expect(followUpReason(make({}))).toBeNull();
  expect(followUpReason(make({ customer_sentiment: "NEGATIVE" }))).toContain("unhappy");
  const handed = make({ handed_off_to_human: true, resolution_status: "ESCALATED" }, { follow_up_done: true });
  expect(followUpReason(handed)).toContain("Handed to a person");
  expect(summarise([handed]).followUps).toHaveLength(0);
});
