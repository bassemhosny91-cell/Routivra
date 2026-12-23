/** The database, the video service and the secrets. They come from environment variables, never from the code. */
import { openDatabase } from './database';
import { openStream } from './stream';
import type { Db } from './types';

const files = Object.fromEntries(
  Object.entries(
    import.meta.glob<string>('../../migrations/*.sql', { query: '?raw', import: 'default', eager: true }),
  ).map(([path, sql]) => [path.split('/').pop()!, sql]),
);
let db: Db | undefined;

export const env = {
  get DB() {
    if (!db && !process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set. See README.md.');
    return (db ??= openDatabase(process.env.DATABASE_URL!, files));
  },
  get STREAM() {
    return openStream(process.env.CLOUDFLARE_ACCOUNT_ID, process.env.CLOUDFLARE_STREAM_TOKEN);
  },
  get ADMIN_SETUP_CODE() {
    return process.env.ADMIN_SETUP_CODE;
  },
};
