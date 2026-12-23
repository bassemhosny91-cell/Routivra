/** Accounts, passwords and sign-in sessions. */
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import type { Db, User } from './types.ts';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
export const sessionLength = { student: 30 * 24 * HOUR, admin: 12 * HOUR };
export const resetLength = 24 * HOUR;
export const passwordLimits = { min: 10, max: 200 };

// OWASP's scrypt setting for 16 MB of memory, which fits Cloudflare's limit.
const cost = { N: 16384, r: 8, p: 5 };

const derive = (password: string, salt: Buffer) =>
  new Promise<Buffer>((resolve, reject) =>
    scrypt(password.normalize('NFKC'), salt, 32, cost, (error, key) =>
      error ? reject(error) : resolve(key),
    ),
  );

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString('base64')}$${(await derive(password, salt)).toString('base64')}`;
}

export async function passwordMatches(password: string, stored: string) {
  const [, salt = '', key = ''] = stored.split('$');
  const expected = Buffer.from(key, 'base64');
  const actual = await derive(password, Buffer.from(salt, 'base64'));
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

/** Only this fingerprint is stored, so a copy of the database opens no account. */
export const fingerprint = (text: string) => createHash('sha256').update(text).digest('hex');
const newToken = () => randomBytes(32).toString('base64url');

export const sameText = (a: string, b: string) =>
  timingSafeEqual(Buffer.from(fingerprint(a)), Buffer.from(fingerprint(b)));

/** Counts a try, and says whether there were too many in the last 15 minutes. */
export async function tooManyTries(db: Db, key: string, limit: number, now = Date.now()) {
  const hashed = fingerprint(key);
  await db.batch([
    db.prepare('DELETE FROM attempts WHERE at < ?').bind(now - HOUR),
    db.prepare('INSERT INTO attempts (key, at) VALUES (?, ?)').bind(hashed, now),
  ]);
  const row = await db
    .prepare('SELECT count(*) AS tries FROM attempts WHERE key = ? AND at > ?')
    .bind(hashed, now - 15 * MINUTE)
    .first<{ tries: number }>();
  return (row?.tries ?? 0) > limit;
}

const publicFields = 'users.id, users.email, users.name, users.phone, users.role';

export const cleanEmail = (email: string) => email.trim().toLowerCase();

/** Returns null when the email already has an account. */
export async function createStudent(
  db: Db,
  { email, name, phone, password }: { email: string; name: string; phone: string; password: string },
  now = Date.now(),
): Promise<User | null> {
  return db
    .prepare(
      `INSERT INTO users (email, name, phone, password_hash, created_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT DO NOTHING RETURNING id, email, name, phone, role`,
    )
    .bind(cleanEmail(email), name, phone, await hashPassword(password), now)
    .first<User>();
}

/** Works once: only while there is no admin. */
export async function createFirstAdmin(
  db: Db,
  { email, name, password }: { email: string; name: string; password: string },
  now = Date.now(),
): Promise<User | null> {
  return db
    .prepare(
      `INSERT INTO users (email, name, phone, password_hash, role, created_at)
       SELECT ?, ?, '', ?, 'admin', ? WHERE NOT EXISTS (SELECT 1 FROM users WHERE role = 'admin')
       ON CONFLICT DO NOTHING RETURNING id, email, name, phone, role`,
    )
    .bind(cleanEmail(email), name, await hashPassword(password), now)
    .first<User>();
}

export const adminExists = async (db: Db) =>
  (await db.prepare("SELECT 1 AS found FROM users WHERE role = 'admin'").first()) !== null;

let decoy: Promise<string> | undefined;

export async function checkLogin(db: Db, email: string, password: string): Promise<User | null> {
  const row = await db
    .prepare(`SELECT ${publicFields}, users.password_hash FROM users WHERE email = ?`)
    .bind(cleanEmail(email))
    .first<User & { password_hash: string }>();
  // An unknown email takes as long as a wrong password, so nobody can tell them apart.
  const stored = row?.password_hash ?? (await (decoy ??= hashPassword(newToken())));
  const matches = await passwordMatches(password, stored);
  if (!row || !matches) return null;
  const { password_hash: _, ...user } = row;
  return user;
}

export async function startSession(db: Db, user: User, now = Date.now()) {
  const token = newToken();
  const expiresAt = now + sessionLength[user.role];
  await db.batch([
    db.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(now),
    db
      .prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
      .bind(fingerprint(token), user.id, expiresAt),
  ]);
  return { token, expiresAt };
}

export const sessionUser = (db: Db, token: string, now = Date.now()) =>
  db
    .prepare(
      `SELECT ${publicFields} FROM sessions JOIN users ON users.id = sessions.user_id
       WHERE sessions.token_hash = ? AND sessions.expires_at > ?`,
    )
    .bind(fingerprint(token), now)
    .first<User>();

export const endSession = (db: Db, token: string) =>
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(fingerprint(token)).run();

/** A link the admin sends to a student who forgot the password. A new link cancels the old one. */
export async function createReset(db: Db, userId: number, now = Date.now()) {
  const token = newToken();
  await db.batch([
    db.prepare('DELETE FROM password_resets WHERE user_id = ? OR expires_at < ?').bind(userId, now),
    db
      .prepare('INSERT INTO password_resets (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
      .bind(fingerprint(token), userId, now + resetLength),
  ]);
  return token;
}

/** Changes the password once per link and signs the student out everywhere. */
export async function useReset(db: Db, token: string, password: string, now = Date.now()) {
  const hash = await hashPassword(password);
  const row = await db
    .prepare('DELETE FROM password_resets WHERE token_hash = ? AND expires_at > ? RETURNING user_id')
    .bind(fingerprint(token), now)
    .first<{ user_id: number }>();
  if (!row) return false;
  await db.batch([
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').bind(hash, row.user_id),
    db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(row.user_id),
  ]);
  return true;
}
