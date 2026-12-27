-- Runs on every boot, so every statement has to be safe to repeat.

CREATE TABLE IF NOT EXISTS users (
  id            SERIAL PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE CHECK (email = lower(email)),
  name          TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'fan' CHECK (role IN ('fan', 'admin')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS matches (
  id         TEXT PRIMARY KEY,
  team_a     TEXT NOT NULL,                    -- bats first
  team_b     TEXT NOT NULL,
  loops      BOOLEAN NOT NULL DEFAULT false,   -- true: starts a new game as soon as one ends
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- One row per delivery. `seq` never goes back, even when the demo match loops:
-- `game` says which loop a ball belongs to. The primary key is what makes it
-- impossible for two servers to store two different balls under one number.
CREATE TABLE IF NOT EXISTS balls (
  match_id          TEXT NOT NULL REFERENCES matches (id),
  seq               INTEGER NOT NULL CHECK (seq > 0),
  game              INTEGER NOT NULL,
  innings           SMALLINT NOT NULL CHECK (innings IN (1, 2)),
  over_no           SMALLINT NOT NULL CHECK (over_no BETWEEN 0 AND 19),
  ball_no           SMALLINT NOT NULL CHECK (ball_no BETWEEN 1 AND 6),
  batting           TEXT NOT NULL,
  bowling           TEXT NOT NULL,
  striker           TEXT NOT NULL,
  non_striker       TEXT NOT NULL,
  bowler            TEXT NOT NULL,
  bat_runs          SMALLINT NOT NULL,
  extras            SMALLINT NOT NULL,
  extra_type        TEXT CHECK (extra_type IN ('wide', 'noball', 'legbye')),
  legal             BOOLEAN NOT NULL,
  free_hit          BOOLEAN NOT NULL,
  wicket_kind       TEXT,
  wicket_fielder    TEXT,
  zone              TEXT NOT NULL,
  kmh               SMALLINT NOT NULL,
  score             SMALLINT NOT NULL,         -- after this ball
  wickets           SMALLINT NOT NULL,
  legal_balls       SMALLINT NOT NULL,
  target            SMALLINT,
  commentary        TEXT,                      -- filled in after the ball has gone out
  commentary_source TEXT CHECK (commentary_source IN ('ai', 'ai-reused', 'plain')),
  created_at        TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (match_id, seq)
);

CREATE TABLE IF NOT EXISTS results (
  match_id TEXT NOT NULL REFERENCES matches (id),
  game     INTEGER NOT NULL,
  winner   TEXT,                               -- null for a tie
  summary  TEXT NOT NULL,
  innings  JSONB NOT NULL,                     -- [{ team, score, wickets, overs }]
  ended_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (match_id, game)
);

-- The UNIQUE constraint is the "one prediction per fan per over" rule.
CREATE TABLE IF NOT EXISTS predictions (
  id         SERIAL PRIMARY KEY,
  match_id   TEXT NOT NULL REFERENCES matches (id),
  game       INTEGER NOT NULL,
  innings    SMALLINT NOT NULL,
  over_no    SMALLINT NOT NULL,
  user_id    INTEGER NOT NULL REFERENCES users (id),
  bucket     TEXT NOT NULL CHECK (bucket IN ('0-5', '6-10', '11+')),
  runs       SMALLINT,                         -- null until the over is finished
  points     SMALLINT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (match_id, game, innings, over_no, user_id)
);

CREATE TABLE IF NOT EXISTS chat_messages (
  id         SERIAL PRIMARY KEY,
  match_id   TEXT NOT NULL REFERENCES matches (id),
  user_id    INTEGER NOT NULL REFERENCES users (id),
  text       TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS chat_by_match ON chat_messages (match_id, id DESC);

CREATE TABLE IF NOT EXISTS innings_summaries (
  match_id   TEXT NOT NULL REFERENCES matches (id),
  game       INTEGER NOT NULL,
  innings    SMALLINT NOT NULL,
  highlights JSONB NOT NULL,                   -- three of { title, text, fact }
  source     TEXT NOT NULL,
  PRIMARY KEY (match_id, game, innings)
);

-- Lines the model has written, with blanks for the names. See ai/commentary.js.
CREATE TABLE IF NOT EXISTS commentary_lines (
  situation TEXT NOT NULL,
  line      TEXT NOT NULL,
  PRIMARY KEY (situation, line)
);

CREATE TABLE IF NOT EXISTS push_subscriptions (
  endpoint     TEXT PRIMARY KEY,
  match_id     TEXT NOT NULL REFERENCES matches (id),
  game         INTEGER NOT NULL,               -- alerts stop when this game ends
  subscription JSONB NOT NULL
);

-- Only the server holding the lease for a match bowls its balls.
CREATE TABLE IF NOT EXISTS leases (
  name       TEXT PRIMARY KEY,
  holder     TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL
);
