import { createContext, useContext, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { buildInnings, buildScoreboard } from '../../../shared/cricket.js';
import { nextOver } from '../../../shared/predictions.js';
import { applyBall, startGame } from '../../../shared/state.js';
import { TEAMS } from '../../../shared/teams.js';
import { api } from './api.js';
import { MatchFeed } from './match-feed.js';

// ---- the address bar ----

const onPopState = (listener) => {
  window.addEventListener('popstate', listener);
  return () => window.removeEventListener('popstate', listener);
};
export const usePath = () => useSyncExternalStore(onPopState, () => window.location.pathname);

export function go(path, { replace = false } = {}) {
  window.history[replace ? 'replaceState' : 'pushState'](null, '', path);
  window.dispatchEvent(new PopStateEvent('popstate'));
  window.scrollTo(0, 0);
}

export function useMedia(query) {
  return useSyncExternalStore((listener) => {
    const media = window.matchMedia(query);
    media.addEventListener('change', listener);
    return () => media.removeEventListener('change', listener);
  }, () => window.matchMedia(query).matches);
}

// ---- who is logged in ----

const SESSION_KEY = 'krikbuzz.session';
const readSession = () => {
  try { return JSON.parse(localStorage.getItem(SESSION_KEY)); } catch { return null; }
};
const SessionContext = createContext(null);
export const SessionProvider = SessionContext.Provider;
export const useSession = () => useContext(SessionContext);

export function useSessionState() {
  const [session, setSession] = useState(readSession);
  return useMemo(() => {
    const save = (next) => {
      if (next) localStorage.setItem(SESSION_KEY, JSON.stringify(next));
      else localStorage.removeItem(SESSION_KEY);
      setSession(next);
    };
    return {
      user: session?.user ?? null,
      token: session?.token ?? null,
      enter: async (kind, details) => save(await api(`/auth/${kind}`, { method: 'POST', body: details })),
      leave: () => save(null),
      /** Like api(), with the login attached. An expired login logs the fan out. */
      call: async (path, options = {}) => {
        try {
          return await api(path, { ...options, token: session?.token });
        } catch (error) {
          if (error.status === 401) save(null);
          throw error;
        }
      },
    };
  }, [session]);
}

// ---- a match ----

export function useMatchFeed(matchId) {
  const feed = useMemo(() => new MatchFeed(matchId), [matchId]);
  useEffect(() => {
    feed.start();
    return () => feed.stop();
  }, [feed]);
  return [useSyncExternalStore(feed.subscribe, feed.getState), feed];
}

/** Everything the screens show, worked out from the balls. */
export function useScores(match, balls) {
  return useMemo(() => {
    if (!match || balls.length === 0) return null;
    const last = balls.at(-1);
    const [teamA, teamB] = match.teams.map((team) => team.code);
    const state = balls.reduce(applyBall, startGame(teamA, teamB));
    const board = buildScoreboard(balls);
    const overBalls = balls.filter((ball) => ball.innings === last.innings && ball.over === last.over);
    return {
      last, state, board, overBalls,
      overRuns: overBalls.reduce((sum, ball) => sum + ball.runs, 0),
      cards: [buildInnings(balls, 1), buildInnings(balls, 2)].filter(Boolean),
      nextOver: nextOver(last),
      ballsToCall: board.inningsOver ? 0 : 6 - overBalls.filter((ball) => ball.legal).length,
      batting: TEAMS[board.batting],
      bowling: TEAMS[board.bowling],
    };
  }, [match, balls]);
}

/** Ticks while `until` is ahead, and gives the seconds left. */
export function useCountdown(until) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!until) return undefined;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [until]);
  return until ? Math.max(0, Math.ceil((until - now) / 1000)) : 0;
}
