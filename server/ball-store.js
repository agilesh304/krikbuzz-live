// Balls in Postgres. The table uses SQL names, the API uses camelCase.
import { oversText } from '../shared/cricket.js';
import { plainLine } from '../shared/lines.js';

export async function saveBall(db, ball) {
  const row = {
    match_id: ball.matchId, seq: ball.seq, game: ball.game,
    innings: ball.innings, over_no: ball.over, ball_no: ball.ball,
    batting: ball.batting, bowling: ball.bowling,
    striker: ball.striker, non_striker: ball.nonStriker, bowler: ball.bowler,
    bat_runs: ball.batRuns, extras: ball.extras, extra_type: ball.extraType,
    legal: ball.legal, free_hit: ball.freeHit,
    wicket_kind: ball.wicket?.kind ?? null, wicket_fielder: ball.wicket?.fielder ?? null,
    zone: ball.zone, kmh: ball.kmh,
    score: ball.score, wickets: ball.wickets, legal_balls: ball.legalBalls, target: ball.target,
    created_at: ball.ts,
  };
  const names = Object.keys(row);
  const marks = names.map((_, index) => `$${index + 1}`);
  await db.query(`INSERT INTO balls (${names.join(', ')}) VALUES (${marks.join(', ')})`, Object.values(row));
}

function fromRow(row) {
  const ball = {
    type: 'ball', matchId: row.match_id, seq: row.seq, game: row.game,
    innings: row.innings, over: row.over_no, ball: row.ball_no,
    batting: row.batting, bowling: row.bowling,
    striker: row.striker, nonStriker: row.non_striker, bowler: row.bowler,
    runs: row.bat_runs + row.extras, batRuns: row.bat_runs, extras: row.extras, extraType: row.extra_type,
    legal: row.legal, freeHit: row.free_hit,
    wicket: row.wicket_kind ? { kind: row.wicket_kind, fielder: row.wicket_fielder } : null,
    zone: row.zone, kmh: row.kmh,
    score: row.score, wickets: row.wickets, legalBalls: row.legal_balls, overs: oversText(row.legal_balls), target: row.target,
    ts: new Date(row.created_at).toISOString(),
  };
  return { ...ball, summary: plainLine(ball), commentary: row.commentary, commentarySource: row.commentary_source };
}

/** Balls with a number above `after`, and below `before` if it's given, in order. */
export async function loadBalls(db, matchId, after, before = null) {
  const rows = await db.query(
    `SELECT * FROM balls WHERE match_id = $1 AND seq > $2 AND ($3::int IS NULL OR seq < $3::int) ORDER BY seq`,
    [matchId, after, before],
  );
  return rows.map(fromRow);
}

/** The number just before the first ball of the previous game. */
export async function startOfRecentGames(db, matchId) {
  const [row] = await db.query(
    `SELECT min(seq) - 1 AS after FROM balls
     WHERE match_id = $1 AND game >= (SELECT max(game) - 1 FROM balls WHERE match_id = $1)`,
    [matchId],
  );
  return row?.after ?? 0;
}

export const saveCommentary = (db, ball, text, source) =>
  db.query(
    'UPDATE balls SET commentary = $3, commentary_source = $4 WHERE match_id = $1 AND seq = $2',
    [ball.matchId, ball.seq, text, source],
  );
