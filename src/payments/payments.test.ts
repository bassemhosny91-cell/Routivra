import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { after, beforeEach, test } from 'node:test';
import mysql from 'mysql2/promise';
import * as admin from '../academy/admin.ts';
import * as auth from '../academy/auth.ts';
import * as courses from '../academy/courses.ts';
import { openDatabase } from '../academy/database.ts';
import { otpKey } from '../academy/otp.ts';
import type { Db, User } from '../academy/types.ts';
import * as card from './card.ts';
import { findXpay, payOnline, savedXpay, saveXpay, switchXpay, type XpaySettings } from './settings.ts';
import { addBill, billById, billByToken, billCode, cancelBill, confirmBill, reportBill } from '../hosting/bills.ts';
import { tellPaidBills } from '../hosting/order.ts';
import { apiUrl, checkAccount, isFromXpay, isPayPage, keyMode, payPages, type Session } from './xpay.ts';

const server = process.env.TEST_DATABASE_URL ?? 'mysql://routivra:practice@127.0.0.1:3306';
const files = Object.fromEntries(readdirSync('migrations').map((name) => [name, readFileSync(`migrations/${name}`, 'utf8')]));
const root = await mysql.createConnection(server).catch(() => null);
const needsDb = { skip: root ? false : 'No practice database is running. See README.md.' };
const opened: { name: string; close(): Promise<void> }[] = [];
async function newDb() {
  const name = `routivra_pay_${process.pid}_${opened.length}`;
  await root!.query(`CREATE DATABASE ${name}`);
  const db = openDatabase(`${server}/${name}`, files);
  opened.push({ name, close: db.close });
  return db;
}
const realFetch = globalThis.fetch;
after(async () => {
  globalThis.fetch = realFetch;
  for (const { name, close } of opened) {
    await close();
    await root!.query(`DROP DATABASE ${name}`);
  }
  await root?.end();
});

/** A pretend XPay. It keeps sessions, and gives the same session for the same request key. */
const secret = 'sk_live_pretend_0001';
const sessions = new Map<string, Session>();
const byKey = new Map<string, Session>();
let calls: { path: string; method: string; body: any; headers: Record<string, string> }[] = [];
let next: (() => Response) | null = null;
beforeEach(() => {
  calls = [];
  next = null;
});
globalThis.fetch = async (input, init) => {
  const url = new URL(String(input));
  assert.equal(url.origin, 'https://api.xpay.app');
  const headers = init!.headers as Record<string, string>;
  const body = init!.body ? JSON.parse(String(init!.body)) : undefined;
  calls.push({ path: url.pathname, method: init!.method!, body, headers });
  if (next) return next();
  if (headers.Authorization !== `Bearer ${secret}`) return Response.json({ error: { code: 'invalid_api_key' } }, { status: 401 });
  const [, , , id, action] = url.pathname.split('/');
  if (!id) {
    const same = byKey.get(headers['Idempotency-Key']!);
    if (same) return Response.json(same);
    const made: Session = {
      id: `cs_live_${sessions.size + 1}`, status: 'open', paymentStatus: 'unpaid', currency: body.currency, livemode: true, metadata: body.metadata,
      amountTotal: body.lineItems[0].priceData.unitAmount, url: `https://checkout.xpay.app/c/cs_live_${sessions.size + 1}`, paymentIntent: null,
    };
    sessions.set(made.id, made);
    byKey.set(headers['Idempotency-Key']!, made);
    return Response.json(made);
  }
  const session = sessions.get(id)!;
  if (action === 'expire') {
    if (session.status !== 'open') return Response.json({ error: { code: 'resource_invalid_state' } }, { status: 400 });
    session.status = 'expired';
  }
  return Response.json(session);
};
const pay = (session: Session) => Object.assign(session, { status: 'complete', paymentStatus: 'paid', paymentIntent: { id: 'pi_live_1' } });

const key = otpKey('k'.repeat(32))!;
const form = (values: Record<string, string | number>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(values)) data.set(name, String(value));
  return data;
};
async function shop(seats = 1) {
  const db = await newDb();
  await saveXpay(db, key, { apiUrl: 'https://api.xpay.app', key: secret, webhookSecret: 'whsec_pretend1', live: true }, 1);
  const settings = (await savedXpay(db, key))!;
  const course = (await courses.courseBySlug(db, 'email-authentication-workshop'))!;
  await admin.saveCourse(db, course.id, form({ title: 'T', summary: 'S', type: 'paid', price: 500, published: 'on' }));
  await admin.saveDate(db, course.id, form({ starts_on: '2099-01-10T18:00', mode: 'online', seats, open: 'on' }));
  const [date] = await courses.upcomingDates(db);
  const student = async (name: string) => (await auth.createStudent(db, { email: `${name}@example.com`, name, phone: '1', password: 'a long password' }))!;
  const book = async (user: User, now?: number) => {
    const result = await courses.placeOrder(db, user, course.id, date!.id, now, true);
    assert.ok('code' in result, JSON.stringify(result));
    return result.code;
  };
  return { db, settings, course, student, book };
}
const start = (db: Db, settings: XpaySettings, user: User, code: string, now?: number) => card.startPayment(db, settings, user, code, 'https://routivra.org/back', now);
const idOf = (result: { url: string } | { problem: string }) => {
  assert.ok('url' in result, JSON.stringify(result));
  return result.url.split('/').at(-1)!;
};
const stateOf = async (db: Db, code: string) =>
  (await db.prepare('SELECT status FROM orders WHERE code = ?').bind(code).first<{ status: string }>())!.status;
const rows = async (db: Db) => (await db.prepare('SELECT * FROM card_payments ORDER BY id').all<card.CardPayment>()).results;

test('the API address must be a public HTTPS name', () => {
  assert.equal(apiUrl(' https://api.xpay.app/ '), 'https://api.xpay.app');
  assert.equal(apiUrl('https://api.xpay.app/payment-intents/pi_test_xyz789'), 'https://api.xpay.app');
  assert.equal(apiUrl('https://api.xpay.app/v2/checkout/sessions'), 'https://api.xpay.app/v2');
  for (const bad of ['', 'api.xpay.app', 'http://api.xpay.app', 'https://localhost', 'https://127.0.0.1', 'https://[::1]', 'https://db.internal', 'https://a:b@api.xpay.app', 'https://api.xpay.app:8443'])
    assert.equal(apiUrl(bad), null, bad);
});

test('students are only sent to XPay’s own pages', () => {
  const gateway = { apiUrl: 'https://api.xpay.app' };
  assert.equal(payPages(gateway), 'https://*.xpay.app');
  assert.equal(isPayPage(gateway, 'https://checkout.xpay.app/c/cs_1'), true);
  for (const bad of [null, 'http://checkout.xpay.app/c', 'https://xpay.app.evil.com', 'https://evilxpay.app', 'javascript:alert(1)']) assert.equal(isPayPage(gateway, bad), false, String(bad));
});

test('a key says whether it is for tests', () => {
  assert.equal(keyMode('sk_test_12345678'), 'test');
  assert.equal(keyMode('rk_live_12345678'), 'live');
  for (const bad of ['pk_test_12345678', 'sk_test_', 'sk_other_12345678', '']) assert.equal(keyMode(bad), null, bad);
});

test('only messages signed by XPay in the last 5 minutes count', () => {
  const now = 1_800_000_000_000;
  const sign = (body: string, at: number, by = 's') => `t=${at},v1=${createHmac('sha256', by).update(`${at}.${body}`).digest('hex')}`;
  const at = now / 1000;
  assert.equal(isFromXpay('{}', sign('{}', at), 's', now), true);
  assert.equal(isFromXpay('{ }', sign('{}', at), 's', now), false, 'changed message');
  assert.equal(isFromXpay('{}', sign('{}', at, 'other'), 's', now), false, 'other secret');
  assert.equal(isFromXpay('{}', sign('{}', at - 301), 's', now), false, 'old message');
  for (const bad of [null, '', 'x', 't=,v1=', `t=${at}`, 'v1=ab']) assert.equal(isFromXpay('{}', bad, 's', now), false, String(bad));
});

test('a key is checked with XPay before it is saved', async () => {
  const gateway = { apiUrl: 'https://api.xpay.app', key: secret, live: true };
  const account = (change: object) => () =>
    Response.json({ livemode: true, livePaymentsEnabled: true, supportedCurrencies: [{ code: 'EGP' }], apiKey: { permissions: ['checkout_sessions_write'] }, ...change });
  next = account({});
  assert.equal(await checkAccount(gateway), 'ok');
  next = account({ livemode: false });
  assert.equal(await checkAccount(gateway), 'mode');
  next = account({ livePaymentsEnabled: false });
  assert.equal(await checkAccount(gateway), 'notActivated');
  next = account({ apiKey: { permissions: ['checkout_sessions_read'] } });
  assert.equal(await checkAccount(gateway), 'forbidden');
  next = account({ supportedCurrencies: [{ code: 'USD' }] });
  assert.equal(await checkAccount(gateway), 'noEgp');
  next = () => Response.json({}, { status: 401 });
  assert.equal(await checkAccount(gateway), 'refused');
  next = () => new Response('<html>', { status: 200 });
  assert.equal(await checkAccount(gateway), 'unreachable');
});

test('the keys are kept encrypted, and test keys work for the admin only', needsDb, async () => {
  const db = await newDb();
  assert.equal(await findXpay(db, key), null);
  await saveXpay(db, key, { apiUrl: 'https://api.xpay.app', key: 'sk_test_12345678', webhookSecret: 'whsec_12345678', live: false }, 5);
  const saved = await db.prepare('SELECT * FROM xpay_settings').first<{ sealed: string }>();
  assert.ok(!JSON.stringify(saved).includes('sk_test') && !Buffer.from(saved!.sealed, 'base64').includes('sk_test'));
  assert.deepEqual(await findXpay(db, key), { apiUrl: 'https://api.xpay.app', key: 'sk_test_12345678', webhookSecret: 'whsec_12345678', live: false, enabled: true, savedAt: 5 });
  assert.equal(await findXpay(db, otpKey('x'.repeat(32))), 'unreadable');
  assert.equal(await payOnline(db, key, { role: 'student' }), null);
  assert.equal(await payOnline(db, key, null), null);
  assert.ok(await payOnline(db, key, { role: 'admin' }));
  await switchXpay(db, false);
  assert.equal(await payOnline(db, key, { role: 'admin' }), null);
  assert.ok(await savedXpay(db, key));
});

test('a payment confirms the booking once, and only after XPay says so', needsDb, async () => {
  const { db, settings, course, student, book } = await shop();
  const [mona, omar] = [await student('mona'), await student('omar')];
  const code = await book(mona);
  assert.deepEqual(await start(db, settings, omar, code), { problem: 'closed' }, 'someone else’s booking');
  const id = idOf(await start(db, settings, mona, code));
  const { body, headers } = calls.at(-1)!;
  assert.equal(body.lineItems[0].priceData.unitAmount, 50_000);
  assert.deepEqual(body.feeConfig, { feesPassThrough: false, vatCollectionEnabled: false });
  assert.ok(headers['Idempotency-Key']);
  assert.ok(!JSON.stringify(body).includes('mona'), 'no personal details are sent');
  assert.equal(idOf(await start(db, settings, mona, code)), id, 'the same page again');
  assert.equal(calls.length, 1);

  const [payment] = await rows(db);
  assert.equal(await card.refresh(db, settings, payment!), 'open');
  assert.equal(await stateOf(db, code), 'waiting');
  pay(sessions.get(id)!);
  assert.equal(await card.refresh(db, settings, payment!), 'paid');
  assert.equal(await stateOf(db, code), 'confirmed');
  assert.equal(await courses.ownsCourse(db, mona, course.id), true);

  // The admin takes the access away. A repeated message must not open it again.
  await admin.decideOrder(db, form({ id: payment!.order_id!, decision: 'undo' }));
  assert.equal(await card.settle(db, sessions.get(id)!), 'paid');
  assert.equal(await stateOf(db, code), 'reported');
  assert.deepEqual((await rows(db)).map(({ status, attention, payment_intent }) => [status, attention, payment_intent]), [['paid', '', 'pi_live_1']]);
});

test('a payment that does not fit the booking opens nothing', needsDb, async () => {
  for (const change of [{ amountTotal: 100 }, { currency: 'USD' }, { livemode: false }, { metadata: { order: 'RA-OTHER' } }] as Partial<Session>[]) {
    const { db, settings, student, book } = await shop();
    const mona = await student('mona');
    const code = await book(mona);
    const id = idOf(await start(db, settings, mona, code));
    await card.settle(db, { ...pay({ ...sessions.get(id)! }), ...change });
    assert.equal(await stateOf(db, code), 'waiting', JSON.stringify(change));
    assert.equal((await rows(db))[0]!.attention, 'amount');
    assert.deepEqual(await start(db, settings, mona, code), { problem: 'closed' }, 'no second payment');
  }
});

test('a test payment gives a student nothing', needsDb, async () => {
  const { db, settings, student, book } = await shop();
  const mona = await student('mona');
  const code = await book(mona);
  const id = idOf(await start(db, settings, mona, code));
  await db.prepare('UPDATE card_payments SET live = 0').run();
  await card.settle(db, { ...pay({ ...sessions.get(id)! }), livemode: false });
  assert.equal(await stateOf(db, code), 'waiting');
  assert.equal((await rows(db))[0]!.attention, 'test');
});

test('money for a cancelled or already confirmed booking is shown to the admin', needsDb, async () => {
  for (const [state, note] of [['cancelled', 'closed'], ['confirmed', 'twice']] as const) {
    const { db, settings, student, book } = await shop();
    const mona = await student('mona');
    const code = await book(mona);
    const id = idOf(await start(db, settings, mona, code));
    await db.prepare('UPDATE orders SET status = ?').bind(state).run();
    await card.settle(db, pay(sessions.get(id)!));
    assert.equal(await stateOf(db, code), state);
    const [payment] = await rows(db);
    assert.equal(payment!.attention, note);
    await card.clearAttention(db, payment!.id);
    assert.equal((await rows(db))[0]!.attention, '');
  }
});

test('cancelling closes the payment page, unless it was paid a moment ago', needsDb, async () => {
  const { db, settings, student, book } = await shop(5);
  const [mona, omar] = [await student('mona'), await student('omar')];
  const first = await book(mona);
  const id = idOf(await start(db, settings, mona, first));
  await card.closePages(db, settings, (await rows(db))[0]!.order_id!);
  assert.equal(sessions.get(id)!.status, 'expired');
  assert.equal((await rows(db))[0]!.status, 'ended');
  const second = await book(omar);
  pay(sessions.get(idOf(await start(db, settings, omar, second)))!);
  await card.closePages(db, settings, (await rows(db))[1]!.order_id!);
  assert.equal(await courses.cancelOrder(db, omar, second), false);
  assert.equal(await stateOf(db, second), 'confirmed');
});

test('a payment for later keeps the seat until its number ends', needsDb, async () => {
  const { db, settings, student, book } = await shop();
  const mona = await student('mona');
  const code = await book(mona);
  const id = idOf(await start(db, settings, mona, code));
  const end = Date.now() + 3 * 86_400_000;
  const session = sessions.get(id)!;
  const later: Session = { ...session, status: 'complete', paymentIntent: { id: 'pi_1', nextAction: { displayVoucherDetails: { expiresAt: new Date(end).toISOString() } } } };
  assert.equal(await card.settle(db, later), 'pending');
  assert.equal((await db.prepare('SELECT hold_until FROM orders').first<{ hold_until: number }>())!.hold_until, end);
  assert.deepEqual(await start(db, settings, mona, code), { problem: 'pending' });
  assert.equal(await card.settle(db, later, true), 'ended');
  assert.equal(await card.settle(db, later), 'ended', 'an old message changes nothing');
  assert.notEqual(idOf(await start(db, settings, mona, code)), id, 'a new page');
  // The money can still arrive.
  assert.equal(await card.settle(db, pay(session)), 'paid');
  assert.equal(await stateOf(db, code), 'confirmed');
});

test('messages may arrive in any order', needsDb, async () => {
  const { db, settings, student, book } = await shop();
  const mona = await student('mona');
  const code = await book(mona);
  const session = sessions.get(idOf(await start(db, settings, mona, code)))!;
  const later: Session = { ...session, status: 'complete' };
  const results = await Promise.all([card.settle(db, pay({ ...session })), card.settle(db, pay({ ...session })), card.settle(db, later)]);
  assert.ok(results.includes('paid'));
  assert.equal(await card.settle(db, later), 'paid');
  assert.equal(await card.settle(db, { ...session, status: 'expired' }), 'paid');
  assert.equal(await stateOf(db, code), 'confirmed');
  assert.equal(await card.settle(db, { ...session, id: 'cs_live_elsewhere' }), null);
});

test('pressing the button twice opens one page', needsDb, async () => {
  const { db, settings, student, book } = await shop();
  const mona = await student('mona');
  const code = await book(mona);
  const results = await Promise.all([start(db, settings, mona, code), start(db, settings, mona, code), start(db, settings, mona, code)]);
  assert.equal(new Set(results.map(idOf)).size, 1);
  assert.equal((await rows(db)).length, 1);
});

test('after a lost answer the same page is asked for again', needsDb, async () => {
  const { db, settings, student, book } = await shop();
  const mona = await student('mona');
  const code = await book(mona);
  next = () => Response.json({}, { status: 500 });
  assert.deepEqual(await start(db, settings, mona, code), { problem: 'unreachable' });
  next = null;
  idOf(await start(db, settings, mona, code));
  assert.equal(calls[0]!.headers['Idempotency-Key'], calls[1]!.headers['Idempotency-Key']);
  // A refusal is final, so the next try is a new one.
  const omar = await shop();
  const other = await omar.student('omar');
  const second = await omar.book(other);
  next = () => Response.json({ error: { code: 'parameter_invalid' } }, { status: 400 });
  assert.deepEqual(await start(omar.db, omar.settings, other, second), { problem: 'unreachable' });
  next = null;
  idOf(await start(omar.db, omar.settings, other, second));
  assert.notEqual(calls[2]!.headers['Idempotency-Key'], calls[3]!.headers['Idempotency-Key']);
});

test('a page with another amount or address is not used', needsDb, async () => {
  const { db, settings, student, book } = await shop();
  const mona = await student('mona');
  const code = await book(mona);
  const good = { id: 'cs_live_x', status: 'open', paymentStatus: 'unpaid', livemode: true, currency: 'EGP', amountTotal: 50_000, url: 'https://checkout.xpay.app/c/x' };
  for (const change of [{ amountTotal: 57_000 }, { url: 'https://evil.example.com/' }, { livemode: false }, { currency: 'USD' }]) {
    next = () => Response.json({ ...good, ...change });
    assert.deepEqual(await start(db, settings, mona, code), { problem: 'unreachable' }, JSON.stringify(change));
  }
});

test('a late student pays only while a seat is free', needsDb, async () => {
  const { db, settings, student, book } = await shop();
  const [mona, omar] = [await student('mona'), await student('omar')];
  const old = Date.now() - 49 * 3_600_000;
  const late = await book(mona, old);
  const quick = await book(omar);
  assert.deepEqual(await start(db, settings, mona, late), { problem: 'lost' });
  assert.equal(calls.length, 0);
  await courses.cancelOrder(db, omar, quick);
  idOf(await start(db, settings, mona, late));
  const { hold_until } = (await db.prepare('SELECT hold_until FROM orders WHERE code = ?').bind(late).first<{ hold_until: number }>())!;
  assert.ok(hold_until > Date.now() + 60 * 60_000, 'the seat is held while the page is open');
});

test('an old page is closed before a new one opens', needsDb, async () => {
  const { db, settings, student, book } = await shop();
  const mona = await student('mona');
  const code = await book(mona);
  const first = idOf(await start(db, settings, mona, code, Date.now() - 55 * 60_000));
  const second = idOf(await start(db, settings, mona, code));
  assert.notEqual(first, second);
  assert.equal(sessions.get(first)!.status, 'expired');
  // Other keys were saved since, so the open page is not used again.
  assert.notEqual(idOf(await start(db, { ...settings, savedAt: Date.now() + 1 }, mona, code)), second);
});

test('a bill is paid once, in its own currency, and announced once', needsDb, async () => {
  const { db, settings } = await shop();
  const make = (currency: 'USD' | 'EGP') => addBill(db, { name: 'N', company: 'C', email: 'n@example.com', details: 'Website', currency, amount: 250, request_id: null });
  const open = (bill: Awaited<ReturnType<typeof make>>, now?: number) => card.startBillPayment(db, settings, bill, 'ROUTIVRA', 'https://routivra.org/back', now);
  const bill = await make('USD');
  assert.equal((await billByToken(db, bill.token))?.id, bill.id);
  assert.equal(await billByToken(db, "' OR 1=1"), null);
  const pages = await Promise.all([open(bill), open(bill), open(bill)]);
  assert.equal(new Set(pages.map(idOf)).size, 1, 'one page');
  const sent = calls.find(({ path }) => path === '/checkout/sessions')!.body;
  assert.deepEqual([sent.currency, sent.lineItems[0].priceData.unitAmount, sent.metadata.order], ['USD', 25000, billCode(bill.id)]);
  assert.ok(!JSON.stringify(sent).includes('example.com'), 'no personal details');
  const session = sessions.get(idOf(pages[0]!))!;
  await card.settle(db, pay({ ...session, currency: 'EGP' }));
  assert.equal((await billById(db, bill.id))?.status, 'waiting', 'EGP 250 does not pay USD 250');
  assert.equal((await rows(db))[0]!.attention, 'amount');

  const second = await make('EGP');
  const right = sessions.get(idOf(await open(second)))!;
  await card.settle(db, pay(right));
  await card.settle(db, right);
  assert.equal((await billById(db, second.id))?.status, 'paid');
  assert.deepEqual(await open((await billById(db, second.id))!), { problem: 'closed' });
  const mails: string[] = [];
  let works = false;
  const sender = { send: async ({ to }: { to: string }) => (mails.push(to), works), team: 'team@example.com', company: 'ROUTIVRA', origin: 'https://routivra.org' };
  await tellPaidBills(db, sender);
  works = true;
  await Promise.all([tellPaidBills(db, sender), tellPaidBills(db, sender)]);
  await tellPaidBills(db, sender);
  assert.deepEqual(mails, ['team@example.com', 'team@example.com', 'n@example.com'], 'tried again after a failed email, then once');

  const third = await make('EGP');
  const late = sessions.get(idOf(await open(third)))!;
  assert.equal(await reportBill(db, third.id, 'REF'), true);
  assert.equal(await reportBill(db, third.id, 'REF2'), false);
  assert.equal(await cancelBill(db, third.id), true);
  assert.equal(await confirmBill(db, third.id), false, 'cancelled bills cannot be confirmed');
  await card.settle(db, pay(late));
  assert.equal((await billById(db, third.id))?.status, 'cancelled');
  assert.deepEqual((await card.adminPayments(db, 'bill_id')).get(third.id)?.map(({ attention }) => attention), ['closed']);
  assert.equal((await card.adminPayments(db)).size, 0, 'bills are not mixed with bookings');
});

test('the tables for bills keep earlier payments', needsDb, async () => {
  const name = `routivra_pay_${process.pid}_old`;
  await root!.query(`CREATE DATABASE ${name}`);
  const before = openDatabase(`${server}/${name}`, Object.fromEntries(Object.entries(files).filter(([file]) => file < '0007')));
  const user = (await auth.createStudent(before, { email: 'a@example.com', name: 'a', phone: '1', password: 'a long password' }))!;
  const { id } = await before.prepare("INSERT INTO orders (code, user_id, course_id, amount_egp, status, created_at, hold_until) VALUES ('RA-OLD', ?, 1, 500, 'confirmed', 1, 1)").bind(user.id).run();
  await before.prepare("INSERT INTO card_payments (order_id, live, request_key, amount_egp, status, created_at) VALUES (?, 1, 'k', 500, 'paid', 1)").bind(id).run();
  await before.close();
  const db = openDatabase(`${server}/${name}`, files);
  opened.push({ name, close: db.close });
  const [old] = await rows(db);
  assert.deepEqual([old!.order_id, old!.bill_id, old!.amount_egp, old!.currency, old!.status], [id, null, 500, 'EGP', 'paid']);
});
