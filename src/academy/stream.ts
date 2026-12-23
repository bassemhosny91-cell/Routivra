/** Paid videos on Cloudflare Stream, through its web API. */
import type { Stream } from './types.ts';

export function openStream(account: string | undefined, token: string | undefined): Stream {
  const call = async <T>(path: string, body?: object): Promise<T> => {
    if (!account || !token) throw new Error('Cloudflare Stream is not connected.');
    const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/stream/${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
    const answer = (await response.json()) as { success: boolean; result: T };
    if (!response.ok || !answer.success) throw new Error(`Cloudflare Stream answered ${response.status}.`);
    return answer.result;
  };
  return {
    video: (id) => ({
      details: () => call<{ preview?: string }>(id),
      update: (change) => call(id, change),
      generateToken: async ({ expiresAt }) => (await call<{ token: string }>(`${id}/token`, { exp: expiresAt })).token,
    }),
  };
}
