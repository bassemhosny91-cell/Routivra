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
  // Tells AI tools where the short guide to the site is.
  if (request.url === '/') response.setHeader('Link', '</llms.txt>; rel="describedby"; type="text/plain"');
  const host = request.headers.host ?? '';
  if (host === 'www.routivra.org') {
    // One address for the site, so a login works everywhere on it.
    response.writeHead(301, { Location: `https://routivra.org/${(request.url ?? '').replace(/^\/+/, '')}` }).end();
    return;
  }
  // Only support tickets carry files.
  if (Number(request.headers['content-length'] ?? 0) > 1024 * 1024 && !/^\/(support|admin\/tickets)\//.test(request.url ?? '')) {
    response.writeHead(413, { Connection: 'close' }).end();
    return;
  }
  if (!/^(localhost|127\.0\.0\.1)(:|$)/.test(host)) {
    // Hostinger receives the visitor over HTTPS and passes the request on without it.
    request.headers['x-forwarded-proto'] ??= 'https';
    // Visitors can fake the start of X-Forwarded-For. Hostinger writes the real address in X-Real-IP
    // and at the end of X-Forwarded-For. The login limits depend on it.
    const forwarded = String(request.headers['x-forwarded-for'] ?? '').split(',').at(-1)?.trim();
    request.headers['x-forwarded-for'] = String(request.headers['x-real-ip'] ?? '') || forwarded || request.socket.remoteAddress;
  }
  handler(request, response);
}).listen(Number(process.env.PORT ?? 4321), process.env.HOST ?? '0.0.0.0', () => console.log('The site is running.'));
