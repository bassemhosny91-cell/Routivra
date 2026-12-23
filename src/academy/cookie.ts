import type { AstroCookies } from 'astro';

/** The only cookie on the site. It is set when someone signs in. */
export const sessionCookie = '__Host-session';
const options = { path: '/', httpOnly: true, secure: true, sameSite: 'lax' } as const;

export const setSession = (cookies: AstroCookies, { token, expiresAt }: { token: string; expiresAt: number }) =>
  cookies.set(sessionCookie, token, { ...options, expires: new Date(expiresAt) });
export const clearSession = (cookies: AstroCookies) => cookies.delete(sessionCookie, options);
