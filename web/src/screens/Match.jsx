import { useEffect, useRef, useState } from 'react';
import { DeskBall, DeskSeam, Icon, Umpire } from '../components/Art.jsx';
import { PredictDock, takeHeldCall, useCalls } from '../components/Calls.jsx';
import { ConnectionNote, Feed, NewBallsButton, useReadingBack } from '../components/Feed.jsx';
import { Announcer, CallTracker, Crease, Hero, MiniHeader, Moment, ScoreLine, StatusPill, ThisOver, useMoment } from '../components/Scoreboard.jsx';
import { LoadingMatch, UmpireNote } from '../components/States.jsx';
import { go, useCountdown, useMatchFeed, useMedia, useScores, useSession } from '../lib/hooks.js';
import { Alerts } from './Alerts.jsx';
import { AskTab, useQuestions } from './Ask.jsx';
import { ChatTab } from './Chat.jsx';
import { LeadersTab, myPoints } from './Leaders.jsx';
import { RunsPerOver, ScorecardTab } from './Scorecard.jsx';

const TABS = [['live', 'Live'], ['scorecard', 'Scorecard'], ['leaders', 'Leaders'], ['chat', 'Chat'], ['ask', 'Ask']];

export default function Match({ matchId, tab }) {
  const [state, feed] = useMatchFeed(matchId);
  const session = useSession();
  const scores = useScores(state.match, state.balls);
  const desktop = useMedia('(min-width: 1240px)');
  const [alertsOpen, setAlertsOpen] = useState(false);
  const game = state.balls[0]?.game ?? null;
  const { calls, make } = useCalls({ matchId, game, session });
  const questions = useQuestions(matchId);
  const words = useMoment(state.moment, scores);
  const retrySeconds = useCountdown(state.retryAt);

  // A guest who tapped a bucket and then logged in gets that call made for them.
  useEffect(() => {
    if (!session.user || !scores) return;
    const held = takeHeldCall();
    if (held?.matchId === matchId) make(held).catch(() => {}); // the over has started: the dock shows the next one
  });

  const title = scores ? `${scores.board.score}/${scores.board.wickets} (${scores.board.overs}) ${scores.batting.short}` : 'Match';
  useEffect(() => { document.title = `${title} | Krikbuzz Live`; }, [title]);

  if (state.status === 'loading') return <LoadingMatch />;
  if (state.status === 'error') {
    return (
      <main className="app pad">
        <button type="button" className="row b" onClick={() => go('/')}><span className="ib"><Icon name="back" /></span>Matches</button>
        <UmpireNote signal="dead" tone="leather" title="Dead ball" actions={<button type="button" className="btn" onClick={feed.load}>Try again</button>}>
          The match didn't load. Your calls and points are safe on the server.
        </UmpireNote>
      </main>
    );
  }

  const shared = { state, feed, scores, session, matchId, calls, make, questions, retrySeconds };
  return (
    <>
      <Announcer scores={scores} status={state.status} />
      {desktop
        ? <DesktopMatch {...shared} tab={tab} words={words} onAlerts={() => setAlertsOpen(true)} />
        : <PhoneMatch {...shared} tab={tab} words={words} onAlerts={() => setAlertsOpen(true)} />}
      {alertsOpen && <Alerts matchId={matchId} onClose={() => setAlertsOpen(false)} />}
    </>
  );
}

const SavedNote = ({ savedAt }) => savedAt && (
  <p className="saved" role="status">This is the scorecard saved on this device at {new Date(savedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}. It updates as soon as you're online.</p>
);

const NotStarted = () => (
  <UmpireNote signal="review" tone="rope" title="No balls yet" level="h2">The score, the feed and the first call open as soon as this match starts.</UmpireNote>
);

function TabBody({ tab, state, scores, session, matchId, calls, questions, feed }) {
  if (tab === 'chat') return <ChatTab state={state} session={session} matchId={matchId} />;
  if (tab === 'ask') return <AskTab questions={questions} scores={scores} offline={state.status === 'offline'} />;
  if (!scores) return <NotStarted />;
  if (tab === 'scorecard') return <><SavedNote savedAt={state.savedAt} /><ScorecardTab cards={scores.cards} /></>;
  if (tab === 'leaders') return <LeadersTab matchId={matchId} state={state} scores={scores} calls={calls} session={session} />;
  return <LiveFeed state={state} scores={scores} calls={calls} feed={feed} />;
}

function LiveFeed({ state, scores, calls, scroller }) {
  const { shown, waiting, toTop } = useReadingBack(state.balls, scroller);
  return (
    <>
      <h1 className="sr-only">Live, ball by ball</h1>
      {waiting > 0 && <NewBallsButton waiting={waiting} onClick={toTop} />}
      <Feed balls={shown} cards={scores.cards} calls={calls} summaries={state.summaries} droppedAfter={state.droppedAfter} />
    </>
  );
}

// ---- phones ----

function PhoneMatch(props) {
  const { state, feed, scores, session, matchId, calls, make, retrySeconds, tab, words, onAlerts } = props;
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 260);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  const live = tab === 'live';
  const broken = state.status === 'offline' || state.status === 'catching';

  return (
    <div className={`app match tab-${tab}`}>
      {live ? <Hero match={state.match} scores={scores} status={state.status} onAlerts={onAlerts} /> : <MiniHeader match={state.match} scores={scores} status={state.status} />}
      {live && scrolled && <MiniHeader match={state.match} scores={scores} status={state.status} fixed />}
      <main>
        {live && (
          <>
            <div className={broken ? 'under-ball broken' : 'under-ball stitched'}>
              <ConnectionNote status={state.status} catchUp={state.catchUp} board={scores?.board} seconds={retrySeconds} onRetry={feed.retryNow} />
              {scores && !broken && <><ThisOver scores={scores} /><Crease scores={scores} /><CallTracker scores={scores} calls={calls} /><hr className="rule" /></>}
            </div>
            {words && !scrolled && <Moment words={words} />}
          </>
        )}
        <TabBody {...props} />
      </main>
      <div className="bottom">
        {live && <PredictDock scores={scores} calls={calls} make={make} status={state.status} loggedIn={Boolean(session.user)} matchId={matchId} loops={state.match.loops} />}
        <nav className="tabs" aria-label="Match">
          {TABS.map(([key, label]) => <TabLink key={key} matchId={matchId} id={key} current={tab === key}><Icon name={key} /><span>{label}</span></TabLink>)}
        </nav>
      </div>
    </div>
  );
}

const TabLink = ({ matchId, id, current, children }) => {
  const path = id === 'live' ? `/match/${matchId}` : `/match/${matchId}/${id}`;
  return <a className={`tab ${current ? 'on' : ''}`} href={path} aria-current={current ? 'page' : undefined} onClick={(event) => { event.preventDefault(); go(path); }}>{children}</a>;
};

// ---- desktops: the score on the left, one tab in the middle, calls and chat on the right ----

function DesktopMatch(props) {
  const { state, feed, scores, session, matchId, calls, make, retrySeconds, tab, words, onAlerts } = props;
  const middle = useRef(null);
  const current = tab === 'chat' ? 'live' : tab; // chat is always open on the right
  const tone = words?.tone ?? (state.status === 'offline' ? 'offline' : 'leather');
  return (
    <div className="desk">
      <aside className={`dl ${tone}`} aria-label="Scoreboard">
        <DeskBall tone={tone} />
        <div className="row sb"><a className="wordmark" href="/" onClick={(event) => { event.preventDefault(); go('/'); }}>Krikbuzz Live</a></div>
        <div className="row g12"><span className="h3">{state.match.teams[1].short} v {state.match.teams[0].short}</span><StatusPill status={state.status} match={state.match} /></div>
        <div className="dscore">
          {words ? (
            <div className="row g16 dmoment"><div className="col"><span className="score">{words.word}</span><span className="h2">{words.line}</span><span>{words.detail}</span></div><Umpire signal={words.signal} height={210} legs={tone === 'ink' ? '#5B648C' : '#151A33'} /></div>
          ) : scores ? <ScoreLine scores={scores} /> : <p className="h1">No balls yet</p>}
        </div>
        {scores && <div className="dover"><ThisOver scores={scores} /><Crease scores={scores} /><CallTracker scores={scores} calls={calls} /><RunsPerOver cards={scores.cards} /></div>}
      </aside>
      <main className="dm" ref={middle}>
        <nav className="dnav" aria-label="Match">
          {TABS.filter(([key]) => key !== 'chat').map(([key, label]) => <TabLink key={key} matchId={matchId} id={key} current={current === key}>{label}</TabLink>)}
          <button type="button" className="ib" onClick={onAlerts} aria-label="Wicket alerts"><Icon name="bell" size={22} /></button>
        </nav>
        <ConnectionNote status={state.status} catchUp={state.catchUp} board={scores?.board} seconds={retrySeconds} onRetry={feed.retryNow} />
        {current === 'live' && scores ? <><DeskSeam /><LiveFeed state={state} scores={scores} calls={calls} scroller={middle} /></> : <TabBody {...props} tab={current} />}
      </main>
      <aside className="dr" aria-label="Calls and chat">
        <div className="row sb who">
          {session.user ? <><span className="b">{session.user.name}</span><span className="row g8"><span className="num">{myPoints(calls, scores)}</span><span className="muted">points this game</span></span></>
            : <><span className="b">Watching as a guest</span><button type="button" className="link" onClick={() => go(`/login?next=/match/${matchId}`)}>Log in</button></>}
        </div>
        <PredictDock scores={scores} calls={calls} make={make} status={state.status} loggedIn={Boolean(session.user)} matchId={matchId} loops={state.match.loops} />
        <ChatTab state={state} session={session} matchId={matchId} title="Fan chat" />
      </aside>
    </div>
  );
}
