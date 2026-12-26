# What the AI got wrong

A running log. Add a line whenever Claude, or Aria, gets something wrong while you test.

| Date | What went wrong | How it was caught | Fix |
|---|---|---|---|
| 26 Dec | A web search summary said Sarvam gives ₹1,000 in free credits. | Reading Sarvam's own pricing page: it is ₹100. | Added a daily call limit and a pretend provider for development. |
| 26 Dec | The starting idea, Vapi, could not clearly change speed during a call. | Checking the brief's mid-call rule against Vapi's support threads. | Built a pipeline on Sarvam instead. |
| 26 Dec | The pretend provider Claude wrote crashed when a browser simply opened its address. | It stopped during the first test run. | It now answers plain page visits. |
| 26 Dec | Claude's first interruption code could mark the wrong reply as "interrupted". | Rereading the code before running it. | The session now remembers which transcript line belongs to the current reply. |
| 26 Dec | Aria kept replying in Hinglish after the customer switched to English. | First conversation with the real AI. The instruction was in the prompt, but she copied her older replies. | The language is now repeated beside the customer's newest words. |
| 26 Dec | Aria said "I will cancel it" just before asking "shall I cancel it?". Nothing was cancelled, because the code waited for a yes. | Same conversation. | Told her to use tools without talking first. |
| 26 Dec | Aria used feminine Hindi (चाहती हैं) for a customer she knew nothing about. | Same conversation. | The prompt now gives neutral phrases to use. |
| 26 Dec | Aria said a shipped order cannot be cancelled, then offered to try cancelling it. | My second voice test, asking about ORD-105. The code would have refused anyway. | She is now told never to offer it when can_cancel is false. |
| 26 Dec | Replies took 2.1 to 2.5 seconds. Claude had estimated about 1.5. | The response times shown in my voice test. | Transcription starts during the pause, and database reads run at the same time. |
| | | | |
