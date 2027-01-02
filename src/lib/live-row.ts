/**
 * "Live now" on Home, between the tabs and the posts (Bogo 2027-01-01): real Sessions only, as large as their number
 * deserves and gone when there are none. Which Sessions a member may see is decided in src/server/live-row.ts.
 */
import { esc } from './html.ts';
import { roomArt } from './person-card.ts';

export type LiveSeat = 'invited' | 'asked' | null;
export interface LiveCard {
  id: string; title: string; host: { name: string; handle: string; photo: string | null }; /** The others in it whose pictures may be shown. */ faces: (string | null)[];
  people: number; capacity: number; lookingFor: string; place: string; seat: LiveSeat; locked: boolean; near: 'invited' | 'connection' | 'following' | null;
}
export const LIVE_ROW_MAX = 8;
const RANK = { invited: 0, connection: 1, following: 2 } as const;
/** Invitations, then connections, then people followed, then everyone else; a room with a place left first, then the fuller one. */
export function orderLive(list: LiveCard[]): LiveCard[] {
  const at = (c: LiveCard) => (c.near ? RANK[c.near] : 3), full = (c: LiveCard) => +(c.people >= c.capacity);
  return [...list].sort((a, b) => at(a) - at(b) || full(a) - full(b) || b.people - a.people || (a.id < b.id ? -1 : 1)).slice(0, LIVE_ROW_MAX);
}
/** The one thing this member can do. A public Session is joined by asking; only an invitation opens the door at once. */
export function liveAction(c: LiveCard): { label: string; act: 'join' | 'ask' | 'open' } {
  if (c.seat === 'asked') return { label: 'Asked to join', act: 'open' };
  if (c.people >= c.capacity) return { label: 'Session is full', act: 'open' };
  if (c.seat === 'invited') return { label: 'Join session', act: 'join' };
  return { label: 'Request to join', act: 'ask' };
}
/** How much room the Sessions take: one stands alone, two are a pair, from three on the first one leads. */
export const arrangement = (n: number): '1' | '2' | '3' => (n >= 3 ? '3' : n === 2 ? '2' : '1');
/** What a wide screen shows before "See all". A phone swipes through a few more. */
export const WIDE_MAX = 3, PHONE_MAX = 6;
const WAVE = '<i class="on-wave" aria-hidden="true"><b></b><b></b><b></b></i>';
export function liveCardHtml(c: LiveCard, lead = true): string {
  const a = liveAction(c), href = '/sessions/' + esc(c.id);
  const btn = a.act === 'ask' ? `<button class="btn-app btn-app--sm ${lead ? '' : 'btn-app--soft '}lvn__go" type="button" data-live-ask="${esc(c.id)}">${a.label}</button>`
    : `<a class="btn-app btn-app--sm ${a.act === 'join' ? '' : 'btn-app--soft '}lvn__go" href="${href}"${a.act === 'open' ? ' data-quiet' : ''}>${a.label}</a>`;
  return `<li class="lvn__c" data-live="${esc(c.id)}"><div class="lvn__art">${roomArt(c.id, [c.host.photo, ...c.faces])}<span class="lvn__live">${WAVE}Live</span></div>` +
    `<div class="lvn__b"><a class="lvn__t" href="${href}">${esc(c.title)}</a>` +
    `<p class="lvn__h"><button type="button" data-person="${esc(c.host.handle)}" data-name="${esc(c.host.name)}"${c.host.photo ? ` data-photo="${esc(c.host.photo)}"` : ''}>${esc(c.host.name)}</button><span aria-label="${c.people} of ${c.capacity} people">${c.people} of ${c.capacity}</span></p>` +
    `<p class="lvn__k">${esc([c.lookingFor ? 'Looking for ' + c.lookingFor : c.place, c.locked ? 'Locked' : ''].filter(Boolean).join(' · ') || 'Remote')}</p>${btn}</div></li>`;
}
/** The Sessions that are live, or nothing at all: an empty one is never said. */
export function liveRowHtml(list: LiveCard[]): string {
  if (!list.length) return '';
  return `<section class="lvn" data-live-row data-n="${arrangement(list.length)}" aria-label="Live now"><div class="lvn__head"><h2>Live now</h2>${list.length > 1 ? '<a class="see-all" href="/world?show=sessions">See all</a>' : ''}</div>` +
    `<ul class="lvn__l" role="list" data-rubber-row>${list.slice(0, PHONE_MAX).map((c, i) => liveCardHtml(c, !i || list.length < 3)).join('')}</ul></section>`;
}
