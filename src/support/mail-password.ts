/** Keeps the password of the support mailbox. The admin console sets it. SMTP_PASSWORD in Hostinger works too. */
import { seal, unseal } from '../academy/otp.ts';
import type { Db } from '../academy/types.ts';

const owner = 'support mailbox';

export async function saveMailPassword(db: Db, key: Buffer, password: string, now = Date.now()) {
  await db
    .prepare('INSERT INTO mail_password (id, sealed, saved_at) VALUES (1, ?, ?) ON DUPLICATE KEY UPDATE sealed = VALUES(sealed), saved_at = VALUES(saved_at)')
    .bind(seal(key, owner, Buffer.from(password)), now)
    .run();
}

/** The saved password comes first, because the mail server accepted it. `unreadable` means the site's key was changed since. */
export async function findMailPassword(db: Db, key: Buffer | null, fromHostinger: string | undefined) {
  const row = await db.prepare('SELECT sealed, saved_at FROM mail_password WHERE id = 1').first<{ sealed: string; saved_at: number }>();
  const saved = row && key && unseal(key, owner, row.sealed)?.toString();
  if (saved) return { password: saved, savedAt: row.saved_at, unreadable: false };
  return { password: fromHostinger || undefined, savedAt: null, unreadable: row !== null };
}
