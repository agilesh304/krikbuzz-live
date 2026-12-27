import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bucketFor, hasStarted, nextOver, pointsFor } from '../../shared/predictions.js';

test('runs fall into the right bucket', () => {
  assert.deepEqual([0, 5, 6, 10, 11, 36].map(bucketFor), ['0-5', '0-5', '6-10', '6-10', '11+', '11+']);
});

test('10 for the right bucket, 3 for the next one, 0 for two away', () => {
  assert.equal(pointsFor('6-10', 7), 10);
  assert.equal(pointsFor('0-5', 7), 3);
  assert.equal(pointsFor('11+', 7), 3);
  assert.equal(pointsFor('0-5', 14), 0);
});

const at = (innings, over, more = {}) => ({ innings, over, wickets: 2, legalBalls: over * 6 + 1, score: 50, target: null, ...more });

test('an over is locked from its first ball', () => {
  assert.equal(hasStarted({ innings: 1, over: 4 }, at(1, 4)), true);
  assert.equal(hasStarted({ innings: 1, over: 5 }, at(1, 4)), false);
  assert.equal(hasStarted({ innings: 1, over: 19 }, at(2, 0)), true);
  assert.equal(hasStarted({ innings: 1, over: 0 }, null), false);
});

test('the next over rolls into the second innings, then stops', () => {
  assert.deepEqual(nextOver(at(1, 4)), { innings: 1, over: 5 });
  assert.deepEqual(nextOver(at(1, 19)), { innings: 2, over: 0 });
  assert.deepEqual(nextOver(at(1, 12, { wickets: 10 })), { innings: 2, over: 0 }, 'all out early');
  assert.equal(nextOver(at(2, 19)), null);
});
