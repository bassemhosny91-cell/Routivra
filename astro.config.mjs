import cloudflare from '@astrojs/cloudflare';
import sitemap from '@astrojs/sitemap';
import { defineConfig } from 'astro/config';
import { site } from './src/config/site.ts';

const { domain } = site;

// Pages are built once as files. The Academy, payment and admin pages opt out
// with `prerender = false`, because they read the database for each visit.
// The sitemap and the sharing image need the domain, so they start once it is set.
export default defineConfig({
  output: 'static',
  site: domain ?? undefined,
  integrations: domain
    ? [sitemap({ filter: (page) => !/\/(admin|pay|academy\/(login|my|register|reset))/.test(page) })]
    : [],
  adapter: cloudflare({ imageService: 'passthrough' }),
  session: false,
  // Files such as services.html are served at /services, without a redirect.
  build: { format: 'file' },
  devToolbar: { enabled: false },
});
