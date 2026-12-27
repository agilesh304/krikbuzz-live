// The HTTP API. Express 5 passes errors from async handlers to the error
// handler at the bottom, so routes can simply throw.
import { fileURLToPath } from 'node:url';
import compression from 'compression';
import express from 'express';
import { buildInnings } from '../shared/cricket.js';
import { HttpError, badRequest } from './errors.js';
import { FORCED } from './simulator.js';

const DIST = fileURLToPath(new URL('../web/dist', import.meta.url));
const ACTIONS = ['ball', 'pause', 'resume', 'pace'];

export function createApp({ db, matches, hub, limiter, auth, predictions, chat, push, simulate, ask, noteRead }) {
  const app = express();
  app.set('trust proxy', 1); // the host's proxy tells us the visitor's address
  app.disable('x-powered-by');

  app.use((req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'same-origin',
      'Content-Security-Policy': "default-src 'self'; connect-src 'self' ws: wss:; img-src 'self' data:; style-src 'self' 'unsafe-inline'; font-src 'self' data:",
      // Safe to open to any site: logins travel in a header, never in a cookie.
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      'Access-Control-Allow-Methods': 'GET, POST, DELETE',
    });
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  });
  app.use(compression());
  app.use(express.json({ limit: '10kb' }));

  app.get('/api/health', (req, res) => res.json({ status: 'ok' }));
  app.use('/api/auth', auth.router);
  app.get('/api/push/key', (req, res) => res.json({ key: push.publicKey }));

  // ---- Matches ----
  app.param('id', (req, res, next, id) => {
    req.live = matches.get(id);
    next(req.live ? undefined : new HttpError(404, 'NO_SUCH_MATCH', 'There is no match with that id.'));
  });

  app.get('/api/matches', async (req, res) => {
    const results = await db.query('SELECT match_id AS "matchId", game, winner, summary, innings, ended_at AS "endedAt" FROM results ORDER BY ended_at DESC LIMIT 3');
    res.json({ matches: [...matches.values()].map((live) => live.describe()), results });
  });

  app.get('/api/matches/:id', async ({ live }, res) => {
    const summaries = await db.query(
      'SELECT game, innings, highlights, source FROM innings_summaries WHERE match_id = $1 AND game >= $2 ORDER BY game, innings',
      [live.match.id, live.log.game],
    );
    res.json({ match: live.describe(), summaries });
  });

  app.get('/api/matches/:id/balls', async ({ live, query }, res) => {
    const since = Number(query.since ?? 0);
    if (!Number.isInteger(since) || since < 0) throw badRequest('since must be a whole number, 0 or more.');
    noteRead();
    const older = await live.olderThanMemory(since);
    res.json({ balls: [...older, ...live.log.after(older.at(-1)?.seq ?? since)] });
  });

  app.get('/api/matches/:id/scorecard', ({ live }, res) => {
    const balls = live.log.currentGame();
    res.json({ innings: [buildInnings(balls, 1), buildInnings(balls, 2)].filter(Boolean) });
  });

  // ---- Predictions ----
  app.post('/api/matches/:id/predictions', auth.requireUser, async (req, res) => {
    res.status(201).json({ prediction: await predictions.predict(req.live, req.user, req.body) });
  });

  app.get('/api/matches/:id/predictions/me', auth.requireUser, async (req, res) => {
    res.json({ predictions: await predictions.mine(req.live, req.user) });
  });

  app.get('/api/matches/:id/leaderboard', async ({ live, query }, res) => {
    const game = query.game === 'current' ? live.log.game : null;
    res.json({ leaderboard: await predictions.leaderboard(live.match.id, { game }) });
  });

  // ---- Chat ----
  app.get('/api/matches/:id/chat', async ({ live }, res) => {
    res.json({ messages: await chat.recent(live.match.id) });
  });

  app.post('/api/matches/:id/chat', auth.requireUser, async (req, res) => {
    res.status(201).json(await chat.post(req.live, req.user, req.body));
  });

  // ---- Ask the match ---- (open to guests, so it's limited by address)
  app.post('/api/matches/:id/ask', async (req, res) => {
    const question = String(req.body?.question ?? '').trim();
    if (!question) throw badRequest('Ask a question first.');
    if (question.length > 300) throw badRequest('Keep the question to 300 characters.');
    const { ok, retryAfterMs } = await limiter.hit(`ask:${req.ip}`, 12, 60_000);
    if (!ok) throw new HttpError(429, 'SLOW_DOWN', 'That was a lot of questions. Try again in a minute.', { retryAfterMs });
    const { log } = req.live;
    res.json({ ...await ask(question, log.currentGame()), asOf: { seq: log.lastSeq, overs: log.last?.overs ?? null } });
  });

  // ---- Wicket alerts ----
  app.post('/api/matches/:id/push', async (req, res) => {
    await push.subscribe(req.live, req.body?.subscription);
    res.status(201).json({ ok: true });
  });

  app.delete('/api/matches/:id/push', async (req, res) => {
    await push.unsubscribe(req.body?.endpoint);
    res.json({ ok: true });
  });

  // ---- The simulator, admins only ----
  const describeEngine = ({ engine, match }) => ({
    status: engine.status, secondsPerBall: engine.intervalMs / 1000, fans: hub.fanCount(match.id), delivered: hub.delivered(match.id),
  });

  app.get('/api/matches/:id/simulate', auth.requireUser, auth.requireAdmin, ({ live }, res) => res.json(describeEngine(live)));

  app.post('/api/matches/:id/simulate', auth.requireUser, auth.requireAdmin, async ({ live, body }, res) => {
    const { action = 'ball', outcome = null, seconds } = body ?? {};
    if (!ACTIONS.includes(action)) throw badRequest(`action must be one of ${ACTIONS.join(', ')}.`);
    if (outcome !== null && !FORCED.includes(outcome)) throw badRequest(`outcome must be one of ${FORCED.join(', ')}.`);
    if (action === 'pace' && !(seconds >= 1 && seconds <= 3)) throw badRequest('seconds must be from 1 to 3.');
    const done = await simulate(live, { action, outcome, seconds });
    res.status(done.forwarded ? 202 : 200).json({ ok: true, ball: done.ball, ...describeEngine(live) });
  });

  app.use('/api', () => { throw new HttpError(404, 'NOT_FOUND', 'There is nothing at this address.'); });

  // ---- The web app ----
  // Built files have a hash in their name, so they can be kept forever.
  app.use('/assets', express.static(`${DIST}/assets`, { immutable: true, maxAge: '1y' }));
  app.use(express.static(DIST, { setHeaders: (res) => res.set('Cache-Control', 'no-cache') }));
  app.get('/{*path}', (req, res) => res.sendFile(`${DIST}/index.html`, { headers: { 'Cache-Control': 'no-cache' } }));

  // ---- Errors ----
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    const known = error instanceof HttpError; // thrown on purpose, so its message is for the visitor
    const status = error.status ?? 500;
    if (status >= 500 && !known) console.error(`[http] ${req.method} ${req.path}:`, error);
    if (error.extra?.retryAfterMs) res.set('Retry-After', String(Math.ceil(error.extra.retryAfterMs / 1000)));
    res.status(status).json({
      error: known ? error.message : status < 500 ? 'That request could not be read.' : 'Something went wrong on our side. Try again.',
      code: known ? error.code : status < 500 ? 'BAD_REQUEST' : 'SERVER_ERROR',
      ...error.extra,
    });
  });
  return app;
}
