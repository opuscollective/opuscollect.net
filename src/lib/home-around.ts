/**
 * The parts of Home that come after its first paint (Bogo 2027-01-01): what to go on with, people to meet, sounds that
 * want somebody, paid work. Words, order and markup only; the facts are src/server/home-around.ts and, for what only this
 * device knows (a sound half heard, words not sent, a recording not uploaded), src/scripts/home.ts.
 */
import { esc } from './html.ts';
import { bgOf, PLAY } from './person-card.ts';
import { facePic } from './person.ts';

export type ContinueKind = 'listen' | 'recording' | 'draft' | 'sound' | 'shared' | 'session';
/** One thing to go back to. `key` is what "not now" remembers; `faces` stand in for a picture when it is about people. */
export interface ContinueItem { key: string; kind: ContinueKind; title: string; line: string; href: string; img?: string; faces?: (string | null)[]; at: number; /** How far in, 0 to 1. */ f?: number }
const WEIGHT: Record<ContinueKind, number> = { recording: 0, listen: 1, draft: 2, session: 3, shared: 4, sound: 5 };
export const CONTINUE_MAX = 3;
/** Nothing twice, nothing put away, what would be lost first, then the newest of each kind. */
export function pickContinue(items: ContinueItem[], away: string[] = [], max = CONTINUE_MAX): ContinueItem[] {
  const seen = new Set(away);
  return [...items].sort((a, b) => WEIGHT[a.kind] - WEIGHT[b.kind] || b.at - a.at).filter((i) => !seen.has(i.key) && !!seen.add(i.key)).slice(0, max);
}
const X = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg>';
const ICON: Partial<Record<ContinueKind, string>> = {
  recording: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V7a3 3 0 0 0-3-3zM6 11.500a6 6 0 0 0 12 0M12 17.500V21"/></svg>',
  draft: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 19h3.500L19 8.500 15.500 5 5 15.500zM13 7.500l3.500 3.500"/></svg>',
};
const DO: Partial<Record<ContinueKind, string>> = { listen: ' data-cont-play', draft: ' data-cont-draft' };
export function continueHtml(items: ContinueItem[]): string {
  if (!items.length) return '';
  return `<div class="hc__h"><h2>Continue</h2></div><ul class="hc__l" role="list">${items.map((i) => {
    const pic = i.faces?.length ? `<span class="hc__f" data-n="${Math.min(3, i.faces.length)}">${i.faces.slice(0, 3).map((f) => facePic(f)).join('')}</span>` : `<span class="hc__p"${i.img ? bgOf(i.img) : ''}>${i.kind === 'listen' ? PLAY : i.img ? '' : ICON[i.kind] ?? ''}</span>`;
    return `<li class="hc__c" data-cont="${esc(i.key)}"><a class="hc__a" href="${esc(i.href)}"${DO[i.kind] ?? ''}>${pic}<span class="hc__t"><b>${esc(i.title)}</b><span>${esc(i.line)}</span>${i.f !== undefined ? `<i class="hc__bar" aria-hidden="true"><i style="transform:scaleX(${Math.max(0.02, Math.min(1, i.f)).toFixed(3)})"></i></i>` : ''}</span></a>` +
      `<button class="hc__x" type="button" data-cont-x aria-label="Remove ${esc(i.title)} from Continue">${X}</button></li>`;
  }).join('')}</ul>`;
}

export interface MeetPerson { handle: string; name: string; photo: string | null; role: string; why: string; verified: boolean }
/** One person: their face opens them, the button asks. The same markup stands in the right column and in the feed. */
const meetHtml = (p: MeetPerson, can: boolean) => `<li class="hm-p" data-meet-p="${esc(p.handle)}"><button class="hm-p__a" type="button" data-person="${esc(p.handle)}" data-name="${esc(p.name)}" data-role="${esc(p.role)}"${p.photo ? ` data-photo="${esc(p.photo)}"` : ''}>` +
  `${facePic(p.photo, '', p.verified, p.name)}<span class="hm-p__t"><b>${esc(p.name)}</b><span>${esc(p.role)}</span>${p.why ? `<span>${esc(p.why)}</span>` : ''}</span></button>` +
  (can ? `<button class="btn-app btn-app--soft btn-app--sm hm-p__go" type="button" data-meet="${esc(p.handle)}" aria-label="Connect with ${esc(p.name)}">Connect</button>` : '') + '</li>';
export const meetRowHtml = (list: MeetPerson[], can: boolean): string => list.length
  ? `<div class="hm__h"><h2>People to meet</h2><a class="see-all" href="/search?scope=people">See all</a></div><ul class="hm__l" role="list" data-rubber-row>${list.map((p) => meetHtml(p, can)).join('')}</ul>` : '';

export interface AroundSound { id: string; href: string; title: string; by: string; handle: string; cover: string; src: string; ms: number; needs: string; why: string }
export const soundsHtml = (list: AroundSound[]): string => list.length
  ? `<div class="hm__h"><h2>Looking for someone</h2><a class="see-all" href="/sounds">See all</a></div><ul class="hs__l" role="list">${list.map((s) => `<li class="hs__c"><button class="hs__p"${bgOf(s.cover)} type="button" data-around-play data-src="${esc(s.src)}" data-title="${esc(s.title)}" data-by="${esc(s.by)}" data-cover="${esc(s.cover)}" data-href="${esc(s.href)}" data-ms="${s.ms}" aria-label="Play ${esc(s.title)}">${PLAY}</button>` +
    `<a class="hs__a" href="${esc(s.href)}"><b>${esc(s.title)}</b><span>${esc(s.by)}</span><span>${esc(s.needs || s.why)}</span></a></li>`).join('')}</ul>` : '';

export interface AroundOffer { href: string; title: string; line: string; photo: string | null; name: string }
export const offersHtml = (list: AroundOffer[]): string => list.length
  ? `<div class="hm__h"><h2>Opportunities <span class="paid">Paid</span></h2><a class="see-all" href="/services">See all</a></div><ul class="fd-rows" role="list">${list.map((o) => `<li class="fd-row"><a href="${esc(o.href)}">${facePic(o.photo, '', false, o.name)}<span class="fd-row__t"><b>${esc(o.title)}</b><span>${esc(o.line)}</span></span></a></li>`).join('')}</ul>` : '';

/** The same person, or the same sound, is offered once in a visit, and never somebody they just asked. */
export const fresh = <T,>(list: T[], key: (x: T) => string, seen: ReadonlySet<string>): T[] => list.filter((x) => !seen.has(key(x)));
