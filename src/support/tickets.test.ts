import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { after, test } from 'node:test';
import mysql from 'mysql2/promise';
import { createFirstAdmin, createStudent } from '../academy/auth.ts';
import { openDatabase } from '../academy/database.ts';
import type { Db } from '../academy/types.ts';
import { clientShouldHear, tellClientUpdate, tellTeamNewTicket } from './notify.ts';
import type { Mail } from './mail.ts';
import * as support from './tickets.ts';

/** Each test gets an empty database of its own on a real MySQL or MariaDB server. */
const server = process.env.TEST_DATABASE_URL ?? 'mysql://routivra:practice@127.0.0.1:3306';
const files = Object.fromEntries(readdirSync('migrations').map((name) => [name, readFileSync(`migrations/${name}`, 'utf8')]));
const root = await mysql.createConnection(server).catch(() => null);
const needsDb = { skip: root ? false : 'No practice database is running. See README.md.' };
const opened: { name: string; close(): Promise<void> }[] = [];
async function newDb() {
  const name = `routivra_test_s${process.pid}_${opened.length}`;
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
const client = async (db: Db, name: string, chosen: support.Package | null) => {
  const user = (await support.createClient(db, { email: `${name}@example.com`, name, phone: '1', password: 'a long password', company: `${name} Ltd` }))!;
  if (chosen) await support.setClient(db, user.id, { network: chosen, status: 'active' });
  return user;
};
const ticket = (priority: string, uploads: support.Upload[] = []) => ({ service: 'network', subject: 'S', body: 'B', priority, files: uploads });
const log = { name: 'a.log', content: Buffer.from([0, 255, 10, 200]) };

test('the package decides which priorities are open', needsDb, async () => {
  const db = await newDb();
  const noc = await client(db, 'noc', 'noc');
  for (const level of ['P1', 'P2', 'P4', '']) assert.equal(await support.openTicket(db, noc.id, ticket(level)), 'refused');
  const first = await support.openTicket(db, noc.id, ticket('P3'));
  assert.ok(typeof first === 'object' && first.id === 1001 && support.ticketCode(first.id) === 'RT-1001');
  for (const name of ['essential', 'professional', 'enterprise'] as const) {
    const user = await client(db, name, name);
    for (const level of ['P1', 'P2', 'P3']) assert.equal(typeof (await support.openTicket(db, user.id, ticket(level))), 'object');
  }
});

test('website and email tickets need that service', needsDb, async () => {
  const db = await newDb();
  const user = await client(db, 'web', null);
  const open = (service: string, priority = 'P1') => support.openTicket(db, user.id, { ...ticket(priority), service });
  // Creation and delivery ends at handover, so it opens no tickets.
  assert.equal(await support.setClient(db, user.id, { web: 'web-build', status: 'active' }), null);
  assert.ok(await support.setClient(db, user.id, { web: 'web-l1', status: 'active' }));
  const made = await open('web');
  assert.ok(typeof made === 'object' && made.package === 'web-l1' && support.ticketService(made.package) === 'web');
  for (const service of ['network', 'email', '', 'nonsense']) assert.equal(await open(service), 'refused');
  // Monitoring only stays at P3, also when the client has email support.
  await support.setClient(db, user.id, { network: 'noc', email: 'email-3', status: 'active' });
  assert.equal(await open('web'), 'refused');
  assert.equal(await open('network'), 'refused');
  assert.equal(typeof (await open('network', 'P3')), 'object');
  assert.equal(typeof (await open('email')), 'object');
  assert.deepEqual(support.clientPackages((await support.clientOf(db, user.id))!).map(({ package: name }) => name), ['noc', 'email-3']);
});

test('nobody opens tickets before approval, while paused, or without a client account', needsDb, async () => {
  const db = await newDb();
  const user = await client(db, 'new', null);
  assert.equal(await support.openTicket(db, user.id, ticket('P3')), 'refused');
  assert.equal(await support.setClient(db, user.id, { network: '', status: 'active' }), null);
  await support.setClient(db, user.id, { network: 'essential', status: 'active' });
  const made = await support.openTicket(db, user.id, ticket('P1'));
  assert.ok(typeof made === 'object');
  await support.setClient(db, user.id, { network: 'essential', status: 'paused' });
  assert.equal(await support.openTicket(db, user.id, ticket('P3')), 'refused');
  assert.equal(await support.reply(db, user, made.id, { body: 'x', files: [] }), 'refused');
  const student = (await createStudent(db, { email: 's@example.com', name: 's', phone: '1', password: 'a long password' }))!;
  assert.equal(await support.openTicket(db, student.id, ticket('P3')), 'refused');
  await support.askForAccess(db, user.id, 'Other name');
  assert.equal((await support.clientOf(db, user.id))?.status, 'paused');
});

test('tickets and files stay between the client and the admin', needsDb, async () => {
  const db = await newDb();
  const [one, two] = [await client(db, 'one', 'essential'), await client(db, 'two', 'essential')];
  const admin = (await createFirstAdmin(db, { email: 'a@example.com', name: 'a', password: 'an admin password' }))!;
  const made = await support.openTicket(db, one.id, ticket('P2', [log]));
  assert.ok(typeof made === 'object');
  const [message] = await support.messagesOf(db, made.id);
  const file = message!.files[0]!;
  assert.deepEqual((await support.fileFor(db, one, file.id))?.content, log.content);
  assert.ok(await support.fileFor(db, admin, file.id));
  assert.equal(await support.fileFor(db, two, file.id), null);
  assert.equal(await support.ticketFor(db, two, made.id), null);
  assert.ok(await support.ticketFor(db, admin, made.id));
  assert.equal(await support.reply(db, two, made.id, { body: 'x', files: [] }), 'refused');
});

test('a reply opens a resolved ticket, but not a closed one', needsDb, async () => {
  const db = await newDb();
  const user = await client(db, 'c', 'essential');
  const admin = (await createFirstAdmin(db, { email: 'a@example.com', name: 'a', password: 'an admin password' }))!;
  const made = await support.openTicket(db, user.id, ticket('P2'));
  assert.ok(typeof made === 'object');
  const set = (status: string, body = '') => support.reply(db, admin, made.id, { body, files: [], status });
  assert.deepEqual(await set('resolved', 'Fixed'), { from: 'open', to: 'resolved' });
  assert.deepEqual(await support.reply(db, user, made.id, { body: 'no', files: [] }), { from: 'resolved', to: 'open' });
  await set('closed');
  assert.equal(await support.reply(db, user, made.id, { body: 'x', files: [] }), 'refused');
  assert.equal(await set('nonsense'), 'refused');
  assert.equal((await support.messagesOf(db, made.id)).length, 3);
});

test('files are checked and get safe names', async () => {
  const read = (...items: [string, number][]) => {
    const form = new FormData();
    for (const [name, size] of items) form.append('files', new File([new Uint8Array(size)], name));
    return support.readFiles(form);
  };
  assert.equal(await read(['a.exe', 1]), 'type');
  assert.equal(await read(['log', 1]), 'type');
  assert.equal(await read(['a.log', 1], ['b.log', 1], ['c.log', 1], ['d.log', 1]), 'tooMany');
  assert.equal(await read(['a.log', support.limits.file + 1]), 'tooLarge');
  assert.equal(await read(['a.log', 4e6], ['b.log', 4e6], ['c.log', 4e6]), 'tooLarge');
  const uploads = await read(['../..\r\n"<b>.LOG', 1]);
  assert.ok(Array.isArray(uploads) && /^[\w. -]+\.LOG$/.test(uploads[0]!.name) && !uploads[0]!.name.startsWith('.'));
  assert.deepEqual(await read(['', 0]), []);
});

test('ticket numbers and phone numbers', () => {
  assert.equal(support.ticketId('RT-1001'), 1001);
  for (const bad of ['1001', 'RT-1', 'RT-1001x', undefined]) assert.equal(support.ticketId(bad), 0);
  assert.equal(support.phoneNumber('+965 1234-5678'), '+96512345678');
  assert.equal(support.phoneNumber(''), '');
  for (const bad of ['12345678', '+0123456789', '+965abc', 'javascript:1']) assert.equal(support.phoneNumber(bad), null);
});

test('the client hears about comments, resolved and closed', async () => {
  assert.ok(clientShouldHear({ from: 'open', to: 'open' }, 'hello'));
  assert.ok(clientShouldHear({ from: 'open', to: 'resolved' }, ''));
  assert.ok(clientShouldHear({ from: 'resolved', to: 'closed' }, ''));
  assert.ok(!clientShouldHear({ from: 'open', to: 'working' }, ''));
  assert.ok(!clientShouldHear({ from: 'closed', to: 'closed' }, ''));
  const sent: Mail[] = [];
  const from = { send: async (mail: Mail) => Boolean(sent.push(mail)), team: 'team@example.com', company: 'X', origin: 'https://x.example' };
  const person = { name: 'N', email: 'n@example.com', phone: '1' };
  const made = { id: 1001, user_id: 1, subject: 'Link down', priority: 'P1', package: 'essential', status: 'open', team_emailed: 0, created_at: 0, updated_at: 0 } as const;
  await tellClientUpdate(from, made, { from: 'open', to: 'resolved' }, person, 'Cable replaced');
  assert.equal(sent[0]!.to, 'n@example.com');
  assert.match(sent[0]!.subject, /^\[RT-1001\] Your ticket is resolved/);
  assert.match(sent[0]!.text, /Cable replaced/);
  await tellTeamNewTicket(from, made, { user_id: 1, company: 'C', package: 'essential', web: null, email_package: null, status: 'active', created_at: 0 }, person, 'Body', [log]);
  assert.equal(sent[1]!.to, 'team@example.com');
  assert.match(sent[1]!.subject, /P1 C: Link down/);
  assert.equal(sent[1]!.attachments![0]!.filename, 'a.log');
});
