/**
 * "Live Sessions" inside the Home feed (Bogo 2027-01-01): real Sessions only, a few posts down, one swipe row. Which
 * Sessions a member may see is decided in src/server/live-row.ts; this is the order, the words and the markup.
 */
import { esc } from './html.ts';
import { facePic } from './person.ts';

export type LiveSeat = 'invited' | 'asked' | null;
export interface LiveCard {
  id: string; title: string; host: { name: string; handle: string; photo: string | null }; /** The others in it whose pictures may be shown. */ faces: (string | null)[];
  people: number; capacity: number; lookingFor: string; place: string; seat: LiveSeat; locked: boolean; near: 'invited' | 'connection' | 'following' | null;
}
export const LIVE_ROW_MAX = 8;
/** The row stands after this many posts. */
export const AFTER = 3;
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
export function liveCardHtml(c: LiveCard): string {
  const a = liveAction(c), href = '/sessions/' + esc(c.id), faces = [c.host.photo, ...c.faces].slice(0, 3), more = c.people - faces.length;
  const btn = a.act === 'ask' ? `<button class="btn-app btn-app--sm btn-app--soft lvr__go" type="button" data-live-ask="${esc(c.id)}">${a.label}</button>`
    : `<a class="btn-app btn-app--sm ${a.act === 'join' ? '' : 'btn-app--soft '}lvr__go" href="${href}"${a.act === 'open' ? ' data-quiet' : ''}>${a.label}</a>`;
  return `<li class="lvr__c" data-live="${esc(c.id)}"><div class="lvr__top"><span class="lvr__f" aria-hidden="true">${faces.map((f) => facePic(f)).join('')}${more > 0 ? `<i>+${more}</i>` : ''}</span>` +
    `<span class="lvr__n" aria-label="${c.people} of ${c.capacity} people">${c.people} of ${c.capacity}</span></div>` +
    `<a class="lvr__t" href="${href}">${esc(c.title)}</a><p class="lvr__h">${esc(c.host.name)}</p>` +
    `<p class="lvr__k">${esc([c.lookingFor ? 'Looking for ' + c.lookingFor : c.place, c.locked ? 'Locked' : ''].filter(Boolean).join(' · ') || 'Remote')}</p>${btn}</li>`;
}
export function liveRowHtml(list: LiveCard[]): string {
  if (!list.length) return '';
  return `<section class="lvr" data-live-row aria-label="Live Sessions"><div class="lvr__head"><h2><i class="lvr__dot" aria-hidden="true"></i>Live Sessions</h2><a class="see-all" href="/world?show=sessions">See all</a></div>` +
    `<ul class="lvr__l" role="list" data-rubber-row>${list.map(liveCardHtml).join('')}</ul></section>`;
}
/** The first page of a feed with the row in its place: after the third post, or after the last when there are fewer. */
export function withLive(posts: string[], row: string, empty = ''): string {
  if (!posts.length) return row + empty;
  return posts.slice(0, AFTER).join('') + row + posts.slice(AFTER).join('');
}
