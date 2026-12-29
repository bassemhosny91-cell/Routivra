import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createServer, type Server } from 'node:net';
import { after, test } from 'node:test';
import mysql from 'mysql2/promise';
import { openDatabase } from '../academy/database.ts';
import { otpKey } from '../academy/otp.ts';
import { checkMail, openMail } from './mail.ts';
import { findMailPassword, saveMailPassword } from './mail-password.ts';

const server = process.env.TEST_DATABASE_URL ?? 'mysql://routivra:practice@127.0.0.1:3306';
const files = Object.fromEntries(readdirSync('migrations').map((name) => [name, readFileSync(`migrations/${name}`, 'utf8')]));
const root = await mysql.createConnection(server).catch(() => null);
const servers: Server[] = [];
after(async () => {
  servers.forEach((one) => one.close());
  await root?.end();
});
const key = otpKey('k'.repeat(32))!;

test('the mailbox password is kept encrypted', { skip: root ? false : 'No practice database is running. See README.md.' }, async () => {
  const name = `routivra_mail_${process.pid}`;
  await root!.query(`CREATE DATABASE ${name}`);
  const db = openDatabase(`${server}/${name}`, files);
  try {
    const none = { password: undefined, savedAt: null, unreadable: false };
    assert.deepEqual(await findMailPassword(db, key, undefined), none);
    assert.deepEqual(await findMailPassword(db, key, 'from hostinger'), { ...none, password: 'from hostinger' });
    await saveMailPassword(db, key, 'first', 1);
    await saveMailPassword(db, key, 'sécond', 2);
    assert.deepEqual(await findMailPassword(db, key, 'from hostinger'), { password: 'sécond', savedAt: 2, unreadable: false });
    const rows = await db.prepare('SELECT * FROM mail_password').all<{ sealed: string }>();
    assert.equal(rows.results.length, 1);
    assert.ok(!Buffer.from(rows.results[0]!.sealed, 'base64').includes('sécond'));
    // Without the right key it cannot be read, and the one from Hostinger is used.
    for (const other of [null, otpKey('x'.repeat(32))])
      assert.deepEqual(await findMailPassword(db, other, 'h'), { password: 'h', savedAt: null, unreadable: true });
  } finally {
    await db.close();
    await root!.query(`DROP DATABASE ${name}`);
  }
});

/** A small mail server that gives one answer to every login. */
async function mailServer(answer: string) {
  const one = createServer((socket) => {
    socket.on('error', () => {});
    socket.write('220 test\r\n');
    socket.on('data', (data) => {
      const line = data.toString();
      socket.write(line.startsWith('EHLO') ? '250-test\r\n250 AUTH PLAIN\r\n' : line.startsWith('AUTH') ? `${answer}\r\n` : '250 ok\r\n');
    });
  });
  servers.push(one);
  await new Promise<void>((done) => one.listen(0, '127.0.0.1', done));
  return String((one.address() as { port: number }).port);
}

test('the password is tried on the mail server', async () => {
  const settings = (port: string) => ({ from: 'a@example.com', company: 'C', host: '127.0.0.1', port, password: 'p' });
  assert.equal(await checkMail(settings(await mailServer('235 ok'))), 'ok');
  assert.equal(await checkMail(settings(await mailServer('535 no'))), 'refused');
  assert.equal(await checkMail(settings(await mailServer('454 try later'))), 'unreachable');
  assert.equal(await checkMail(settings('1')), 'unreachable');
  assert.equal(await openMail({ from: 'a@example.com', company: 'C' })({ to: 'b@example.com', subject: 's', text: 't' }), false);
});
