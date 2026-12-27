# Architecture

One Node process serves the API, the WebSocket feed and the built React app. Postgres is the record of everything. Redis is optional and only needed to run more than one server.

```mermaid
flowchart LR
  subgraph fan["Fan's browser"]
    ui["React app"] --- feed["Match feed<br/>remembers the last seq"]
    sw["Service worker<br/>offline copy, alerts"]
  end
  subgraph server["Node server (one or more)"]
    engine["Engine<br/>bowls a ball every 2.5 s"] -->|2. publish| bus["Bus"]
    bus -->|3. deliver| log["Ball log<br/>last two games in memory"]
    log --> hub["WebSocket hub"]
    api["HTTP API<br/>auth, calls, chat, ask"]
    after["After the ball<br/>commentary, scoring, alerts"]
    bus -.->|not awaited| after
  end
  engine -->|1. store first| pg[("Postgres")]
  hub ==>|ball, chat, results| feed
  ui -->|HTTP| api
  api --> pg
  after --> pg
  after -->|JSON in, checked by code| llm["Groq, Gemini or Mistral"]
  after -->|Web Push| sw
  bus <-->|pub/sub| redis[("Redis, optional")] <--> other["Other servers"]
```

| Where | What lives there |
|---|---|
| `server/engine.js`, `server/simulator.js` | When to bowl, who may bowl, and what the ball is |
| `server/hub.js`, `server/ball-log.js`, `server/bus.js` | Replay, fan-out, and messages between servers |
| `server/predictions.js`, `server/chat.js`, `server/auth.js` | The rules for calls, chat and logins |
| `server/ai/` | Everything that talks to a model, and the code that checks it |
| `shared/` | Cricket rules used by both server and browser, so they can't disagree on a score |
| `web/src/lib/match-feed.js` | The browser's end of the feed |

## Life of a ball

1. The engine works out the next ball from the state of the game and **stores it**. The primary key is `(match_id, seq)`.
2. Only then is it published. A ball that a fan has seen can always be replayed, because it was in the database first.
3. The hub turns it into text once and sends that text to every socket.
4. Commentary, scoring and alerts start after that and are never awaited. If a model is slow or down, the feed doesn't notice.

`seq` counts up forever. The demo loops, and `game` says which loop a ball belongs to, so "every ball after seq" keeps working from one game to the next.

## Reconnecting without a gap

The browser remembers the last `seq` it saw and reconnects with `/ws?matchId=demo&since=<seq>`. In `Hub.join`, the server:

1. loads balls from Postgres, but only if the fan has been away for longer than the two games kept in memory;
2. then, **in one synchronous block**, reads the missed balls from memory, sends them, and adds the socket to the room.

Node runs one thing at a time. No ball can go out between "read what was missed" and "join the room", so nothing is lost and nothing arrives twice. The browser also ignores any `seq` it has already seen, and puts live balls in the same queue as missed ones, so the score never runs ahead of the replay.

A phone that loses signal doesn't say goodbye. The server pings every 25 s and drops sockets that don't answer. The browser hears something at least every 5 s and reconnects after 12 s of silence, with a random delay so that everyone doesn't come back in the same instant.

## Data model

```mermaid
erDiagram
  matches ||--o{ balls : "match_id"
  matches ||--o{ results : "one per game"
  matches ||--o{ innings_summaries : "two per game"
  matches ||--o{ chat_messages : ""
  matches ||--o{ predictions : ""
  matches ||--o{ push_subscriptions : ""
  users ||--o{ predictions : "one per over"
  users ||--o{ chat_messages : ""
  balls {
    text match_id PK
    int seq PK "never goes back"
    int game "which loop"
    int innings
    int over_no "0 to 19"
    int bat_runs
    int extras
    bool legal
    text wicket_kind
    int score "after this ball"
    text commentary
  }
  predictions {
    text match_id "unique with the next four"
    int game
    int innings
    int over_no
    int user_id
    text bucket
    int points "null until scored"
  }
  users {
    text email UK
    text password_hash "scrypt"
    text role "fan or admin"
  }
```

Two more tables have no foreign keys: `leases` (which server bowls) and `commentary_lines` (lines the model has written, kept for reuse). The full schema is in [`server/schema.sql`](server/schema.sql).

The scoreboard isn't stored as a table of its own. It is worked out from the balls by `shared/cricket.js`, on the server and in the browser. There is no second copy to go stale.

**Rules the database enforces**, so they hold however many requests arrive at once:

- One call per fan per over: a `UNIQUE` constraint.
- No calls after an over starts: the `INSERT` has a `NOT EXISTS (a ball in that over or a later one)`.
- One ball per number: the primary key. A second server that tries to bowl the same ball gets an error and steps down.

## How the AI is kept from inventing numbers

The model never sees raw data and is never trusted with a number.

**Ask the match** (`server/ai/ask.js`)

1. Code counts everything worth knowing from the stored balls and writes it as short facts with ids (`facts.js`), for example `[top_scorer] Top scorer of the match: T. Barve (Konkan Tides) with 55 off 37 balls.`
2. The model gets the question and the facts. It must answer from them and cite the ids it used, or say the facts don't answer the question.
3. `guard.js` checks each number and player in the answer against the cited facts, part by part, so swapping two players' scores is caught too.
4. If the check fails, the sentence is thrown away and the facts are shown as they are. If the model says it can't answer, the fan gets a refusal.

**The innings summary** works the same way: one cited fact per highlight, checked one by one.

**Commentary** gives the model even less room. It is asked for lines with blanks, such as `{batter} drives it hard towards cover for four`. A line with a digit, a name or the wrong outcome is thrown away. Code fills in the blanks from the ball and adds landmarks such as a fifty itself.

**What it can't promise:** the guard checks numbers and names, not meaning. A sentence that uses the right numbers but describes them wrongly could get through. Showing the cited facts under each answer is the backstop.

**Chat moderation** checks a word list first and then a model. If no model answers within 2.5 s, the word list decides alone.

Free AI plans have small limits, so each job has a list of models (`llm.js`). One that fails or hits its limit rests, and the next one is used. With none left, every feature still works from code alone.

## More than one server

Any number of servers can run, but only one may bowl. It holds a lease in Postgres and renews it every 3 s. If it dies, the lease runs out after 10 s and another takes over. A server that has just started takes the lease at once, so a deploy hands over without a pause.

- Redis pub/sub carries balls, chat and results to the other servers.
- Pub/sub may lose messages. A jump in `seq` shows a loss, and the server fills it from Postgres.
- During a takeover both servers may bowl for up to 3 s. The match still adds up: each ball is worked out from the balls before it, never from a separate copy of the score, and the primary key refuses a second ball with the same number.
- If Redis is down or not used, the other servers read new balls from Postgres every 3 s. Balls still arrive, only later.
- The chat limit counts in Redis when there is one, so it holds across servers.

`docker compose up --build` runs two servers with Postgres and Redis.

## Trade-offs

| Choice | Why | What it costs |
|---|---|---|
| One process for API, feed and site | One free service to run, no cross-origin set-up, a feed that is easy to reason about | They share one CPU: a heavy request could delay a ball |
| Store the ball, then send it | A fan never sees a ball that can't be replayed | One database write is added to the delay |
| The browser works out the score from the balls | Live, replayed and offline scores all come from the same code | The first load fetches the whole game, about 10 KB compressed |
| Calls are accepted for any over that hasn't started | The API stays simple to use | The app only offers the next over |
| Commentary lines are reused | A ball every 2.5 s is about 34,000 a day, far beyond any free AI plan | The same wording can come round again. `commentarySource` says `ai-reused` when it does |
| SQL statements are sent once and then reused by name, and a tab that has been hidden for 5 minutes stops listening | The free host allows 5 GB of outgoing traffic a month. The app itself needs about 1.2 GB, and each fan watching about 1.4 MB an hour | Coming back to a hidden tab loads the match again instead of replaying it |
| Only the last 10 games keep their balls | The demo runs all month on a 500 MB database | Older games keep only their result, calls and points |
| Login tokens last 7 days and can't be cancelled | No session table | The role is read from the database on each request, so taking away admin rights works at once |
| Plain JavaScript, few libraries | Less to build and less to explain | Shapes are checked by tests, not by types |
| Certificate of the hosted database isn't verified | Hosted Postgres signs its own, and shipping it would tie the code to one host | Encrypted, but not proof against someone impersonating the database inside the host's network |

## What breaks first at 100,000 fans

Measured on a laptop, one process with 2,000 fans on the same machine delivered every ball within 136 ms from first fan to last, using about 9 KB of memory per fan. A ball is about 525 bytes.

1. **Fan-out on one process.** Sending is a loop over sockets. At that rate the last of about 20,000 fans would wait a second, and 100,000 would wait about five. A free server with a tenth of a CPU gets there far sooner.
   *Fix:* more servers behind a load balancer. The code for this exists: Redis, the lease and gap filling. At 10,000 fans each, that is ten servers.
2. **Chat.** A ball goes out once per 2.5 s, but every message goes to everyone. 100 messages a second to 100,000 fans is 10 million sends a second.
   *Fix:* split chat into rooms and send messages in batches a few times a second.
3. **Everyone reconnecting at once** after a restart. The replay comes from memory, so Postgres is safe, but the handshakes aren't free.
   *Fix:* restart servers one at a time and spread reconnects over a longer time than the 8 s used now.
4. **Calls and the leaderboard.** 100,000 calls in one over is about 6,600 inserts a second, and the leaderboard adds up every call each time.
   *Fix:* insert in batches, and keep running totals per fan instead of adding up.
5. **AI questions.** One model call per question doesn't survive a crowd.
   *Fix:* many fans ask the same thing, so keep the answer for each question until the next ball.

Postgres isn't on this list for the feed itself. It stores one ball every 2.5 s however many fans watch.
