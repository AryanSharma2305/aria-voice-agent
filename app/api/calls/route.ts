// The list of finished calls, for the history and the dashboard.
import { guarded } from "@/lib/server/http";
import { finishCall } from "@/lib/server/record";
import { getStore } from "@/lib/server/store";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const LOST_AFTER_MS = 20 * 60_000;

export const GET = () =>
  guarded(async () => {
    const store = getStore();
    let calls = await store.listCalls();
    // A crashed browser cannot end its own call, so finish old open ones here.
    const lost = calls.filter((c) => !c.record && Date.now() - Date.parse(c.started_at) > LOST_AFTER_MS).slice(0, 3);
    if (lost.length) {
      await Promise.all(lost.map((c) => finishCall(store, c, null, c.latencies)));
      calls = await store.listCalls();
    }
    return Response.json(calls.filter((c) => c.record));
  });
