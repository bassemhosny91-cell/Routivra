/** Accounts, passwords and sign-in sessions. */
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { isDuplicate } from './database.ts';
import type { Db, Queries, User } from './types.ts';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
export const sessionLength = { student: 30 * 24 * HOUR, admin: 12 * HOUR };
export const resetLength = 24 * HOUR;
export const passwordLimits = { min: 10, max: 200 };

// OWASP's scrypt setting for 16 MB of memory.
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
export const newToken = () => randomBytes(32).toString('base64url');

export const sameText = (a: string, b: string) =>
  timingSafeEqual(Buffer.from(fingerprint(a)), Buffer.from(fingerprint(b)));

/** Counts a try, and says whether there were too many in the last 15 minutes. */
export async function tooManyTries(db: Db, key: string, limit: number, now = Date.now()) {
  const hashed = fingerprint(key);
  await db.prepare('DELETE FROM attempts WHERE tried_at < ?').bind(now - HOUR).run();
  await db.prepare('INSERT INTO attempts (name, tried_at) VALUES (?, ?)').bind(hashed, now).run();
  const row = await db
    .prepare('SELECT count(*) AS tries FROM attempts WHERE name = ? AND tried_at > ?')
    .bind(hashed, now - 15 * MINUTE)
    .first<{ tries: number }>();
  return (row?.tries ?? 0) > limit;
}

export const forgetTries = (db: Db, key: string) =>
  db.prepare('DELETE FROM attempts WHERE name = ?').bind(fingerprint(key)).run();

const publicFields = 'users.id, users.email, users.name, users.phone, users.role';

export const cleanEmail = (email: string) => email.trim().toLowerCase();

/** Returns null when the email already has an account. */
export async function createStudent(
  db: Queries,
  { email, name, phone, password }: { email: string; name: string; phone: string; password: string },
  now = Date.now(),
): Promise<User | null> {
  const values = [cleanEmail(email), name, phone] as const;
  try {
    const { id } = await db
      .prepare('INSERT INTO users (email, name, phone, password_hash, created_at) VALUES (?, ?, ?, ?, ?)')
      .bind(...values, await hashPassword(password), now)
      .run();
    return { id, email: values[0], name, phone, role: 'student' };
  } catch (error) {
    if (isDuplicate(error)) return null;
    throw error;
  }
}

/** Works once: only while there is no admin. */
export async function createFirstAdmin(
  db: Db,
  { email, name, password }: { email: string; name: string; password: string },
  now = Date.now(),
): Promise<User | null> {
  const address = cleanEmail(email);
  const hash = await hashPassword(password);
  try {
    return await db.transaction(async (db) => {
      // This row can be added once, so two people cannot both become the first admin.
      await db.prepare("INSERT INTO settings (name, value) VALUES ('admin_created', '1')").run();
      const { id } = await db
        .prepare("INSERT INTO users (email, name, phone, password_hash, role, created_at) VALUES (?, ?, '', ?, 'admin', ?)")
        .bind(address, name, hash, now)
        .run();
      return { id, email: address, name, phone: '', role: 'admin' as const };
    });
  } catch (error) {
    if (isDuplicate(error)) return null;
    throw error;
  }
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

/** One login try, with the limits that slow down password guessing. */
export async function signIn(db: Db, address: string, email: string, password: string): Promise<User | 'slow' | null> {
  const tries = await Promise.all([
    tooManyTries(db, `login ${address} ${cleanEmail(email)}`, 8),
    tooManyTries(db, `login ${address}`, 40),
    // Visitors can fake their address, so each account also has a limit of its own.
    tooManyTries(db, `login to ${cleanEmail(email)}`, 60),
  ]);
  return tries.includes(true) ? 'slow' : checkLogin(db, email, password);
}

export async function startSession(db: Db, user: User, now = Date.now()) {
  const token = newToken();
  const expiresAt = now + sessionLength[user.role];
  await db.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(now).run();
  await db
    .prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
    .bind(fingerprint(token), user.id, expiresAt)
    .run();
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
  await db.transaction(async (db) => {
    await db.prepare('DELETE FROM password_resets WHERE user_id = ? OR expires_at < ?').bind(userId, now).run();
    await db
      .prepare('INSERT INTO password_resets (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
      .bind(fingerprint(token), userId, now + resetLength)
      .run();
  });
  return token;
}

/** Changes the password once per link and signs the student out everywhere. */
export async function useReset(db: Db, token: string, password: string, now = Date.now()) {
  const hash = await hashPassword(password);
  return db.transaction(async (db) => {
    const row = await db
      .prepare('SELECT user_id FROM password_resets WHERE token_hash = ? AND expires_at > ? FOR UPDATE')
      .bind(fingerprint(token), now)
      .first<{ user_id: number }>();
    if (!row) return false;
    await db.prepare('DELETE FROM password_resets WHERE token_hash = ?').bind(fingerprint(token)).run();
    await db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').bind(hash, row.user_id).run();
    await db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(row.user_id).run();
    return true;
  });
}
