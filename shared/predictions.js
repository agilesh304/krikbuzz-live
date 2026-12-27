// The rules of the prediction game, shared by the server and the browser.
import { OVERS_PER_INNINGS, isInningsOver } from './cricket.js';

export const BUCKETS = ['0-5', '6-10', '11+'];

export const bucketFor = (runs) => (runs <= 5 ? '0-5' : runs <= 10 ? '6-10' : '11+');

/** 10 for the right bucket, 3 for the one next to it, 0 for two away. */
export function pointsFor(bucket, runs) {
  const distance = Math.abs(BUCKETS.indexOf(bucket) - BUCKETS.indexOf(bucketFor(runs)));
  return [10, 3, 0][distance];
}

/** True once any ball of that over (or of a later one) has been bowled. */
export function hasStarted({ innings, over }, lastBall) {
  if (!lastBall) return false;
  return lastBall.innings > innings || (lastBall.innings === innings && lastBall.over >= over);
}

/** The over fans can call right now, or null in the last over of a game. */
export function nextOver(lastBall) {
  if (!lastBall) return { innings: 1, over: 0 };
  const inningsDone = isInningsOver(lastBall);
  if (!inningsDone && lastBall.over + 1 < OVERS_PER_INNINGS) {
    return { innings: lastBall.innings, over: lastBall.over + 1 };
  }
  return lastBall.innings === 1 ? { innings: 2, over: 0 } : null;
}
