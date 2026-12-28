/** The database, the video service and the secrets. They come from environment variables, never from the code. */
import { openDatabase } from './database';
import { otpKey } from './otp';
import { openStream } from './stream';
import type { Db } from './types';
import { site } from '../config/site';
import { openMail, type Send } from '../support/mail';

const files = Object.fromEntries(
  Object.entries(
    import.meta.glob<string>('../../migrations/*.sql', { query: '?raw', import: 'default', eager: true }),
  ).map(([path, sql]) => [path.split('/').pop()!, sql]),
);
let db: Db | undefined;
let mail: Send | undefined;

export const env = {
  get DB() {
    if (!db && !process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set. See README.md.');
    return (db ??= openDatabase(process.env.DATABASE_URL!, files));
  },
  get STREAM() {
    return openStream(process.env.CLOUDFLARE_ACCOUNT_ID, process.env.CLOUDFLARE_STREAM_TOKEN);
  },
  /** Email from the support mailbox. Without SMTP_PASSWORD nothing is sent, and it says so. */
  get MAIL() {
    return (mail ??= openMail({
      from: site.supportEmail,
      company: site.companyName,
      host: process.env.SMTP_HOST,
      port: process.env.SMTP_PORT,
      password: process.env.SMTP_PASSWORD,
    }));
  },
  /** Encrypts the secrets of the admin login codes. Null when it is missing or too short. */
  get OTP_KEY() {
    return otpKey(process.env.OTP_KEY);
  },
  get ADMIN_SETUP_CODE() {
    return process.env.ADMIN_SETUP_CODE;
  },
};
