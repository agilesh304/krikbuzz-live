import { useEffect, useState } from 'react';
import { Umpire } from '../components/Art.jsx';
import { Sheet } from '../components/Sheet.jsx';
import { api } from '../lib/api.js';

const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

/** Asks inside the app first. The browser only asks once somebody has said yes here. */
export function Alerts({ matchId, onClose }) {
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(supported ? null : 'This browser can\'t show alerts. On an iPhone, add the app to your Home Screen first.');

  useEffect(() => {
    if (!supported) return;
    navigator.serviceWorker.getRegistration().then((registration) => registration?.pushManager.getSubscription()).then((subscription) => setOn(Boolean(subscription)));
  }, []);

  async function turnOn() {
    if (await Notification.requestPermission() !== 'granted') {
      throw new Error('Alerts are blocked for this site. You can allow them in your browser settings.');
    }
    const { key } = await api('/push/key');
    if (!key) throw new Error('Alerts are not set up on this server.');
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    await api(`/matches/${matchId}/push`, { method: 'POST', body: { subscription } });
    setOn(true);
  }

  async function turnOff() {
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.getSubscription();
    if (subscription) {
      await api(`/matches/${matchId}/push`, { method: 'DELETE', body: { endpoint: subscription.endpoint } });
      await subscription.unsubscribe();
    }
    setOn(false);
  }

  async function press() {
    setBusy(true);
    setProblem(null);
    try {
      await (on ? turnOff() : turnOn());
    } catch (error) {
      setProblem(error.message);
    }
    setBusy(false);
  }

  return (
    <Sheet label="Wicket alerts" onClose={onClose}>
      <div className="umpire-box ink wide-box"><Umpire signal="out" height={180} legs="#5B648C" /></div>
      <h2 className="h1">{on ? 'Wicket alerts are on' : 'Get a ping when a wicket falls'}</h2>
      <p>Only wickets, only for this game. It stops when the game ends.</p>
      {problem && <p className="form-error" role="alert">{problem}</p>}
      {supported && <button type="button" className="btn" disabled={busy} onClick={press}>{busy ? 'One moment…' : on ? 'Turn off' : 'Turn on wicket alerts'}</button>}
      <button type="button" className="btn plain" onClick={onClose}>{on ? 'Done' : 'Not now'}</button>
    </Sheet>
  );
}
