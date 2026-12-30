/** Saves what a visitor sends from a service page: a request, or an order with a bill to pay at once. */
import { openInstapay } from '../academy/courses.ts';
import type { Db, User } from '../academy/types.ts';
import { payOnline } from '../payments/settings.ts';
import { tellPaid, tellTeamNewRequest, type Sender } from '../support/notify.ts';
import { addBill, billPath, startPrice, type Bill, type Currency } from './bills.ts';
import { addRequest, markRequestEmailed, requestCode, serviceOf, type offers, type Package, type RequestKind, type RequestValues } from './services.ts';

/** How this visitor can pay now. InstaPay moves EGP only. */
export async function waysToPay(db: Db, key: Buffer | null, user: User | null) {
  const [xpay, instapay] = [await payOnline(db, key, user), await openInstapay(db)];
  return { xpay, instapay, accepts: (currency: Currency) => xpay !== null || (instapay !== null && currency === 'EGP') };
}
export type Ways = Awaited<ReturnType<typeof waysToPay>>;

/** True when this package can be ordered and paid for on the site. */
export const canOrder = (item: Package, pay: Awaited<ReturnType<typeof offers>>['pay'], ways: Ways) =>
  pay[serviceOf(item.id)!] && startPrice([item]) !== null && ways.accepts(item.currency);

/** What the visitor pays now, or null when these packages cannot be paid for here together. */
export const orderPrice = (packages: Package[], order: (item: Package) => boolean) => (packages.every(order) ? startPrice(packages) : null);

/** Saves it, tells the team, and returns the page to show next. */
export async function send(
  db: Db,
  sender: Sender,
  { values, wanted, kind, price }: { values: RequestValues; wanted: string; kind: RequestKind; price: ReturnType<typeof startPrice> },
): Promise<{ bill: string } | { sent: string }> {
  const saved = await db.transaction(async (db) => {
    const request = await addRequest(db, values, wanted, kind);
    const { name, company, email } = values;
    const bill: Bill | null = price && (await addBill(db, { ...price, name, company, email, request_id: request.id }));
    return { request, bill };
  });
  if (await tellTeamNewRequest(sender, saved.request, saved.bill)) await markRequestEmailed(db, saved.request.id);
  return saved.bill ? { bill: billPath(saved.bill) } : { sent: requestCode(saved.request.id) };
}

/** Emails the team and the client once about a bill that was paid. A failed email is tried again at the next chance. */
export async function tellPaidBills(db: Db, sender: Sender) {
  const { results } = await db.prepare("SELECT * FROM bills WHERE status = 'paid' AND told = 0 ORDER BY id LIMIT 5").all<Bill>();
  for (const bill of results) {
    const mine = (await db.prepare('UPDATE bills SET told = 1 WHERE id = ? AND told = 0').bind(bill.id).run()).changes > 0;
    if (!mine) continue;
    const payment = await db.prepare("SELECT live FROM card_payments WHERE bill_id = ? AND status = 'paid' AND attention = '' LIMIT 1").bind(bill.id).first<{ live: 0 | 1 }>();
    if (!(await tellPaid(sender, bill, payment ? (payment.live ? 'xpay' : 'test') : 'instapay')))
      await db.prepare('UPDATE bills SET told = 0 WHERE id = ?').bind(bill.id).run();
  }
}
