/** Starts the built site. Hostinger runs this file; on your computer use `npm run preview`. */
import { createServer } from 'node:http';

process.env.ASTRO_NODE_AUTOSTART = 'disabled';
const { handler } = await import('./dist/server/entry.mjs');

const headers = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Content-Security-Policy': "frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
};

createServer((request, response) => {
  for (const [name, value] of Object.entries(headers)) response.setHeader(name, value);
  // Hostinger receives the visitor over HTTPS and passes the request on without it.
  if (!/^(localhost|127\.0\.0\.1)(:|$)/.test(request.headers.host ?? '')) request.headers['x-forwarded-proto'] ??= 'https';
  handler(request, response);
}).listen(Number(process.env.PORT ?? 4321), process.env.HOST ?? '0.0.0.0', () => console.log('The site is running.'));
