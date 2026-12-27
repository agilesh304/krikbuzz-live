# Krikbuzz Live

A live cricket match centre. Every ball reaches every fan within a second, and a fan who drops off gets each missed ball back in order. Between balls, fans call how many runs the next over will bring, talk in a moderated chat, and ask questions that are answered only from the balls on record.

The match is simulated and never stops, so there is always something to watch.

- **Live:** https://krikbuzz-live-jol2.onrender.com
- **How it works:** [ARCHITECTURE.md](ARCHITECTURE.md)

## Test logins

| Role | Email | Password |
|---|---|---|
| Fan | `fan@krikbuzz.test` | `cricket-fan-2026` |
| Admin | `admin@krikbuzz.test` | `cricket-admin-2026` |

These work on your own copy, with the passwords set in `.env`. The fan login works on the live site too. **The live site has a different admin password, which isn't in this repo.** An admin can open the ball simulator from the home screen, or at `/match/demo/admin`.

## Run it

You need Node 22 or newer. Nothing else: without a database it uses an embedded Postgres, and without AI keys every feature falls back to plain code.

```bash
npm install
cp .env.example .env     # then set DEMO_FAN_PASSWORD and DEMO_ADMIN_PASSWORD to get the logins
npm run build
npm start                # http://localhost:3000
```

To work on the app, run `npm run dev` and `npm run dev:web` side by side and open http://localhost:5173.

[`.env.example`](.env.example) explains every setting. The ones that matter in production:

| Setting | What it's for |
|---|---|
| `DATABASE_URL` | Postgres. Without it, data is lost when the server restarts on a host without a disk |
| `JWT_SECRET` | Signs logins. The server refuses to start in production without it |
| `GROQ_API_KEY`, `GEMINI_API_KEY`, `MISTRAL_API_KEY` | Any one is enough. With more, the next one takes over when one hits its limit |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | Wicket alerts |
| `REDIS_URL` | Only for more than one server |

**Deploy:** `render.yaml` sets up a free Render web service, which asks for the settings above. **Two servers with Redis:** `docker compose up --build`, then open ports 3001 and 3002.

## Tests

```bash
npm test                                        # unit and contract tests, no set-up needed
npm run test:fanout -- https://your-link        # 50 fans on any address, about a minute
```

The contract tests start the real server and check each endpoint in the brief: 50 clients on one match, replay after a reconnect, the lock on a started over, the chat limit, a restart in the middle of a game, and two servers sharing one match. GitHub Actions runs them on every push, with a real Redis.

## Feature status

| | Feature | Status | Where |
|---|---|---|---|
| M1 | Sign-up, login, fan and admin roles checked on the server | Done | `server/auth.js` |
| M2 | Every ball stored with a sequence number, scoreboard correct to the ball | Done | `server/engine.js`, `shared/cricket.js` |
| M3 | WebSocket feed, with missed balls replayed before live ones | Done | `server/hub.js`, `web/src/lib/match-feed.js` |
| M4 | Calls for the next over, locked when it starts, scored after it, live leaderboard | Done | `server/predictions.js` |
| M5 | Fan chat, 5 messages per 10 s, abuse blocked with a 422 | Done | `server/chat.js`, `server/ai/moderation.js` |
| M6a | A line of AI commentary for each ball, never holding up the feed | Done | `server/ai/commentary.js` |
| M6b | "Ask the match", answered from stored balls or refused | Done | `server/ai/ask.js`, `facts.js`, `guard.js` |
| M7 | Phone, tablet and desktop, light and dark, loading, empty, error and offline states, keyboard and screen reader | Done | `web/src/` |
| G1 | Redis pub/sub between servers | Done, tested in CI. The live link runs one server and doesn't need it | `server/bus.js` |
| G2 | Three AI highlights at the end of each innings | Done | `server/ai/summary.js` |
| Bonus | Wicket alerts, installable app with an offline scorecard, questions by voice | Done | `server/push.js`, `web/public/sw.js`, `web/src/screens/Ask.jsx` |

**Known limits**

- Voice needs a browser with speech recognition, such as Chrome, Edge or Safari. The microphone button is hidden in others.
- On an iPhone, alerts only work after adding the app to the Home Screen. That is Apple's rule.
- Free AI plans run out. Commentary then reuses lines written earlier, and questions are matched to facts by keyword. Neither can show a wrong number.

## API notes

The endpoints and names are exactly those in the brief. These details aren't in it:

- `over` starts at 0, as in "16.3": `over: 16` is the 17th over. `GET /api/matches` returns `nextOver`, ready to send back as a prediction.
- `since=0` means "I have nothing" and starts at the first ball of the current game. Any other number returns every ball after it, even from an earlier game.
- A second call for the same over, or one for an over that has started, gets a `409`. Errors look like `{ "error": "...", "code": "OVER_LOCKED" }`.
- `POST /api/matches/:id/simulate` with an empty body bowls one ball. It also takes bodies such as `{"action": "ball", "outcome": "6"}`: `action` is `ball`, `pause`, `resume` or `pace`, and `outcome` is one of `dot 1 2 3 4 6 wicket wide noball`.
- The WebSocket also sends `hello`, `commentary`, `chat`, `over_result`, `summary` and `fans`. Balls always have `"type": "ball"` and a `seq` that goes up by one.

## AI usage log

| Tool | Used for |
|---|---|
| Claude Code (Claude Opus 5.6) | Wrote the server, the web app, the tests and these documents, working from the brief and the mock-ups in `design/` |
| Groq, Gemini and Mistral | Used by the running app for commentary, questions, summaries and moderation |

The mock-ups in design/ were made by Claude in a separate chat on 27 December 2026, from my prompts. Claude wrote them as HTML, CSS and JavaScript, then imported them into Figma.

What the AI got wrong on the way, and how it came to light:

- Two servers bowled the same ball number while one took over from the other. A test with two servers showed 17 rejected inserts. The primary key had stopped every one, and a server now steps down at the first.
- The first plan was one model call per ball. Free plans allow a fraction of that, which is why lines are written with blanks and reused.
- After a deploy without Redis, fans on the old server would have stopped getting balls until it closed. Found by reading the code again, fixed, and covered by a test.
- A second server that started in the middle of a game could miss the balls bowled before it. Found by reading the start-up code after a test run on GitHub failed, fixed, and covered by a test.
- With Redis, two servers could bowl from separate copies of the score while one took over from the other. The balls stopped adding up, and the match could get stuck at the end of an innings. The two-server test failed on GitHub and showed it. The score is now worked out from the balls every time, and the tests check that each ball follows from the one before.
- On a fresh copy the server crashed at the first start, because a folder was missing. Found by running it from scratch.
