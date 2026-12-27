// Puts the pieces together. Tests call createServer() with their own settings,
// so they run exactly what production runs.
import { createServer as createHttpServer } from 'node:http';
import { createApp } from './app.js';
import { createAuth, seedUsers } from './auth.js';
import { saveCommentary } from './ball-store.js';
import { createBus } from './bus.js';
import { createChat } from './chat.js';
import { openDatabase } from './db.js';
import { Hub } from './hub.js';
import { createLimiter } from './limiter.js';
import { GAMES_KEPT, LiveMatch } from './live-match.js';
import { createPredictions } from './predictions.js';
import { createPush } from './push.js';
import { createAsk } from './ai/ask.js';
import { createCommentary } from './ai/commentary.js';
import { createLLM } from './ai/llm.js';
import { createModeration } from './ai/moderation.js';
import { createSummary } from './ai/summary.js';

const MATCHES = [
  { id: 'demo', teamA: 'KON', teamB: 'DEC', loops: true },
  { id: 'exhibition', teamA: 'ARA', teamB: 'MAL', loops: false }, // starts when an admin says so
];

const HTTP_VIEWER_MS = 60_000;

/** Work that must not hold up the feed. Errors are logged and go no further. */
const inBackground = (name, work) => work.catch((error) => console.error(`[${name}]`, error.message));

export async function createServer(config) {
  // Tests pass their own database and bus to run two servers side by side.
  const db = config.db ?? await openDatabase(config);
  const bus = config.bus ?? await createBus(config.redisUrl);
  const limiter = createLimiter(bus.redis);
  const llm = config.llm ?? createLLM({ keys: config.aiKeys });
  const hub = new Hub();
  const matches = new Map();
  let lastRead = 0; // when somebody last read the balls over HTTP

  await seedUsers(db, config.demoUsers);
  for (const { id, teamA, teamB, loops } of MATCHES) {
    await db.query('INSERT INTO matches (id, team_a, team_b, loops) VALUES ($1, $2, $3, $4) ON CONFLICT (id) DO NOTHING', [id, teamA, teamB, loops]);
  }

  const auth = createAuth({ db, limiter, jwtSecret: config.jwtSecret });
  const predictions = createPredictions({ db });
  const push = createPush({ db, vapid: config.vapid });
  const chat = createChat({ db, limiter, moderate: createModeration({ llm }), publish: bus.publish });
  const summarise = createSummary({ llm });
  const commentary = createCommentary({
    db,
    llm,
    isWatched: () => Date.now() - lastRead < HTTP_VIEWER_MS || [...matches.keys()].some((id) => hub.fanCount(id) > 0),
    async onLine(ball, text, source) {
      await saveCommentary(db, ball, text, source);
      bus.publish({ type: 'commentary', matchId: ball.matchId, seq: ball.seq, commentary: text, commentarySource: source });
    },
  });

  // ---- After each ball ----
  // Only the server that bowled it does this. The ball is already on its way to
  // every fan, and nothing here is awaited, so none of it can slow the feed.
  function afterBall(live, ball) {
    const balls = live.log.currentGame();
    const ended = live.endings(ball);
    commentary.add(ball, balls);
    if (ball.wicket) inBackground('push', push.announceWicket(ball));
    if (ended.over) inBackground('predictions', finishOver(live, ball, balls));
    if (ended.innings) inBackground('summary', finishInnings(live, ball, balls));
    if (ended.game) inBackground('results', finishGame(live, ball));
  }

  async function finishOver(live, ball, balls) {
    await predictions.settle(live);
    const leaders = await predictions.leaderboard(live.match.id, { game: ball.game, limit: 10 });
    bus.publish({ type: 'over_result', matchId: ball.matchId, ...predictions.overResult(ball, balls), leaders });
  }

  async function finishInnings(live, ball, balls) {
    const { highlights, source } = await summarise(balls, ball.innings);
    await db.query(
      `INSERT INTO innings_summaries (match_id, game, innings, highlights, source) VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING`,
      [ball.matchId, ball.game, ball.innings, JSON.stringify(highlights), source],
    );
    bus.publish({ type: 'summary', matchId: ball.matchId, game: ball.game, innings: ball.innings, highlights, source });
  }

  async function finishGame(live, ball) {
    const { winner, summary, innings } = live.resultOf(ball.game);
    await db.query(
      `INSERT INTO results (match_id, game, winner, summary, innings) VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING`,
      [ball.matchId, ball.game, winner, summary, JSON.stringify(innings)],
    );
    await push.endGame(ball.matchId, ball.game);
    // The demo never stops, so old deliveries have to go or the disk fills up.
    await db.query('DELETE FROM balls WHERE match_id = $1 AND game <= $2', [ball.matchId, ball.game - GAMES_KEPT]);
    await db.query('DELETE FROM innings_summaries WHERE match_id = $1 AND game <= $2', [ball.matchId, ball.game - GAMES_KEPT]);
  }

  // ---- Messages, from this server or from another through Redis ----
  bus.onMessage((message) => {
    const live = matches.get(message.matchId);
    if (!live) return;
    if (message.type === 'ball') return live.receive(message);
    if (message.type === 'command') return void (live.engine.leading && inBackground('simulate', runCommand(live, message)));
    if (message.type === 'commentary') live.log.setCommentary(message.seq, message.commentary, message.commentarySource);
    hub.broadcast(message.matchId, message);
  });

  // ---- What an admin can tell the simulator ----
  async function runCommand(live, { action, outcome, seconds }) {
    const { engine } = live;
    if (action === 'ball') return engine.bowlNow(outcome);
    // The demo has to be live whenever somebody looks, so a pause ends by itself.
    if (action === 'pause') engine.pause(live.match.loops ? 30_000 : Infinity);
    if (action === 'resume') engine.resume();
    if (action === 'pace') engine.intervalMs = seconds * 1000;
    return null;
  }

  /** Runs it here if this server bowls, or passes it to the one that does. */
  async function simulate(live, command) {
    if (live.engine.leading) return { ball: await runCommand(live, command), forwarded: false };
    bus.publish({ type: 'command', matchId: live.match.id, ...command });
    return { ball: null, forwarded: true };
  }

  const app = createApp({
    db, matches, hub, limiter, auth, predictions, chat, push, simulate,
    ask: createAsk({ llm }),
    noteRead: () => { lastRead = Date.now(); },
  });
  const http = createHttpServer(app);
  hub.attach(http);

  return {
    db, matches, hub,
    async start(port = 0) {
      await commentary.load();
      for (const row of await db.query('SELECT * FROM matches')) {
        const match = { id: row.id, teamA: row.team_a, teamB: row.team_b, loops: row.loops };
        const live = new LiveMatch({ db, bus, hub, match, intervalMs: config.ballIntervalMs, random: config.random, afterBall });
        await live.load();
        await predictions.settle(live); // overs that finished while the server was down
        // Only now can it take balls from other servers. Any that went by while it
        // was loading show up as a gap, and gaps are filled from Postgres.
        matches.set(match.id, live);
        hub.addMatch(live);
      }
      await new Promise((resolve) => http.listen(port, resolve));
      for (const live of matches.values()) await live.engine.begin();
      inBackground('commentary', commentary.stockUp());
      return http.address().port;
    },
    async stop() {
      for (const live of matches.values()) await live.engine.close();
      hub.close();
      http.closeAllConnections();
      await new Promise((resolve) => http.close(resolve));
      limiter.stop();
      if (!config.bus) await bus.close();
      if (!config.db) await db.close();
    },
  };
}
