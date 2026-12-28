import type { AstroCookies } from 'astro';

/** The site sets cookies only for signing in. This one keeps someone signed in. */
export const sessionCookie = '__Host-session';
const options = { path: '/', httpOnly: true, secure: true, sameSite: 'lax' } as const;

export const setSession = (cookies: AstroCookies, { token, expiresAt }: { token: string; expiresAt: number }) =>
  cookies.set(sessionCookie, token, { ...options, expires: new Date(expiresAt) });
export const clearSession = (cookies: AstroCookies) => cookies.delete(sessionCookie, options);

/** Lives for a few minutes, between an admin's password and code. It opens no page by itself. */
export const stepCookie = '__Host-login-step';
export const setStep = (cookies: AstroCookies, { token, expiresAt }: { token: string; expiresAt: number }) =>
  cookies.set(stepCookie, token, { ...options, expires: new Date(expiresAt) });
export const clearStep = (cookies: AstroCookies) => cookies.delete(stepCookie, options);
