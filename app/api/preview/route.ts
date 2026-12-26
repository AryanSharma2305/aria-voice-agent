// A short voice sample for the control panel. Cached, so repeat clicks cost no credits.
import { fail, guarded } from "@/lib/server/http";
import { speak } from "@/lib/server/sarvam";
import { VOICES } from "@/lib/settings";

export const GET = (request: Request) =>
  guarded(async () => {
    const query = new URL(request.url).searchParams;
    const voice = VOICES.find((v) => v.id === query.get("voice"));
    const speed = Math.round(Number(query.get("speed")) * 20) / 20;
    if (!voice || !(speed >= 0.7 && speed <= 1.3)) return fail("Unknown voice or speed.", 400);

    const parts: Uint8Array[] = [];
    for await (const chunk of await speak("Hi, मैं Aria हूँ, Aura Skincare से। How can I help you today?", { voice: voice.id, speed })) {
      parts.push(chunk);
    }
    return new Response(Buffer.concat(parts), {
      headers: { "Content-Type": "audio/pcm", "Cache-Control": "public, max-age=86400, s-maxage=2592000" },
    });
  });
