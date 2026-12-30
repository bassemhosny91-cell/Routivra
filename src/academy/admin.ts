/** What the admin can change. Every function here is called only from /admin pages. */
import { isDuplicate } from './database.ts';
import { site } from '../config/site.ts';
import { cairoNow, datesWithSeats, type OrderDetails } from './courses.ts';
import type { Course, CourseDate, Db, Lesson, Stream, User } from './types.ts';

/** `problem` is a message for the admin. */
export type Result = { done: string } | { problem: string };

const text = (form: FormData, name: string, max = 200) =>
  String(form.get(name) ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const ticked = (form: FormData, name: string) => (form.get(name) === 'on' ? 1 : 0);
const wholeNumber = (value: string) => (/^\d{1,7}$/.test(value) ? Number(value) : null);

export const adminOrders = async (db: Db, open: boolean, now = Date.now()) =>
  (
    await db
      .prepare(
        `SELECT orders.*, courses.title, courses.slug, users.name, users.email, users.phone,
           dates.starts_on, dates.mode, dates.place, dates.seats, dates.taken
         FROM orders JOIN courses ON courses.id = orders.course_id JOIN users ON users.id = orders.user_id
         LEFT JOIN (${datesWithSeats}) AS dates ON dates.id = orders.date_id
         WHERE orders.status ${open ? "IN ('waiting', 'reported')" : "NOT IN ('waiting', 'reported')"}
         ORDER BY orders.status = 'reported' DESC, orders.created_at DESC LIMIT 200`,
      )
      .bind(now)
      .all<OrderDetails & Pick<User, 'name' | 'email' | 'phone'>>()
  ).results;

const decisions = {
  confirm: { to: 'confirmed', from: "'waiting', 'reported'", done: 'Confirmed. The student has access now.' },
  reject: { to: 'rejected', from: "'waiting', 'reported'", done: 'Rejected. The seat is free again.' },
  undo: { to: 'reported', from: "'confirmed'", done: 'Access removed. The order is waiting for your check again.' },
} as const;

export async function decideOrder(db: Db, form: FormData, now = Date.now()): Promise<Result> {
  const decision = decisions[text(form, 'decision') as keyof typeof decisions];
  const id = wholeNumber(text(form, 'id'));
  if (!decision || id === null) return { problem: 'Nothing was changed.' };
  const { changes } = await db
    .prepare(`UPDATE orders SET status = ?, decided_at = ? WHERE id = ? AND status IN (${decision.from})`)
    .bind(decision.to, now, id)
    .run();
  return changes ? { done: decision.done } : { problem: 'This order was already changed.' };
}

export const allCourses = async (db: Db) =>
  (
    await db
      .prepare(
        `SELECT courses.*, (SELECT count(*) FROM lessons WHERE course_id = courses.id) AS lessons,
           (SELECT count(*) FROM course_dates WHERE course_id = courses.id AND starts_on > ?) AS dates
         FROM courses ORDER BY free, position, id`,
      )
      .bind(cairoNow())
      .all<Course & { lessons: number; dates: number }>()
  ).results;

export const courseById = (db: Db, id: number) =>
  db.prepare('SELECT * FROM courses WHERE id = ?').bind(id).first<Course>();
export const allDates = async (db: Db, courseId: number, now = Date.now()) =>
  (
    await db
      .prepare(`${datesWithSeats} WHERE course_id = ? ORDER BY starts_on DESC`)
      .bind(now, courseId)
      .all<CourseDate>()
  ).results;
export const allLessons = async (db: Db, courseId: number) =>
  (
    await db
      .prepare('SELECT * FROM lessons WHERE course_id = ? ORDER BY position, id')
      .bind(courseId)
      .all<Lesson>()
  ).results;

const slugFrom = (title: string) =>
  title.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

/** Adds a course when id is null. The web address is set once and never changes. */
export async function saveCourse(db: Db, id: number | null, form: FormData): Promise<Result & { id?: number }> {
  const title = text(form, 'title', 120);
  const summary = text(form, 'summary', 600);
  const type = text(form, 'type');
  const price = text(form, 'price');
  if (!title || !summary) return { problem: 'Enter a title and a description.' };
  if (!['paid', 'free', 'tutorial'].includes(type)) return { problem: 'Choose paid, free or tutorial.' };
  const amount = wholeNumber(price);
  if (type === 'paid' && price && !amount) return { problem: 'Enter the price as a whole number of EGP.' };
  const free = type === 'paid' ? 0 : 1;

  if (id !== null && !free) {
    const exposed = await db
      .prepare("SELECT 1 AS found FROM lessons WHERE course_id = ? AND provider = 'youtube' AND free = 0")
      .bind(id)
      .first();
    if (exposed) {
      return {
        problem:
          'This course has YouTube lessons, which anyone can watch. Mark them “Free to watch” or replace them with Cloudflare Stream videos, then make the course paid.',
      };
    }
  }

  const values = [
    title, summary, text(form, 'sessions', 60), text(form, 'length', 60), text(form, 'note', 60),
    type === 'tutorial' ? 'tutorial' : 'course', free, free ? null : amount,
    ticked(form, 'published'), wholeNumber(text(form, 'position')) ?? 0,
  ];
  if (id !== null) {
    await db
      .prepare(
        `UPDATE courses SET title = ?, summary = ?, sessions = ?, length = ?, note = ?, kind = ?, free = ?,
         price_egp = ?, published = ?, position = ? WHERE id = ?`,
      )
      .bind(...values, id)
      .run();
    return { done: 'Course saved.', id };
  }
  const base = slugFrom(title) || 'course';
  for (const slug of [base, ...[2, 3, 4, 5, 6, 7, 8, 9].map((n) => `${base}-${n}`)]) {
    try {
      const added = await db
        .prepare(
          `INSERT INTO courses (title, summary, sessions, length, note, kind, free, price_egp, published, position, slug)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(...values, slug)
        .run();
      return { done: 'Course added. Now add its dates or videos.', id: added.id };
    } catch (error) {
      if (!isDuplicate(error)) throw error;
    }
  }
  return { problem: 'There are already several courses with this title. Choose another one.' };
}

export async function saveDate(db: Db, courseId: number, form: FormData): Promise<Result> {
  const id = wholeNumber(text(form, 'id'));
  const startsOn = text(form, 'starts_on');
  const mode = text(form, 'mode');
  const place = text(form, 'place', 300);
  const link = text(form, 'join_link', 500);
  const seats = wholeNumber(text(form, 'seats'));
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(startsOn) || Number.isNaN(Date.parse(`${startsOn}Z`)))
    return { problem: 'Enter the date and time.' };
  if (mode !== 'online' && mode !== 'offline') return { problem: 'Choose online or offline.' };
  if (!seats) return { problem: 'Enter how many seats there are.' };
  if (mode === 'offline' && !place) return { problem: 'Enter the place for an offline date.' };
  if (link && !isHttps(link)) return { problem: 'The meeting link must start with https://.' };

  const values = [startsOn, mode, mode === 'offline' ? place : '', mode === 'online' ? link : '', seats, ticked(form, 'open')];
  const query =
    id === null
      ? db
          .prepare(
            'INSERT INTO course_dates (starts_on, mode, place, join_link, seats, open, course_id) VALUES (?, ?, ?, ?, ?, ?, ?)',
          )
          .bind(...values, courseId)
      : db
          .prepare(
            `UPDATE course_dates SET starts_on = ?, mode = ?, place = ?, join_link = ?, seats = ?, open = ?
             WHERE course_id = ? AND id = ?`,
          )
          .bind(...values, courseId, id);
  const { changes } = await query.run();
  return changes ? { done: 'Date saved.' } : { problem: 'This date was not found.' };
}

function isHttps(link: string) {
  try {
    return new URL(link).protocol === 'https:';
  } catch {
    return false;
  }
}

/** Accepts a YouTube address or the video's own ID. */
export function youtubeId(input: string) {
  if (/^[\w-]{11}$/.test(input)) return input;
  try {
    const url = new URL(input);
    const host = url.hostname.replace(/^(www|m)\./, '');
    const id =
      host === 'youtu.be'
        ? url.pathname.slice(1)
        : host === 'youtube.com'
          ? (url.searchParams.get('v') ?? url.pathname.match(/^\/(?:shorts|embed|live)\/([^/]+)/)?.[1])
          : null;
    return id && /^[\w-]{11}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

export async function saveLesson(db: Db, stream: Stream, course: Course, form: FormData): Promise<Result> {
  const id = wholeNumber(text(form, 'id'));
  const title = text(form, 'title', 160);
  const provider = text(form, 'provider');
  const video = text(form, 'video', 300);
  const free = ticked(form, 'free');
  if (!title) return { problem: 'Enter a title for the lesson.' };

  let videoId: string | null;
  if (provider === 'youtube') {
    videoId = youtubeId(video);
    if (!videoId) return { problem: 'Paste the address of one YouTube video.' };
    if (!course.free && !free)
      return {
        problem:
          'Anyone can watch a YouTube video, so it cannot be a paid lesson. Tick “Free to watch”, or use a Cloudflare Stream video.',
      };
  } else if (provider === 'stream') {
    videoId = /^[a-f0-9]{32}$/.test(video) ? video : null;
    if (!videoId) return { problem: 'Paste the video ID from Cloudflare Stream. It has 32 letters and numbers.' };
    try {
      // From now on the video plays only with a pass from this site, and only on this site.
      await stream.video(videoId).update({
        requireSignedURLs: true,
        ...(site.domain && { allowedOrigins: [new URL(site.domain).hostname] }),
      });
    } catch {
      return {
        problem: 'Cloudflare Stream did not accept this video ID, so the lesson was not saved. Check the ID, and that Stream is connected (see README.md).',
      };
    }
  } else {
    return { problem: 'Choose where the video is.' };
  }

  const values = [title, provider, videoId, free, ticked(form, 'published'), wholeNumber(text(form, 'position')) ?? 0];
  const query =
    id === null
      ? db
          .prepare(
            'INSERT INTO lessons (title, provider, video_id, free, published, position, course_id) VALUES (?, ?, ?, ?, ?, ?, ?)',
          )
          .bind(...values, course.id)
      : db
          .prepare(
            `UPDATE lessons SET title = ?, provider = ?, video_id = ?, free = ?, published = ?, position = ?
             WHERE course_id = ? AND id = ?`,
          )
          .bind(...values, course.id, id);
  const { changes } = await query.run();
  return changes ? { done: 'Lesson saved.' } : { problem: 'This lesson was not found.' };
}

/** Removes the lesson from the site. The video itself stays on YouTube or Stream. */
export async function removeLesson(db: Db, courseId: number, form: FormData): Promise<Result> {
  const { changes } = await db
    .prepare('DELETE FROM lessons WHERE id = ? AND course_id = ?')
    .bind(wholeNumber(text(form, 'id')) ?? 0, courseId)
    .run();
  return changes ? { done: 'Lesson removed from the site.' } : { problem: 'This lesson was not found.' };
}

export const students = async (db: Db) =>
  (
    await db
      .prepare(
        `SELECT users.id, users.name, users.email, users.phone, users.created_at,
           (SELECT count(*) FROM orders WHERE user_id = users.id AND status = 'confirmed') AS courses
         FROM users WHERE role = 'student'
           AND (id NOT IN (SELECT user_id FROM clients) OR id IN (SELECT user_id FROM orders)) ORDER BY users.created_at DESC LIMIT 500`,
      )
      .all<User & { created_at: number; courses: number }>()
  ).results;

export const studentById = (db: Db, id: number) =>
  db
    .prepare("SELECT id, name, email, phone, role FROM users WHERE id = ? AND role = 'student'")
    .bind(id)
    .first<User>();

/** Students pay to this address, so only InstaPay's own addresses are accepted. */
export function instapayLink(input: string) {
  try {
    const url = new URL(input);
    const ours = ['ipn.eg', 'instapay.eg'].some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`));
    return url.protocol === 'https:' && ours && url.pathname.length > 1 && !url.username ? url.href : null;
  } catch {
    return null;
  }
}

export async function saveInstapay(db: Db, form: FormData): Promise<Result> {
  const input = text(form, 'instapay_link', 500);
  const link = input ? instapayLink(input) : '';
  if (link === null)
    return { problem: 'Paste the payment link from the InstaPay app. It starts with https://ipn.eg/.' };
  await db
    .prepare(
      "REPLACE INTO settings (name, value) VALUES ('instapay_link', ?)",
    )
    .bind(link)
    .run();
  await switchInstapay(db, true);
  return { done: link ? 'InstaPay link saved. InstaPay is on.' : 'InstaPay link removed. Students cannot pay with InstaPay now.' };
}

/** Switching off keeps the link, so it does not have to be typed again. */
export const switchInstapay = (db: Db, on: boolean, now = Date.now()) =>
  on
    ? db.prepare("DELETE FROM settings WHERE name = 'instapay_off'").run()
    : db.prepare("INSERT IGNORE INTO settings (name, value) VALUES ('instapay_off', ?)").bind(String(now)).run();
