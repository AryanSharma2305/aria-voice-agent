# Decisions

> DRAFT NOTES. The brief asks for this page in your own words. Rewrite each part, then delete this line.

## Who uses this

- The customer: wants a quick, correct answer in their own language.
- The support manager at Aura: sets how Aria sounds and checks which calls need a person.

## Three choices, and what I rejected

**1. Sarvam AI with my own pipeline, not Vapi.**
Speed must change in the middle of a call. Vapi's support threads mostly say voice settings cannot change during a call. With my own pipeline every sentence is a separate speech request, so the slider applies to the next reply. Sarvam also has Hindi-English voices and a speech-to-text mode for Hinglish.
Cost of this choice: I had to build interruptions, silence handling and the audio queue myself.

**2. Rules in code, not only in the prompt.**
`cancel_order` checks the caller, the status and a clear yes by itself. The AI can only ask. I rejected relying on the prompt because a model can be talked into things.
Cost of this choice: the yes check uses word lists, so Aria sometimes asks twice.

**3. Plain web requests, not a WebSocket server.**
The browser detects the end of speech and sends one clip. This runs on Vercel's free plan with nothing to keep alive. I rejected live streaming transcription because it needs a server that stays connected.
Cost of this choice: a clip must be sent before it can be transcribed. To hide that wait, the browser sends it 200 ms into the pause and throws the result away if the customer carries on, so some clips are transcribed twice.

## One thing the AI got wrong, and how I caught it

_Write about one you saw yourself while testing. Candidates are in docs/AI-MISTAKES.md._

## What would break first with 50 calls at once

Sarvam's rate limit. The pay-as-you-go plan allows 150 speech requests a minute for the whole account. A caller speaking every 10 seconds with two-sentence replies makes about 12 a minute, so 50 callers need about 600. Around 12 busy callers would reach the limit, and Aria would show "busy" errors. The free credits would also run out quickly.
First fix: a higher plan and a queue, then joining short sentences into one speech request.
