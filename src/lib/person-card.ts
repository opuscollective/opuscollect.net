/**
 * One person, wherever they are met (Home's Connections, a request, a suggestion, a post, a Session): what the sheet may
 * say and the one best thing to do. Pure: the facts come from src/server/person-card.ts, already cut down to what this
 * reader may see; the sheet itself is src/scripts/person-sheet.ts. Tests: tests/person-card.test.ts.
 */
import { esc } from './html.ts';
import { faceAttrs } from './face.ts';
import { SEAL_SVG as SEAL, facePic } from './person.ts';
import { soundArtUrl } from './sound-art.ts';

export type Rel = 'self' | 'none' | 'sent' | 'received' | 'connected' | 'blocked' | 'unavailable';
export type Seat = 'host' | 'in' | 'asked' | 'invited' | null;
export interface SheetSession { id: string; title: string; hosting: boolean; people: number; spots: number; place: string; need: string; faces: (string | null)[]; seat: Seat; locked: boolean; /** Private and seen from outside: only that it is happening. */ masked: boolean }
export interface SheetWork { kind: 'sound' | 'work'; id: string; title: string; line: string; art: string | null; href: string; play: { src: string; ms: number; /** A release's clip is looked up on the press. */ ask?: string } | null; peaks: number[] }
export interface Person {
  handle: string; name: string; photo: string | null; verified: boolean; role: string; more: string[]; place: string; bio: string;
  banner: { url: string; at: string } | null; /** The drawn one, as markup of our own. */ stage: string;
  /** What they are doing, as the Connections row says it. `state` is that row's word. */
  state: string; mode: string; line: string;
  rel: Rel; relId: string; follows: boolean | null; followsYou: boolean;
  works: number | null; followers: number | null; connections: number | null;
  mutual: number; faces: { name: string; photo: string | null }[];
  session: SheetSession | null; work: SheetWork | null;
  /** The live Session the READER hosts. */ hosting: string;
  /** The reader may choose what this person's alerts are. */ alerts: boolean;
  /** What they chose to share that they are playing. */ listen: { src: string; title: string; by: string; cover: string; href: string; ms: number } | null;
}
/** What is known the moment a face is pressed; the rest arrives while the sheet is opening. */
export type Glimpse = Pick<Person, 'handle' | 'name'> & Partial<Person>;

export type Do = 'edit' | 'accept' | 'decline' | 'open' | 'join' | 'ask' | 'unask' | 'full' | 'connect' | 'withdraw' | 'message' | 'start' | 'invite' | 'listen';
export interface Act { do: Do; label: string; off?: boolean }
const A = (d: Do, label: string, off = false): Act => (off ? { do: d, label, off } : { do: d, label });

/** The one action for a Session, by where this reader stands. Locked rooms still take a request: the host decides. */
export function sessionAct(s: SheetSession): Act | null {
  if (s.masked) return null;
  if (s.seat === 'host' || s.seat === 'in') return A('open', 'Open session');
  if (s.seat === 'asked') return A('unask', 'Cancel request');
  if (s.people >= s.spots) return A('full', 'Session is full', true);
  return s.seat === 'invited' ? A('join', 'Join session') : A('ask', 'Request to join');
}
/** In order: the first is filled, the second stands beside or under it. "View profile" is always the last and never in this list. */
export function actsFor(p: Person): Act[] {
  if (p.rel === 'self') return [A('edit', 'Edit profile')];
  if (p.rel === 'blocked' || p.rel === 'unavailable') return [];
  const room = p.session ? sessionAct(p.session) : null, msg = A('message', 'Message');
  if (p.rel === 'received') return [A('accept', 'Accept'), A('decline', 'Not now'), ...(room ? [room] : [])];
  const meet = p.rel === 'none' ? A('connect', 'Connect') : p.rel === 'sent' ? A('withdraw', 'Requested') : null;
  if (room) return [room, msg, ...(meet ? [meet] : [])];
  if (meet) return [meet, msg];
  // A connection who is here. Someone who asked for quiet, or who is away, is written to.
  const hear = p.listen ? [A('listen', 'Listen')] : [], here = !['away', 'session', ''].includes(p.state) && p.mode !== 'dnd' && p.mode !== 'idle';
  if (!here) return hear.length ? [msg, ...hear] : [msg];
  return [p.hosting ? A('invite', 'Invite to session') : A('start', p.state === 'available' ? 'Start a session together' : 'Start a session'), ...hear, msg];
}
/** What is happening, in one line under the name. */
export function nowWords(p: Person): string {
  const s = p.session;
  if (s?.masked) return 'In a private Session';
  if (s) return s.hosting ? 'Hosting' : 'In Session';
  return p.line;
}
export const roomWords = (s: SheetSession): string => [s.spots ? `${s.people} of ${s.spots} in` : '', s.place, s.locked ? 'Locked' : ''].filter(Boolean).join(' · ');
export function mutualWords(n: number, faces: { name: string }[]): string {
  if (!n) return '';
  const a = faces.slice(0, n > 2 ? 1 : 2).map((f) => f.name), rest = n - a.length;
  return 'You both know ' + (rest > 0 ? (a.length ? a.join(', ') + ` and ${rest} other${rest === 1 ? '' : 's'}` : `${n} people`) : a.join(' and '));
}
const short = (n: number) => (n >= 1e6 ? (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M' : n >= 1e4 ? Math.floor(n / 1e3) + 'K' : n.toLocaleString('en-US'));

/* ---------- drawn from who is there ---------- */
export const cssUrl = (u: string): string => u.replace(/["\\()\s]/g, (c) => '%' + c.charCodeAt(0).toString(16));
export const bgOf = (u: string | null | undefined): string => (u ? ` style="background-image:url(&quot;${esc(cssUrl(u))}&quot;)"` : '');
/**
 * A Session's picture, made from who is in it (Bogo 2027-01-02: "artwork must never require manual upload"): the faces of
 * the people whose pictures may be shown, side by side with the host the widest; with no photograph at all, a drawing that is
 * always the same for that Session.
 */
export function roomArt(id: string, photos: (string | null | undefined)[]): string {
  const ok = photos.filter((x): x is string => !!x).slice(0, 3);
  if (!ok.length) return `<span class="rart rart--drawn"${bgOf(soundArtUrl('open-verse', id))} aria-hidden="true"></span>`;
  return `<span class="rart" data-n="${ok.length}" aria-hidden="true">${ok.map((u) => `<i${bgOf(u)}></i>`).join('')}</span>`;
}
/** The measured strokes, few enough for a sheet. Nothing measured = nothing drawn. */
export function miniWave(peaks: number[], n = 44): string {
  if (!peaks.length) return '';
  const top = Math.max(...peaks) || 1, h = Array.from({ length: n }, (_, i) => Math.max(...peaks.slice(Math.floor((i * peaks.length) / n), Math.max(Math.floor((i * peaks.length) / n) + 1, Math.floor(((i + 1) * peaks.length) / n)))) / top);
  return `<svg class="ps-wave" viewBox="0 0 ${n * 4} 24" preserveAspectRatio="none" aria-hidden="true"><path d="${h.map((v, i) => { const r = Math.max(0.8, v * 11); return `M${i * 4 + 2} ${(12 - r).toFixed(1)}v${(r * 2).toFixed(1)}`; }).join('')}"/></svg>`;
}
export const PLAY = '<svg class="ps-play" viewBox="0 0 24 24" aria-hidden="true"><path class="a" d="M8 5.500v13l11-6.500z"/><path class="b" d="M7 5.500h3.500v13H7zM13.500 5.500H17v13h-3.500z"/></svg>';
const WAVE = '<i class="on-wave" aria-hidden="true"><b></b><b></b><b></b></i>';
/** The mark a face carries, the same as in the row. */
export const faceMark = (p: Glimpse): string => {
  const st = p.session ? 'session' : p.state ?? '';
  return st === 'session' ? WAVE : !st || st === 'away' ? '' : `<i class="on-dot"${p.mode ? ` data-mode="${esc(p.mode)}"` : ''} aria-hidden="true"></i>`;
};

/* ---------- the two layers ---------- */
export const DOT = '<i class="ps-live" aria-hidden="true"></i>';
const btn = (a: Act, cls: string) => `<button class="btn-app ${cls}" type="button" data-ps-do="${a.do}"${a.off ? ' disabled' : ''}>${esc(a.label)}</button>`;
const title = (p: Glimpse, id: string) => `<h2 id="${id}"><span>${esc(p.name)}</span>${p.verified ? SEAL : ''}</h2>`;
const BELL = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.700" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 16.500V11a6 6 0 0 1 12 0v5.500l1.500 2h-15zM10 21h4"/></svg>';
const nowLine = (p: Person) => { const w = nowWords(p); return w ? `<p class="ps-now" data-s="${p.session ? 'live' : esc(p.state)}">${p.session ? DOT : faceMark(p)}<span>${esc(w)}</span></p>` : ''; };

/** The first glance: who, what they are doing, the best thing to do next. `ready` = the facts have arrived. */
export function glanceHtml(p: Person, ready: boolean): string {
  const s = p.session && !p.session.masked ? p.session : null, m = mutualWords(p.mutual, p.faces), acts = ready ? actsFor(p) : [];
  const who = [p.role, p.place].filter(Boolean).join(' · ');
  return title(p, 'ps-h') + (who ? `<p>${esc(who)}</p>` : '') + nowLine(p) +
    (s ? `<p class="ps-room"><b>${esc(s.title)}</b><span>${esc(roomWords(s))}</span>${s.need ? `<span>Looking for ${esc(s.need)}</span>` : ''}</p>` : '') +
    (!s && m ? `<p class="ps-mut">${esc(m)}</p>` : '') +
    (ready ? `<div class="ps-acts">${acts.slice(0, 1).map((a) => btn(a, a.do === 'unask' || a.do === 'withdraw' ? 'btn-app--soft' : '')).join('')}${acts.length > 1 ? `<div class="ps-pair">${acts.slice(1).map((a) => btn(a, 'btn-app--soft')).join('')}</div>` : ''}<button class="ps-view" type="button" data-ps-more>View profile</button></div>`
      : '<div class="ps-acts" aria-hidden="true"><span class="skel ps-sk"></span><span class="skel ps-sk"></span><span class="ps-view"></span></div>');
}
/** The profile preview: who they are and one thing they made, then the whole page one press away. */
export function previewHtml(p: Person): string {
  const s = p.session && !p.session.masked ? p.session : null, w = p.work, m = mutualWords(p.mutual, p.faces);
  const nums = ([['Works', p.works, 'works'], ['Followers', p.followers, 'followers'], ['Connections', p.connections, 'connections']] as const).filter((x) => x[1] != null);
  const acts = actsFor(p), follow = p.follows !== null ? `<button class="btn-app btn-app--soft" type="button" data-ps-follow aria-pressed="${p.follows}">${p.follows ? 'Following' : 'Follow'}</button>` : '';
  const main = acts.filter((a) => !['decline', 'message'].includes(a.do)).slice(0, 1), hasMsg = acts.some((a) => a.do === 'message');
  return `<div class="ps-id">${title(p, 'ps-ph')}<p>@${esc(p.handle)}</p></div>` +
    (nums.length ? `<dl class="ps-nums">${nums.map(([l, n, k]) => `<div><dd>${short(n!)}</dd><dt>${esc(n === 1 ? l.slice(0, -1) : l)}</dt><a href="/${esc(p.handle)}#${k}" data-ps-to="/${esc(p.handle)}#${k}" aria-label="${esc(short(n!) + ' ' + l)}"></a></div>`).join('')}</dl>` : '') +
    (p.role ? `<p class="ps-role">${esc(p.role)}${p.more.length ? `<span> · ${esc(p.more.slice(0, 2).join(' · '))}${p.more.length > 2 ? ` +${p.more.length - 2}` : ''}</span>` : ''}</p>` : '') +
    (p.place || (!s && nowWords(p)) ? `<p class="ps-place">${esc(p.place)}${p.place && !s && nowWords(p) ? ' · ' : ''}${s ? '' : esc(nowWords(p))}</p>` : '') +
    (p.bio ? `<p class="ps-bio">${esc(p.bio)}</p>` : '') +
    (m ? `<p class="ps-know"><span aria-hidden="true">${p.faces.slice(0, 3).map((f) => facePic(f.photo, '', false, f.name)).join('')}</span>${esc(m)}</p>` : '') +
    (s ? `<div class="ps-ses">${roomArt(s.id, [p.photo, ...s.faces])}<div><b>${esc(s.title)}</b><small>${DOT}${esc(roomWords(s))}</small></div></div>` : '') +
    (main.length || hasMsg || follow ? `<div class="ps-row">${main.map((a) => btn(a, a.do === 'unask' || a.do === 'withdraw' ? 'btn-app--soft' : '')).join('')}${hasMsg ? btn(A('message', 'Message'), main.length ? 'btn-app--soft' : '') : ''}${follow}${p.alerts ? `<button class="btn-app btn-app--soft ps-bell" type="button" data-sheet-open="al-prefs" data-alerts-for="${esc(p.handle)}" data-name="${esc(p.name)}" aria-label="Alerts from ${esc(p.name)}">${BELL}</button>` : ''}</div>` : '') +
    (w ? `<div class="ps-work" data-ps-work><button type="button" class="ps-work__a" ${w.play ? 'data-ps-play' : `data-ps-to="${esc(w.href)}"`} aria-label="${esc((w.play ? 'Play ' : 'Open ') + w.title)}"${bgOf(w.art)}>${w.play ? PLAY : ''}</button><a href="${esc(w.href)}" data-ps-to="${esc(w.href)}"><small>${esc(w.line)}</small><b>${esc(w.title)}</b></a>${miniWave(w.peaks)}</div>` : '');
}
export const facePicOf = (p: Glimpse): string => `<span class="person__pic${p.photo ? '' : ' st-blank'}"${faceAttrs(p.name, p.photo)}${bgOf(p.photo)}></span>${faceMark(p)}`;
/** Facts not yet known are empty, so the sheet can be drawn from a glimpse. */
export const whole = (g: Glimpse): Person => ({ photo: null, verified: false, role: '', more: [], place: '', bio: '', banner: null, stage: '', state: '', mode: '', line: '', rel: 'none', relId: '', follows: null, followsYou: false, works: null, followers: null, connections: null, mutual: 0, faces: [], session: null, work: null, hosting: '', alerts: false, listen: null, ...g });
