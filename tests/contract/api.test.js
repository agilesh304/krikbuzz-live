// Every endpoint in the brief's contract, against the real server.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startServer, until, wait } from '../helpers.js';

let app;
before(async () => {
  app = await startServer({ ballIntervalMs: 60 });
  await until(async () => (await app.lastBall())?.seq > 3, 8_000, 'the first balls');
});
after(() => app.stop());

test('GET /api/health', async () => {
  const { status, body } = await app.api('/health');
  assert.equal(status, 200);
  assert.deepEqual(body, { status: 'ok' });
});

test('signup and login return a token and the user, never the password', async () => {
  const details = { email: 'Zoya@Example.com', password: 'cover-drive', name: 'Zoya' };
  const signup = await app.post('/auth/signup', details);
  assert.equal(signup.status, 201);
  assert.ok(signup.body.token);
  assert.deepEqual(Object.keys(signup.body.user).sort(), ['email', 'id', 'name', 'role']);
  assert.equal(signup.body.user.role, 'fan');

  const login = await app.post('/auth/login', { email: 'zoya@example.com', password: 'cover-drive' });
  assert.equal(login.status, 200);
  assert.equal(login.body.user.id, signup.body.user.id);
  assert.equal((await app.post('/auth/signup', details)).status, 409, 'the same email twice');
});

test('bad details are refused, and a wrong email reads the same as a wrong password', async () => {
  assert.equal((await app.post('/auth/signup', { email: 'nope', password: 'long-enough', name: 'X' })).status, 400);
  assert.equal((await app.post('/auth/signup', { email: 'x@example.com', password: 'short', name: 'X' })).status, 400);
  await app.post('/auth/signup', { email: 'known@example.com', password: 'long-enough', name: 'Known' });
  const wrongPassword = await app.post('/auth/login', { email: 'known@example.com', password: 'not-this-one' });
  const wrongEmail = await app.post('/auth/login', { email: 'unknown@example.com', password: 'not-this-one' });
  assert.equal(wrongPassword.status, 401);
  assert.deepEqual(wrongEmail.body, wrongPassword.body);
});

test('nobody can make themselves an admin', async () => {
  const { body } = await app.post('/auth/signup', { email: 'sly@example.com', password: 'long-enough', name: 'Sly', role: 'admin' });
  assert.equal(body.user.role, 'fan');
  assert.equal((await app.post('/matches/demo/simulate', {}, body.token)).status, 403);
  assert.equal((await app.post('/matches/demo/simulate', {})).status, 401);
  assert.equal((await app.post('/matches/demo/simulate', {}, `${body.token}x`)).status, 401, 'a token that was tampered with');
});

test('an admin can bowl a ball of their choice', async () => {
  const { status, body } = await app.post('/matches/demo/simulate', { outcome: '6' }, await app.adminToken());
  assert.equal(status, 200);
  assert.equal(body.ball.batRuns, 6);
  assert.equal((await app.post('/matches/demo/simulate', { outcome: '7' }, await app.adminToken())).status, 400);
});

test('GET /api/matches lists the live demo with its scoreboard', async () => {
  const { body } = await app.api('/matches');
  const demo = body.matches.find((match) => match.id === 'demo');
  assert.equal(demo.status, 'live');
  assert.match(demo.scoreboard.overs, /^\d+\.[0-5]$/);
  assert.equal((await app.api('/matches/nope')).status, 404);
});

test('GET /balls?since returns every ball after it, in order, and matches the scoreboard', async () => {
  const all = (await app.api('/matches/demo/balls?since=0')).body.balls;
  assert.ok(all.length > 3);
  all.forEach((ball, index) => {
    assert.equal(ball.type, 'ball');
    if (index > 0) assert.equal(ball.seq, all[index - 1].seq + 1);
  });
  const { seq } = all[1];
  const later = (await app.api(`/matches/demo/balls?since=${seq}`)).body.balls;
  assert.equal(later[0].seq, seq + 1);
  assert.equal((await app.api('/matches/demo/balls?since=abc')).status, 400);

  const last = all.at(-1);
  const sameInnings = all.filter((ball) => ball.innings === last.innings);
  assert.equal(sameInnings.reduce((sum, ball) => sum + ball.runs, 0), last.score);
  assert.equal(sameInnings.filter((ball) => ball.legal).length, last.legalBalls);
});

test('a prediction: accepted once, refused twice, refused once the over has started', async () => {
  const { token } = await app.signUp();
  const { innings, over } = await app.lastBall();
  const call = { innings, over: over + 2, bucket: '6-10' };
  assert.equal((await app.post('/matches/demo/predictions', call)).status, 401);
  const saved = await app.post('/matches/demo/predictions', call, token);
  assert.equal(saved.status, 201);
  assert.equal(saved.body.prediction.bucket, '6-10');
  const again = await app.post('/matches/demo/predictions', { ...call, bucket: '11+' }, token);
  assert.equal(again.status, 409);
  assert.equal(again.body.code, 'ALREADY_PREDICTED');
  const late = await app.post('/matches/demo/predictions', { ...call, over }, token);
  assert.equal(late.status, 409);
  assert.equal(late.body.code, 'OVER_LOCKED');
  for (const wrong of [{ ...call, bucket: '7-9' }, { ...call, over: 20 }, { ...call, innings: 3 }, {}]) {
    assert.equal((await app.post('/matches/demo/predictions', wrong, token)).status, 400);
  }
});

test('ten identical predictions at once store exactly one', async () => {
  const { token } = await app.signUp();
  const { innings, over } = await app.lastBall();
  const replies = await Promise.all(Array.from({ length: 10 }, () => app.post('/matches/demo/predictions', { innings, over: over + 2, bucket: '0-5' }, token)));
  assert.equal(replies.filter(({ status }) => status === 201).length, 1);
  assert.equal(replies.filter(({ status }) => status === 409).length, 9);
});

test('a finished over is scored 10, 3 or 0 and shows on the leaderboard', async () => {
  const fans = await Promise.all(['Low', 'Mid', 'High'].map((name) => app.signUp(name)));
  const { innings, over } = await until(async () => {
    const ball = await app.lastBall();
    return ball.over < 17 && ball;
  }, 15_000, 'an over with room after it');
  const target = { innings, over: over + 1 };
  const buckets = ['0-5', '6-10', '11+'];
  await Promise.all(fans.map(({ token }, i) => app.post('/matches/demo/predictions', { ...target, bucket: buckets[i] }, token)));

  const mine = async ({ token }) => (await app.api('/matches/demo/predictions/me', { token })).body.predictions.find((p) => p.over === target.over && p.innings === innings);
  const scored = await until(async () => {
    const calls = await Promise.all(fans.map(mine));
    return calls.every((call) => call?.points !== null && call !== undefined) && calls;
  }, 10_000, 'the over to be scored');

  const { balls } = (await app.api('/matches/demo/balls')).body;
  const runs = balls.filter((b) => b.innings === innings && b.over === target.over).reduce((sum, b) => sum + b.runs, 0);
  const right = runs <= 5 ? 0 : runs <= 10 ? 1 : 2;
  assert.deepEqual(scored.map(({ points }) => points), [0, 1, 2].map((i) => [10, 3, 0][Math.abs(i - right)]));
  assert.ok(scored.every((call) => call.runs === runs));

  const { leaderboard } = (await app.api('/matches/demo/leaderboard')).body;
  const winner = leaderboard.find((row) => row.userId === fans[right].user.id);
  assert.equal(winner.points, 10);
  assert.deepEqual(leaderboard.map((row) => row.points), leaderboard.map((row) => row.points).toSorted((a, b) => b - a));
});

test('chat needs a login, reaches everyone live, and blocks abuse with 422', async () => {
  const { token, user } = await app.signUp('Harpreet');
  const watcher = app.connect();
  await watcher.opened;
  assert.equal((await app.post('/matches/demo/chat', { text: 'hello' })).status, 401);
  const sent = await app.post('/matches/demo/chat', { text: 'What a shot!' }, token);
  assert.equal(sent.status, 201);
  const seen = await until(() => watcher.messages.find((message) => message.type === 'chat'), 2_000, 'the message');
  assert.equal(seen.text, 'What a shot!');
  assert.equal(seen.name, user.name);

  const abuse = await app.post('/matches/demo/chat', { text: 'you f*cking idiot' }, token);
  assert.equal(abuse.status, 422);
  await wait(100);
  const { messages } = (await app.api('/matches/demo/chat')).body;
  assert.ok(messages.some((message) => message.text === 'What a shot!'));
  assert.ok(!messages.some((message) => message.text.includes('idiot')));
  assert.equal(watcher.messages.filter((message) => message.type === 'chat').length, 1);
  watcher.socket.close();
});

test('the sixth message in 10 seconds is refused with 429', async () => {
  const { token } = await app.signUp();
  const statuses = [];
  for (let i = 1; i <= 6; i += 1) statuses.push((await app.post('/matches/demo/chat', { text: `message ${i}` }, token)).status);
  assert.deepEqual(statuses, [201, 201, 201, 201, 201, 429]);
});

test('POST /ask answers from the record and refuses the rest', async () => {
  const top = await app.post('/matches/demo/ask', { question: 'Who is the top scorer?' });
  assert.equal(top.status, 200);
  assert.match(top.body.answer, /\d/);
  const { innings } = (await app.api('/matches/demo/scorecard')).body;
  const most = Math.max(...innings.flatMap((card) => card.batters.map((batter) => batter.runs)));
  assert.ok(most >= Number(top.body.facts[0].value));
  const rain = await app.post('/matches/demo/ask', { question: 'Will it rain?' });
  assert.equal(rain.body.answerable, false);
  assert.doesNotMatch(rain.body.answer, /\d/);
  assert.equal((await app.post('/matches/demo/ask', {})).status, 400);
});

test('every ball gets a line of commentary', async () => {
  const { seq } = await app.lastBall();
  await until(async () => {
    const { balls } = (await app.api('/matches/demo/balls')).body;
    const done = balls.filter((ball) => ball.seq <= seq);
    return done.length > 0 && done.every((ball) => ball.commentary);
  }, 5_000, 'commentary');
});

test('unknown addresses and broken JSON get a clean error', async () => {
  assert.equal((await app.api('/nothing')).status, 404);
  const response = await fetch(`http://localhost:${app.port}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{oops' });
  assert.equal(response.status, 400);
  assert.equal((await response.json()).code, 'BAD_REQUEST');
});
