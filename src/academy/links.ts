/** After signing in, only return to our own student, client and admin pages. */
export const safeNext = (next: string | null) =>
  next && /^\/(academy|admin|support)(\/[\w-]+)*$/.test(next) ? next : '/academy/my';
export const supportLogin = (next = '/support') => `/support/login?next=${encodeURIComponent(next)}`;
export const loginFirst = (next: string) => `/academy/login?next=${encodeURIComponent(next)}`;
/** Shows the normal “page not found” page. */
export const notFound = () => new Response(null, { status: 404 });
