/** What visitors and students can see, book and watch. */
import { randomInt } from 'node:crypto';
import { isDuplicate } from './database.ts';
import type { Course, CourseDate, Db, Lesson, Order, User } from './types.ts';

/** An unpaid booking keeps its seat for this long. */
export const holdHours = 48;

/** The time in Cairo, written like course_dates.starts_on so the two can be compared. */
export const cairoNow = (now = Date.now()) =>
  new Date(now).toLocaleString('sv-SE', { timeZone: 'Africa/Cairo' }).replace(' ', 'T').slice(0, 16);

// Takes one parameter: the present time.
const holdsSeat = `(orders.status IN ('reported', 'confirmed')
  OR (orders.status = 'waiting' AND orders.hold_until > ?))`;
export const datesWithSeats = `SELECT course_dates.*, (
    SELECT count(*) FROM orders WHERE orders.date_id = course_dates.id AND ${holdsSeat}
  ) AS taken FROM course_dates`;

export const listCourses = async (db: Db, free: boolean) =>
  (
    await db
      .prepare('SELECT * FROM courses WHERE published = 1 AND free = ? ORDER BY position, id')
      .bind(free ? 1 : 0)
      .all<Course>()
  ).results;

export const upcomingDates = async (db: Db, now = Date.now()) =>
  (
    await db
      .prepare(`${datesWithSeats} WHERE open = 1 AND starts_on > ? ORDER BY starts_on`)
      .bind(now, cairoNow(now))
      .all<CourseDate>()
  ).results;

export const courseBySlug = (db: Db, slug: string) =>
  db.prepare('SELECT * FROM courses WHERE slug = ?').bind(slug).first<Course>();

export const courseLessons = async (db: Db, courseId: number) =>
  (
    await db
      .prepare('SELECT * FROM lessons WHERE course_id = ? AND published = 1 ORDER BY position, id')
      .bind(courseId)
      .all<Lesson>()
  ).results;

/** The saved InstaPay link, and since when InstaPay is switched off. The link stays saved while it is off. */
export async function findInstapay(db: Db) {
  const rows = (
    await db.prepare("SELECT name, value FROM settings WHERE name IN ('instapay_link', 'instapay_off')").all<{ name: string; value: string }>()
  ).results;
  const value = (name: string) => rows.find((row) => row.name === name)?.value || null;
  return { link: value('instapay_link'), offSince: Number(value('instapay_off')) || null };
}

/** The link students may pay to now, or null while InstaPay is off or not set up. */
export async function openInstapay(db: Db) {
  const { link, offSince } = await findInstapay(db);
  return offSince ? null : link;
}

/** A confirmed booking or purchase opens every lesson of that course. */
export async function ownsCourse(db: Db, user: User | null, courseId: number) {
  if (!user) return false;
  if (user.role === 'admin') return true;
  const order = await db
    .prepare("SELECT 1 AS found FROM orders WHERE user_id = ? AND course_id = ? AND status = 'confirmed'")
    .bind(user.id, courseId)
    .first();
  return order !== null;
}

/** The one rule for who may watch what. `owns` comes from ownsCourse. */
export function canWatch(
  course: Pick<Course, 'published' | 'free'>,
  lesson: Pick<Lesson, 'published' | 'free'>,
  owns: boolean,
) {
  if (!lesson.published) return false;
  if (owns) return true;
  return Boolean(course.published && (course.free || lesson.free));
}

export type BookingProblem = 'unavailable' | 'full' | 'already' | 'paymentClosed';

const codeLetters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newCode = () =>
  'RA-' + Array.from({ length: 7 }, () => codeLetters[randomInt(codeLetters.length)]).join('');

/** Books a date, or buys the recorded lessons when dateId is null. `online`: this student can pay through XPay. */
export async function placeOrder(
  db: Db,
  user: User,
  courseId: number,
  dateId: number | null,
  now = Date.now(),
  online = false,
): Promise<{ code: string } | { problem: BookingProblem }> {
  const course = await db
    .prepare('SELECT * FROM courses WHERE id = ? AND published = 1')
    .bind(courseId)
    .first<Course>();
  if (!course || (!course.free && course.price_egp === null)) return { problem: 'unavailable' };
  if (!course.free && !online && !(await openInstapay(db))) return { problem: 'paymentClosed' };

  const active = await db
    .prepare(
      `SELECT 1 AS found FROM orders WHERE user_id = ? AND course_id = ? AND ifnull(date_id, 0) = ?
       AND status IN ('waiting', 'reported', 'confirmed')`,
    )
    .bind(user.id, courseId, dateId ?? 0)
    .first();
  if (active) return { problem: 'already' };

  if (dateId === null) {
    // Free lessons need no purchase, and a course without lessons has nothing to buy.
    if (course.free || (await courseLessons(db, courseId)).length === 0) return { problem: 'unavailable' };
  } else {
    const date = await db
      .prepare('SELECT id FROM course_dates WHERE id = ? AND course_id = ? AND open = 1 AND starts_on > ?')
      .bind(dateId, courseId, cairoNow(now))
      .first();
    if (!date) return { problem: 'unavailable' };
  }

  const code = newCode();
  try {
    return await db.transaction(async (db) => {
      if (dateId !== null) {
        // Bookings for the same date wait here for each other, so two people cannot take the last seat.
        const date = await db
          .prepare('SELECT seats FROM course_dates WHERE id = ? FOR UPDATE')
          .bind(dateId)
          .first<{ seats: number }>();
        const row = await db
          .prepare(`SELECT count(*) AS taken FROM orders WHERE date_id = ? AND ${holdsSeat}`)
          .bind(dateId, now)
          .first<{ taken: number }>();
        if (!date || row!.taken >= date.seats) return { problem: 'full' as const };
      }
      await db
        .prepare(
          `INSERT INTO orders (code, user_id, course_id, date_id, amount_egp, status, created_at, hold_until)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          code, user.id, courseId, dateId, course.free ? 0 : course.price_egp,
          course.free ? 'confirmed' : 'waiting', now, now + holdHours * 3_600_000,
        )
        .run();
      return { code };
    });
  } catch (error) {
    // The same student pressed the button twice.
    if (isDuplicate(error)) return { problem: 'already' };
    throw error;
  }
}

export type OrderDetails = Order &
  Pick<Course, 'title' | 'slug'> &
  Pick<CourseDate, 'mode' | 'place' | 'join_link' | 'seats' | 'taken'> & { starts_on: string | null };

// Takes one parameter: the present time.
const orderDetails = `SELECT orders.*, courses.title, courses.slug, dates.starts_on, dates.mode,
    dates.place, dates.join_link, dates.seats, dates.taken
  FROM orders JOIN courses ON courses.id = orders.course_id
  LEFT JOIN (${datesWithSeats}) AS dates ON dates.id = orders.date_id`;

export const studentOrders = async (db: Db, user: User, now = Date.now()) =>
  (
    await db
      .prepare(`${orderDetails} WHERE orders.user_id = ? ORDER BY orders.created_at DESC`)
      .bind(now, user.id)
      .all<OrderDetails>()
  ).results;

/** Students can open only their own orders. */
export const studentOrder = (db: Db, user: User, code: string, now = Date.now()) =>
  db
    .prepare(`${orderDetails} WHERE orders.user_id = ? AND orders.code = ?`)
    .bind(now, user.id, code)
    .first<OrderDetails>();

/** After the hold has ended, the seat may belong to someone else. */
export const seatIsLost = (order: OrderDetails, now = Date.now()) =>
  order.date_id !== null &&
  order.status === 'waiting' &&
  order.hold_until <= now &&
  order.taken >= order.seats;

/** The student says the money was sent. Only the admin can confirm it arrived. */
export const reportPayment = async (db: Db, user: User, code: string, reference: string) =>
  (
    await db
      .prepare(
        `UPDATE orders SET status = 'reported', payment_ref = ?
         WHERE code = ? AND user_id = ? AND status = 'waiting'`,
      )
      .bind(reference, code, user.id)
      .run()
  ).changes > 0;

export const cancelOrder = async (db: Db, user: User, code: string) =>
  (
    await db
      .prepare("UPDATE orders SET status = 'cancelled' WHERE code = ? AND user_id = ? AND status = 'waiting'")
      .bind(code, user.id)
      .run()
  ).changes > 0;
