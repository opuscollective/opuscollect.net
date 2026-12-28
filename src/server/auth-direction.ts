/** Which of the three sign-in refinements a page wears (lib/auth-directions.ts). Always D2 where the lab pages are closed. */
import type { AstroGlobal } from 'astro';
import { DIR_COOKIE, directionFor } from '@/lib/auth-directions';
import { labOpen } from '@/lib/private-access';

export const authDirection = (a: Pick<AstroGlobal, 'locals' | 'url' | 'cookies'>) => {
  const open = labOpen('/lab/sign-in', 'GET', a.locals.runtime.env.SITE_ENV);
  return { open, dir: directionFor({ open, asked: a.url.searchParams.get('d'), kept: a.cookies.get(DIR_COOKIE)?.value }) };
};
