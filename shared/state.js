// Where a game stands: who is on strike, who is bowling, what is needed.
// applyBall() takes the state before a ball and returns the state after it, so
// the state is always "all the balls so far, added up". The server uses that to
// pick up a match after a restart, and the browser to show who is on strike.
import { TEAMS } from './teams.js';
import { BALLS_PER_OVER, isInningsOver } from './cricket.js';

function startInnings(innings, batting, bowling, target) {
  return {
    innings, batting, bowling, target,
    score: 0, wickets: 0, legalBalls: 0,
    over: 0, legalInOver: 0,
    striker: TEAMS[batting].players[0],
    nonStriker: TEAMS[batting].players[1],
    nextBatter: 2,
    bowler: null, lastBowler: null, oversBowled: {},
    freeHit: false, finished: false,
  };
}

export const startGame = (teamA, teamB) => startInnings(1, teamA, teamB, null);

export function applyBall(state, ball) {
  const next = {
    ...state,
    score: ball.score,
    wickets: ball.wickets,
    legalBalls: ball.legalBalls,
    legalInOver: state.legalInOver + (ball.legal ? 1 : 0),
    bowler: ball.bowler,
    // a free hit stays on if the free hit itself was a wide or no-ball
    freeHit: ball.extraType === 'noball' || (state.freeHit && !ball.legal),
  };
  const swapEnds = () => { [next.striker, next.nonStriker] = [next.nonStriker, next.striker]; };

  if (isInningsOver(ball)) {
    if (ball.innings === 2) return { ...next, finished: true };
    return startInnings(2, state.bowling, state.batting, ball.score + 1);
  }

  // The one-run penalty for a wide or no-ball isn't run, so it never swaps ends.
  const runsRun = ball.extraType === 'legbye' ? ball.extras : ball.batRuns;
  if (runsRun % 2 === 1) swapEnds();
  if (ball.wicket) {
    next.striker = TEAMS[state.batting].players[state.nextBatter];
    next.nextBatter = state.nextBatter + 1;
  }

  if (next.legalInOver === BALLS_PER_OVER) {
    swapEnds();
    next.over += 1;
    next.legalInOver = 0;
    next.oversBowled = { ...state.oversBowled, [ball.bowler]: (state.oversBowled[ball.bowler] ?? 0) + 1 };
    next.lastBowler = ball.bowler;
    next.bowler = null;
  }
  return next;
}
