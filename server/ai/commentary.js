// One line of commentary per ball, written by a model that is never given the
// chance to invent anything:
//
//  1. The ball's data becomes a situation, such as "four, hit through cover".
//  2. The model writes lines for that situation with blanks: {batter}, {bowler},
//     {fielder}. A line with a digit, a name or a wrong outcome is thrown away.
//  3. The server fills in the blanks from the stored ball.
//
// Because a line has blanks it can be used again, so every good line is kept in
// Postgres. When the free AI allowance runs out, balls get a kept line instead.
//
// None of this is on the path of the ball. The ball has already been sent when
// add() is called, and the line follows in a message of its own.
import { surname } from '../../shared/teams.js';
import { plainLine } from '../../shared/lines.js';

const LINES_EACH = 3;       // asked for per situation
const SITUATIONS_PER_CALL = 8;
const ENOUGH_LINES = 40;    // per situation, then the oldest go unused

const ZONES = ['fine leg', 'square leg', 'midwicket', 'long on', 'straight', 'long off', 'cover', 'point', 'third'];
const toward = (zone) => (zone === 'straight' ? 'straight down the ground' : `towards ${zone}`);

/** Everything about a ball that matters for its line, as text. Also the key it's kept under. */
export function situationOf(ball) {
  if (ball.wicket) {
    const { kind } = ball.wicket;
    if (kind === 'caught') return `wicket: caught by {fielder}, hit ${toward(ball.zone)}`;
    if (kind === 'run out') return 'wicket: run out by {fielder} going for a quick single';
    return `wicket: ${kind}`;
  }
  if (ball.extraType === 'wide') return 'wide';
  if (ball.extraType === 'legbye') return 'leg bye, one run off the pads';
  if (ball.extraType === 'noball') {
    return `no-ball, ${ball.batRuns === 4 ? 'and hit for four' : ball.batRuns ? 'and they run a single' : 'nothing off the bat'}`;
  }
  const shot = { 0: 'no run, played', 1: 'single, played', 2: 'two runs, played', 3: 'three runs, played', 4: 'four, hit', 6: 'six, hit' }[ball.batRuns];
  return `${shot} ${toward(ball.zone)}`;
}

/** Every situation there is, commonest first. */
export const ALL_SITUATIONS = [
  ...[1, 0, 4, 6, 2].flatMap((batRuns) => ZONES.map((zone) => situationOf({ batRuns, zone }))),
  situationOf({ extraType: 'wide' }),
  situationOf({ wicket: { kind: 'bowled' } }),
  situationOf({ wicket: { kind: 'lbw' } }),
  situationOf({ wicket: { kind: 'run out' } }),
  ...ZONES.map((zone) => situationOf({ wicket: { kind: 'caught' }, zone })),
  situationOf({ extraType: 'legbye' }),
  ...[0, 1, 4].map((batRuns) => situationOf({ extraType: 'noball', batRuns })),
  ...ZONES.map((zone) => situationOf({ batRuns: 3, zone })),
];

// Words that claim something the ball doesn't say: history, records, the chase.
const CLAIMS = /\b(another|again|second|fift(y|ies)|hundred|century|maiden|hat-?trick|milestone|record|back-to-back|in a row|consecutive|streak|partnership|target|chase|win|wins|victory|crowd|first|last|final)\b/i;
const SAYS_SIX = /\b(six|sixes|maximum)\b/i;
const SAYS_FOUR = /\b(four|fours|boundary|rope|ropes)\b/i;
const SAYS_OUT = /\b(gone|wicket|dismissed|caught|bowled|lbw|departs|run out)\b/i;

/** The guardrail: does this line say only what the situation says? */
export function isUsable(line, situation) {
  if (typeof line !== 'string' || line.length < 15 || line.length > 150) return false;
  if (/[\d#*_<>[\]]/.test(line)) return false;
  const blanks = line.match(/\{[^}]*\}/g) ?? [];
  const allowed = situation.includes('{fielder}') ? ['{batter}', '{bowler}', '{fielder}'] : ['{batter}', '{bowler}'];
  if (blanks.length === 0 || blanks.some((blank) => !allowed.includes(blank))) return false;
  if (CLAIMS.test(line)) return false;
  // A capital letter in the middle of a sentence is a name the model made up.
  if (/[^.!?\s"']\s+[A-Z][a-z]/.test(line)) return false;
  if (SAYS_SIX.test(line) && !situation.startsWith('six')) return false;
  if (SAYS_FOUR.test(line) && !/four|six/.test(situation)) return false;
  if (SAYS_OUT.test(line) !== situation.startsWith('wicket') && SAYS_OUT.test(line)) return false;
  return true;
}

export const fillIn = (line, ball) => line
  .replaceAll('{batter}', surname(ball.striker))
  .replaceAll('{bowler}', surname(ball.bowler))
  .replaceAll('{fielder}', ball.wicket?.fielder ? surname(ball.wicket.fielder) : '');

/** Landmarks are facts, so code adds them, counted from the balls. */
export function landmark(ball, gameBalls) {
  const innings = gameBalls.filter((b) => b.innings === ball.innings && b.seq <= ball.seq);
  const runs = innings.filter((b) => b.striker === ball.striker).reduce((sum, b) => sum + b.batRuns, 0);
  for (const mark of [100, 50]) {
    if (runs >= mark && runs - ball.batRuns < mark) {
      const faced = innings.filter((b) => b.striker === ball.striker && b.extraType !== 'wide').length;
      return ` That's ${mark} for ${surname(ball.striker)}, off ${faced} balls.`;
    }
  }
  if (ball.wicket && ball.wicket.kind !== 'run out') {
    const wickets = innings.filter((b) => b.bowler === ball.bowler && b.wicket && b.wicket.kind !== 'run out').length;
    if (wickets >= 3) return ` That's ${wickets} wickets for ${surname(ball.bowler)}.`;
  }
  return '';
}

const SYSTEM = `You write one-line commentary for a live T20 cricket feed.
For each numbered situation write ${LINES_EACH} different lines of 6 to 16 words, in lively present tense.
Rules:
- Write {batter} for the batter and {bowler} for the bowler. Write {fielder} only if the situation contains it. Never write a name.
- Describe only what the situation says: the outcome, the direction, and a shot or delivery that fits both.
- You do not know the score, the over, the crowd or anything that happened before. Never mention them.
- Never write a digit, a statistic, a milestone, an emoji or a hashtag.
Reply with JSON only: {"1": ["line", "line", "line"], "2": [...]}`;

export function createCommentary({ db, llm, isWatched, onLine }) {
  const kept = new Map(); // situation -> lines, the one used longest ago first
  let waiting = [];
  let writing = false;

  const keep = async (situation, line) => {
    const lines = kept.get(situation) ?? [];
    if (lines.includes(line)) return;
    kept.set(situation, [line, ...lines].slice(0, ENOUGH_LINES));
    await db.query('INSERT INTO commentary_lines (situation, line) VALUES ($1, $2) ON CONFLICT DO NOTHING', [situation, line]);
  };

  /** Asks for new lines, keeps the good ones, and returns which situations got any. */
  async function writeLines(situations) {
    const numbered = situations.map((situation, index) => `${index + 1}. ${situation}`).join('\n');
    const reply = await llm.ask('commentary', { system: SYSTEM, user: numbered, temperature: 0.9, maxTokens: 1600, timeoutMs: 8_000 });
    const fresh = new Set();
    for (const [index, situation] of situations.entries()) {
      const lines = reply?.data?.[index + 1];
      for (const line of Array.isArray(lines) ? lines : []) {
        if (!isUsable(line, situation)) continue;
        await keep(situation, line.trim());
        fresh.add(situation);
      }
    }
    return fresh;
  }

  /** Takes the line used longest ago and moves it to the back. */
  function take(situation) {
    const lines = kept.get(situation);
    if (!lines?.length) return null;
    const [line, ...rest] = lines;
    kept.set(situation, [...rest, line]);
    return line;
  }

  async function writeWaiting() {
    if (writing) return;
    writing = true;
    try {
      // Balls that arrive while the model is busy are done together in the next call.
      while (waiting.length > 0) {
        const batch = waiting.splice(0, SITUATIONS_PER_CALL);
        const situations = [...new Set(batch.map(({ ball }) => situationOf(ball)))];
        const missing = situations.filter((situation) => !kept.get(situation)?.length);
        // With nobody watching, a kept line will do.
        const wanted = isWatched() ? situations : missing;
        const fresh = wanted.length > 0 && llm.isReady('commentary') ? await writeLines(wanted) : new Set();

        for (const { ball, gameBalls } of batch) {
          const situation = situationOf(ball);
          const line = take(situation);
          const text = line ? fillIn(line, ball) : plainLine(ball);
          const source = !line ? 'plain' : fresh.has(situation) ? 'ai' : 'ai-reused';
          await onLine(ball, text + landmark(ball, gameBalls), source);
        }
      }
    } catch (error) {
      console.error('[commentary]', error.message);
    } finally {
      writing = false;
    }
  }

  return {
    async load() {
      for (const { situation, line } of await db.query('SELECT situation, line FROM commentary_lines')) {
        kept.set(situation, [...(kept.get(situation) ?? []), line].slice(0, ENOUGH_LINES));
      }
    },

    /** Called after a ball has gone out. Returns at once. */
    add(ball, gameBalls) {
      waiting.push({ ball, gameBalls });
      writeWaiting();
    },

    /** On a new database, writes a first set of lines for every situation: about ten calls. */
    async stockUp(pauseMs = 7_000) {
      for (;;) {
        const missing = ALL_SITUATIONS.filter((situation) => !kept.get(situation)?.length).slice(0, SITUATIONS_PER_CALL);
        if (missing.length === 0 || !llm.isReady('commentary')) return;
        const fresh = await writeLines(missing);
        if (fresh.size === 0) return;
        await new Promise((resolve) => { setTimeout(resolve, pauseMs).unref(); });
      }
    },
  };
}
