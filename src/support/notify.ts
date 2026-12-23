/** The emails about client accounts and tickets. Each function says whether the email was sent. */
import type { Send } from './mail.ts';
import { ticketCode, type Client, type Ticket, type TicketState, type Upload } from './tickets.ts';

export interface Sender {
  send: Send;
  team: string;
  company: string;
  /** Start of the site's address. */
  origin: string;
}
type Person = { name: string; email: string; phone: string };
const lines = (...parts: (string | false)[]) => parts.filter((part) => part !== false).join('\n');

export const tellTeamNewClient = ({ send, team, origin }: Sender, person: Person, company: string) =>
  send({
    to: team,
    subject: `New client account to check: ${company}`,
    text: lines(`${person.name} (${person.email}, ${person.phone}) asks for support access for ${company}.`, '', 'Check that this person belongs to the client, then set the package:', `${origin}/admin/clients`),
  });

export const tellClientAccess = ({ send, team, company, origin }: Sender, person: Person, packageName: string) =>
  send({
    to: person.email,
    replyTo: team,
    subject: `Your ${company} support account is open`,
    text: lines(`Hello ${person.name},`, '', `You can now open support tickets. Your package: ${packageName}.`, '', `${origin}/support`, '', company),
  });

export const tellTeamNewTicket = ({ send, team, origin }: Sender, ticket: Ticket, client: Client, person: Person, body: string, files: Upload[]) =>
  send({
    to: team,
    replyTo: person.email,
    subject: `[${ticketCode(ticket.id)}] ${ticket.priority} ${client.company}: ${ticket.subject}`,
    text: lines(
      `Ticket: ${ticketCode(ticket.id)}`, `Priority: ${ticket.priority}`, `Client: ${client.company}`, `Package: ${ticket.package}`,
      `Contact: ${person.name}, ${person.email}, ${person.phone}`, `Subject: ${ticket.subject}`, '', body, '',
      `Answer the client here: ${origin}/admin/tickets/${ticketCode(ticket.id)}`,
    ),
    attachments: files.map(({ name, content }) => ({ filename: name, content })),
  });

const follow = (origin: string, id: number) => `Read or answer it here: ${origin}/support/ticket/${ticketCode(id)}`;

export const tellClientNumber = ({ send, team, company, origin }: Sender, ticket: Ticket, person: Person) =>
  send({
    to: person.email,
    replyTo: team,
    subject: `[${ticketCode(ticket.id)}] We received your ticket: ${ticket.subject}`,
    text: lines(`Hello ${person.name},`, '', `Your ticket number is ${ticketCode(ticket.id)}.`, `Priority: ${ticket.priority}`, `Subject: ${ticket.subject}`, '', 'An engineer will look at it during support hours.', follow(origin, ticket.id), '', company),
  });

export const tellTeamReply = ({ send, team, origin }: Sender, ticket: Ticket, companyName: string, person: Person, body: string, files: Upload[]) =>
  send({
    to: team,
    replyTo: person.email,
    subject: `[${ticketCode(ticket.id)}] New message from ${companyName}: ${ticket.subject}`,
    text: lines(`${person.name} wrote:`, '', body, '', `Answer the client here: ${origin}/admin/tickets/${ticketCode(ticket.id)}`),
    attachments: files.map(({ name, content }) => ({ filename: name, content })),
  });

/** The client hears about every comment, and when a ticket becomes resolved or closed. */
export const clientShouldHear = (change: { from: TicketState; to: TicketState }, comment: string) =>
  comment !== '' || (change.from !== change.to && (change.to === 'resolved' || change.to === 'closed'));

export const tellClientUpdate = ({ send, team, company, origin }: Sender, ticket: Ticket, change: { from: TicketState; to: TicketState }, person: Person, comment: string) => {
  const ended = change.from !== change.to && (change.to === 'resolved' || change.to === 'closed') ? change.to : null;
  return send({
    to: person.email,
    replyTo: team,
    subject: `[${ticketCode(ticket.id)}] ${ended ? `Your ticket is ${ended}` : 'New comment from our engineer'}: ${ticket.subject}`,
    text: lines(
      `Hello ${person.name},`, '',
      ended ? `Ticket ${ticketCode(ticket.id)} is now ${ended}.` : `There is a new comment on ticket ${ticketCode(ticket.id)}.`,
      comment !== '' && `\n${comment}`,
      ended === 'resolved' && '\nIf the problem is still there, add a message to the ticket and it opens again.',
      '', follow(origin, ticket.id), '', company,
    ),
  });
};
