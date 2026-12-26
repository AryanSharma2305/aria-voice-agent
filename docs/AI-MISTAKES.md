# What the AI got wrong

A running log. Add a line whenever Claude, or Aria, gets something wrong while you test.

| Date | What went wrong | How it was caught | Fix |
|---|---|---|---|
| 26 Dec | A web search summary said Sarvam gives ₹1,000 in free credits. | Reading Sarvam's own pricing page: it is ₹100. | Added a daily call limit and a pretend provider for development. |
| 26 Dec | The starting idea, Vapi, could not clearly change speed during a call. | Checking the brief's mid-call rule against Vapi's support threads. | Built a pipeline on Sarvam instead. |
| 26 Dec | The pretend provider Claude wrote crashed when a browser simply opened its address. | It stopped during the first test run. | It now answers plain page visits. |
| 26 Dec | Claude's first interruption code could mark the wrong reply as "interrupted". | Rereading the code before running it. | The session now remembers which transcript line belongs to the current reply. |
| | | | |
