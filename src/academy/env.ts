/** The database, the video service and the secrets. They come from environment variables, never from the code. */
import { openDatabase } from './database';
import { findKey, keyFile } from './otp-key';
import { openStream } from './stream';
import type { Db } from './types';
import { site } from '../config/site';
import { openMail, type MailSettings, type Send } from '../support/mail';
import { findMailPassword } from '../support/mail-password';

const files = Object.fromEntries(
  Object.entries(
    import.meta.glob<string>('../../migrations/*.sql', { query: '?raw', import: 'default', eager: true }),
  ).map(([path, sql]) => [path.split('/').pop()!, sql]),
);
let db: Db | undefined;
let key: Buffer | null = null;

export const env = {
  get DB() {
    if (!db && !process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set. See README.md.');
    return (db ??= openDatabase(process.env.DATABASE_URL!, files));
  },
  get STREAM() {
    return openStream(process.env.CLOUDFLARE_ACCOUNT_ID, process.env.CLOUDFLARE_STREAM_TOKEN);
  },
  /** The support mailbox, without its password. */
  get MAIL_SERVER(): MailSettings {
    return { from: site.supportEmail, company: site.companyName, host: process.env.SMTP_HOST, port: process.env.SMTP_PORT };
  },
  get SMTP_PASSWORD() {
    return process.env.SMTP_PASSWORD;
  },
  /** Email from the support mailbox. Without a password nothing is sent, and it says so. The password is read each time, so a new one works at once. */
  get MAIL(): Send {
    return async (mail) => {
      try {
        const { password } = await findMailPassword(env.DB, env.OTP_KEY, env.SMTP_PASSWORD);
        return await openMail({ ...env.MAIL_SERVER, password })(mail);
      } catch (error) {
        console.error('The mailbox password could not be read:', (error as { code?: string }).code ?? 'unknown reason');
        return false;
      }
    };
  },
  /** Encrypts the secrets of the admin login codes. Null when it cannot be kept or read. */
  get OTP_KEY() {
    return (key ??= findKey(keyFile(), process.env.OTP_KEY));
  },
  get ADMIN_SETUP_CODE() {
    return process.env.ADMIN_SETUP_CODE;
  },
};
