/** Client accounts and support tickets. The rules for each package are checked here, not only on the page. */
import { createStudent } from '../academy/auth.ts';
import type { Db, Queries, User } from '../academy/types.ts';
import { allPackages, serviceOf, supported } from '../hosting/services.ts';

export const packages = ['noc', 'essential', 'professional', 'enterprise'] as const;
export type Package = (typeof packages)[number];
export type Priority = 'P1' | 'P2' | 'P3';
export const ticketStates = ['open', 'working', 'waiting', 'resolved', 'closed'] as const;
export type TicketState = (typeof ticketStates)[number];

/** Monitoring-only clients ask for devices to be added. Every other package may use all three levels. */
export const prioritiesFor = (name: string | null): readonly Priority[] =>
  name === null ? [] : name === 'noc' ? ['P3'] : ['P1', 'P2', 'P3'];

export interface Client {
  user_id: number;
  company: string;
  /** The network package. */
  package: Package | null;
  /** Website and email support packages. */
  web: string | null;
  email_package: string | null;
  status: 'pending' | 'active' | 'paused';
  created_at: number;
}
export interface Ticket {
  id: number;
  user_id: number;
  subject: string;
  priority: Priority;
  /** A network, website or email package. It also says which service the ticket is about. */
  package: string;
  status: TicketState;
  team_emailed: 0 | 1;
  created_at: number;
  updated_at: number;
}
export type TicketRow = Ticket & { company: string; name: string; email: string; phone: string };
export interface Message {
  id: number;
  author_id: number;
  body: string;
  created_at: number;
  files: { id: number; name: string; size: number }[];
}
export interface Upload {
  name: string;
  content: Buffer;
}

export const ticketCode = (id: number) => `RT-${id}`;
export const ticketId = (code: string | undefined) => Number(/^RT-(\d{4,9})$/.exec(code ?? '')?.[1] ?? 0);
export type TicketService = 'network' | 'web' | 'email';
export const ticketService = (name: string): TicketService => serviceOf(name) ?? 'network';
/** The services this client has, each with its package. */
export const clientPackages = (client: Pick<Client, 'package' | 'web' | 'email_package'>): { service: TicketService; package: string }[] => {
  const all: { service: TicketService; package: string | null }[] = [
    { service: 'network', package: client.package },
    { service: 'web', package: client.web },
    { service: 'email', package: client.email_package },
  ];
  return all.flatMap(({ service, package: name }) => (name === null ? [] : [{ service, package: name }]));
};
export const mayOpen = (client: Client | null): client is Client =>
  client?.status === 'active' && clientPackages(client).length > 0;

const clientColumns = `clients.*,
  (SELECT package FROM client_services WHERE user_id = clients.user_id AND service = 'web') AS web,
  (SELECT package FROM client_services WHERE user_id = clients.user_id AND service = 'email') AS email_package`;
export const clientOf = (db: Queries, userId: number, lock = false) =>
  db.prepare(`SELECT ${clientColumns} FROM clients WHERE user_id = ?${lock ? ' FOR UPDATE' : ''}`).bind(userId).first<Client>();

/** The name of every website and email package, by its id. */
export const packageNames = async (db: Queries): Promise<Record<string, string>> =>
  Object.fromEntries((await allPackages(db)).map(({ id, name }) => [id, name]));

const addClient = (db: Queries, userId: number, company: string, now: number) =>
  db
    .prepare('INSERT IGNORE INTO clients (user_id, company, created_at) VALUES (?, ?, ?)')
    .bind(userId, company, now)
    .run();

/** An existing account asks for support access. */
export const askForAccess = (db: Db, userId: number, company: string, now = Date.now()) =>
  addClient(db, userId, company, now);

/** Returns null when the email already has an account. */
export const createClient = (
  db: Db,
  values: { email: string; name: string; phone: string; password: string; company: string },
  now = Date.now(),
): Promise<User | null> =>
  db.transaction(async (db) => {
    const user = await createStudent(db, values, now);
    if (user) await addClient(db, user.id, values.company, now);
    return user;
  });

export const allClients = async (db: Db) =>
  (
    await db
      .prepare(
        `SELECT ${clientColumns}, users.name, users.email, users.phone,
           (SELECT count(*) FROM tickets WHERE user_id = clients.user_id) AS tickets
         FROM clients JOIN users ON users.id = clients.user_id
         ORDER BY clients.status = 'pending' DESC, clients.company LIMIT 500`,
      )
      .all<Client & Pick<User, 'name' | 'email' | 'phone'> & { tickets: number }>()
  ).results;

/** Returns the client as it was before the change, or null when nothing was changed. */
export async function setClient(db: Db, userId: number, chosen: { network?: string; web?: string; email?: string; status: string }) {
  const network = packages.find((item) => item === chosen.network) ?? null;
  const extra = {
    web: supported.web.find((item) => item === chosen.web) ?? null,
    email: supported.email.find((item) => item === chosen.email) ?? null,
  };
  const { status } = chosen;
  if (!['pending', 'active', 'paused'].includes(status)) return null;
  if (status === 'active' && !network && !extra.web && !extra.email) return null;
  return db.transaction(async (db) => {
    const before = await clientOf(db, userId, true);
    if (!before) return null;
    await db.prepare('UPDATE clients SET package = ?, status = ? WHERE user_id = ?').bind(network, status, userId).run();
    await db.prepare('DELETE FROM client_services WHERE user_id = ?').bind(userId).run();
    for (const service of ['web', 'email'] as const)
      if (extra[service])
        await db.prepare('INSERT INTO client_services (user_id, service, package) VALUES (?, ?, ?)').bind(userId, service, extra[service]).run();
    return before;
  });
}

export const limits = { subject: 160, body: 8000, files: 3, file: 5 * 1024 * 1024, all: 10 * 1024 * 1024, client: 200 * 1024 * 1024 };
export const fileTypes = [
  'log', 'txt', 'csv', 'json', 'xml', 'conf', 'cfg', 'zip', 'gz', 'tgz', '7z', 'pcap', 'pcapng', 'png', 'jpg', 'jpeg', 'pdf',
];
export type FileProblem = 'tooMany' | 'tooLarge' | 'type' | 'full';

/** Checks the files of a form and gives them safe names. */
export async function readFiles(form: FormData): Promise<Upload[] | FileProblem> {
  const files = form.getAll('files').filter((file): file is File => file instanceof File && file.size > 0);
  if (files.length > limits.files) return 'tooMany';
  if (files.some(({ size }) => size > limits.file) || files.reduce((sum, { size }) => sum + size, 0) > limits.all) return 'tooLarge';
  const uploads: Upload[] = [];
  for (const file of files) {
    const name = file.name.normalize('NFKC').replace(/[^\p{L}\p{N}._ -]+/gu, '_').replace(/^[. ]+/, '').slice(-100) || 'file';
    if (!name.includes('.') || !fileTypes.includes(name.split('.').at(-1)!.toLowerCase())) return 'type';
    uploads.push({ name, content: Buffer.from(await file.arrayBuffer()) });
  }
  return uploads;
}

async function addMessage(db: Queries, ticket: number, author: number, body: string, files: Upload[], now: number) {
  const { id } = await db
    .prepare('INSERT INTO ticket_messages (ticket_id, author_id, body, created_at) VALUES (?, ?, ?, ?)')
    .bind(ticket, author, body, now)
    .run();
  for (const { name, content } of files) {
    await db
      .prepare('INSERT INTO ticket_files (message_id, name, size, content) VALUES (?, ?, ?, ?)')
      .bind(id, name, content.length, content)
      .run();
  }
}

const roomFor = async (db: Queries, userId: number, files: Upload[]) => {
  const row = await db
    .prepare(
      `SELECT coalesce(sum(ticket_files.size), 0) AS used FROM ticket_files
       JOIN ticket_messages ON ticket_messages.id = ticket_files.message_id
       JOIN tickets ON tickets.id = ticket_messages.ticket_id WHERE tickets.user_id = ?`,
    )
    .bind(userId)
    .first<{ used: number | string }>();
  return Number(row?.used ?? 0) + files.reduce((sum, { content }) => sum + content.length, 0) <= limits.client;
};

/** Saves a ticket if the client has the service and its package allows the priority. */
export const openTicket = (
  db: Db,
  userId: number,
  values: { service: string; subject: string; body: string; priority: string; files: Upload[] },
  now = Date.now(),
): Promise<Ticket | 'refused' | 'full'> =>
  db.transaction(async (db) => {
    // Locked, so the admin cannot pause the client halfway.
    const client = await clientOf(db, userId, true);
    if (!mayOpen(client)) return 'refused';
    const name = clientPackages(client).find(({ service }) => service === values.service)?.package;
    if (!name) return 'refused';
    const priority = prioritiesFor(name).find((level) => level === values.priority);
    if (!priority) return 'refused';
    if (!(await roomFor(db, userId, values.files))) return 'full';
    const { id } = await db
      .prepare('INSERT INTO tickets (user_id, subject, priority, package, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(userId, values.subject, priority, name, now, now)
      .run();
    await addMessage(db, id, userId, values.body, values.files, now);
    return (await db.prepare('SELECT * FROM tickets WHERE id = ?').bind(id).first<Ticket>())!;
  });

export const markEmailed = (db: Db, id: number) =>
  db.prepare('UPDATE tickets SET team_emailed = 1 WHERE id = ?').bind(id).run();

const withClient = `SELECT tickets.*, clients.company, users.name, users.email, users.phone FROM tickets
  JOIN clients ON clients.user_id = tickets.user_id JOIN users ON users.id = tickets.user_id`;

/** The ticket, only for its own client or an admin. */
export const ticketFor = (db: Db, user: User, id: number) =>
  db
    .prepare(`${withClient} WHERE tickets.id = ? AND (tickets.user_id = ? OR ? = 'admin')`)
    .bind(id, user.id, user.role)
    .first<TicketRow>();

export const clientTickets = async (db: Db, userId: number) =>
  (
    await db
      .prepare("SELECT * FROM tickets WHERE user_id = ? ORDER BY status IN ('resolved', 'closed'), updated_at DESC LIMIT 200")
      .bind(userId)
      .all<Ticket>()
  ).results;

export const adminTickets = async (db: Db, closed: boolean) =>
  (
    await db
      .prepare(`${withClient} WHERE tickets.status ${closed ? '=' : '<>'} 'closed' ORDER BY ${closed ? '' : 'tickets.priority, '}tickets.updated_at DESC LIMIT 200`)
      .all<TicketRow>()
  ).results;

export async function messagesOf(db: Db, ticket: number): Promise<Message[]> {
  const { results } = await db
    .prepare('SELECT id, author_id, body, created_at FROM ticket_messages WHERE ticket_id = ? ORDER BY id')
    .bind(ticket)
    .all<Omit<Message, 'files'>>();
  const files = await db
    .prepare(
      `SELECT ticket_files.id, ticket_files.message_id, ticket_files.name, ticket_files.size FROM ticket_files
       JOIN ticket_messages ON ticket_messages.id = ticket_files.message_id WHERE ticket_messages.ticket_id = ? ORDER BY ticket_files.id`,
    )
    .bind(ticket)
    .all<{ id: number; message_id: number; name: string; size: number }>();
  return results.map((message) => ({ ...message, files: files.results.filter((file) => file.message_id === message.id) }));
}

/** A client's reply opens a resolved ticket again. A closed ticket stays closed. The admin chooses the new state. */
export const reply = (
  db: Db,
  user: User,
  id: number,
  values: { body: string; files: Upload[]; status?: string },
  now = Date.now(),
): Promise<{ from: TicketState; to: TicketState } | 'refused' | 'full'> =>
  db.transaction(async (db) => {
    const ticket = await db.prepare('SELECT * FROM tickets WHERE id = ? FOR UPDATE').bind(id).first<Ticket>();
    if (!ticket) return 'refused';
    let status: TicketState = 'open';
    if (user.role === 'admin') {
      const chosen = ticketStates.find((state) => state === values.status);
      if (!chosen) return 'refused';
      status = chosen;
    } else {
      if (ticket.user_id !== user.id || ticket.status === 'closed' || !mayOpen(await clientOf(db, user.id))) return 'refused';
      if (ticket.status === 'working') status = 'working';
      if (!(await roomFor(db, user.id, values.files))) return 'full';
    }
    if (values.body) await addMessage(db, id, user.id, values.body, values.files, now);
    await db.prepare('UPDATE tickets SET status = ?, updated_at = ? WHERE id = ?').bind(status, now, id).run();
    return { from: ticket.status, to: status };
  });

/** A file, only for the ticket's own client or an admin. */
export const fileFor = (db: Db, user: User, id: number) =>
  db
    .prepare(
      `SELECT ticket_files.name, ticket_files.content FROM ticket_files
       JOIN ticket_messages ON ticket_messages.id = ticket_files.message_id
       JOIN tickets ON tickets.id = ticket_messages.ticket_id
       WHERE ticket_files.id = ? AND (tickets.user_id = ? OR ? = 'admin')`,
    )
    .bind(id, user.id, user.role)
    .first<Upload>();

export interface Numbers {
  hotline: string;
  whatsapp: string;
}
/** Empty until the admin adds them. */
export async function urgentNumbers(db: Db): Promise<Numbers> {
  const { results } = await db
    .prepare("SELECT name, value FROM settings WHERE name IN ('support_hotline', 'support_whatsapp')")
    .all<{ name: string; value: string }>();
  const value = (name: string) => results.find((row) => row.name === name)?.value ?? '';
  return { hotline: value('support_hotline'), whatsapp: value('support_whatsapp') };
}
export const phoneNumber = (input: string) => {
  const number = input.replace(/[\s().-]/g, '');
  return number === '' || /^\+[1-9]\d{7,14}$/.test(number) ? number : null;
};
export const saveNumbers = (db: Db, { hotline, whatsapp }: Numbers) =>
  db
    .prepare("REPLACE INTO settings (name, value) VALUES ('support_hotline', ?), ('support_whatsapp', ?)")
    .bind(hotline, whatsapp)
    .run();
