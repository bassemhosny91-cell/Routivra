import node from '@astrojs/node';
import sitemap from '@astrojs/sitemap';
import { defineConfig, passthroughImageService } from 'astro/config';
import { site } from './src/config/site.ts';

const { domain } = site;

// Pages are built once as files. The Academy, payment and admin pages opt out
// with `prerender = false`, because they read the database for each visit.
// The sitemap and the sharing image need the domain, so they start once it is set.
export default defineConfig({
  output: 'static',
  site: domain ?? undefined,
  integrations: domain
    ? [sitemap({ filter: (page) => !/\/(admin|pay|support|academy\/(login|my|register|reset))/.test(page) })]
    : [],
  // Support tickets may carry log files. server.mjs keeps every other form to 1 MB.
  // Pages are sent whole, so a page that fails says so instead of stopping halfway.
  adapter: node({ mode: 'standalone', bodySizeLimit: 12 * 1024 * 1024, experimentalDisableStreaming: true }),
  image: { service: passthroughImageService() },
  session: false,
  // Behind Hostinger's proxy, these are the only names the site answers to as itself.
  security: {
    allowedDomains: [
      { hostname: 'localhost' },
      ...(domain ? [new URL(domain).host, `www.${new URL(domain).host}`].map((hostname) => ({ hostname, protocol: 'https' })) : []),
    ],
  },
  // Files such as services.html are served at /services, without a redirect.
  build: { format: 'file' },
  devToolbar: { enabled: false },
});
