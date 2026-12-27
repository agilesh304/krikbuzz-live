import { useState } from 'react';
import { TEAMS } from '../../../shared/teams.js';

function howOut(out) {
  if (!out) return 'not out';
  if (out.kind === 'caught') return out.fielder === out.bowler ? `c & b ${out.bowler}` : `c ${out.fielder} b ${out.bowler}`;
  if (out.kind === 'run out') return `run out (${out.fielder})`;
  return out.kind === 'lbw' ? `lbw b ${out.bowler}` : `b ${out.bowler}`;
}

function BattingTable({ card }) {
  const { extras } = card;
  return (
    <table>
      <caption className="sr-only">{TEAMS[card.batting].name} batting</caption>
      <thead><tr><th scope="col">Batting</th><th scope="col"><abbr title="Runs">R</abbr></th><th scope="col"><abbr title="Balls">B</abbr></th><th scope="col">4s</th><th scope="col">6s</th><th scope="col"><abbr title="Strike rate">SR</abbr></th></tr></thead>
      <tbody>
        {card.batters.map((b) => (
          <tr key={b.name}><th scope="row"><span className="b">{b.name}{b.out ? '' : '*'}</span><span className="sm muted">{howOut(b.out)}</span></th><td className="k">{b.runs}</td><td>{b.balls}</td><td>{b.fours}</td><td>{b.sixes}</td><td>{b.strikeRate.toFixed(0)}</td></tr>
        ))}
        <tr><th scope="row"><span className="b">Extras</span></th><td colSpan="5"><span className="muted sm">wd {extras.wide}, nb {extras.noball}, lb {extras.legbye}</span> <b>{extras.total}</b></td></tr>
        <tr><th scope="row"><span className="h3">Total</span></th><td colSpan="5"><span className="muted sm">{card.overs} overs</span> <span className="num total">{card.score}/{card.wickets}</span></td></tr>
      </tbody>
    </table>
  );
}

const BowlingTable = ({ card }) => (
  <table>
    <caption className="sr-only">{TEAMS[card.bowling].name} bowling</caption>
    <thead><tr><th scope="col">Bowling</th><th scope="col"><abbr title="Overs">O</abbr></th><th scope="col"><abbr title="Runs">R</abbr></th><th scope="col"><abbr title="Wickets">W</abbr></th><th scope="col"><abbr title="Economy">Econ</abbr></th></tr></thead>
    <tbody>{card.bowlers.map((b) => <tr key={b.name}><th scope="row" className="b">{b.name}</th><td>{b.overs}</td><td>{b.runs}</td><td className="k">{b.wickets}</td><td>{b.economy.toFixed(1)}</td></tr>)}</tbody>
  </table>
);

/** Bars for the innings on show, a line for the other one, a dot for each wicket. */
export function RunsPerOver({ cards, shown = cards.at(-1) }) {
  const other = cards.find((card) => card !== shown);
  const [width, height, left] = [358, 124, 20];
  const step = (width - left) / 20;
  const top = Math.max(18, ...cards.flatMap((card) => card.byOver.map((over) => over.runs)));
  const y = (runs) => height - 20 - (runs * (height - 34)) / top;
  const x = (over) => left + over * step;
  return (
    <figure className="chart">
      <figcaption className="row sb wrap">
        <span className="h3">Runs per over</span>
        <span className="row g12 sm">
          <span className="row g4"><i className="key bar" />{TEAMS[shown.batting].short}</span>
          {other && <span className="row g4"><i className="key line" />{TEAMS[other.batting].short}</span>}
          <span className="row g4"><i className="key dot" />Wicket</span>
        </span>
      </figcaption>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Runs per over for the ${TEAMS[shown.batting].short}: ${shown.byOver.map((over) => over.runs).join(', ')}`}>
        <path d={`M0 ${y(0) + 0.5}H${width}`} className="axis" />
        {shown.byOver.map((over) => (
          <g key={over.over}>
            <rect x={x(over.over) + 1.5} y={y(over.runs)} width={step - 3} height={y(0) - y(over.runs)} className={over.legalBalls < 6 && !shown.finished ? 'bar part' : 'bar'} />
            {Array.from({ length: over.wickets }, (_, i) => <circle key={i} cx={x(over.over) + step / 2} cy={y(over.runs) - 8 - i * 10} r="4" className="dot" />)}
          </g>
        ))}
        {other && <path className="line" d={other.byOver.map((over, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(over.runs).toFixed(1)}H${x(i + 1).toFixed(1)}`).join('')} />}
        {[1, 5, 10, 15, 20].map((over) => <text key={over} x={x(over - 1) + step / 2} y={height - 4} textAnchor="middle">{over}</text>)}
      </svg>
    </figure>
  );
}

export function ScorecardTab({ cards }) {
  const [chosen, setChosen] = useState(null);
  const card = cards.find((candidate) => candidate.innings === chosen) ?? cards.at(-1);
  return (
    <div className="sec g20">
      <h1 className="sr-only">Scorecard</h1>
      {cards.length > 1 && (
        <div className="seg" role="group" aria-label="Innings">
          {cards.toReversed().map((option) => <button key={option.innings} type="button" aria-pressed={option === card} onClick={() => setChosen(option.innings)}>{TEAMS[option.batting].short} {option.score}/{option.wickets}</button>)}
        </div>
      )}
      <RunsPerOver cards={cards} shown={card} />
      <BattingTable card={card} />
      {card.fallOfWickets.length > 0 && (
        <section><h2 className="h3">Fall of wickets</h2>
          <ol className="fow">{card.fallOfWickets.map((f) => <li key={f.wicket}><span className="num">{f.score}/{f.wicket}</span><span className="f1">{f.batter}</span><span className="muted">{f.overs}</span></li>)}</ol>
        </section>
      )}
      <BowlingTable card={card} />
    </div>
  );
}
