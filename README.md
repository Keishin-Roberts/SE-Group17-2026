# SE-Group17-2026

Steve Jobs Chat is a fictional conversation built with React and Express. The server selects replies from JSON using the current message, the previous turn and the session mood.

## Before you start

Install Git and Node.js. Use Node.js **24.15 or newer within the 24.x release line** so you can run the app and its tests. The Node.js installer includes npm. Make sure your GitHub account can access the repository before cloning it. [Get Git](https://git-scm.com/downloads) · [Get Node.js](https://nodejs.org/en/download)

Open Terminal on macOS or Linux, or PowerShell on Windows. Run these commands one at a time to check your tools are available.

```bash
git --version
node --version
npm --version
```

In a folder where you want to keep the project, run these commands to download it and enter the project folder.

```bash
git clone https://github.com/Keishin-Roberts/SE-Group17-2026.git
cd SE-Group17-2026
```

If you already downloaded the repository, open a terminal in the `SE-Group17-2026` folder and start below.

## Start the backend

In the terminal at the project root (`SE-Group17-2026`), run the following commands.

```bash
cd backend
npm install
npm start
```

Open [http://localhost:3000/api/health](http://localhost:3000/api/health) to check that Express is running. You should see `{"status":"ok"}`. Keep this terminal open while using the chat or running the API tests.

## Start the frontend

Open a second terminal in the project root and run the following commands.

```bash
cd front
npm install
npm run dev
```

Open the local address shown in the terminal (usually http://localhost:5173/). Press `Ctrl+C` in each terminal to stop both servers.

## Check the frontend

From the project root, run these commands after installing the frontend dependencies.

```bash
cd front
npm test
npm run lint
npm run build
```

Vitest and React Testing Library run the app in jsdom with simulated network responses and timers. The tests cover the reset button, drafts, validation, keyboard focus, timer settings, withdrawal and starting over. Check layout separately in a browser. At 1024 × 768 the chat should leave the face visible on the right.

## Run the backend tests

After installing the backend dependencies, run the commands below from the project root. Neither test suite needs the frontend.

### Chat and session tests

These tests start their own temporary servers. They check conversation logic, mood changes, input validation and inactivity.

```bash
node --test backend/chat-policy.test.js backend/chat-mood-replies.test.js backend/withdrawal.test.js
```

### API tests

Start the backend on port 3000 as described above. In a separate terminal at the project root, run the following command.

```bash
node backend/test-api.js
```

The script sends requests to the running server and prints the number of passed and failed checks at the end.

## Chat behaviour for issue #7

These rules define the behaviour for the greeting, mood-based replies and withdrawal work in [issue #7](https://github.com/Keishin-Roberts/SE-Group17-2026/issues/7).

| Current mood | Reply tone | Total inactivity before withdrawal |
| --- | --- | --- |
| 0–49 | Negative | 30 seconds |
| 50–59 | Neutral | 60 seconds |
| 60–100 | Positive | 90 seconds |

- **Reply order.** Select the tone using the session mood before processing the current message. Apply the message's mood change afterwards and return the updated mood with the reply.
- **Follow-up questions.** Every factual topic and idea-feedback topic has a specific invitation to a related subject in `backend/data/follow-ups.json`. Steve remembers the offer for that session; a short affirmative answer accepts it, while declining or asking about another subject clears or replaces it. The linked questions avoid immediately bouncing between two topics. Social replies, inactivity warnings and withdrawal do not need an additional question.
- **Choosing a subject.** Greetings and general guidance offer a named list of supported topics, in a consistent order. The user can name a subject or say “the first one”, “option two”, or “which one?”. Contextual replies such as “like what?” and “I'm still here” are also handled; acknowledging an inactivity warning does not accept the outstanding topic offer.
- **Idea continuity.** Asking for “another one” after a generated idea draws another from the same idea area, preserving the existing non-repeating deck. A request for more explanation offers practical prototype guidance without claiming to understand an arbitrary free-form product description.
- **Inactivity.** Show one warning ten seconds before the selected withdrawal time. If the user remains inactive for those ten seconds, show a final reply, set mood to 0 and end the session. Inactivity does not otherwise reduce mood, and withdrawal is no longer random.
- **Insults.** The first direct insult costs 15 mood and gets a warning while the resulting mood is above 10. The second direct insult in the same session ends the chat at any mood. Steve uses the same two warnings and farewell across moods. Ordinary messages, apologies and mood resets preserve the count. A new session starts at zero insults.
- **Low mood.** When a chat message lowers mood to 10 or below, Steve gives a farewell, ends the session and sets mood to 0. This applies to insults and ordinary messages.
- **Typing and unfinished drafts.** The greeting does not start the timer. With the timer enabled, the first countdown starts when Steve finishes answering the first user message. Later replies start a new countdown. Editing the draft, including pasting or deleting text, starts a fresh countdown and cancels the current warning stage. An unfinished draft can still time out if it is not edited. Suspend the countdown while Steve's reply is pending.
- **Inactive tabs.** Time spent in a hidden tab counts. Check elapsed time when the tab becomes active if the browser delayed the timer, and handle an overdue event once.
- **Refresh.** A page reload starts a new session with a fresh ID and mood 50. Clear the old transcript, draft and timer state. Show one greeting and wait for the first exchange.
- **Reset mood.** This restores the score to 50 in the current chat. It keeps the transcript, unfinished draft, last offer and remaining ideas. Try asking about the Apple Watch, clicking Reset mood and replying “yes”. Steve should continue with the original iPhone.
- **Ended sessions.** The server rejects messages and resets for an ended session. Choose Start a new session to begin again.

