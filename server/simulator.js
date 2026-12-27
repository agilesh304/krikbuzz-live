// The ball simulator. Two pure functions:
//   bowl(state)            decides what happens next
//   applyBall(state, ball) works out where the game stands afterwards
// After a restart the engine feeds the stored balls back through applyBall,
// so a resumed match is in exactly the state it was in before.
import { TEAMS } from '../shared/teams.js';
import { BALLS_PER_OVER, isInningsOver, oversText } from '../shared/cricket.js';

const ZONES = ['fine leg', 'square leg', 'midwicket', 'long on', 'straight', 'long off', 'cover', 'point', 'third'];
const MAX_OVERS_PER_BOWLER = 4;

/** The outcomes an admin can ask for on POST /simulate. */
export const FORCED = ['dot', '1', '2', '3', '4', '6', 'wicket', 'wide', 'noball'];

const pick = (list, random) => list[Math.floor(random() * list.length)];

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

/** Fewest overs first, never two in a row, never more than four each. */
function chooseBowler(state, random) {
  const team = TEAMS[state.bowling];
  const available = team.bowlers
    .map((index) => team.players[index])
    .filter((name) => name !== state.lastBowler && (state.oversBowled[name] ?? 0) < MAX_OVERS_PER_BOWLER)
    .sort((a, b) => (state.oversBowled[a] ?? 0) - (state.oversBowled[b] ?? 0));
  return pick(available.slice(0, 2), random);
}

/** Decides runs, extras or a wicket. The last five overs are wilder. */
function chooseOutcome(state, random) {
  const death = state.over >= 15;
  const roll = random();
  if (roll < 0.04) return 'wide';
  if (roll < 0.048) return 'noball';
  if (random() < (death ? 0.075 : 0.045)) return 'wicket';
  if (random() < 0.012) return 'legbye';
  const shot = random() / (state.wickets >= 6 ? 0.6 : 1); // the tail scores less
  if (shot < (death ? 0.26 : 0.36)) return 'dot';
  if (shot < 0.70) return '1';
  if (shot < 0.77) return '2';
  if (shot < 0.775) return '3';
  if (shot < (death ? 0.90 : 0.92)) return '4';
  return shot < 1 ? '6' : '1';
}

function chooseWicket(state, random) {
  const catcher = pick(TEAMS[state.bowling].players, random);
  // You can only be run out on a free hit.
  if (state.freeHit) return { kind: 'run out', fielder: catcher };
  const kind = pick(['caught', 'caught', 'caught', 'caught', 'bowled', 'bowled', 'lbw', 'lbw', 'run out'], random);
  return { kind, fielder: kind === 'caught' || kind === 'run out' ? catcher : null };
}

export function bowl(state, random = Math.random, forced = null) {
  const bowler = state.bowler ?? chooseBowler(state, random);
  const outcome = forced ?? chooseOutcome(state, random);
  const spinner = TEAMS[state.bowling].players.indexOf(bowler) % 2 === 1;

  let batRuns = 0;
  let extras = 0;
  let extraType = null;
  let wicket = null;
  if (outcome === 'wide') { extras = 1; extraType = 'wide'; }
  else if (outcome === 'noball') { extras = 1; extraType = 'noball'; batRuns = pick([0, 1, 1, 4], random); }
  else if (outcome === 'legbye') { extras = 1; extraType = 'legbye'; }
  else if (outcome === 'wicket') wicket = chooseWicket(state, random);
  else if (outcome !== 'dot') batRuns = Number(outcome);

  const legal = extraType !== 'wide' && extraType !== 'noball';
  const legalInOver = state.legalInOver + (legal ? 1 : 0);
  const legalBalls = state.legalBalls + (legal ? 1 : 0);
  const runs = batRuns + extras;
  return {
    innings: state.innings,
    over: state.over,                              // counted from 0, as in "16.3"
    ball: legal ? legalInOver : legalInOver + 1,   // a wide is re-bowled under the same number
    batting: state.batting,
    bowling: state.bowling,
    striker: state.striker,
    nonStriker: state.nonStriker,
    bowler,
    runs, batRuns, extras, extraType, legal, wicket,
    freeHit: state.freeHit,
    zone: pick(ZONES, random),
    kmh: Math.round(spinner ? 84 + random() * 12 : 128 + random() * 16),
    // where the innings stands after this ball
    score: state.score + runs,
    wickets: state.wickets + (wicket ? 1 : 0),
    legalBalls,
    overs: oversText(legalBalls),
    target: state.target,
  };
}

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
