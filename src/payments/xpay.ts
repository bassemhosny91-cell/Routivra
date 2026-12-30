/** Talks to XPay (docs.xpay.app). Students pay on XPay's own page, so card details never reach this site. */
import { createHmac } from 'node:crypto';
import { sameText } from '../academy/auth.ts';

export const defaultApiUrl = 'https://api.xpay.app';
/** The version this code was written for. XPay keeps old versions working. */
const version = '2026-12-10';

export interface Gateway {
  apiUrl: string;
  key: string;
  live: boolean;
}
/** The parts of XPay's checkout session that the site reads. */
export interface Session {
  id: string;
  status: 'open' | 'complete' | 'expired';
  paymentStatus: 'unpaid' | 'paid' | 'no_payment_required';
  isExpired?: boolean;
  url?: string | null;
  amountTotal?: number;
  currency?: string;
  livemode: boolean;
  metadata?: Record<string, string> | null;
  paymentIntent?: {
    id: string;
    nextAction?: { displayVoucherDetails?: { expiresAt?: string | number } | null } | null;
  } | null;
}
/** refused: wrong key. forbidden: the key may not do this. busy: try again shortly. invalid: XPay did not accept the request. */
export type Failure = 'refused' | 'forbidden' | 'busy' | 'unreachable' | 'invalid';
type Answer<T> = { value: T } | { failure: Failure };

/** Tidies the address. The key is sent there, so it must be a public HTTPS name. An example such as …/payment-intents/pi_1 is cut to its start. */
export function apiUrl(input: string) {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
  if (!/^([a-z0-9-]+\.)+[a-z]{2,}$/.test(url.hostname) || /\.(local|localhost|internal)$/.test(url.hostname)) return null;
  const path = url.pathname.replace(/\/(payment-intents|checkout|account|refunds)(\/.*)?$/, '').replace(/\/+$/, '');
  return url.origin + path;
}

/** XPay's payment page is on a sister name of the API: checkout.xpay.app and api.xpay.app. */
const family = (gateway: Pick<Gateway, 'apiUrl'>) => new URL(gateway.apiUrl).hostname.split('.').slice(-2).join('.');
export const payPages = (gateway: Pick<Gateway, 'apiUrl'>) => `https://*.${family(gateway)}`;
export function isPayPage(gateway: Pick<Gateway, 'apiUrl'>, address: unknown): address is string {
  if (typeof address !== 'string' || address.length > 1000 || !URL.canParse(address)) return false;
  const url = new URL(address);
  return url.protocol === 'https:' && url.hostname.endsWith(`.${family(gateway)}`);
}

/** A secret or restricted key says itself whether it moves real money. Null when it is neither. */
export function keyMode(key: string) {
  const found = /^(?:sk|rk)_(test|live)_[\w-]{8,300}$/.exec(key);
  return found && (found[1] as 'test' | 'live');
}

async function call<T>(gateway: Pick<Gateway, 'apiUrl' | 'key'>, path: string, body?: object, requestKey?: string): Promise<Answer<T>> {
  let response: Response;
  let data: unknown;
  try {
    response = await fetch(gateway.apiUrl + path, {
      method: body ? 'POST' : 'GET',
      headers: {
        Authorization: `Bearer ${gateway.key}`,
        'X-API-Version': version,
        ...(body && { 'Content-Type': 'application/json' }),
        ...(requestKey && { 'Idempotency-Key': requestKey }),
      },
      body: body && JSON.stringify(body),
      redirect: 'error', // The key must not follow a redirect to another address.
      signal: AbortSignal.timeout(10_000),
    });
    data = await response.json();
  } catch {
    return { failure: 'unreachable' };
  }
  if (response.ok && data && typeof data === 'object') return { value: data as T };
  const { error, request_id } = (data ?? {}) as { error?: { code?: string }; request_id?: string };
  console.error(`XPay answered ${response.status} to ${path.split('/')[1]}:`, error?.code ?? 'no code', request_id ?? '');
  const { status } = response;
  if (status === 401) return { failure: 'refused' };
  if (status === 403) return { failure: 'forbidden' };
  if (status === 409 || status === 429) return { failure: 'busy' };
  return { failure: status >= 500 ? 'unreachable' : 'invalid' };
}

interface Account {
  livemode: boolean;
  livePaymentsEnabled: boolean;
  supportedCurrencies?: { code: string }[];
  apiKey?: { permissions?: string[] };
}
/** Asks XPay whether this key can take payments in EGP. Nothing is created or charged. */
export async function checkAccount(gateway: Gateway): Promise<'ok' | Failure | 'mode' | 'notActivated' | 'noEgp'> {
  const answer = await call<Account>(gateway, '/account');
  if ('failure' in answer) return answer.failure;
  const { livemode, livePaymentsEnabled, supportedCurrencies, apiKey } = answer.value;
  if (livemode !== gateway.live) return 'mode';
  if (gateway.live && !livePaymentsEnabled) return 'notActivated';
  if (!apiKey?.permissions?.includes('checkout_sessions_write')) return 'forbidden';
  if (!supportedCurrencies?.some(({ code }) => code === 'EGP')) return 'noEgp';
  return 'ok';
}

export const sessionMinutes = 60;
/** Opens a payment page. The same request key always gives the same page. No name, email or phone number is sent. */
export const createSession = (
  gateway: Gateway,
  { code, title, description, amount, currency, returnTo }: { code: string; title: string; description: string; amount: number; currency: 'EGP' | 'USD'; returnTo: string },
  requestKey: string,
) =>
  call<Session>(
    gateway,
    '/checkout/sessions',
    {
      // A price in USD is shown in USD, and the card is charged in EGP at the rate XPay shows.
      currency,
      afterCompletion: { type: 'redirect', redirect: { url: returnTo } },
      lineItems: [
        { priceData: { currency, unitAmount: amount * 100, productData: { name: title, description } }, quantity: 1 },
      ],
      // The visitor pays the price shown on this site, whatever the defaults of the XPay account are.
      feeConfig: { feesPassThrough: false, vatCollectionEnabled: false },
      metadata: { order: code },
      locale: 'en',
      expiresAfterMinutes: sessionMinutes,
    },
    requestKey,
  );

const sessionPath = (id: string) => `/checkout/sessions/${encodeURIComponent(id)}`;
export const getSession = (gateway: Gateway, id: string) => call<Session>(gateway, sessionPath(id));
export const expireSession = (gateway: Gateway, id: string) => call<Session>(gateway, `${sessionPath(id)}/expire`, {});

/** True when XPay itself sent this message in the last 5 minutes. `body` must be exactly as it arrived. */
export function isFromXpay(body: string, header: string | null, secret: string, now = Date.now()) {
  const parts = Object.fromEntries((header ?? '').split(',').map((part) => part.trim().split('=', 2)));
  const { t, v1 } = parts as { t?: string; v1?: string };
  if (!t || !v1 || !/^\d{1,12}$/.test(t) || Math.abs(now / 1000 - Number(t)) > 300) return false;
  return sameText(createHmac('sha256', secret).update(`${t}.${body}`).digest('hex'), v1);
}
