/**
 * Markup for Online (Bogo 2026-12-23), built once and used by Home, Connections and the refresh from /api/presence,
 * so the server's first paint and a later refresh are the same elements. Rules: src/lib/online.ts; behaviour:
 * src/scripts/online.ts; styles: src/styles/online.css. A person here is the Person circle (photo, else the quiet
 * mark, never initials) with the name under it and at most one subdued line.
 */
import { faceAttrs } from './face.ts';
import { esc } from './html.ts';
import { SEAL_SVG as SEAL } from './person.ts';
import { HEADING, actionsFor, clearsWords, headingWords, joinable, statusLabel, statusShort, type Heading, type OnlineAction, type OnlinePerson, type StatusDoc } from './online.ts';

const cssUrl = (u: string) => u.replace(/["\\()\s]/g, (c) => '%' + c.charCodeAt(0).toString(16));
const bg = (u: string | null) => (u ? ` style="background-image:url(&quot;${esc(cssUrl(u))}&quot;)"` : '');
const pic = (photo: string | null, name: string) => `<span class="person__pic${photo ? '' : ' st-blank'}"${faceAttrs(name, photo)}${bg(photo)} aria-hidden="true"></span>`;
/** Three strokes that breathe while a Session is live (still when Motion is Reduced or Off). */
const WAVE = '<i class="on-wave" aria-hidden="true"><b></b><b></b><b></b></i>';

/** What the picture carries besides the face: a Session's ring and strokes, a listening cover, or the Online dot. */
function marks(p: OnlinePerson): string {
  if (p.state === 'away') return '';
  if (p.state === 'session') return WAVE;
  if (p.mode === 'dnd') return '<i class="on-dot" data-mode="dnd" aria-hidden="true"></i>';
  if (p.listening?.cover) return `<i class="on-art"${bg(p.listening.cover)} aria-hidden="true"></i>`;
  return `<i class="on-dot"${p.mode ? ` data-mode="${p.mode}"` : ''} aria-hidden="true"></i>`;
}

const dnd = (p: OnlinePerson, line: string) => (p.mode === 'dnd' && line !== 'Do Not Disturb' ? line + ' · Do Not Disturb' : line);
/** The long form, for the card and for screen readers: "Hosting · Late Night Recording", "Listening to Late Light". */
export const fullLine = (p: OnlinePerson): string => dnd(p, plainLine(p));
function plainLine(p: OnlinePerson): string {
  if (p.session) {
    if (p.session.private && !p.session.title) return 'In a private Session';
    return (p.session.hosting ? 'Hosting' : 'In Session') + (p.session.title ? ' · ' + p.session.title : '');
  }
  if (p.listening) return 'Listening to ' + p.listening.title;
  if (p.state === 'available') return 'Available to collaborate';
  return p.long || p.line || 'Online';
}

export interface CardData { pid: string; handle: string; name: string; photo: string | null; verified: boolean; role: string; state: string; line: string; sub: string; acts: OnlineAction[]; session: string; listen: { src: string; title: string; by: string; cover: string; href: string; ms: number } | null; cover: string | null; sample: boolean }
/** Everything the card needs, carried on the element (no second request when a face is pressed). */
export function cardData(p: OnlinePerson, viewer: { hosting: string | null }): CardData {
  const s = p.session;
  const sub = s && s.id ? [s.people > 1 ? s.people + ' creatives' : '', s.locked ? 'Locked' : ''].filter(Boolean).join(' · ') : p.listening ? p.listening.by : '';
  return { pid: p.pid, handle: p.handle, name: p.name, photo: p.photo, verified: p.verified, role: p.role ?? '', state: p.state, line: fullLine(p), sub, acts: actionsFor(p, viewer), session: joinable(s) ? s!.id : '', listen: p.listening ? { src: p.listening.src, title: p.listening.title, by: p.listening.by, cover: p.listening.cover ?? '', href: p.listening.href, ms: p.listening.ms } : null, cover: p.listening?.cover ?? null, sample: !!p.sample };
}

/** One person in the row. */
export function onlineItemHtml(p: OnlinePerson, viewer: { hosting: string | null }): string {
  const d = cardData(p, viewer);
  return `<li class="on-p" data-pid="${esc(p.pid)}" data-state="${esc(p.state)}"${joinable(p.session) ? ' data-join' : ''}>` +
    `<button class="on-p__b" type="button" data-on-person="${esc(JSON.stringify(d))}" aria-haspopup="dialog" aria-label="${esc(p.name + ', ' + d.line)}">` +
    `<span class="on-p__pic">${pic(p.photo, p.name)}${marks(p)}</span>` +
    `<span class="on-p__n">${esc(p.name)}</span>` +
    (p.line ? `<span class="on-p__l">${esc(p.line)}</span>` : '') +
    `</button></li>`;
}

export interface MeView { name: string; photo: string | null; status: StatusDoc | null; invisible: boolean; /** Do Not Disturb is on. */ dnd?: boolean | null; /** The live Session they host. */ hosting?: string | null; canSet: boolean }
/** The member's own picture, first in the row: the door to their status. */
export function onlineMeHtml(me: MeView, now: number): string {
  const line = me.invisible ? 'Invisible' : me.dnd ? 'Do Not Disturb' : me.hosting ? 'Hosting' : me.status ? statusShort(me.status) : me.canSet ? 'Set status' : '';
  const label = me.invisible ? 'You are invisible. Change your status' : me.dnd ? 'Do Not Disturb is on. Change your status' : me.status ? 'Your status: ' + statusLabel(me.status) + ', ' + clearsWords(me.status.until, now) + '. Change it' : 'Set your status';
  return `<li class="on-p on-p--me" data-pid="me" data-state="${me.invisible ? 'invisible' : me.hosting ? 'session' : me.status ? (me.status.k === 'available' ? 'available' : 'activity') : 'online'}">` +
    `<button class="on-p__b" type="button" data-sheet-open="on-status" aria-haspopup="dialog" aria-label="${esc(label)}">` +
    `<span class="on-p__pic">${pic(me.photo, me.name)}${me.invisible ? '<i class="on-dot on-dot--off" aria-hidden="true"></i>' : me.dnd ? '<i class="on-dot" data-mode="dnd" aria-hidden="true"></i>' : me.hosting ? '<i class="on-wave" aria-hidden="true"><b></b><b></b><b></b></i>' : me.status ? '<i class="on-dot" aria-hidden="true"></i>' : '<i class="on-plus" aria-hidden="true"></i>'}</span>` +
    `<span class="on-p__n">You</span>` +
    (line ? `<span class="on-p__l">${esc(line)}</span>` : '') +
    `</button></li>`;
}

/** The whole row's items: you, then everyone, in the order of `sortOnline`. */
export const onlineRowHtml = (me: MeView, people: OnlinePerson[], viewer: { hosting: string | null }, now: number): string =>
  onlineMeHtml(me, now) + people.map((p) => onlineItemHtml(p, viewer)).join('');

/** The words above the row. `See all` opens whoever is there: the Online tab, or every connection. */
export function onlineHeadHtml(online: number, away: number, kind: Heading = HEADING): string {
  const h = headingWords(kind, online);
  return `<h2 class="on__h">${esc(h.title)}${h.count ? ` <span class="on__n" data-online-n>${esc(h.count)}</span>` : ''}</h2>` +
    '<span class="on__off" role="status">Status unavailable</span>' +
    (online + away ? `<a class="on__all" data-online-all href="/network${online ? '?tab=online' : ''}">See all</a>` : '');
}

/** A person as a row in Connections' Online list: the same data, laid out for a list. */
export function onlineListItemHtml(p: OnlinePerson, viewer: { hosting: string | null }): string {
  const d = cardData(p, viewer);
  const acts = d.acts.filter((a) => a === 'join' || a === 'listen' || a === 'message').slice(0, 2).map((a) =>
    a === 'join' ? (p.sample ? '<button class="btn-app btn-app--sm" type="button" data-on-example>Ask to join</button>' : `<a class="btn-app btn-app--sm" href="/sessions/${esc(d.session)}">Ask to join</a>`)
      : a === 'listen' ? `<button class="btn-app btn-app--ghost btn-app--sm" type="button" data-on-listen>Listen</button>`
        : `<button class="btn-app btn-app--ghost btn-app--sm" type="button" ${p.sample ? 'data-on-example' : `data-message-handle="${esc(p.handle)}"`}>Message</button>`).join('');
  return `<li class="on-li" data-state="${esc(p.state)}" data-text="${esc((p.name + ' ' + d.line).toLowerCase())}">` +
    `<button class="on-li__who" type="button" data-on-person="${esc(JSON.stringify(d))}" aria-haspopup="dialog">` +
    `<span class="on-p__pic">${pic(p.photo, p.name)}${marks(p)}</span>` +
    `<span class="on-li__t"><b>${esc(p.name)}${p.verified ? SEAL : ''}</b><small>${esc(d.line)}${d.sub ? ' · ' + esc(d.sub) : ''}</small></span>` +
    `</button><span class="on-li__acts">${acts}</span></li>`;
}

/** Above the conversations in Messages: only people who are here, and a press opens the conversation with them. */
export const onlineChatHtml = (p: OnlinePerson): string =>
  `<li class="on-p" data-state="${esc(p.state)}"><button class="on-p__b" type="button" data-message-handle="${esc(p.handle)}" aria-label="${esc('Message ' + p.name + ', ' + fullLine(p))}">` +
  `<span class="on-p__pic">${pic(p.photo, p.name)}${marks(p)}</span><span class="on-p__n">${esc(p.name.split(' ')[0])}</span></button></li>`;
