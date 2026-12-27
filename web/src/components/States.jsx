import { HeroBall, EmptyChip, Umpire } from './Art.jsx';
import { TopBar } from './Scoreboard.jsx';

export function LoadingMatch() {
  return (
    <main className="app">
      <header className="hero">
        <HeroBall broken />
        <TopBar status="loading" match={null} />
        <div className="hbody col g16"><span className="sk on-ball big" /><span className="sk on-ball" /><p className="b" role="status">Getting the match</p></div>
      </header>
      <ul className="feed broken" aria-hidden="true">
        {[270, 220, 250, 200].map((width) => (
          <li className="ball" key={width}><EmptyChip missed /><div className="txt g8"><span className="sk" style={{ width: 130, height: 12 }} /><span className="sk" style={{ width, maxWidth: '100%', height: 16 }} /></div></li>
        ))}
      </ul>
    </main>
  );
}

/** Loading, failing and having nothing to show all look like the same umpire. */
export function UmpireNote({ signal, tone, title, children, actions, level: Level = 'h1' }) {
  return (
    <section className="umpire-note">
      <div className={`umpire-box ${tone}`}><Umpire signal={signal} height={230} /></div>
      <Level className="h1">{title}</Level>
      <p>{children}</p>
      {actions}
    </section>
  );
}

export const FormError = ({ children }) => <p className="form-error" role="alert">{children}</p>;
