import { useEffect, useState } from 'react';
import { pointsOf } from '../components/Scoreboard.jsx';
import { api } from '../lib/api.js';
import { overKey } from '../lib/match-feed.js';

const settledCalls = (calls, scores) => Object.values(calls).filter(({ innings, over }) => {
  const { last, board } = scores;
  return innings < last.innings || (innings === last.innings && (over < last.over || board.inningsOver || (over === last.over && scores.ballsToCall === 0)));
}).sort((a, b) => a.innings - b.innings || a.over - b.over);

export const myPoints = (calls, scores) =>
  (scores ? settledCalls(calls, scores).reduce((sum, call) => sum + pointsOf(call, scores.cards[call.innings - 1]), 0) : 0);

export function LeadersTab({ matchId, state, scores, calls, session }) {
  const [scope, setScope] = useState('current');
  const [rows, setRows] = useState(null);
  const [failed, setFailed] = useState(false);
  const { overResults } = state;
  const made = Object.keys(calls).length;

  // Points only change when an over ends, so that's when to look again.
  useEffect(() => {
    let stale = false;
    api(`/matches/${matchId}/leaderboard${scope === 'current' ? '?game=current' : ''}`)
      .then(({ leaderboard }) => { if (!stale) { setRows(leaderboard); setFailed(false); } })
      .catch(() => { if (!stale) setFailed(true); });
    return () => { stale = true; };
  }, [matchId, scope, overResults, made]);

  const mine = rows?.find((row) => row.userId === session.user?.id);
  const top = rows?.slice(0, 10) ?? [];
  const settled = settledCalls(calls, scores);
  return (
    <div className="sec g20">
      <section>
        <div className="row sb"><h1 className="h1">Leaders</h1><span className="sm muted">Updates after every over</span></div>
        <div className="seg" role="group" aria-label="Which games">
          <button type="button" aria-pressed={scope === 'current'} onClick={() => setScope('current')}>This game</button>
          <button type="button" aria-pressed={scope === 'all'} onClick={() => setScope('all')}>All games</button>
        </div>
        {failed && !rows && <p className="pad-y" role="alert">The leaderboard didn't load. It tries again after this over.</p>}
        {!rows && !failed && <p className="pad-y muted" role="status">Getting the leaderboard</p>}
        {rows?.length === 0 && <p className="pad-y">Nobody has made a call yet. Make the first one on the Live tab.</p>}
        <ol className="leaders">
          {top.map((row) => <LeaderRow key={row.userId} row={row} me={row === mine} />)}
          {mine && !top.includes(mine) && <LeaderRow row={mine} me />}
        </ol>
      </section>
      {settled.length > 0 && (
        <section>
          <div className="row sb"><h2 className="h3">Your calls this game</h2><span className="sm muted">{myPoints(calls, scores)} points</span></div>
          <ul className="call-grid">
            {settled.map((call) => {
              const points = pointsOf(call, scores.cards[call.innings - 1]);
              return <li key={overKey(call)} className={`p${points}`}><span className="num">{points ? `+${points}` : 0}</span><span className="sm">Over {call.over + 1}</span></li>;
            })}
          </ul>
        </section>
      )}
      <section><h2 className="h3">How points work</h2><p>Right box, 10 points. One box out, 3 points. Calls close when the over's first ball is bowled.</p></section>
    </div>
  );
}

const LeaderRow = ({ row, me }) => (
  <li className={me ? 'me' : ''}><span className="num rank">{row.rank}</span><span className="f1 b">{me ? `You, ${row.name}` : row.name}</span><span className="num">{row.points}</span></li>
);
