# SE-Group17-2026

A conversational application of a historical figure.

## Start the frontend

Install [Node.js and npm](https://nodejs.org/) if you do not already have them. From the project folder, run:

```bash
cd front
npm install
npm run dev
```

Open the local address shown in the terminal (usually http://localhost:5173/). Press `Ctrl+C` in the terminal to stop the development server.

## Chat behaviour for issue #7

These rules define the behaviour for the greeting, mood-based replies and withdrawal work in [issue #7](https://github.com/Keishin-Roberts/SE-Group17-2026/issues/7).

| Mood before the event | Reply tone | Withdrawal chance after the warning |
| --- | --- | --- |
| 0–49 | Negative | 60% |
| 50–59 | Neutral | 30% |
| 60–100 | Positive | 10% |

- **Reply order.** Select the tone using the session mood before processing the current message. Apply the message's mood change afterwards and return the updated mood with the reply.
- **Missed replies.** The first timeout in a streak always shows a warning and lowers mood by 10, bounded at 0. On each later timeout, use the mood at the start of that timeout to decide whether Steve leaves. If he stays, show an inactivity reply, apply the same mood penalty and restart the timer. If he leaves, show a final reply using that tone, set the mood to 0 and stop the timer. A successfully accepted user message resets the warning streak.
- **Typing and unfinished drafts.** Start a 60-second countdown after the greeting or a reply appears. Editing the draft, including pasting or deleting text, restarts the full countdown. An unfinished draft stays in the input and can time out after 60 seconds without edits. A message accepted before the deadline takes precedence over the pending timeout. Suspend the countdown while Steve's reply is pending.
- **Inactive tabs.** Time spent in a hidden tab counts. Use elapsed time to check the deadline when the tab becomes active again if the browser delayed the timer. Handle the overdue timeout once and start the next countdown from the resulting warning or reply.
- **Refresh.** A page reload starts a new session with a fresh ID and mood 50. Clear the old transcript, draft and timer state. Show one greeting when the new session starts, then start its countdown.

Run the mood and withdrawal policy checks from the repository root with `node --test backend/chat-policy.test.js`.


