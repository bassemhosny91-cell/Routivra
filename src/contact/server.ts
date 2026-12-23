/**
 * Server side of the contact form.
 *
 * Not connected yet: it needs a host and a delivery method. Once Bassem has
 * chosen both, an endpoint at /api/contact calls handleContact() with a
 * `deliver` function. Never log or store the message here.
 */
import { validate, type ContactMessage } from './validate.ts';

/** Must throw if the message was not accepted for delivery. */
export type Deliver = (message: ContactMessage) => Promise<void>;

const MAX_BYTES = 40_000;
/** People need longer than this to fill in the form. Simple bots do not. */
const MIN_FILL_MS = 3_000;

const reply = (status: number, body: Record<string, unknown>) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const refuse = (status: number) => reply(status, { sent: false });

export async function handleContact(request: Request, deliver: Deliver): Promise<Response> {
  if (request.method !== 'POST') return refuse(405);
  if (request.headers.get('origin') !== new URL(request.url).origin) return refuse(403);
  if (!request.headers.get('content-type')?.startsWith('application/json')) return refuse(415);
  if (Number(request.headers.get('content-length')) > MAX_BYTES) return refuse(413);

  let input: Record<string, unknown>;
  try {
    const body = await request.text();
    if (body.length > MAX_BYTES) return refuse(413);
    const parsed: unknown = JSON.parse(body);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return refuse(400);
    input = parsed as Record<string, unknown>;
  } catch {
    return refuse(400);
  }

  // Spam checks: a hidden field that people never see, and the time taken.
  if (input.website) return refuse(400);
  if (typeof input.fillMs !== 'number' || !(input.fillMs >= MIN_FILL_MS)) return refuse(400);

  const result = validate(input);
  if (!result.ok) return reply(422, { sent: false, problems: result.problems });

  try {
    await deliver(result.message);
  } catch {
    return refuse(502);
  }
  return reply(200, { sent: true });
}
