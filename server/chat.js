import { HttpError, badRequest } from './errors.js';

export const CHAT_LIMIT = 5;
export const CHAT_WINDOW_MS = 10_000;
const MAX_LENGTH = 300;

const SELECT = `SELECT c.id, c.match_id, c.user_id, u.name, c.text, c.created_at
  FROM chat_messages c JOIN users u ON u.id = c.user_id`;

const toMessage = (row) => ({
  id: row.id, matchId: row.match_id, userId: row.user_id, name: row.name,
  text: row.text, at: new Date(row.created_at).toISOString(),
});

export function createChat({ db, limiter, moderate, publish }) {
  async function post(live, user, body) {
    const text = String(body?.text ?? '').trim();
    if (!text) throw badRequest('Write a message first.');
    if (text.length > MAX_LENGTH) throw badRequest(`Keep it to ${MAX_LENGTH} characters.`);

    // The limit comes first: it's cheap, and it stops anyone from using up the
    // AI allowance by flooding the chat. Blocked messages count towards it.
    const matchId = live.match.id;
    const allowance = await limiter.hit(`chat:${matchId}:${user.id}`, CHAT_LIMIT, CHAT_WINDOW_MS);
    if (!allowance.ok) {
      throw new HttpError(429, 'SLOW_DOWN', `That's ${CHAT_LIMIT} messages in 10 seconds. Wait a moment.`, { retryAfterMs: allowance.retryAfterMs });
    }

    const verdict = await moderate(text);
    if (!verdict.allowed) {
      throw new HttpError(422, 'BLOCKED', 'Your message has abuse in it, so nobody else saw it.', { remaining: allowance.remaining });
    }

    const [row] = await db.query(
      'INSERT INTO chat_messages (match_id, user_id, text) VALUES ($1, $2, $3) RETURNING id, match_id, user_id, text, created_at',
      [matchId, user.id, text],
    );
    const message = toMessage({ ...row, name: user.name });
    publish({ type: 'chat', ...message });
    return { message, remaining: allowance.remaining };
  }

  async function recent(matchId) {
    const rows = await db.query(`${SELECT} WHERE c.match_id = $1 ORDER BY c.id DESC LIMIT 50`, [matchId]);
    return rows.reverse().map(toMessage);
  }

  return { post, recent };
}
