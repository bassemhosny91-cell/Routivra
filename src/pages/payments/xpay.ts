/** XPay reports payments here. Anyone can send to this address, so only signed messages count. */
import type { APIRoute } from 'astro';
import { env } from '../../academy/env';
import { tellPaidBills } from '../../hosting/order';
import { sender } from '../../support/sender';
import { settle } from '../../payments/card';
import { findXpay } from '../../payments/settings';
import { isFromXpay, type Session } from '../../payments/xpay';

export const prerender = false;
const answer = (status: number) => new Response(null, { status });

export const POST: APIRoute = async ({ request, url }) => {
  const body = await request.text();
  const settings = await findXpay(env.DB, env.OTP_KEY);
  // A refused message is sent again by XPay a few times, so a payment is not missed while the settings are being changed.
  if (!settings || settings === 'unreadable' || !settings.webhookSecret) return answer(503);
  if (!isFromXpay(body, request.headers.get('XPay-Signature'), settings.webhookSecret)) return answer(400);
  const event = JSON.parse(body) as { type?: string; data?: { object?: Session } };
  const session = event.data?.object;
  if (event.type?.startsWith('checkout.session.') && typeof session?.id === 'string') {
    const status = await settle(env.DB, session, event.type === 'checkout.session.async_payment_failed');
    if (status === 'paid') await tellPaidBills(env.DB, sender(url));
  }
  return answer(200);
};
