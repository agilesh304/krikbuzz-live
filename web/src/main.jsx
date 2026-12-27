import { createRoot } from 'react-dom/client';
import '@fontsource-variable/anek-latin/standard.css';
import './styles.css';
import App from './App.jsx';

createRoot(document.getElementById('root')).render(<App />);

// The service worker saves the app and the last scorecard for offline use, and
// receives wicket alerts. In development it would only get in the way.
if (import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js');
