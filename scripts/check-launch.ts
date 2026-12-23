/** Says whether the site is ready to go public. Run it with: npm run check:launch */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { site } from '../src/config/site.ts';

const worker = '.cloudflare/output/v1/workers/default';
const assets = join(worker, 'assets');
const files = (folder: string) =>
  readdirSync(folder, { recursive: true, encoding: 'utf8' }).map((name) => join(folder, name));
const problems: string[] = [];

// 1. Facts that are still open. The academy can open with a waiting list, so its facts are only listed.
const optional = ['academy.', 'phone', 'instagram', 'facebook'];
const missing = (value: unknown, name: string): string[] =>
  value === null
    ? [name]
    : typeof value === 'object'
      ? Object.entries(value as object).flatMap(([key, inner]) => missing(inner, name ? `${name}.${key}` : key))
      : [];
const open = missing(site, '');
const isOptional = (name: string) => optional.some((start) => name.startsWith(start));
for (const name of open.filter((name) => !isOptional(name))) problems.push(`Not confirmed in src/config/site.ts: ${name}`);

// 2. The database made for this computer only.
if (readFileSync('cloudflare.config.ts', 'utf8').includes('00000000-0000-4000-8000-000000000001'))
  problems.push('cloudflare.config.ts still has the local database ID');

// 3. Reminders left in the built site.
const built = files(worker).filter((name) => /\.(html|mjs|js|xml)$/.test(name));
for (const name of built)
  for (const marker of ['[TO CONFIRM', '[YOUR'])
    if (readFileSync(name, 'utf8').includes(marker)) problems.push(`${marker} is still in ${name}`);

// 4. Links between pages. Pages made on demand are recognised by their source file.
const onDemand = files('src/pages')
  .filter((name) => /\.(astro|ts)$/.test(name))
  .map((name) => name.slice('src/pages'.length).replace(/\\/g, '/').replace(/\.(astro|ts)$/, '').replace(/\/index$/, '') || '/')
  .map((route) => new RegExp(`^${route.replace(/\[\w+\]/g, '[^/]+')}$`));
const page = (path: string) => join(assets, path === '/' ? 'index.html' : `${path}.html`);
const links = new Map<string, string>();
for (const name of files('src').concat(built).filter((name) => /\.(html|astro|json)$/.test(name)))
  for (const [, href] of readFileSync(name, 'utf8').matchAll(/href"?[=:]\s*"(\/[^"]*|#[^"]+)"/g))
    if (href!.startsWith('/') || name.endsWith('.html')) links.set(`${name} ${href}`, href!);
for (const [where, href] of links) {
  const name = where.slice(0, -href.length - 1);
  const [path, id] = href.split('#') as [string, string?];
  const clean = path.split('?')[0]!.replace(/(.)\/$/, '$1');
  const target = clean ? page(clean) : name;
  const file = existsSync(target) ? target : join(assets, clean);
  if (clean && !existsSync(file) && !onDemand.some((route) => route.test(clean))) problems.push(`Broken link ${href} in ${name}`);
  else if (id && file.endsWith('.html') && existsSync(file) && !readFileSync(file, 'utf8').includes(`id="${id}"`))
    problems.push(`Link ${href} in ${name} points to a missing part of the page`);
}

const later = open.filter(isOptional);
if (later.length) console.log(`Still open, but not blocking:\n${later.map((name) => `  - ${name}`).join('\n')}\n`);
console.log('Reminder: every page is hidden from search engines until Bassem asks to remove that setting.\n');
if (problems.length) {
  console.error(`Not ready. ${problems.length} things to fix:\n${problems.map((one) => `  - ${one}`).join('\n')}`);
  process.exit(1);
}
console.log('Ready to launch.');
