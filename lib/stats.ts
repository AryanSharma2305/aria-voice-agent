// The dashboard's numbers. Plain functions, so they are easy to test and explain.
import type { Call } from "@/lib/types";

/** Why a person at Aura should get back to this customer, or null if nobody needs to. */
export function followUpReason(call: Call): string | null {
  const r = call.record;
  if (!r || r.customer_intent === "NO_SPEECH") return null;
  if (r.handed_off_to_human) return `Handed to a person: ${call.handoff?.reason ?? "no reason saved"}`;
  if (r.resolution_status === "UNRESOLVED") return "The customer left without an answer";
  if (r.customer_sentiment === "NEGATIVE") return "The customer was unhappy";
  return null;
}

export function summarise(calls: Call[]) {
  // Silent calls are not customer problems, so they do not count.
  const real = calls.filter((c) => c.record && c.record.customer_intent !== "NO_SPEECH");
  const count = (status: string) => real.filter((c) => c.record!.resolution_status === status).length;

  const reasons = new Map<string, number>();
  for (const c of real) reasons.set(c.record!.customer_intent, (reasons.get(c.record!.customer_intent) ?? 0) + 1);

  const times = real.flatMap((c) => Object.values(c.latencies)).sort((a, b) => a - b);
  const middle = times.length / 2;
  const median = times.length === 0 ? null : (times[Math.floor(middle)] + times[Math.ceil(middle) - 1]) / 2;

  return {
    handled: real.length,
    resolved: count("RESOLVED"),
    escalated: count("ESCALATED"),
    resolvedShare: real.length ? count("RESOLVED") / real.length : null,
    typicalResponseMs: median,
    reasons: [...reasons].map(([intent, total]) => ({ intent, total })).sort((a, b) => b.total - a.total),
    followUps: real.filter((c) => followUpReason(c) && !c.follow_up_done),
  };
}
