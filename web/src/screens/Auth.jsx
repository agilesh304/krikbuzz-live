import { useState } from 'react';
import { AuthBall, Icon } from '../components/Art.jsx';
import { FormError } from '../components/States.jsx';
import { go, useSession } from '../lib/hooks.js';

function Field({ label, name, hint, type = 'text', wrong, ...input }) {
  const [visible, setVisible] = useState(false);
  const secret = type === 'password';
  return (
    <div className="field">
      <label className="b" htmlFor={name}>{label}</label>
      <span className={`inp ${wrong ? 'err' : ''}`}>
        <input id={name} name={name} type={secret && visible ? 'text' : type} aria-invalid={wrong || undefined} aria-describedby={hint ? `${name}-hint` : undefined} required {...input} />
        {secret && <button type="button" className="ib" aria-label={visible ? 'Hide password' : 'Show password'} aria-pressed={visible} onClick={() => setVisible(!visible)}><Icon name="eye" /></button>}
      </span>
      {hint && <span className="sm muted" id={`${name}-hint`}>{hint}</span>}
    </div>
  );
}

/** Only paths on this site, so a crafted link can't send anyone elsewhere after login. */
function nextPath() {
  const next = new URLSearchParams(window.location.search).get('next') ?? '/match/demo';
  return /^\/(?!\/)[\w/-]*$/.test(next) ? next : '/match/demo';
}

export default function Auth({ kind }) {
  const { enter } = useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const signingUp = kind === 'signup';
  const other = signingUp ? 'login' : 'signup';
  const next = nextPath();

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await enter(kind, Object.fromEntries(new FormData(event.target)));
      go(next, { replace: true });
    } catch (problem) {
      setError(problem);
      setBusy(false);
    }
  }

  const wrongLogin = error?.code === 'WRONG_LOGIN';
  return (
    <main className="app auth">
      <AuthBall />
      <div className="hbar">
        <button type="button" className="ib" aria-label="Close" onClick={() => go(next)}><Icon name="close" /></button>
        <span className="h3">Krikbuzz Live</span>
      </div>
      <form className="col g16" onSubmit={submit}>
        <h1 className="h1">{signingUp ? 'Join the match' : 'Log in'}</h1>
        {error && <FormError>{wrongLogin ? <><b>Email or password is wrong.</b> Check both and try again.</> : error.message}</FormError>}
        {signingUp && <Field label="Name" name="name" autoComplete="nickname" maxLength={40} hint="Other fans see this in chat and on the leaderboard" />}
        <Field label="Email" name="email" type="email" autoComplete="email" wrong={wrongLogin} />
        <Field label="Password" name="password" type="password" autoComplete={signingUp ? 'new-password' : 'current-password'} minLength={signingUp ? 8 : undefined} hint={signingUp ? 'At least 8 characters' : undefined} wrong={wrongLogin} />
        <button className="btn" disabled={busy}>{busy ? 'One moment…' : signingUp ? 'Sign up' : 'Log in'}</button>
        <p className="row g8 center">
          <span>{signingUp ? 'Have an account?' : 'New here?'}</span>
          <button type="button" className="link" onClick={() => go(`/${other}?next=${next}`, { replace: true })}>{signingUp ? 'Log in' : 'Sign up'}</button>
        </p>
      </form>
    </main>
  );
}
