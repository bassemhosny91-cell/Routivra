import { env } from 'cloudflare:workers';
import type { APIRoute } from 'astro';
import { endSession } from '../../academy/auth';
import { clearSession, sessionCookie } from '../../academy/cookie';

export const prerender = false;
export const POST: APIRoute = async ({ cookies, redirect }) => {
  const token = cookies.get(sessionCookie)?.value;
  if (token) await endSession(env.DB, token);
  clearSession(cookies);
  return redirect('/academy', 303);
};
