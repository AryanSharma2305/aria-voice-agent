import { z } from "zod";
import { fail, guarded } from "@/lib/server/http";
import { finishCall } from "@/lib/server/record";
import { getStore } from "@/lib/server/store";

export const maxDuration = 60;

const bodySchema = z.object({
  call_id: z.uuid(),
  heard: z.string().max(5000).nullable(),
  latencies: z.record(z.string().regex(/^\d{1,3}$/), z.number().min(0).max(120_000)),
});

export const POST = (request: Request) =>
  guarded(async () => {
    const body = bodySchema.safeParse(await request.json().catch(() => null));
    if (!body.success) return fail("That request was not valid.", 400);
    const store = getStore();
    const call = await store.getCall(body.data.call_id);
    if (!call) return fail("That call was not found.", 404);
    await finishCall(store, call, body.data.heard, body.data.latencies);
    return Response.json({ ok: true });
  });
