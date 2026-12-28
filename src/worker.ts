/**
 * Worker entry. Astro handles every request, except the Global Chat socket, which is upgraded
 * here (before Astro) and handed to the GlobalChat Durable Object with the member's identity.
 */
import type { SSRManifest } from 'astro';
import { App } from 'astro/app';
import { handle } from '@astrojs/cloudflare/handler';
import { GlobalChat } from './server/chat-room';
import { chatIdentity, room, userIdFromRequest } from './server/chat';
import { getParty, canView, partyRoom, roomOpen } from './server/parties';
import { sessionChannelFor, sweepRooms } from './server/discord-link';
import { sweepRoles } from './server/discord-ecosystem';
import { gatewayOn, gatewaySocket } from './server/gateway';
import { tidyPeople, wakeListener } from './server/session-sync';
import { tidyDiscordEnv, useDiscordMock } from './server/discord';
import { observe } from './server/insight-events';
import { finish, privateGate } from './server/private-gate';
import { remindSessions } from '@/server/sessions-home';
import { withLook } from './server/wear-look';
import { isRevoked } from './server/revoke';

export { GlobalChat };

export function createExports(manifest: SSRManifest) {
  const app = new App(manifest);
  return {
    default: {
      async fetch(request: Request, env: Env, ctx: import('@cloudflare/workers-types').ExecutionContext) {
        const url = new URL(request.url);
        tidyDiscordEnv(env);
        useDiscordMock(env);
        // Private early access: nothing but the entrance, joining and legal pages is served to someone who isn't a
        // signed-in member, static pages included (src/server/private-gate.ts). Runs before everything else.
        const shut = await privateGate(request, env);
        if (shut) return shut;
        // Sessions left World for a page of its own; the address it had there still arrives (links, bookmarks, old notices).
        if (url.pathname.replace(/\/$/, '') === '/world' && url.searchParams.get('show') === 'sessions') return Response.redirect(url.origin + '/sessions', 302);
        if (url.pathname === '/api/chat/socket') return chatSocket(request, env, url);
        if (url.pathname === '/api/parties/socket') return partySocket(request, env, url);
        if (url.pathname === '/api/sessions/socket') return sessionSocket(request, env, url);
        const res = await handle(manifest, app, request as never, env as never, ctx as never);
        // Opus Insights (src/server/insight-events.ts): what this request says, kept after the response is on its way.
        // Does nothing until migration 0049 is in the database.
        ctx.waitUntil(observe(env, request, res.status, res.headers.get('content-type')));
        return res.status === 101 ? res : withLook(request, env.SITE_ENV, finish(request, res as unknown as Response));
      },
      /** The timer (Bogo's OK 2026-12-03): every five minutes, empty and finished session rooms are cleared without anyone looking at Sessions. */
      async scheduled(event: { cron?: string }, env: Env, ctx: import('@cloudflare/workers-types').ExecutionContext) {
        tidyDiscordEnv(env);
        useDiscordMock(env);
        // The second timer, two minutes after the first: roles in the Opus Discord. Apart, so each has its own allowance of outside calls.
        if (event.cron?.startsWith('2-')) { ctx.waitUntil(sweepRoles(env).catch((e) => console.error('roles', e))); return; }
        ctx.waitUntil(sweepRooms(env, Date.now(), true).catch((e) => console.error('sweep', e)));
        ctx.waitUntil(wakeListener(env).catch((e) => console.error('wake', e)));
        if (new Date().getUTCHours() === 9 && new Date().getUTCMinutes() < 5) ctx.waitUntil(tidyPeople(env).catch((e) => console.error('tidy', e)));
        ctx.waitUntil(remindSessions(env).catch((e) => console.error('remind', e)));
      },
    },
    GlobalChat,
  };
}

async function chatSocket(request: Request, env: Env, url: URL) {
  if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') return new Response('Expected a WebSocket', { status: 426 });
  // Only our own pages may open a member's socket (cookies are sent cross-site on WebSocket upgrades).
  const origin = request.headers.get('origin');
  if (!origin || origin !== url.origin) return new Response('Cross-site request blocked', { status: 403 });
  if (!env.CHAT) return new Response('Chat isn’t available', { status: 503 });
  const uid = await userIdFromRequest(env.DB, request);
  if (!uid || await isRevoked(env, uid)) return new Response('Sign in first', { status: 401 });
  const id = await chatIdentity(env.DB, uid);
  if (!id) return new Response('Sign in first', { status: 401 });
  const headers = new Headers({ upgrade: 'websocket', 'x-opus-identity': encodeURIComponent(JSON.stringify(id)) });
  return room(env).fetch('https://room/socket', { headers });
}

/** A listening party's room. Members only; the room opens shortly before the start time and closes when the party ends. */
async function partySocket(request: Request, env: Env, url: URL) {
  if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') return new Response('Expected a WebSocket', { status: 426 });
  const origin = request.headers.get('origin');
  if (!origin || origin !== url.origin) return new Response('Cross-site request blocked', { status: 403 });
  if (!env.CHAT) return new Response('Parties aren’t available', { status: 503 });
  const uid = await userIdFromRequest(env.DB, request);
  const id = uid && !(await isRevoked(env, uid)) ? await chatIdentity(env.DB, uid) : null;
  if (!uid || !id) return new Response('Sign in first', { status: 401 });
  const party = await getParty(env.DB, url.searchParams.get('id') ?? '');
  if (!party || !canView(party, uid)) return new Response('Not found', { status: 404 });
  if (uid !== party.host.userId && !roomOpen(party)) return new Response('The room isn’t open', { status: 403 });
  if (party.status === 'ended' || party.status === 'canceled') return new Response('The party has ended', { status: 410 });
  const headers = new Headers({ upgrade: 'websocket', 'x-opus-identity': encodeURIComponent(JSON.stringify(id)), 'x-opus-party': party.id });
  return partyRoom(env, party.id).fetch('https://room/party/socket', { headers });
}

/**
 * A live Session page listens here for "the call changed" (src/server/gateway-room.ts). Members only, our own pages
 * only, and only for a Session this member may see; the socket carries no data, the page then asks the API.
 */
async function sessionSocket(request: Request, env: Env, url: URL) {
  if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') return new Response('Expected a WebSocket', { status: 426 });
  const origin = request.headers.get('origin');
  if (!origin || origin !== url.origin) return new Response('Cross-site request blocked', { status: 403 });
  if (!env.CHAT) return new Response('Not found', { status: 404 });
  const uid = await userIdFromRequest(env.DB, request);
  if (!uid || await isRevoked(env, uid)) return new Response('Sign in first', { status: 401 });
  // The Sessions page: "something in the list changed", whichever Session it was. It says nothing about which.
  if (url.searchParams.has('home')) return gatewayOn(env) ? gatewaySocket(env, 'home') : new Response('Not found', { status: 404 });
  const channel = await sessionChannelFor(env, uid, url.searchParams.get('id') ?? '');
  if (!channel) return new Response('Not found', { status: 404 });
  return gatewaySocket(env, channel);
}
