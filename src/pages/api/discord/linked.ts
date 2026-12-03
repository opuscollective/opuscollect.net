import type { APIRoute } from 'astro';
import { completeLink } from '@/server/discord-link';
import { HttpError } from '@/server/util';

export const prerender = false;

/** Discord sends the member back here after they connect their own account. Ends where they were headed. */
export const GET: APIRoute = async ({ locals, url, redirect }) => {
  const back = (q: string) => redirect('/account/discord?' + q, 303);
  if (!locals.user) return redirect('/sign-in?next=/account/discord', 303);
  if (url.searchParams.get('error')) return back('note=canceled');
  try {
    const next = await completeLink(locals.runtime.env, locals.user, url.searchParams.get('code') ?? '', url.searchParams.get('state') ?? '', url.origin);
    return redirect(next + (next.includes('?') ? '&' : '?') + 'discord=connected', 303);
  } catch (e) {
    if (!(e instanceof HttpError)) console.error(e);
    return back('note=' + encodeURIComponent(e instanceof HttpError ? e.message : 'Something went wrong. Tap Connect again.'));
  }
};
