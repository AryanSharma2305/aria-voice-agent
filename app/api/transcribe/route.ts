// Audio in, text out.
import { fail, findLiveCall, guarded } from "@/lib/server/http";
import { transcribe } from "@/lib/server/sarvam";
import { LANGUAGES } from "@/lib/settings";

const MAX_BYTES = 1_000_000; // about 30 seconds, which is also Sarvam's limit

export const POST = (request: Request) =>
  guarded(async () => {
    const form = await request.formData().catch(() => null);
    const audio = form?.get("audio");
    if (!(audio instanceof Blob) || audio.size === 0) return fail("No audio was received.", 400);
    if (audio.size > MAX_BYTES) return fail("That was a long message. Please say it in shorter parts.", 413);
    if (!(await findLiveCall(form?.get("call_id")))) return fail("This call has ended. Please start a new one.", 410);

    const language = LANGUAGES.find((l) => l === form?.get("language")) ?? "Auto-detect";
    return Response.json({ text: await transcribe(audio, language, request.signal) });
  });
