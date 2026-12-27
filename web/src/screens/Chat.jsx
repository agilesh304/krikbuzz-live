import { useEffect, useMemo, useRef, useState } from 'react';
import { surname } from '../../../shared/teams.js';
import { Chip, Icon, Umpire } from '../components/Art.jsx';
import { go, useCountdown } from '../lib/hooks.js';

const LIMIT = 5;
const WINDOW_MS = 10_000;

/** Messages and the big balls of the match, in the order they happened. */
function useTimeline(chat, balls) {
  return useMemo(() => {
    const from = chat[0]?.at ?? '';
    const big = balls.filter((ball) => (ball.wicket || ball.batRuns >= 4) && ball.ts >= from).slice(-12);
    return [...chat.map((message) => ({ at: message.at, message })), ...big.map((ball) => ({ at: ball.ts, ball }))]
      .sort((a, b) => (a.at < b.at ? -1 : 1));
  }, [chat, balls]);
}

const label = (ball) => (ball.wicket ? `${surname(ball.striker)} out` : `${ball.batRuns === 6 ? 'Six' : 'Four'}, ${surname(ball.striker)}`);

export function ChatTab({ state, session, matchId, title = null }) {
  const { user, call } = session;
  const [text, setText] = useState('');
  const [sent, setSent] = useState([]);       // times of recent messages
  const [blocked, setBlocked] = useState(null);
  const [problem, setProblem] = useState(null);
  const [waitUntil, setWaitUntil] = useState(null);
  const [busy, setBusy] = useState(false);
  const [, setTick] = useState(0);
  const timeline = useTimeline(state.chat, state.balls);
  const list = useRef(null);
  const input = useRef(null);
  const seconds = useCountdown(waitUntil);
  const waiting = seconds > 0;
  const used = sent.filter((time) => time > Date.now() - WINDOW_MS).length;

  // Refill the allowance on screen as old messages leave the 10 seconds.
  useEffect(() => {
    if (sent.length === 0) return undefined;
    const timer = setInterval(() => setTick((tick) => tick + 1), 1_000);
    return () => clearInterval(timer);
  }, [sent.length]);

  // Follow the newest message, unless the fan has scrolled up to read.
  const nearEnd = useRef(true);
  useEffect(() => {
    const box = list.current;
    if (box && nearEnd.current) box.scrollTop = box.scrollHeight;
  }, [timeline.length, blocked]);

  async function send(event) {
    event.preventDefault();
    if (!text.trim() || busy || waiting) return;
    setBusy(true);
    setBlocked(null);
    setProblem(null);
    nearEnd.current = true;
    try {
      await call(`/matches/${matchId}/chat`, { method: 'POST', body: { text } });
      setText('');
      setSent((times) => [...times, Date.now()].slice(-LIMIT));
    } catch (error) {
      if (error.code === 'BLOCKED') {
        setBlocked(text); // the words stay in the box, ready to be edited
        setSent((times) => [...times, Date.now()].slice(-LIMIT));
      } else if (error.code === 'SLOW_DOWN') setWaitUntil(Date.now() + (error.retryAfterMs ?? WINDOW_MS));
      else setProblem(error.message);
    }
    setBusy(false);
    input.current?.focus();
  }

  const left = Math.max(0, LIMIT - used);
  return (
    <section className="chat" aria-label="Fan chat">
      {title ? <h2 className="h2">{title}</h2> : <h1 className="sr-only">Fan chat</h1>}
      <div className="messages" ref={list} role="log" aria-live="off" tabIndex={0} aria-label="Messages" onScroll={({ currentTarget: box }) => { nearEnd.current = box.scrollHeight - box.scrollTop - box.clientHeight < 80; }}>
        {state.chat.length === 0 && <p className="muted empty">No messages yet. Say something about the last ball.</p>}
        {timeline.map(({ message, ball }) => (ball ? (
          <div className="marker" key={`b${ball.seq}`}><Chip ball={ball} /><span className="sm b">{ball.over}.{ball.ball}</span><span className="sm muted">{label(ball)}</span></div>
        ) : (
          <div className={`message ${message.userId === user?.id ? 'mine' : ''}`} key={message.id}>
            {message.userId !== user?.id && <span className="sm b muted">{message.name}</span>}
            <p className="bubble">{message.text}</p>
          </div>
        )))}
        {blocked && (
          <div className="blocked" role="alert">
            <span className="umpire-box small leather"><Umpire signal="noball" height={88} /></span>
            <div><p className="h3">No ball. Not sent.</p><p>Your message has abuse in it, so nobody else saw it.</p><button type="button" className="link" onClick={() => { setBlocked(null); input.current?.focus(); }}>Edit message</button></div>
          </div>
        )}
      </div>
      {user ? (
        <form className="comp" onSubmit={send}>
          <div className="row sb sm">
            <span className={waiting ? 'b' : 'muted'} role={waiting || problem ? 'alert' : undefined}>{waiting ? `That's 5 in 10 seconds. Send again in ${seconds} s` : problem ?? `${left} message${left === 1 ? '' : 's'} left`}</span>
            <span className="dots" aria-hidden="true">{Array.from({ length: LIMIT }, (_, i) => <i key={i} className={i < left && !waiting ? '' : 'u'} />)}</span>
          </div>
          <div className="row g8">
            <input ref={input} className="cin" value={text} onChange={(event) => setText(event.target.value)} maxLength={300} placeholder="Message the match" aria-label="Message the match" autoComplete="off" />
            <button className="round" aria-label="Send" disabled={busy || waiting || !text.trim()}><Icon name="send" /></button>
          </div>
        </form>
      ) : (
        <div className="comp"><button type="button" className="btn" onClick={() => go(`/login?next=/match/${matchId}/chat`)}>Log in to chat</button></div>
      )}
    </section>
  );
}
