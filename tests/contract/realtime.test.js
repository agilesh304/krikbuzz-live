import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { isUnbroken, startServer, until, wait } from '../helpers.js';

let app;
before(async () => {
  app = await startServer({ ballIntervalMs: 50 });
  await until(async () => (await app.lastBall())?.seq > 5, 8_000, 'the first balls');
});
after(() => app.stop());

test('50 fans all get every ball, in order, within a second', async () => {
  const fans = Array.from({ length: 50 }, () => app.connect((0)));
  await Promise.all(fans.map((fan) => fan.opened));
  const start = (await app.lastBall()).seq;
  await until(() => fans.every((fan) => fan.seqs.at(-1) >= start + 40), 10_000, '40 more balls');
  for (const fan of fans) assert.ok(isUnbroken(fan.seqs));
  for (let seq = start + 1; seq <= start + 40; seq += 1) {
    const times = fans.map((fan) => fan.arrivals.get(seq));
    assert.ok(times.every(Boolean), `ball ${seq} reached everyone`);
    assert.ok(Math.max(...times) - Math.min(...times) < 1000);
  }
  fans.forEach((fan) => fan.socket.close());
});

test('a fan who drops off gets every missed ball, in order, before live ones', async () => {
  const before = app.connect();
  await until(() => before.seqs.length >= 3, 5_000, 'three balls');
  before.socket.terminate();
  const lastSeen = before.seqs.at(-1);
  await wait(500);

  const back = app.connect(lastSeen);
  await until(() => back.seqs.length >= 15, 5_000, 'the replay and some live balls');
  assert.equal(back.seqs[0], lastSeen + 1, 'starts with the first ball missed');
  assert.ok(isUnbroken(back.seqs), 'no gap and no repeat where the replay meets the live feed');
  const hello = back.messages[0];
  assert.equal(hello.type, 'hello');
  assert.ok(hello.missed >= 5);
  back.socket.close();
});

test('reconnecting over and over while balls fly never loses one', async () => {
  const seen = [];
  let since = (await app.lastBall()).seq;
  for (let i = 0; i < 25; i += 1) {
    const fan = app.connect(since);
    await fan.opened;
    await wait(Math.random() * 90);
    fan.socket.terminate();
    seen.push(...fan.seqs);
    since = fan.seqs.at(-1) ?? since;
  }
  assert.ok(seen.length > 10);
  assert.ok(isUnbroken(seen));
});

test('without `since` a fan starts at the next live ball', async () => {
  const { seq } = await app.lastBall();
  const fan = app.connect();
  await until(() => fan.seqs.length > 0, 3_000, 'a ball');
  assert.ok(fan.seqs[0] > seq);
  fan.socket.close();
});

test('the numbering goes on when the demo starts a new game, and the replay crosses over', async () => {
  const fast = await startServer({ ballIntervalMs: 4 });
  const fan = fast.connect(0);
  await until(() => fan.messages.some((message) => message.game === 2 && message.type === 'ball' && message.over === 2), 25_000, 'a second game');
  assert.ok(isUnbroken(fan.seqs));
  const firstOfTwo = fan.messages.find((message) => message.type === 'ball' && message.game === 2);
  assert.equal(firstOfTwo.score, firstOfTwo.runs, 'the new game starts from nothing');

  const back = fast.connect(firstOfTwo.seq - 10);
  await until(() => back.seqs.length > 20, 3_000, 'a replay across both games');
  assert.equal(back.seqs[0], firstOfTwo.seq - 9);
  assert.ok(isUnbroken(back.seqs));

  const { balls } = (await fast.api('/matches/demo/balls?since=0')).body;
  assert.ok(balls.every((ball) => ball.game === balls[0].game), 'since=0 is the current game');
  const { results } = (await fast.api('/matches')).body;
  assert.match(results[0].summary, /won by|tied/);
  await fast.stop();
});

test('a match id that does not exist is refused', async () => {
  await assert.rejects(app.connect(0, 'nope').opened, /404/);
});
