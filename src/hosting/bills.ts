/** Bills for services. A visitor makes one by ordering a package with a price, and the admin makes them for agreed work. */
import { randomBytes } from 'node:crypto';
import type { Db, Queries } from '../academy/types.ts';
import type { Package } from './services.ts';

export type Currency = 'USD' | 'EGP';
export interface Bill {
  id: number;
  token: string;
  request_id: number | null;
  name: string;
  company: string;
  email: string;
  details: string;
  currency: Currency;
  amount: number;
  status: 'waiting' | 'reported' | 'paid' | 'cancelled';
  payment_ref: string;
  told: 0 | 1;
  created_at: number;
  paid_at: number | null;
}
export const billCode = (id: number) => `RB-${id}`;
export const billPath = ({ token }: Pick<Bill, 'token'>) => `/bill/${token}`;
export const showAmount = ({ currency, amount }: Pick<Bill, 'currency' | 'amount'>, locale = 'en') => `${currency} ${amount.toLocaleString(locale)}`;

/** What these packages cost to start: the one-time price and the first month. Null unless each has a price, all in one currency. */
export function startPrice(packages: Package[]): Pick<Bill, 'details' | 'currency' | 'amount'> | null {
  const [first] = packages;
  if (!first || packages.some((item) => item.currency !== first.currency || !(item.once_price || item.month_price))) return null;
  const { currency } = first;
  const line = (name: string, amount: number, what: string) => `${name}, ${what}: ${showAmount({ currency, amount })}`;
  return {
    currency,
    amount: packages.reduce((sum, item) => sum + (item.once_price ?? 0) + (item.month_price ?? 0), 0),
    details: packages
      .flatMap(({ name, covers, once_price, month_price }) => {
        const full = covers ? `${name} (${covers})` : name;
        return [...(once_price ? [line(full, once_price, 'one time')] : []), ...(month_price ? [line(full, month_price, 'first month')] : [])];
      })
      .join('\n'),
  };
}

type NewBill = Pick<Bill, 'name' | 'company' | 'email' | 'details' | 'currency' | 'amount' | 'request_id'>;
export async function addBill(db: Queries, bill: NewBill, now = Date.now()): Promise<Bill> {
  const { id } = await db
    .prepare('INSERT INTO bills (token, request_id, name, company, email, details, currency, amount, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(randomBytes(16).toString('hex'), bill.request_id, bill.name, bill.company, bill.email, bill.details, bill.currency, bill.amount, now)
    .run();
  return (await billById(db, id))!;
}

export const billById = (db: Queries, id: number) => db.prepare('SELECT * FROM bills WHERE id = ?').bind(id).first<Bill>();
export const billByToken = async (db: Queries, token: string) =>
  /^[0-9a-f]{32}$/.test(token) ? db.prepare('SELECT * FROM bills WHERE token = ?').bind(token).first<Bill>() : null;
export const allBills = async (db: Db) =>
  (await db.prepare("SELECT * FROM bills ORDER BY field(status, 'reported', 'waiting', 'paid', 'cancelled'), id DESC LIMIT 300").all<Bill>()).results;

/** Reads the admin's form for a new bill. Returns the problem in words when something is missing. */
export function readBill(form: FormData): Omit<NewBill, 'request_id'> | string {
  const line = (name: string, max: number) => String(form.get(name) ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
  const details = String(form.get('details') ?? '').replace(/\r\n/g, '\n').trim();
  const currency = form.get('currency');
  const [name, email, amount] = [line('name', 100), line('email', 254), line('amount', 20)];
  if (!name) return 'Enter the name of the client.';
  if (!/^[^\s@<>(),;:"\\]+@[^\s@<>(),;:"\\]+\.[^\s@<>(),;:"\\.]{2,}$/.test(email)) return 'Enter an email address like name@company.com.';
  if (!details || details.length > 1000) return 'Write what the bill is for, in 1,000 characters or less.';
  if (currency !== 'USD' && currency !== 'EGP') return 'Choose a currency.';
  if (!/^\d+$/.test(amount) || Number(amount) < 1 || Number(amount) > 10_000_000) return 'The amount must be a whole number above 0.';
  return { name, email, company: line('company', 160), details, currency, amount: Number(amount) };
}

const change = async (db: Db, sql: string, ...values: (string | number)[]) => (await db.prepare(sql).bind(...values).run()).changes > 0;
/** The client says the money was sent with InstaPay. Only the admin can confirm that it arrived. */
export const reportBill = (db: Db, id: number, reference: string) =>
  change(db, "UPDATE bills SET status = 'reported', payment_ref = ? WHERE id = ? AND status = 'waiting'", reference, id);
export const confirmBill = (db: Db, id: number, now = Date.now()) =>
  change(db, "UPDATE bills SET status = 'paid', paid_at = ? WHERE id = ? AND status IN ('waiting', 'reported')", now, id);
export const reopenBill = (db: Db, id: number) => change(db, "UPDATE bills SET status = 'waiting' WHERE id = ? AND status = 'reported'", id);
export const cancelBill = (db: Db, id: number) => change(db, "UPDATE bills SET status = 'cancelled' WHERE id = ? AND status IN ('waiting', 'reported')", id);
