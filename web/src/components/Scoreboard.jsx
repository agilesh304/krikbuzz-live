import { useEffect, useState } from 'react';
import { pointsFor } from '../../../shared/predictions.js';
import { TEAMS, surname } from '../../../shared/teams.js';
import { plainLine } from '../../../shared/lines.js';
import { overKey } from '../lib/match-feed.js';
import { go } from '../lib/hooks.js';
import { Chip, EmptyChip, HeroBall, Icon, MomentBall, SeamLine, Umpire } from './Art.jsx';

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

export const resultText = (result) =>
  (result.tie ? 'Match tied' : `${TEAMS[result.winner].short} win ${result.margin}`);

/** The one sentence a fan wants: what has to happen from here. */
export function equation({ board, batting, bowling }) {
  if (board.result) return resultText(board.result);
  if (board.innings === 1) return board.inningsOver ? `${bowling.short} need ${board.score + 1} to win` : `${batting.short} are batting first`;
  return `${board.needed} needed from ${plural(board.ballsLeft, 'ball')}`;
}

export function StatusPill({ status, match }) {
  if (status === 'offline') return <span className="pill dark"><Icon name="offline" size={16} />Offline</span>;
  if (status === 'catching') return <span className="pill catching">Catching up</span>;
  if (match?.status === 'upcoming') return <span className="pill dark">Not started</span>;
  if (match?.status === 'finished') return <span className="pill dark">Finished</span>;
  return <span className="pill"><span className="d" />Live</span>;
}

const titleOf = (match) => `${match.teams[1].short} v ${match.teams[0].short}`;

export function TopBar({ match, status, onAlerts }) {
  return (
    <div className="hbar">
      <a className="row" href="/" onClick={(event) => { event.preventDefault(); go('/'); }}>
        <span className="ib"><Icon name="back" /></span>
        <span className="h3">{match ? titleOf(match) : 'Matches'}</span>
      </a>
      <span className="row g4">
        {onAlerts && <button type="button" className="ib" onClick={onAlerts} aria-label="Wicket alerts"><Icon name="bell" size={22} /></button>}
        <StatusPill status={status} match={match} />
      </span>
    </div>
  );
}

export function ScoreLine({ scores }) {
  const { board } = scores;
  const score = `${board.score}/${board.wickets}`;
  return (
    <>
      <div className="scoreline">
        <span className={`score ${score.length > 5 ? 'long' : ''}`}>{score}</span>
        <span className="col overs"><span className="num">{board.overs}</span><span className="sm">overs</span></span>
      </div>
      <p className="h2 equation">{equation(scores)}</p>
      <p className="row g16 sm rates">
        {board.target !== null && <span>Chasing {board.target}</span>}
        <span>Run rate {board.runRate.toFixed(2)}</span>
        {board.requiredRate !== null && !board.result && <span>Needs {board.requiredRate.toFixed(2)}</span>}
      </p>
    </>
  );
}

export function Hero({ match, scores, status, onAlerts }) {
  const offline = status === 'offline';
  return (
    <header className="hero">
      <HeroBall tone={offline ? 'offline' : 'leather'} broken={offline || status === 'catching'} />
      <TopBar match={match} status={status} onAlerts={onAlerts} />
      <div className="hbody">{scores ? <ScoreLine scores={scores} /> : <p className="h1 no-balls">No balls yet</p>}</div>
    </header>
  );
}

/** The small header on every tab but Live, and on Live once the big one has scrolled away. */
export function MiniHeader({ match, scores, status, fixed = false }) {
  const { board } = scores ?? {};
  return (
    <header className={`mini ${status === 'offline' ? 'off' : ''} ${fixed ? 'fixed' : ''}`}>
      <div className="in">
        <a className="row" href="/" onClick={(event) => { event.preventDefault(); go('/'); }}>
          <span className="ib"><Icon name="back" /></span>
          {board ? (
            <span className="row g8">
              <span className="s">{board.score}/{board.wickets}</span>
              <span className="col">
                <span className="b sm">{board.overs} overs</span>
                <span className="sm">{board.innings === 2 && !board.result ? `Need ${board.needed} from ${board.ballsLeft}` : `${TEAMS[board.batting].short} batting`}</span>
              </span>
            </span>
          ) : <span className="h3">{titleOf(match)}</span>}
        </a>
        <StatusPill status={status} match={match} />
      </div>
      <SeamLine />
    </header>
  );
}

export function ThisOver({ scores }) {
  const { last, overBalls, ballsToCall } = scores;
  return (
    <section className="over" aria-label={`Over ${last.over + 1}`}>
      <h2 className="lbl h3">Over {last.over + 1}</h2>
      <span className="chips">
        {overBalls.map((ball) => <Chip key={ball.seq} ball={ball} />)}
        {Array.from({ length: ballsToCall }, (_, i) => <EmptyChip key={i} />)}
      </span>
    </section>
  );
}

export function Crease({ scores }) {
  const { state, cards, board, last } = scores;
  const card = cards.at(-1);
  const batter = (name) => card.batters.find((b) => b.name === name) ?? { runs: 0, balls: 0 };
  const inPlay = !board.inningsOver;
  const striker = inPlay ? state.striker : last.striker;
  const nonStriker = inPlay ? state.nonStriker : last.nonStriker;
  const bowler = card.bowlers.find((b) => b.name === last.bowler);
  return (
    <dl className="crease">
      <div><dt className="sm b">{surname(striker)}<span aria-label=" on strike">*</span></dt><dd className="h3">{batter(striker).runs} ({batter(striker).balls})</dd></div>
      <div><dt className="sm muted">{surname(nonStriker)}</dt><dd className="h3">{batter(nonStriker).runs} ({batter(nonStriker).balls})</dd></div>
      <div><dt className="sm muted">{surname(bowler.name)}</dt><dd className="h3">{bowler.wickets}/{bowler.runs} ({bowler.overs})</dd></div>
    </dl>
  );
}

const RANGE = { '0-5': [1, 5], '6-10': [6, 10], '11+': [11, 14] };
export const bucketLabel = (bucket) => bucket.replace('-', '–');

/** Your call for the over being bowled, against the runs so far. */
export function CallTracker({ scores, calls }) {
  const call = calls[overKey(scores.last)];
  if (!call) return null;
  const [from, to] = RANGE[call.bucket];
  return (
    <div className="track">
      <div className="row sb sm"><span className="b">You called {bucketLabel(call.bucket)}</span><span className="muted">{scores.overRuns} so far</span></div>
      <div className="cells" aria-hidden="true">
        {Array.from({ length: 14 }, (_, i) => <i key={i} className={`${i + 1 >= from && i + 1 <= to ? 'z' : ''} ${i < scores.overRuns ? 'on' : ''}`} />)}
      </div>
    </div>
  );
}

// ---- moments ----

function describeMoment({ kind, ball, result }, { board, batting, bowling }) {
  const team = `${batting.short} ${board.score}/${board.wickets}`;
  const chase = board.innings === 2 ? `, ${board.needed} needed from ${board.ballsLeft}` : ` after ${board.overs} overs`;
  switch (kind) {
    case 'result': return { tone: 'field', signal: 'six', word: result.tie ? 'Tied!' : 'Won!', line: resultText(result), detail: 'The next game starts right away.' };
    case 'innings': return { tone: 'leather', signal: 'review', word: `${ball.score}`, line: `${bowling.short} need ${ball.score + 1} to win`, detail: `${batting.name} finish on ${ball.score}/${ball.wickets}.` };
    case 'wicket': return { tone: 'ink', signal: 'out', word: 'Out!', line: ball.striker, detail: plainLine(ball).replace('Out! ', ''), team: team + chase };
    case 'six': return { tone: 'rope', signal: 'six', word: 'Six!', line: ball.striker, detail: `Off ${surname(ball.bowler)}, ${ball.kmh} km/h`, team: team + chase };
    default: return { tone: 'field', signal: 'four', word: 'Four!', line: ball.striker, detail: `Off ${surname(ball.bowler)}, ${ball.kmh} km/h`, team: team + chase };
  }
}

/**
 * Takes over the screen for two seconds, but never covers the call buttons.
 * The innings total belongs to the innings that just ended, so the words are
 * fixed when the moment starts.
 */
export function useMoment(moment, scores) {
  const [shown, setShown] = useState(null);
  useEffect(() => {
    setShown(moment && scores ? describeMoment(moment, scores) : null);
    // Only a new moment changes the words, so `scores` is left out on purpose.
  }, [moment]);
  return shown;
}

export function Moment({ words }) {
  return (
    <div className={`moment ${words.tone}`} aria-hidden="true">
      <MomentBall tone={words.tone} />
      <Umpire signal={words.signal} height={240} legs={words.tone === 'ink' ? '#5B648C' : '#151A33'} />
      <div className="col moment-words">
        <span className="score">{words.word}</span>
        <span className="h2">{words.line}</span>
        <span>{words.detail}</span>
        {words.team && <span className="b">{words.team}</span>}
      </div>
    </div>
  );
}

/** One short sentence per ball for screen readers. Wickets interrupt, the rest wait. */
export function Announcer({ scores, status }) {
  if (!scores || status !== 'live') return null;
  const { last, batting } = scores;
  const words = `${last.over}.${last.ball}. ${plainLine(last)} ${batting.short} ${last.score} for ${last.wickets}.`;
  return (
    <div className="sr-only">
      <p aria-live="polite">{last.wicket ? '' : words}</p>
      <p role="alert">{last.wicket ? words : ''}</p>
    </div>
  );
}

export const pointsOf = (call, card) => {
  const over = card?.byOver[call.over];
  return over ? pointsFor(call.bucket, over.runs) : 0;
};
