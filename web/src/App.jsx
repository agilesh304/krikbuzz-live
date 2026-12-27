import { SessionProvider, usePath, useSessionState } from './lib/hooks.js';
import Admin from './screens/Admin.jsx';
import Auth from './screens/Auth.jsx';
import Match from './screens/Match.jsx';
import Matches from './screens/Matches.jsx';

function Screen({ path }) {
  if (path === '/login' || path === '/signup') return <Auth key={path} kind={path.slice(1)} />;
  const [, matchId, tab = 'live'] = /^\/match\/([\w-]+)(?:\/(\w+))?\/?$/.exec(path) ?? [];
  if (matchId && tab === 'admin') return <Admin matchId={matchId} />;
  if (matchId) return <Match key={matchId} matchId={matchId} tab={tab} />;
  return <Matches />;
}

export default function App() {
  const session = useSessionState();
  const path = usePath();
  return <SessionProvider value={session}><Screen path={path} /></SessionProvider>;
}
