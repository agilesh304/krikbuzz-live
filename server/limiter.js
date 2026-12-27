// Sliding-window rate limiter: "at most `limit` hits in the last `windowMs`".
// With Redis the count is shared by every server. Without it, it lives here.
import { randomUUID } from 'node:crypto';

export function createLimiter(redis = null) {
  const hits = new Map(); // key -> times of recent hits, oldest first

  async function hitMemory(key, limit, windowMs) {
    const now = Date.now();
    const recent = (hits.get(key)?.times ?? []).filter((time) => time > now - windowMs);
    const ok = recent.length < limit;
    if (ok) recent.push(now);
    hits.set(key, { times: recent, windowMs });
    return { ok, remaining: limit - recent.length, retryAfterMs: ok ? 0 : recent[0] + windowMs - now };
  }

  async function hitRedis(key, limit, windowMs) {
    const now = Date.now();
    const id = randomUUID();
    // MULTI runs these as one step, so two servers can't both see "4 so far".
    const [, , count, oldest] = await redis.multi()
      .zRemRangeByScore(key, 0, now - windowMs)
      .zAdd(key, { score: now, value: id })
      .zCard(key)
      .zRangeWithScores(key, 0, 0)
      .pExpire(key, windowMs)
      .exec();
    if (count <= limit) return { ok: true, remaining: limit - count, retryAfterMs: 0 };
    await redis.zRem(key, id); // a refused try doesn't use up the allowance
    return { ok: false, remaining: 0, retryAfterMs: oldest[0].score + windowMs - now };
  }

  // Forget keys nobody has used for a while.
  const sweep = setInterval(() => {
    const now = Date.now();
    for (const [key, { times, windowMs }] of hits) {
      if (!times.length || times.at(-1) < now - windowMs) hits.delete(key);
    }
  }, 60_000);
  sweep.unref();

  return { hit: redis ? hitRedis : hitMemory, stop: () => clearInterval(sweep) };
}
