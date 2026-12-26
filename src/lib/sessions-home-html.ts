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
import { actOf, byMonth, doorOf, DOOR_NAME, filtersFor, FILTERS, liveSections, purposeOf, ranFor, tierOf, upcoming, withLine, zoneOf, type Filter, type HomeData, type HomeRoom, type Section, type Tab } from './sessions-home.ts';

/** How rooms are composed: people first (`rooms`), one line each (`rows`), or one open in front of a list (`party`). */
export type Form = 'rooms' | 'rows' | 'party';
export interface HomeView { now: number; tz: string; filter?: Filter; /** Upcoming: one chosen day. */ day?: string | null; form?: Form; /** `party`: the room in front. */ focus?: string | null }

const first = (n: string) => n.trim().split(/\s+/)[0] ?? n;
const bits = (a: (string | false | null | undefined)[]) => a.filter(Boolean).map((x) => `<span>${x}</span>`).join('');

/** The people in it, overlapping, the host first. Anyone who isn't named here is part of a number. */
export function crowdHtml(r: HomeRoom, max = 5, seats = false): string {
  const over = r.count > max, shown = r.people.slice(0, over ? max - 1 : max), left = r.count - shown.length;
  const names = shown.map((p) => (p.you ? 'You' : p.name)).join(', ');
  return `<span class="sh-fs" data-n="${shown.length + (left > 0 ? 1 : 0)}" role="img" aria-label="${esc(names + (left > 0 ? `${names ? ' and ' : ''}${left} more` : ''))}">`
    + shown.map((p) => `<i class="sh-f${p.host ? ' sh-f--host' : ''}">${facePic(p.photo)}</i>`).join('') + (left > 0 ? `<i class="sh-f sh-f--n"><b>+${left}</b></i>` : '')
    // The seats still free, two at most, drawn only where someone could take one.
    + (seats && doorOf(r) !== 'locked' ? '<i class="sh-f sh-f--seat"></i>'.repeat(Math.max(0, Math.min(2, r.capacity - r.count, max - shown.length - (left > 0 ? 1 : 0)))) : '') + '</span>';
}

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
const doorHtml = (r: HomeRoom) => { const d = doorOf(r); return !d || d === 'open' ? '' : (d === 'full' ? '' : ic('lock')) + DOOR_NAME[d]; };
const mutualHtml = (r: HomeRoom) => (r.mutual && !r.seat && !r.people.some((p) => p.friend) ? `${ic('people')}${r.mutual} mutual` : '');

function actHtml(r: HomeRoom, big = false): string {
  const a = actOf(r);
  if (!a) return '';
  const c = `btn-app${big ? '' : ' btn-app--sm'}${a.strong ? '' : ' btn-app--soft'}`, say = `aria-label="${esc(a.label + ': ' + r.title)}"`;
  const main = a.do === 'go' ? `<a class="${c}" href="${esc(r.href)}" ${say}>${esc(a.label)}</a>` : `<button class="${c}" type="button" data-act="${a.do}" ${say}>${esc(a.label)}</button>`;
  const no = r.seat === 'invited' ? `<button class="btn-app${big ? '' : ' btn-app--sm'} btn-app--quiet" type="button" data-act="decline">Not now</button>` : '';
  const out = big && r.state === 'live' && (r.seat === 'host' || r.seat === 'in') ? `<button class="btn-app btn-app--quiet" type="button" data-act="${r.seat === 'host' ? 'end' : 'leave'}">${r.seat === 'host' ? 'End' : 'Leave'}</button>` : '';
  return main + no + out;
}
const waitingHtml = (r: HomeRoom) => (r.waiting ? `<a class="sh-r__ask" href="${esc(r.href)}">${r.waiting === 1 ? '1 person is' : r.waiting + ' people are'} asking to join</a>` : '');

/** A room with people in it. `lead` is the one in front, with its own light. */
export function roomHtml(r: HomeRoom, v: HomeView, o: { lead?: boolean; max?: number; tier?: string } = {}): string {
  const live = r.state === 'live', why = purposeOf(r), z = zoneOf(r, v.tz), h = r.people.find((p) => p.host);
  const k = live ? `<span class="live-word"><i aria-hidden="true"></i>Live</span><time data-since="${r.startAt}">${liveFor(r.startAt, v.now)}</time>${o.tier ? `<span>${esc(o.tier)}</span>` : ''}`
    : `<span>${esc(dayName(localDay(r.startAt, z), localDay(v.now, z), true))}, ${esc(timeAt(r.startAt, z))}</span>`;
  const light = o.lead && h?.photo ? `<span class="sh-r__light atmos" data-of="${esc(h.photo)}" aria-hidden="true"><i style="background-image:url(&quot;${esc(encodeURI(h.photo))}&quot;)"></i></span>` : '';
  return `<article class="sh-r${o.lead ? ' sh-r--lead' : ''}" data-room="${esc(r.id)}" data-state="${r.state}">${light}${crowdHtml(r, o.max ?? 5, o.lead)}
    <div class="sh-r__w"><p class="sh-r__k">${k}</p><h3 class="sh-r__t"><a class="sh-r__a" href="${esc(r.href)}">${esc(r.title)}</a></h3>
      <p class="sh-r__who">${whoHtml(r)}</p>${why ? `<p class="sh-r__why">${esc(why)}</p>` : ''}
      <p class="sh-r__m">${bits([`<span aria-label="${r.count} of ${r.capacity} people">${r.count} of ${r.capacity}</span>`, placeHtml(r), doorHtml(r), mutualHtml(r), soundHtml(r)])}</p>${waitingHtml(r)}</div>
    <div class="sh-r__go">${actHtml(r, o.lead)}</div></article>`;
}

const head = (t: string, more = '') => (t ? `<div class="sh-h"><h2>${esc(t)}</h2>${more}</div>` : '');
const world = '<a class="see-all sh-world" href="/world">View on World</a>';

/** Nobody in a room: your own place, already lit, with the seats around it empty. Nothing here pretends to be anyone. */
function quietHtml(d: HomeData): string {
  const seat = '<i class="sh-f sh-f--seat"></i>';
  const on = d.online.length ? `<div class="sh-on"><p>${d.online.length === 1 ? 'Online now' : `${d.online.length} connections online`}</p><ul role="list">${d.online.slice(0, 8).map((p) => `<li><a href="/sessions/new?with=${encodeURIComponent(p.handle)}" aria-label="Start a Session with ${esc(p.name)}">${facePic(p.photo)}<small>${esc(first(p.name))}</small></a></li>`).join('')}</ul></div>` : '';
  return `<div class="sh-quiet"><span class="sh-fs" data-n="5" aria-hidden="true"><i class="sh-f sh-f--host">${facePic(d.me.photo)}</i>${seat.repeat(4)}</span>
    <h2>The room is yours.</h2><p>Nobody’s in a Session right now.</p><a class="btn-app btn-app--lg" href="/sessions/new">Start Session</a>${on}</div>`;
}

function filterHtml(rooms: HomeRoom[], f: Filter): string {
  const on = filtersFor(rooms);
  if (!on.length) return '';
  return `<div class="sh-flt" role="radiogroup" aria-label="Show" data-seg>${FILTERS.filter((x) => on.includes(x.key)).map((x) => `<button type="button" role="radio" data-filter="${x.key}" aria-checked="${x.key === f}">${x.label}</button>`).join('')}</div>`;
}

const LEAD_NAME = { yours: '', invited: 'You’re invited', connections: 'Your connection', mutual: 'Someone you may know', open: '' };
function liveHtml(d: HomeData, v: HomeView): string {
  const f = filtersFor(d.rooms).includes(v.filter ?? 'all') ? v.filter ?? 'all' : 'all', all = liveSections(d.rooms, f), form = v.form ?? 'rooms';
  const mine = all.find((s) => s.key === 'yours')?.rooms ?? [], rest = all.filter((s) => s.key !== 'yours');
  const voice = d.voice.length ? `<section class="sh-s">${head('Talking in the Opus Discord')}<ul class="sh-v" role="list">${d.voice.map((x) => `<li><a href="${esc(x.href)}" rel="noopener"><span class="sh-v__i">${ic('sound')}</span><span><b>${esc(x.title)}</b><small>${x.n} in the call</small></span></a></li>`).join('')}</ul></section>` : '';
  // A quiet night: what this member has ahead stands under it.
  const ahead = d.rooms.filter((r) => r.state === 'live').length < 3 ? upcoming(d.rooms, v.tz).days.flatMap((x) => x.rooms).slice(0, 2) : [];
  const next = ahead.length ? `<section class="sh-s sh-next">${head('Next')}${ahead.map((r) => planHtml(r, v, true)).join('')}</section>` : '';
  if (!all.length && f === 'all') {
    return quietHtml(d) + voice + next + `<p class="sh-foot">${world}</p>`;
  }
  if (form === 'party') return partyHtml(all, v, filterHtml(d.rooms, f)) + voice + `<p class="sh-foot">${world}</p>`;
  const others = rest.some((s) => s.key !== 'invited') || f !== 'all';
  const sec = (s: Section) => `<section class="sh-s" data-tier="${s.key}">${head(s.title)}<div class="sh-l" data-n="${Math.min(s.rooms.length, 3)}">${s.rooms.map((r) => roomHtml(r, v)).join('')}</div></section>`;
  // The room in front: the member's own, else the first one that matters to them. It stands apart, so its section doesn't repeat it.
  const front = mine[0] ?? rest.flatMap((s) => s.rooms).find((r) => r.state === 'live');
  if (front && !mine.length) for (const s of rest) s.rooms = s.rooms.filter((r) => r !== front);
  const shown = rest.filter((s) => s.rooms.length);
  return (mine.length ? mine : front ? [front] : []).map((r) => roomHtml(r, v, { lead: true, max: 6, tier: LEAD_NAME[tierOf(r)] })).join('') + shown.filter((s) => s.key === 'invited').map(sec).join('') + (others ? filterHtml(d.rooms, f) : '')
    + shown.filter((s) => s.key !== 'invited').map(sec).join('') + (f !== 'all' && !rest.some((s) => s.key !== 'invited') ? '<p class="sh-none">Nothing like that right now.</p>' : '')
    + voice + next + `<p class="sh-foot">${world}</p>`;
}

/** The list of rooms on one side, the chosen one open on the other. On a phone the chosen one opens where it stands. */
function partyHtml(all: Section[], v: HomeView, flt: string): string {
  const rooms = all.flatMap((s) => s.rooms), on = rooms.find((r) => r.id === v.focus) ?? rooms[0];
  if (!on) return flt + '<p class="sh-none">Nothing like that right now.</p>';
  const line = (r: HomeRoom) => `<li><button type="button" class="sh-p__b" data-focus="${esc(r.id)}" aria-pressed="${r === on}">${crowdHtml(r, 3)}<span><b>${esc(r.title)}</b><small>${esc(first(r.people[0]?.name ?? ''))} · ${r.count} of ${r.capacity}</small></span>${r.state === 'live' ? '<i class="live-dot" aria-label="Live"></i>' : ''}</button></li>`;
  return `<div class="sh-p"><div class="sh-p__l">${flt}${all.map((s) => head(s.title || 'Your Session') + `<ul role="list">${s.rooms.map(line).join('')}</ul>`).join('')}</div><div class="sh-p__r">${roomHtml(on, v, { lead: true, max: 6 })}</div></div>`;
}

/* ---- Upcoming ---- */
const untilWords = (at: number, now: number) => { const m = Math.round((at - now) / 60_000); return m < 1 ? 'Now' : m < 60 ? `In ${m} min` : m < 24 * 60 ? `In ${Math.round(m / 60)} ${Math.round(m / 60) === 1 ? 'hour' : 'hours'}` : ''; };
export function planHtml(r: HomeRoom, v: HomeView, withDay = false): string {
  const z = zoneOf(r, v.tz), t = timeAt(r.startAt, z), mine = timeAt(r.startAt, v.tz), away = !r.remote && t !== mine, why = purposeOf(r);
  const note = away ? `${mine} your time` : untilWords(r.startAt, v.now), day = withDay ? dayName(localDay(r.startAt, z), localDay(v.now, z), true) : '';
  return `<article class="sh-u" data-room="${esc(r.id)}" data-state="soon"><p class="sh-u__at">${day ? `<small>${esc(day)}</small>` : ''}<time datetime="${new Date(r.startAt).toISOString()}">${esc(t)}</time>${note ? `<small>${esc(note)}</small>` : ''}</p>
    <div class="sh-r__w"><h3 class="sh-r__t"><a class="sh-r__a" href="${esc(r.href)}">${esc(r.title)}</a></h3><p class="sh-r__who">${whoHtml(r)}</p>${why && !r.seat ? `<p class="sh-r__why">${esc(why)}</p>` : ''}
      <p class="sh-r__m">${bits([placeHtml(r), away ? esc(zoneLabel(r.tz)) : '', `${r.count} of ${r.capacity}`, doorHtml(r), mutualHtml(r), soundHtml(r)])}</p>${waitingHtml(r)}</div>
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
