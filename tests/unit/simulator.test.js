import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bowl } from '../../server/simulator.js';
import { applyBall, startGame } from '../../shared/state.js';
import { buildInnings, buildResult } from '../../shared/cricket.js';
import { seededRandom } from '../helpers.js';

function playGame(seed) {
  const random = seededRandom(seed);
  let state = startGame('KON', 'DEC');
  const balls = [];
  while (!state.finished) {
    const ball = { seq: balls.length + 1, ...bowl(state, random) };
    balls.push(ball);
    state = applyBall(state, ball);
  }
  return balls;
}
const games = Array.from({ length: 200 }, (_, seed) => playGame(seed));

test('every game follows the laws of a T20', () => {
  for (const balls of games) {
    for (const innings of [1, 2]) {
      const card = buildInnings(balls, innings);
      assert.ok(card.wickets <= 10);
      assert.ok(card.legalBalls <= 120);
      assert.ok(card.finished, 'an innings only stops when it is over');
      for (const over of card.byOver.slice(0, -1)) assert.equal(over.legalBalls, 6);
      for (const bowler of card.bowlers) assert.ok(bowler.legalBalls <= 24, 'four overs at most');
      const own = balls.filter((ball) => ball.innings === innings);
      const bowlerOf = card.byOver.map(({ over }) => new Set(own.filter((ball) => ball.over === over).map((ball) => ball.bowler)));
      bowlerOf.forEach((names, over) => {
        assert.equal(names.size, 1, 'one bowler per over');
        if (over > 0) assert.notDeepEqual(names, bowlerOf[over - 1], 'never two overs in a row');
      });
    }
  }
});

test('the total carried by the last ball equals the sum of all the balls', () => {
  for (const balls of games) {
    for (const innings of [1, 2]) {
      const card = buildInnings(balls, innings);
      const last = balls.findLast((ball) => ball.innings === innings);
      assert.equal(card.score, last.score);
      assert.equal(card.wickets, last.wickets);
      assert.equal(card.overs, last.overs);
      const fromBatters = card.batters.reduce((sum, batter) => sum + batter.runs, 0) + card.extras.total;
      assert.equal(fromBatters, card.score, 'batters plus extras make the score');
      const fromBowlers = card.bowlers.reduce((sum, bowler) => sum + bowler.runs, 0) + card.extras.legbye;
      assert.equal(fromBowlers, card.score, 'bowlers plus leg byes make the score');
    }
  }
});

test('the chase ends on the ball that passes the target, and there is always a result', () => {
  for (const balls of games) {
    const second = balls.filter((ball) => ball.innings === 2);
    assert.ok(second.slice(0, -1).every((ball) => ball.score < ball.target));
    assert.ok(buildResult(balls));
  }
});

test('nobody is out on a free hit except run out', () => {
  const freeHitWickets = games.flat().filter((ball) => ball.freeHit && ball.wicket);
  assert.ok(freeHitWickets.every((ball) => ball.wicket.kind === 'run out'));
});

test('replaying stored balls gives the same state as playing them live', () => {
  const random = seededRandom(7);
  let live = startGame('KON', 'DEC');
  const balls = [];
  for (let i = 0; i < 90; i += 1) {
    const ball = bowl(live, random);
    balls.push(JSON.parse(JSON.stringify(ball))); // as if it had been through the database
    live = applyBall(live, ball);
  }
  assert.deepEqual(balls.reduce(applyBall, startGame('KON', 'DEC')), live);
});

test('an admin can force any outcome', () => {
  const state = startGame('KON', 'DEC');
  assert.ok(bowl(state, Math.random, 'wicket').wicket);
  assert.equal(bowl(state, Math.random, '6').batRuns, 6);
  assert.equal(bowl(state, Math.random, 'wide').legal, false);
});
