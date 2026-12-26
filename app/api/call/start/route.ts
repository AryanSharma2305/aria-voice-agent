import { fail, guarded } from "@/lib/server/http";
import { getStore } from "@/lib/server/store";
import { settingsSchema } from "@/lib/settings";
import { callLabel } from "@/lib/types";

export const POST = (request: Request) =>
  guarded(async () => {
    const settings = settingsSchema.safeParse(await request.json().catch(() => null));
    if (!settings.success) return fail("The voice settings are not valid. Press Reset to default.", 400);

    const store = getStore();
    const dayAgo = new Date(Date.now() - 86_400_000).toISOString();
    if ((await store.countCallsSince(dayAgo)) >= Number(process.env.MAX_CALLS_PER_DAY ?? 60)) {
      return fail("Today's demo call limit has been reached. Please try again tomorrow.", 429);
    }
    const call = await store.createCall(settings.data);
    return Response.json({ id: call.id, label: callLabel(call.number) });
  });
