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
/** No free place. A size of 0 is a Discord room with no limit. */
export const isFull = (v: RoomView) => v.capacity > 0 && v.count >= v.capacity;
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
  const line = personLine(v, p), card = v.signedIn && !p.you && open(v);
  const inner = `<span class="rp__p"${p.host ? ' data-hero' : ''}>${facePic(p.photo)}${badge(p.muted, p.deaf)}</span><b>${esc(p.you && !p.host ? 'You' : p.name)}</b><small>${esc(p.you && !p.host ? line.replace(/^You( · )?/, '').replace(/^n/, 'N') : line)}</small>`;
  const talk = !open(v) && inside(v) && !p.you ? `<button class="btn-app btn-app--soft btn-app--sm" type="button" data-message-handle="${esc(p.handle)}" aria-label="Message ${esc(p.name)}">Message</button>` : '';
  return `<li class="rp${away ? ' is-away' : ''}" data-key="p-${esc(p.id)}">${card
    ? `<a class="rp__b" href="/${esc(p.handle)}" data-do="person" data-user="${esc(p.id)}" data-focus="p-${esc(p.id)}" aria-haspopup="dialog">${inner}</a>`
    : `<a class="rp__b" href="/${esc(p.handle)}">${inner}</a>`}${talk}</li>`;
}

export function peopleHtml(v: RoomView): string {
  const live = open(v), out: string[] = v.people.map((p) => seat(v, p));
  // From Discord: their own name and picture there, and a small mark saying so. A member who walked in is simply themselves.
  for (const g of v.guests) {
    const k = `g-${esc(g.id || g.handle || g.name)}`, who = g.handle ? (g.host ? 'Host' : '') : g.host ? 'Host, on Discord' : 'On Discord';
    const inner = `<span class="rp__p">${facePic(g.photo)}${badge(g.muted, false)}${g.handle ? '' : '<i class="rp__dc"><i class="dc-mark" aria-hidden="true"></i></i>'}</span><b>${esc(g.name)}</b><small>${who}</small>`;
    out.push(`<li class="rp" data-key="${k}">${v.signedIn && live ? `<button class="rp__b" type="button" data-do="guest" data-guest="${k}" data-focus="${k}" aria-haspopup="dialog">${inner}</button>` : `<span class="rp__b">${inner}</span>`}</li>`);
  }
  if (live) for (const p of v.invited) out.push(`<li class="rp is-asked" data-key="i-${esc(p.id)}"><button class="rp__b" type="button" data-do="invitee" data-user="${esc(p.id)}" data-focus="i-${esc(p.id)}" aria-haspopup="dialog" aria-label="${esc(p.name)}, invited. Manage"><span class="rp__p">${facePic(p.photo)}</span><b>${esc(p.name)}</b><small>Invited</small></button></li>`);
  // People who keep their activity to themselves are counted and not named.
  const unnamed = v.count - v.people.length - v.guests.length;
  if (!inside(v) && unnamed > 0) out.push(`<li class="rp rp--n" data-key="rest"><span class="rp__b"><span class="rp__p"><i>+${unnamed}</i></span><b>${unnamed} more</b><small></small></span></li>`);
  // Free places the host can fill: two chairs at most, and only while there is room on screen and in the Session.
  if (live && v.role === 'host') {
    const free = Math.min(v.capacity - v.count - v.invited.length, out.length < 3 ? 2 : out.length < 7 ? 1 : 0);
    for (let i = 0; i < free; i++) out.push(`<li class="rp rp--add" data-key="add${i}"><button class="rp__b" type="button" data-do="invite" data-focus="add${i}" aria-haspopup="dialog"${i ? ' tabindex="-1" aria-hidden="true"' : ''}><span class="rp__p">${ic('plus')}</span><b>${i ? '' : 'Invite'}</b><small></small></button></li>`);
  }
  const n = out.length;
  return `<ul class="rm__people" role="list" data-size="${n <= 2 ? 'xl' : n <= 4 ? 'lg' : n <= 9 ? 'md' : 'sm'}">${out.join('')}</ul>`;
}

/** The same moment on the reader's own clock, filled in by their browser (the server never asks where they are). */
const localHtml = (v: RoomView) => `<span class="rm__yours" data-yours data-start="${v.startAt}"${v.endAt ? ` data-end="${v.endAt}"` : ''} data-tz="${esc(v.timezone)}" hidden></span>`;
const countOf = (v: RoomView) => (v.capacity ? `<span class="rm__n" title="${v.count} of ${v.capacity} places taken"><b>${v.count}</b> of ${v.capacity}</span>` : `<span class="rm__n"><b>${v.count}</b> in</span>`);
export const ACCESS_NAME = { open: 'Open', ask: 'Ask to join', private: 'Private', locked: 'Locked' } as const;
export function stateHtml(v: RoomView, now: number): string {
  if (v.state === 'canceled') return 'Canceled';
  if (v.state === 'ended') return 'Ended';
  const door = `<span class="rm__door">${v.access === 'open' ? '' : ic('lockOn')}${ACCESS_NAME[v.access]}</span>`;
  const when = v.state === 'live' ? `<span class="live-word"><i aria-hidden="true"></i>Live</span><span data-live-since="${v.startAt}">${esc(liveFor(v.startAt, now))}</span>` : `<span>${esc(v.when)}</span>${localHtml(v)}`;
  return when + countOf(v) + door;
}

/** The one thing this person can do now. */
function goHtml(v: RoomView): string {
  const host = first(v.host.name), dc = '<i class="dc-mark" aria-hidden="true"></i>';
  const big = 'btn-app btn-app--lg rm__cta';
  if (!open(v)) return `<p class="rm__say">${v.state === 'ended' ? 'That’s a wrap.' : 'This Session isn’t happening.'}</p><a class="btn-app btn-app--ghost" href="${v.role === 'host' ? '/sessions/new' : '/sessions'}">${v.role === 'host' ? 'Start another' : 'See what’s live'}</a>`;
  // Into a call: the Discord app opens on the room; the browser is offered if nothing answered.
  const web = (url: string) => `<p class="rm__say" data-web hidden>Discord didn’t open? <a class="link" data-web-to href="${esc(url)}" target="_blank" rel="noopener noreferrer nofollow">Join in your browser</a></p>`;
  if (inside(v)) {
    if (!v.remote) return v.address ? `<p class="rm__addr">${ic('place')}<span>${esc(v.address)}</span></p>` : '';
    if (v.needs) return `<a class="${big}" href="/sessions/connect?next=${encodeURIComponent(v.href)}">${dc}${v.needs === 'server' ? 'Join Opus Collective to enter' : 'Connect Discord to join'}</a>`;
    if (!v.join) return '';
    if (meInCall(v)) return `<p class="rm__in">${dc}You’re in the call</p>`;
    return `<a class="${big}" href="${esc(v.join.url)}" data-do="join" data-focus="join" target="_blank" rel="noopener noreferrer nofollow">${dc}${v.state === 'live' ? 'Join call' : 'Open the call room'}</a>`
      + (v.open ? '<p class="rm__say rm__say--warn">Discord didn’t let Opus close this room, so anyone in the server can walk into the call.</p>' : '')
      + (v.noRoom ? '<p class="rm__say">Discord didn’t make a room for this one, so this opens the Opus Collective server.</p>' : '')
      + web(v.join.url);
  }
  if (v.role === 'invited') return `<p class="rm__say"><b>${esc(host)} invited you.</b>${isFull(v) ? ' Every spot is taken right now.' : ''}</p><div class="rm__pair"><button class="btn-app btn-app--lg" type="button" data-do="accept-invite">${v.state === 'live' ? 'Join now' : 'Join'}</button><button class="btn-app btn-app--lg btn-app--soft" type="button" data-do="decline-invite">Not this time</button></div>`;
  if (v.role === 'asked') return `<p class="rm__say"><b>Asked to join.</b> ${esc(host)} answers here.</p><div class="rm__pair"><button class="btn-app btn-app--soft" type="button" data-message-handle="${esc(v.host.handle)}">Message ${esc(host)}</button><button class="btn-app btn-app--soft" type="button" data-do="withdraw">Withdraw</button></div>`;
  if (v.role === 'declined') return '<p class="rm__say"><b>Not this time.</b></p><a class="btn-app btn-app--soft" href="/sessions">See other sessions</a>';
  if (isFull(v)) return '<p class="rm__say"><b>Every spot is taken.</b></p><a class="btn-app btn-app--soft" href="/sessions">See other sessions</a>';
  if (!v.signedIn) return `<a class="${big}" href="/sign-in?next=${encodeURIComponent(v.href)}">Sign in to join</a>`;
  if (v.access === 'locked') return '<p class="rm__say"><b>Locked in Discord right now.</b> It opens here when they open it.</p>';
  // An open room lets them walk in; the server checks the door again on the press.
  if (v.access === 'open' && v.state === 'live') return `<button class="${big}" type="button" data-do="enter">${dc}Join</button>${web('')}`;
  return `<button class="${big}" type="button" data-do="ask">Ask to join</button>`;
}

export function knockHtml(v: RoomView): string {
  if (!v.asking.length || !open(v)) return '';
  const full = isFull(v);
  return `<ul class="rm__knocks" role="list" aria-label="Asking to join">${v.asking.map((p) => `<li data-key="k-${esc(p.id)}"><a class="rm__who" href="/${esc(p.handle)}">${facePic(p.photo)}<span><b>${esc(p.name)}</b><small>${full ? 'Wants in. The room is full.' : 'Wants to join'}</small></span></a><button class="btn-app btn-app--sm" type="button" data-do="accept" data-user="${esc(p.id)}" data-focus="a-${esc(p.id)}"${full ? ' disabled' : ''} aria-label="Let ${esc(p.name)} in">Let in</button><button class="icon-btn" type="button" data-do="decline" data-user="${esc(p.id)}" aria-label="Not now, ${esc(p.name)}">${ic('x')}</button></li>`).join('')}</ul>`;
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
  } else out.push(...(v.host.handle ? [`<button class="rm__c" type="button" data-message-handle="${esc(v.host.handle)}"><i>${ic('chat')}</i><span>Message</span></button>`] : []), ctl('copy', 'link', 'Share'), ctl('more', 'more', 'More', { pop: true }), ctl('leave', live ? 'endOn' : 'leave', 'Leave', { end: true, pop: true }));
  return `<div class="rm__dock" role="toolbar" aria-label="Session controls">${out.join('')}</div>`;
}

export function factsHtml(v: RoomView): string {
  const where = v.studio ? (v.studio.href ? `<a class="link" href="${esc(v.studio.href)}">${esc(v.studio.name)}</a>` : esc(v.studio.name)) + (v.city ? `, ${esc(v.city)}` : '') : v.remote ? 'Online, in the Opus Collective Discord' : esc(v.city);
  const rows: [string, string][] = [['When', esc(v.when) + (v.state === 'live' || v.state === 'soon' ? localHtml(v) : '')], ['Where', where], ['Who can come', { open: 'Anyone', ask: 'Whoever the host lets in', private: 'Invited people', locked: 'Nobody new for now' }[v.access]]];
  if (v.note && v.state !== 'live') rows.push(['About', esc(v.note)]);
  return `<dl class="rm__facts">${rows.map(([k, x]) => `<div><dt>${k}</dt><dd>${x}</dd></div>`).join('')}</dl>`;
}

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
  return `<header class="rm__head"><p class="rm__state">${stateHtml(v, at)}</p>${title}${line ? `<p class="rm__line">${line}</p>` : ''}${v.note && v.state === 'live' ? `<p class="rm__note">${esc(v.note)}</p>` : ''}</header>`
    + knockHtml(v) + peopleHtml(v) + `<div class="rm__go">${goHtml(v)}</div>` + (facts ? factsHtml(v) : '') + lacks + dockHtml(v) + report;
}
/** Attributes the styles read: the light behind the room answers the door. */
export const roomAttrs = (v: RoomView): Record<string, string> => ({ 'data-session': v.id, 'data-state': v.state, 'data-seat': v.role ?? '', 'data-door': v.access === 'open' ? 'open' : 'closed', ...(inside(v) && open(v) ? { 'data-inside': '' } : {}) });
export type { RoomFace };
