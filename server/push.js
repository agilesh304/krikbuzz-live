// Wicket alerts, sent through the browser's own push service.
import { sendNotification, setVapidDetails } from 'web-push';
import { TEAMS, surname } from '../shared/teams.js';
import { plainLine } from '../shared/lines.js';
import { HttpError, badRequest } from './errors.js';

// The server sends a request to every address in the list, so only the push
// services of real browsers are let in: Chrome, Firefox, Edge and Safari.
const PUSH_SERVICE = /^https:\/\/([\w-]+\.)*(googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com|push\.apple\.com)\//;

export function createPush({ db, vapid }) {
  const enabled = Boolean(vapid.publicKey && vapid.privateKey);
  if (enabled) setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);

  async function subscribe(live, subscription) {
    if (!enabled) throw new HttpError(503, 'PUSH_OFF', 'Alerts are not set up on this server.');
    const { endpoint, keys } = subscription ?? {};
    if (!PUSH_SERVICE.test(endpoint ?? '') || !keys?.p256dh || !keys?.auth) throw badRequest('That is not a push subscription.');
    await db.query(
      `INSERT INTO push_subscriptions (endpoint, match_id, game, subscription) VALUES ($1, $2, $3, $4)
       ON CONFLICT (endpoint) DO UPDATE SET match_id = EXCLUDED.match_id, game = EXCLUDED.game, subscription = EXCLUDED.subscription`,
      [endpoint, live.match.id, live.log.game, JSON.stringify({ endpoint, keys })],
    );
  }

  const unsubscribe = (endpoint) => db.query('DELETE FROM push_subscriptions WHERE endpoint = $1', [String(endpoint)]);

  async function announceWicket(ball) {
    if (!enabled) return;
    const rows = await db.query(
      'SELECT endpoint, subscription FROM push_subscriptions WHERE match_id = $1 AND game = $2',
      [ball.matchId, ball.game],
    );
    const payload = JSON.stringify({
      title: `Out! ${surname(ball.striker)}`,
      body: `${plainLine(ball).replace('Out! ', '')} ${TEAMS[ball.batting].short} ${ball.score}/${ball.wickets} after ${ball.overs}.`,
      url: `/match/${ball.matchId}`,
    });
    await Promise.all(rows.map(async ({ endpoint, subscription }) => {
      try {
        await sendNotification(subscription, payload, { TTL: 60, urgency: 'high', timeout: 10_000 });
      } catch (error) {
        // 404 and 410 mean the browser has dropped this subscription for good.
        if ([404, 410].includes(error.statusCode)) await unsubscribe(endpoint);
        else console.error('[push]', error.statusCode ?? error.message);
      }
    }));
  }

  /** Alerts are for one game. The demo loops, and nobody wants pings for a month. */
  const endGame = (matchId, game) =>
    db.query('DELETE FROM push_subscriptions WHERE match_id = $1 AND game <= $2', [matchId, game]);

  return { publicKey: enabled ? vapid.publicKey : null, subscribe, unsubscribe, announceWicket, endGame };
}
