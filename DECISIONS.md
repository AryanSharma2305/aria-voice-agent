# Decisions

## Who uses this

- **The customer:** Someone calling in who just wants a fast, accurate answer in a language they are comfortable speaking.
- **The support manager at Aura:** The person configuring how Aria sounds and keeping an eye on which calls need to be handed off to a human agent.

## Three choices, and what I rejected

### 1. Building a custom pipeline with Sarvam AI instead of using Vapi

A core requirement is letting the user adjust the voice speed mid-call. Based on Vapi's support threads, voice settings generally get locked in once a call starts. By wiring up my own pipeline, every sentence gets sent as an individual text-to-speech request, and the current settings travel with every turn, so any change to the speed slider kicks in on Aria's very next reply. Sarvam was also the better fit because it supports natural Hindi-English voices and handles Hinglish speech-to-text well.

**The trade-off:** Giving up Vapi meant I had to build call interruptions, silence detection, and the audio playback queue myself.

### 2. Enforcing business rules in code, not just in the system prompt

The `cancel_order` function checks that the caller is verified, checks the current order status, and checks for a clear "yes" directly in code. The LLM can only request a cancellation; the code decides whether it happens. I avoided leaving this purely to prompt engineering because language models can be persuaded or tricked into bypassing rules.

**The trade-off:** Because the confirmation check relies on word lists, Aria can miss an unusual way of saying yes and ask the customer to confirm twice.

### 3. Using standard HTTP requests instead of a WebSocket server

The browser listens for when the user stops speaking and sends a single audio clip over a standard web request. This setup runs on Vercel's free tier without needing to maintain persistent server connections. I ruled out real-time streaming transcription because it requires a server that stays connected throughout the call.

**The trade-off:** Waiting for a full clip before transcribing adds a slight delay. To mask that latency, the browser fires off the audio 200 ms into a pause. If the user only paused to think and keeps talking, the browser discards that early transcript, which means some clips end up getting transcribed twice.

## One thing the AI got wrong, and how I caught it

I was testing Aria by voice and asked her to cancel order 105. This order was already shipped. I gave the digits 7345 and she checked the order. She correctly said it cannot be cancelled and that I can refuse it at delivery. But then she asked, "क्या मैं इसे cancel करने की कोशिश करूँ?" (should I try to cancel it?).

This was wrong because she had just said it is not possible. A real customer would get confused or think there is still a chance. I found it in the transcript of my test call, when I went through it with Claude.

The order was never at risk, because `cancel_order` refuses any order that is not in Processing. So the fix was only in the prompt: if an order cannot be cancelled, Aria must say it once and never offer to try. We ran the same conversation again and she refused properly each time.

What I learned: the prompt controls how Aria talks, but the code must control what she can do.

## What would break first with 50 calls at once

Sarvam's API rate limit would hit a wall first. The pay-as-you-go tier caps the entire account at 150 text-to-speech requests per minute.

If a caller speaks roughly every 10 seconds and Aria replies with two sentences each time, one active call generates about 12 of those requests a minute. At 50 concurrent calls, that jumps to around 600 requests a minute. In practice, just 12 active callers would max out the quota, causing Aria to show "busy" errors, and any free credits would burn through quickly.

**How I would fix it first:** Upgrade the API tier and put a request queue in front of it, then batch short sentences together into a single speech request instead of sending them one by one.
