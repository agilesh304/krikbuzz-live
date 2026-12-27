// "Calling" an over: the prediction game.
import { useEffect, useState } from 'react';
import { BUCKETS } from '../../../shared/predictions.js';
import { overKey } from '../lib/match-feed.js';
import { go } from '../lib/hooks.js';
import { Icon } from './Art.jsx';
import { bucketLabel } from './Scoreboard.jsx';
import { Sheet } from './Sheet.jsx';

const HELD_KEY = 'krikbuzz.heldCall';

/** This fan's calls in the current game: "innings-over" -> { bucket }. */
export function useCalls({ matchId, game, session }) {
  const [calls, setCalls] = useState({});
  const { token, call } = session;
  useEffect(() => {
    let stale = false;
    setCalls({});
    if (token && game) {
      call(`/matches/${matchId}/predictions/me`)
        .then(({ predictions }) => {
          if (stale) return;
          setCalls((made) => ({ ...Object.fromEntries(predictions.filter((p) => p.game === game).map((p) => [overKey(p), p])), ...made }));
        })
        .catch(() => {}); // the feed works without them
    }
    return () => { stale = true; };
  }, [matchId, game, token, call]);

  async function make({ innings, over, bucket }) {
    try {
      const { prediction } = await call(`/matches/${matchId}/predictions`, { method: 'POST', body: { innings, over, bucket } });
      setCalls((made) => ({ ...made, [overKey(prediction)]: prediction }));
    } catch (error) {
      // Already called, perhaps on another phone. Show what was called there.
      if (error.code !== 'ALREADY_PREDICTED') throw error;
      setCalls((made) => ({ ...made, [overKey({ innings, over })]: { innings, over, bucket: error.bucket } }));
    }
  }
  return { calls, make };
}

export const holdCall = (held) => sessionStorage.setItem(HELD_KEY, JSON.stringify(held));
export function takeHeldCall() {
  const held = JSON.parse(sessionStorage.getItem(HELD_KEY) ?? 'null');
  sessionStorage.removeItem(HELD_KEY);
  return held;
}

export function PredictDock({ scores, calls, make, status, loggedIn, matchId, loops }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(null);
  const [asking, setAsking] = useState(null); // the bucket a guest tapped
  const target = scores ? scores.nextOver : { innings: 1, over: 0 };
  const key = target && overKey(target);
  useEffect(() => setProblem(null), [key]);

  if (!target) {
    return loops ? <section className="dock" aria-label="Call the next over"><p className="h3">Last over of the game</p><p className="sm soft">Calls open again as soon as the next game starts.</p></section> : null;
  }

  const over = target.over + 1;
  const made = calls[key];
  if (made) {
    return (
      <section className="dock done" aria-label={`Call for over ${over}`}>
        <div className="row sb">
          <div className="col"><p className="h3">Over {over}: you called {bucketLabel(made.bucket)}</p><p className="sm soft">One call per over, so this one is final</p></div>
          <span className="tick"><Icon name="check" size={22} /></span>
        </div>
      </section>
    );
  }

  const offline = status === 'offline';
  const left = scores?.ballsToCall ?? 0;
  async function choose(bucket) {
    if (!loggedIn) return setAsking(bucket);
    setBusy(true);
    setProblem(null);
    try {
      await make({ ...target, bucket });
    } catch (error) {
      setProblem(error.code === 'OVER_LOCKED' ? `Over ${over} has started. The next one is open now.` : error.message);
    }
    setBusy(false);
    return undefined;
  }

  return (
    <section className="dock" aria-label={`Call over ${over}`}>
      <div className="row sb">
        <div className="col">
          <h2 className="h3">Over {over}: how many runs?</h2>
          {problem ? <p className="sm b warn" role="alert">{problem}</p> : <p className="sm soft">{offline ? 'You need a connection to call' : '10 points, or 3 if you are one box out'}</p>}
        </div>
        {!offline && scores && (
          <div className="col to-call">
            <span className="dots" aria-hidden="true">{Array.from({ length: 6 }, (_, i) => <i key={i} className={i < left ? '' : 'u'} />)}</span>
            <span className="sm b">{left === 0 ? 'Last chance' : `${left} ball${left === 1 ? '' : 's'} to call`}</span>
          </div>
        )}
      </div>
      <div className="opts">
        {BUCKETS.map((bucket) => (
          <button key={bucket} type="button" className="opt" disabled={offline || busy} onClick={() => choose(bucket)} aria-label={`${bucket === '11+' ? '11 or more' : bucket.replace('-', ' to ')} runs in over ${over}`}>{bucketLabel(bucket)}</button>
        ))}
      </div>
      {asking && (
        <Sheet label="Log in to make this call" onClose={() => setAsking(null)}>
          <span className="opt yes held">{bucketLabel(asking)}</span>
          <h2 className="h1">Log in to make this call</h2>
          <p>We'll hold {bucketLabel(asking)} for you until over {over} starts.</p>
          {['login', 'signup'].map((kind) => (
            <button key={kind} type="button" className={`btn ${kind === 'signup' ? 'ghost' : ''}`} onClick={() => { holdCall({ matchId, ...target, bucket: asking }); go(`/${kind}?next=/match/${matchId}`); }}>{kind === 'login' ? 'Log in' : 'Sign up'}</button>
          ))}
        </Sheet>
      )}
    </section>
  );
}
