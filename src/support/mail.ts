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

export interface MailSettings {
  from: string;
  company: string;
  host?: string;
  port?: string;
  password?: string;
}

function connect(settings: MailSettings) {
  const port = Number(settings.port ?? 465);
  return nodemailer.createTransport({
    host: settings.host ?? 'smtp.hostinger.com',
    port,
    secure: port === 465,
    requireTLS: port !== 465 && settings.host !== '127.0.0.1',
    auth: { user: settings.from, pass: settings.password },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });
}

/** Logs in to the mail server without sending anything. */
export async function checkMail(settings: MailSettings): Promise<'ok' | 'refused' | 'unreachable'> {
  const transport = connect(settings);
  try {
    await transport.verify();
    return 'ok';
  } catch (error) {
    const { code, responseCode } = error as { code?: string; responseCode?: number };
    console.error('The mail server check failed:', code ?? 'unknown reason', responseCode ?? '');
    // Numbers from 500 are a firm no. Lower ones mean "try again later".
    return code === 'EAUTH' && (responseCode ?? 0) >= 500 ? 'refused' : 'unreachable';
  } finally {
    transport.close();
  }
}

export function openMail(settings: MailSettings): Send {
  if (!settings.password) return async () => false;
  const transport = connect(settings);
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
