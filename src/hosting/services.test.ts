import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { after, test } from 'node:test';
import mysql from 'mysql2/promise';
import { openDatabase } from '../academy/database.ts';
import { startPrice } from './bills.ts';
import * as hosting from './services.ts';

const server = process.env.TEST_DATABASE_URL ?? 'mysql://routivra:practice@127.0.0.1:3306';
const files = Object.fromEntries(readdirSync('migrations').map((name) => [name, readFileSync(`migrations/${name}`, 'utf8')]));
const root = await mysql.createConnection(server).catch(() => null);
const needsDb = { skip: root ? false : 'No practice database is running. See README.md.' };
const opened: { name: string; close(): Promise<void> }[] = [];
async function newDb() {
  const name = `routivra_test_h${process.pid}_${opened.length}`;
  await root!.query(`CREATE DATABASE ${name}`);
  const db = openDatabase(`${server}/${name}`, files);
  opened.push({ name, close: db.close });
  return db;
}
after(async () => {
  for (const { name, close } of opened) {
    await close();
    await root!.query(`DROP DATABASE ${name}`);
  }
  await root?.end();
});
const form = (values: Record<string, string>) => {
  const made = new FormData();
  for (const [name, value] of Object.entries(values)) made.set(name, value);
  return made;
};
/** The admin form as it is now, with changes. */
const adminForm = (packages: hosting.Package[], changes: Record<string, string>) =>
  form({ ...Object.fromEntries(packages.flatMap(({ id, name, currency }) => [[`${id}.name`, name], [`${id}.currency`, currency], [`${id}.published`, '1']])), on: '1', ...changes });

test('the admin sets numbers, prices and what visitors see', needsDb, async () => {
  const db = await newDb();
  const start = await hosting.offers(db);
  assert.deepEqual(start.on, { web: true, email: true, network: true });
  assert.deepEqual(start.pay, { web: true, email: true, network: true });
  assert.equal(start.packages.length, 14);
  assert.ok(start.packages.every((item) => item.once_price === null && item.month_price === null && item.mailboxes === null));
  const all = await hosting.allPackages(db);
  assert.equal(await hosting.saveService(db, 'email', adminForm(all, { 'email-1.mailboxes': '5', 'email-1.storage_gb': '50', 'email-1.month_price': '12' })), null);
  const one = (await hosting.allPackages(db)).find(({ id }) => id === 'email-1')!;
  assert.deepEqual([one.mailboxes, one.storage_gb, one.month_price, one.once_price], [5, 50, 12, null]);
  // One mistake saves nothing.
  for (const bad of ['0', '-1', '1.5', 'ten', '1e3'])
    assert.equal(await hosting.saveService(db, 'email', adminForm(all, { 'email-1.mailboxes': '9', 'email-2.mailboxes': bad })), 'Email Business');
  assert.equal((await hosting.allPackages(db)).find(({ id }) => id === 'email-1')!.mailboxes, 5);
  const off = adminForm(all, {});
  off.delete('on');
  await hosting.saveService(db, 'web', off);
  const now = await hosting.offers(db);
  assert.deepEqual(now.on, { web: false, email: true, network: true });
  assert.equal(now.pay.web, false);
  assert.ok(now.packages.length === 9 && now.packages.every(({ id }) => !id.startsWith('web-')));
});

const good = { name: 'N', email: 'n@example.com', phone: '+100 000 0000', web: 'web-l2', 'web-security': 'yes', domain: 'have', 'domain-name': 'Example.com' };
const offered = ['web-l2', 'web-security', 'email-1'].map((id) => ({ id, name: id }) as hosting.Package);

test('a request is checked against what is offered now', () => {
  const check = (change: Record<string, string>) => hosting.checkRequest(hosting.readRequest(form({ ...good, ...change })), offered);
  assert.deepEqual(check({}), { problems: [], wanted: 'web-l2, web-security', packages: [offered[0], offered[1]] });
  assert.deepEqual(check({ name: ' ', email: 'x', phone: '1' }).problems, ['name', 'email', 'phone']);
  assert.deepEqual(check({ web: 'web-l3' }).problems, ['wanted']);
  assert.deepEqual(check({ web: '', 'web-security': '' }).problems, ['wanted']);
  assert.deepEqual(check({ 'domain-name': 'not a domain' }).problems, ['domain-name']);
  assert.deepEqual(check({ 'domain-name': '' }).problems, []);
  assert.equal(hosting.readRequest(form({ ...good, name: 'a\r\nBcc: x' })).name, 'a Bcc: x');
});

test('requests are saved, followed and only deleted when closed', needsDb, async () => {
  const db = await newDb();
  const saved = await hosting.addRequest(db, hosting.readRequest(form(good)), 'web-l2');
  assert.deepEqual([hosting.requestCode(saved.id), saved.status, saved.domain_name], ['RQ-1001', 'new', 'example.com']);
  assert.equal(await hosting.deleteRequest(db, saved.id), false);
  assert.equal(await hosting.setRequest(db, saved.id, 'nonsense'), false);
  assert.equal(await hosting.setRequest(db, saved.id, 'closed'), true);
  assert.equal(await hosting.deleteRequest(db, saved.id), true);
  assert.equal((await hosting.allRequests(db)).length, 0);
});

test('an order costs the one-time price and the first month', () => {
  const item = (change: Partial<hosting.Package>) => ({ id: 'web-l1', name: 'L1', currency: 'EGP', once_price: null, month_price: null, covers: '', ...change }) as hosting.Package;
  assert.deepEqual(startPrice([item({ once_price: 5000, month_price: 700, covers: '5 pages' }), item({ name: 'WAF', month_price: 300 })]), {
    currency: 'EGP', amount: 6000, details: 'L1 (5 pages), one time: EGP 5,000\nL1 (5 pages), first month: EGP 700\nWAF, first month: EGP 300',
  });
  assert.equal(startPrice([]), null);
  assert.equal(startPrice([item({ once_price: 1 }), item({})]), null, 'one without a price');
  assert.equal(startPrice([item({ once_price: 1 }), item({ once_price: 1, currency: 'USD' })]), null, 'two currencies');
});
