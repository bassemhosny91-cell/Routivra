import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { after, test } from 'node:test';
import mysql from 'mysql2/promise';
import * as auth from './auth.ts';
import { openDatabase } from './database.ts';
import * as otp from './otp.ts';

const server = process.env.TEST_DATABASE_URL ?? 'mysql://routivra:practice@127.0.0.1:3306';
const files = Object.fromEntries(readdirSync('migrations').map((name) => [name, readFileSync(`migrations/${name}`, 'utf8')]));
const root = await mysql.createConnection(server).catch(() => null);
const needsDb = { skip: root ? false : 'No practice database is running. See README.md.' };
const opened: { name: string; close(): Promise<void> }[] = [];
after(async () => {
  for (const { name, close } of opened) {
    await close();
    await root!.query(`DROP DATABASE ${name}`);
  }
  await root?.end();
});
async function newAdmin() {
  const name = `routivra_otp_${process.pid}_${opened.length}`;
  await root!.query(`CREATE DATABASE ${name}`);
  const db = openDatabase(`${server}/${name}`, files);
  opened.push({ name, close: db.close });
  const user = (await auth.createFirstAdmin(db, { email: 'a@example.com', name: 'A', password: 'a long password' }))!;
  return { db, user };
}
const key = otp.otpKey('k'.repeat(32))!;
const start = 1_800_000_000_000;
const minutes = (count: number) => start + count * 60_000;
type Admin = Awaited<ReturnType<typeof newAdmin>>;

/** The code a phone shows. */
async function shown({ db, user }: Admin, now: number, token?: string) {
  const row = token
    ? await otp.findStep(db, token, now)
    : await db.prepare('SELECT secret FROM admin_otp').first<{ secret: string }>();
  return otp.codeAt(otp.unseal(key, user.id, row!.secret!)!, Math.floor(now / 30_000));
}
async function connected() {
  const admin = await newAdmin();
  const { token } = (await otp.nextStep(admin.db, admin.user, key, start))!;
  const codes = await otp.connectPhone(admin.db, key, token, await shown(admin, start, token), start);
  assert.ok(Array.isArray(codes));
  return { ...admin, codes };
}

test('codes match the published examples of RFC 6238', () => {
  const secret = Buffer.from('12345678901234567890');
  for (const [seconds, code] of [[59, '287082'], [1111111109, '081804'], [1234567890, '005924'], [20000000000, '353130']] as const)
    assert.equal(otp.codeAt(secret, Math.floor(seconds / 30)), code);
  assert.equal(otp.base32(Buffer.from('foobar')), 'MZXW6YTBOI');
});

test('a sealed secret opens only with its key and account', () => {
  const sealed = otp.seal(key, 1, Buffer.from('secret'));
  assert.equal(otp.unseal(key, 1, sealed)?.toString(), 'secret');
  assert.equal(otp.unseal(key, 2, sealed), null);
  assert.equal(otp.unseal(otp.otpKey('x'.repeat(32))!, 1, sealed), null);
  assert.equal(otp.otpKey('too short'), null);
  assert.equal(otp.otpKey(undefined), null);
});

test('without a key and a phone there is no second step yet', needsDb, async () => {
  const { db, user } = await newAdmin();
  assert.equal(await otp.nextStep(db, user, null, start), null);
});

test('connecting a phone needs its code and signs out older logins', needsDb, async () => {
  const admin = await newAdmin();
  const { db, user } = admin;
  const old = await auth.startSession(db, user, start);
  const { token } = (await otp.nextStep(db, user, key, start))!;
  const second = (await otp.nextStep(db, user, key, start))!;
  assert.equal(await otp.connectPhone(db, key, token, '000000', start), false);
  assert.equal(await otp.otpState(db, user.id), null);
  const code = await shown(admin, start, token);
  const secondCode = await shown(admin, start, second.token);
  const codes = await otp.connectPhone(db, key, token, code, start);
  assert.ok(Array.isArray(codes) && new Set(codes).size === 10);
  assert.equal(await auth.sessionUser(db, old.token, start), null);
  // Someone else who was half way through connecting cannot take over.
  assert.equal(await otp.connectPhone(db, key, second.token, secondCode, start), false);
  // From now on the step asks for a code, even when the key is missing.
  const step = (await otp.nextStep(db, user, null, start))!;
  assert.equal((await otp.findStep(db, step.token, start))?.secret, null);
  assert.equal(await otp.findStep(db, step.token, start + otp.stepLength.code + 1), null);
});

test('a code works once, for a short time', needsDb, async () => {
  const admin = await connected();
  const { db, user } = admin;
  assert.equal(await otp.checkCode(db, key, user.id, await shown(admin, start), start), false, 'used to connect');
  const code = await shown(admin, minutes(20));
  assert.equal(await otp.checkCode(db, key, user.id, code, minutes(22)), false, 'too old');
  const both = await Promise.all([1, 2].map(() => otp.checkCode(db, key, user.id, code, minutes(20))));
  assert.deepEqual(both.sort(), [false, true]);
  assert.equal(await otp.checkCode(db, null, user.id, await shown(admin, minutes(23)), minutes(23)), false, 'no key');
  assert.equal(await otp.canCheckApp(db, key, user.id), true);
  assert.equal(await otp.canCheckApp(db, null, user.id), false);
  assert.equal(await otp.canCheckApp(db, otp.otpKey('x'.repeat(32)), user.id), false);
});

test('five wrong codes stop even the right one for 15 minutes', needsDb, async () => {
  const admin = await connected();
  const { db, user } = admin;
  for (let i = 0; i < 5; i++) assert.equal(await otp.checkCode(db, key, user.id, 'wrong', minutes(30)), false);
  assert.equal(await otp.checkCode(db, key, user.id, await shown(admin, minutes(30)), minutes(30)), 'slow');
  assert.equal(await otp.checkCode(db, key, user.id, admin.codes[0]!, minutes(30)), 'slow');
  assert.equal(await otp.checkCode(db, key, user.id, await shown(admin, minutes(46)), minutes(46)), true);
});

test('right codes do not count as tries', needsDb, async () => {
  const { db, user, codes } = await connected();
  for (const code of codes.slice(0, 8)) assert.equal(await otp.checkCode(db, key, user.id, code, minutes(20)), true);
  for (let i = 0; i < 5; i++) assert.equal(await otp.checkCode(db, key, user.id, 'wrong', minutes(20)), false);
  assert.equal(await otp.checkCode(db, key, user.id, codes[8]!, minutes(20)), 'slow');
});

test('a backup code works once, without the key, and new ones replace the old', needsDb, async () => {
  const { db, user, codes } = await connected();
  assert.equal(await otp.checkCode(db, null, user.id, codes[0]!.toLowerCase().replaceAll('-', ' '), minutes(20)), true);
  assert.equal(await otp.checkCode(db, key, user.id, codes[0]!, minutes(20)), false);
  assert.equal((await otp.otpState(db, user.id))?.backups, 9);
  const fresh = await otp.newBackups(db, user.id);
  assert.equal(await otp.checkCode(db, key, user.id, codes[1]!, minutes(20)), false);
  assert.equal(await otp.checkCode(db, key, user.id, fresh[1]!, minutes(20)), true);
});

test('the reset in the README lets the admin connect a new phone', needsDb, async () => {
  const { db, user } = await connected();
  await db.prepare('DELETE FROM admin_otp').run();
  assert.equal(await otp.otpState(db, user.id), null);
  const { token } = (await otp.nextStep(db, user, key, start))!;
  assert.ok((await otp.findStep(db, token, start))?.secret);
});
