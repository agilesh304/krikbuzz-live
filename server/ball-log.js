// The balls of the current game and the one before it, in memory, in order.
// Postgres is the record. This is the copy that live traffic reads, so 1,000
// fans reconnecting at once costs no database queries at all.
export class BallLog {
  balls = [];

  get last() { return this.balls.at(-1) ?? null; }
  get lastSeq() { return this.last?.seq ?? 0; }
  get firstSeq() { return this.balls[0]?.seq ?? 1; }
  get game() { return this.last?.game ?? 1; }

  /** Adds the next ball. Returns false if it was already here. */
  append(ball) {
    if (ball.seq <= this.lastSeq) return false;
    if (ball.game !== this.game) {
      this.balls = this.balls.filter((old) => old.game >= ball.game - 1);
    }
    this.balls.push(ball);
    return true;
  }

  currentGame() {
    return this.balls.filter((ball) => ball.game === this.game);
  }

  /** Every ball after `seq`. 0 means "I have nothing", so it starts at the current game. */
  after(seq) {
    if (seq === 0) return this.currentGame();
    let from = this.balls.length;
    while (from > 0 && this.balls[from - 1].seq > seq) from -= 1;
    return this.balls.slice(from);
  }

  /** Swaps in a copy with the commentary added. Returns null if the ball is gone. */
  setCommentary(seq, commentary, commentarySource) {
    const index = this.balls.findLastIndex((ball) => ball.seq === seq);
    if (index === -1) return null;
    this.balls[index] = { ...this.balls[index], commentary, commentarySource };
    return this.balls[index];
  }
}
