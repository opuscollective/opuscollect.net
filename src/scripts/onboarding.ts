/**
 * Joining Opus, on one page (pages/start.astro). Moves between the stages, flies the planet with them, and talks to the
 * server twice: a draft after "What do you do?", and the one request that makes the member part of Opus.
 * The counters are given only what that request answered: no answer, no movement.
 */
import { WorldStage, type Pin, type Shot } from '@/scripts/world-stage';
import { rollTo } from '@/scripts/roll';
import { between, facing } from '@/lib/globe-math';
import { SCENES } from '@/lib/auth-earth';
import { cityWords, from, placeLine, type Arrival, type Population } from '@/lib/population';
import { regionName } from '@/lib/place-short';
import { PLACE_BY_ID } from '@/data/places';
import { geoPoint } from '@/scripts/geo-lookup';
import { nearestCity } from '@/lib/city-search';
import { cropPhoto } from '@/scripts/image';
import { shareOrCopy } from '@/scripts/share';
import { ENTER_KEY } from '@/scripts/auth-enter';

type Stage = 'who' | 'what' | 'where' | 'confirm' | 'city' | 'welcome';
interface State { stage: Stage; verified: boolean; name: string; handle: string; photo: string; gated: boolean; roles: string[]; place: string; uid: string; vis: string; arrival: Arrival | null; home: string }

const ob = document.querySelector<HTMLElement>('[data-setup]')!;
const S = JSON.parse(ob.dataset.state!) as State;
const $ = <T extends HTMLElement = HTMLElement>(q: string, in_: ParentNode = ob) => in_.querySelector<T>(q)!;
const stageEl = (s: Stage) => $(`[data-s="${s}"]`);
const who = stageEl('who') as HTMLFormElement, what = stageEl('what') as HTMLFormElement, where = stageEl('where') as HTMLFormElement;
const every = $('[data-every]', what);
const fluid = () => document.documentElement.dataset.motion === 'fluid';
const say = (el: HTMLElement, t = '', bad = false) => { el.textContent = t; el.classList.toggle('is-bad', bad); };
const store = { get: (k: string) => { try { return sessionStorage.getItem(k); } catch { return null; } }, set: (k: string, v: string | null) => { try { if (v === null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); } catch { /* private mode */ } } };
/** They pressed Continue on the last question but still had an email to confirm: once it is, they don't press it again. */
// Per account: the next person to use this tab never meets what someone else typed, or publishes by their press.
const GO = `opus.start.go.${S.uid}`, DRAFT = `opus.start.draft.${S.uid}`;

/* ---------- the planet ---------- */
const planet = new WorldStage($<HTMLCanvasElement>('[data-ob-planet]'));
const me = $('[data-pin-me]'), home = $('[data-pin-home]');
const HOME_OF_OPUS = { lat: 33.5186, lng: -86.8104 }; // Birmingham, where Opus began
let here: { lat: number; lng: number } | null = null, at: Stage = S.stage, extra: Pin[] = [];

function shot(s: Stage): Shot {
  const W = innerWidth, H = innerHeight, low = SCENES.low.pose, R = Math.max(570, W * .76);
  const rising = (top: number, turn: number): Shot => ({ x: W / 2, y: H * top + R, r: R, pose: [low[0]! + turn, low[1]!, low[2]!], turn: true });
  if (s === 'what') return rising(every.hidden ? .7 : .9, .5);
  if (s === 'where' && here) return { x: W / 2, y: H * .68 + R, r: R, pose: facing(here.lat, here.lng, .9) };
  if (s === 'where' || s === 'confirm') return rising(.62, .95);
  if (s === 'city' && here) { const r = Math.max(H * 1.05, W * .62), up = .56, y = H <= 700 ? .2 : .3; return { x: W / 2, y: H * y + up * r, r, pose: facing(here.lat, here.lng, up) }; }
  if (s === 'welcome') {
    const r = Math.min(H * .26, W * .4), lng = here ? between(here.lng, HOME_OF_OPUS.lng) : HOME_OF_OPUS.lng;
    return { x: W / 2, y: H * (W <= 640 ? .31 : .33), r, pose: facing(22, lng, 0), look: [1.5, .9, 1.2, 1.2], turn: false };
  }
  return rising(.66, 0);
}
const pins = () => planet.show([...(here ? [{ ...here, el: me }] : []), { ...HOME_OF_OPUS, el: home }, ...extra]);
const fly = (ms?: number) => { ob.classList.toggle('has-city', !!here); pins(); planet.fly(shot(at), ms); };
fly(0);
planet.start().then((ok) => { ob.classList.toggle('is-flat', !ok); if (ok) fly(0); });
let rz = 0;
addEventListener('resize', () => { cancelAnimationFrame(rz); rz = requestAnimationFrame(() => planet.fly(shot(at), 0)); });

/* ---------- from one stage to the next ---------- */
const back = $('[data-back]'), leave = $<HTMLAnchorElement>('[data-leave]');
const BEFORE: Partial<Record<Stage, Stage>> = { what: 'who', where: 'what', confirm: 'where' };
let moving = 0;
function go(to: Stage, opts: { ms?: number; focus?: boolean; history?: boolean } = {}) {
  const was = stageEl(at), next = stageEl(to), same = at === to;
  const show = () => {
    ob.querySelectorAll<HTMLElement>('[data-s]').forEach((s) => { s.hidden = s !== next; s.classList.remove('is-in', 'is-out'); });
    ob.dataset.at = to; next.classList.add('is-in'); scrollTo(0, 0);
    back.hidden = !BEFORE[to];
    leave.textContent = to === 'city' ? 'Skip' : 'Finish later'; leave.hidden = to === 'welcome';
    // A keyboard never comes up by itself on a phone; there, and for a screen reader, the question is where you arrive.
    if (opts.focus !== false) (matchMedia('(pointer: fine)').matches ? next.querySelector<HTMLElement>('input:not([type="file"], [type="hidden"], [type="checkbox"])') ?? next.querySelector('h1') : next.querySelector('h1'))?.focus({ preventScroll: true });
  };
  clearTimeout(moving); at = to; fly(opts.ms ?? 1500);
  if (opts.history !== false && !same && BEFORE[to]) history.pushState({ ob: to }, '');
  if (same || !fluid()) { show(); return; }
  was.classList.add('is-out'); moving = window.setTimeout(show, 150);
}
back.addEventListener('click', () => { const b = BEFORE[at]; store.set(GO, null); if (b) go(b, { history: false }); });
history.replaceState({ ...history.state, ob: S.stage }, '');
addEventListener('popstate', (e) => { const s = (e.state as { ob?: Stage } | null)?.ob; if (s && BEFORE[at] && s !== at) go(s, { history: false }); });

/* ---------- who ---------- */
const nameIn = $<HTMLInputElement>('[name="displayName"]', who), userIn = $<HTMLInputElement>('[name="handle"]', who);
const uSay = $('[data-say]', who), uOk = $('[data-u-ok]', who), file = $<HTMLInputElement>('[data-photo]', who);
const faces = ob.querySelectorAll<HTMLElement>('[data-face]');
const face = (src: string) => faces.forEach((f) => { f.style.backgroundImage = `url("${src}")`; f.classList.add('has-photo'); });
if (S.photo) face(S.photo);
let photo: Blob | null = null, typed = !!S.handle, freeName = S.handle, ask = 0, asking = 0;
const slug = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30);
async function check(u = userIn.value.trim(), quiet = false): Promise<boolean> {
  const n = ++asking; clearTimeout(ask);
  if (!u) { uOk.className = 'ob__ok'; freeName = ''; if (!quiet) say(uSay, 'Choose a username.', true); return false; }
  if (u === freeName) { uOk.className = 'ob__ok is-ok'; say(uSay); return true; }
  uOk.className = 'ob__ok is-on';
  const r = await fetch('/api/profile/username?u=' + encodeURIComponent(u)).catch(() => null);
  const d = (await r?.json().catch(() => null)) as { ok?: boolean; username?: string; reason?: string; suggest?: string; error?: string } | null;
  if (n !== asking) return false;
  // Out of reach: the save checks it again, so nobody is held up here.
  if (!r || !d || r.status === 429 || r.status >= 500) { uOk.className = 'ob__ok'; say(uSay); return true; }
  uOk.className = 'ob__ok' + (d.ok ? ' is-ok' : '');
  if (d.ok) { freeName = u; say(uSay); return true; }
  say(uSay, d.reason ?? d.error ?? 'That username isn’t free.', true);
  if (d.suggest) {
    // A name nobody typed yet simply gets the free one; someone who chose theirs is offered it.
    if (!typed) { userIn.value = freeName = d.suggest; uOk.className = 'ob__ok is-ok'; say(uSay); return true; }
    const b = document.createElement('button'); b.type = 'button'; b.textContent = '@' + d.suggest; b.addEventListener('click', () => { userIn.value = d.suggest!; freeName = d.suggest!; void check(); userIn.focus(); });
    uSay.append(' Try ', b);
  }
  return false;
}
const soon = () => { clearTimeout(ask); asking++; uOk.className = 'ob__ok'; if (!typed) say(uSay); ask = window.setTimeout(() => void check(undefined, true), 320); };
nameIn.addEventListener('input', () => { nameIn.closest('.field')!.classList.remove('has-error'); if (!typed) { userIn.value = slug(nameIn.value); soon(); } keep(); });
userIn.addEventListener('input', () => { typed = !!userIn.value; const c = userIn.value.replace(/^@+/, '').replace(/\s+/g, '-').toLowerCase(); if (c !== userIn.value) userIn.value = c; soon(); keep(); });
file.addEventListener('change', async () => {
  const f = file.files?.[0]; file.value = ''; if (!f) return;
  try { const b = await cropPhoto(f, 800); if (!b) return; photo = b; face(URL.createObjectURL(b)); say(uSay); } // framed by them, re-encoded here: no location data leaves the device
  catch (e) { say(uSay, (e as Error).message, true); }
});
who.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!nameIn.value.trim()) { nameIn.closest('.field')!.classList.add('has-error'); say(uSay, 'Add the name people will know you by.', true); nameIn.focus(); return; }
  const b = $<HTMLButtonElement>('[type="submit"]', who); if (b.hasAttribute('data-busy')) return;
  b.setAttribute('data-busy', ''); const ok = await check(); b.removeAttribute('data-busy');
  if (!ok) { userIn.focus(); return; }
  go('what');
});

/* ---------- what ---------- */
const q = $<HTMLInputElement>('[data-q]', what), mine = $('[data-mine]', what), near = $('[data-near]', what), all = $('[data-all]', what), rSay = $('[data-say]', what);
const MAX = 7;
let roles = [...S.roles];
const labelOf = (k: string) => $(`[data-role="${k}"]`, every)?.textContent ?? k;
function drawRoles() {
  what.querySelectorAll<HTMLElement>('[data-role]').forEach((c) => c.setAttribute('aria-pressed', String(roles.includes(c.dataset.role!))));
  mine.hidden = !roles.length;
  mine.innerHTML = roles.map((k, i) => `<li><button type="button" data-lead="${k}" ${i ? `aria-label="Make ${labelOf(k)} your main profession"` : 'aria-current="true"'}>${labelOf(k)}${i ? '' : roles.length > 1 ? '<small>Main</small>' : ''}</button><button type="button" data-off="${k}" aria-label="Remove ${labelOf(k)}"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></li>`).join('');
}
const open = (on: boolean) => { every.hidden = !on; near.hidden = on; all.setAttribute('aria-expanded', String(on)); all.textContent = on ? 'Show fewer' : 'Explore all professions'; if (at === 'what') fly(900); };
function search() {
  const words = q.value.trim().toLowerCase();
  let n = 0;
  every.querySelectorAll<HTMLElement>('[data-group]').forEach((g) => {
    let here_ = 0;
    g.querySelectorAll<HTMLElement>('[data-role]').forEach((c) => { const hit = !words || c.dataset.words!.split('|').some((w) => w.startsWith(words) || w.includes(' ' + words) || (words.length > 2 && w.includes(words))); c.hidden = !hit; if (hit) here_++; });
    g.hidden = !here_; n += here_;
  });
  $('[data-none]', every).hidden = n > 0;
  all.hidden = !!words;
  if (words) open(true); else if (!all.dataset.open) open(false);
  every.scrollTop = 0;
}
q.addEventListener('input', search);
q.addEventListener('keydown', (e) => { if (e.key === 'Enter' && q.value.trim()) { e.preventDefault(); every.querySelector<HTMLElement>('[data-group]:not([hidden]) [data-role]:not([hidden]):not([aria-pressed="true"])')?.click(); } });
all.addEventListener('click', () => { const on = every.hidden; if (on) all.dataset.open = ''; else delete all.dataset.open; open(on); });
what.addEventListener('click', (e) => {
  const t = (e.target as HTMLElement).closest<HTMLElement>('[data-role], [data-lead], [data-off]'); if (!t) return;
  const k = t.dataset.role ?? t.dataset.lead ?? t.dataset.off!;
  say(rSay);
  if (t.dataset.role) {
    if (roles.length >= MAX) { say(rSay, 'Seven is the most you can choose. Remove one first.', true); return; }
    roles.push(k); if (q.value) { q.value = ''; search(); q.focus({ preventScroll: true }); }
    if (roles.length === 2) say(rSay, 'Your main one leads your profile. Press another to make it the main one.');
  } else if (t.dataset.lead) roles = [k, ...roles.filter((x) => x !== k)];
  else roles = roles.filter((x) => x !== k);
  drawRoles(); keep();
  if (!t.dataset.role) (mine.querySelector<HTMLElement>('button') ?? q).focus({ preventScroll: true });
});
/** The profile as it stands, saved quietly while they answer the last question: closing the tab here loses nothing. */
let draft: Promise<void> = Promise.resolve();
interface Saved { profile?: { handle: string }; joined?: Arrival | null; error?: string; field?: string }
async function save(more: Record<string, unknown> = {}): Promise<Saved> {
  const r = await fetch('/api/profile', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ displayName: nameIn.value.trim(), ...(userIn.value.trim() ? { handle: userIn.value.trim() } : {}), primarySpecialty: roles[0], specialties: roles.slice(1), ...more }) });
  const d = (await r.json().catch(() => ({}))) as Saved;
  if (!r.ok) throw Object.assign(new Error(d.error ?? 'Something went wrong. Please try again.'), { field: d.field });
  return d;
}
async function sendPhoto() {
  if (!photo) return;
  const sent = photo, r = await fetch('/api/profile/image?slot=photo', { method: 'POST', headers: { 'content-type': sent.type }, body: sent });
  if (!r.ok) return; // never in the way: the picture is asked for again in Edit profile
  if (photo === sent) photo = null;
  dispatchEvent(new CustomEvent('opus:me-patch', { detail: { photo: ((await r.json().catch(() => ({}))) as { url?: string }).url } }));
}
what.addEventListener('submit', (e) => {
  e.preventDefault();
  if (!roles.length) { say(rSay, 'Choose at least one. You can add more later.', true); return; }
  draft = save().then(sendPhoto).catch((err) => { if ((err as { field?: string }).field === 'handle') refuse(err as Error); });
  go('where');
});
function refuse(err: Error) { freeName = ''; typed = true; go('who', { history: false }); say(uSay, err.message, true); uOk.className = 'ob__ok'; userIn.focus(); }

/* ---------- where ---------- */
const ways = $('[data-ways]', where), city = $('[data-city]', where), hereEl = $('[data-here]', where), cityVal = $<HTMLInputElement>('[data-cf-value]', where), cityText = $<HTMLInputElement>('[data-cf-text]', where);
const wSay = $('[data-say]', where), cSay = $('[data-say2]', where), hSay = $('[data-say3]', where), showCity = $<HTMLInputElement>('[data-show]', where), lead = $('[data-where-lead]', where);
const shows = S.vis === 'city' || S.vis === 'metro';
showCity.checked = shows;
/** Only what they change here changes: someone who shows their region alone keeps that. */
const visNow = () => (showCity.checked ? (shows ? S.vis : 'city') : shows ? 'hidden' : S.vis);
let place = '';
const part = (p: HTMLElement) => { [ways, city, hereEl].forEach((x) => { x.hidden = x !== p; }); lead.hidden = p === hereEl; };
function choose(id: string, move = true) {
  const pl = PLACE_BY_ID.get(id), m = pl && (PLACE_BY_ID.get(pl.metroId) ?? pl);
  if (!m) return;
  place = m.id; here = { lat: m.lat, lng: m.lng };
  $('[data-cn]', where).textContent = m.name; $('[data-cr]', where).textContent = placeLine(m, (r) => regionName(r, m.country));
  say(hSay); sayVis(); part(hereEl); keep();
  if (move && at === 'where') { fly(1700); $('[type="submit"]', where).focus({ preventScroll: true }); }
}
const sayVis = () => { $('[data-vis]', where).textContent = showCity.checked ? 'On your profile and in World. Never your address or exact location.' : 'Only you know it. You still count in the world, not in the city.'; };
showCity.addEventListener('change', () => { sayVis(); keep(); });
/** The reason stands in the line above the field: the list of cities opens under it and would cover anything there. */
const asked = lead.textContent ?? '';
const look = (note = '') => { part(city); say(cSay); lead.textContent = note || asked; cityVal.value = ''; cityText.value = ''; cityText.focus({ preventScroll: true }); };
cityVal.addEventListener('change', () => { if (cityVal.value) choose(cityVal.value); });
$('[data-search]', where).addEventListener('click', () => look());
$('[data-change]', where).addEventListener('click', () => { here = null; place = ''; fly(1200); look(); });
const loc = $<HTMLButtonElement>('[data-locate]', where);
loc.addEventListener('click', () => {
  if (loc.hasAttribute('data-busy')) return;
  if (!navigator.geolocation) { look('This browser can’t share a location. Search for your city instead.'); return; }
  loc.setAttribute('data-busy', ''); say(wSay);
  // Asked for only now. The point is turned into a city on this device and then let go: it is never sent or kept.
  navigator.geolocation.getCurrentPosition(async (p) => {
    const pt = { lat: p.coords.latitude, lng: p.coords.longitude };
    const c = (await geoPoint(pt).catch(() => null)) ?? nearestCity(pt);
    loc.removeAttribute('data-busy');
    if (at !== 'where' || ways.hidden) return;
    if (c) choose(c.id); else look('We couldn’t match that to a city. Search for yours.');
  }, (err) => {
    loc.removeAttribute('data-busy');
    if (at !== 'where' || ways.hidden) return;
    look(err.code === 1 ? 'Location is off for Opus, and that’s fine. Search for your city.' : 'We couldn’t find you just now. Search for your city.');
  }, { enableHighAccuracy: false, timeout: 9000, maximumAge: 600_000 });
});
if (S.place) choose(S.place, false);

/** The one request that makes them part of Opus. `id` empty: they kept their place to themselves. */
let joining = false;
async function join(id: string, btn: HTMLElement | null) {
  if (joining) return;
  joining = true; btn?.setAttribute('data-busy', '');
  const note = id ? hSay : ways.hidden ? cSay : wSay; say(note);
  try {
    await draft;
    if (!roles.length) { go('what', { history: false }); return; }
    const d = await save({ placeId: id, locationVisibility: visNow(), ...(S.verified ? { publish: true } : {}) });
    await sendPhoto();
    store.set(DRAFT, null);
    if (!S.verified) { store.set(GO, '1'); if (!id) here = null; go('confirm'); return; }
    store.set(GO, null); store.set('opus.world.fresh', String(Date.now()));
    dispatchEvent(new Event('opus:me-refresh'));
    const a = d.joined; // null: they were already in (a second tab, a page unpublished earlier)
    if (!a) { location.href = S.home; return; }
    arrive(a);
  } catch (err) {
    const e = err as Error & { field?: string };
    if (e.field === 'handle') refuse(e); else if (e.field === 'displayName') { go('who', { history: false }); say(uSay, e.message, true); }
    else say(note, e.message === 'Failed to fetch' ? 'Couldn’t reach Opus. Check your connection and try again.' : e.message, true);
  } finally { joining = false; btn?.removeAttribute('data-busy'); }
}
where.addEventListener('submit', (e) => { e.preventDefault(); if (place) void join(place, $('[type="submit"]', where)); });
where.querySelectorAll<HTMLElement>('[data-skip]').forEach((b) => b.addEventListener('click', () => void join('', b)));

/* ---------- the world grows ---------- */
let arrival: Arrival | null = S.arrival;
let counts: Promise<Population | null> | null = null;
const world = () => (counts ??= fetch('/api/population').then((r) => (r.ok ? (r.json() as Promise<Population>) : null)).catch(() => null));
function arrive(a: Arrival) {
  arrival = a; void world();
  const w = cityWords(a);
  if (!a.city || !w) { here = null; welcome(); return; }
  here = { lat: a.city.lat, lng: a.city.lng };
  $('[data-c-name]').textContent = a.city.name; $('[data-c-region]').textContent = placeLine(a.city, (r) => regionName(r, PLACE_BY_ID.get(a.city!.id)?.country));
  $('[data-c-title]').textContent = w.title; $('[data-c-line]').textContent = w.line;
  const n = $('[data-c-n]'), start = from(a.city.n, a.grew);
  rollTo(n, start, start);
  const ms = fluid() ? 1900 : 0;
  go('city', { ms, focus: true, history: false });
  // The city lights as the camera settles, their picture stands in it, and then it counts them.
  setTimeout(() => ob.classList.add('is-lit'), ms * .62);
  setTimeout(() => { if (at === 'city') rollTo(n, start, a.city!.n); }, ms * .72);
}
function welcome() {
  const a = arrival!, n = $('[data-w-n]'), start = from(a.world, a.grew);
  rollTo(n, start, start);
  ob.classList.remove('is-lit');
  go('welcome', { ms: 1900, history: false });
  setTimeout(() => { if (at === 'welcome') rollTo(n, start, a.world); }, fluid() ? 1100 : 0);
  void world().then((p) => {
    // Every light is a city with somebody in it.
    extra = (p?.cities ?? []).slice(0, 80).filter((c) => !here || c.id !== a.city?.id).map((c) => { const s = document.createElement('span'); s.className = 'ob__pin'; const d = document.createElement('i'); d.className = 'ob__dot'; s.append(d); home.before(s); return { lat: c.lat, lng: c.lng, el: s }; });
    pins();
  });
}
$('[data-to-world]').addEventListener('click', welcome);
const inv = ob.querySelector<HTMLButtonElement>('[data-invite]'), iSay = $('[data-say]', stageEl('city'));
let link = S.gated ? '' : location.origin;
inv?.addEventListener('click', async () => {
  if (inv.hasAttribute('data-busy')) return;
  inv.setAttribute('data-busy', ''); say(iSay);
  try {
    if (!link) {
      const r = await fetch('/api/access', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'create' }) });
      const d = (await r.json().catch(() => ({}))) as { link?: string; error?: string };
      if (!r.ok || !d.link) throw new Error(d.error ?? 'That didn’t work. Try again in a moment.');
      link = d.link;
    }
    const how = await shareOrCopy(link, arrival?.city ? `Help put ${arrival.city.name} on the map` : 'Join me on Opus');
    if (how !== 'none') say(iSay, how === 'copied' ? `Invitation copied.${S.gated ? ' It lets one creative in.' : ''}` : 'Invitation ready.');
  } catch (e) { say(iSay, (e as Error).message, true); }
  finally { inv.removeAttribute('data-busy'); }
});
function enter(e?: Event) {
  e?.preventDefault();
  fetch('/api/population', { method: 'POST', keepalive: true, credentials: 'same-origin' }).catch(() => {});
  ob.classList.add('is-leaving');
  if (fluid()) {
    store.set(ENTER_KEY, String(Date.now()));
    const s = document.createElement('style'); s.textContent = '@view-transition { navigation: auto; }'; document.head.append(s);
    const c = shot('welcome'); planet.fly({ ...c, r: c.r * 2.4, y: innerHeight * .5 }, 900);
  }
  location.href = S.home;
}
$('[data-enter]').addEventListener('click', enter);
leave.addEventListener('click', (e) => { store.set(GO, null); if (at === 'city') enter(e); });

/* ---------- what was typed is kept until it is saved ---------- */
interface Draft { n?: string; u?: string; t?: boolean; r?: string[]; c?: string; h?: boolean }
function keep() { store.set(DRAFT, JSON.stringify({ n: nameIn.value, u: userIn.value, t: typed, r: roles, c: place, h: !showCity.checked } satisfies Draft)); }
try {
  const d = JSON.parse(store.get(DRAFT) ?? '{}') as Draft;
  if (at === 'who' || at === 'what') {
    if (d.n) nameIn.value = d.n;
    if (d.u) { userIn.value = d.u; typed = !!d.t; }
    if (d.r?.length && !roles.length) roles = d.r.filter((k) => !!$(`[data-role="${CSS.escape(k)}"]`, every));
    if (d.c && !place) { showCity.checked = !d.h; choose(d.c, false); here = null; }
  }
} catch { /* nothing kept */ }
drawRoles();
if (nameIn.value && !userIn.value) userIn.value = slug(nameIn.value);
if (at === 'who' && userIn.value) void check(undefined, true);
if (place && at !== 'where') here = null;
back.hidden = !BEFORE[at];
if (at === 'welcome' && arrival) { here = arrival.city; welcome(); }
else if (at === 'where' && store.get(GO) && S.verified) void join(place, $('[type="submit"]', where));
else fly(0);
if (at === 'who' && matchMedia('(pointer: fine)').matches && !nameIn.value) nameIn.focus({ preventScroll: true });
