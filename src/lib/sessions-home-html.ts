/**
 * How the Sessions page is drawn: one set of markup for the server, the page's script and the playground
 * (/lab/sessions-home). Order and words come from sessions-home.ts, looks from src/styles/sessions-home.css.
 */
import { esc } from './html.ts';
import { facePic, SEAL_SVG } from './person.ts';
import { roomIcon as ic } from './room-icons.ts';
import { liveFor } from './session-room.ts';
import { addDays, localDay } from './booking-time.ts';
import { dayName, monthName } from './when.ts';
import { timeAt, zoneLabel } from './clock.ts';
import { activeOf, actOf, awayFrom, byMonth, doorOf, DOOR_NAME, filtersFor, FILTERS, finds, firstPool, invitedTo, matches, poolOf, POOLS, purposeOf, ranFor, SEARCH_FROM, upcoming, withLine, zoneOf, type Filter, type HomeData, type HomeRoom, type Pool, type Tab } from './sessions-home.ts';
import { roomAttrs, roomHtml as fullRoom } from './room-html.ts';
import type { RoomView } from './room-view.ts';

export interface HomeView {
  now: number; tz: string; filter?: Filter; /** Upcoming: one chosen day. */ day?: string | null;
  /** Live: whose rooms are being looked through, the words typed, how many are drawn. */
  pool?: Pool | null; q?: string; show?: number;
  /** While in a Session: the other room being looked at. The viewer stays where they are. */
  focus?: string | null;
  /** The viewer's own room, drawn whole beside the list (room-html.ts). */
  stage?: RoomView | null;
}

const first = (n: string) => n.trim().split(/\s+/)[0] ?? n;
const bits = (a: (string | false | null | undefined)[]) => a.filter(Boolean).map((x) => `<span>${x}</span>`).join('');

/** The people in it, overlapping, the host first. Anyone who isn't named here is part of a number. */
export function crowdHtml(r: HomeRoom, max = 5): string {
  const over = r.count > max, shown = r.people.slice(0, over ? max - 1 : max), left = r.count - shown.length;
  const names = shown.map((p) => (p.you ? 'You' : p.name)).join(', ');
  return `<span class="sh-fs" data-n="${shown.length + (left > 0 ? 1 : 0)}" role="img" aria-label="${esc(names + (left > 0 ? `${names ? ' and ' : ''}${left} more` : ''))}">`
    + shown.map((p) => `<i class="sh-f${p.host ? ' sh-f--host' : ''}">${facePic(p.photo)}</i>`).join('') + (left > 0 ? `<i class="sh-f sh-f--n"><b>+${left}</b></i>` : '') + '</span>';
}
const ofHtml = (r: HomeRoom) => (r.capacity ? `<span aria-label="${r.count} of ${r.capacity} people">${r.count} of ${r.capacity}</span>` : `${r.count} in`);

function whoHtml(r: HomeRoom): string {
  const h = r.people.find((p) => p.host), w = withLine(r);
  if (!h) return w ? esc(w.replace(/^with/, 'With')) : '';
  return `<b>${h.you ? 'You' : esc(h.name)}${h.verified && !h.you ? SEAL_SVG : ''}</b>${w ? ' ' + esc(w) : ''}`;
}
/** Online, or the place: a studio's own page and its city in World are doors. */
function placeHtml(r: HomeRoom): string {
  if (r.remote) return `${ic('online')}Online`;
  const city = r.city ? (r.cityHref ? `<a href="${esc(r.cityHref)}" aria-label="${esc(r.city)} on World">${esc(r.city)}</a>` : esc(r.city)) : '';
  const st = r.studio ? (r.studio.href ? `<a href="${esc(r.studio.href)}">${esc(r.studio.name)}</a>` : esc(r.studio.name)) : '';
  return ic('place') + '<span>' + ([st, city].filter(Boolean).join(', ') || 'In person') + '</span>';
}
const soundHtml = (r: HomeRoom) => (r.sound ? `<a href="${esc(r.sound.href)}">${ic('sound')}${esc(r.sound.title)}</a>` : '');
const doorHtml = (r: HomeRoom) => { const d = doorOf(r); return !d ? '' : (d === 'full' || d === 'open' ? '' : ic('lock')) + DOOR_NAME[d]; };
const mutualHtml = (r: HomeRoom) => (r.mutual && !r.seat && !r.people.some((p) => p.friend) ? `${ic('people')}${r.mutual} mutual` : '');

function actHtml(r: HomeRoom, big = false): string {
  const a = actOf(r);
  if (!a) return '';
  const c = `btn-app${big ? ' btn-app--lg' : ' btn-app--sm'}${a.strong ? '' : ' btn-app--soft'}`, say = `aria-label="${esc(a.label + ': ' + r.title)}"`;
  const main = a.do === 'go' ? `<a class="${c}" href="${esc(r.href)}" ${say}>${esc(a.label)}</a>` : `<button class="${c}" type="button" data-act="${a.do}" ${say}>${esc(a.label)}</button>`;
  return main + (r.seat === 'invited' ? `<button class="btn-app${big ? ' btn-app--lg' : ' btn-app--sm'} btn-app--quiet" type="button" data-act="decline">Not now</button>` : '');
}
const waitingHtml = (r: HomeRoom) => (r.waiting ? `<a class="sh-r__ask" href="${esc(r.href)}">${r.waiting === 1 ? '1 person is' : r.waiting + ' people are'} asking to join</a>` : '');

/** One Session in a list: who, what, how full, how long, how to get in. `here` = the viewer is in it, `on` = the one being looked at. */
export function rowHtml(r: HomeRoom, v: HomeView, o: { here?: boolean; on?: boolean } = {}): string {
  const live = r.state === 'live', why = purposeOf(r), z = zoneOf(r, v.tz);
  const k = o.here ? '<span class="live-word"><i aria-hidden="true"></i>You’re in</span>' : live ? `<span class="sh-w-live"><i class="live-dot" aria-hidden="true"></i><span class="sr-only">Live, </span><time data-since="${r.startAt}">${liveFor(r.startAt, v.now)}</time></span>`
    : `${esc(dayName(localDay(r.startAt, z), localDay(v.now, z), true))}, ${esc(timeAt(r.startAt, z))}`;
  const said = !o.here && actOf(r)?.label === DOOR_NAME[doorOf(r) ?? 'open'];
  return `<article class="sh-r${o.here ? ' is-here' : ''}${o.on ? ' is-on' : ''}" data-room="${esc(r.id)}" data-state="${r.state}" data-seat="${r.seat ?? ''}">${crowdHtml(r, 4)}
    <div class="sh-r__w"><h3 class="sh-r__t"><a class="sh-r__a" href="${esc(r.href)}"${o.on ? ' aria-current="true"' : ''}>${esc(r.title)}</a></h3>
      <p class="sh-r__who">${whoHtml(r)}</p>${why && !o.here ? `<p class="sh-r__why">${esc(why)}</p>` : ''}
      <p class="sh-r__m">${bits([k, ofHtml(r), r.remote ? '' : placeHtml(r), o.here || said ? '' : doorHtml(r)])}${said ? `<span class="sh-r__said">${doorHtml(r)}</span>` : ''}</p>${waitingHtml(r)}</div>
    <div class="sh-r__go">${actHtml(r)}</div></article>`;
}

/** Another room, looked at from inside one's own: enough to decide, and the way back. */
function peekHtml(r: HomeRoom, here: HomeRoom, v: HomeView): string {
  const h = r.people.find((p) => p.host), why = purposeOf(r), rest = r.count - Math.min(r.people.length, 8);
  return `<div class="sh-peek" data-room="${esc(r.id)}">${lightHtml(h?.photo ?? null)}<p class="rm__state">${r.state === 'live' ? `<span class="live-word"><i aria-hidden="true"></i>Live</span><time data-since="${r.startAt}">${liveFor(r.startAt, v.now)}</time>` : ''}<span>${ofHtml(r)}</span><span class="rm__door">${doorHtml(r)}</span></p>
    <h2 class="rm__title">${esc(r.title)}</h2>${why ? `<p class="rm__line">${esc(why)}</p>` : ''}
    <ul class="rm__people" role="list" data-size="${r.people.length <= 2 ? 'xl' : r.people.length <= 4 ? 'lg' : 'md'}">${r.people.slice(0, 8).map((p) => { const inner = `<span class="rp__p">${facePic(p.photo)}${p.guest ? '<i class="rp__dc"><i class="dc-mark" aria-hidden="true"></i></i>' : ''}</span><b>${esc(p.name)}</b><small>${p.host ? 'Host' : p.friend ? 'Connection' : p.guest ? 'On Discord' : ''}</small>`; return `<li class="rp">${p.handle ? `<a class="rp__b" href="/${esc(p.handle)}">${inner}</a>` : `<span class="rp__b">${inner}</span>`}</li>`; }).join('')}${rest > 0 ? `<li class="rp rp--n"><span class="rp__b"><span class="rp__p"><i>+${rest}</i></span><b>${rest} more</b><small></small></span></li>` : ''}</ul>
    <div class="rm__go"><div class="rm__pair">${actHtml(r, true)}</div><p class="rm__say">You’re still in <b>${esc(here.title)}</b>. <button class="link" type="button" data-peek="">Return</button></p></div></div>`;
}
const lightHtml = (photo: string | null) => `<div class="rm__light" aria-hidden="true"><i class="${photo ? '' : 'st-blank'}"${photo ? ` style="background-image:url(&quot;${esc(encodeURI(photo))}&quot;)"` : ''}></i></div>`;

const head = (t: string, more = '') => (t ? `<div class="sh-h"><h2>${esc(t)}</h2>${more}</div>` : '');
const world = '<a class="see-all sh-world" href="/world">View on World</a>';

/** Nobody in a room: your own place, already lit. The people offered are really on Opus now; nobody hears a thing until they are picked. */
function quietHtml(d: HomeData): string {
  const on = d.online.length ? `<div class="sh-on"><p>Online now</p><ul role="list">${d.online.slice(0, 8).map((p) => `<li><a href="/sessions/new?with=${encodeURIComponent(p.handle)}" aria-label="Start a Session with ${esc(p.name)}">${facePic(p.photo)}<small>${esc(first(p.name))}</small></a></li>`).join('')}</ul></div>` : '';
  return `<div class="sh-quiet">${lightHtml(d.me.photo)}<span class="sh-quiet__me">${facePic(d.me.photo)}</span>
    <h2>Quiet right now.</h2><p>Open a room and bring someone in.</p><a class="btn-app btn-app--lg" href="/sessions/new" data-start>Start Session</a><a class="btn-app btn-app--quiet btn-app--sm" href="/sessions/new">Customize first</a>${on}</div>`;
}

function filterHtml(on: Filter[], f: Filter): string {
  if (!on.length) return '';
  return `<div class="sh-flt" role="radiogroup" aria-label="Show" data-seg>${FILTERS.filter((x) => on.includes(x.key)).map((x) => `<button type="button" role="radio" data-filter="${x.key}" aria-checked="${x.key === f}">${x.label}</button>`).join('')}</div>`;
}

/** The first rooms of a long list; the rest are one press away. */
export const PAGE = 20;
/** Connections or Public, and the rooms in it. Searching and filtering appear only when there is a lot to look through. */
function browseHtml(d: HomeData, v: HomeView, here: HomeRoom | null): string {
  const others = d.rooms.filter((r) => r.id !== here?.id), pool = v.pool ?? firstPool(others), all = poolOf(others, pool), many = all.length >= SEARCH_FROM;
  const on = filtersFor(all), f = on.includes(v.filter ?? 'all') ? v.filter ?? 'all' : 'all', q = many ? (v.q ?? '').trim() : '';
  const got = all.filter((r) => matches(r, f) && (!q || finds(r, q))), max = v.show ?? PAGE, other = POOLS.find((p) => p.key !== pool)!, there = poolOf(others, other.key).length;
  const seg = `<div class="sh-pool" role="radiogroup" aria-label="Whose Sessions" data-seg>${POOLS.map((p) => { const n = poolOf(others, p.key).length; return `<button type="button" role="radio" data-pool="${p.key}" aria-checked="${p.key === pool}">${p.label}${n ? `<span>${n}</span>` : ''}</button>`; }).join('')}</div>`;
  const find = many ? `<label class="sh-find">${ic('find')}<input class="input" type="search" data-q value="${esc(v.q ?? '')}" autocomplete="off" placeholder="Search Sessions" aria-label="Search Sessions" /></label>` : '';
  const none = q || f !== 'all' ? 'No Session matches.' : pool === 'connections' ? 'None of your connections are in a Session.' : 'No public Sessions right now.';
  return `<div class="sh-bar">${seg}${find}</div>${filterHtml(on, f)}`
    + (got.length ? `<div class="sh-l">${got.slice(0, max).map((r) => rowHtml(r, v, { on: !!here && r.id === v.focus })).join('')}</div>` : `<div class="sh-none"><p>${none}</p>${!q && f === 'all' && there ? `<button class="btn-app btn-app--soft btn-app--sm" type="button" data-pool="${other.key}">See ${other.label}</button>` : ''}</div>`)
    + (got.length > max ? `<p class="sh-foot"><button class="btn-app btn-app--soft" type="button" data-show="${max + PAGE}">Show more</button></p>` : '');
}

function liveHtml(d: HomeData, v: HomeView): string {
  const here = activeOf(d.rooms), back = awayFrom(d.rooms).filter((r) => r.id !== here?.id), invited = invitedTo(d.rooms), live = d.rooms.some((r) => r.state === 'live' && r.id !== here?.id && r.seat !== 'invited' && !back.includes(r));
  const group = (t: string, rs: HomeRoom[]) => (rs.length ? `<section class="sh-g">${head(t)}<div class="sh-l">${rs.map((r) => rowHtml(r, v, { on: !!here && r.id === v.focus })).join('')}</div></section>` : '');
  const top = group('Invitations', invited) + group('Go back', back), foot = `<p class="sh-foot">${world}</p>`;
  if (here) {
    const look = v.focus ? d.rooms.find((r) => r.id === v.focus && r.id !== here.id && r.state !== 'ended') : undefined, st = v.stage && v.stage.id === here.id ? v.stage : null, h = here.people.find((p) => p.host);
    // Beside the list on a wide screen; on a phone the room is its own screen, one press on the first line away.
    return `<div class="sh-p"><div class="sh-p__l"><div class="sh-l sh-l--here">${rowHtml(here, v, { here: true, on: !look })}</div>${top}${live ? browseHtml(d, v, here) : '<div class="sh-none"><p>No other Sessions right now.</p></div>'}${foot}</div>
      <div class="sh-p__r">${look ? peekHtml(look, here, v) : `<div class="rm" data-rm="room" data-stage data-of="${esc(here.id)}"${st ? Object.entries(roomAttrs(st)).map(([k, x]) => ` ${k}="${esc(String(x))}"`).join('') : ' data-state="live" data-inside=""'}>${lightHtml(h?.photo ?? null)}<article class="rm__room">${st ? fullRoom(st, v.now) : `<header class="rm__head"><h2 class="rm__title">${esc(here.title)}</h2></header><div class="sh-wait">${crowdHtml(here, 5)}</div>`}</article></div>`}</div></div>`;
  }
  // A quiet night: what this member has ahead stands under it.
  const ahead = live ? [] : upcoming(d.rooms, v.tz).days.flatMap((x) => x.rooms).slice(0, 2);
  const next = ahead.length ? `<section class="sh-s sh-next">${head('Next')}${ahead.map((r) => planHtml(r, v, true)).join('')}</section>` : '';
  return top + (live ? browseHtml(d, v, null) : top ? '' : quietHtml(d)) + next + foot;
}

/* ---- Upcoming ---- */
const untilWords = (at: number, now: number) => { const m = Math.round((at - now) / 60_000); return m < 1 ? 'Now' : m < 60 ? `In ${m} min` : m < 24 * 60 ? `In ${Math.round(m / 60)} ${Math.round(m / 60) === 1 ? 'hour' : 'hours'}` : ''; };
export function planHtml(r: HomeRoom, v: HomeView, withDay = false): string {
  const z = zoneOf(r, v.tz), t = timeAt(r.startAt, z), mine = timeAt(r.startAt, v.tz), away = !r.remote && t !== mine, why = purposeOf(r);
  const note = away ? `${mine} your time` : untilWords(r.startAt, v.now), day = withDay ? dayName(localDay(r.startAt, z), localDay(v.now, z), true) : '';
  return `<article class="sh-u" data-room="${esc(r.id)}" data-state="soon"><p class="sh-u__at">${day ? `<small>${esc(day)}</small>` : ''}<time datetime="${new Date(r.startAt).toISOString()}">${esc(t)}</time>${note ? `<small>${esc(note)}</small>` : ''}</p>
    <div class="sh-r__w"><h3 class="sh-r__t"><a class="sh-r__a" href="${esc(r.href)}">${esc(r.title)}</a></h3><p class="sh-r__who">${whoHtml(r)}</p>${why && !r.seat ? `<p class="sh-r__why">${esc(why)}</p>` : ''}
      <p class="sh-r__m">${bits([placeHtml(r), away ? esc(zoneLabel(r.tz)) : '', ofHtml(r), doorHtml(r), mutualHtml(r), soundHtml(r)])}</p>${waitingHtml(r)}</div>
    ${crowdHtml(r, 3)}<div class="sh-r__go">${actHtml(r)}</div></article>`;
}
function upcomingHtml(d: HomeData, v: HomeView): string {
  const u = upcoming(d.rooms, v.tz), today = localDay(v.now, v.tz), has = new Map([...u.days, ...u.open].map((x) => [x.day, true])), mine = new Set(u.days.map((x) => x.day));
  const strip = `<ol class="sh-w" role="list" aria-label="The next two weeks">${Array.from({ length: 14 }, (_, i) => addDays(today, i)).map((day) => { const n = new Date(day + 'T12:00Z'); return `<li><button type="button" data-day="${day}" aria-pressed="${day === v.day}" aria-label="${esc(dayName(day, today))}${has.has(day) ? ', something on' : ''}"${mine.has(day) ? ' data-mine' : has.has(day) ? ' data-open' : ''}><small>${day !== today ? n.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' }) : 'Today'}</small><b>${n.getUTCDate()}</b></button></li>`; }).join('')}</ol>`;
  const pick = (xs: typeof u.days) => (v.day ? xs.filter((x) => x.day === v.day) : xs);
  const days = (xs: typeof u.days) => xs.map((x) => `<section class="sh-s">${head(dayName(x.day, today))}${x.rooms.map((r) => planHtml(r, v)).join('')}</section>`).join('');
  const invited = v.day ? u.invited.filter((r) => localDay(r.startAt, zoneOf(r, v.tz)) === v.day) : u.invited, own = pick(u.days), open = pick(u.open);
  const req = d.requests && !v.day ? `<a class="sh-req" href="/sessions/requests"><span>${d.requests === 1 ? 'A Session request is' : d.requests + ' Session requests are'} waiting for you</span>${ic('right')}</a>` : '';
  const none = !invited.length && !own.length && !open.length;
  const plan = `/sessions/new?when=later${v.day ? '&day=' + v.day : ''}`, on = v.day ? dayName(v.day, today) : '';
  const go = `<div class="sh-plan"><a class="btn-app${none ? '' : ' btn-app--soft'}" href="${plan}">${on ? 'Schedule for ' + esc(on === 'Today' || on === 'Tomorrow' ? on.toLowerCase() : on.split(',')[0]!) : 'Schedule Session'}</a><a class="btn-app btn-app--quiet" href="${plan}&kind=place">In a studio</a></div>`;
  return strip + req + (none ? `<div class="sh-quiet sh-quiet--s"><h2>${on ? (on === 'Today' || on === 'Tomorrow' ? 'Nothing ' + on.toLowerCase() : 'Nothing on ' + on.split(',')[0]) : 'Nothing planned yet'}.</h2>${go}</div>` : '')
    + (invited.length ? `<section class="sh-s" data-tier="invited">${head('Invitations')}${invited.map((r) => planHtml(r, v, true)).join('')}</section>` : '')
    + days(own) + (open.length ? `<h2 class="sh-part">Across Opus</h2>${days(open)}` : '') + (none ? '' : go)
    + `<p class="sh-foot"><button class="see-all" type="button" data-cal>Add to your calendar</button><a class="see-all" href="/account/availability">Availability</a></p>`;
}

/* ---- Past ---- */
export function pastRowHtml(r: HomeRoom, v: HomeView): string {
  const z = zoneOf(r, v.tz), ran = ranFor(r.startAt, r.endAt), day = localDay(r.startAt, z);
  return `<article class="sh-o" data-room="${esc(r.id)}" data-state="ended">${crowdHtml(r, 4)}<div class="sh-r__w"><h3 class="sh-r__t"><a class="sh-r__a" href="${esc(r.href)}">${esc(r.title)}</a></h3><p class="sh-r__who">${whoHtml(r)}</p>
    <p class="sh-r__m">${bits([esc(dayName(day, localDay(v.now, z), true)), ran, placeHtml(r), soundHtml(r)])}</p></div>
    <div class="sh-r__go"><a class="btn-app btn-app--sm btn-app--soft" href="/sessions/new?again=${encodeURIComponent(r.id)}" aria-label="Start again: ${esc(r.title)}">Start again</a></div></article>`;
}
export const pastListHtml = (rooms: HomeRoom[], v: HomeView) => byMonth(rooms, v.tz).map((m) => `<section class="sh-s" data-month="${m.month}">${head(monthName(m.month + '-01'))}${m.rooms.map((r) => pastRowHtml(r, v)).join('')}</section>`).join('');
function pastHtml(d: HomeData, v: HomeView): string {
  if (!d.past.length) return '<div class="sh-quiet sh-quiet--s"><h2>Your Sessions will live here.</h2><p>Who was there, what it was for, and a way back in.</p><a class="btn-app" href="/sessions/new">Start Session</a></div>';
  const with_ = d.circle.length ? `<section class="sh-s sh-c">${head('Made with')}<ul role="list" class="sh-c__l">${d.circle.map((p) => `<li><a href="${esc(p.href)}">${facePic(p.photo)}<b>${esc(first(p.name))}</b><small>${p.n} ${p.n === 1 ? 'Session' : 'Sessions'}</small></a></li>`).join('')}</ul></section>` : '';
  return with_ + `<div data-past>${pastListHtml(d.past, v)}</div>` + (d.more ? `<p class="sh-foot"><button class="btn-app btn-app--soft" type="button" data-more="${d.more}">Show earlier</button></p>` : '');
}

export const tabHtml = (tab: Tab, d: HomeData, v: HomeView): string => (tab === 'live' ? liveHtml(d, v) : tab === 'upcoming' ? upcomingHtml(d, v) : pastHtml(d, v));
/** What waits under each tab: live rooms, what is mine or asks me ahead. Past has no number: nothing there is waiting. */
export function tabCounts(d: HomeData): Record<Tab, number> {
  const live = d.rooms.filter((r) => r.state === 'live').length;
  return { live, upcoming: d.rooms.filter((r) => r.state === 'soon' && r.seat && r.seat !== 'asked').length, past: 0 };
}
