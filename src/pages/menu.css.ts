/** Hides the "Web and email" link while the admin has both services switched off. Ordinary pages are fixed files, so they ask here. */
import type { APIRoute } from 'astro';
import { env } from '../academy/env';
import { servicesOn } from '../hosting/services';

export const prerender = false;
const wait = (ms: number) => new Promise<null>((resolve) => setTimeout(resolve, ms, null));

export const GET: APIRoute = async () => {
  let hide = false;
  try {
    // Pages wait for this file, so a slow or missing database must not hold them up.
    const on = await Promise.race([servicesOn(env.DB), wait(400)]);
    hide = on !== null && !on.web && !on.email;
  } catch {
    // The link stays. The page itself says what is open.
  }
  return new Response(hide ? '#site-nav li:has(a[href="/web-email"]),footer li:has(a[href="/web-email"]){display:none}' : '', { headers: { 'Content-Type': 'text/css; charset=utf-8' } });
};
