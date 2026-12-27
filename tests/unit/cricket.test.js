import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildInnings, buildResult, oversText, ratePerOver } from '../../shared/cricket.js';

const base = { innings: 1, over: 0, batting: 'KON', bowling: 'DEC', striker: 'T. Barve', nonStriker: 'S. Kolhe', bowler: 'C. Yellapu', target: null, legal: true, extras: 0, extraType: null, wicket: null };
const ball = (batRuns, more = {}) => ({ ...base, batRuns, runs: batRuns + (more.extras ?? 0), ...more });
const wide = () => ball(0, { extras: 1, extraType: 'wide', legal: false });
const noBall = (batRuns) => ball(batRuns, { extras: 1, extraType: 'noball', legal: false });
const legBye = () => ball(0, { extras: 1, extraType: 'legbye' });

test('overs count legal balls only', () => {
  assert.equal(oversText(99), '16.3');
  assert.equal(oversText(120), '20.0');
  const card = buildInnings([ball(1), wide(), noBall(4), ball(0), legBye()], 1);
  assert.equal(card.overs, '0.3');
  assert.equal(card.score, 8);
});

test('extras go to the right place', () => {
  const card = buildInnings([wide(), noBall(4), legBye(), ball(6)], 1);
  const [batter] = card.batters;
  const [bowler] = card.bowlers;
  assert.deepEqual(card.extras, { wide: 1, noball: 1, legbye: 1, total: 3 });
  assert.equal(batter.runs, 10);
  assert.equal(batter.balls, 3, 'a wide is not a ball faced, a no-ball is');
  assert.equal(bowler.runs, 12, 'leg byes are not charged to the bowler');
});

test('a run out is not credited to the bowler', () => {
  const card = buildInnings([ball(0, { wicket: { kind: 'run out', fielder: 'H. Vemula' } }), ball(0, { striker: 'A. Munshi', wicket: { kind: 'bowled', fielder: null } })], 1);
  assert.equal(card.wickets, 2);
  assert.equal(card.bowlers[0].wickets, 1);
});

test('run rate is runs per six legal balls', () => {
  assert.equal(ratePerOver(148, 99).toFixed(2), '8.97');
  assert.equal(ratePerOver(0, 0), 0);
});

test('results are worded from the final score', () => {
  const chase = (score, wickets, legalBalls) => Array.from({ length: legalBalls }, (_, i) => ({
    ...base, innings: 2, batting: 'DEC', bowling: 'KON', target: 11, over: Math.floor(i / 6),
    batRuns: i === 0 ? score : 0, runs: i === 0 ? score : 0,
    wicket: i > 0 && i <= wickets ? { kind: 'bowled', fielder: null } : null,
  }));
  assert.equal(buildResult(chase(5, 0, 60)), null, 'no result while the chase is on');
  assert.deepEqual(buildResult(chase(12, 0, 1)), { winner: 'DEC', margin: 'by 10 wickets', tie: false });
  assert.deepEqual(buildResult(chase(9, 3, 120)), { winner: 'KON', margin: 'by 1 run', tie: false });
  assert.deepEqual(buildResult(chase(10, 3, 120)), { winner: null, margin: null, tie: true });
});
