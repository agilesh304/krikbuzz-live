import { loadConfig } from './config.js';
import { createServer } from './server.js';

try {
  process.loadEnvFile(); // reads .env if there is one
} catch {
  // no .env file: the settings come from the host
}

const config = loadConfig();
const server = await createServer(config);
await server.start(config.port);
console.log(`Krikbuzz Live is on http://localhost:${config.port}`);

// Free hosts put a service to sleep when no request arrives for a while, and a
// sleeping server bowls no balls. A request to our own address keeps it awake.
if (config.publicUrl) {
  setInterval(() => fetch(`${config.publicUrl}/api/health`).catch(() => {}), 10 * 60_000).unref();
}

// Hosts send SIGTERM before they stop a server. Leaving properly gives up the
// lease at once, so the next server can carry on with the match.
let stopping = false;
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, async () => {
    if (stopping) return;
    stopping = true;
    setTimeout(() => process.exit(1), 8_000).unref();
    await server.stop();
    process.exit(0);
  });
}
