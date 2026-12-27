// All settings come from environment variables. See .env.example.
import { randomBytes } from 'node:crypto';

export function loadConfig(env = process.env) {
  const production = env.NODE_ENV === 'production';
  if (production && !env.JWT_SECRET) throw new Error('JWT_SECRET is not set. Refusing to start.');
  if (production && !env.DATABASE_URL) {
    console.warn('[config] DATABASE_URL is not set: data will be lost whenever this server restarts.');
  }
  return {
    port: Number(env.PORT) || 3000,
    databaseUrl: env.DATABASE_URL || null,
    dataDir: './.data/pglite',               // only used without DATABASE_URL
    redisUrl: env.REDIS_URL || null,
    // A random secret is fine for development: it only means logins end on restart.
    jwtSecret: env.JWT_SECRET || randomBytes(32).toString('hex'),
    publicUrl: env.PUBLIC_URL || env.RENDER_EXTERNAL_URL || null,
    // The brief asks for a ball at least every 3 seconds. 2.5 leaves room for a slow query.
    ballIntervalMs: Number(env.BALL_INTERVAL_MS) || 2500,
    aiKeys: { groq: env.GROQ_API_KEY, gemini: env.GEMINI_API_KEY, mistral: env.MISTRAL_API_KEY },
    vapid: {
      publicKey: env.VAPID_PUBLIC_KEY,
      privateKey: env.VAPID_PRIVATE_KEY,
      subject: env.VAPID_SUBJECT || 'mailto:admin@example.com',
    },
    demoUsers: [
      { email: 'fan@krikbuzz.test', name: 'Demo Fan', role: 'fan', password: env.DEMO_FAN_PASSWORD },
      { email: 'admin@krikbuzz.test', name: 'Demo Admin', role: 'admin', password: env.DEMO_ADMIN_PASSWORD },
    ],
  };
}
