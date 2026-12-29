/** The key that encrypts the admin's login codes. The site makes it once and keeps it outside its own folder, so new versions of the site keep it. */
import { randomBytes } from 'node:crypto';
import { linkSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { otpKey } from './otp.ts';

export const keyFile = () => process.env.OTP_KEY_FILE || join(homedir(), '.routivra', 'otp-key');

const read = (file: string) => {
  try {
    return readFileSync(file, 'utf8').trim();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error; // The key is there but cannot be read. Never replace it.
  }
};

/** The file comes first, so an OTP_KEY that is added later cannot lock the phone out. Null when no key can be kept. */
export function findKey(file: string, fromHostinger: string | undefined) {
  try {
    const kept = read(file);
    if (kept !== undefined) return otpKey(kept);
    const given = otpKey(fromHostinger);
    if (given) return given;
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
    const draft = `${file}.${randomBytes(6).toString('hex')}`;
    try {
      writeFileSync(draft, randomBytes(32).toString('hex'), { flag: 'wx', mode: 0o600 });
      // Appears complete or not at all. When two copies of the site start together, the first one wins.
      linkSync(draft, file);
      console.log('Made the key for the admin login codes.');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    } finally {
      rmSync(draft, { force: true });
    }
    return otpKey(read(file));
  } catch (error) {
    console.error('The key for the admin login codes cannot be kept:', (error as NodeJS.ErrnoException).code);
    return null;
  }
}
