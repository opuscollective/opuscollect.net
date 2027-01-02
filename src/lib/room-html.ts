/**
 * The Session room, drawn from one `RoomView`. The server draws the first page with it, the browser draws every change
 * with it, and "Start Session" draws the room it just opened with it, so there is one room and never a second version.
 * Every action is a `data-do`; what each does is in src/scripts/session-room.ts. Styles: src/styles/room.css.
 */
import { esc } from './html.ts';
import { facePic } from './person.ts';
import { roomIcon as ic, type RoomIcon } from './room-icons.ts';
import { liveFor } from './session-room.ts';
import type { RoomFace, RoomPerson, RoomView } from './room-view.ts';

const first = (n: string) => n.split(' ')[0] ?? n;
const inside = (v: RoomView) => v.role === 'host' || v.role === 'in';
const open = (v: RoomView) => v.state === 'live' || v.state === 'soon';

/** How many people Discord says are in the call. */
export const inCall = (v: RoomView) => v.people.filter((p) => p.call).length + v.guests.length;
export const meInCall = (v: RoomView) => v.people.some((p) => p.you && p.call);
/** The last known call, kept while Discord hesitates, so nobody blinks out of the room. */
export function keepCall(next: RoomView, was: RoomView | null): RoomView {
  if (next.callKnown || !was?.callKnown || next.state !== 'live' || was.id !== next.id) return next;
  const by = new Map(was.people.map((p) => [p.id, p]));
  return { ...next, callKnown: true, guests: was.guests, people: next.people.map((p) => { const b = by.get(p.id); return b ? { ...p, call: b.call, muted: b.muted, deaf: b.deaf, hushed: b.hushed } : p; }) };
}

/** What stands under a name: one true thing, or nothing. */
export function personLine(v: RoomView, p: RoomPerson): string {
  const who = p.host ? 'Host' : p.you ? 'You' : '';
  if (v.state === 'live' && v.remote && v.callKnown && inside(v)) {
    if (!p.call) return who ? `${who} · not in call` : 'Not in call';
    if (p.hushed) return who ? `${who} · muted` : 'Muted by host';
  }
  return who;
}
const badge = (muted: boolean, deaf: boolean) => (deaf || muted ? `<span class="rp__mic">${ic(deaf ? 'deaf' : 'micOffOn')}<span class="sr-only">${deaf ? 'Deafened' : 'Muted'}</span></span>` : '');

function seat(v: RoomView, p: RoomPerson): string {
  const away = v.state === 'live' && v.remote && v.callKnown && inside(v) && !p.call;
  const line = personLine(v, p), manage = v.role === 'host' && !p.you && open(v);
  const inner = `<span class="rp__p"${p.host ? ' data-hero' : ''}>${facePic(p.photo, '', false, p.name)}${badge(p.muted, p.deaf)}</span><b>${esc(p.you && !p.host ? 'You' : p.name)}</b><small>${esc(p.you && !p.host ? line.replace(/^You( · )?/, '').replace(/^n/, 'N') : line)}</small>`;
  const talk = !open(v) && inside(v) && !p.you ? `<button class="btn-app btn-app--soft btn-app--sm" type="button" data-message-handle="${esc(p.handle)}" aria-label="Message ${esc(p.name)}">Message</button>` : '';
  return `<li class="rp${away ? ' is-away' : ''}" data-key="p-${esc(p.id)}">${manage
    ? `<button class="rp__b" type="button" data-do="person" data-user="${esc(p.id)}" data-focus="p-${esc(p.id)}" aria-haspopup="dialog" aria-label="${esc(p.name + (line ? ', ' + line : '') + '. Manage')}">${inner}</button>`
    : `<a class="rp__b" href="/${esc(p.handle)}">${inner}</a>`}${talk}</li>`;
}

export function peopleHtml(v: RoomView): string {
  const live = open(v), out: string[] = v.people.map((p) => seat(v, p));
  for (const g of v.guests) {
    const inner = `<span class="rp__p">${facePic(null, '', false, g.name)}${badge(g.muted, false)}</span><b>${esc(g.name)}</b><small>From Discord</small>`;
    out.push(`<li class="rp" data-key="g-${esc(g.id || g.name)}">${g.id && v.role === 'host' ? `<button class="rp__b" type="button" data-do="guest" data-guest="${esc(g.id)}" data-focus="g-${esc(g.id)}" aria-haspopup="dialog" aria-label="${esc(g.name)}, from Discord. Manage">${inner}</button>` : `<span class="rp__b">${inner}</span>`}</li>`);
  }
  if (live) for (const p of v.invited) out.push(`<li class="rp is-asked" data-key="i-${esc(p.id)}"><button class="rp__b" type="button" data-do="invitee" data-user="${esc(p.id)}" data-focus="i-${esc(p.id)}" aria-haspopup="dialog" aria-label="${esc(p.name)}, invited. Manage"><span class="rp__p">${facePic(p.photo, '', false, p.name)}</span><b>${esc(p.name)}</b><small>Invited</small></button></li>`);
  // Outside, people who keep their activity to themselves are counted and not named.
  if (!inside(v) && v.count > v.people.length) out.push(`<li class="rp rp--n" data-key="rest"><span class="rp__b"><span class="rp__p"><i>+${v.count - v.people.length}</i></span><b>${v.count - v.people.length} more</b><small></small></span></li>`);
  // A chair pulled up while the room is nearly empty. After that Invite stays in the controls alone.
  if (live && v.role === 'host' && v.count < v.capacity && out.length < 3) out.push(`<li class="rp rp--add" data-key="add"><button class="rp__b" type="button" data-do="invite" data-focus="add" aria-haspopup="dialog"><span class="rp__p">${ic('plus')}</span><b>Invite</b><small></small></button></li>`);
  const n = out.length;
  return `<ul class="rm__people" role="list" data-size="${n <= 2 ? 'xl' : n <= 4 ? 'lg' : n <= 9 ? 'md' : 'sm'}">${out.join('')}</ul>`;
}

/** The same moment on the reader's own clock, filled in by their browser (the server never asks where they are). */
const localHtml = (v: RoomView) => `<span class="rm__yours" data-yours data-start="${v.startAt}"${v.endAt ? ` data-end="${v.endAt}"` : ''} data-tz="${esc(v.timezone)}" hidden></span>`;
const countOf = (v: RoomView) => `<span class="rm__n" title="${v.count} of ${v.capacity} places taken"><b>${v.count}</b> of ${v.capacity}</span>`;
export function stateHtml(v: RoomView, now: number): string {
  if (v.state === 'canceled') return 'Canceled';
  if (v.state === 'ended') return 'Ended';
  const door = v.private ? `<span class="rm__door">${ic('lockOn')}Invite only</span>` : v.locked ? `<span class="rm__door">${ic('lockOn')}Locked</span>` : '';
  const when = v.state === 'live' ? `<span class="live-word"><i aria-hidden="true"></i>Live</span><span data-live-since="${v.startAt}">${esc(liveFor(v.startAt, now))}</span>` : `<span>${esc(v.when)}</span>${localHtml(v)}`;
  return when + countOf(v) + door;
}

/** The one thing this person can do now. */
function goHtml(v: RoomView): string {
  const host = first(v.host.name), dc = '<i class="dc-mark" aria-hidden="true"></i>';
  const big = 'btn-app btn-app--lg rm__cta';
  if (!open(v)) return `<p class="rm__say">${v.state === 'ended' ? 'That’s a wrap.' : 'This Session isn’t happening.'}</p><a class="btn-app btn-app--ghost" href="${v.role === 'host' ? '/sessions/new' : '/world?show=sessions'}">${v.role === 'host' ? 'Start another' : 'See what’s live'}</a>`;
  if (inside(v)) {
    if (!v.remote) return v.address ? `<p class="rm__addr">${ic('place')}<span>${esc(v.address)}</span></p>` : '';
    if (v.needs) return `<a class="${big}" href="/sessions/connect?next=${encodeURIComponent(v.href)}">${dc}${v.needs === 'server' ? 'Join Opus Collective to enter' : 'Connect Discord to join'}</a>`;
    if (!v.join) return '';
    if (meInCall(v)) return `<p class="rm__in">${dc}You’re in the call</p>`;
    return `<a class="${big}" href="${esc(v.join.url)}" data-do="join" data-focus="join" target="_blank" rel="noopener noreferrer nofollow">${dc}${v.state === 'live' ? 'Join call' : 'Open the call room'}</a>`
      + (v.open ? '<p class="rm__say rm__say--warn">Discord didn’t let Opus close this room, so anyone in the server can walk into the call.</p>' : '')
      + (v.noRoom ? '<p class="rm__say">Discord didn’t make a room for this one, so this opens the Opus Collective server.</p>' : '')
      + `<p class="rm__say" data-web hidden>Discord didn’t open? <a class="link" href="${esc(v.join.url)}" target="_blank" rel="noopener noreferrer nofollow">Join in your browser</a></p>`;
  }
  if (v.role === 'invited') return `<p class="rm__say"><b>${esc(host)} invited you.</b>${v.count >= v.capacity ? ' Every spot is taken right now.' : ''}</p><div class="rm__pair"><button class="btn-app btn-app--lg" type="button" data-do="accept-invite">${v.state === 'live' ? 'Join now' : 'Join'}</button><button class="btn-app btn-app--lg btn-app--soft" type="button" data-do="decline-invite">Not this time</button></div>`;
  if (v.role === 'asked') return `<p class="rm__say"><b>${v.locked ? 'You knocked.' : 'Asked to join.'}</b> ${esc(host)} answers here.</p><div class="rm__pair"><button class="btn-app btn-app--soft" type="button" data-message-handle="${esc(v.host.handle)}">Message ${esc(host)}</button><button class="btn-app btn-app--soft" type="button" data-do="withdraw">Withdraw</button></div>`;
  if (v.role === 'declined') return '<p class="rm__say"><b>Not this time.</b></p><a class="btn-app btn-app--soft" href="/world?show=sessions">See other sessions</a>';
  if (v.count >= v.capacity) return '<p class="rm__say"><b>Every spot is taken.</b></p><a class="btn-app btn-app--soft" href="/world?show=sessions">See other sessions</a>';
  if (!v.signedIn) return `<a class="${big}" href="/sign-in?next=${encodeURIComponent(v.href)}">Sign in to join</a>`;
  return `<button class="${big}" type="button" data-do="ask">${v.locked ? 'Knock' : 'Ask to join'}</button>${v.locked ? `<p class="rm__say">The room is locked. ${esc(host)} can still let you in.</p>` : ''}`;
}

export function knockHtml(v: RoomView): string {
  if (!v.asking.length || !open(v)) return '';
  const full = v.count >= v.capacity;
  return `<ul class="rm__knocks" role="list" aria-label="Asking to join">${v.asking.map((p) => `<li data-key="k-${esc(p.id)}"><a class="rm__who" href="/${esc(p.handle)}">${facePic(p.photo, '', false, p.name)}<span><b>${esc(p.name)}</b><small>${full ? 'Wants in. The room is full.' : v.locked ? 'Is knocking' : 'Wants to join'}</small></span></a><button class="btn-app btn-app--sm" type="button" data-do="accept" data-user="${esc(p.id)}" data-focus="a-${esc(p.id)}"${full ? ' disabled' : ''} aria-label="Let ${esc(p.name)} in">Let in</button><button class="icon-btn" type="button" data-do="decline" data-user="${esc(p.id)}" aria-label="Not now, ${esc(p.name)}">${ic('x')}</button></li>`).join('')}</ul>`;
}

const ctl = (act: string, icon: RoomIcon, label: string, o: { on?: boolean; end?: boolean; pop?: boolean; pressed?: boolean } = {}) =>
  `<button class="rm__c${o.on ? ' is-on' : ''}${o.end ? ' is-end' : ''}" type="button" data-do="${act}" data-focus="c-${act.replace(/^un/, '')}"${o.pop ? ' aria-haspopup="dialog"' : ''}${o.pressed !== undefined ? ` aria-pressed="${o.pressed}"` : ''}><i>${ic(icon)}</i><span>${label}</span></button>`;
/** The controls, for the people in the room. The host's are the room's; everyone else's are their own. */
export function dockHtml(v: RoomView): string {
  if (!inside(v) || !open(v)) return '';
  const live = v.state === 'live', out: string[] = [];
  if (v.role === 'host') {
    // An invite-only room is closed from the start, so there is nothing to lock.
    if (v.remote && v.room && !v.private) out.push(ctl(v.locked ? 'unlock' : 'lock', v.locked ? 'lockOn' : 'unlock', v.locked ? 'Locked' : 'Lock', { on: v.locked, pressed: v.locked }));
    out.push(ctl('invite', 'add', 'Invite', { pop: true }), ctl('size', 'people', 'Size', { pop: true }), ctl('more', 'more', 'More', { pop: true }), ctl('end', live ? 'endOn' : 'x', live ? 'End' : 'Cancel', { end: true, pop: true }));
  } else out.push(`<button class="rm__c" type="button" data-message-handle="${esc(v.host.handle)}"><i>${ic('chat')}</i><span>Message</span></button>`, ctl('more', 'more', 'More', { pop: true }), ctl('leave', live ? 'endOn' : 'leave', 'Leave', { end: true, pop: true }));
  return `<div class="rm__dock" role="toolbar" aria-label="Session controls">${out.join('')}</div>`;
}

export function factsHtml(v: RoomView): string {
  const where = v.studio ? (v.studio.href ? `<a class="link" href="${esc(v.studio.href)}">${esc(v.studio.name)}</a>` : esc(v.studio.name)) + (v.city ? `, ${esc(v.city)}` : '') : v.remote ? 'Online, in the Opus Collective Discord' : esc(v.city);
  const rows: [string, string][] = [['When', esc(v.when) + (v.state === 'live' || v.state === 'soon' ? localHtml(v) : '')], ['Where', where], ['Who can come', v.private ? 'Invited people' : v.locked ? 'Locked. People can knock.' : 'Anyone can ask']];
  if (v.note) rows.push(['About', esc(v.note)]);
  return `<dl class="rm__facts">${rows.map(([k, x]) => `<div><dt>${k}</dt><dd>${x}</dd></div>`).join('')}</dl>`;
}

/** A face on the start screen, pressed to invite. Drawn by the server and the browser alike, so the row is complete at first paint. */
export const inviteeHtml = (p: { name: string; photo: string | null; on?: boolean }, on: boolean) => `<button class="rs-p" type="button" aria-pressed="${on}" aria-label="${on ? 'Invited: ' : 'Invite '}${esc(p.name)}"><span class="rs-p__f${p.on ? ' is-on' : ''}">${facePic(p.photo, '', false, p.name)}<i>${ic('check')}</i></span><small>${esc(first(p.name))}</small></button>`;
/** How large a Session's name can stand in the space kept for it: 1 on one line, then 2 and 3 on two smaller ones. */
export const nameSize = (t: string): 1 | 2 | 3 => (t.trim().length <= 24 ? 1 : t.trim().length <= 56 ? 2 : 3);
/** − 5 + for a number of people. */
export const stepperHtml = (n: number, min: number, max: number) => `<div class="rm-step" role="group" aria-label="People"><button type="button" data-by="-1" aria-label="Fewer"${n <= min ? ' disabled' : ''}>${ic('minus')}</button><output aria-live="polite">${n}</output><button type="button" data-by="1" aria-label="More"${n >= max ? ' disabled' : ''}>${ic('plus')}</button></div>`;
/** Everything inside `.rm__room`. `at` = now, so the server and the browser say the same minute. */
export function roomHtml(v: RoomView, at: number): string {
  const title = v.role === 'host' && open(v)
    ? `<h1 class="rm__title"><button type="button" data-do="rename" data-focus="rename" aria-label="${esc(v.title)}. Rename">${esc(v.title)}&#8288;${ic('pencil')}</button></h1>`
    : `<h1 class="rm__title">${esc(v.title)}</h1>`;
  const line = [v.sound ? `Working on <a class="link" href="${esc(v.sound.href)}">${esc(v.sound.title)}</a>` : '', v.lookingFor ? `Looking for ${esc(v.lookingFor)}` : ''].filter(Boolean).join(' · ');
  const facts = open(v) && !(v.state === 'live' && v.remote && inside(v));
  const lacks = v.role === 'host' && open(v) && v.lacks.length ? `<p class="rm__say rm__lacks">Some controls need the Opus bot to have ${esc(v.lacks.join(', '))} in Discord.</p>` : '';
  const report = v.signedIn && !inside(v) ? `<button class="rm__report" type="button" data-report-kind="session" data-report-id="${esc(v.id)}" data-report-name="this session">Report</button>` : '';
  return `<header class="rm__head"><p class="rm__state">${stateHtml(v, at)}</p>${title}${line ? `<p class="rm__line">${line}</p>` : ''}</header>`
    + knockHtml(v) + peopleHtml(v) + `<div class="rm__go">${goHtml(v)}</div>` + (facts ? factsHtml(v) : '') + lacks + dockHtml(v) + report;
}
/** Attributes the styles read: the light behind the room answers the door. */
export const roomAttrs = (v: RoomView): Record<string, string> => ({ 'data-session': v.id, 'data-state': v.state, 'data-seat': v.role ?? '', 'data-door': v.private || v.locked ? 'closed' : 'open', ...(inside(v) && open(v) ? { 'data-inside': '' } : {}) });
export type { RoomFace };
