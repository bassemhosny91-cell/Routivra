import { env } from './academy/env';
import { notFound } from './academy/links';
import { defineMiddleware } from 'astro:middleware';
import { sessionUser } from './academy/auth';
import { sessionCookie } from './academy/cookie';

/** These check for themselves who may use them. */
const openPages = ['/admin/setup', '/admin/code'];

/** Runs before every page that is made on demand. Ordinary pages are files and skip it. */
export const onRequest = defineMiddleware(async (context, next) => {
  context.locals.user = null;
  if (context.isPrerendered) return next();

  const token = context.cookies.get(sessionCookie)?.value;
  if (token) context.locals.user = await sessionUser(env.DB, token);

  // Every /admin page is closed here, so a new page cannot be left open by mistake.
  const { routePattern } = context;
  if (routePattern.startsWith('/admin') && !openPages.includes(routePattern)) {
    if (!context.locals.user) return context.redirect('/academy/login?next=/admin', 303);
    if (context.locals.user.role !== 'admin') return notFound();
  }

  const response = await next();
  response.headers.set('Cache-Control', 'private, no-store');
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  response.headers.set('Content-Security-Policy', "frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
  return response;
});
