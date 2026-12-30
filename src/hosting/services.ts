/** Website, email and managed network services: packages, on and off, and requests from visitors. */
import type { Db, Queries } from '../academy/types.ts';

export type Service = 'web' | 'email' | 'network';
export const services = ['web', 'email', 'network'] as const;
/** Packages a client can open tickets with. "web-build" ends at delivery, so it has no tickets. */
export const supported = {
  web: ['web-l1', 'web-l2', 'web-l3'],
  email: ['email-1', 'email-2', 'email-3', 'email-4'],
} as const;

export interface Package {
  id: string;
  name: string;
  currency: 'USD' | 'EGP';
  once_price: number | null;
  month_price: number | null;
  mailboxes: number | null;
  storage_gb: number | null;
  /** What the price covers, such as a number of devices. */
  covers: string;
  published: 0 | 1;
  position: number;
}
export const serviceOf = (id: string): Service | null => services.find((service) => id.startsWith(`${service}-`)) ?? null;
export const isSecurity = (id: string) => id.endsWith('-security');

export const priceSet = (item: Package) => item.once_price !== null || item.month_price !== null;

/** The price lines for visitors. Without a price they ask for one. */
export function priceLines(item: Package, text: { once: string; month: string; ask: string }, locale: string) {
  const line = (pattern: string, amount: number | null) =>
    amount === null ? [] : [pattern.replace('{currency}', item.currency).replace('{amount}', amount.toLocaleString(locale))];
  const lines = [...line(text.once, item.once_price), ...line(text.month, item.month_price)];
  return lines.length ? lines : [text.ask];
}

export const allPackages = async (db: Queries) =>
  (await db.prepare('SELECT * FROM service_packages ORDER BY position').all<Package>()).results;

type Switches = Record<Service, boolean>;
/** Everything is on until the admin switches it off. `pay`: visitors may order and pay for packages that have a price. */
export async function serviceSwitches(db: Queries): Promise<{ on: Switches; pay: Switches }> {
  const { results } = await db.prepare("SELECT name FROM settings WHERE value = 'off'").all<{ name: string }>();
  const off = results.map(({ name }) => name);
  const read = (start: string) => Object.fromEntries(services.map((service) => [service, !off.includes(`${start}_${service}`)])) as Switches;
  return { on: read('service'), pay: read('pay') };
}
export const servicesOn = async (db: Queries) => (await serviceSwitches(db)).on;

/** What visitors see now. */
export async function offers(db: Queries) {
  const [{ on, pay }, all] = [await serviceSwitches(db), await allPackages(db)];
  return { on, pay, packages: all.filter(({ id, published }) => published && on[serviceOf(id)!]) };
}

const priceLimit = 10_000_000;
/** An empty field is "not set". Anything that is not a whole number is a mistake. */
const whole = (input: FormDataEntryValue | null, max: number) => {
  const text = String(input ?? '').trim();
  if (text === '') return null;
  const number = Number(text);
  return /^\d+$/.test(text) && number >= 1 && number <= max ? number : undefined;
};

/** Saves one service with all its packages, or nothing. Returns the name of the package with a mistake. */
export async function saveService(db: Db, service: Service, form: FormData): Promise<string | null> {
  const packages = (await allPackages(db)).filter(({ id }) => serviceOf(id) === service);
  const rows: (string | number | null)[][] = [];
  for (const { id, name: oldName } of packages) {
    const field = (name: string) => form.get(`${id}.${name}`);
    const name = String(field('name') ?? '').replace(/\s+/g, ' ').trim();
    const currency = field('currency');
    const covers = String(field('covers') ?? '').replace(/\s+/g, ' ').trim();
    const numbers = [
      whole(field('once_price'), priceLimit),
      whole(field('month_price'), priceLimit),
      whole(field('mailboxes'), 100_000),
      whole(field('storage_gb'), 1_000_000),
    ];
    if (!name || name.length > 80 || covers.length > 160 || (currency !== 'USD' && currency !== 'EGP') || numbers.includes(undefined)) return oldName;
    rows.push([name, currency, ...(numbers as (number | null)[]), covers, field('published') ? 1 : 0, id]);
  }
  await db.transaction(async (db) => {
    for (const [name, value] of [[`service_${service}`, form.get('on')], [`pay_${service}`, form.get('pay')]] as const)
      await db.prepare('REPLACE INTO settings (name, value) VALUES (?, ?)').bind(name, value ? 'on' : 'off').run();
    for (const row of rows)
      await db
        .prepare(
          `UPDATE service_packages SET name = ?, currency = ?, once_price = ?, month_price = ?, mailboxes = ?, storage_gb = ?, covers = ?, published = ?
           WHERE id = ?`,
        )
        .bind(...row)
        .run();
  });
  return null;
}

export const requestStates = ['new', 'contacted', 'won', 'closed'] as const;
export type RequestState = (typeof requestStates)[number];
export const domainChoices = ['new', 'have', 'unsure'] as const;
export type RequestKind = 'hosting' | 'network';
export interface ServiceRequest {
  id: number;
  kind: RequestKind;
  name: string;
  company: string;
  email: string;
  phone: string;
  wanted: string;
  domain_choice: (typeof domainChoices)[number];
  domain_name: string;
  notes: string;
  /** The bill, when the visitor ordered with a price. */
  bill_id?: number | null;
  bill_status?: string | null;
  status: RequestState;
  team_emailed: 0 | 1;
  created_at: number;
}
export const requestCode = (id: number) => `RQ-${id}`;
export const requestLimits = { name: 100, company: 160, email: 254, phone: 30, domain: 253, notes: 4000 };

type Name = 'name' | 'company' | 'email' | 'phone' | 'network' | 'web' | 'web-security' | 'email-package' | 'email-security' | 'domain' | 'domain-name' | 'notes';
export type RequestValues = Record<Name, string>;
export type RequestProblem = 'name' | 'email' | 'phone' | 'wanted' | 'domain-name';

export function readRequest(form: FormData): RequestValues {
  const line = (name: Name, max: number) => String(form.get(name) ?? '').replace(/[\s\p{Cc}]+/gu, ' ').trim().slice(0, max);
  return {
    name: line('name', requestLimits.name),
    company: line('company', requestLimits.company),
    email: line('email', requestLimits.email),
    phone: line('phone', requestLimits.phone),
    network: line('network', 20),
    web: line('web', 20),
    'web-security': line('web-security', 20),
    'email-package': line('email-package', 20),
    'email-security': line('email-security', 20),
    domain: line('domain', 10),
    'domain-name': line('domain-name', requestLimits.domain).toLowerCase(),
    notes: String(form.get('notes') ?? '').replace(/\r\n/g, '\n').trim().slice(0, requestLimits.notes),
  };
}

/** Only packages that visitors can see now are accepted. */
export function checkRequest(values: RequestValues, offered: Package[]) {
  const problems: RequestProblem[] = [];
  if (!values.name) problems.push('name');
  if (!/^[^\s@<>(),;:"\\]+@[^\s@<>(),;:"\\]+\.[^\s@<>(),;:"\\.]{2,}$/.test(values.email)) problems.push('email');
  if (!/^\+?[\d ()-]{8,}$/.test(values.phone)) problems.push('phone');
  const chosen = [
    values.network,
    values.web,
    values['web-security'] && 'web-security',
    values['email-package'],
    values['email-security'] && 'email-security',
  ].filter(Boolean);
  const wanted = chosen.map((id) => offered.find((item) => item.id === id));
  if (wanted.length === 0 || wanted.includes(undefined)) problems.push('wanted');
  if (values['domain-name'] && !/^([\p{L}\p{N}]([\p{L}\p{N}-]*[\p{L}\p{N}])?\.)+\p{L}[\p{L}\p{N}-]+$/u.test(values['domain-name'])) problems.push('domain-name');
  return { problems, wanted: wanted.map((item) => item?.name).join(', '), packages: wanted.filter((item) => item !== undefined) };
}

export async function addRequest(db: Queries, values: RequestValues, wanted: string, kind: RequestKind = 'hosting', now = Date.now()): Promise<ServiceRequest> {
  const domain = domainChoices.find((choice) => choice === values.domain) ?? 'unsure';
  const { id } = await db
    .prepare(
      `INSERT INTO service_requests (kind, name, company, email, phone, wanted, domain_choice, domain_name, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(kind, values.name, values.company, values.email, values.phone, wanted, domain, values['domain-name'], values.notes, now)
    .run();
  return (await db.prepare('SELECT * FROM service_requests WHERE id = ?').bind(id).first<ServiceRequest>())!;
}
export const markRequestEmailed = (db: Db, id: number) =>
  db.prepare('UPDATE service_requests SET team_emailed = 1 WHERE id = ?').bind(id).run();

export const allRequests = async (db: Db) =>
  (
    await db
      .prepare(
        `SELECT service_requests.*, bills.id AS bill_id, bills.status AS bill_status FROM service_requests
         LEFT JOIN bills ON bills.id = (SELECT max(id) FROM bills WHERE request_id = service_requests.id)
         ORDER BY service_requests.status IN ('won', 'closed'), service_requests.id DESC LIMIT 300`,
      )
      .all<ServiceRequest>()
  ).results;

export async function setRequest(db: Db, id: number, status: string) {
  const chosen = requestStates.find((state) => state === status);
  if (!chosen) return false;
  return (await db.prepare('UPDATE service_requests SET status = ? WHERE id = ?').bind(chosen, id).run()).changes > 0;
}
/** Only a closed request can be deleted, so a new one is not lost by one wrong press. */
export const deleteRequest = async (db: Db, id: number) =>
  (await db.prepare("DELETE FROM service_requests WHERE id = ? AND status = 'closed'").bind(id).run()).changes > 0;
