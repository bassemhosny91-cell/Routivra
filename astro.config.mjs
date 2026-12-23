import { defineConfig } from 'astro/config';

// Static output is Astro's default. `site` is added once the domain is confirmed.
export default defineConfig({
  output: 'static',
  devToolbar: { enabled: false },
});
