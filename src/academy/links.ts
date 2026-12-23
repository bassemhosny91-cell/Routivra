/** After signing in, only return to our own student and admin pages. */
export const safeNext = (next: string | null) =>
  next && /^\/(academy|admin)(\/[\w-]+)*$/.test(next) ? next : '/academy/my';
export const loginFirst = (next: string) => `/academy/login?next=${encodeURIComponent(next)}`;
/** Shows the normal “page not found” page. */
export const notFound = () => new Response(null, { status: 404 });
