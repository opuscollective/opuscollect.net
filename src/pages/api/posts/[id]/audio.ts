import type { APIRoute } from 'astro';
import { servePostAudio } from '@/server/feed';

export const prerender = false;

/** A post's audio. Members only; the permission is read on every request (src/server/feed.ts). */
export const GET: APIRoute = ({ locals, params, request }) => servePostAudio(locals.runtime.env, locals.user ?? null, params.id ?? '', request);
