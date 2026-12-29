import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { promisify } from 'node:util';
import { findKey } from './otp-key.ts';
import { otpKey } from './otp.ts';

const root = mkdtempSync(join(tmpdir(), 'routivra-key-'));
after(() => rmSync(root, { recursive: true }));
const given = 'g'.repeat(40);

test('the site makes one private key and keeps it', () => {
  const file = join(root, 'new', 'otp-key');
  const key = findKey(file, undefined);
  assert.equal(key?.length, 32);
  assert.deepEqual(findKey(file, undefined), key);
  assert.deepEqual(findKey(file, given), key, 'a later OTP_KEY changes nothing');
  assert.equal(statSync(file).mode & 0o777, 0o600);
  assert.equal(statSync(join(root, 'new')).mode & 0o777, 0o700);
  assert.deepEqual(readdirSync(join(root, 'new')), ['otp-key']);
});

test('OTP_KEY is used when it was there first, unless it is too short', () => {
  const file = join(root, 'given', 'otp-key');
  assert.deepEqual(findKey(file, given), otpKey(given));
  assert.throws(() => statSync(file));
  assert.ok(findKey(file, 'short'));
  assert.ok(statSync(file));
});

test('a damaged key is not replaced, and a place that cannot be used gives no key', () => {
  const file = join(root, 'damaged');
  writeFileSync(file, 'x');
  assert.equal(findKey(file, given), null);
  assert.equal(readFileSync(file, 'utf8'), 'x');
  assert.equal(findKey(join(file, 'otp-key'), undefined), null);
});

test('copies of the site that start together agree on one key', async () => {
  const file = join(root, 'together', 'otp-key');
  const code = `import { findKey } from ${JSON.stringify(new URL('./otp-key.ts', import.meta.url).href)}; console.log = () => {}; process.stdout.write(findKey(${JSON.stringify(file)}).toString('hex'));`;
  const all = await Promise.all(Array.from({ length: 6 }, () => promisify(execFile)(process.execPath, ['--input-type=module', '-e', code])));
  assert.equal(new Set(all.map(({ stdout }) => stdout)).size, 1);
  assert.equal(all[0]!.stdout.length, 64);
});
