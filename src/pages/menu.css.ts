/** Hides the "Web and email" menu link while the admin has both services switched off. Ordinary pages are fixed files, so they ask here. */
import type { APIRoute } from 'astro';
import { env } from '../academy/env';
import { offers, priceSet, serviceOf } from '../hosting/services';

export const prerender = false;
const wait = (ms: number) => new Promise<null>((resolve) => setTimeout(resolve, ms, null));

export const GET: APIRoute = async () => {
  let css = '';
  try {
    // Pages wait for this file, so a slow or missing database must not hold them up.
    const now = await Promise.race([offers(env.DB), wait(400)]);
    if (now && !now.on.web && !now.on.email) css += '#site-nav li:has(a[href="/web-email"]){display:none}';
    // Prices are on the managed services page then, so the other pages stop saying that visitors have to ask.
    if (now?.packages.some((item) => serviceOf(item.id) === 'network' && priceSet(item))) css += '.ask-price{display:none}';
  } catch {
    // The link stays. The page itself says what is open.
  }
  return new Response(css, { headers: { 'Content-Type': 'text/css; charset=utf-8' } });
};
