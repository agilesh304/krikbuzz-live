// Scorecard maths. The server and the browser both use this file, so the
// scoreboard on a phone can never disagree with the one in the API.
// Everything here is a pure function of the list of balls.

export const OVERS_PER_INNINGS = 20;
export const BALLS_PER_OVER = 6;
export const MAX_WICKETS = 10;
export const BALLS_PER_INNINGS = OVERS_PER_INNINGS * BALLS_PER_OVER;

/** 99 legal balls -> "16.3". Wides and no-balls never count here. */
export const oversText = (legalBalls) =>
  `${Math.floor(legalBalls / BALLS_PER_OVER)}.${legalBalls % BALLS_PER_OVER}`;

/** Runs per six legal balls. */
export const ratePerOver = (runs, legalBalls) =>
  legalBalls > 0 ? (runs / legalBalls) * BALLS_PER_OVER : 0;

export const isInningsOver = ({ wickets, legalBalls, score, target }) =>
  wickets >= MAX_WICKETS || legalBalls >= BALLS_PER_INNINGS || (target != null && score >= target);

/** A run out is the one wicket here that the bowler gets no credit for. */
const creditedToBowler = (wicket) => wicket && wicket.kind !== 'run out';

/** Builds the full card for one innings by adding up its balls. */
export function buildInnings(balls, innings) {
  const own = balls.filter((ball) => ball.innings === innings);
  if (own.length === 0) return null;

  const batters = new Map();
  const bowlers = new Map();
  const card = {
    innings,
    batting: own[0].batting,
    bowling: own[0].bowling,
    target: own[0].target,
    score: 0,
    wickets: 0,
    legalBalls: 0,
    extras: { wide: 0, noball: 0, legbye: 0, total: 0 },
    fallOfWickets: [],
    byOver: [],
    partnership: { runs: 0, balls: 0 },
  };

  const batter = (name) => {
    if (!batters.has(name)) batters.set(name, { name, runs: 0, balls: 0, fours: 0, sixes: 0, out: null });
    return batters.get(name);
  };
  const bowler = (name) => {
    if (!bowlers.has(name)) bowlers.set(name, { name, legalBalls: 0, runs: 0, wickets: 0, dots: 0 });
    return bowlers.get(name);
  };

  for (const ball of own) {
    const striker = batter(ball.striker);
    batter(ball.nonStriker);
    const bowling = bowler(ball.bowler);
    const over = (card.byOver[ball.over] ??= { over: ball.over, runs: 0, wickets: 0, legalBalls: 0 });

    card.score += ball.runs;
    over.runs += ball.runs;
    card.partnership.runs += ball.runs;

    // A wide is not a ball faced. A no-ball is.
    if (ball.extraType !== 'wide') {
      striker.balls += 1;
      card.partnership.balls += 1;
    }
    striker.runs += ball.batRuns;
    if (ball.batRuns === 4) striker.fours += 1;
    if (ball.batRuns === 6) striker.sixes += 1;

    if (ball.extraType) {
      card.extras[ball.extraType] += ball.extras;
      card.extras.total += ball.extras;
    }
    if (ball.legal) {
      card.legalBalls += 1;
      over.legalBalls += 1;
      bowling.legalBalls += 1;
    }
    // Leg byes are the batting side's runs but not the bowler's fault.
    bowling.runs += ball.runs - (ball.extraType === 'legbye' ? ball.extras : 0);
    if (ball.runs === 0) bowling.dots += 1;

    if (ball.wicket) {
      card.wickets += 1;
      over.wickets += 1;
      if (creditedToBowler(ball.wicket)) bowling.wickets += 1;
      striker.out = { ...ball.wicket, bowler: ball.bowler, over: ball.over, seq: ball.seq };
      card.fallOfWickets.push({
        wicket: card.wickets, score: card.score, batter: ball.striker,
        overs: oversText(card.legalBalls), partnership: card.partnership.runs,
      });
      card.partnership = { runs: 0, balls: 0 };
    }
  }

  card.overs = oversText(card.legalBalls);
  card.runRate = ratePerOver(card.score, card.legalBalls);
  card.finished = isInningsOver(card);
  card.batters = [...batters.values()].map((b) => ({
    ...b, strikeRate: b.balls ? (b.runs / b.balls) * 100 : 0,
  }));
  card.bowlers = [...bowlers.values()].map((b) => ({
    ...b, overs: oversText(b.legalBalls), economy: ratePerOver(b.runs, b.legalBalls),
  }));
  return card;
}

/** The line at the top of the screen, for one game's balls. */
export function buildScoreboard(balls) {
  const last = balls.at(-1);
  if (!last) return null;
  const card = buildInnings(balls, last.innings);
  const chasing = card.target != null;
  const ballsLeft = BALLS_PER_INNINGS - card.legalBalls;
  const needed = chasing ? Math.max(0, card.target - card.score) : null;
  return {
    innings: card.innings,
    batting: card.batting,
    bowling: card.bowling,
    score: card.score,
    wickets: card.wickets,
    overs: card.overs,
    legalBalls: card.legalBalls,
    runRate: Number(card.runRate.toFixed(2)),
    target: card.target,
    needed,
    ballsLeft,
    requiredRate: chasing && ballsLeft > 0 ? Number(ratePerOver(needed, ballsLeft).toFixed(2)) : null,
    inningsOver: card.finished,
    result: buildResult(balls),
  };
}

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

/** Who won, once the second innings is over. Null until then. */
export function buildResult(balls) {
  const second = buildInnings(balls, 2);
  if (!second?.finished) return null;
  const firstScore = second.target - 1;
  if (second.score > firstScore) {
    const margin = plural(MAX_WICKETS - second.wickets, 'wicket');
    return { winner: second.batting, margin: `by ${margin}`, tie: false };
  }
  if (second.score === firstScore) return { winner: null, margin: null, tie: true };
  return { winner: second.bowling, margin: `by ${plural(firstScore - second.score, 'run')}`, tie: false };
}
