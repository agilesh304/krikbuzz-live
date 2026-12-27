import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { Router } from 'express';
import jwt from 'jsonwebtoken';
import { HttpError, badRequest } from './errors.js';

const scryptAsync = promisify(scrypt);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Stored as "salt:key". The salt makes two equal passwords look different. */
export async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await scryptAsync(password, salt, 64);
  return `${salt.toString('hex')}:${key.toString('hex')}`;
}

export async function checkPassword(password, stored) {
  const [salt, key] = stored.split(':').map((part) => Buffer.from(part, 'hex'));
  const attempt = await scryptAsync(password, salt, key.length);
  return timingSafeEqual(attempt, key);
}

const publicUser = ({ id, email, name, role }) => ({ id, email, name, role });

export function createAuth({ db, limiter, jwtSecret }) {
  const signToken = (user) => jwt.sign({ sub: String(user.id) }, jwtSecret, { expiresIn: '7d' });

  // The token only says who you are. The role is read from the database on
  // every request, so nobody can forge it and a change applies at once.
  async function requireUser(req, res, next) {
    const token = /^Bearer (.+)$/i.exec(req.get('authorization') ?? '')?.[1];
    let userId;
    try {
      userId = Number(jwt.verify(token ?? '', jwtSecret, { algorithms: ['HS256'] }).sub);
    } catch {
      throw new HttpError(401, 'LOGIN_REQUIRED', 'Log in to do this.');
    }
    const [user] = await db.query('SELECT id, email, name, role FROM users WHERE id = $1', [userId]);
    if (!user) throw new HttpError(401, 'LOGIN_REQUIRED', 'Log in to do this.');
    req.user = user;
    next();
  }

  function requireAdmin(req, res, next) {
    if (req.user.role !== 'admin') throw new HttpError(403, 'ADMIN_ONLY', 'Only an admin can do this.');
    next();
  }

  const router = Router();

  router.post('/signup', async (req, res) => {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const password = String(req.body?.password ?? '');
    const name = String(req.body?.name ?? '').trim() || email.split('@')[0];
    if (!EMAIL.test(email) || email.length > 200) throw badRequest('Enter a valid email address.');
    if (password.length < 8 || password.length > 200) throw badRequest('Use a password of at least 8 characters.');
    if (name.length > 40) throw badRequest('Use a name of 40 characters or fewer.');

    const { ok } = await limiter.hit(`signup:${req.ip}`, 300, 10 * 60_000);
    if (!ok) throw new HttpError(429, 'SLOW_DOWN', 'Too many sign-ups from here. Try again in a few minutes.');

    // The role is never taken from the request: everyone who signs up is a fan.
    const [user] = await db.query(
      `INSERT INTO users (email, name, password_hash, role) VALUES ($1, $2, $3, 'fan')
       ON CONFLICT (email) DO NOTHING RETURNING id, email, name, role`,
      [email, name, await hashPassword(password)],
    );
    if (!user) throw new HttpError(409, 'EMAIL_TAKEN', 'That email already has an account. Log in instead.');
    res.status(201).json({ token: signToken(user), user: publicUser(user) });
  });

  // Compared against when the email is unknown, so that a wrong email takes as
  // long as a wrong password and the timing gives nothing away.
  const decoyHash = hashPassword(randomBytes(16).toString('hex'));

  router.post('/login', async (req, res) => {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const password = String(req.body?.password ?? '').slice(0, 200);
    const { ok } = await limiter.hit(`login:${email}`, 60, 5 * 60_000);
    if (!ok) throw new HttpError(429, 'SLOW_DOWN', 'Too many tries. Wait a few minutes and try again.');

    const [user] = await db.query('SELECT * FROM users WHERE email = $1', [email]);
    const correct = await checkPassword(password, user?.password_hash ?? (await decoyHash));
    if (!user || !correct) throw new HttpError(401, 'WRONG_LOGIN', 'Email or password is wrong.');
    res.json({ token: signToken(user), user: publicUser(user) });
  });

  router.get('/me', requireUser, (req, res) => res.json({ user: publicUser(req.user) }));

  return { router, requireUser, requireAdmin };
}

/** Creates the demo logins from the environment. Runs on every boot. */
export async function seedUsers(db, users) {
  for (const { email, name, role, password } of users) {
    if (!password) continue;
    await db.query(
      `INSERT INTO users (email, name, password_hash, role) VALUES ($1, $2, $3, $4)
       ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash, role = EXCLUDED.role`,
      [email, name, await hashPassword(password), role],
    );
  }
}
