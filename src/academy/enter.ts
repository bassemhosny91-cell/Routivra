/** The one way in after a right password. An admin goes on to the code page before getting a session. */
import type { AstroCookies } from 'astro';
import { startSession } from './auth';
import { setSession, setStep } from './cookie';
import { env } from './env';
import { nextStep } from './otp';
import type { User } from './types';

/** Returns the page to go to. */
export async function enter(cookies: AstroCookies, user: User, next: string) {
  const step = user.role === 'admin' ? await nextStep(env.DB, user, env.OTP_KEY) : null;
  if (step) {
    setStep(cookies, step);
    return `/admin/code?next=${encodeURIComponent(next)}`;
  }
  setSession(cookies, await startSession(env.DB, user));
  return next;
}
