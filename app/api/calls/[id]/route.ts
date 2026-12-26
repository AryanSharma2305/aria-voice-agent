// GET opens one finished call with its transcript. PATCH ticks off its follow-up.
import { z } from "zod";
import { fail, guarded } from "@/lib/server/http";
import { getStore } from "@/lib/server/store";

type Context = { params: Promise<{ id: string }> };

async function findFinished(context: Context) {
  const id = z.uuid().safeParse((await context.params).id);
  const call = id.success ? await getStore().getCall(id.data) : null;
  return call?.record ? call : null;
}

export const GET = (_: Request, context: Context) =>
  guarded(async () => {
    const call = await findFinished(context);
    if (!call) return fail("That call was not found.", 404);
    return Response.json({ call, messages: await getStore().listMessages(call.id) });
  });

export const PATCH = (request: Request, context: Context) =>
  guarded(async () => {
    const body = z.object({ follow_up_done: z.boolean() }).safeParse(await request.json().catch(() => null));
    if (!body.success) return fail("That request was not valid.", 400);
    const call = await findFinished(context);
    if (!call) return fail("That call was not found.", 404);
    await getStore().updateCall(call.id, body.data);
    return Response.json({ ok: true });
  });
