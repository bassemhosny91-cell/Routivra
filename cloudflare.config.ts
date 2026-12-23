import { readFileSync } from 'node:fs';
import { bindings, defineConfig } from 'cf/config';

/**
 * The database's ID. This one works only on your own computer. Replace it with
 * the real ID when the database is created at Cloudflare (see README.md).
 */
const databaseId = '00000000-0000-4000-8000-000000000001';

/**
 * The domain comes from src/config/site.ts. It is read as text, because importing
 * that file here stops `npm run dev` from loading it for the pages.
 */
const domain = readFileSync('src/config/site.ts', 'utf8').match(/^  domain: '([^']+)'/m)?.[1];

/** What the site uses at Cloudflare. No account is connected yet. */
export default defineConfig({
  worker: {
    name: 'routivra-website',
    compatibilityDate: '2026-12-01',
    compatibilityFlags: ['nodejs_compat'],
    // The site's own address once it is set, and a free workers.dev address until then.
    domains: domain ? [new URL(domain).host] : [],
    workersDev: domain === undefined,
    previewUrls: false,
    env: {
      /** Accounts, courses, bookings and settings. */
      DB: bindings.d1({ name: 'routivra-academy', id: databaseId }),
      /** Paid lessons. */
      STREAM: bindings.stream(),
      /** Needed once, to create the admin account. The value is never kept here. */
      ADMIN_SETUP_CODE: bindings.secret(),
    },
  },
});
