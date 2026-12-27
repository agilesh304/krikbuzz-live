import { memo, useEffect, useRef, useState } from 'react';
import { isInningsOver } from '../../../shared/cricket.js';
import { TEAMS, surname } from '../../../shared/teams.js';
import { overKey } from '../lib/match-feed.js';
import { Chip, EmptyChip, Icon } from './Art.jsx';
import { pointsOf } from './Scoreboard.jsx';

const PAGE = 60;

const BallItem = memo(function BallItem({ ball }) {
  const big = ball.wicket || ball.batRuns >= 4;
  return (
    <li className={`ball ${big ? 'big' : ''}`}>
      <Chip ball={ball} />
      <div className="txt">
        <div className="meta">
          <span className="row g8"><span className="b when">{ball.over}.{ball.ball}</span><span>{surname(ball.bowler)} to {surname(ball.striker)}</span></span>
          <span className="kmh">{ball.kmh} km/h</span>
        </div>
        <p className="say">{ball.commentary ?? ball.summary}</p>
      </div>
    </li>
  );
});

function OverEnd({ balls, call, card }) {
  const last = balls.at(-1);
  const runs = balls.reduce((sum, ball) => sum + ball.runs, 0);
  const points = call && pointsOf(call, card);
  return (
    <li className="overend">
      <span className="h3">Over {last.over + 1}: {runs} run{runs === 1 ? '' : 's'}</span>
      {call ? <span className={points ? 'b won' : 'muted'}>Your call {points ? `+${points}` : '0'}</span> : <span className="muted">{last.score}/{last.wickets}</span>}
    </li>
  );
}

/** Three highlights, written by AI from the innings and checked against it. */
export function Highlights({ summary, card }) {
  const team = TEAMS[card.batting];
  return (
    <li className="innings-card">
      <h2 className="h2">{team.short} {card.score}/{card.wickets}: the innings in three</h2>
      {summary ? (
        <ol>
          {summary.highlights.map((highlight, index) => (
            <li key={highlight.fact}><span className="chip story">{index + 1}</span><div><p className="h3">{highlight.title}</p><p>{highlight.text}</p></div></li>
          ))}
        </ol>
      ) : <p className="muted">Picking the highlights…</p>}
      <p className="sm muted">{summary?.source === 'record' ? 'Picked from the scorecard.' : 'Written by AI, checked against the scorecard.'}</p>
    </li>
  );
}

const isOverDone = (ball) => isInningsOver(ball) || (ball.legal && ball.ball === 6);

export function Feed({ balls, cards, calls, summaries, droppedAfter }) {
  const [limit, setLimit] = useState(PAGE);
  const items = [];
  let end = balls.length;
  while (end > 0 && balls.length - end < limit) {
    const last = balls[end - 1];
    let start = end - 1;
    while (start > 0 && balls[start - 1].over === last.over && balls[start - 1].innings === last.innings) start -= 1;
    const over = balls.slice(start, end);
    const card = cards[last.innings - 1];
    const key = overKey(last);
    if (isInningsOver(last)) items.push(<Highlights key={`${key}-summary`} card={card} summary={summaries[last.innings]} />);
    if (isOverDone(last)) items.push(<OverEnd key={`${key}-end`} balls={over} call={calls[key]} card={card} />);
    for (const ball of over.toReversed()) {
      if (droppedAfter === ball.seq && ball !== balls.at(-1)) {
        items.push(<li key="dropped" className="overend dropped"><span className="b">You dropped off here</span><span className="muted sm">{ball.overs}</span></li>);
      }
      items.push(<BallItem key={ball.seq} ball={ball} />);
    }
    end = start;
  }
  return (
    <>
      <ol className="feed stitched" aria-label="Ball by ball">{items}</ol>
      {end > 0 && <button type="button" className="btn ghost more" onClick={() => setLimit(limit + 2 * PAGE)}>Show earlier balls</button>}
      <p className="sm muted legend">Lines are written by AI from each ball's data. Scores, names and numbers come from the record.</p>
    </>
  );
}

/**
 * New balls never move the page while a fan is reading further down. The feed
 * stays as it was, and a button says how many are waiting.
 */
export function useReadingBack(balls, scroller = null) {
  const [frozenAt, setFrozenAt] = useState(null);
  const lastSeq = useRef(0);
  lastSeq.current = balls.at(-1)?.seq ?? 0;
  useEffect(() => {
    const target = scroller?.current ?? window;
    const position = () => scroller?.current?.scrollTop ?? window.scrollY;
    const onScroll = () => setFrozenAt((frozen) => (position() > 300 ? frozen ?? lastSeq.current : null));
    target.addEventListener('scroll', onScroll, { passive: true });
    return () => target.removeEventListener('scroll', onScroll);
  }, [scroller]);

  const older = frozenAt ? balls.filter((ball) => ball.seq <= frozenAt) : balls;
  const shown = older.length > 0 ? older : balls; // a new game has nothing older
  return {
    shown,
    scrolled: frozenAt !== null,
    waiting: balls.length - shown.length,
    toTop: () => {
      setFrozenAt(null);
      (scroller?.current ?? window).scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    },
  };
}

export const NewBallsButton = ({ waiting, onClick }) => (
  <button type="button" className="fab" onClick={onClick}><Icon name="up" size={20} />{waiting} new ball{waiting === 1 ? '' : 's'}</button>
);

export function ConnectionNote({ status, catchUp, board, seconds, onRetry }) {
  if (status === 'offline') {
    return (
      <div className="note" role="status">
        <p className="h3">You're offline{board ? ` at over ${board.overs}` : ''}</p>
        <p>The match is still going. When you're back, every ball you missed will play in order.</p>
        <div className="row sb"><span className="sm b">{seconds > 0 ? `Trying again in ${seconds} s` : 'Trying again…'}</span><button type="button" className="link" onClick={onRetry}>Try now</button></div>
      </div>
    );
  }
  if (status === 'catching' && catchUp) {
    const done = Math.min(catchUp.balls.length, catchUp.total);
    const shown = catchUp.balls.slice(-8);
    return (
      <div className="note" role="status">
        <div className="row sb"><p className="h3">Catching up, {done} of {catchUp.total} balls</p><span className="sm muted">in order</span></div>
        <div className="row g6 wrap">
          {shown.map((ball) => <Chip key={ball.seq} ball={ball} />)}
          {Array.from({ length: Math.min(8 - shown.length, catchUp.total - done) }, (_, i) => <EmptyChip key={i} missed />)}
        </div>
      </div>
    );
  }
  return null;
}
