// The customer's text in; a live stream of Aria's text, audio and tool events out.
import { z } from "zod";
import { fail, findLiveCall, guarded } from "@/lib/server/http";
import { getStore } from "@/lib/server/store";
import { friendlyError, runTurn } from "@/lib/server/turn";
import { settingsSchema } from "@/lib/settings";
import type { TurnEvent } from "@/lib/types";

export const maxDuration = 60;

const bodySchema = z.object({
  call_id: z.uuid(),
  kind: z.enum(["greeting", "speech", "checkin", "goodbye"]),
  text: z.string().max(1500),
  heard: z.string().max(5000).nullable(),
  settings: settingsSchema,
});

export const POST = (request: Request) =>
  guarded(async () => {
    const body = bodySchema.safeParse(await request.json().catch(() => null));
    if (!body.success) return fail("That request was not valid.", 400);
    if (body.data.kind === "speech" && !body.data.text.trim()) return fail("No words were received.", 400);
    // Fetch both at once, because every wait is heard as silence.
    const store = getStore();
    const [call, messages] = await Promise.all([findLiveCall(body.data.call_id), store.listMessages(body.data.call_id)]);
    if (!call) return fail("This call has ended. Please start a new one.", 410);

    const stop = new AbortController();
    request.signal.addEventListener("abort", () => stop.abort());

    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const encoder = new TextEncoder();
        const send = (event: TurnEvent) => {
          if (!stop.signal.aborted) controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
        };
        try {
          await runTurn(store, call, messages, body.data, send, stop.signal);
        } catch (error) {
          if (!stop.signal.aborted) {
            console.error(error);
            send({ type: "error", message: friendlyError(error) });
          }
        }
        if (!stop.signal.aborted) controller.close();
      },
      cancel: () => stop.abort(), // the browser hung up or the customer interrupted
    });
    return new Response(stream, {
      headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store, no-transform" },
    });
  });
