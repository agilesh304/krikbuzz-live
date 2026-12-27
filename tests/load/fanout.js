// Is the live feed fast and complete with 50 fans watching? Works on any address:
//   npm run test:fanout -- https://your-app.example.com        (add a number for more fans)
// 50 clients watch 15 balls. Halfway, 10 of them drop out for three balls and
// come back with their last seq. Every client must end up with every ball, once,
// in order, and the last fan must see a ball within a second of the first.
import WebSocket from 'ws';

const base = (process.argv[2] ?? 'http://localhost:3000').replace(/\/$/, '');
const [FANS, DROPPERS, BALLS] = [Number(process.argv[3] ?? 50), 10, 15];
const arrivals = new Map();      // seq -> arrival times, one per fan that was connected
const fans = Array.from({ length: FANS }, () => ({ seqs: [], since: null, socket: null }));

function connect(fan) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(`${base.replace(/^http/, 'ws')}/ws?matchId=demo&since=${fan.since}`);
    fan.socket = socket;
    let missed = Infinity;       // how many replayed balls to expect
    socket.on('error', reject);
    socket.on('message', (data) => {
      const message = JSON.parse(data);
      if (message.type === 'hello') {
        missed = message.missed;
        resolve(missed);
      } else if (message.type === 'ball') {
        fan.seqs.push(message.seq);
        fan.since = message.seq;
        if (missed > 0) missed -= 1;
        else arrivals.set(message.seq, [...(arrivals.get(message.seq) ?? []), Date.now()]);
      }
    });
  });
}

const roundTrip = (socket) => new Promise((resolve) => {
  const sent = performance.now();
  socket.once('pong', () => resolve(performance.now() - sent));
  socket.ping();
});
const untilSeq = async (seq) => { while (fans[0].since < seq) await new Promise((resolve) => setTimeout(resolve, 25)); };

const { matches } = await (await fetch(`${base}/api/matches`)).json();
const start = matches.find((match) => match.id === 'demo').lastSeq;
fans.forEach((fan) => { fan.since = start; });
for (let i = 0; i < FANS; i += 100) await Promise.all(fans.slice(i, i + 100).map(connect));
const rtt = await roundTrip(fans[0].socket);
console.log(`${FANS} fans connected to ${base} after ball ${start}. Round trip ${rtt.toFixed(0)} ms.`);

const droppers = fans.slice(-DROPPERS);
await untilSeq(start + 5);
droppers.forEach((fan) => fan.socket.terminate());
await untilSeq(start + 8);
const replayed = await Promise.all(droppers.map(connect));
console.log(`${DROPPERS} fans dropped out, came back and were sent ${Math.min(...replayed)} to ${Math.max(...replayed)} missed balls.`);
await untilSeq(start + BALLS);
await new Promise((resolve) => setTimeout(resolve, 1_000));
fans.forEach((fan) => fan.socket.close());

const wrong = fans.filter(({ seqs }) => !seqs.slice(0, BALLS).every((seq, index) => seq === start + 1 + index) || seqs.length < BALLS);
const spreads = [...arrivals].filter(([seq]) => seq <= start + BALLS).map(([, times]) => Math.max(...times) - Math.min(...times)).sort((a, b) => a - b);
const gaps = [...arrivals].sort(([a], [b]) => a - b).map(([, times]) => Math.min(...times)).map((time, i, all) => (i ? time - all[i - 1] : 0)).slice(1);
const worst = spreads.at(-1);
console.log(`Complete and in order: ${FANS - wrong.length} of ${FANS} fans.`);
console.log(`First fan to last fan: median ${spreads[Math.floor(spreads.length / 2)]} ms, worst ${worst} ms.`);
console.log(`Longest wait between balls: ${Math.max(...gaps)} ms.`);
const passed = wrong.length === 0 && worst + rtt / 2 < 1_000;
console.log(passed ? 'PASS' : 'FAIL');
process.exit(passed ? 0 : 1);
