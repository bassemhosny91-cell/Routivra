/** Keeps the XPay address and keys. Only the admin console sets them. */
import { seal, unseal } from '../academy/otp.ts';
import type { Db, User } from '../academy/types.ts';
import type { Gateway } from './xpay.ts';

const owner = 'xpay';
export interface XpaySettings extends Gateway {
  webhookSecret: string;
  enabled: boolean;
  savedAt: number;
}

export async function saveXpay(db: Db, key: Buffer, { apiUrl, key: secret, webhookSecret, live }: Omit<XpaySettings, 'enabled' | 'savedAt'>, now = Date.now()) {
  await db
    .prepare('REPLACE INTO xpay_settings (id, api_url, sealed, live, enabled, saved_at) VALUES (1, ?, ?, ?, 1, ?)')
    .bind(apiUrl, seal(key, owner, Buffer.from(JSON.stringify([secret, webhookSecret]))), live ? 1 : 0, now)
    .run();
}

/** Null when nothing is saved, 'unreadable' when the site's key was changed since. */
export async function findXpay(db: Db, key: Buffer | null): Promise<XpaySettings | null | 'unreadable'> {
  const row = await db
    .prepare('SELECT * FROM xpay_settings WHERE id = 1')
    .first<{ api_url: string; sealed: string; live: number; enabled: number; saved_at: number }>();
  if (!row) return null;
  const opened = key && unseal(key, owner, row.sealed)?.toString();
  if (!opened) return 'unreadable';
  const [secret, webhookSecret] = JSON.parse(opened) as [string, string];
  return { apiUrl: row.api_url, key: secret, webhookSecret, live: row.live === 1, enabled: row.enabled === 1, savedAt: row.saved_at };
}

/** For payments that were already started. They still count after online payment is switched off. */
export async function savedXpay(db: Db, key: Buffer | null) {
  const settings = await findXpay(db, key);
  return settings === 'unreadable' ? null : settings;
}

export const switchXpay = (db: Db, on: boolean) =>
  db.prepare('UPDATE xpay_settings SET enabled = ? WHERE id = 1').bind(on ? 1 : 0).run();

/** What this visitor may pay with. A test card costs nothing, so test keys work for the admin only. */
export async function payOnline(db: Db, key: Buffer | null, user: Pick<User, 'role'> | null) {
  const settings = await savedXpay(db, key);
  return settings?.enabled && (settings.live || user?.role === 'admin') ? settings : null;
}
