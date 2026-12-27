import { useCallback, useEffect, useState } from 'react';
import { Chip, Icon } from '../components/Art.jsx';
import { FormError, UmpireNote } from '../components/States.jsx';
import { go, useMatchFeed, useScores, useSession } from '../lib/hooks.js';

const OUTCOMES = [
  ['dot', 'Dot', { batRuns: 0 }], ['1', 'Single', { batRuns: 1 }], ['2', 'Two', { batRuns: 2 }], ['3', 'Three', { batRuns: 3 }],
  ['4', 'Four', { batRuns: 4 }], ['6', 'Six', { batRuns: 6 }], ['wicket', 'Wicket', { wicket: {} }], ['wide', 'Wide', { extraType: 'wide' }], ['noball', 'No ball', { extraType: 'noball' }],
];

export default function Admin({ matchId }) {
  const { user, call } = useSession();
  const [state] = useMatchFeed(matchId);
  const scores = useScores(state.match, state.balls);
  const [engine, setEngine] = useState(null);
  const [error, setError] = useState(null);
  const path = `/matches/${matchId}/simulate`;
  const isAdmin = user?.role === 'admin';

  const refresh = useCallback(() => call(path).then(setEngine).catch(setError), [call, path]);
  useEffect(() => {
    if (!isAdmin) return undefined;
    refresh();
    const timer = setInterval(refresh, 2_500);
    return () => clearInterval(timer);
  }, [isAdmin, refresh]);

  const tell = (body) => call(path, { method: 'POST', body }).then((next) => { setEngine(next); setError(null); }).catch(setError);

  if (!isAdmin) {
    // The server refuses anyone who isn't an admin. This page only explains why.
    return (
      <main className="app pad">
        <UmpireNote signal="noball" tone="leather" title="Admins only" actions={<button type="button" className="btn" onClick={() => go(user ? `/match/${matchId}` : `/login?next=/match/${matchId}/admin`)}>{user ? 'Back to the match' : 'Log in'}</button>}>
          The ball simulator can only be used by an admin.
        </UmpireNote>
      </main>
    );
  }

  const running = engine?.status === 'running';
  return (
    <main className="app admin">
      <div className="hbar">
        <button type="button" className="row" onClick={() => go(`/match/${matchId}`)}><span className="ib"><Icon name="back" /></span><span className="h3">Ball simulator</span></button>
        <span className="pill dark">Admin</span>
      </div>
      <div className="sec g20">
        <h1 className="sr-only">Ball simulator</h1>
        {error && <FormError>{error.message}</FormError>}
        <section className="engine">
          <div className="col"><span className="h2">{{ running: 'Running', paused: 'Paused', stopped: 'Not running' }[engine?.status] ?? 'Checking'}</span><span>{scores ? `${scores.batting.short} ${scores.board.score}/${scores.board.wickets}, ${scores.board.overs} overs` : 'No balls yet'}</span></div>
          <button type="button" className="btn ink" disabled={!engine} onClick={() => tell({ action: running ? 'pause' : 'resume' })}><Icon name={running ? 'pause' : 'play'} size={20} />{running ? 'Pause' : 'Start'}</button>
        </section>
        {state.match?.loops && <p className="sm muted">The demo has to stay live, so a pause ends by itself after 30 seconds.</p>}
        <section className="col g8"><h2 className="h3">Time between balls</h2>
          <div className="seg" role="group" aria-label="Time between balls">{[1, 2, 2.5, 3].map((seconds) => <button key={seconds} type="button" aria-pressed={engine?.secondsPerBall === seconds} onClick={() => tell({ action: 'pace', seconds })}>{seconds} s</button>)}</div>
        </section>
        <section className="col g8"><h2 className="h3">Bowl this now</h2>
          <div className="force">{OUTCOMES.map(([outcome, name, look]) => <button key={outcome} type="button" onClick={() => tell({ action: 'ball', outcome })}><Chip ball={look} /><span className="b">{name}</span></button>)}</div>
        </section>
        <section><div className="row sb"><h2 className="h3">Last balls sent</h2><span className="sm muted">{engine?.fans ?? 0} fan{engine?.fans === 1 ? '' : 's'} connected</span></div>
          <ul className="log">{engine?.delivered.map(({ seq, ms }) => {
            const ball = state.balls.find((candidate) => candidate.seq === seq);
            return <li key={seq}><span className="b">Ball {seq}</span>{ball ? <span className="row g8 f1"><Chip ball={ball} />{ball.over}.{ball.ball}</span> : <span className="f1" />}<span>stored and sent in {ms} ms</span></li>;
          })}</ul>
        </section>
      </div>
    </main>
  );
}
