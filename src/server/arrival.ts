import type { AstroGlobal } from 'astro';
import { discordFirst } from '@/lib/auth-entry';

const COOKIE = 'opus_from';
/** Whether this visitor came through the Opus Discord. It only decides the order of the two ways in; it grants nothing. */
export function cameFromDiscord(astro: Pick<AstroGlobal, 'url' | 'cookies' | 'request'>): boolean {
  const from = astro.url.searchParams.get('from');
  if (from === 'discord') astro.cookies.set(COOKIE, 'discord', { path: '/', httpOnly: true, sameSite: 'lax', secure: astro.url.protocol === 'https:', maxAge: 7 * 86_400 });
  return discordFirst({ from, remembered: astro.cookies.get(COOKIE)?.value, referrer: astro.request.headers.get('referer'), note: astro.url.searchParams.get('note') });
}
