/**
 * What Explore draws, once: used by the page on the server, by the browser while searching, and by the playground
 * (/lab/explore). Styles: src/styles/explore.css. Behaviour: src/scripts/explore.ts.
 *
 * Three directions for the opening state, on the same data (Bogo 2026-12-28 asked for three to choose from):
 *   a  Stage        one creative at a time, their photograph as the room, their music one press away
 *   b  Front page   a lead story, then an edited page of varied scale
 *   c  Wall         everything at once, each kind of thing its own shape, opened in place
 * The searching and results states are the same in all three.
 *
 * What makes each kind recognisable before a word is read: a person is a circle, a release is its square cover, a sound
 * is its measured waveform, a Session is people in a room with the red ring, a place is a pin.
 */
import { manyOf, roomLine, seatLabel, type XPage, type XPerson, type XSession, type XSound, type XWork } from './explore.ts';
import { TYPE_LABEL, type Completion, type XResult, type XRow, type XType } from './explore-search.ts';
import { strokes } from './feed-html.ts';
import { SEAL_SVG } from './person.ts';
import { sayTile } from './say-tile.ts';

export type Direction = 'a' | 'b' | 'c';
export const DIRECTIONS: Record<Direction, string> = { a: 'Stage', b: 'Front page', c: 'Wall' };

export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
export const css = (u: string) => u.replace(/["\\()\s]/g, (c) => '%' + c.charCodeAt(0).toString(16));
export const pic = (u: string | null | undefined) => (u ? ` style="background-image:url(&quot;${esc(css(u))}&quot;)"` : '');
export const svg = (d: string, w = 1.7) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
export const XI = {
  play: '<svg class="x-i-play" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M8.500 5.600v12.800l10.500-6.400z"/></svg><svg class="x-i-pause" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M7.500 5.500h3.200v13H7.500zM13.300 5.500h3.200v13h-3.200z"/></svg>',
  x: svg('<path d="M6.500 6.500l11 11M17.500 6.500l-11 11"/>'), find: svg('<circle cx="11" cy="11" r="6.500"/><path d="m16 16 4 4"/>'), clock: svg('<circle cx="12" cy="12" r="8"/><path d="M12 7.500V12l3 2"/>'),
  pin: svg('<path d="M12 21s-7-6.200-7-11.500a7 7 0 0 1 14 0C19 14.800 12 21 12 21z"/><circle cx="12" cy="9.500" r="2.500"/>'), save: svg('<path d="M7 4.500h10v15l-5-4-5 4z"/>'), next: svg('<path d="m9.500 5.500 6.500 6.500-6.500 6.500"/>'), prev: svg('<path d="M14.500 5.500 8 12l6.500 6.500"/>'),
  fill: svg('<path d="M7 17 17 7M9 7h8v8"/>'), tune: svg('<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>'),
};
export const seal = (on: boolean | undefined) => (on ? `<span class="x-seal">${SEAL_SVG}<span class="sr-only">Opus Verified</span></span>` : '');
/** A face: their photograph in a circle, else the quiet mark. `live` is the red ring. */
export const face = (u: string | null, cls = '', live = false) => `<span class="x-face${cls ? ' ' + cls : ''}${live ? ' is-live' : ''}${u ? '' : ' st-blank'}"${pic(u)} aria-hidden="true"></span>`;
const LIVE = '<span class="x-live">Live</span>';
export const clock = (ms: number) => Math.floor(ms / 60000) + ':' + String(Math.floor((ms % 60000) / 1000)).padStart(2, '0');

// ---------- the small set of controls every direction shares ----------

type Playable = { k: 'sound'; src: string; title: string; by: string; cover: string; href: string; ms: number } | { k: 'work'; id: string; title: string; by: string; cover: string; href: string };
export const playSound = (s: XSound): Playable => ({ k: 'sound', src: s.src, title: s.title, by: s.by, cover: s.cover, href: s.href, ms: s.ms });
export const playWork = (w: XWork): Playable => ({ k: 'work', id: w.id, title: w.title, by: w.artist, cover: w.cover ?? '', href: w.href });
export const playBtn = (p: Playable, cls = '') => `<button class="x-play${cls ? ' ' + cls : ''}" type="button" data-xp="${esc(JSON.stringify(p))}" aria-label="Play ${esc(p.title)} by ${esc(p.by)}">${XI.play}</button>`;
/** The measured waveform, which is also where you are and how you move. No measurement, a plain line. */
const wave = (s: XSound, n: number) => { const d = s.peaks?.length ? strokes(s.peaks, n) : ''; const bars = d ? `<svg viewBox="0 0 ${n * 4} 100" preserveAspectRatio="none" aria-hidden="true"><path d="${d}"/></svg>` : '<i class="x-wave__flat"></i>';
  return `<span class="x-wave" data-xseek role="slider" tabindex="0" aria-label="Position in ${esc(s.title)}" aria-valuemin="0" aria-valuemax="${Math.round(s.ms / 1000)}" aria-valuenow="0">${bars}<span class="x-wave__on">${bars}</span></span>`; };
const saveBtn = (what: 'work' | 'sound', id: string, on: boolean, title: string) => `<button class="x-ic x-save" type="button" data-xsave="${what}" data-id="${esc(id)}" aria-pressed="${on}" aria-label="Save ${esc(title)}" title="Save">${XI.save}</button>`;
/** Connect is mutual and asks; Follow is one way and quiet (CLAUDE.md, The universal profile). */
export const connect = (p: XPerson, cls = '') => p.tie === 'connected' ? `<a class="btn-app btn-app--soft ${cls}" href="/messages?to=${esc(p.handle)}">Message</a>` : p.tie === 'pending' ? `<a class="btn-app btn-app--soft ${cls}" href="${esc(p.href)}">Requested</a>` : p.tie === 'asked' ? `<a class="btn-app ${cls}" href="/me#requests">Answer request</a>`
  : `<button class="btn-app ${cls}" type="button" data-xconnect="${esc(p.handle)}" data-name="${esc(p.name)}">Connect</button>`;
export const follow = (p: XPerson, cls = '') => `<button class="btn-app btn-app--soft ${cls}" type="button" data-xfollow="${esc(p.handle)}" aria-pressed="${p.follows}">${p.follows ? 'Following' : 'Follow'}</button>`;
/** The one action a Session offers this member. Asking to join is the host's to answer, so it never says "Join". */
export const seat = (s: XSession, cls = '') => s.seat === 'none' ? `<button class="btn-app ${cls}" type="button" data-xjoin="${esc(s.id)}">${s.live ? 'Ask to join' : 'Ask for a place'}</button>` : `<a class="btn-app ${s.seat === 'in' || s.seat === 'invited' ? '' : 'btn-app--soft '}${cls}" href="${esc(s.href)}">${esc(seatLabel(s))}</a>`;
export const facePile = (s: XSession) => (s.faces.length ? `<span class="x-pile" aria-hidden="true">${s.faces.slice(0, 4).map((f) => face(f)).join('')}</span>` : '');
const where = (p: XPerson) => [p.role, p.city].filter(Boolean).join(' · ');
const head = (t: string, more = '') => `<header class="x-head"><h2>${esc(t)}</h2>${more}</header>`;
const seeAll = (q: string, label = 'See all') => `<a class="see-all" href="?q=${encodeURIComponent(q)}" data-xq="${esc(q)}">${esc(label)}</a>`;
/** What of theirs plays first: their open Sound (it can be answered), else their newest release. */
const plays = (p: XPerson): Playable | null => (p.sound ? playSound(p.sound) : p.works.find((w) => w.music) ? playWork(p.works.find((w) => w.music)!) : null);

// ---------- a: the stage ----------

type Act = { k: 'person'; p: XPerson } | { k: 'work'; w: XWork } | { k: 'sound'; s: XSound };
/** The running order: people, with a release and an open collaboration between them so the pace changes. */
export function running(x: XPage, max = 14): Act[] {
  const out: Act[] = [], mine = new Set(x.people.slice(0, 10).flatMap((p) => p.works.map((w) => w.id))), works = x.releases.filter((w) => !mine.has(w.id)), shown = new Set(x.people.map((p) => p.sound?.id)), sounds = x.sounds.filter((s) => !shown.has(s.id));
  x.people.slice(0, 10).forEach((p, i) => { out.push({ k: 'person', p }); if (i % 3 === 1 && works.length) out.push({ k: 'work', w: works.shift()! }); if (i % 3 === 2 && sounds.length) out.push({ k: 'sound', s: sounds.shift()! }); });
  for (const w of works) if (out.length < Math.min(max, 6)) out.push({ k: 'work', w });
  return out.slice(0, max);
}
const strand = (s: XSound, n = 72) => `<div class="x-strand" data-xtrack="${esc(s.src)}">${playBtn(playSound(s))}<span class="x-strand__t"><a href="${esc(s.href)}"><b>${esc(s.title)}</b></a><small>${esc([s.kind, s.bpm && s.bpm + ' BPM', s.mkey].filter(Boolean).join(' · '))}</small></span>${wave(s, n)}<span class="x-time" data-xtime>${clock(s.ms)}</span></div>`;
const disc = (w: XWork) => `<div class="x-strand x-strand--work" data-xtrack="work:${esc(w.id)}">${playBtn(playWork(w))}<span class="x-strand__t"><a href="${esc(w.href)}"><b>${esc(w.title)}</b></a><small>${esc([w.kind, w.year].filter(Boolean).join(' · '))}</small></span><span class="x-bar" aria-hidden="true"><i></i></span></div>`;
function personAct(p: XPerson, i: number, tag = 'li', big = true): string {
  const s = p.live, own = p.works.find((w) => w.music), cover = p.photo ?? p.works[0]?.cover ?? null;
  return `<${tag} class="xa__one" data-act data-name="${esc(p.name)}" data-pic="${esc(cover ?? '')}" aria-label="${esc(p.name)}">
  <div class="xa__pic${p.photo ? '' : cover ? ' xa__pic--art' : ' st-blank'}">${cover ? `<img src="${esc(cover)}" alt=""${i ? ' loading="lazy"' : ' fetchpriority="high"'} decoding="async" />` : ''}</div>
  <div class="xa__t">
    ${s ? `<p class="xa__why xa__why--live">${LIVE}<span>${esc(s.title)}</span></p>` : p.why ? `<p class="xa__why">${esc(p.why)}</p>` : ''}
    <h2 class="xa__n"><a href="${esc(p.href)}">${esc(p.name)}</a>${seal(p.verified)}</h2>
    <p class="xa__r">${esc([p.role, [p.city, p.region].filter(Boolean).join(', ')].filter(Boolean).join(' · '))}</p>
    ${s ? `<p class="xa__room">${facePile(s)}<span>${esc(roomLine(s))}</span>${s.lookingFor ? `<span>Looking for ${esc(s.lookingFor)}</span>` : ''}</p>` : ''}
    ${p.sound ? strand(p.sound) : own ? disc(own) : ''}
    <div class="xa__acts">${s ? seat(s) + connect(p, 'btn-app--soft') : connect(p) + follow(p)}${big && p.hire ? `<a class="btn-app btn-app--quiet" href="${esc(p.hire.href)}">${esc(p.hire.price ? 'For hire, ' + p.hire.price.toLowerCase() : 'For hire')}</a>` : ''}</div>
  </div>
</${tag}>`;
}
const clipLine = (w: XWork) => `<div class="x-strand x-strand--work" data-xtrack="work:${esc(w.id)}">${playBtn(playWork(w))}<span class="x-strand__t"><b>Play a preview</b><small>30 seconds, from Apple Music</small></span><span class="x-bar" aria-hidden="true"><i></i></span></div>`;
const workAct = (w: XWork) => `<li class="xa__one xa__one--art" data-act data-name="${esc(w.title)}" data-pic="${esc(w.cover ?? '')}" aria-label="${esc(w.title)} by ${esc(w.artist)}"><div class="xa__art"><img src="${esc(w.cover ?? '')}" alt="" loading="lazy" decoding="async" /></div>
  <div class="xa__t"><p class="xa__why">New release</p><h2 class="xa__n"><a href="${esc(w.href)}">${esc(w.title)}</a></h2><p class="xa__r">${esc([w.artist, w.kind, w.year].filter(Boolean).join(' · '))}</p>${w.music ? clipLine(w) : ''}<div class="xa__acts"><a class="btn-app" href="${esc(w.href)}">See the credits</a>${saveBtn('work', w.id, w.saved, w.title)}</div></div></li>`;
const soundAct = (s: XSound) => `<li class="xa__one xa__one--art" data-act data-name="${esc(s.title)}" data-pic="${esc(s.cover)}" aria-label="${esc(s.title)} by ${esc(s.by)}"><div class="xa__art"><img src="${esc(s.cover)}" alt="" loading="lazy" decoding="async" /></div>
  <div class="xa__t"><p class="xa__why">Open to collaborators</p><h2 class="xa__n"><a href="${esc(s.href)}">${esc(s.title)}</a></h2><p class="xa__r">${esc(s.by + (s.needs.length ? ' is looking for ' + list(s.needs) : ''))}</p>${strand(s)}<div class="xa__acts"><a class="btn-app" href="${esc(s.href)}">Work on this</a>${saveBtn('sound', s.id, s.saved, s.title)}</div></div></li>`;
const list = (a: string[]) => { const l = a.slice(0, 2).map((x) => x.toLowerCase()); return l.join(' and '); };
const actPic = (a: Act) => (a.k === 'person' ? a.p.photo ?? a.p.works[0]?.cover ?? null : a.k === 'work' ? a.w.cover : a.s.cover);
const actName = (a: Act) => (a.k === 'person' ? a.p.name : a.k === 'work' ? a.w.title : a.s.title);

export function stageHtml(x: XPage): string {
  const acts = running(x);
  if (!acts.length) return firstHtml();
  return `<section class="xa" data-stage aria-roledescription="carousel" aria-label="People to meet">
  <div class="xa__light" data-xlight aria-hidden="true"><i></i><i></i></div>
  <ol class="xa__track" data-track tabindex="0" aria-label="Use the arrow keys to move">${acts.map((a, i) => (a.k === 'person' ? personAct(a.p, i) : a.k === 'work' ? workAct(a.w) : soundAct(a.s))).join('')}
    <li class="xa__one xa__one--end" data-act data-name="The end" data-pic="" aria-label="The end"><div class="xa__t"><h2 class="xa__n">That’s everyone for today.</h2><p class="xa__r">Look for someone in particular.</p>${indexHtml(x)}</div></li></ol>
  <div class="xa__nav" aria-label="In this order"><button class="x-ic" type="button" data-go="-1" aria-label="Previous">${XI.prev}</button><div class="xa__strip" data-strip>${acts.map((a, i) => `<button type="button" class="xa__dot${a.k === 'person' ? '' : ' xa__dot--sq'}${a.k === 'person' && a.p.live ? ' is-live' : ''}" data-to="${i}" aria-label="${esc(actName(a))}"${i ? '' : ' aria-current="true"'}><span${actPic(a) ? pic(actPic(a)) : ' class="st-blank"'}></span></button>`).join('')}</div><button class="x-ic" type="button" data-go="1" aria-label="Next">${XI.next}</button></div>
</section>`;
}

// ---------- b: the front page ----------

const INDEX_MIN = 4;
/** The specialties somebody here works in, as words. The size of a word is how many people it opens. */
export const indexHtml = (x: XPage) => { const top = Math.max(2, ...x.disciplines.map((d) => d.n)); return `<ul class="x-index" role="list">${[...x.disciplines].sort((a, b) => b.n - a.n).map((d) => `<li><a href="?q=${encodeURIComponent(d.q)}" data-xq="${esc(d.q)}" style="--w:${(d.n / top).toFixed(2)}">${esc(d.label)}<sup>${d.n}</sup></a></li>`).join('')}</ul>`; };
const personTile = (p: XPerson) => { const a = plays(p); return `<li class="x-person"${a ? ` data-xtrack="${esc(a.k === 'sound' ? a.src : 'work:' + a.id)}"` : ''}><a class="x-person__a" href="${esc(p.href)}">${face(p.photo ?? null, 'x-face--lg', !!p.live)}<b>${esc(p.name)}${seal(p.verified)}</b><span>${esc(p.role)}</span><small>${esc(p.why || p.city)}</small></a>${a ? playBtn(a, 'x-play--on') : ''}</li>`; };
const coverTile = (w: XWork, lg = false) => `<li class="x-cover${lg ? ' x-cover--lg' : ''}" data-xtrack="work:${esc(w.id)}"><a class="x-cover__p" href="${esc(w.href)}" aria-label="${esc(w.title)} by ${esc(w.artist)}"><img src="${esc(w.cover ?? '')}" alt="" loading="lazy" decoding="async" /></a>${w.music ? playBtn(playWork(w), 'x-play--on') : ''}<span class="x-cover__t"><b>${esc(w.title)}</b><small>${esc(w.artist)}</small></span></li>`;
const collabRow = (s: XSound) => `<li class="x-collab" data-xtrack="${esc(s.src)}"><span class="x-collab__c"${pic(s.cover)}>${playBtn(playSound(s), 'x-play--on')}</span><span class="x-collab__t"><a href="${esc(s.href)}"><b>${esc(s.title)}</b></a><small>${esc(s.by)}</small></span>${wave(s, 48)}<span class="x-collab__n"><b>${esc(s.needs.length ? 'Needs ' + list(s.needs) : s.kind)}</b><small>${esc([s.bpm && s.bpm + ' BPM', s.mkey, s.genre].filter(Boolean).slice(0, 2).join(' · '))}</small></span>${saveBtn('sound', s.id, s.saved, s.title)}</li>`;
const room = (s: XSession) => `<article class="x-room"><a class="x-room__h" href="${esc(s.href)}">${face(s.host.photo, 'x-face--md', s.live)}<span><b>${esc(s.title)}</b><small>${esc(s.host.name)}</small></span></a><p class="x-room__l">${s.live ? LIVE : `<span>${esc(s.when)}</span>`}<span>${esc(roomLine(s))}</span></p>${s.lookingFor ? `<p class="x-room__w">Looking for ${esc(s.lookingFor)}</p>` : ''}<div class="x-room__f">${facePile(s)}${seat(s, 'btn-app--sm')}</div></article>`;
const words = (t: { lead: string; rest: string }) => [t.lead, t.rest].filter(Boolean).join(' ');
const say = (p: XPage['posts'][number]) => { const t = sayTile(p.body, p.id); return `<li class="x-say"><a href="${esc(p.href)}">${p.pic ? `<span class="x-say__p"${pic(p.pic)}></span>` : ''}<q>${esc(words(t))}</q></a><a class="x-say__by" href="${esc(p.by.href)}">${face(p.by.photo)}<span>${esc(p.by.name)}</span></a></li>`; };
const firstHtml = () => `<div class="state"><h3>Be the beginning.</h3><p>Nobody else is public yet. What you share is the first thing the next person finds.</p><div class="state__acts"><a class="btn-app" href="/sounds/new">Share a sound</a><a class="btn-app btn-app--soft" href="/account/invite">Invite someone</a></div></div>`;

/**
 * The order is the argument: a person first, a door that is open now beside them, then more people, then what they
 * made, then work that wants you in it. A part with too little to say is not drawn, so a quiet week is a shorter page.
 */
export function frontHtml(x: XPage): string {
  if (!x.people.length && !x.releases.length && !x.sounds.length) return firstHtml();
  const lead = x.people.filter((p) => p.photo).slice(0, 4), leads = new Set(lead.map((p) => p.pid)), rest = x.people.filter((p) => !leads.has(p.pid));
  // A room already on the lead is not said twice; with no other room the lead takes the whole width.
  const rooms = [...x.live, ...x.soon].filter((s) => !lead[0]?.live || s.id !== lead[0].live.id).slice(0, 2), side = rooms.length ? { t: rooms.some((s) => s.live) ? 'Happening now' : 'Coming up', h: rooms.map(room).join('') } : null;
  // "Open to collaborators" is said only of Sounds that ask for somebody. The others are simply new, and fill what is left of five.
  const asks = (s: XSound) => !!s.needs.length || s.kind === 'Open verse' || s.kind === 'Remix opportunity', asking = x.sounds.filter(asks).slice(0, 5), fresh = x.sounds.filter((s) => !asks(s)).slice(0, 5 - asking.length);
  const sounds = [['Open to collaborators', 'Open to collaborators', asking], ['New sounds', 'sounds', fresh]] as const, collab = asking.length + fresh.length > 0, covers = x.releases.slice(0, 7), wall = covers.length >= 5;
  const aside = (x.disciplines.length >= INDEX_MIN ? `<section class="x-sec">${head('By specialty')}${indexHtml(x)}</section>` : '') + (x.around && (!x.around.near || x.around.people.some((p) => !leads.has(p.pid))) ? `<section class="x-sec">${head(x.around.near ? 'Nearest to ' + x.around.city : 'In ' + x.around.city, `<a class="see-all" href="${esc(x.around.href)}">Open in World</a>`)}<ul class="x-near" role="list">${x.around.people.map((p) => `<li><a href="${esc(p.href)}">${face(p.photo, '', !!p.live)}<span><b>${esc(p.name)}${seal(p.verified)}</b><small>${esc(x.around!.near ? where(p) : p.role)}</small></span></a></li>`).join('')}</ul></section>` : '');
  return `<div class="xb">
  ${lead.length ? `<div class="xb__top${side ? '' : ' xb__top--wide'}"><section class="xa xa--lead" data-stage aria-roledescription="carousel" aria-label="People to meet"><div class="xa__light" data-xlight aria-hidden="true"><i></i><i></i></div><ol class="xa__track" data-track tabindex="0" aria-label="Use the arrow keys to move">${lead.map((p, i) => personAct(p, i, 'li', false)).join('')}</ol>${lead.length > 1 ? `<div class="xa__nav"><div class="xa__strip" data-strip>${lead.map((p, i) => `<button type="button" class="xa__dot${p.live ? ' is-live' : ''}" data-to="${i}" aria-label="${esc(p.name)}"${i ? '' : ' aria-current="true"'}><span${pic(p.photo)}></span></button>`).join('')}</div></div>` : ''}</section>${side ? `<section class="xb__side">${head(side.t)}${side.h}</section>` : ''}</div>` : ''}
  ${rest.length ? `<section class="x-sec">${head('People to meet')}<ul class="x-row x-people" role="list">${rest.slice(0, 14).map(personTile).join('')}</ul></section>` : ''}
  ${covers.length ? `<section class="x-sec">${head('New releases')}<ul class="${wall ? 'xb__covers' : 'xb__few'}" role="list">${covers.map((w, i) => coverTile(w, wall && !i)).join('')}</ul></section>` : ''}
  ${collab || aside ? `<div class="xb__two">${collab ? `<div>${sounds.map(([t, q, l]) => (l.length ? `<section class="x-sec">${head(t, seeAll(q))}<ul class="x-collabs" role="list">${l.map(collabRow).join('')}</ul></section>` : '')).join('')}</div>` : ''}${aside ? `<div class="xb__aside">${aside}</div>` : ''}</div>` : ''}
  ${x.posts.length > 1 ? `<section class="x-sec">${head('In their words')}<ul class="x-row x-says" role="list">${x.posts.map(say).join('')}</ul></section>` : ''}
  ${x.offers.length ? `<section class="x-sec">${head('Services and paid work', '<a class="see-all" href="/services">See all</a>')}<ul class="x-offers" role="list">${x.offers.slice(0, 4).map((o) => `<li><a href="${esc(o.href)}">${face(o.photo)}<span><b>${esc(o.title)}</b><small>${esc([o.by, o.line].filter(Boolean).join(' · '))}</small></span><span class="x-price">${esc(o.price)}</span></a></li>`).join('')}</ul></section>` : ''}
  <section class="x-sec" data-xrecent hidden>${head('Recently viewed')}<ul class="x-row x-recent" role="list"></ul></section>
</div>`;
}

// ---------- c: the wall ----------

type Tile = { k: 'person'; p: XPerson } | { k: 'work'; w: XWork; lg: boolean } | { k: 'sound'; s: XSound } | { k: 'room'; s: XSession } | { k: 'say'; p: XPage['posts'][number] } | { k: 'studio'; s: XPage['studios'][number] };
/** One of each kind in turn, so the wall keeps changing shape; live rooms open it. */
export function wallOrder(x: XPage, max = 32): Tile[] {
  const q: Tile[][] = [x.people.map((p) => ({ k: 'person', p })), x.releases.map((w, i) => ({ k: 'work', w, lg: i % 5 === 0 })), x.sounds.map((s) => ({ k: 'sound', s })), x.people.slice(12).map((p) => ({ k: 'person', p })), x.posts.map((p) => ({ k: 'say', p })), x.studios.filter((s) => s.photo).map((s) => ({ k: 'studio', s }))];
  q[0] = q[0]!.slice(0, 12);
  const out: Tile[] = [...x.live, ...x.soon.slice(0, 1)].slice(0, 3).map((s) => ({ k: 'room', s }));
  for (let i = 0; out.length < max && q.some((l) => i < l.length); i++) for (const l of q) if (l[i] && out.length < max) out.push(l[i]!);
  return out;
}
export function tileHtml(t: Tile, i: number): string {
  const at = `data-peek="${i}"`;
  if (t.k === 'person') return `<li class="xc__t xc__t--person" ${at}><button class="xc__hit" type="button" aria-haspopup="dialog" aria-label="${esc(t.p.name + ', ' + where(t.p))}">${face(t.p.photo, 'x-face--fill', !!t.p.live)}<b>${esc(t.p.name)}${seal(t.p.verified)}</b><small>${esc(t.p.role)}</small></button></li>`;
  if (t.k === 'work') return `<li class="xc__t xc__t--work${t.lg ? ' xc__t--lg' : ''}" ${at} data-xtrack="work:${esc(t.w.id)}"><button class="xc__hit" type="button" aria-haspopup="dialog" aria-label="${esc(t.w.title + ' by ' + t.w.artist)}"><img src="${esc(t.w.cover ?? '')}" alt="" loading="lazy" decoding="async" /></button>${t.w.music ? playBtn(playWork(t.w), 'x-play--on') : ''}</li>`;
  if (t.k === 'sound') return `<li class="xc__t xc__t--sound" ${at} data-xtrack="${esc(t.s.src)}"><button class="xc__hit" type="button" aria-haspopup="dialog" aria-label="${esc(t.s.title + ' by ' + t.s.by)}"><b>${esc(t.s.title)}</b><small>${esc(t.s.needs.length ? 'Needs ' + list(t.s.needs) : t.s.by)}</small></button><div class="xc__w">${playBtn(playSound(t.s), 'x-play--sm')}${wave(t.s, 44)}</div></li>`;
  if (t.k === 'room') return `<li class="xc__t xc__t--room" ${at}><button class="xc__hit" type="button" aria-haspopup="dialog" aria-label="${esc((t.s.live ? 'Live Session: ' : 'Session: ') + t.s.title)}"><span class="xc__room">${face(t.s.host.photo, 'x-face--md', t.s.live)}${facePile(t.s)}</span>${t.s.live ? LIVE : `<small>${esc(t.s.when)}</small>`}<b>${esc(t.s.title)}</b><small>${esc([t.s.host.name, roomLine(t.s)].join(' · '))}</small></button></li>`;
  if (t.k === 'say') { const s = sayTile(t.p.body, t.p.id); return `<li class="xc__t xc__t--say" ${at}><button class="xc__hit" type="button" aria-haspopup="dialog"><q>${esc(words(s))}</q><small>${esc(t.p.by.name)}</small></button></li>`; }
  return `<li class="xc__t xc__t--studio"><a class="xc__hit" href="${esc(t.s.href)}"><img src="${esc(t.s.photo ?? '')}" alt="" loading="lazy" decoding="async" /><span><b>${esc(t.s.name)}</b><small>${esc(t.s.city)}</small></span></a></li>`;
}
export function wallHtml(x: XPage): string {
  const t = wallOrder(x);
  return t.length ? `<ul class="xc" role="list" data-wall>${t.map(tileHtml).join('')}</ul><dialog class="sheet x-peek" data-xpeek aria-label="Preview"><header class="sheet__head"><span></span><button class="icon-btn" type="button" data-sheet-close aria-label="Close">${XI.x}</button></header><div class="sheet__body" data-xpeek-b></div></dialog>` : firstHtml();
}
/** A thing from the wall, opened where it stands: enough to decide, and the action itself. */
export function peekHtml(t: Tile): string {
  if (t.k === 'person') { const p = t.p, own = p.works.filter((w) => w.cover).slice(0, 4); return `<div class="x-pk x-pk--person">${face(p.photo, 'x-face--xl', !!p.live)}<h2><a href="${esc(p.href)}">${esc(p.name)}</a>${seal(p.verified)}</h2><p>${esc(where(p))}</p>${p.why ? `<p class="x-pk__why">${esc(p.why)}</p>` : ''}${p.live ? `<div class="x-pk__room">${LIVE}<b>${esc(p.live.title)}</b><small>${esc(roomLine(p.live))}</small></div>` : ''}${p.sound ? strand(p.sound, 60) : own.find((w) => w.music) ? disc(own.find((w) => w.music)!) : ''}<div class="xa__acts">${p.live ? seat(p.live) + connect(p, 'btn-app--soft') : connect(p) + follow(p)}</div>${own.length ? `<ul class="x-pk__w" role="list">${own.map((w) => `<li><a href="${esc(w.href)}" aria-label="${esc(w.title)}"><img src="${esc(w.cover!)}" alt="" /></a></li>`).join('')}</ul>` : ''}<a class="see-all" href="${esc(p.href)}">View full profile</a></div>`; }
  if (t.k === 'work') return `<div class="x-pk"><img class="x-pk__art" src="${esc(t.w.cover ?? '')}" alt="" /><h2><a href="${esc(t.w.href)}">${esc(t.w.title)}</a></h2><p>${esc([t.w.artist, t.w.kind, t.w.year].filter(Boolean).join(' · '))}</p>${t.w.music ? clipLine(t.w) : ''}<div class="xa__acts"><a class="btn-app" href="${esc(t.w.href)}">See the credits</a>${saveBtn('work', t.w.id, t.w.saved, t.w.title)}</div></div>`;
  if (t.k === 'sound') return `<div class="x-pk"><img class="x-pk__art" src="${esc(t.s.cover)}" alt="" /><h2><a href="${esc(t.s.href)}">${esc(t.s.title)}</a></h2><p>${esc(t.s.by + (t.s.needs.length ? ' is looking for ' + list(t.s.needs) : ''))}</p>${strand(t.s, 60)}<div class="xa__acts"><a class="btn-app" href="${esc(t.s.href)}">Work on this</a>${saveBtn('sound', t.s.id, t.s.saved, t.s.title)}</div></div>`;
  if (t.k === 'room') return `<div class="x-pk">${face(t.s.host.photo, 'x-face--xl', t.s.live)}<h2><a href="${esc(t.s.href)}">${esc(t.s.title)}</a></h2><p>${esc([t.s.live ? 'Live' : t.s.when, t.s.host.name, roomLine(t.s)].filter(Boolean).join(' · '))}</p>${t.s.lookingFor ? `<p class="x-pk__why">Looking for ${esc(t.s.lookingFor)}</p>` : ''}${facePile(t.s)}<div class="xa__acts">${seat(t.s)}</div></div>`;
  if (t.k === 'say') return `<div class="x-pk"><q class="x-pk__q">${esc(t.p.body)}</q><a class="x-say__by" href="${esc(t.p.by.href)}">${face(t.p.by.photo)}<span>${esc(t.p.by.name)}</span></a><div class="xa__acts"><a class="btn-app btn-app--soft" href="${esc(t.p.href)}">Open post</a></div></div>`;
  return '';
}
export const openingHtml = (d: Direction, x: XPage) => (d === 'a' ? stageHtml(x) : d === 'b' ? frontHtml(x) : wallHtml(x));

// ---------- searching ----------

/** Sentences to start from, each made from someone or something that is really here, so none of them finds nothing. */
export function suggestions(x: XPage): string[] {
  const out: string[] = [], add = (s: string | false | null | undefined | 0) => { if (s && !out.includes(s)) out.push(s); }, away = x.people.filter((p) => p.tie !== 'connected');
  const p = away.find((y) => y.city && y.role) ?? x.people.find((y) => y.city && y.role), h = x.people.find((y) => y.hire && y.role && y !== p), m = away.find((y) => y.mutual && y.role && y.roleKey !== p?.roleKey && y.roleKey !== h?.roleKey), s = x.sounds.find((y) => y.bpm);
  add(p && manyOf(p.role) + ' in ' + p.city); add(s && manyOf(s.kind) + ' at ' + s.bpm + ' BPM'); add(h && manyOf(h.role) + ' available for hire'); add(m && manyOf(m.role) + ' with mutual connections'); add(x.live.length > 0 && 'Live sessions'); add(x.studios[0]?.city && 'Studios in ' + x.studios[0].city);
  return out.slice(0, 5);
}
const BROWSE: [XType, (x: XPage) => boolean][] = [['person', (x) => x.people.length > 0], ['sound', (x) => x.sounds.length > 0], ['release', (x) => x.releases.length > 0], ['session', (x) => x.live.length + x.soon.length > 0], ['studio', (x) => x.studios.length > 0], ['service', (x) => x.offers.some((o) => !o.wanted)], ['opportunity', (x) => x.offers.some((o) => o.wanted)], ['post', (x) => x.posts.length > 0]];
/** Before anything is typed: what you looked for, what would find something, and the kinds of thing there are. */
export function focusHtml(x: XPage, recent: string[]): string {
  const line = (q: string, icon: string, drop = false) => `<li><button type="button" class="x-line" data-xq="${esc(q)}">${icon}<span>${esc(q)}</span></button>${drop ? `<button type="button" class="x-ic x-drop" data-xforget="${esc(q)}" aria-label="Remove ${esc(q)}">${XI.x}</button>` : ''}</li>`;
  const s = suggestions(x), people = x.people.slice(0, 6);
  return `<div class="xf">${recent.length ? `<section>${head('Recent', '<button type="button" class="see-all" data-xforget-all>Clear</button>')}<ul role="list">${recent.slice(0, 5).map((q) => line(q, XI.clock, true)).join('')}</ul></section>` : ''}${s.length ? `<section>${head('Try')}<ul role="list">${s.map((q) => line(q, XI.find)).join('')}</ul></section>` : ''}<section>${head('Look through')}<ul class="xf__kinds" role="list">${BROWSE.filter(([, on]) => on(x)).map(([t]) => `<li><button type="button" class="x-chip" data-xtype="${t}">${esc(TYPE_LABEL[t])}</button></li>`).join('')}</ul></section>${people.length ? `<section class="xf__ppl">${head('People to meet')}<ul class="x-row" role="list">${people.map((p) => `<li><a href="${esc(p.href)}">${face(p.photo, 'x-face--md', !!p.live)}<span>${esc(p.name)}</span></a></li>`).join('')}</ul></section>` : ''}</div>`;
}

// ---------- results ----------

const sub = (r: XRow) => [r.why ? `<em>${esc(r.why)}</em>` : '', esc(r.sub)].filter(Boolean).join(' · ');
export function rowHtml(r: XRow, big = false): string {
  const p = r.play, named = { title: p?.title ?? r.title, by: r.type === 'person' ? r.title : r.sub.split(' · ')[0] ?? '', cover: p?.img ?? r.img ?? '', href: r.href }, play: Playable | null = p ? (p.src ? { k: 'sound', src: p.src, ...named, ms: p.ms ?? 0 } : p.work ? { k: 'work', id: p.work, ...named } : null) : null;
  const art = r.type === 'place' ? `<span class="x-r__p x-r__p--pin">${XI.pin}</span>` : r.type === 'session' || r.round || r.type === 'service' || r.type === 'opportunity' || r.type === 'post' ? face(r.img, 'x-r__p', !!r.live) : `<span class="x-r__p x-r__p--sq${r.img ? '' : ' st-blank'}"${pic(r.img)}></span>`;
  return `<li class="x-r${big ? ' x-r--big' : ''} x-r--${r.type}" data-key="${esc(r.key)}"${play ? ` data-xtrack="${esc(play.k === 'sound' ? play.src : 'work:' + play.id)}"` : ''}><a class="x-r__a" href="${esc(r.href)}" data-xopen>${art}<span class="x-r__t"><b>${esc(r.title)}${seal(r.verified)}</b><small>${sub(r)}</small></span></a>${r.live ? LIVE : ''}${r.paid ? '<span class="paid">Paid</span>' : ''}${play ? playBtn(play, 'x-play--sm') : ''}${big && r.meet ? `<button class="btn-app btn-app--soft btn-app--sm" type="button" data-xconnect="${esc(r.handle!)}" data-name="${esc(r.title)}">Connect</button>` : ''}</li>`;
}
/** `towns` are places from the bundled list that nobody here is in yet: they still open in World. */
export function resultsHtml(res: XResult, o: { type: XType | null; on: string[]; kinds: { type: XType; label: string; total: number }[] }): string {
  const q = esc(res.q), chips = res.chips.map((c) => `<button type="button" class="x-chip x-fact" data-xq="${esc(c.without)}" data-keep aria-label="Remove ${esc(c.label)}">${esc(c.label)}${XI.x}</button>`).join('');
  // A way to narrow is drawn only when there is something to narrow.
  const kinds = (o.kinds.length > 1 && o.kinds.reduce((n, k) => n + k.total, 0) > 6) || o.type ? `<div class="x-kinds" role="group" aria-label="Show"><button type="button" class="x-chip" data-xtype="" aria-pressed="${!o.type}">All</button>${o.kinds.map((k) => `<button type="button" class="x-chip" data-xtype="${k.type}" aria-pressed="${o.type === k.type}">${esc(k.label)} <span>${k.total}</span></button>`).join('')}</div>` : '';
  const filters = res.filters.length ? `<button type="button" class="x-chip x-tune" data-sheet-open="x-filters">${XI.tune}Filters${o.on.length ? ` <span>${o.on.length}</span>` : ''}</button><div class="x-filters">${res.filters.map((f) => `<button type="button" class="x-chip" data-xon="${esc(f.key)}" aria-pressed="${o.on.includes(f.key)}">${esc(f.label)} <span>${f.n}</span></button>`).join('')}</div>` : '';
  const note = res.fixed ? `<p class="x-note">Showing results for <b>${esc(res.fixed)}</b></p>` : '';
  const body = res.total
    ? `${res.top ? `<section class="xr__top">${head('Top result')}<ul role="list">${rowHtml(res.top, true)}</ul></section>` : ''}${res.sections.map((s) => `<section class="xr__s xr__s--${s.type}">${head(s.label, !o.type && s.total > s.rows.length ? `<button type="button" class="see-all" data-xtype="${s.type}">See all ${s.total}</button>` : '')}<ul class="${s.type === 'release' ? 'xr__covers' : ''}" role="list">${s.rows.map((r) => rowHtml(r)).join('')}</ul></section>`).join('')}${res.near ? `<section class="xr__s xr__near">${head('Close, without ' + res.near.missing)}<ul role="list">${res.near.rows.slice(0, 5).map((r) => rowHtml(r)).join('')}</ul></section>` : ''}`
    : res.near ? `<p class="x-note">Nobody and nothing matches all of that yet. Without <b>${esc(res.near.missing)}</b>, this is the closest.</p><section class="xr__s"><ul role="list">${res.near.rows.map((r) => rowHtml(r)).join('')}</ul></section>`
    : `<div class="x-none"><h2>${q ? 'Nothing on Opus matches “' + q + '”.' : 'Nothing here yet.'}</h2><p>Try a name, a craft, a city, or a sound’s tempo.</p></div>`;
  const tools = chips || kinds || filters ? `<div class="xr__tools">${chips ? `<div class="x-facts" role="group" aria-label="Understood as">${chips}</div>` : ''}${kinds}${filters}</div>` : '';
  return `${tools}${note}<div class="xr__b${res.top ? ' has-top' : ''}">${body}</div>`;
}
/** What the sentence could become, while it is being typed: only phrases; names are already in the results under it. */
export const completeHtml = (c: Completion[], q: string) => c.filter((x) => x.kind === 'words').slice(0, 3).map((x) => { const t = x.text, n = t.toLowerCase().startsWith(q.toLowerCase()) ? q.length : 0; return `<button type="button" class="x-comp" data-xq="${esc(t)}">${XI.find}<span>${esc(t.slice(0, n))}<b>${esc(t.slice(n))}</b></span></button>`; }).join('');
