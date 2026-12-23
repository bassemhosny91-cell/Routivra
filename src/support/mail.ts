/** Sends email through the support mailbox. Message text never goes into the logs. */
import nodemailer from 'nodemailer';

export interface Mail {
  to: string;
  replyTo?: string;
  subject: string;
  text: string;
  attachments?: { filename: string; content: Buffer }[];
}
/** True only when the mail server accepted the message. */
export type Send = (mail: Mail) => Promise<boolean>;

export function openMail(settings: { from: string; company: string; host?: string; port?: string; password?: string }): Send {
  if (!settings.password) return async () => false;
  const port = Number(settings.port ?? 465);
  const transport = nodemailer.createTransport({
    host: settings.host ?? 'smtp.hostinger.com',
    port,
    secure: port === 465,
    requireTLS: port !== 465 && settings.host !== '127.0.0.1',
    auth: { user: settings.from, pass: settings.password },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });
  return async (mail) => {
    try {
      await transport.sendMail({ from: { name: settings.company, address: settings.from }, ...mail });
      return true;
    } catch (error) {
      console.error('A support email was not sent:', (error as { code?: string }).code ?? 'unknown reason');
      return false;
    }
  };
}
