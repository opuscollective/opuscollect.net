import type { APIRoute } from 'astro';
import { askOf, chartOnly, viewData } from '@/server/insights-cache';
import { HttpError, fail } from '@/server/util';

export const prerender = false;

/**
 * GET /api/insights?v=overview|growth|engagement|retention|audience|health&range=&from=&to=&metric=&team=0
 * GET /api/insights?chart=1&metric=&range=...   one series only (switching the chart's metric)
 * Admins only, checked here on the server for every request. Counts only: see src/server/insights-data.ts.
 */
export const GET: APIRoute = async ({ locals, url }) => {
  try {
    const user = locals.user;
    if (!user) throw new HttpError(401, 'Please sign in first.');
    if (user.role !== 'admin') throw new HttpError(403, 'Admins only.');
    const ask = askOf(url.searchParams), fresh = url.searchParams.get('fresh') === '1';
    const data = url.searchParams.get('chart') === '1' ? await chartOnly(locals.runtime.env, ask, fresh) : await viewData(locals.runtime.env, ask, fresh);
    return new Response(JSON.stringify(data), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'private, no-store' } });
  } catch (e) { return fail(e); }
};
