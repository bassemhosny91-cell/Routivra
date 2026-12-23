import { bindings, defineConfig } from 'cf/config';
import { site } from './src/config/site.ts';

/**
 * The database's ID. This one works only on your own computer. Replace it with
 * the real ID when the database is created at Cloudflare (see README.md).
 */
const databaseId = '00000000-0000-4000-8000-000000000001';

/** What the site uses at Cloudflare. No account is connected yet. */
export default defineConfig({
  worker: {
    name: 'routivra-website',
    compatibilityDate: '2026-12-01',
    compatibilityFlags: ['nodejs_compat'],
    // The site's own address once it is set, and a free workers.dev address until then.
    domains: site.domain ? [new URL(site.domain).host] : [],
    workersDev: site.domain === null,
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
