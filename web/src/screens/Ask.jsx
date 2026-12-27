import { useEffect, useRef, useState } from 'react';
import { Badge, Icon, Umpire } from '../components/Art.jsx';
import { api } from '../lib/api.js';

/** Lives above the tabs, so answers are still there after a look at the score. */
export function useQuestions(matchId) {
  const [list, setList] = useState([]);
  async function ask(question) {
    const id = Date.now();
    const finish = (reply) => setList((old) => old.map((item) => (item.id === id ? { ...item, ...reply } : item)));
    setList((old) => [...old, { id, question }]);
    try {
      finish({ reply: await api(`/matches/${matchId}/ask`, { method: 'POST', body: { question } }) });
    } catch (error) {
      finish({ problem: error.message });
    }
  }
  return { list, ask };
}

const suggestionsFor = (scores) => {
  if (!scores) return ['What is the score?'];
  const { board, batting, bowling, cards } = scores;
  const out = cards.flatMap((card) => card.fallOfWickets).at(-1);
  return [
    'Who is the top scorer?',
    board.innings === 2 ? `What do the ${batting.short} need per over?` : `How many sixes have the ${batting.short} hit?`,
    `Who has bowled best for the ${bowling.short}?`,
    ...(out ? [`How did ${out.batter.split(' ')[1]} get out?`] : []),
  ];
};

/** Numbers that came from the record are underlined with a stitch. */
const Fact = ({ fact }) => (
  <li>
    {fact.value && <span className="num stitched-number">{fact.value}</span>}
    <span className="col f1"><span className="h3">{fact.title}</span><span className="sm muted">{fact.detail}</span></span>
    {fact.team && <Badge team={fact.team} size={28} />}
  </li>
);

function Answer({ item, onSuggest, suggestions }) {
  const { reply, problem } = item;
  if (problem) return <p className="form-error" role="alert">{problem}</p>;
  if (!reply) return <p className="muted" role="status">Checking the record…</p>;
  if (!reply.answerable) {
    return (
      <article className="col g16">
        <div className="refusal">
          <span className="umpire-box small ink"><Umpire signal="wide" height={112} legs="#5B648C" /></span>
          <p className="h3">{reply.answer}</p>
        </div>
        <Suggestions label="Things I can answer" list={suggestions} onPick={onSuggest} />
      </article>
    );
  }
  return (
    <article className="answer">
      <p className="h2">{reply.answer}</p>
      {reply.facts.length > 0 && <ul>{reply.facts.map((fact) => <Fact key={fact.id} fact={fact} />)}</ul>}
      <p className="sm muted">{reply.source === 'ai' ? 'Worded by AI, checked against the record' : 'Straight from the record'} after {reply.asOf.overs} overs</p>
    </article>
  );
}

const Suggestions = ({ label, list, onPick }) => (
  <div className="col g8"><span className="b">{label}</span>{list.map((question) => <button key={question} type="button" className="sug" onClick={() => onPick(question)}>{question}</button>)}</div>
);

export function AskTab({ questions, scores, offline }) {
  const { list, ask } = questions;
  const [text, setText] = useState('');
  const [listening, setListening] = useState(false);
  const end = useRef(null);
  const Speech = window.SpeechRecognition ?? window.webkitSpeechRecognition;
  const suggestions = suggestionsFor(scores);
  const answered = list.filter((item) => item.reply || item.problem).length;
  useEffect(() => { if (list.length > 0) end.current?.scrollIntoView({ block: 'end' }); }, [list.length, answered]);

  function submit(event) {
    event.preventDefault();
    if (!text.trim()) return;
    ask(text.trim());
    setText('');
  }

  return (
    <section className="ask" aria-label="Ask the match">
      <h1 className={list.length ? 'sr-only' : 'h1'}>Ask the match</h1>
      <div className="col g16 answers" aria-live="polite">
        {list.length === 0 && <><p>Ask about anything that has happened in this game. Every number comes from the balls on record.</p><Suggestions label="Try one of these" list={suggestions} onPick={ask} /></>}
        {list.map((item) => <div className="col g12" key={item.id}><p className="bubble question">{item.question}</p><Answer item={item} onSuggest={ask} suggestions={suggestions} /></div>)}
        <span ref={end} className="end" />
      </div>
      <form className="comp" onSubmit={submit}>
        <div className="row g8">
          <input className="cin" value={text} onChange={(event) => setText(event.target.value)} maxLength={300} placeholder={offline ? 'You need a connection to ask' : 'Ask about this match'} aria-label="Ask about this match" autoComplete="off" disabled={offline} />
          {Speech && !text && <button type="button" className="round ink" aria-label="Ask by voice" disabled={offline} onClick={() => setListening(true)}><Icon name="mic" /></button>}
          {(!Speech || text) && <button className="round" aria-label="Ask" disabled={offline || !text.trim()}><Icon name="send" /></button>}
        </div>
      </form>
      {listening && <Voice Speech={Speech} onClose={() => setListening(false)} onDone={(question) => { setListening(false); ask(question); }} />}
    </section>
  );
}

const VOICE_ERRORS = {
  'not-allowed': 'The microphone is blocked. Allow it in your browser settings, or type your question.',
  'no-speech': "I didn't hear anything. Try again, or type your question.",
};

/** The browser turns speech into text. From there it's a typed question. */
function Voice({ Speech, onClose, onDone }) {
  const [heard, setHeard] = useState('');
  const [problem, setProblem] = useState(null);
  const [round, setRound] = useState(0);
  const recognition = useRef(null);
  const dialog = useRef(null);
  const latest = useRef('');

  useEffect(() => { dialog.current.showModal(); }, []);
  useEffect(() => {
    const listener = new Speech();
    recognition.current = listener;
    latest.current = '';
    listener.lang = 'en-IN';
    listener.interimResults = true;
    listener.onresult = (event) => {
      latest.current = [...event.results].map(([best]) => best.transcript).join('');
      setHeard(latest.current);
    };
    listener.onerror = ({ error }) => { if (error !== 'aborted') setProblem(VOICE_ERRORS[error] ?? 'Voice is not working right now. Type your question instead.'); };
    listener.onend = () => { if (latest.current.trim()) onDone(latest.current.trim()); };
    listener.start();
    return () => {
      listener.onend = null;
      listener.abort();
    };
    // One recognition per round, so `Speech` and `onDone` are left out on purpose.
  }, [round]);

  return (
    <dialog ref={dialog} className="voice" aria-label="Ask by voice" onClose={onClose}>
      <div className="row sb"><span className="h3">Ask by voice</span><button type="button" className="ib" aria-label="Close" onClick={onClose}><Icon name="close" /></button></div>
      <div className="col g8 heard" aria-live="polite">
        <span className="soft">{problem ? 'Sorry' : 'Listening'}</span>
        <p className="h1">{problem ?? (heard || 'Who is the top scorer?')}</p>
      </div>
      <div className="mic-ball">
        {problem
          ? <button type="button" className="btn inv" onClick={() => { setProblem(null); setHeard(''); setRound(round + 1); }}>Try again</button>
          : <><span className="wave" aria-hidden="true">{Array.from({ length: 16 }, (_, i) => <i key={i} style={{ animationDelay: `${(i * 137) % 700}ms` }} />)}</span><button type="button" className="round inv" aria-label="Stop and ask" onClick={() => recognition.current.stop()}><Icon name="check" size={32} /></button><span className="b">Stop and ask</span></>}
      </div>
    </dialog>
  );
}
