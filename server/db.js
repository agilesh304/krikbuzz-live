// One small interface over two databases:
//   DATABASE_URL set   -> Postgres (production)
//   DATABASE_URL empty -> PGlite, real Postgres compiled to WASM, inside this
//                         process. It lets anyone run the app and the tests
//                         without installing anything.
// `query` returns the rows directly.
import { randomBytes } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import pg from 'pg';

export async function openDatabase({ databaseUrl, dataDir }) {
  const db = databaseUrl ? openPostgres(databaseUrl) : await openPglite(dataDir);
  await db.exec(await readFile(new URL('./schema.sql', import.meta.url), 'utf8'));
  return db;
}

function openPostgres(databaseUrl) {
  const url = new URL(databaseUrl);
  const isLocal = ['localhost', '127.0.0.1', 'postgres'].includes(url.hostname);
  url.searchParams.delete('sslmode'); // set below instead
  const pool = new pg.Pool({
    connectionString: url.toString(),
    max: 5,
    connectionTimeoutMillis: 10_000,
    // A ball that lands together with another query needs a second connection, and
    // opening one takes about 0.4 s. The default closes spare ones after 10 s. With
    // 60 s, those used at the end of each over are still open for the next.
    idleTimeoutMillis: 60_000,
    // Hosted Postgres signs its certificate with its own authority, which Node
    // doesn't know. Traffic is encrypted, but the certificate isn't checked.
    ssl: isLocal ? false : { rejectUnauthorized: false },
  });
  // Without this listener a dropped idle connection would crash the process.
  pool.on('error', (error) => console.error('[db] idle connection failed:', error.message));
  // A statement with a name is sent to Postgres once per connection. After that
  // only its values travel. The same few statements run every second, all month,
  // and the free host allows 5 GB of traffic. The random part keeps this server's
  // names apart from another's if a pooler hands us a connection it used before.
  const names = new Map();
  const prefix = randomBytes(4).toString('hex');
  const nameOf = (text) => {
    if (!names.has(text)) names.set(text, `${prefix}_${names.size}`);
    return names.get(text);
  };
  return {
    kind: 'postgres',
    query: async (text, values) => (await pool.query({ name: nameOf(text), text, values })).rows,
    exec: (sql) => pool.query(sql),
    close: () => pool.end(),
  };
}

async function openPglite(dataDir) {
  const { PGlite } = await import('@electric-sql/pglite');
  if (dataDir) await mkdir(dataDir, { recursive: true }); // without one it stays in memory
  const lite = await PGlite.create(dataDir);
  return {
    kind: 'pglite',
    query: async (text, params) => (await lite.query(text, params)).rows,
    exec: (sql) => lite.exec(sql),
    close: () => lite.close(),
  };
}
