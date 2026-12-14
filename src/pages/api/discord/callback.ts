import type { APIRoute } from 'astro';
import { completeConnect } from '@/server/discord';
import { HttpError } from '@/server/util';

export const prerender = false;

/** Discord sends the member back here after they add the Opus bot to a server. Always ends on /account/discord. */
export const GET: APIRoute = async ({ locals, url, redirect }) => {
  const back = (q: string) => redirect('/account/discord?' + q, 303);
  if (!locals.user) return redirect('/sign-in?next=/account/discord', 303);
  if (url.searchParams.get('error')) return back('note=canceled');
  try {
    const name = await completeConnect(locals.runtime.env, locals.user, url.searchParams.get('code') ?? '', url.searchParams.get('state') ?? '', url.origin);
    return back('connected=' + encodeURIComponent(name));
  } catch (e) {
    if (!(e instanceof HttpError)) console.error(e);
    return back('note=' + encodeURIComponent(e instanceof HttpError ? e.message : 'Something went wrong. Tap Connect again.'));
  }
};
