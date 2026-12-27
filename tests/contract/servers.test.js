// Restarts, and two servers sharing one database.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openDatabase } from '../../server/db.js';
import { createBus } from '../../server/bus.js';
import { firstWrongBall, isUnbroken, startServer, until, wait } from '../helpers.js';

const ballsOf = (fan) => fan.messages.filter((message) => message.type === 'ball');

test('a restarted server carries on from the next ball and scores what it missed', async (t) => {
  const db = await openDatabase({});
  const first = await startServer({ db });
  await until(async () => (await first.lastBall())?.seq > 20, 8_000, 'some balls');
  const { token } = await first.signUp();
  const ball = await first.lastBall();
  await first.post('/matches/demo/predictions', { innings: ball.innings, over: ball.over + 1, bucket: '6-10' }, token);
  await first.stop();
  const [{ stored }] = await db.query('SELECT max(seq) AS stored FROM balls');

  const second = await startServer({ db });
  t.after(async () => { await second.stop(); await db.close(); });
  const fan = second.connect(stored - 5);
  await until(() => fan.seqs.length > 20, 8_000, 'balls from the new server');
  assert.equal(fan.seqs[0], stored - 4);
  assert.ok(isUnbroken(fan.seqs));
  assert.equal(firstWrongBall(ballsOf(fan)), undefined, 'the score carries on');
  await until(async () => (await second.api('/matches/demo/predictions/me', { token })).body.predictions[0]?.points != null, 8_000, 'the call to be scored');
});

/** Two buses joined together: what Redis does, without Redis. */
async function joinedBuses({ loseBall = () => false } = {}) {
  const buses = [await createBus(null), await createBus(null)];
  const handlers = [[], []];
  return buses.map((bus, me) => ({
    redis: null,
    onMessage: (handler) => handlers[me].push(handler),
    publish(message) {
      handlers[me].forEach((handler) => handler(message));
      if (!loseBall(message)) setImmediate(() => handlers[1 - me].forEach((handler) => handler(structuredClone(message))));
    },
    close: () => bus.close(),
  }));
}

test('two servers: one bowls, fans on both see every ball, and the other takes over', async (t) => {
  const db = await openDatabase({});
  // One message in seven gets lost on the way, as Redis pub/sub is allowed to do.
  const [busA, busB] = await joinedBuses({ loseBall: (message) => message.type === 'ball' && message.seq % 7 === 0 });
  const a = await startServer({ db, bus: busA });
  const b = await startServer({ db, bus: busB }); // the newest server takes the lease
  t.after(async () => { await a.stop(); await db.close(); });

  const engines = () => [a, b].map(({ server }) => server.matches.get('demo').engine);
  await until(() => engines()[1].running && !engines()[0].running, 6_000, 'the first server to step down');
  const onA = a.connect(0);
  const onB = b.connect(0);
  await until(() => onA.seqs.length > 60 && onB.seqs.length > 60, 8_000, 'balls on both');
  assert.ok(isUnbroken(onA.seqs), 'lost messages were filled in from the database');
  assert.ok(isUnbroken(onB.seqs));

  const { token } = await a.signUp('Tenzin');
  await a.post('/matches/demo/chat', { text: 'hello from server A' }, token);
  await until(() => onB.messages.some((message) => message.type === 'chat'), 2_000, 'chat to cross over');

  await b.stop();
  const before = onA.seqs.at(-1);
  await until(() => onA.seqs.at(-1) > before + 10, 8_000, 'the first server to take over');
  assert.ok(isUnbroken(onA.seqs), 'nothing was lost in the handover');
  assert.equal(firstWrongBall(ballsOf(onA)), undefined, 'both servers bowled the same match');
});

test('a server that starts in the middle of a game has every ball of it', async (t) => {
  const db = await openDatabase({});
  const [busA, busB] = await joinedBuses();
  const a = await startServer({ db, bus: busA });
  await until(async () => (await a.lastBall())?.seq > 10, 8_000, 'some balls');
  // New balls reach the second server while it's still reading the earlier ones.
  const slowDb = {
    ...db,
    async query(text, params) {
      const rows = await db.query(text, params);
      if (/FROM balls/.test(text)) await wait(150);
      return rows;
    },
  };
  const b = await startServer({ db: slowDb, bus: busB });
  t.after(async () => { await b.stop(); await a.stop(); await db.close(); });
  const { balls } = (await b.api('/matches/demo/balls')).body;
  assert.equal(`${balls[0].innings} ${balls[0].over}.${balls[0].ball}`, '1 0.1', 'from the first ball');
  assert.ok(isUnbroken(balls.map((ball) => ball.seq)));
});

test('without Redis, fans on the server that no longer bowls still get every ball', async (t) => {
  const db = await openDatabase({});
  const old = await startServer({ db });
  const fan = old.connect(0);
  await until(() => fan.seqs.length > 5, 8_000, 'some balls');
  const fresh = await startServer({ db }); // as in a deploy: both run for a while
  t.after(async () => { await old.stop(); await fresh.stop(); await db.close(); });
  await until(() => !old.server.matches.get('demo').engine.leading, 6_000, 'the old server to step down');
  const handover = fan.seqs.at(-1);
  await until(() => fan.seqs.at(-1) > handover + 80, 9_000, 'balls bowled by the new server');
  assert.ok(isUnbroken(fan.seqs));
  assert.equal(firstWrongBall(ballsOf(fan)), undefined);
});

test('with a real Redis, two servers share balls and the chat limit', { skip: !process.env.REDIS_URL }, async (t) => {
  const db = await openDatabase({});
  const redisUrl = process.env.REDIS_URL;
  const a = await startServer({ db, redisUrl });
  const b = await startServer({ db, redisUrl });
  t.after(async () => { await a.stop(); await b.stop(); await db.close(); });
  const onA = a.connect(0);
  const onB = b.connect(0);
  await until(() => onA.seqs.length > 40 && onB.seqs.length > 40, 10_000, 'balls on both');
  assert.ok(isUnbroken(onA.seqs) && isUnbroken(onB.seqs));
  assert.equal(firstWrongBall(ballsOf(onB)), undefined, 'both servers bowled the same match');

  const { token } = await a.signUp();
  const statuses = [];
  for (let i = 0; i < 6; i += 1) statuses.push((await [a, b][i % 2].post('/matches/demo/chat', { text: `hi ${i}` }, token)).status);
  assert.deepEqual(statuses, [201, 201, 201, 201, 201, 429], 'the limit counts messages on both servers');
  await wait(50);
});
