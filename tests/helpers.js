import WebSocket from 'ws';
import { createServer } from '../server/server.js';

export const ADMIN = { email: 'admin@krikbuzz.test', password: 'admin-password' };

/** A repeatable stand-in for Math.random (mulberry32). */
export function seededRandom(seed) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

export async function until(check, timeoutMs = 8_000, what = 'condition') {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await check();
    if (value) return value;
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${what}`);
    await wait(15);
  }
}

/** The real server, with an in-memory database, no AI keys and fast balls. */
export async function startServer(overrides = {}) {
  const server = await createServer({
    aiKeys: {}, vapid: {}, jwtSecret: 'test-secret', ballIntervalMs: 40,
    demoUsers: [{ ...ADMIN, name: 'Admin', role: 'admin' }],
    ...overrides,
  });
  const port = await server.start(0);

  async function api(path, { method = 'GET', body, token } = {}) {
    const response = await fetch(`http://localhost:${port}/api${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: response.status, body: await response.json(), headers: response.headers };
  }
  const post = (path, body, token) => api(path, { method: 'POST', body, token });

  let fans = 0;
  async function signUp(name = `Fan ${fans + 1}`) {
    fans += 1;
    const { body } = await post('/auth/signup', { email: `fan${fans}-${Date.now()}@example.com`, password: 'long-enough', name });
    return body;
  }
  const adminToken = async () => (await post('/auth/login', ADMIN)).body.token;

  /** A fan's connection. `seqs` fills up with the balls it receives. */
  function connect(since, matchId = 'demo') {
    const socket = new WebSocket(`ws://localhost:${port}/ws?matchId=${matchId}${since === undefined ? '' : `&since=${since}`}`);
    const client = { socket, seqs: [], arrivals: new Map(), messages: [], opened: new Promise((resolve, reject) => { socket.on('open', resolve); socket.on('error', reject); }) };
    socket.on('message', (data) => {
      const message = JSON.parse(data);
      client.messages.push(message);
      if (message.type === 'ball') {
        client.seqs.push(message.seq);
        client.arrivals.set(message.seq, Date.now());
      }
    });
    return client;
  }

  const lastBall = async () => (await api('/matches/demo/balls')).body.balls.at(-1);
  /** The last ball, once there are a few overs left after it to make calls for. */
  const ballWithOversLeft = () => until(async () => {
    const ball = await lastBall();
    return ball && ball.over < 15 && ball.wickets < 8 && ball;
  }, 20_000, 'an over with room after it');
  return { server, port, api, post, signUp, adminToken, connect, lastBall, ballWithOversLeft, stop: () => server.stop() };
}

export const isUnbroken = (seqs) => seqs.every((seq, index) => index === 0 || seq === seqs[index - 1] + 1);

/** The first ball whose score, wickets or ball count doesn't follow from the ball before it. */
export const firstWrongBall = (balls) => balls.find((ball, index) => {
  const before = balls[index - 1];
  if (!before || before.game !== ball.game || before.innings !== ball.innings) return false;
  return ball.score !== before.score + ball.runs
    || ball.wickets !== before.wickets + (ball.wicket ? 1 : 0)
    || ball.legalBalls !== before.legalBalls + (ball.legal ? 1 : 0);
});
