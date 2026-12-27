import { BUCKETS, bucketFor, hasStarted, pointsFor } from '../shared/predictions.js';
import { OVERS_PER_INNINGS } from '../shared/cricket.js';
import { HttpError, badRequest } from './errors.js';

const LOCKED = () => new HttpError(409, 'OVER_LOCKED', 'That over has already started, so calls for it are closed.');

export function createPredictions({ db }) {
  async function predict(live, user, body) {
    const innings = Number(body?.innings);
    const over = Number(body?.over);
    const bucket = String(body?.bucket ?? '').replace('–', '-'); // accept a typed en dash too
    if (![1, 2].includes(innings)) throw badRequest('innings must be 1 or 2.');
    if (!Number.isInteger(over) || over < 0 || over >= OVERS_PER_INNINGS) throw badRequest('over must be a whole number from 0 to 19.');
    if (!BUCKETS.includes(bucket)) throw badRequest(`bucket must be one of ${BUCKETS.join(', ')}.`);

    const { last } = live.log;
    const gameIsOver = last && live.endings(last).game;
    const game = gameIsOver ? last.game + 1 : live.log.game;
    if (!gameIsOver && hasStarted({ innings, over }, last)) throw LOCKED();

    // Two rules are enforced by the database, so they hold however many requests
    // arrive together: NOT EXISTS refuses an over with a ball in it, and the
    // UNIQUE constraint refuses a second call from the same fan.
    const [saved] = await db.query(
      `INSERT INTO predictions (match_id, game, innings, over_no, user_id, bucket)
       SELECT $1::text, $2::int, $3::int, $4::int, $5::int, $6::text
       WHERE NOT EXISTS (
         SELECT 1 FROM balls WHERE match_id = $1::text AND game = $2::int
         AND (innings > $3::int OR (innings = $3::int AND over_no >= $4::int))
       )
       ON CONFLICT DO NOTHING
       RETURNING id`,
      [live.match.id, game, innings, over, user.id, bucket],
    );
    if (saved) return { id: saved.id, matchId: live.match.id, game, innings, over, bucket, points: null };

    const [existing] = await db.query(
      `SELECT bucket FROM predictions
       WHERE match_id = $1 AND game = $2 AND innings = $3 AND over_no = $4 AND user_id = $5`,
      [live.match.id, game, innings, over, user.id],
    );
    if (!existing) throw LOCKED();
    throw new HttpError(409, 'ALREADY_PREDICTED', `You already called ${existing.bucket} for this over.`, { bucket: existing.bucket });
  }

  /**
   * Scores every finished over that still has unscored calls. It looks for work
   * instead of being told, so an over missed during a restart is picked up on the
   * next run, and running it twice changes nothing.
   */
  async function settle(live) {
    const { last } = live.log;
    if (!last) return;
    const unscored = await db.query(
      `SELECT p.game, p.innings, p.over_no,
              (SELECT sum(b.bat_runs + b.extras)::int FROM balls b
               WHERE b.match_id = $1 AND b.game = p.game AND b.innings = p.innings AND b.over_no = p.over_no) AS runs
       FROM predictions p WHERE p.match_id = $1 AND p.points IS NULL
       GROUP BY p.game, p.innings, p.over_no`,
      [live.match.id],
    );
    for (const { game, innings, over_no: over, runs } of unscored) {
      const isLatest = game === last.game && innings === last.innings && over === last.over;
      const finished = isLatest
        ? live.endings(last).over
        : game < last.game || (game === last.game && (innings < last.innings || (innings === last.innings && over < last.over)
          || live.endings(last).game));
      if (!finished) continue;
      for (const bucket of BUCKETS) {
        // An innings can end early. Calls for overs nobody bowled score nothing.
        const points = runs === null ? 0 : pointsFor(bucket, runs);
        await db.query(
          `UPDATE predictions SET runs = $1, points = $2
           WHERE match_id = $3 AND game = $4 AND innings = $5 AND over_no = $6 AND bucket = $7 AND points IS NULL`,
          [runs, points, live.match.id, game, innings, over, bucket],
        );
      }
    }
  }

  /** `game` limits it to one game. Without it, every loop of the match counts. */
  async function leaderboard(matchId, { game = null, limit = 50 } = {}) {
    const rows = await db.query(
      `SELECT u.id, u.name,
              coalesce(sum(p.points), 0)::int AS points,
              count(*)::int AS calls,
              (count(*) FILTER (WHERE p.points = 10))::int AS exact
       FROM predictions p JOIN users u ON u.id = p.user_id
       WHERE p.match_id = $1 AND ($2::int IS NULL OR p.game = $2::int)
       GROUP BY u.id, u.name
       ORDER BY points DESC, exact DESC, min(p.created_at)
       LIMIT $3`,
      [matchId, game, limit],
    );
    return rows.map((row, index) => ({
      rank: index + 1, userId: row.id, name: row.name, points: row.points, calls: row.calls, exact: row.exact,
    }));
  }

  const mine = async (live, user) => {
    const rows = await db.query(
      `SELECT game, innings, over_no, bucket, runs, points FROM predictions
       WHERE match_id = $1 AND user_id = $2 AND game >= $3 ORDER BY game, innings, over_no`,
      [live.match.id, user.id, live.log.game],
    );
    return rows.map(({ over_no: over, ...row }) => ({ ...row, over }));
  };

  /** What one over was worth, for the feed. */
  function overResult(ball, balls) {
    const runs = balls
      .filter((b) => b.game === ball.game && b.innings === ball.innings && b.over === ball.over)
      .reduce((sum, b) => sum + b.runs, 0);
    return { game: ball.game, innings: ball.innings, over: ball.over, runs, bucket: bucketFor(runs) };
  }

  return { predict, settle, leaderboard, mine, overResult };
}
