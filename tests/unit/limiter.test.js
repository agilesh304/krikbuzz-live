import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createLimiter } from '../../server/limiter.js';

test('allows 5 in the window, refuses the 6th, and opens again as time passes', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1_000_000 });
  const limiter = createLimiter();
  t.after(() => limiter.stop());
  const hit = () => limiter.hit('fan', 5, 10_000);
  for (const remaining of [4, 3, 2, 1, 0]) assert.deepEqual(await hit(), { ok: true, remaining, retryAfterMs: 0 });
  assert.deepEqual(await hit(), { ok: false, remaining: 0, retryAfterMs: 10_000 });
  assert.equal((await limiter.hit('someone else', 5, 10_000)).ok, true, 'fans are counted separately');
  t.mock.timers.tick(10_001);
  assert.equal((await hit()).ok, true);
});

test('ten requests at the same instant still only let five through', async (t) => {
  const limiter = createLimiter();
  t.after(() => limiter.stop());
  const results = await Promise.all(Array.from({ length: 10 }, () => limiter.hit('fan', 5, 10_000)));
  assert.equal(results.filter(({ ok }) => ok).length, 5);
});
