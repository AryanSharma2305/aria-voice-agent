// Small helpers shared by the API routes.
import { friendlyError } from "@/lib/server/turn";
import { getStore } from "@/lib/server/store";
import type { Call } from "@/lib/types";

const MAX_CALL_MINUTES = 15;
const MAX_TURNS = 60;

export const fail = (message: string, status: number) => Response.json({ error: message }, { status });

/** Runs a route and turns any crash into a clear JSON error instead of a blank page. */
export async function guarded(work: () => Promise<Response>): Promise<Response> {
  try {
    return await work();
  } catch (error) {
    console.error(error);
    return fail(friendlyError(error), 500);
  }
}

/** Finds a call that is still running. These limits also protect the free credits. */
export async function findLiveCall(id: unknown): Promise<Call | null> {
  if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  const call = await getStore().getCall(id);
  if (!call || call.ended_at || call.turn >= MAX_TURNS) return null;
  return Date.now() - Date.parse(call.started_at) < MAX_CALL_MINUTES * 60_000 ? call : null;
}
