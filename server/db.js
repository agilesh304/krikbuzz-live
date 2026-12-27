// One small interface over two databases:
//   DATABASE_URL set   -> Postgres (production)
//   DATABASE_URL empty -> PGlite, real Postgres compiled to WASM, inside this
//                         process. It lets anyone run the app and the tests
//                         without installing anything.
// `query` returns the rows directly.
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
    // Hosted Postgres signs its certificate with its own authority, which Node
    // doesn't know. Traffic is encrypted, but the certificate isn't checked.
    ssl: isLocal ? false : { rejectUnauthorized: false },
  });
  // Without this listener a dropped idle connection would crash the process.
  pool.on('error', (error) => console.error('[db] idle connection failed:', error.message));
  return {
    kind: 'postgres',
    query: async (text, params) => (await pool.query(text, params)).rows,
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
