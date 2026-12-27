import { useEffect, useState } from 'react';
import { TEAMS } from '../../../shared/teams.js';
import { Badge, CardBall, Icon } from '../components/Art.jsx';
import { UmpireNote } from '../components/States.jsx';
import { api } from '../lib/api.js';
import { go, useSession } from '../lib/hooks.js';

const link = (path) => ({ href: path, onClick: (event) => { event.preventDefault(); go(path); } });

function Account() {
  const { user, leave } = useSession();
  if (!user) return <a className="btn small ghost" {...link('/login')}>Log in</a>;
  return (
    <span className="row g8">
      <span className="row g6 b"><Icon name="user" size={20} />{user.name}</span>
      {user.role === 'admin' && <a className="btn small ink" {...link('/match/demo/admin')}>Simulator</a>}
      <button type="button" className="btn small ghost" onClick={leave}>Log out</button>
    </span>
  );
}

function LiveCard({ match }) {
  const { scoreboard: board, teams } = match;
  return (
    <a className="live-card" {...link(`/match/${match.id}`)}>
      <CardBall />
      <span className="col g8 in">
        <span className="pill"><span className="d" />Live</span>
        <span className="h3">{teams[1].short} v {teams[0].short}</span>
        <span className="score">{board.score}/{board.wickets}</span>
        <span className="h2">{board.innings === 2 ? `${board.needed} needed from ${board.ballsLeft}` : `${TEAMS[board.batting].short}, ${board.overs} overs`}</span>
        <span className="btn small inv">Watch live</span>
      </span>
    </a>
  );
}

const Score = ({ team, score, wickets }) => (
  <span className="row sb"><span className="row g8"><Badge team={team} /><span className="b">{TEAMS[team].name}</span></span><span className="num">{score}/{wickets}</span></span>
);

export default function Matches() {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);

  useEffect(() => {
    let stale = false;
    const load = () => api('/matches')
      .then((next) => { if (!stale) { setData(next); setFailed(false); } })
      .catch(() => { if (!stale) setFailed(true); });
    load();
    const timer = setInterval(() => { if (document.visibilityState === 'visible') load(); }, 3_000);
    return () => { stale = true; clearInterval(timer); };
  }, [tries]);

  const live = data?.matches.filter((match) => match.status === 'live') ?? [];
  const others = data?.matches.filter((match) => match.status !== 'live') ?? [];
  return (
    <main className="app matches">
      <header className="row sb mast"><h1 className="wordmark">Krikbuzz Live</h1><Account /></header>
      {!data && !failed && <div className="live-card loading" role="status"><CardBall /><span className="col g12 in"><span className="b">Getting the matches</span><span className="sk on-ball" /><span className="sk on-ball big" /></span></div>}
      {!data && failed && (
        <UmpireNote signal="dead" tone="leather" title="Dead ball" level="h2" actions={<><button type="button" className="btn" onClick={() => setTries(tries + 1)}>Try again</button><button type="button" className="btn ghost" onClick={() => go('/match/demo')}>Open the saved scorecard</button></>}>
          The matches didn't load. Check your connection and try again.
        </UmpireNote>
      )}
      {live.map((match) => <LiveCard key={match.id} match={match} />)}
      {data && live.length === 0 && (
        <UmpireNote signal="review" tone="rope" title="No match right now" level="h2">The next one shows up here as soon as its first ball is bowled.</UmpireNote>
      )}
      {data?.results.length > 0 && (
        <section className="sec">
          <h2 className="h2">Finished</h2>
          {data.results.map((result) => (
            <div className="match-row" key={`${result.matchId}-${result.game}`}>
              {result.innings.map((innings) => <Score key={innings.team} {...innings} />)}
              <span className="sm muted">{result.summary}</span>
            </div>
          ))}
        </section>
      )}
      {others.length > 0 && (
        <section className="sec">
          <h2 className="h2">Next up</h2>
          {others.map((match) => (
            <a className="match-row next" key={match.id} {...link(`/match/${match.id}`)}>
              <span className="b">{match.teams[0].name} v {match.teams[1].name}</span>
              <span className="sm muted">{match.status === 'finished' ? 'Finished' : 'Starts when the umpires are ready'}</span>
            </a>
          ))}
        </section>
      )}
    </main>
  );
}
