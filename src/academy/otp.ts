/** One-time codes for the admin login, made by an authenticator app (RFC 6238). */
import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from 'node:crypto';
import { fingerprint, forgetTries, newToken, sameText, tooManyTries } from './auth.ts';
import type { Db, Queries, User } from './types.ts';

const MINUTE = 60_000;
export const stepLength = { code: 5 * MINUTE, connect: 15 * MINUTE };
const period = 30_000;
const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32(bytes: Buffer) {
  const bits = [...bytes].map((byte) => byte.toString(2).padStart(8, '0')).join('');
  return (bits.match(/.{1,5}/g) ?? []).map((part) => letters[parseInt(part.padEnd(5, '0'), 2)]).join('');
}

export function codeAt(secret: Buffer, step: number) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const hash = createHmac('sha1', secret).update(counter).digest();
  const offset = hash.at(-1)! & 15;
  return String((hash.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

/** The time step a code belongs to. One step early or late is accepted, because clocks differ a little. */
function stepOf(secret: Buffer, code: string, now: number) {
  const current = Math.floor(now / period);
  return [current, current - 1, current + 1].find((step) => sameText(codeAt(secret, step), code)) ?? null;
}

/** Turns the kept text into a key, or null when it is missing or too short to be safe. */
export const otpKey = (text: string | undefined) =>
  text && text.length >= 32 ? Buffer.from(hkdfSync('sha256', text, '', 'routivra admin otp', 32)) : null;

/** The owner, such as an account number, is sealed in. A secret copied to another owner does not open. */
export function seal(key: Buffer, owner: number | string, secret: Buffer) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv).setAAD(Buffer.from(String(owner)));
  return Buffer.concat([iv, cipher.update(secret), cipher.final(), cipher.getAuthTag()]).toString('base64');
}
export function unseal(key: Buffer, owner: number | string, sealed: string) {
  const data = Buffer.from(sealed, 'base64');
  const cipher = createDecipheriv('aes-256-gcm', key, data.subarray(0, 12), { authTagLength: 16 })
    .setAAD(Buffer.from(String(owner)))
    .setAuthTag(data.subarray(-16));
  try {
    return Buffer.concat([cipher.update(data.subarray(12, -16)), cipher.final()]);
  } catch {
    return null; // The key was changed.
  }
}

export const otpState = async (db: Db, userId: number) => {
  const row = await db
    .prepare('SELECT created_at, (SELECT count(*) FROM backup_codes WHERE user_id = admin_otp.user_id) AS backups FROM admin_otp WHERE user_id = ?')
    .bind(userId)
    .first<{ created_at: number; backups: number }>();
  return row && { connectedAt: row.created_at, backups: Number(row.backups) };
};

/** False when the connected phone belongs to a key that is gone. Then only a backup code works. */
export async function canCheckApp(db: Db, key: Buffer | null, userId: number) {
  const row = await db.prepare('SELECT secret FROM admin_otp WHERE user_id = ?').bind(userId).first<{ secret: string }>();
  return key !== null && row !== null && unseal(key, userId, row.secret) !== null;
}

/** Remembers for a few minutes that the password was right. With `connect`, a new phone gets a new secret. */
export async function startStep(db: Db, userId: number, connect: Buffer | null, now = Date.now()) {
  const token = newToken();
  const expiresAt = now + stepLength[connect ? 'connect' : 'code'];
  await db.prepare('DELETE FROM login_steps WHERE expires_at < ?').bind(now).run();
  await db
    .prepare('INSERT INTO login_steps (token_hash, user_id, secret, expires_at) VALUES (?, ?, ?, ?)')
    .bind(fingerprint(token), userId, connect && seal(connect, userId, randomBytes(20)), expiresAt)
    .run();
  return { token, expiresAt };
}

/** What an admin still has to do after the password. Null means nothing: codes are not switched on yet. */
export async function nextStep(db: Db, user: User, key: Buffer | null, now = Date.now()) {
  if (await otpState(db, user.id)) return startStep(db, user.id, null, now);
  return key && startStep(db, user.id, key, now);
}

export type Step = { user: User; secret: string | null };
export async function findStep(db: Db, token: string, now = Date.now()): Promise<Step | null> {
  const row = await db
    .prepare(
      `SELECT users.id, users.email, users.name, users.phone, users.role, login_steps.secret
       FROM login_steps JOIN users ON users.id = login_steps.user_id
       WHERE token_hash = ? AND expires_at > ? AND users.role = 'admin'`,
    )
    .bind(fingerprint(token), now)
    .first<User & { secret: string | null }>();
  if (!row) return null;
  const { secret, ...user } = row;
  return { user, secret };
}
export const endStep = (db: Db, token: string) =>
  db.prepare('DELETE FROM login_steps WHERE token_hash = ?').bind(fingerprint(token)).run();

const tidy = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, '');
const tries = (userId: number) => `admin code ${userId}`;
const slow = (db: Db, userId: number, now: number) => tooManyTries(db, tries(userId), 5, now);
/** Only wrong codes count, so a right one starts the count again. */
const right = async (db: Db, userId: number) => {
  await forgetTries(db, tries(userId));
  return true;
};

/** Checks a code from the app, or a backup code. Each works once. */
export async function checkCode(db: Db, key: Buffer | null, userId: number, typed: string, now = Date.now()): Promise<boolean | 'slow'> {
  if (await slow(db, userId, now)) return 'slow';
  const code = tidy(typed);
  if (!/^\d{6}$/.test(code)) {
    const used = await db
      .prepare('DELETE FROM backup_codes WHERE code_hash = ? AND user_id = ?')
      .bind(fingerprint(code), userId)
      .run();
    return used.changes === 1 && right(db, userId);
  }
  const row = await db.prepare('SELECT secret FROM admin_otp WHERE user_id = ?').bind(userId).first<{ secret: string }>();
  const secret = key && row && unseal(key, userId, row.secret);
  const step = secret && stepOf(secret, code, now);
  if (!step) return false;
  // Only one login can move this forward, so a code that someone saw cannot be used again.
  const { changes } = await db
    .prepare('UPDATE admin_otp SET last_step = ? WHERE user_id = ? AND last_step < ?')
    .bind(step, userId, step)
    .run();
  return changes === 1 && right(db, userId);
}

async function addBackups(db: Queries, userId: number) {
  await db.prepare('DELETE FROM backup_codes WHERE user_id = ?').bind(userId).run();
  const codes = Array.from({ length: 10 }, () => base32(randomBytes(10)).replace(/.{4}(?=.)/g, '$&-'));
  for (const code of codes) {
    await db.prepare('INSERT INTO backup_codes (code_hash, user_id) VALUES (?, ?)').bind(fingerprint(tidy(code)), userId).run();
  }
  return codes;
}
export const newBackups = (db: Db, userId: number) => db.transaction((db) => addBackups(db, userId));

/** Connects the phone when its first code is right. Signs the admin out everywhere and returns new backup codes. */
export async function connectPhone(db: Db, key: Buffer, token: string, typed: string, now = Date.now()): Promise<string[] | false | 'slow'> {
  const found = await findStep(db, token, now);
  if (!found?.secret) return false;
  const { id } = found.user;
  if (await slow(db, id, now)) return 'slow';
  const secret = unseal(key, id, found.secret);
  const step = secret && stepOf(secret, tidy(typed), now);
  if (!step) return false;
  const codes = await db.transaction(async (db) => {
    const still = await db.prepare('SELECT 1 AS found FROM login_steps WHERE token_hash = ? FOR UPDATE').bind(fingerprint(token)).first();
    if (!still) return false;
    // Another half-finished login must not be able to replace this phone.
    await db.prepare('DELETE FROM login_steps WHERE user_id = ?').bind(id).run();
    await db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(id).run();
    await db.prepare('DELETE FROM admin_otp WHERE user_id = ?').bind(id).run();
    await db
      .prepare('INSERT INTO admin_otp (user_id, secret, last_step, created_at) VALUES (?, ?, ?, ?)')
      .bind(id, found.secret, step, now)
      .run();
    return addBackups(db, id);
  });
  if (codes) await right(db, id);
  return codes;
}

/** What the QR code says, and the same key for typing by hand. */
export function phoneSetup(key: Buffer, { user, secret }: Step, company: string) {
  const plain = secret && unseal(key, user.id, secret);
  if (!plain) return null;
  const typed = base32(plain);
  const label = encodeURIComponent(`${company}:${user.email}`);
  return { typed, link: `otpauth://totp/${label}?secret=${typed}&issuer=${encodeURIComponent(company)}` };
}
