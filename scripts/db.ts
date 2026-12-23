/** Prepares the database named in cloudflare.config.ts: on this computer (--local) or at Cloudflare. */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const local = process.argv.includes('--local');
const id = readFileSync('cloudflare.config.ts', 'utf8').match(/databaseId = '([0-9a-f-]{36})'/)?.[1];
if (!id) {
  console.error('No database ID found in cloudflare.config.ts.');
  process.exit(1);
}
if (!local && id.startsWith('00000000-')) {
  console.error('cloudflare.config.ts still has the local database ID. Put in the real one first (see README.md).');
  process.exit(1);
}
// On Windows, npx is a script and needs a shell. The ID was checked above.
const { status } = spawnSync(`npx cf d1 migrations apply ${id}${local ? ' --local' : ''}`, {
  shell: true,
  stdio: 'inherit',
});
process.exit(status ?? 1);
