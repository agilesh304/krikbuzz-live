// The WebSocket hub: /ws?matchId=<id>&since=<seq>
//
// The promise to a fan is: every ball after `since`, in order, none twice, and
// the missed ones before any live one. It holds because the last step of join()
// is synchronous. Node runs one thing at a time, so between reading the missed
// balls and stepping into the room, no new ball can go out.
import { WebSocketServer } from 'ws';

const PING_EVERY_MS = 25_000;
const MAX_BACKLOG_BYTES = 1_000_000;
const RECENT_LINES = 12;

// Balls are turned into text once and that text is sent to everyone.
// A ball that gets commentary is a new object, so it gets new text.
const wire = new WeakMap();
function toWire(ball) {
  if (!wire.has(ball)) wire.set(ball, JSON.stringify(ball));
  return wire.get(ball);
}

export class Hub {
  constructor() {
    this.rooms = new Map();    // match id -> { live, fans: Set of sockets, delivered: [...] }
    this.sockets = new WebSocketServer({ noServer: true, perMessageDeflate: false, maxPayload: 4096 });
  }

  addMatch(live) {
    this.rooms.set(live.match.id, { live, fans: new Set(), delivered: [], announced: 0 });
  }

  attach(httpServer) {
    httpServer.on('upgrade', (req, socket, head) => {
      const url = new URL(req.url, 'http://localhost');
      const room = this.rooms.get(url.searchParams.get('matchId'));
      if (url.pathname !== '/ws' || !room) {
        socket.end('HTTP/1.1 404 Not Found\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
        return;
      }
      const since = Number(url.searchParams.get('since') ?? NaN);
      this.sockets.handleUpgrade(req, socket, head, (ws) => {
        ws.on('error', () => ws.terminate());
        this.join(room, ws, Number.isInteger(since) && since >= 0 ? since : null)
          .catch((error) => {
            console.error('[hub] join failed:', error.message);
            ws.close(1011, 'Try again');
          });
      });
    });

    this.pingTimer = setInterval(() => this.dropDeadSockets(), PING_EVERY_MS);
    this.fansTimer = setInterval(() => this.announceFans(), 5_000);
  }

  async join(room, ws, since) {
    const { live, fans } = room;
    ws.isAlive = true;
    ws.on('pong', () => { ws.isAlive = true; });
    ws.on('close', () => fans.delete(ws));

    // Only a fan who has been away for more than a game needs the database.
    const older = since === null ? [] : await live.olderThanMemory(since);

    // ---- nothing below waits for anything ----
    const lastOlder = older.at(-1)?.seq ?? since;
    const missed = since === null ? [] : [...older, ...live.log.after(lastOlder)];
    ws._socket?.cork(); // one network write for the whole replay
    ws.send(JSON.stringify({
      type: 'hello',
      matchId: live.match.id,
      lastSeq: live.log.lastSeq,
      missed: missed.length,
      fans: fans.size + 1,
      // commentary that may have arrived while this fan was away
      lines: live.log.balls.filter((ball) => ball.commentary && since && ball.seq <= since).slice(-RECENT_LINES)
        .map(({ seq, commentary, commentarySource }) => ({ seq, commentary, commentarySource })),
    }));
    for (const ball of missed) ws.send(toWire(ball));
    ws._socket?.uncork();
    if (ws.readyState === ws.OPEN) fans.add(ws);
  }

  broadcastBall(ball) {
    const room = this.rooms.get(ball.matchId);
    this.sendToAll(room, toWire(ball));
    room.delivered = [{ seq: ball.seq, ms: Date.now() - Date.parse(ball.ts) }, ...room.delivered].slice(0, 8);
  }

  broadcast(matchId, message) {
    this.sendToAll(this.rooms.get(matchId), JSON.stringify(message));
  }

  sendToAll(room, text) {
    for (const ws of room.fans) {
      // Too far behind to catch up on this connection. Closing it makes the app
      // reconnect with its last seq, and one slow phone never holds up the rest.
      if (ws.bufferedAmount > MAX_BACKLOG_BYTES) ws.terminate();
      else ws.send(text);
    }
  }

  fanCount(matchId) { return this.rooms.get(matchId).fans.size; }
  delivered(matchId) { return this.rooms.get(matchId).delivered; }

  announceFans() {
    for (const [matchId, room] of this.rooms) {
      if (room.fans.size === room.announced) continue;
      room.announced = room.fans.size;
      this.broadcast(matchId, { type: 'fans', fans: room.fans.size });
    }
  }

  /** A phone that loses signal doesn't say goodbye. No answer to a ping means it's gone. */
  dropDeadSockets() {
    for (const { fans } of this.rooms.values()) {
      for (const ws of fans) {
        if (!ws.isAlive) { ws.terminate(); continue; }
        ws.isAlive = false;
        ws.ping();
      }
    }
  }

  close() {
    clearInterval(this.pingTimer);
    clearInterval(this.fansTimer);
    for (const { fans } of this.rooms.values()) {
      for (const ws of fans) ws.close(1012, 'Restarting');
    }
    this.sockets.close();
  }
}
