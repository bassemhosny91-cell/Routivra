/** Connects bookings and bills to XPay payments. Only an answer from XPay itself confirms one, never the visitor's browser. */
import { randomUUID } from 'node:crypto';
import type { Db, Order, Queries, User } from '../academy/types.ts';
import { billCode, type Bill } from '../hosting/bills.ts';
import type { XpaySettings } from './settings.ts';
import { createSession, expireSession, getSession, isPayPage, sessionMinutes, type Session } from './xpay.ts';

const MINUTE = 60_000;
const DAY = 1440 * MINUTE;
export interface CardPayment {
  id: number;
  /** A payment is for a booking or for a bill. */
  order_id: number | null;
  bill_id: number | null;
  live: 0 | 1;
  request_key: string;
  session_id: string | null;
  url: string;
  payment_intent: string;
  /** For a bill, in its own currency. */
  amount_egp: number;
  currency: 'EGP' | 'USD';
  status: 'new' | 'open' | 'pending' | 'paid' | 'ended';
  attention: '' | 'amount' | 'twice' | 'closed' | 'test';
  created_at: number;
  paid_at: number | null;
}

/** The payment that matters most now: one that is paid, waiting for the money, or still open. */
export type Owner = 'order_id' | 'bill_id';
export const currentPayment = (db: Db, id: number, owner: Owner = 'order_id') =>
  db
    .prepare(`SELECT * FROM card_payments WHERE ${owner} = ? AND status IN ('paid', 'pending', 'open') ORDER BY field(status, 'paid', 'pending', 'open'), id DESC LIMIT 1`)
    .bind(id)
    .first<CardPayment>();

/** Writes down what XPay says about a payment. Safe to repeat, in any order. `failed`: a payment for later was never made. */
export const settle = (db: Db, session: Session, failed = false, now = Date.now()) =>
  db.transaction(async (db): Promise<CardPayment['status'] | null> => {
    const row = await db
      .prepare(
        `SELECT card_payments.*, orders.code, coalesce(orders.status, bills.status) AS order_status, orders.hold_until, users.role
         FROM card_payments LEFT JOIN orders ON orders.id = card_payments.order_id LEFT JOIN users ON users.id = orders.user_id
         LEFT JOIN bills ON bills.id = card_payments.bill_id
         WHERE card_payments.session_id = ? FOR UPDATE`,
      )
      .bind(session.id)
      .first<CardPayment & { code: string | null; order_status: Order['status'] | Bill['status']; hold_until: number | null; role: User['role'] | null }>();
    if (!row) return null; // Not from this site: XPay can also take payments that did not start here.
    if (row.status === 'paid') return 'paid';
    const save = (status: CardPayment['status']) =>
      db.prepare('UPDATE card_payments SET status = ? WHERE id = ?').bind(status, row.id).run().then(() => status);

    if (session.status === 'complete' && session.paymentStatus === 'paid') {
      const right =
        session.amountTotal === row.amount_egp * 100 &&
        session.currency === row.currency &&
        session.livemode === (row.live === 1) &&
        session.metadata?.order === (row.bill_id ? billCode(row.bill_id) : row.code);
      const attention = !right
        ? 'amount'
        : !row.live && row.role === 'student'
          ? 'test'
          : row.order_status === 'confirmed' || row.order_status === 'paid'
            ? 'twice'
            : row.order_status === 'waiting' || row.order_status === 'reported'
              ? ''
              : 'closed';
      if (!attention)
        await db
          .prepare(row.bill_id ? "UPDATE bills SET status = 'paid', paid_at = ? WHERE id = ?" : "UPDATE orders SET status = 'confirmed', decided_at = ? WHERE id = ?")
          .bind(now, (row.bill_id ?? row.order_id)!)
          .run();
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
      if (row.order_id && row.hold_until !== null && row.order_status === 'waiting' && hold > row.hold_until)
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
export async function closePages(db: Db, settings: XpaySettings | null, id: number, owner: Owner = 'order_id') {
  if (!settings) return;
  const { results } = await db
    .prepare(`SELECT * FROM card_payments WHERE ${owner} = ? AND status = 'open' AND live = ?`)
    .bind(id, settings.live ? 1 : 0)
    .all<CardPayment>();
  for (const payment of results) {
    const answer = await expireSession(settings, payment.session_id!);
    if ('value' in answer) await settle(db, answer.value);
    else await refresh(db, settings, payment); // It may have been paid a moment ago.
  }
}

export type PayProblem = 'closed' | 'lost' | 'pending' | 'busy' | 'unreachable';
type Started = { url: string } | { problem: PayProblem };
interface Payable {
  owner: Owner;
  id: number;
  code: string;
  title: string;
  description: string;
  amount: number;
  currency: 'EGP' | 'USD';
  returnTo: string;
  /** Locks the booking or bill, and says why it cannot be paid now. */
  claim(db: Queries): Promise<PayProblem | null>;
}

/** Opens XPay's page, or gives the page that is already open. */
async function openPage(db: Db, settings: XpaySettings, item: Payable, now: number): Promise<Started> {
  const present = await currentPayment(db, item.id, item.owner);
  if (present?.status === 'paid') return { problem: 'closed' };
  if (present?.status === 'pending') return { problem: 'pending' };
  // A page is offered again while it has some minutes left. One page cannot be paid twice.
  const usable = (payment: CardPayment) =>
    (payment.live === 1) === settings.live && payment.created_at >= settings.savedAt && payment.created_at > now - (sessionMinutes - 10) * MINUTE;
  if (present && usable(present) && isPayPage(settings, present.url)) return { url: present.url };
  if (present) await closePages(db, settings, item.id, item.owner);

  const claim = await db.transaction(async (db) => {
    const problem = await item.claim(db);
    if (problem) return { problem };
    // Pressing the button twice, or again after a lost answer, asks XPay for the same page.
    const asked = await db.prepare(`SELECT * FROM card_payments WHERE ${item.owner} = ? AND status IN ('new', 'open') ORDER BY id DESC LIMIT 1`).bind(item.id).first<CardPayment>();
    if (asked && usable(asked)) {
      if (asked.status === 'open' && isPayPage(settings, asked.url)) return { url: asked.url };
      if (asked.status === 'new') return { id: asked.id, key: asked.request_key };
    }
    const key = randomUUID();
    const { id } = await db
      .prepare(`INSERT INTO card_payments (${item.owner}, live, request_key, amount_egp, currency, status, created_at) VALUES (?, ?, ?, ?, ?, 'new', ?)`)
      .bind(item.id, settings.live ? 1 : 0, key, item.amount, item.currency, now)
      .run();
    return { id, key };
  });
  if ('problem' in claim) return { problem: claim.problem! };
  if ('url' in claim) return { url: claim.url! };

  const answer = await createSession(settings, item, claim.key);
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
    session.amountTotal !== item.amount * 100 || session.currency !== item.currency
  ) {
    console.error('XPay opened a page that does not match what is being paid.');
    await end();
    return { problem: 'unreachable' };
  }
  await db
    .prepare("UPDATE card_payments SET session_id = ?, url = ?, status = 'open' WHERE id = ? AND status = 'new'")
    .bind(session.id, session.url, claim.id)
    .run();
  return { url: session.url };
}

/** Starts the payment of a booking. */
export async function startPayment(db: Db, settings: XpaySettings, user: User, code: string, returnTo: string, now = Date.now()): Promise<Started> {
  const order = await db
    .prepare('SELECT orders.*, courses.title FROM orders JOIN courses ON courses.id = orders.course_id WHERE code = ? AND user_id = ?')
    .bind(code, user.id)
    .first<Order & { title: string }>();
  if (!order || order.status !== 'waiting' || order.amount_egp <= 0) return { problem: 'closed' };
  const claim: Payable['claim'] = async (db) => {
    // The same order of locks as in placeOrder, so that the last seat cannot be taken while someone pays for it.
    const date =
      order.date_id === null
        ? null
        : await db.prepare('SELECT seats FROM course_dates WHERE id = ? FOR UPDATE').bind(order.date_id).first<{ seats: number }>();
    const locked = await db.prepare('SELECT status, hold_until FROM orders WHERE id = ? FOR UPDATE').bind(order.id).first<Pick<Order, 'status' | 'hold_until'>>();
    if (locked?.status !== 'waiting') return 'closed';
    if (date && locked.hold_until <= now) {
      const others = await db
        .prepare(
          `SELECT count(*) AS taken FROM orders WHERE date_id = ? AND id <> ?
           AND (status IN ('reported', 'confirmed') OR (status = 'waiting' AND hold_until > ?))`,
        )
        .bind(order.date_id, order.id, now)
        .first<{ taken: number }>();
      if (others!.taken >= date.seats) return 'lost';
    }
    const hold = now + (sessionMinutes + 5) * MINUTE;
    if (locked.hold_until < hold) await db.prepare('UPDATE orders SET hold_until = ? WHERE id = ?').bind(hold, order.id).run();
    return null;
  };
  const { id, title, amount_egp: amount } = order;
  return openPage(db, settings, { owner: 'order_id', id, code, title, description: `Booking ${code}`, amount, currency: 'EGP', returnTo, claim }, now);
}

/** Starts the payment of a bill. */
export async function startBillPayment(db: Db, settings: XpaySettings, bill: Bill, company: string, returnTo: string, now = Date.now()): Promise<Started> {
  if (bill.status !== 'waiting') return { problem: 'closed' };
  const { id, amount, currency } = bill;
  const code = billCode(id);
  const claim: Payable['claim'] = async (db) => {
    const locked = await db.prepare('SELECT status FROM bills WHERE id = ? FOR UPDATE').bind(id).first<Pick<Bill, 'status'>>();
    return locked?.status === 'waiting' ? null : 'closed';
  };
  return openPage(db, settings, { owner: 'bill_id', id, code, title: `${company} services`, description: `Bill ${code}`, amount, currency, returnTo, claim }, now);
}

/** For the admin: every payment page that matters, by booking or by bill. */
export async function adminPayments(db: Db, owner: Owner = 'order_id') {
  const { results } = await db
    .prepare(`SELECT * FROM card_payments WHERE ${owner} IS NOT NULL AND status IN ('open', 'pending', 'paid') ORDER BY id DESC LIMIT 600`)
    .all<CardPayment>();
  return Map.groupBy(results, (payment) => payment[owner]!);
}
export const paymentById = (db: Db, id: number) => db.prepare('SELECT * FROM card_payments WHERE id = ?').bind(id).first<CardPayment>();
export const clearAttention = (db: Db, id: number) => db.prepare("UPDATE card_payments SET attention = '' WHERE id = ?").bind(id).run();

/** For the admin: asks XPay about one payment, and answers in words. */
export async function askXpay(db: Db, settings: XpaySettings | null, id: number): Promise<{ done: string } | { problem: string }> {
  const payment = await paymentById(db, id);
  if (!payment || !settings || (payment.live === 1) !== settings.live) return { problem: 'This payment was made with other XPay keys. Look for it in the XPay dashboard.' };
  const status = await refresh(db, settings, payment);
  if (status === 'paid') return { done: 'XPay says it is paid.' };
  return status === 'ended' ? { done: 'XPay says it was not paid, and it can no longer be paid.' } : { problem: 'Not paid, or XPay did not answer. Nothing was changed.' };
}
/** Paid ones first, and an unpaid page only when nothing else happened. */
export const worthShowing = (list: CardPayment[] = []) => {
  const settled = list.filter(({ status }) => status !== 'open');
  return settled.length ? settled : list.slice(0, 1);
};
