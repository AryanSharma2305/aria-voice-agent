# Aria: a voice agent for Aura Skincare

Aria answers customer calls in the browser, in English, Hindi and Hinglish. She looks up orders, cancels them when policy allows, and hands over to a person when needed. A support manager controls how she speaks and reviews every call.

**Live app:** https://aria-voice-agent-seven.vercel.app

## How it works

```mermaid
flowchart LR
  subgraph Browser
    Mic[Microphone] --> VAD[Voice detection<br/>Silero]
    Panel[Control panel]
    Player[Audio player]
  end
  subgraph Server["Next.js on Vercel (Mumbai)"]
    T["/api/transcribe"]
    Turn["/api/turn"]
    Tools["Tools and rules"]
    End["/api/call/end"]
  end
  VAD -- "speech (WAV)" --> T
  T -- text --> Turn
  Panel -- "settings, every turn" --> Turn
  Turn --> Tools
  Turn -- "text and audio stream" --> Player
  T <--> S[Sarvam AI<br/>hearing, thinking, speaking]
  Turn <--> S
  End <--> S
  Tools <--> DB[(Supabase)]
  Turn <--> DB
  End --> DB
```

1. The browser notices when the customer stops talking and sends that clip to `/api/transcribe`.
2. The text goes to `/api/turn` with the current control panel settings.
3. The server asks the language model for a reply. If the model wants a tool, our code runs it and enforces the rules.
4. Each finished sentence is turned into speech and streamed back while the next one is still being written.
5. When the call ends, `/api/call/end` saves a structured record.

| Look here | For |
|---|---|
| `lib/server/turn.ts` | One full turn of conversation. Start reading here. |
| `lib/server/tools.ts` | The three tools and every rule about orders |
| `lib/server/prompt.ts` | Aria's instructions, tones and languages |
| `lib/server/guard.ts` | The last check on each sentence before it is spoken |
| `lib/client/call-session.ts` | Microphone, interruptions, silence, playback |
| `lib/server/record.ts` | The record written after each call |
| `lib/stats.ts` | Dashboard numbers |
| `data/aura.ts` | Policies and sample orders |

## Setup

You need Node.js 20.9 or newer, a [Sarvam AI](https://indus.sarvam.ai) key and a [Supabase](https://supabase.com) project.

1. Install: `npm install`
2. In the Supabase SQL editor, run `supabase/schema.sql`.
3. Copy `.env.example` to `.env.local` and fill it in.
4. Check the provider works with your key: `npm run check`
5. Start: `npm run dev`, then open http://localhost:3000 in Chrome.
6. Press **Reset demo data** once to load the sample orders.

To deploy, import the repository in Vercel, add the same environment variables, and deploy.

**Working without keys:** run `npm run fake` in one terminal and `npm run dev:fake` in another. A pretend provider beeps instead of talking, which is enough to work on the interface without spending credits.

**Tests:** `npm test`

## Our Section 4 option: manager dashboard

Support managers cannot listen to every call, so unhappy or unanswered customers get missed. The dashboard shows calls handled, the share Aria resolved, response time and the main reasons people call. Its most useful part is the follow-up list: calls handed to a person, left unanswered or ending badly, each with the reason and a "Mark done" button. I chose it because it turns call records into a to-do list for the team.

## Rules enforced in code

- No order details until the order ID and phone digits match. A wrong phone and an unknown order get the same reply, and five wrong tries lock the call.
- Only a verified caller can cancel, only a Processing order can be cancelled, and only after a clear yes in a later turn.
- If the customer interrupts before hearing the confirmation question, their next "yes" does not count.
- Sentences that promise a refund, or claim a cancellation that did not happen, are replaced before they are spoken.

## Known limits

- The manager pages have no login, so anyone with the link can read the mock call history and reset the demo orders.
- All visitors share the same sample orders.
- Delivery ages such as "3 days ago" are fixed demo values.
- Response time is measured from the end of the customer's speech to Aria's first sound. For order lookups that first sound may be "One moment, let me check."
- The yes/no check uses word lists, so an unusual yes makes Aria ask again. It fails on the safe side.
- Calls stop after 15 minutes, and the app accepts 60 calls a day by default to protect the free credits.
