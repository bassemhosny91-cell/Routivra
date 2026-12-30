/** The emails about client accounts and tickets. Each function says whether the email was sent. */
import type { Send } from './mail.ts';
import { billCode, billPath, showAmount, type Bill } from '../hosting/bills.ts';
import { requestCode, type ServiceRequest } from '../hosting/services.ts';
import { ticketCode, ticketService, type Client, type Ticket, type TicketState, type Upload } from './tickets.ts';

export interface Sender {
  send: Send;
  team: string;
  company: string;
  /** Start of the site's address. */
  origin: string;
}
type Person = { name: string; email: string; phone: string };
const lines = (...parts: (string | false | null)[]) => parts.filter((part) => part !== false && part !== null).join('\n');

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
      `Ticket: ${ticketCode(ticket.id)}`, `Priority: ${ticket.priority}`, `Client: ${client.company}`,
      `Service: ${{ network: 'Network', web: 'Website', email: 'Email' }[ticketService(ticket.package)]}`, `Package: ${ticket.package}`,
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

export const tellTeamNewRequest = ({ send, team, origin }: Sender, request: ServiceRequest, bill: Bill | null = null) =>
  send({
    to: team,
    replyTo: request.email,
    subject: `[${requestCode(request.id)}] ${request.kind === 'network' ? 'Managed services' : 'Website or email'} ${bill ? 'order' : 'request'} from ${request.company || request.name}`,
    text: lines(
      `Request: ${requestCode(request.id)}`, `Wanted: ${request.wanted}`,
      bill && `Bill: ${billCode(bill.id)}, ${showAmount(bill)}, not paid yet`,
      request.kind === 'hosting' && `Domain: ${{ new: 'needs a new one', have: 'already has one', unsure: 'not sure' }[request.domain_choice]}${request.domain_name && ` (${request.domain_name})`}`,
      `Name: ${request.name}`, `Company: ${request.company || 'not given'}`, `Contact: ${request.email}, ${request.phone}`,
      request.notes !== '' && `\n${request.notes}`, '', `See all requests: ${origin}/admin/requests`,
    ),
  });

export const tellClientBill = ({ send, team, company, origin }: Sender, bill: Bill) =>
  send({
    to: bill.email,
    replyTo: team,
    subject: `[${billCode(bill.id)}] Your bill from ${company}: ${showAmount(bill)}`,
    text: lines(`Hello ${bill.name},`, '', bill.details, '', `Total: ${showAmount(bill)}`, '', `See and pay the bill here: ${origin}${billPath(bill)}`, '', 'Anyone who has this link can see the bill, so share it only with the person who pays.', '', company),
  });

export const tellTeamReported = ({ send, team, origin }: Sender, bill: Bill) =>
  send({
    to: team,
    replyTo: bill.email,
    subject: `[${billCode(bill.id)}] InstaPay payment to check: ${showAmount(bill)}`,
    text: lines(`${bill.company || bill.name} says the bill was paid with InstaPay.`, `Reference: ${bill.payment_ref}`, '', `Check it in your InstaPay app, then confirm it here: ${origin}/admin/bills`),
  });

/** To the team, then to the client. Says whether the team was told. A test payment is not announced to the client. */
export async function tellPaid({ send, team, company, origin }: Sender, bill: Bill, how: 'xpay' | 'instapay' | 'test') {
  const told = await send({
    to: team,
    replyTo: bill.email,
    subject: `[${billCode(bill.id)}] ${how === 'test' ? 'TEST, no real money: ' : ''}Paid by ${bill.company || bill.name}: ${showAmount(bill)}`,
    text: lines(`Paid with ${how === 'instapay' ? 'InstaPay' : 'XPay'}.`, '', bill.details, '', `Client: ${bill.name}, ${bill.email}`, `All bills: ${origin}/admin/bills`),
  });
  if (told && how !== 'test')
    await send({
      to: bill.email,
      replyTo: team,
      subject: `[${billCode(bill.id)}] We received your payment of ${showAmount(bill)}`,
      text: lines(`Hello ${bill.name},`, '', 'Thank you. We received your payment for:', '', bill.details, '', `Total: ${showAmount(bill)}`, '', 'We will contact you about the next steps.', `Your bill: ${origin}${billPath(bill)}`, '', company),
    });
  return told;
}
