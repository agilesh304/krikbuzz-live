// Bowls the balls of one match, on time and one at a time.
import { randomUUID } from 'node:crypto';
import { applyBall, startGame } from '../shared/state.js';
import { bowl } from './simulator.js';
import { loadBalls, saveBall } from './ball-store.js';
import { plainLine } from '../shared/lines.js';

const LEASE_SECONDS = 10;
const RENEW_EVERY_MS = 3_000;
const UNIQUE_VIOLATION = '23505';

export class Engine {
  constructor({ db, match, log, publish, follow, intervalMs, random = Math.random }) {
    Object.assign(this, { db, match, log, publish, follow, intervalMs, random });
    this.me = randomUUID();       // this server's name on the lease
    this.leading = false;         // true while this server is the one that bowls
    this.running = false;
    this.pausedUntil = 0;
    this.turn = Promise.resolve(); // the last ball asked for; the next one waits for it
  }

  // ---- Who bowls ----
  // Several servers can run at once, but only one may bowl. It holds a lease in
  // Postgres and renews it. If it dies the lease runs out and another takes over.
  // A server that has just started takes the lease at once: during a deploy the
  // new server should bowl, not the one that is about to be switched off.

  async begin() {
    await this.checkLease({ takeOver: true });
    this.leaseTimer = setInterval(() => {
      this.checkLease().catch((error) => console.error('[engine] lease check failed:', error.message));
    }, RENEW_EVERY_MS);
  }

  async checkLease({ takeOver = false } = {}) {
    const [lease] = await this.db.query(
      `INSERT INTO leases (name, holder, expires_at) VALUES ($1, $2, now() + make_interval(secs => $3))
       ON CONFLICT (name) DO UPDATE SET holder = EXCLUDED.holder, expires_at = EXCLUDED.expires_at
       WHERE leases.holder = EXCLUDED.holder OR leases.expires_at < now() OR $4
       RETURNING holder`,
      [`engine:${this.match.id}`, this.me, LEASE_SECONDS, takeOver],
    );
    const leading = Boolean(lease);
    if (leading && !this.leading) {
      await this.sync(); // if this fails we aren't leading yet, and the next check tries again
      this.leading = true;
      const midGame = this.log.last && !this.state.finished;
      if (this.match.loops || midGame) this.start();
    } else if (!leading && this.leading) {
      this.leading = false;
      this.stop();
    }
    // Redis brings the other server's balls at once. Without Redis, or while it's
    // down, reading them from Postgres here keeps our fans at most 3 s behind.
    if (!leading) await this.follow();
  }

  /** Publishes stored balls we haven't seen. */
  async sync() {
    for (const ball of await loadBalls(this.db, this.match.id, this.log.lastSeq)) {
      if (ball.seq > this.log.lastSeq) this.publish(ball); // it may have come through Redis by now
    }
  }

  // ---- When ----

  start() {
    if (this.running) return;
    this.running = true;
    this.nextAt = Date.now();
    this.tick();
  }

  stop() {
    this.running = false;
    clearTimeout(this.timer);
  }

  async tick() {
    if (!this.running) return;
    this.nextAt = Date.now() + this.intervalMs;
    try {
      if (Date.now() >= this.pausedUntil) await this.bowlNow();
      if (this.state.finished && !this.match.loops) this.stop();
    } catch (error) {
      console.error('[engine] ball not bowled, trying again:', error.message);
    }
    // Counting from when this tick began keeps a slow database from adding up.
    if (this.running) this.timer = setTimeout(() => this.tick(), Math.max(0, this.nextAt - Date.now()));
  }

  pause(ms) { this.pausedUntil = Date.now() + ms; }

  resume() {
    this.pausedUntil = 0;
    this.start();
  }

  get status() {
    if (!this.running) return 'stopped';
    return Date.now() < this.pausedUntil ? 'paused' : 'running';
  }

  // ---- What ----

  /**
   * Where the game stands. It's added up from the balls every time and never kept.
   * While one server takes over from another, both bowl for a moment. A kept copy
   * would miss the other server's balls, and the score would jump back.
   */
  get state() {
    return this.log.currentGame().reduce(applyBall, startGame(this.match.teamA, this.match.teamB));
  }

  /** The timer and an admin can both ask for a ball. They're bowled in turn. */
  bowlNow(forced = null) {
    const result = this.turn.then(() => this.bowlOne(forced));
    this.turn = result.catch(() => {});
    return result;
  }

  async bowlOne(forced) {
    let { state } = this;
    let { game } = this.log;
    if (state.finished) {
      game += 1;
      state = startGame(this.match.teamA, this.match.teamB);
    }
    const outcome = bowl(state, this.random, forced);
    const ball = {
      type: 'ball',
      matchId: this.match.id,
      seq: this.log.lastSeq + 1,
      game,
      ...outcome,
      ts: new Date().toISOString(),
      summary: plainLine(outcome),
      commentary: null,
      commentarySource: null,
    };
    try {
      // Stored before anyone sees it, so every ball a fan has seen can be replayed.
      await saveBall(this.db, ball);
    } catch (error) {
      // That number is taken, and the stored ball is the real one. Either another
      // server has taken over, so check the lease now and step down, or our own
      // insert went through and only the reply got lost, so read it back.
      if (error.code === UNIQUE_VIOLATION) {
        await this.checkLease();
        if (this.leading) await this.sync();
      }
      throw error;
    }
    this.publish(ball);
    return ball;
  }

  async close() {
    clearInterval(this.leaseTimer);
    this.stop();
    await this.turn;
    if (this.leading) {
      await this.db.query('DELETE FROM leases WHERE name = $1 AND holder = $2', [`engine:${this.match.id}`, this.me]);
    }
  }
}
