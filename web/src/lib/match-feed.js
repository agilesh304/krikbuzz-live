// The browser's end of the live feed. It keeps one list of balls, and every
// screen is worked out from that list.
//
// The rules that make catching up work:
//  - remember the last seq, and reconnect with it
//  - ignore any ball already seen
//  - put every ball through one queue, so a live ball that arrives while missed
//    ones are being shown waits its turn and the score never runs ahead
import { buildResult, isInningsOver } from '../../../shared/cricket.js';
import { api } from './api.js';

const STITCH_MS = 120;          // one missed ball at a time...
const MAX_STEPS = 20;           // ...but never more than this many steps
const SILENCE_MS = 12_000;      // the server says something every 5 s
const HIDDEN_MS = 5 * 60_000;   // a tab nobody looks at stops listening after this
const MOMENT_MS = 2_200;
const BIG_MOMENT_MS = 6_000;
const MAX_CHAT = 100;

const calmMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
export const overKey = ({ innings, over }) => `${innings}-${over}`;

export class MatchFeed {
  constructor(matchId) {
    this.matchId = matchId;
    this.listeners = new Set();
    this.queue = [];
    this.lastSeq = 0;
    this.attempt = 0;
    this.state = {
      status: 'loading',        // loading | live | catching | offline | error
      match: null,
      balls: [],                // the current game
      chat: [],
      fans: 0,
      summaries: {},            // innings -> highlights
      overResults: {},          // "innings-over" -> { runs, bucket }
      leaders: null,
      catchUp: null,            // { total, balls }
      droppedAfter: null,       // seq of the last ball before the connection dropped
      retryAt: null,
      savedAt: null,            // set when this is the offline copy
      moment: null,             // { kind, ball, result }
    };
  }

  // ---- for React ----
  subscribe = (listener) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  getState = () => this.state;
  set(changes) {
    this.state = { ...this.state, ...changes };
    this.listeners.forEach((listener) => listener());
  }

  // ---- connecting ----
  start() {
    this.stopped = false;
    window.addEventListener('online', this.retryNow);
    window.addEventListener('offline', this.onOffline);
    document.addEventListener('visibilitychange', this.onVisible);
    this.watchdog = setInterval(() => {
      if (this.socket?.readyState === WebSocket.OPEN && Date.now() - this.heardAt > SILENCE_MS) this.drop();
    }, 2_000);
    this.load();
  }

  stop() {
    this.stopped = true;
    window.removeEventListener('online', this.retryNow);
    window.removeEventListener('offline', this.onOffline);
    document.removeEventListener('visibilitychange', this.onVisible);
    clearInterval(this.watchdog);
    clearTimeout(this.retryTimer);
    clearTimeout(this.queueTimer);
    clearTimeout(this.momentTimer);
    clearTimeout(this.sleepTimer);
    this.closeSocket();
  }

  /** The first look comes over HTTP: it's compressed, and it can be saved for offline. */
  load = async () => {
    this.set({ status: 'loading' });
    try {
      const path = `/matches/${this.matchId}`;
      const [{ match, summaries }, { balls, savedAt }, { messages }] = await Promise.all([
        api(path), api(`${path}/balls?since=0`), api(`${path}/chat`),
      ]);
      if (this.stopped) return;
      this.lastSeq = balls.at(-1)?.seq ?? 0;
      this.queue = [];
      this.set({
        match, balls, chat: messages, fans: match.fans, savedAt: savedAt ?? null,
        summaries: Object.fromEntries(summaries.map((summary) => [summary.innings, summary])),
        overResults: {}, catchUp: null, droppedAfter: null,
      });
      if (savedAt) this.onOffline();
      else this.connect();
    } catch {
      if (!this.stopped) this.set({ status: 'error' });
    }
  };

  connect() {
    this.closeSocket();
    clearTimeout(this.retryTimer);
    const { protocol, host } = window.location;
    const socket = new WebSocket(`${protocol === 'https:' ? 'wss' : 'ws'}://${host}/ws?matchId=${this.matchId}&since=${this.lastSeq}`);
    this.socket = socket;
    this.heardAt = Date.now();
    socket.onmessage = (event) => {
      this.heardAt = Date.now();
      this.receive(JSON.parse(event.data));
    };
    socket.onclose = () => { if (this.socket === socket) this.drop(); };
  }

  closeSocket() {
    const { socket } = this;
    this.socket = null; // so its onclose is ignored
    socket?.close();
  }

  /** The connection is gone. Try again soon, but not all fans at the same instant. */
  drop() {
    this.closeSocket();
    if (this.stopped) return;
    const ceiling = Math.min(8_000, 1_000 * 2 ** this.attempt);
    const delay = ceiling / 2 + Math.random() * (ceiling / 2);
    this.attempt += 1;
    this.set({
      status: 'offline',
      retryAt: Date.now() + delay,
      droppedAfter: this.state.status === 'offline' ? this.state.droppedAfter : this.lastSeq,
    });
    clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(() => this.connect(), delay);
  }

  onOffline = () => this.drop();
  retryNow = () => {
    if (this.state.status !== 'offline') return;
    this.set({ retryAt: null });
    this.connect();
  };
  /** A forgotten tab would use up the fan's data, and the server's, all day long. */
  sleep = () => {
    this.asleep = true;
    clearTimeout(this.retryTimer);
    this.closeSocket();
  };
  /** Phones freeze pages in the background, so check the line when the fan is back. */
  onVisible = () => {
    clearTimeout(this.sleepTimer);
    if (document.visibilityState !== 'visible') {
      this.sleepTimer = setTimeout(this.sleep, HIDDEN_MS);
    } else if (this.asleep) {
      this.asleep = false;
      this.load();
    } else if (this.state.status === 'offline') this.retryNow();
    else if (this.socket && Date.now() - this.heardAt > SILENCE_MS / 2) this.drop();
  };

  // ---- messages ----
  receive(message) {
    switch (message.type) {
      case 'hello': return this.onHello(message);
      case 'ball': return this.onBall(message);
      case 'commentary': return this.setLines([message]);
      case 'fans': return this.set({ fans: message.fans });
      case 'chat': return this.set({ chat: [...this.state.chat, message].slice(-MAX_CHAT) });
      case 'over_result': return this.set({
        overResults: { ...this.state.overResults, [overKey(message)]: message }, leaders: message.leaders,
      });
      case 'summary': return this.set({ summaries: { ...this.state.summaries, [message.innings]: message } });
      default: return undefined;
    }
  }

  onHello({ missed, lastSeq, fans, lines }) {
    this.attempt = 0;
    // A server that is behind us has a different record. Start again from its copy.
    if (lastSeq < this.lastSeq) return this.load();
    if (this.state.savedAt) this.set({ savedAt: null });
    this.setLines(lines);
    if (missed === 0) {
      this.set({ status: 'live', fans, retryAt: null, droppedAfter: null, catchUp: null });
    } else {
      const firstLook = this.state.balls.length === 0;
      this.stepSize = calmMotion() || firstLook ? Infinity : Math.ceil(missed / MAX_STEPS);
      this.set({ status: 'catching', fans, retryAt: null, catchUp: { total: missed, balls: [] } });
    }
    return undefined;
  }

  onBall(ball) {
    if (ball.seq <= this.lastSeq) return; // seen it
    this.lastSeq = ball.seq;
    this.queue.push(ball);
    if (this.state.status === 'catching') this.stitchNext();
    else this.show(this.queue.splice(0), true);
  }

  /** Sews the missed balls in, oldest first, then goes live. */
  stitchNext() {
    if (this.queueTimer) return;
    this.queueTimer = setTimeout(() => {
      this.queueTimer = null;
      const batch = this.queue.splice(0, this.stepSize);
      if (batch.length > 0) {
        const { catchUp } = this.state;
        this.show(batch, false);
        this.set({ catchUp: { ...catchUp, balls: [...catchUp.balls, ...batch] } });
      }
      if (this.queue.length > 0) this.stitchNext();
      else if (this.state.status === 'catching' && this.state.catchUp.balls.length >= this.state.catchUp.total) {
        this.set({ status: 'live', catchUp: null });
      }
    }, STITCH_MS);
  }

  show(batch, isLive) {
    let { balls, summaries, overResults } = this.state;
    let finished = null;
    for (const ball of batch) {
      if (balls.length > 0 && balls[0].game !== ball.game) {
        balls = [];
        summaries = {};
        overResults = {};
      }
      balls = [...balls, ball];
      if (ball.innings === 2 && isInningsOver(ball)) finished = buildResult(balls);
    }
    this.set({ balls, summaries, overResults });
    if (isLive && batch.length === 1) this.celebrate(batch[0], finished);
  }

  celebrate(ball, result) {
    const kind = result ? 'result'
      : isInningsOver(ball) ? 'innings'
        : ball.wicket ? 'wicket'
          : ball.batRuns === 6 ? 'six'
            : ball.batRuns === 4 ? 'four' : null;
    const big = kind === 'result' || kind === 'innings';
    const { moment } = this.state;
    // The next ball ends a six early, but the end of an innings gets its time.
    if (moment?.big && !big) return;
    if (!kind && !moment) return;
    clearTimeout(this.momentTimer);
    this.set({ moment: kind && { kind, ball, result, big } });
    if (kind) this.momentTimer = setTimeout(() => this.set({ moment: null }), big ? BIG_MOMENT_MS : MOMENT_MS);
  }

  setLines(lines) {
    if (!lines?.length) return;
    const bySeq = new Map(lines.map((line) => [line.seq, line]));
    const update = (ball) => {
      const line = bySeq.get(ball.seq);
      return line ? { ...ball, commentary: line.commentary, commentarySource: line.commentarySource } : ball;
    };
    this.queue = this.queue.map(update);
    this.set({ balls: this.state.balls.map(update) });
  }
}
