import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { after, test } from 'node:test';
import mysql from 'mysql2/promise';
import * as admin from './admin.ts';
import * as auth from './auth.ts';
import * as courses from './courses.ts';
import { openDatabase } from './database.ts';
import type { Course, Db, Lesson, Stream, User } from './types.ts';

/** Each test gets an empty database of its own on a real MySQL or MariaDB server. */
const server = process.env.TEST_DATABASE_URL ?? 'mysql://routivra:practice@127.0.0.1:3306';
const files = Object.fromEntries(
  readdirSync('migrations').map((name) => [name, readFileSync(`migrations/${name}`, 'utf8')]),
);
const root = await mysql.createConnection(server).catch(() => null);
const needsDb = { skip: root ? false : 'No practice database is running. See README.md.' };
const opened: { name: string; close(): Promise<void> }[] = [];
async function newDb() {
  const name = `routivra_test_${process.pid}_${opened.length}`;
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

const protectedVideos: { id: string; requireSignedURLs: boolean; allowedOrigins?: string[] }[] = [];
const stream: Stream = {
  video: (id) => ({
    details: async () => ({ preview: `https://customer-test.cloudflarestream.com/${id}/watch` }),
    update: async (change) => {
      if (id.startsWith('0')) throw new Error('not found');
      protectedVideos.push({ id, ...change });
    },
    generateToken: async () => 'pass',
  }),
};
const form = (values: Record<string, string | number>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, String(value));
  return data;
};
const student = async (db: Db, name: string) =>
  (await auth.createStudent(db, { email: `${name}@example.com`, name, phone: '1', password: 'a long password' }))!;
const video = 'a'.repeat(32);
const instapay = { instapay_link: 'https://ipn.eg/S/test/instapay/abc' };

async function paidCourse(db: Db, seats = 1) {
  const course = (await courses.courseBySlug(db, 'email-authentication-workshop'))!;
  await admin.saveCourse(db, course.id, form({ title: 'T', summary: 'S', type: 'paid', price: 500, published: 'on' }));
  await admin.saveInstapay(db, form(instapay));
  await admin.saveDate(db, course.id, form({ starts_on: '2099-01-10T18:00', mode: 'online', seats, open: 'on' }));
  const [date] = await courses.upcomingDates(db);
  return { course: (await admin.courseById(db, course.id))!, date: date! };
}
const place = async (db: Db, user: User, courseId: number, dateId: number | null, now?: number) =>
  courses.placeOrder(db, user, courseId, dateId, now);
const codeOf = (result: { code: string } | { problem: string }) => {
  assert.ok('code' in result, JSON.stringify(result));
  return result.code;
};

test('passwords are stored scrambled and checked', needsDb, async () => {
  const db = await newDb();
  const user = await student(db, 'mona');
  assert.equal((await auth.checkLogin(db, ' MONA@example.com', 'a long password'))?.id, user.id);
  assert.equal(await auth.checkLogin(db, 'mona@example.com', 'wrong'), null);
  assert.equal(await auth.checkLogin(db, 'nobody@example.com', 'a long password'), null);
  assert.equal(await auth.createStudent(db, { email: 'Mona@Example.com', name: 'x', phone: '', password: 'other password' }), null);
  const row = await db.prepare('SELECT password_hash FROM users').first<{ password_hash: string }>();
  assert.ok(!row!.password_hash.includes('a long password'));
});

test('a session ends on sign-out and when it expires', needsDb, async () => {
  const db = await newDb();
  const user = await student(db, 'a');
  const { token, expiresAt } = await auth.startSession(db, user);
  assert.equal((await auth.sessionUser(db, token))?.id, user.id);
  assert.equal(await auth.sessionUser(db, token, expiresAt + 1), null);
  await auth.endSession(db, token);
  assert.equal(await auth.sessionUser(db, token), null);
});

test('a reset link works once and signs the student out', needsDb, async () => {
  const db = await newDb();
  const user = await student(db, 'a');
  const { token: session } = await auth.startSession(db, user);
  const old = await auth.createReset(db, user.id);
  const link = await auth.createReset(db, user.id);
  assert.equal(await auth.useReset(db, old, 'brand new password'), false);
  assert.equal(await auth.useReset(db, link, 'late new password', Date.now() + auth.resetLength + 1), false);
  assert.equal(await auth.useReset(db, link, 'brand new password'), true);
  assert.equal(await auth.useReset(db, link, 'third new password'), false);
  assert.equal(await auth.sessionUser(db, session), null);
  assert.ok(await auth.checkLogin(db, user.email, 'brand new password'));
});

test('only the first admin can be created on the setup page', needsDb, async () => {
  const db = await newDb();
  const details = { name: 'A', password: 'a long password' };
  assert.equal((await auth.createFirstAdmin(db, { ...details, email: 'one@example.com' }))?.role, 'admin');
  assert.equal(await auth.createFirstAdmin(db, { ...details, email: 'two@example.com' }), null);
});

test('password guessing is slowed down', needsDb, async () => {
  const db = await newDb();
  const now = Date.now();
  for (let i = 0; i < 3; i++) assert.equal(await auth.tooManyTries(db, 'k', 3, now), false);
  assert.equal(await auth.tooManyTries(db, 'k', 3, now), true);
  assert.equal(await auth.tooManyTries(db, 'other', 3, now), false);
  assert.equal(await auth.tooManyTries(db, 'k', 3, now + 16 * 60_000), false);
});

test('who can watch a lesson', () => {
  const course = (published: 0 | 1, free: 0 | 1) => ({ published, free });
  const { canWatch } = courses;
  assert.equal(canWatch(course(1, 0), { published: 1, free: 0 }, false), false, 'paid lesson');
  assert.equal(canWatch(course(1, 0), { published: 1, free: 1 }, false), true, 'free lesson of a paid course');
  assert.equal(canWatch(course(1, 1), { published: 1, free: 0 }, false), true, 'free course');
  assert.equal(canWatch(course(0, 1), { published: 1, free: 1 }, false), false, 'hidden course');
  assert.equal(canWatch(course(1, 0), { published: 1, free: 0 }, true), true, 'paid for');
  assert.equal(canWatch(course(1, 1), { published: 0, free: 1 }, true), false, 'hidden lesson');
});

test('access opens only when the admin confirms the payment', needsDb, async () => {
  const db = await newDb();
  const { course, date } = await paidCourse(db);
  const [mona, omar] = [await student(db, 'mona'), await student(db, 'omar')];
  const code = codeOf(await place(db, mona, course.id, date.id));
  const owns = () => courses.ownsCourse(db, mona, course.id);
  assert.equal(await owns(), false);

  assert.equal(await courses.studentOrder(db, omar, code), null, 'someone else’s order');
  assert.equal(await courses.reportPayment(db, omar, code, 'x'), false);
  assert.equal(await courses.reportPayment(db, mona, code, '123'), true);
  assert.equal(await owns(), false, 'saying "I paid" is not enough');

  const [order] = await admin.adminOrders(db, true);
  assert.deepEqual([order!.status, order!.payment_ref, order!.amount_egp], ['reported', '123', 500]);
  assert.ok('done' in (await admin.decideOrder(db, form({ id: order!.id, decision: 'confirm' }))));
  assert.equal(await owns(), true);
  assert.equal(await courses.ownsCourse(db, omar, course.id), false);
  assert.equal(await courses.ownsCourse(db, null, course.id), false);
  assert.ok('problem' in (await admin.decideOrder(db, form({ id: order!.id, decision: 'reject' }))));
  await admin.decideOrder(db, form({ id: order!.id, decision: 'undo' }));
  assert.equal(await owns(), false);
});

test('seats run out, and an unpaid seat is released after the hold', needsDb, async () => {
  const db = await newDb();
  const { course, date } = await paidCourse(db, 1);
  const [a, b] = [await student(db, 'a'), await student(db, 'b')];
  const now = Date.now();
  const code = codeOf(await place(db, a, course.id, date.id, now));
  assert.deepEqual(await place(db, a, course.id, date.id, now), { problem: 'already' });
  assert.deepEqual(await place(db, b, course.id, date.id, now), { problem: 'full' });
  const later = now + courses.holdHours * 3_600_000 + 1;
  assert.equal(courses.seatIsLost((await courses.studentOrder(db, a, code, later))!, later), false);
  codeOf(await place(db, b, course.id, date.id, later));
  assert.equal(courses.seatIsLost((await courses.studentOrder(db, a, code, later))!, later), true);
});

test('what cannot be booked', needsDb, async () => {
  const db = await newDb();
  const user = await student(db, 'a');
  const { course, date } = await paidCourse(db);
  const other = (await courses.courseBySlug(db, 'noc-engineer-skills'))!;
  assert.deepEqual(await place(db, user, other.id, null), { problem: 'unavailable' }, 'no price');
  assert.deepEqual(await place(db, user, course.id, null), { problem: 'unavailable' }, 'no lessons to buy');
  assert.deepEqual(await place(db, user, course.id, 999), { problem: 'unavailable' }, 'unknown date');
  assert.deepEqual(await place(db, user, course.id, date.id, Date.parse('2099-02-01')), { problem: 'unavailable' }, 'past date');
  await admin.switchInstapay(db, false, 5);
  await admin.switchInstapay(db, false, 9);
  assert.deepEqual(await courses.findInstapay(db), { link: instapay.instapay_link, offSince: 5 }, 'off keeps the link and the first time');
  assert.deepEqual(await place(db, user, course.id, date.id), { problem: 'paymentClosed' }, 'switched off');
  await admin.switchInstapay(db, true);
  assert.equal(await courses.openInstapay(db), instapay.instapay_link);
  await admin.switchInstapay(db, false);
  await admin.saveInstapay(db, form(instapay));
  assert.equal(await courses.openInstapay(db), instapay.instapay_link, 'saving a link switches it on');
  await admin.saveInstapay(db, form({ instapay_link: '' }));
  assert.deepEqual(await place(db, user, course.id, date.id), { problem: 'paymentClosed' });
});

test('a free course is booked at once, still within its seats', needsDb, async () => {
  const db = await newDb();
  const { course, date } = await paidCourse(db, 1);
  await admin.saveCourse(db, course.id, form({ title: 'T', summary: 'S', type: 'free', published: 'on' }));
  const user = await student(db, 'a');
  const code = codeOf(await place(db, user, course.id, date.id));
  assert.equal((await courses.studentOrder(db, user, code))?.status, 'confirmed');
  assert.deepEqual(await place(db, await student(db, 'b'), course.id, date.id), { problem: 'full' });
});

test('paid lessons cannot be public videos', needsDb, async () => {
  const db = await newDb();
  const { course } = await paidCourse(db);
  const youtube = { title: 'L', provider: 'youtube', video: 'https://youtu.be/dQw4w9WgXcQ?t=3', published: 'on' };
  assert.ok('problem' in (await admin.saveLesson(db, stream, course, form(youtube))));
  assert.ok('done' in (await admin.saveLesson(db, stream, course, form({ ...youtube, free: 'on' }))));
  const paid = { title: 'P', provider: 'stream', video, published: 'on' };
  assert.ok('done' in (await admin.saveLesson(db, stream, course, form(paid))));
  assert.deepEqual(
    protectedVideos,
    [{ id: video, requireSignedURLs: true, allowedOrigins: ['routivra.org'] }],
    'the video is locked at Cloudflare, to this site',
  );
  assert.ok('problem' in (await admin.saveLesson(db, stream, course, form({ ...paid, video: '0'.repeat(32) }))));

  const free = (await admin.courseById(db, (await courses.courseBySlug(db, 'noc-engineer-skills'))!.id)) as Course;
  await admin.saveCourse(db, free.id, form({ title: 'F', summary: 'S', type: 'free', published: 'on' }));
  await admin.saveLesson(db, stream, { ...free, free: 1 }, form(youtube));
  assert.ok('problem' in (await admin.saveCourse(db, free.id, form({ title: 'F', summary: 'S', type: 'paid', published: 'on' }))));
  const lessons: Lesson[] = await courses.courseLessons(db, course.id);
  assert.deepEqual(lessons.map((lesson) => lesson.free), [1, 0]);
});

test('addresses the admin can enter', () => {
  assert.equal(admin.instapayLink('https://ipn.eg/S/name/instapay/abc'), 'https://ipn.eg/S/name/instapay/abc');
  for (const bad of ['http://ipn.eg/S/a', 'https://ipn.eg.evil.com/a', 'https://evil.com/ipn.eg', 'https://ipn.eg@evil.com/a', 'javascript:alert(1)', 'https://ipn.eg/', ''])
    assert.equal(admin.instapayLink(bad), null, bad);
  for (const good of ['dQw4w9WgXcQ', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=x', 'https://youtube.com/shorts/dQw4w9WgXcQ'])
    assert.equal(admin.youtubeId(good), 'dQw4w9WgXcQ', good);
  for (const bad of ['https://evil.com/watch?v=dQw4w9WgXcQ', 'https://youtube.com/watch?v="><script>', 'x'])
    assert.equal(admin.youtubeId(bad), null, bad);
});

test('ten people cannot share the last two seats', needsDb, async () => {
  const db = await newDb();
  const { course, date } = await paidCourse(db, 2);
  const people = await Promise.all(Array.from({ length: 10 }, (_, i) => student(db, `p${i}`)));
  const results = await Promise.all(people.map((user) => place(db, user, course.id, date.id)));
  assert.equal(results.filter((one) => 'code' in one).length, 2);
  assert.equal(results.filter((one) => 'problem' in one && one.problem === 'full').length, 8);
});

test('pressing a button twice does nothing twice', needsDb, async () => {
  const db = await newDb();
  const { course, date } = await paidCourse(db, 5);
  const user = await student(db, 'a');
  const twice = await Promise.all([1, 2, 3].map(() => place(db, user, course.id, date.id)));
  assert.equal(twice.filter((one) => 'code' in one).length, 1);
  await courses.cancelOrder(db, user, codeOf(twice.find((one) => 'code' in one)!));
  codeOf(await place(db, user, course.id, date.id));

  const details = { name: 'A', password: 'a long password' };
  const admins = await Promise.all(['x', 'y'].map((n) => auth.createFirstAdmin(db, { ...details, email: `${n}@example.com` })));
  assert.equal(admins.filter(Boolean).length, 1);
  const link = await auth.createReset(db, user.id);
  const resets = await Promise.all([1, 2].map((n) => auth.useReset(db, link, `new password ${n}`)));
  assert.equal(resets.filter(Boolean).length, 1);
});

test('a failed first admin leaves the setup page open', needsDb, async () => {
  const db = await newDb();
  const user = await student(db, 'a');
  const details = { name: 'A', password: 'a long password' };
  assert.equal(await auth.createFirstAdmin(db, { ...details, email: user.email }), null);
  assert.equal(await auth.adminExists(db), false);
  assert.ok(await auth.createFirstAdmin(db, { ...details, email: 'b@example.com' }));
});

test('the tables are made once, and saving without a change still works', needsDb, async () => {
  const db = await newDb();
  const again = openDatabase(`${server}/${opened.at(-1)!.name}`, files);
  const lists = await Promise.all([db, again, db].map((one) => courses.listCourses(one, false)));
  await again.close();
  assert.deepEqual(lists.map((list) => list.length), [3, 3, 3]);
  const { course, date } = await paidCourse(db, 1);
  const same = form({ id: date.id, starts_on: date.starts_on, mode: 'online', seats: 1, open: 'on' });
  assert.ok('done' in (await admin.saveDate(db, course.id, same)));
  assert.ok('done' in (await admin.saveInstapay(db, form(instapay))));
  const twin = () => admin.saveCourse(db, null, form({ title: 'دورة Twin é', summary: 'S', type: 'free' }));
  const [one, two] = [await twin(), await twin()];
  assert.ok(one.id && two.id && one.id !== two.id);
  assert.equal((await admin.courseById(db, one.id))?.title, 'دورة Twin é');
  await assert.rejects(db.prepare("INSERT INTO settings (name, value) VALUES (?, 'x')").bind('n'.repeat(41)).run());
});
