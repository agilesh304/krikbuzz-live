// The plain description of a ball, built from its data alone. It goes out with
// the ball itself, so the feed always has words even before (or without) AI.
import { surname } from './teams.js';

const toZone = (zone) => (zone === 'straight' ? 'down the ground' : `to ${zone}`);

const RUNNING = { 1: 'takes a single', 2: 'runs two', 3: 'runs three' };

export function plainLine(ball) {
  const batter = surname(ball.striker);
  const bowler = surname(ball.bowler);
  if (ball.wicket) {
    const { kind, fielder } = ball.wicket;
    if (kind === 'caught') {
      return fielder === ball.bowler ? `Out! ${batter} is caught and bowled by ${bowler}.` : `Out! ${batter} is caught by ${surname(fielder)}, bowled ${bowler}.`;
    }
    if (kind === 'run out') return `Out! ${batter} is run out by ${surname(fielder)}.`;
    return kind === 'lbw' ? `Out! ${batter} is lbw to ${bowler}.` : `Out! ${bowler} bowls ${batter}.`;
  }
  if (ball.extraType === 'wide') return `Wide from ${bowler}.`;
  if (ball.extraType === 'noball') {
    return ball.batRuns ? `No-ball from ${bowler}, and ${batter} takes ${ball.batRuns} off it.` : `No-ball from ${bowler}. Free hit next.`;
  }
  if (ball.extraType === 'legbye') return `Leg bye, off ${batter}'s pads.`;
  const where = toZone(ball.zone);
  if (ball.batRuns === 6) return `Six! ${batter} sends it ${where}.`;
  if (ball.batRuns === 4) return `Four! ${batter} finds the rope ${where}.`;
  if (ball.batRuns === 0) return `${batter} plays it ${where}. No run.`;
  return `${batter} ${RUNNING[ball.batRuns]} ${where}.`;
}
