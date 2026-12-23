import type { APIRoute } from 'astro';
import { env } from '../../../academy/env';
import { notFound } from '../../../academy/links';
import { fileFor } from '../../../support/tickets';

export const prerender = false;
/** Always a download, never shown as a page, because clients choose what is inside. */
export const GET: APIRoute = async ({ locals, params }) => {
  const file = locals.user && /^\d{1,9}$/.test(params.id ?? '') ? await fileFor(env.DB, locals.user, Number(params.id)) : null;
  if (!file) return notFound();
  return new Response(new Uint8Array(file.content), {
    headers: {
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(file.name)}`,
    },
  });
};
