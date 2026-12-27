// One match on this server: its balls in memory, the engine that may be bowling
// them, and what has to happen after each one.
import { BallLog } from './ball-log.js';
import { Engine } from './engine.js';
import { loadBalls, startOfRecentGames } from './ball-store.js';
import { BALLS_PER_OVER, buildInnings, buildResult, buildScoreboard, isInningsOver } from '../shared/cricket.js';
import { nextOver } from '../shared/predictions.js';
import { TEAMS } from '../shared/teams.js';

/** Older games keep their result, but their balls are deleted: see ARCHITECTURE.md. */
export const GAMES_KEPT = 10;

export class LiveMatch {
  constructor({ db, bus, hub, match, intervalMs, random, afterBall }) {
    Object.assign(this, { db, hub, match });
    this.log = new BallLog();
    this.engine = new Engine({
      db, match, log: this.log, intervalMs, random,
      publish: (ball) => {
        bus.publish(ball);     // runs receive() below, so the ball is in the log now
        afterBall(this, ball); // only here, so only the server that bowled it does this
      },
      follow: () => this.fillGap(),
    });
    this.fillingGap = false;
  }

  async load() {
    const after = await startOfRecentGames(this.db, this.match.id);
    for (const ball of await loadBalls(this.db, this.match.id, after)) this.log.append(ball);
  }

  /** Balls a fan needs that are too old to be in memory. */
  async olderThanMemory(since) {
    if (since === 0 || since + 1 >= this.log.firstSeq) return [];
    return loadBalls(this.db, this.match.id, since, this.log.firstSeq);
  }

  /** A ball from this server's engine, or from another server through Redis. */
  receive(ball) {
    const { lastSeq } = this.log;
    if (ball.seq <= lastSeq) return;
    if (ball.seq > lastSeq + 1) {
      this.fillGap().catch((error) => console.error('[match] gap not filled:', error.message));
      return;
    }
    this.log.append(ball);
    this.hub.broadcastBall(ball);
  }

  /** Redis doesn't promise delivery. A jump in seq shows a loss, and Postgres has the rest. */
  async fillGap() {
    if (this.fillingGap) return;
    this.fillingGap = true;
    try {
      for (const ball of await loadBalls(this.db, this.match.id, this.log.lastSeq)) {
        if (this.log.append(ball)) this.hub.broadcastBall(ball);
      }
    } finally {
      this.fillingGap = false;
    }
  }

  /** What this ball brought to an end, if anything. */
  endings(ball) {
    const innings = isInningsOver(ball);
    const over = innings || (ball.legal && ball.ball === BALLS_PER_OVER);
    return { over, innings, game: innings && ball.innings === 2 };
  }

  /** The game and over a prediction would be for right now. */
  openOver() {
    const { last } = this.log;
    if (last && this.endings(last).game) return { game: last.game + 1, innings: 1, over: 0 };
    const over = nextOver(last);
    return over && { game: this.log.game, ...over };
  }

  describe() {
    const { match, log, engine } = this;
    const balls = log.currentGame();
    const card = buildScoreboard(balls);
    const { innings, over } = this.openOver() ?? {};
    return {
      id: match.id,
      title: `${TEAMS[match.teamA].name} v ${TEAMS[match.teamB].name}`,
      status: !card ? 'upcoming' : card.result && !match.loops ? 'finished' : 'live',
      loops: match.loops,
      teams: [match.teamA, match.teamB].map((code) => ({ code, name: TEAMS[code].name, short: TEAMS[code].short })),
      game: log.game,
      lastSeq: log.lastSeq,
      scoreboard: card,
      firstInnings: card?.innings === 2 ? scoreLine(buildInnings(balls, 1)) : null,
      nextOver: over === undefined ? null : { innings, over },
      fans: this.hub.fanCount(match.id),
      secondsPerBall: engine.intervalMs / 1000,
    };
  }

  /** The last finished game, in words. */
  resultOf(game) {
    const balls = this.log.balls.filter((ball) => ball.game === game);
    const result = buildResult(balls);
    if (!result) return null;
    return {
      winner: result.winner,
      summary: result.tie ? 'Match tied' : `${TEAMS[result.winner].short} won ${result.margin}`,
      innings: [1, 2].map((innings) => scoreLine(buildInnings(balls, innings))),
    };
  }
}

const scoreLine = ({ batting, score, wickets, overs }) => ({ team: batting, score, wickets, overs });
