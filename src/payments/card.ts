/** Connects bookings to XPay payments. Only an answer from XPay itself confirms a booking, never the student's browser. */
import { randomUUID } from 'node:crypto';
import type { Db, Order, User } from '../academy/types.ts';
import type { XpaySettings } from './settings.ts';
import { createSession, expireSession, getSession, isPayPage, sessionMinutes, type Session } from './xpay.ts';

const MINUTE = 60_000;
const DAY = 1440 * MINUTE;
export interface CardPayment {
  id: number;
  order_id: number;
  live: 0 | 1;
  request_key: string;
  session_id: string | null;
  url: string;
  payment_intent: string;
  amount_egp: number;
  status: 'new' | 'open' | 'pending' | 'paid' | 'ended';
  attention: '' | 'amount' | 'twice' | 'closed' | 'test';
  created_at: number;
  paid_at: number | null;
}

/** The payment that matters most now: one that is paid, waiting for the money, or still open. */
export const currentPayment = (db: Db, orderId: number) =>
  db
    .prepare("SELECT * FROM card_payments WHERE order_id = ? AND status IN ('paid', 'pending', 'open') ORDER BY field(status, 'paid', 'pending', 'open'), id DESC LIMIT 1")
    .bind(orderId)
    .first<CardPayment>();

/** Writes down what XPay says about a payment. Safe to repeat, in any order. `failed`: a payment for later was never made. */
export const settle = (db: Db, session: Session, failed = false, now = Date.now()) =>
  db.transaction(async (db): Promise<CardPayment['status'] | null> => {
    const row = await db
      .prepare(
        `SELECT card_payments.*, orders.code, orders.status AS order_status, orders.hold_until, users.role
         FROM card_payments JOIN orders ON orders.id = card_payments.order_id JOIN users ON users.id = orders.user_id
         WHERE card_payments.session_id = ? FOR UPDATE`,
      )
      .bind(session.id)
      .first<CardPayment & { code: string; order_status: Order['status']; hold_until: number; role: User['role'] }>();
    if (!row) return null; // Not a booking: XPay can also take payments that did not start here.
    if (row.status === 'paid') return 'paid';
    const save = (status: CardPayment['status']) =>
      db.prepare('UPDATE card_payments SET status = ? WHERE id = ?').bind(status, row.id).run().then(() => status);

    if (session.status === 'complete' && session.paymentStatus === 'paid') {
      const right =
        session.amountTotal === row.amount_egp * 100 &&
        session.currency === 'EGP' &&
        session.livemode === (row.live === 1) &&
        session.metadata?.order === row.code;
      const attention = !right
        ? 'amount'
        : !row.live && row.role !== 'admin'
          ? 'test'
          : row.order_status === 'confirmed'
            ? 'twice'
            : row.order_status === 'waiting' || row.order_status === 'reported'
              ? ''
              : 'closed';
      if (!attention)
        await db.prepare("UPDATE orders SET status = 'confirmed', decided_at = ? WHERE id = ?").bind(now, row.order_id).run();
      await db
        .prepare("UPDATE card_payments SET status = 'paid', attention = ?, payment_intent = ?, paid_at = ? WHERE id = ?")
        .bind(attention, session.paymentIntent?.id ?? '', now, row.id)
        .run();
      return 'paid';
    }
    if (row.status === 'ended' || failed || session.status === 'expired' || session.isExpired) return save('ended');
    if (session.status === 'complete') {
      // The student took a payment number and pays it later, so the seat waits as long as the number is valid.
      const until = new Date(session.paymentIntent?.nextAction?.displayVoucherDetails?.expiresAt ?? NaN).getTime();
      const hold = Math.min(until > now ? until : now + 2 * DAY, now + 7 * DAY);
      if (row.order_status === 'waiting' && hold > row.hold_until)
        await db.prepare('UPDATE orders SET hold_until = ? WHERE id = ?').bind(hold, row.order_id).run();
      return save('pending');
    }
    return row.status;
  });

/** Asks XPay about one payment and writes down the answer. */
export async function refresh(db: Db, settings: XpaySettings, payment: CardPayment) {
  if (!payment.session_id || (payment.live === 1) !== settings.live) return payment.status;
  const answer = await getSession(settings, payment.session_id);
  return 'value' in answer ? ((await settle(db, answer.value)) ?? payment.status) : payment.status;
}

/** Closes unpaid payment pages, so that nobody pays for a booking that was cancelled or paid another way. */
export async function closePages(db: Db, settings: XpaySettings | null, orderId: number) {
  if (!settings) return;
  const { results } = await db
    .prepare("SELECT * FROM card_payments WHERE order_id = ? AND status = 'open' AND live = ?")
    .bind(orderId, settings.live ? 1 : 0)
    .all<CardPayment>();
  for (const payment of results) {
    const answer = await expireSession(settings, payment.session_id!);
    if ('value' in answer) await settle(db, answer.value);
    else await refresh(db, settings, payment); // It may have been paid a moment ago.
  }
}

export type PayProblem = 'closed' | 'lost' | 'pending' | 'busy' | 'unreachable';
/** Opens XPay's page for a booking, or gives the page that is already open. */
export async function startPayment(
  db: Db,
  settings: XpaySettings,
  user: User,
  code: string,
  returnTo: string,
  now = Date.now(),
): Promise<{ url: string } | { problem: PayProblem }> {
  const find = () =>
    db
      .prepare('SELECT orders.*, courses.title FROM orders JOIN courses ON courses.id = orders.course_id WHERE code = ? AND user_id = ?')
      .bind(code, user.id)
      .first<Order & { title: string }>();
  const order = await find();
  if (!order || order.status !== 'waiting' || order.amount_egp <= 0) return { problem: 'closed' };
  const present = await currentPayment(db, order.id);
  if (present?.status === 'paid') return { problem: 'closed' };
  if (present?.status === 'pending') return { problem: 'pending' };
  // A page is offered again while it has some minutes left. One page cannot be paid twice.
  const usable = (payment: CardPayment) =>
    (payment.live === 1) === settings.live && payment.created_at >= settings.savedAt && payment.created_at > now - (sessionMinutes - 10) * MINUTE;
  if (present && usable(present) && isPayPage(settings, present.url)) return { url: present.url };
  if (present) {
    await closePages(db, settings, order.id);
    if ((await find())?.status !== 'waiting') return { problem: 'closed' };
  }

  const claim = await db.transaction(async (db) => {
    // The same order of locks as in placeOrder, so that the last seat cannot be taken while someone pays for it.
    const date =
      order.date_id === null
        ? null
        : await db.prepare('SELECT seats FROM course_dates WHERE id = ? FOR UPDATE').bind(order.date_id).first<{ seats: number }>();
    const locked = await db.prepare('SELECT status, hold_until FROM orders WHERE id = ? FOR UPDATE').bind(order.id).first<Pick<Order, 'status' | 'hold_until'>>();
    if (locked?.status !== 'waiting') return { problem: 'closed' as const };
    if (date && locked.hold_until <= now) {
      const others = await db
        .prepare(
          `SELECT count(*) AS taken FROM orders WHERE date_id = ? AND id <> ?
           AND (status IN ('reported', 'confirmed') OR (status = 'waiting' AND hold_until > ?))`,
        )
        .bind(order.date_id, order.id, now)
        .first<{ taken: number }>();
      if (others!.taken >= date.seats) return { problem: 'lost' as const };
    }
    const hold = now + (sessionMinutes + 5) * MINUTE;
    if (locked.hold_until < hold) await db.prepare('UPDATE orders SET hold_until = ? WHERE id = ?').bind(hold, order.id).run();
    // Pressing the button twice, or again after a lost answer, asks XPay for the same page.
    const asked = await db.prepare("SELECT * FROM card_payments WHERE order_id = ? AND status IN ('new', 'open') ORDER BY id DESC LIMIT 1").bind(order.id).first<CardPayment>();
    if (asked && usable(asked)) {
      if (asked.status === 'open' && isPayPage(settings, asked.url)) return { url: asked.url };
      if (asked.status === 'new') return { id: asked.id, key: asked.request_key };
    }
    const key = randomUUID();
    const { id } = await db
      .prepare("INSERT INTO card_payments (order_id, live, request_key, amount_egp, status, created_at) VALUES (?, ?, ?, ?, 'new', ?)")
      .bind(order.id, settings.live ? 1 : 0, key, order.amount_egp, now)
      .run();
    return { id, key };
  });
  if ('problem' in claim) return { problem: claim.problem! };
  if ('url' in claim) return { url: claim.url! };

  const answer = await createSession(settings, { code, title: order.title, amount: order.amount_egp, returnTo }, claim.key);
  const end = () => db.prepare("UPDATE card_payments SET status = 'ended' WHERE id = ? AND status = 'new'").bind(claim.id).run();
  if ('failure' in answer) {
    if (answer.failure === 'busy' || answer.failure === 'unreachable') return { problem: answer.failure };
    await end();
    return { problem: 'unreachable' };
  }
  const session = answer.value;
  // Nobody is sent to a page that asks for another amount or is not XPay's.
  if (
    typeof session.id !== 'string' || !isPayPage(settings, session.url) || session.livemode !== settings.live ||
    session.amountTotal !== order.amount_egp * 100 || session.currency !== 'EGP'
  ) {
    console.error('XPay opened a page that does not match the booking.');
    await end();
    return { problem: 'unreachable' };
  }
  await db
    .prepare("UPDATE card_payments SET session_id = ?, url = ?, status = 'open' WHERE id = ? AND status = 'new'")
    .bind(session.id, session.url, claim.id)
    .run();
  return { url: session.url };
}

/** For the admin: every payment page that matters, by booking. */
export async function adminPayments(db: Db) {
  const { results } = await db
    .prepare("SELECT * FROM card_payments WHERE status IN ('open', 'pending', 'paid') ORDER BY id DESC LIMIT 600")
    .all<CardPayment>();
  return Map.groupBy(results, ({ order_id }) => order_id);
}
export const paymentById = (db: Db, id: number) => db.prepare('SELECT * FROM card_payments WHERE id = ?').bind(id).first<CardPayment>();
export const clearAttention = (db: Db, id: number) => db.prepare("UPDATE card_payments SET attention = '' WHERE id = ?").bind(id).run();
