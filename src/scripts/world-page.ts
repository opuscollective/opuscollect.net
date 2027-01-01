/**
 * World page controller.
 *
 * One state, three views. Search text, filters, category, the searched city and the selected
 * profile live here, so switching between Map, Split and List never resets anything.
 * - Map: the globe fills the page; a compact panel floats over it.
 * - Split (desktop default): map left, results right, kept in sync.
 * - List (phone default): no map at all. The WebGL map is destroyed to save GPU and battery,
 *   and remounted at the same camera position when you come back.
 * Profiles open in a preview (panel, drawer or bottom sheet) without leaving the page.
 */
import { SHEET_LIMIT, stretch } from './rubber';
import { decorate, watchLive } from './live-status';
import { GROUPS_ENABLED, HIRE_ENABLED } from '@/lib/features';
import { tileHtml, portraitTile, matches, isVerified, esc, type WorldFilters } from '@/lib/world';
import { portraitRowHtml } from '@/lib/person';
import { cityGuide, inPlace, type Shelf } from '@/lib/world-guide';
import { score, AREA_KM } from '@/lib/territory';
import { SCORE_ENABLED } from '@/lib/features';
import { cityPopulation, populationAround } from '@/scripts/territory';
import type { TerritoryPin } from './world-map';
import { cityGuideHeader, compact } from '@/lib/city-guide-html';
import { guideFor } from '@/data/city-guides';
import { initFollowButtons, followState } from '@/scripts/city-follow';
import { motion, glide } from '@/lib/motion';
import type { WorldStats } from '@/lib/world';
import { placeIndex, suggest, withTowns, norm, type Place, type Suggestion } from '@/lib/world-search';
import { geoTowns, geoPoint } from '@/scripts/geo-lookup';
import { fillClocks } from '@/scripts/clock';
import { kmBetween } from '@/lib/geo-place';
import { COLLECTIVE, asksForCollective } from '@/lib/collective';
import { countryName } from '@/data/places';
import './play-preview';
import { previewHtml, previewSkeleton, previewError, overlapHtml, nowParts, type OverlapView } from '@/lib/world-preview';
import type { WorldNow } from '@/server/world-now';
import { initPlayers, pauseAll } from './demo-player';
import { installImageFallbacks } from '@/lib/media';
import { CITIES, citySlug, findCity } from '@/data/cities';
import { PLACES as AREAS, PLACE_BY_ID as AREA_BY_ID, metroId } from '@/data/places';
import { SPECIALTIES, toSpecialty } from '@/data/specialties';
import { hasPoint, type Listing } from '@/types/directory';
import type { ProfileDetail } from '@/server/world-detail';
import type { Camera, LivePin, PartyPin, WorldMapApi } from '@/scripts/world-map';
import { takeHandoff, cameraFor, readFrom, saveFrom, type From } from '@/scripts/world-entry';
import { nearestCity } from '@/scripts/hero-dive';
import { zipPoint } from '@/scripts/zip-lookup';

type View = 'map' | 'split' | 'list';
type Sheet = 'peek' | 'half' | 'full';

const VIEW_KEY = 'opus.world.view.v2';
/** Results near a searched city when there is no map to follow (List view), in km. */
const NEAR_KM = 100;
/**
 * Towns outside Opus's own city list that this device has gone to (from the world list or the member's home city),
 * kept by name so "?city=Boise" and the remembered answer still resolve after a reload. Names and public centres only.
 */
const TOWNS_KEY = 'opus.world.towns.v1';
type Town = { name: string; lat: number; lng: number };
const readTowns = (): Town[] => { try { const v = JSON.parse(localStorage.getItem(TOWNS_KEY) ?? '[]'); return Array.isArray(v) ? v.filter((t) => t && typeof t.name === 'string' && Number.isFinite(t.lat) && Number.isFinite(t.lng)) : []; } catch { return []; } };
function rememberTown(p: Town) {
  if (findCity(p.name) && norm(findCity(p.name)!.name) === norm(p.name)) return;
  try { localStorage.setItem(TOWNS_KEY, JSON.stringify([{ name: p.name, lat: p.lat, lng: p.lng }, ...readTowns().filter((t) => norm(t.name) !== norm(p.name))].slice(0, 20))); } catch { /* private mode */ }
}
const townByName = (name: string): Town | undefined => readTowns().find((t) => norm(t.name) === norm(name));
/** Opus's own city this place is: the name and the spot both agree (Atlanta, Texas is not Atlanta). */
const ownCity = (p: Town) => CITIES.find((c) => c.name === p.name && kmBetween(c, p) < 60);
/** The place an address asks for: a town with its own point (`?city=Marietta&at=33.95,-84.55`, from Search) is exactly that town; a name alone is looked up. */
function cityAsked(params: URLSearchParams, places: Place[]): Town | undefined {
  const name = params.get('city');
  if (!name) return undefined;
  const m = /^(-?\d{1,2}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)$/.exec(params.get('at') ?? '');
  if (m && Math.abs(Number(m[1])) <= 90 && Math.abs(Number(m[2])) <= 180) { const t = { name: name.slice(0, 80), lat: Number(m[1]), lng: Number(m[2]) }; rememberTown(t); return t; }
  return places.find((x) => norm(x.name) === norm(name)) ?? townByName(name) ?? findCity(name);
}
/** How many of the nearest listings a place with nobody in it shows. */
const NEAREST_MAX = 6;

export async function initWorld(root: HTMLElement) {
  const $ = <T extends Element = HTMLElement>(s: string) => root.querySelector<T>(s)!;
  const results = $('[data-results]');
  const empty = $('[data-empty]');
  const count = $('[data-count]');
  const panel = $('[data-panel]');
  const q = $<HTMLInputElement>('[data-q]');
  const sug = $<HTMLUListElement>('[data-suggest]');
  const filtersEl = $('[data-filters]');
  const filtersBtn = $<HTMLButtonElement>('[data-filters-toggle]');
  const chips = $('[data-chips]');
  const pv = $('[data-preview]');
  const pvBody = $('[data-preview-body]');
  const scrim = $('[data-scrim]');
  const host = $('[data-map]');
  const guide = $('[data-guide]');
  const collectiveRow = $('[data-collective-row]');
  // The city card (photo, name, score, numbers) is drawn with the guide, then lifted out of it (Bogo 2026-12-03:
  // between the tabs and the results it got in the way). Where the map shows, it stands on the city's own point;
  // in List, or with no map, it sits at the top of the panel in place of the hello.
  const cityTop = $('[data-city-top]');
  let cityHead: HTMLElement | null = null, cityShut = false;
  function placeCityCard() {
    const onMap = !!cityHead && !!map && !!place && view !== 'list' && !cityShut;
    // While the map is still loading in Split the card waits for it rather than sitting at the top of the panel and then
    // jumping onto the map (one place, once). Only List and a browser without a map keep it in the panel.
    const onTop = !!cityHead && !onMap && (view === 'list' || mapFailed);
    if (onMap) { if (!cityHead!.closest('.wm-city')) map!.setCityCard(cityHead, place!); } else map?.setCityCard(null);
    if (onTop && cityHead!.parentElement !== cityTop) cityTop.replaceChildren(cityHead!);
    if (!onTop) cityTop.replaceChildren();
    cityTop.hidden = !onTop; root.toggleAttribute('data-citytop', onTop);
    cityLive();
  }
  let livePins: LivePin[] = [];
  const openLive = (cityId: string) => window.dispatchEvent(new CustomEvent('opus:live-open', { detail: cityId }));
  /** The city whose card is open shows its live sessions on the card itself, so the Live pin and the card never sit on top of each other. */
  function cityLive() {
    const c = cityHead && place ? livePins.find((x) => x.name === place!.name) : undefined;
    const onMap = !!cityHead?.closest('.wm-city');
    map?.setLive(livePins.filter((x) => !(onMap && c && x.id === c.id)), openLive);
    if (!cityHead) return;
    let b = cityHead.querySelector<HTMLButtonElement>('.wg__live');
    if (!c) { b?.remove(); return; }
    if (!b) { b = document.createElement('button'); b.type = 'button'; b.className = 'wg__live'; cityHead.querySelector('.wg__banner')?.append(b); }
    b.innerHTML = `<i class="live-dot" aria-hidden="true"></i><b>Live</b> ${c.n.toLocaleString()} ${c.n === 1 ? 'session' : 'sessions'}`;
    b.onclick = () => openLive(c.id);
  }
  const showCityTop = (on: boolean) => { if (!on) { cityHead = null; cityPinRows = []; map?.setCityPins([]); } placeCityCard(); };
  // Events and sessions in the city being looked at, pinned on the map (Bogo 2026-12-03). Nothing here has an address
  // the public may see, and a remote session has no place at all, so each pin stands at a spot inside the city that is
  // made up from the row's own id: always the same spot for that row, never anyone's real location. Twelve at most.
  type CityPin = { lat: number; lng: number; label: string; title: string; href: string; live?: boolean };
  let cityPinRows: CityPin[] = [];
  async function loadCityPins(slug: string | null, p: { lat: number; lng: number }, sig: string) {
    cityPinRows = []; map?.setCityPins([]);
    if (!slug) return;
    type Row = { kind: string; key: string; when: string; href: string; title: string; tag?: string; live?: boolean; remote?: boolean };
    const f = await fetch('/api/happening?city=' + encodeURIComponent(slug), { credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : null)).catch(() => null) as { local: Row[] } | null;
    if (!f || sig !== guideSig) return;
    // A remote session has no place (refinement 2026-12-08): a running one is counted in the city's Live pin and all
    // of them are listed in Sessions, so it is not also pinned at an invented spot. In-person sessions, shows and events keep their pin.
    cityPinRows = f.local.filter((r) => r.when === 'up' && !r.remote && ['session', 'show', 'event'].includes(r.kind)).slice(0, 12).map((r) => {
      let h = 2166136261; for (const c of r.key) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
      const ang = (h % 360) * Math.PI / 180, km = 0.8 + ((h >>> 9) % 1000) / 1000 * 3.2;
      return { lat: p.lat + (km / 111) * Math.cos(ang), lng: p.lng + (km / (111 * Math.cos(p.lat * Math.PI / 180))) * Math.sin(ang),
        label: r.tag || 'Event', title: r.title, href: r.href, live: r.live };
    });
    map?.setCityPins(cityPinRows);
  }
  const cards = $('[data-cards]');
  const track = $('[data-cards-track]');
  const mobile = matchMedia('(max-width: 860px)');
  /** Fluid motion only when the Motion setting (or the device) allows it: Reduced and Off skip flourishes. */
  const reduceMotion = { get matches() { return motion() !== 'fluid'; } };
  /** Phones and tablets (the phone shell, 960px and under) draw people as portraits; desktop keeps its tiles. */
  const phone = matchMedia('(max-width: 960px)');
  installImageFallbacks(root);
  watchLive(() => decorate(root));

  let ALL: Listing[] = [];
  let PLACES: Place[] = [];
  let byId = new Map<string, Listing>();
  let loaded = false;
  let loadError = false;

  const f: WorldFilters = { kinds: [], specialty: '', genre: '', forHire: false, studioType: '', verifiedOnly: false, text: '' };
  let sort = 'recommended';
  let inView = true;
  let active: string | null = null;
  let map: WorldMapApi | null = null;
  let mapFailed = false;
  /** The Opus Collective card is open on the map (the city's own card steps aside by CSS). */
  let landmarkOpen = false;
  let camera: Camera | null = null;
  let place: { name: string; lat: number; lng: number } | null = null;
  let reach = 0; // 0 = off, else km around reachAt
  let reachAt: { name: string; lat: number; lng: number } | null = null;
  let previewId: string | null = null;
  /** A city was chosen before the map finished loading (a cold first visit): fly there as soon as it's up. */
  let flyOnBoot = false;
  /** The visitor asked to see everyone in the place as a plain list instead of the guide. */
  let guideOff = false;

  // ---------- URL state ----------
  const params = new URLSearchParams(location.search);
  // Clean addresses (/musicians, /studios, /organizations, /world/<city>) preset the kind or the city.
  if (root.dataset.city && !params.has('city')) params.set('city', root.dataset.city);
  const t = params.get('type') ?? root.dataset.defaultKind;
  if (t === 'musician' || t === 'studio' || (GROUPS_ENABLED && t === 'organization')) f.kinds = [t];
  f.text = params.get('q') ?? '';
  f.specialty = toSpecialty(params.get('specialty') ?? params.get('discipline')); // "discipline" kept for old links
  f.genre = params.get('genre') ?? '';
  f.forHire = HIRE_ENABLED && params.get('hire') === '1';
  f.verifiedOnly = params.get('verified') === '1';
  const st0 = params.get('studio');
  if (st0 === 'commercial' || st0 === 'home' || st0 === 'remote') f.studioType = st0;
  q.value = f.text;

  // ---------- Back from a profile: the same place, not a new arrival ----------
  // Leaving World (a profile, a studio, a session) saves where the member was: the map's camera and how far each list
  // was scrolled. Coming back with the browser's Back to the same address puts it all back without the arrival flight
  // (the page is reloaded: World is no-store, so the browser keeps no copy of it). Kept for this tab only.
  const BACK_KEY = 'opus.world.back.v1';
  type Snap = { href: string; at: number; camera: Camera | null; landmark?: boolean; view?: View; scroll: Record<string, number>; rows?: Record<string, number> };
  const SCROLLERS: Record<string, () => Element | null> = {
    panel: () => root.querySelector('[data-panel]'), guide: () => root.querySelector('[data-guide]'),
    results: () => root.querySelector('[data-results]'), page: () => document.scrollingElement,
  };
  const here = () => location.pathname + location.search;
  const restore: Snap | null = (() => {
    try {
      const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
      // Reached without a reload (src/scripts/soft-nav.ts): Back and Forward say so themselves; a fresh arrival is fresh.
      const soft = (window as unknown as { __soft?: { count: number; arrived?: string } }).__soft;
      if (soft?.count ? soft.arrived !== 'pop' : nav?.type !== 'back_forward') return null;
      const v = JSON.parse(sessionStorage.getItem(BACK_KEY) ?? 'null') as Snap | null;
      return v && v.href === here() && Date.now() - v.at < 60 * 60_000 ? v : null;
    } catch { return null; }
  })();
  addEventListener('pagehide', () => {
    const scroll: Record<string, number> = {};
    for (const [k, el] of Object.entries(SCROLLERS)) { const top = el()?.scrollTop ?? 0; if (top > 0) scroll[k] = Math.round(top); }
    // Each row of portraits keeps its own horizontal place too (by its shelf, e.g. "spec-producer").
    const rows: Record<string, number> = {};
    root.querySelectorAll<HTMLElement>('.prow[data-prow]').forEach((r) => { if (r.scrollLeft > 0) rows[r.dataset.prow!] = Math.round(r.scrollLeft); });
    try { sessionStorage.setItem(BACK_KEY, JSON.stringify({ href: here(), at: Date.now(), camera: map?.getCamera() ?? camera, landmark: landmarkOpen, view, scroll, rows } satisfies Snap)); } catch { /* private mode */ }
  });
  /** Put each list back where it was, once its content is drawn; stops as soon as the member scrolls themselves. */
  function restoreScroll() {
    if (!restore || (!Object.keys(restore.scroll).length && !Object.keys(restore.rows ?? {}).length)) return;
    let touched = false;
    const mine = () => { touched = true; };
    for (const ev of ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const) addEventListener(ev, mine, { once: true, passive: true, capture: true });
    const put = () => {
      if (touched) return;
      for (const [k, top] of Object.entries(restore.scroll)) { const el = SCROLLERS[k]?.(); if (el && Math.abs(el.scrollTop - top) > 1) el.scrollTop = top; }
      for (const [k, left] of Object.entries(restore.rows ?? {})) { const el = root.querySelector<HTMLElement>(`.prow[data-prow="${CSS.escape(k)}"]`); if (el && Math.abs(el.scrollLeft - left) > 1) el.scrollLeft = left; }
    };
    requestAnimationFrame(() => requestAnimationFrame(put));
    setTimeout(put, 450); setTimeout(put, 1200);
    // New in / People to meet arrive from the network after this runs: each puts its row back once it has drawn it.
    addEventListener('opus:prow-ready', () => requestAnimationFrame(put));
  }

  const KIND_PATH = { '': '/world', musician: '/musicians', studio: '/studios', organization: '/clans' } as const;
  function writeUrl() {
    const u = new URL(location.href);
    const set = (k: string, v?: string | null) => (v ? u.searchParams.set(k, v) : u.searchParams.delete(k));
    // Keep the address short: the kind is the path, and a known city on its own is /world/<city>.
    const city = place && !f.kinds.length ? ownCity(place) : undefined;
    // A member on their opening screen stays at /world: it is their home, and a reload brings the hello back.
    const atHome = root.hasAttribute('data-home') && document.documentElement.classList.contains('is-signed-in');
    u.pathname = city && !atHome ? `/world/${citySlug(city.name)}` : KIND_PATH[f.kinds[0] ?? ''];
    u.searchParams.delete('type'); u.searchParams.delete('view'); u.searchParams.delete('enter');
    set('q', f.text); set('specialty', f.specialty || ''); set('genre', f.genre); set('studio', f.studioType || '');
    set('hire', f.forHire ? '1' : ''); set('verified', f.verifiedOnly ? '1' : ''); set('city', city ? '' : place?.name); set('at', place && !ownCity(place) ? place.lat + ',' + place.lng : ''); set('p', previewId);
    history.replaceState(history.state, '', u);
  }

  // ---------- Entering World: where are you connecting from? ----------
  // Explore World on the homepage lands here with ?enter=1 and the homepage camera (see world-entry.ts).
  // The rail's Search lands here with the cursor in World's search box.
  if (params.get('focus') === 'search') setTimeout(() => document.querySelector<HTMLInputElement>('.world [data-q]')?.focus(), 400);
  const entering = params.get('enter') === '1';
  params.delete('enter');
  const handoff = entering ? takeHandoff() : null;
  let from: From | null = readFrom();
  // A plain /world visit (nothing asked for in the address) also gets the question the first time.
  const plain = location.pathname.replace(/\/$/, '') === '/world' && !params.get('city') && !f.text && !f.kinds.length && !params.get('p');
  // A category page opened with nothing else asked for (/musicians, /studios, /organizations): it keeps the visitor's city too.
  const bare = !params.get('city') && !f.text && !params.get('p');
  // Members are never asked: Opus already knows their city (where they say they are now, else home). It is
  // remembered on this device like any answer, so the next visit is instant.
  const member = document.cookie.split('; ').includes('opus_in=1');
  if (!from && (entering || bare) && member) {
    try {
      const ctl = new AbortController(); const stop = setTimeout(() => ctl.abort(), 4000);
      const t = (await (await fetch('/api/travel', { credentials: 'same-origin', signal: ctl.signal })).json()) as { signedIn?: boolean; home?: { name: string | null; lat?: number; lng?: number } | null; away?: { name: string | null; lat?: number; lng?: number } | null };
      clearTimeout(stop);
      const at = t.signedIn ? (t.away?.name ? t.away : t.home) : null;
      const name = at?.name ?? null;
      if (name && at && typeof at.lat === 'number' && typeof at.lng === 'number') rememberTown({ name, lat: at.lat, lng: at.lng });
      if (name && (findCity(name) || townByName(name))) { from = { mode: 'city', name }; saveFrom(from); }
    } catch { /* ask, as for a visitor */ }
  }
  // A member is never asked, even when their city could not be read in time: World opens worldwide instead
  // (Bogo's desktop review 2026-12-13 caught the question appearing for a signed-in member on a slow start).
  const asking = !from && (entering || plain) && !member;
  // Answered before: go straight there, without asking again.
  if (!asking && from?.mode === 'city' && (entering || bare)) params.set('city', from.name);
  // A city is coming: while World loads, the panel shows only the loading shapes, not the worldwide count line that the
  // city's own card replaces a moment later.
  if (params.get('city')) root.dataset.incity = '';
  if (asking) root.dataset.entry = 'ask';
  else if (handoff) root.dataset.entry = 'arrive';
  else delete root.dataset.entry;

  // ---------- View mode: Map, Split, List ----------
  const readPref = (): Partial<Record<'desktop' | 'mobile', View>> => { try { return JSON.parse(localStorage.getItem(VIEW_KEY) ?? '{}'); } catch { return {}; } };
  const device = () => (mobile.matches ? 'mobile' : 'desktop');
  /** Phones have Map and List only; a saved Split means Map there. Desktop has Split and List only (Bogo 2026-12-03:
   *  the directory can't be put away for a full map), so a saved or asked Map means Split. */
  const fit = (v: View | undefined): View => (mobile.matches ? (v === 'list' ? 'list' : v ? 'map' : 'list') : v === 'list' ? 'list' : 'split');
  // ?view=map|split|list (used by "Explore the World" on the homepage) wins over the saved choice for this visit.
  const askedView = new URLSearchParams(location.search).get('view');
  // A member's home (/world) opens centred, as one column: the hello, the search, then the directory (Bogo 2026-11-29).
  // The map is one tap away in the view switch, and a view they pick here is remembered for home on its own.
  // Phones open on the content (people, studios, sessions); the map is one tap away, full screen, and is never the
  // opening view unless a link asked for it, or Back returns to it (Bogo 2026-12-12: "mobile World should make that world feel within reach").
  let view: View = fit((['map', 'split', 'list'] as const).find((v) => v === askedView) ?? (mobile.matches ? restore?.view ?? 'list' : readPref()[device()]));

  function setView(v: View, save = true) {
    v = fit(v);
    const changedView = v !== view || !root.dataset.view;
    view = v;
    root.dataset.view = v;
    if (save) { try { localStorage.setItem(VIEW_KEY, JSON.stringify({ ...readPref(), [device()]: v })); } catch { /* private mode */ } }
    root.querySelectorAll<HTMLButtonElement>('[data-view-btn]').forEach((b) => {
      const on = b.dataset.viewBtn === v;
      b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1;
    });
    viewTab();
    syncMode();
    if (v === 'list') suspendMap(); else boot();
    if (mobile.matches) setSheet(v === 'list' ? 'full' : 'peek');
    if (v !== 'map') root.removeAttribute('data-results-open');
    if (changedView) {
      // Previews follow the view: panel in Split, card in Map, drawer in List, sheet on phones.
      if (previewId) placePreview();
      placeCityCard();
      requestAnimationFrame(() => map?.resize());
      // Once the new layout has settled, keep what was in the middle in the middle of the part you can see.
      setTimeout(() => { map?.resize(); map?.reframe(); }, 360);
      render(true, true);
    }
  }
  /**
   * The switch is one tab stop. On phones in List the checked option (List) is not drawn and only the round Map button
   * shows, so that button takes the tab stop: the map is always reachable by keyboard (reported 2026-12-14).
   */
  function viewTab() {
    const all = [...root.querySelectorAll<HTMLButtonElement>('[data-view-btn]')];
    if (all.some((b) => b.tabIndex === 0 && b.offsetParent)) return;
    const shown = all.find((b) => b.offsetParent);
    if (shown) shown.tabIndex = 0;
  }
  matchMedia('(max-width: 960px)').addEventListener('change', () => { root.querySelectorAll<HTMLButtonElement>('[data-view-btn]').forEach((b) => (b.tabIndex = b.getAttribute('aria-checked') === 'true' ? 0 : -1)); viewTab(); });
  root.querySelectorAll<HTMLButtonElement>('[data-view-btn]').forEach((b) => b.addEventListener('click', () => setView(b.dataset.viewBtn as View)));
  $('[data-views]').addEventListener('keydown', (e) => {
    const ev = e as KeyboardEvent;
    const d = ev.key === 'ArrowRight' ? 1 : ev.key === 'ArrowLeft' ? -1 : 0;
    if (!d) return;
    const all = [...root.querySelectorAll<HTMLButtonElement>('[data-view-btn]')].filter((b) => b.offsetParent);
    const i = all.findIndex((b) => b.getAttribute('aria-checked') === 'true');
    const n = all[(i + d + all.length) % all.length]!;
    n.focus(); n.click();
  });
  // ---------- Directory width (desktop): resize, collapse ----------
  // The View switcher already offers Map / Split / List, so there is no separate "Show list" control.
  const rz = $<HTMLElement>('[data-rz]');
  const collapseBtn = $<HTMLButtonElement>('[data-collapse]');
  // v2: the widest size is the default (Bogo 2026-11-24); widths saved under v1 are dropped so nobody stays on the thin panel.
  const RZ_KEY = 'opus.world.panel.v2';
  const RZ_MIN = 340;
  const rzMax = () => Math.max(RZ_MIN, Math.min(640, Math.round(innerWidth * 0.5)));
  let panelW: number | null = null; let collapsed = false;
  try { localStorage.removeItem('opus.world.panel.v1'); } catch { /* private mode */ }
  try { const sv = JSON.parse(localStorage.getItem(RZ_KEY) || 'null'); if (sv) { panelW = Number(sv.w) || null; collapsed = !!sv.c; } } catch { /* defaults */ }
  const saveRz = () => { try { localStorage.setItem(RZ_KEY, JSON.stringify({ w: panelW, c: collapsed })); } catch { /* private mode */ } };
  function applyRz(resizeMap = true) {
    if (panelW) root.style.setProperty('--panel-w', `${Math.min(rzMax(), Math.max(RZ_MIN, panelW))}px`); else root.style.removeProperty('--panel-w');
    root.toggleAttribute('data-collapsed', collapsed);
    collapseBtn.setAttribute('aria-expanded', String(!collapsed));
    collapseBtn.setAttribute('aria-label', collapsed ? 'Show directory' : 'Hide directory'); collapseBtn.title = collapsed ? 'Show directory' : 'Hide directory';
    const pw = panel.offsetWidth;
    rz.setAttribute('aria-valuenow', String(collapsed ? 0 : pw));
    if (resizeMap) { requestAnimationFrame(() => map?.resize()); setTimeout(() => { map?.resize(); map?.reframe(); }, 320); }
  }
  collapseBtn.addEventListener('click', (e) => { e.stopPropagation(); collapsed = !collapsed; saveRz(); applyRz(); });
  rz.addEventListener('pointerdown', (e) => {
    if ((e.target as HTMLElement).closest('[data-collapse]') || collapsed || e.button !== 0) return;
    e.preventDefault(); rz.setPointerCapture(e.pointerId); root.classList.add('is-resizing');
    const left = root.getBoundingClientRect().left;
    // One layout and one map resize per frame, however fast the pointer reports.
    let moveFrame = 0;
    const move = (ev: PointerEvent) => { panelW = Math.round(ev.clientX - left); if (!moveFrame) moveFrame = requestAnimationFrame(() => { moveFrame = 0; applyRz(false); map?.resize(); }); };
    const up = () => { rz.removeEventListener('pointermove', move); rz.removeEventListener('pointerup', up); rz.removeEventListener('pointercancel', up); root.classList.remove('is-resizing'); saveRz(); applyRz(); };
    rz.addEventListener('pointermove', move); rz.addEventListener('pointerup', up); rz.addEventListener('pointercancel', up);
  });
  rz.addEventListener('dblclick', (e) => { if ((e.target as HTMLElement).closest('[data-collapse]')) return; panelW = null; saveRz(); applyRz(); });
  rz.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); panelW = (panelW ?? panel.offsetWidth) + (e.key === 'ArrowRight' ? 24 : -24); saveRz(); applyRz(); }
    else if (e.key === 'Enter') { e.preventDefault(); collapsed = !collapsed; saveRz(); applyRz(); }
  });
  // applyRz measures the panel (a forced layout): once per frame at most while the window is being resized.
  let rzWinFrame = 0;
  addEventListener('resize', () => { if (panelW && !rzWinFrame) rzWinFrame = requestAnimationFrame(() => { rzWinFrame = 0; applyRz(false); }); });

  // ---------- Filters panel ----------
  const kind = () => f.kinds[0] ?? '';
  const filterCount = () => [f.specialty, f.genre, f.studioType, f.verifiedOnly, f.forHire].filter(Boolean).length;
  function syncControls() {
    $<HTMLSelectElement>('[data-specialty]').value = f.specialty ?? '';
    $<HTMLSelectElement>('[data-genre]').value = f.genre ?? '';
    $<HTMLSelectElement>('[data-studio-type]').value = f.studioType ?? '';
    const hireSw = document.querySelector<HTMLInputElement>('[data-hire]'); if (hireSw) hireSw.checked = !!f.forHire;
    $<HTMLInputElement>('[data-verified]').checked = f.verifiedOnly;
    $<HTMLInputElement>('[data-inview]').checked = inView;
    $<HTMLSelectElement>('[data-sort]').value = sort;
    // Radio group: only the selected category is in the tab order; arrow keys move between them.
    root.querySelectorAll<HTMLElement>('[data-kind]').forEach((x) => { const on = x.dataset.kind === kind(); x.setAttribute('aria-checked', String(on)); x.tabIndex = on ? 0 : -1; });
    // Category-specific filters: musician filters show for All and Musicians; studio filters only for Studios.
    root.querySelectorAll<HTMLElement>('[data-only]').forEach((el) => (el.hidden = kind() ? el.dataset.only !== kind() : el.dataset.only === 'studio'));
    const n = filterCount();
    const badge = $('[data-fcount]');
    badge.hidden = n === 0; badge.textContent = String(n);
    filtersBtn.classList.toggle('is-active', n > 0);
    filtersBtn.setAttribute('aria-label', n ? `Filters, ${n} applied` : 'Filters');
    $<HTMLButtonElement>('[data-clear-q]').hidden = !q.value;
    syncQuick();
  }
  // ---------- Quick filters: one-tap pills, always visible, in sync with the Filters panel ----------
  const quick = $('[data-quick]');
  type QF = { id: string; label: string; only?: string; on: () => boolean; toggle: () => void };
  /**
   * Radius (Bogo 2026-11-29, like Zillow: "a 200-mile radius or whatnot"; people will drive for a session and can't
   * see who is just outside their city). One pill opens a slider, 10 to 300 miles from the city in view; results
   * are everyone inside the circle, nearest first, and the map frames the same circle. Straight distance.
   */
  const MI = 1.609344;
  const radiusEl = $('[data-radius]'), radiusRange = $<HTMLInputElement>('[data-radius-range]'), radiusOut = $('[data-radius-out]');
  let radiusOpen = false;
  const miles = () => Math.round(reach / MI);
  function setReach(mi: number, frame = true) {
    const at = place ?? reachAt ?? (map ? { ...map.getCenter(), name: 'here' } : null);
    if (!at) return;
    reach = mi * MI; reachAt = at;
    if (frame) map?.frameRadius(at.lat, at.lng, reach);
  }
  function clearReach() { const had = reach > 0; reach = 0; reachAt = null; radiusOpen = false; if (had && place && map) flyTo(place); }
  function syncRadius() {
    radiusEl.hidden = !radiusOpen;
    const rs = root.querySelector('[data-radius-state]'); if (rs) rs.textContent = reach ? `Within ${miles()} mi` : 'Off';
    if (reach) radiusRange.value = String(miles());
    radiusOut.textContent = `${radiusRange.value} mi${reachAt && reachAt.name !== 'here' ? ` of ${reachAt.name}` : ''}`;
  }
  radiusRange.addEventListener('input', () => { setReach(Number(radiusRange.value), false); syncRadius(); syncQuick(); render(true, true); });
  radiusRange.addEventListener('change', () => { setReach(Number(radiusRange.value)); changed(); });
  $('[data-radius-off]').addEventListener('click', () => { clearReach(); changed(); });
  const QUICK: QF[] = [
    { id: 'radius', label: 'Radius', on: () => reach > 0, toggle: () => { if (radiusOpen) { radiusOpen = false; return; } radiusOpen = true; if (!reach) setReach(Number(radiusRange.value)); } },
    ...(HIRE_ENABLED ? [{ id: 'hire', label: 'For hire', only: 'musician', on: () => !!f.forHire, toggle: () => { f.forHire = !f.forHire; } }] : []),
    { id: 'verified', label: 'Verified', on: () => f.verifiedOnly, toggle: () => { f.verifiedOnly = !f.verifiedOnly; } },
    ...Object.entries(SPECIALTIES).slice(0, 12).map(([k, d]): QF => ({ id: 'sp-' + k, label: d.plural, only: 'musician', on: () => f.specialty === k, toggle: () => { f.specialty = f.specialty === k ? '' : toSpecialty(k); } })),
    ...([['commercial', 'Recording studios'], ['home', 'Home studios'], ['remote', 'Remote']] as const).map(([k, l]): QF => ({ id: 'st-' + k, label: l, only: 'studio', on: () => f.studioType === k, toggle: () => { f.studioType = f.studioType === k ? '' : k; } })),
  ];
  quick.innerHTML = QUICK.map((x) => `<button type="button" class="wp__q" data-q="${x.id}" aria-pressed="false">${esc(x.label)}</button>`).join('');
  quick.addEventListener('click', (e) => {
    const id = (e.target as Element).closest<HTMLElement>('[data-q]')?.dataset.q;
    const x = QUICK.find((y) => y.id === id);
    if (!x) return;
    x.toggle(); changed();
  });
  // Radius, now reached from Filters: the same slider, opened under the tabs.
  root.querySelector('[data-radius-open]')?.addEventListener('click', () => { QUICK[0].toggle(); setFilters(false); changed(); });
  function syncQuick() {
    syncRadius();
    quick.querySelectorAll<HTMLButtonElement>('[data-q]').forEach((b) => {
      const x = QUICK.find((y) => y.id === b.dataset.q)!;
      b.hidden = x.only ? (kind() ? x.only !== kind() : x.only === 'studio') : false;
      b.setAttribute('aria-pressed', String(x.on()));
      if (x.id === 'radius') b.textContent = reach ? `Within ${miles()} mi` : 'Radius';
    });
  }
  function setFilters(open: boolean) {
    filtersEl.classList.toggle('is-open', open);
    filtersBtn.setAttribute('aria-expanded', String(open));
    if (open) { filtersEl.removeAttribute('inert'); if (mobile.matches) setSheet('full'); }
    else filtersEl.setAttribute('inert', '');
  }
  filtersBtn.addEventListener('click', () => setFilters(!filtersEl.classList.contains('is-open')));
  $('[data-filters-done]').addEventListener('click', () => { setFilters(false); filtersBtn.focus(); });

  function chipHtml(key: string, label: string) {
    return `<button type="button" class="wp__chip" data-chip="${key}" aria-label="Remove ${esc(label)}">${esc(label)}<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>`;
  }
  function renderChips() {
    const c: string[] = [];
    // The city guide already names the place (and its photo is the way back out), so the chip only shows without it.
    // The location pill beside the count already names the place (Bogo 2026-12-03: two pills saying Birmingham looked messy).
    if (place && !guideMode() && $('[data-where-label]').textContent !== place.name) c.push(chipHtml('place', `Near ${place.name}`));
    if (f.specialty) c.push(chipHtml('specialty', SPECIALTIES[f.specialty].plural));
    if (f.genre) c.push(chipHtml('genre', f.genre));
    if (f.studioType) c.push(chipHtml('studioType', { commercial: 'Recording studios', home: 'Home studios', remote: 'Remote services' }[f.studioType]));
    if (f.verifiedOnly) c.push(chipHtml('verified', 'Opus Verified'));
    if (f.forHire) c.push(chipHtml('hire', 'For hire'));
    if (c.length > 1) c.push('<button type="button" class="wp__chip wp__chip--clear" data-chip="all">Clear all</button>');
    chips.innerHTML = c.join('');
    chips.hidden = c.length === 0;
  }
  chips.addEventListener('click', (e) => {
    const k = (e.target as Element).closest<HTMLElement>('[data-chip]')?.dataset.chip;
    if (!k) return;
    if (k === 'place') clearPlace();
    if (k === 'specialty') f.specialty = '';
    if (k === 'genre') f.genre = '';
    if (k === 'studioType') f.studioType = '';
    if (k === 'verified') f.verifiedOnly = false;
    if (k === 'hire') f.forHire = false;
    if (k === 'all') { resetAll(); return; }
    changed();
    q.focus();
  });

  function resetFilters() { f.specialty = ''; f.genre = ''; f.studioType = ''; f.verifiedOnly = false; f.forHire = false; sort = 'recommended'; inView = true; }
  function resetAll() { resetFilters(); f.kinds = []; f.text = ''; q.value = ''; clearPlace(); changed(); }
  /** Forget the searched city. When it was set, the globe also returns to the whole world so results widen again. */
  function clearPlace() {
    const had = !!place;
    place = null; guideOff = false; reach = 0; reachAt = null; radiusOpen = false; map?.setPlace(null);
    if (had && map && map.getZoom() >= 4) map.resetView();
    if (had && !map) camera = null;
  }
  /** Something the visitor chose changed: sync controls and redraw with a gentle fade. */
  function changed() { syncControls(); renderChips(); render(true, true); renderMyCities(); }

  // ---------- Results ----------
  // While the camera is flying to a chosen city, the map's bounds are wherever the flight is (often the last city),
  // so results follow the destination instead: everyone near it, as without a map. The map takes over when it lands.
  let flying = 0;
  const flyTo = (p: { lat: number; lng: number }) => {
    if (!map) return;
    const mine = ++flying;
    void map.flyToCity(p.lat, p.lng).then(() => { if (flying === mine) { flying = 0; render(false); } });
  };
  const inArea = () => !!map && inView && !flying && map.getZoom() >= 4;
  const inReach = () => reach > 0 && !!reachAt;
  const dist = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => {
    const r = Math.PI / 180;
    return Math.acos(Math.min(1, Math.sin(a.lat * r) * Math.sin(b.lat * r) + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.cos((a.lng - b.lng) * r)));
  };
  const km = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => dist(a, b) * 6371;
  const metroOf = (l: Listing) => l.metro ?? { name: l.location.city.replace(/ area$/, ''), lat: l.location.lat, lng: l.location.lng };
  /** Without a map (List view), a searched city still narrows results: members within NEAR_KM of it. */
  const nearPlace = () => !!place && (!map || !!flying);

  function matching(): Listing[] { return ALL.filter((l) => matches(l, f)); }
  function visible(): Listing[] {
    let ls = matching();
    if (inReach()) {
      ls = ls.filter((l) => hasPoint(l) && km(reachAt!, l.location) <= reach).sort((a, b) => km(reachAt!, a.location) - km(reachAt!, b.location));
      return ls;
    } else if (inArea()) {
      const b = map!.getBounds();
      ls = ls.filter((l) => hasPoint(l) && b.contains([l.location.lng, l.location.lat]));
    } else if (nearPlace()) {
      ls = ls.filter((l) => hasPoint(l) && km(place!, metroOf(l)) <= NEAR_KM);
    }
    const score = (l: Listing) => (isVerified(l) ? 0 : 1);
    // Opus is about people: in a mixed list they come first, then groups, then studios (never paid placement).
    const rank = (l: Listing) => (l.kind === 'musician' ? 0 : l.kind === 'organization' ? 1 : 2);
    ls.sort((a, b) => {
      if (sort === 'name') return a.name.localeCompare(b.name);
      if (sort === 'recent') return b.id.localeCompare(a.id);
      // Recommended: people first, verified first within each kind.
      return rank(a) - rank(b) || score(a) - score(b) || a.id.localeCompare(b.id);
    });
    return ls;
  }

  /** Cities with matching listings, nearest to the map centre (or searched city) first. */
  function nearbyCities(ls: Listing[], limit = 3) {
    const c = map ? map.getCenter() : place;
    if (!c) return [];
    const groups = new Map<string, { name: string; lat: number; lng: number; n: number }>();
    for (const l of ls) {
      if (!hasPoint(l)) continue;
      const m = metroOf(l);
      const g = groups.get(m.name) ?? groups.set(m.name, { name: m.name, lat: m.lat, lng: m.lng, n: 0 }).get(m.name)!;
      g.n++;
    }
    return [...groups.values()].filter((g) => !place || g.name !== place.name).sort((a, b) => dist(c, a) - dist(c, b)).slice(0, limit);
  }

  let emptySig = '';
  function showEmpty(title: string, body: string, actions: { label: string; run: () => void; primary?: boolean }[]) {
    const sig = [title, body, ...actions.map((a) => a.label)].join('|');
    const same = sig === emptySig;
    empty.hidden = false;
    if (same) return; // the map moving (e.g. the idle spin) must not rebuild buttons under the pointer
    emptySig = sig;
    $('[data-empty-title]').textContent = title;
    $('[data-empty-body]').textContent = body;
    const box = $('[data-empty-actions]');
    box.replaceChildren(...actions.map((a) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = `btn-app btn-app--sm${a.primary ? '' : ' btn-app--ghost'}`; b.textContent = a.label;
      b.addEventListener('click', a.run);
      return b;
    }));
  }

  /**
   * A mixed list is never one grid (Bogo 2026-12-03: a studio card beside people circles "doesn't look clean"):
   * People, then Studios, then Groups, each under its own label. One kind alone needs no label.
   */
  const SECTIONS: [string, (l: Listing) => boolean][] = [['People', (l) => l.kind === 'musician'], ['Studios', (l) => l.kind === 'studio'], ['Groups', (l) => l.kind !== 'musician' && l.kind !== 'studio']];
  function tilesHtml(ls: Listing[]): string {
    const parts = SECTIONS.map(([title, is]) => ({ title, items: ls.filter(is) })).filter((p) => p.items.length);
    results.classList.toggle('is-sectioned', parts.length > 1);
    // Phones and tablets: people alone (a See all, the People tab) are a grid of portraits. Typed searches stay compact
    // rows (Bogo 2026-12-14: rows where they are functional, search results while typing among them).
    const portraits = phone.matches && !f.text && parts.length === 1 && parts[0].title === 'People';
    results.classList.toggle('is-portraits', portraits);
    if (portraits) return `<ul class="pgrid" role="list">${ls.map((l) => portraitTile(l)).join('')}</ul>`;
    // Studios alone: owners still see that they can add theirs (Bogo 2026-12-03: "people need to know they can").
    if (parts.length < 2) return (parts[0]?.title === 'Studios' ? '<p class="wp__sec wp__sec--solo"><a class="wp__sec-a" href="/business">List your studio</a></p>' : '') + ls.map((l) => tileHtml(l, 'grid')).join('');
    return parts.map((p) => `<h3 class="wp__sec">${p.title}<span>${p.items.length}</span>${p.title === 'Studios' ? '<a class="wp__sec-a" href="/business">List your studio</a>' : ''}</h3>` + p.items.map((l) => tileHtml(l, 'grid')).join('')).join('');
  }

  let lastIds = '';
  // Crossing the phone width redraws people in the other shape (portraits below it, tiles above).
  phone.addEventListener('change', () => { guideSig = ''; lastIds = ''; render(false); });
  function render(updateMap = true, animate = false) {
    if (!loaded) return;
    empty.hidden = true;
    quietBox.hidden = true;
    if (loadError) {
      results.innerHTML = ''; results.hidden = true;
      count.textContent = '';
      showEmpty('We couldn’t load World.', 'Check your connection and try again.', [{ label: 'Try again', primary: true, run: () => { loaded = false; loadError = false; count.textContent = 'Loading World…'; empty.hidden = true; load(); } }]);
      return;
    }
    // The Collective in the list: where there is no map to stand on, or when it is what was asked for.
    collectiveRow.hidden = !(f.text ? asksForCollective(f.text) : view === 'list' && !filterCount() && !f.kinds.length && (!place || (place.name === COLLECTIVE.founded.city && kmBetween(place, COLLECTIVE.founded) < 60)));
    const ls = visible();
    const ids = ls.map((l) => l.id).join(',');
    if (ids !== lastIds || !results.firstElementChild || results.querySelector('.wt--skeleton')) {
      results.innerHTML = tilesHtml(ls);
      if (animate && !reduceMotion.matches) {
        results.classList.remove('is-entering'); void results.offsetWidth; results.classList.add('is-entering');
      }
      lastIds = ids;
    }
    if (active) results.querySelector(`[data-id="${CSS.escape(active)}"]`)?.classList.add('is-active');
    decorate(root);
    results.hidden = ls.length === 0;
    renderCards(ls);
    if (renderGuide()) {
      // The guide stands in for the list: no empty state, no plain results underneath.
      results.hidden = true;
      count.textContent = '';
      if (updateMap) map?.setData(matching());
      writeUrl();
      return;
    }

    const where = inReach() ? `within ${miles()} mi${reachAt!.name !== 'here' ? ` of ${reachAt!.name}` : ''}` : inArea() ? (place ? `near ${place.name}` : 'in this area') : nearPlace() ? `near ${place!.name}` : 'worldwide';
    count.textContent = ALL.length === 0 ? '' : ls.length ? `${tally(ls)} ${where}` : '';

    if (!collectiveRow.hidden && !ls.length && f.text) {
      // What was asked for is the row above: nothing here says that nothing was found.
      count.textContent = '';
    } else if (ALL.length === 0) {
      showEmpty('World is just opening.', 'Members appear here as soon as they publish a profile.', [{ label: 'Create your profile', primary: true, run: () => (location.href = '/sign-up') }]);
    } else if (!ls.length) {
      const anywhere = matching();
      const filtered = filterCount() > 0 || !!f.text || f.kinds.length > 0;
      const pointed = place ? anywhere.filter(hasPoint) : [];
      if (place && pointed.length && !inReach() && (!map || km(place, map.getCenter()) < 60)) {
        // A place with nobody in it yet still answers: the nearest people and studios, closest first.
        const at = place;
        const nearest = pointed.sort((a, b) => km(at, a.location) - km(at, b.location)).slice(0, NEAREST_MAX);
        results.innerHTML = tilesHtml(nearest); lastIds = '';
        results.hidden = false; decorate(root);
        count.textContent = filtered ? `No matches in ${place.name} yet. Nearest:` : 'Nearest to here';
        if (!filtered) { quietBox.innerHTML = quietHtml(place.name, 0, place); void fillClocks(quietBox); quietBox.hidden = false; results.before(quietBox); }
        empty.hidden = true;
      } else if ((inArea() || nearPlace() || inReach()) && anywhere.length) {
        const near = nearbyCities(anywhere);
        showEmpty(nearPlace() ? `No matches near ${place!.name}.` : 'No matches in this area.', near.length ? 'There are matches nearby.' : '', [
          { label: 'Expand search area', primary: true, run: () => { if (map) map.zoomOut(); else { clearPlace(); changed(); } } },
          ...near.map((c) => ({ label: `${c.name} · ${c.n}`, run: () => goPlace({ name: c.name, lat: c.lat, lng: c.lng }) })),
          ...(filtered ? [{ label: 'Clear filters', run: resetAll }] : []),
        ]);
      } else {
        const bare = !f.text && filterCount() === 0;
        showEmpty(bare ? 'Nothing here yet.' : 'No matches.', f.text ? `Nothing in World matches “${f.text}” yet.` : bare ? (kind() === 'studio' ? 'No studios are listed here yet. Run a studio, home studios included? List yours from the bar above.' : 'No one has published in this part of World yet. Join Opus to be the first.') : 'Try fewer filters.', [
          { label: 'Clear filters', primary: true, run: resetAll },
        ]);
      }
      if (view === 'map') root.setAttribute('data-results-open', '');
    }
    if (empty.hidden) emptySig = '';
    if (updateMap) map?.setData(matching());
    writeUrl();
  }

  // ---------- A quiet city ----------
  // A city with few people (or none) never ends in a dead end (Bogo 2026-12-08): under whoever is there, real things
  // to do from here: sessions running right now anywhere, the nearest cities that do have people, your own profile,
  // and bringing someone in. Every number is a real count; nothing is invented to fill the space.
  const QUIET_MAX = 6;
  let liveTotal = 0;
  const quietBox = document.createElement('div'); quietBox.hidden = true; results.after(quietBox);
  function quietHtml(name: string, here: number, clock?: Town): string {
    const at = place;
    const group = (ls: Listing[]) => {
      const m = new Map<string, { name: string; lat: number; lng: number; n: number }>();
      for (const l of ls) { if (!hasPoint(l)) continue; const c = metroOf(l); (m.get(c.name) ?? m.set(c.name, { name: c.name, lat: c.lat, lng: c.lng, n: 0 }).get(c.name)!).n++; }
      return [...m.values()].filter((c) => c.name !== name && at && km(at, c) > 5).sort((a, b) => km(at!, a) - km(at!, b)).slice(0, 3);
    };
    const real = group(ALL.filter((l) => !l.isSample)), cities = real.length ? real : group(ALL), sample = !real.length && cities.length > 0;
    const row = (attrs: string, title: string, sub: string, lead = '') => `<li><${attrs} class="wq__row">${lead}<span class="wq__t"><b>${esc(title)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</span><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></${attrs.split(' ')[0]}></li>`;
    // One action (bring someone in), the real sessions that are live, and the nearest places with people. Nothing else.
    const rows = [
      liveTotal > 0 ? row('button type="button" data-quiet="sessions"', `${liveTotal.toLocaleString()} ${liveTotal === 1 ? 'session is' : 'sessions are'} live`, '', '<i class="live-dot" aria-hidden="true"></i>') : '',
      ...cities.slice(0, 2).map((c, i) => row(`button type="button" data-quiet="city" data-i="${i}"`, c.name, `${c.n} on Opus${sample ? ' (sample)' : ''} · ${Math.round(km(at!, c) * 0.621).toLocaleString()} mi`)),
      row('button type="button" data-quiet="share"', `Invite someone from ${name}`, ''),
    ].filter(Boolean);
    quietCities = cities;
    return `<section class="wq" aria-label="More to do from ${esc(name)}"><h3>${esc(here ? `${name} is just getting started.` : `Nobody in ${name} yet.`)}</h3>${clock ? `<p class="ck" data-clock="full" data-at="${clock.lat},${clock.lng}"></p>` : ''}<ul role="list">${rows.join('')}</ul></section>`;
  }
  let quietCities: { name: string; lat: number; lng: number }[] = [];
  root.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-quiet]');
    if (!b) return;
    if (b.dataset.quiet === 'sessions') window.dispatchEvent(new CustomEvent('opus:sessions', { detail: true }));
    else if (b.dataset.quiet === 'city') { const c = quietCities[Number(b.dataset.i)]; if (c) goPlace(c); }
    else if (b.dataset.quiet === 'share') {
      const url = location.origin + '/';
      if (navigator.share) void navigator.share({ title: 'Opus Collective', url }).catch(() => undefined);
      else void navigator.clipboard?.writeText(url).then(() => (window as unknown as { opusToast?: (m: string) => void }).opusToast?.('Link copied')).catch(() => undefined);
    }
  });
  window.addEventListener('opus:live-total', (e) => {
    const n = Number((e as CustomEvent<number>).detail) || 0;
    if (n === liveTotal) return;
    liveTotal = n;
    if (root.querySelector('.wq')) { guideSig = ''; render(false); }
  });

  // ---------- City guide ----------
  /** A place is chosen and nothing else narrows it: show the place as an editorial guide. */
  const guideMode = () => !!place && !reach && !guideOff && !f.text && !f.kinds.length && filterCount() === 0;
  let guideSig = '';
  let guideShelves: Shelf[] = [];
  /** The followable city for a place: a metro World knows (its id is what follows and events use). */
  const cityFor = (p: Town) => { const c = ownCity(p); return c ? { id: metroId(c), slug: citySlug(c.name), city: c } : null; };
  function renderGuide(): boolean {
    if (!guideMode()) { guide.hidden = true; guideSig = ''; showCityTop(false); return false; }
    const g = cityGuide(ALL, place!);
    const known = cityFor(place!);
    const ed = guideFor(known?.slug);
    // A city with an editorial guide always shows it, even before anyone there has published a profile.
    if (!g.shelves.length && !ed) { guide.hidden = true; guideSig = ''; showCityTop(false); return false; }
    const sig = `${place!.name}|${place!.lat}|${g.total}`;
    if (sig !== guideSig) {
      guideSig = sig;
      guideShelves = g.shelves;
      const region = ed?.region ?? (known ? [known.city.region, known.city.countryName].filter(Boolean).join(', ') : '');
      guide.innerHTML = cityGuideHeader(g, { at: place!, region, entry: ed, followId: known?.id })
        + (known ? `<section class="wg__shelf wg__events" data-guide-events="${esc(known.id)}" aria-labelledby="wg-ev" hidden><div class="wg__shead"><h3 id="wg-ev">What’s Happening</h3><a class="wg__all" href="/future?tab=our">All events</a></div><div class="wg-ev" role="list"></div></section>` : '')
        + g.shelves.map((sh, i) => {
          // Phones and tablets: a person shelf is a row of portraits (Bogo 2026-12-14); "See all" only when more than fit.
          const ptr = phone.matches && sh.filter.kind === 'musician';
          const all = sh.total > 2 ? `<button type="button" class="wg__all" data-shelf="${i}"${ptr ? ` aria-label="See all ${sh.total} ${esc(sh.title)}"` : ''}>See all${ptr ? '' : ' ' + sh.total}</button>` : '';
          const row = ptr ? portraitRowHtml(sh.items.map((l) => portraitTile(l)), { key: sh.key, label: sh.title })
            : `<div class="wg__row" role="list" data-guide-row>${sh.items.map((l) => tileHtml(l, 'grid')).join('')}</div>`;
          return `<section class="wg__shelf${ptr ? ' wg__shelf--ptr' : ''}" style="--i:${i}" aria-labelledby="wg-s${i}">
  <div class="wg__shead"><h3 id="wg-s${i}">${esc(sh.title)}</h3>${all}</div>
  <div class="wg__rowwrap">${row}</div>
</section>`;
        }).join('')
        + (g.total >= QUIET_MAX ? `<button type="button" class="wg__everyone" data-guide-list>See everyone in ${esc(g.name)} as a list</button>` : quietHtml(g.name, g.total));
      if (motion() === 'fluid') { guide.classList.remove('is-entering'); void guide.offsetWidth; guide.classList.add('is-entering'); }
      initFollowButtons(guide);
      void fillClocks(guide);
      cityHead = guide.querySelector<HTMLElement>('.wg__head'); cityShut = false;
      if (cityHead) {
        cityHead.remove();
        const x = document.createElement('button'); x.type = 'button'; x.className = 'wg__x'; x.setAttribute('aria-label', 'Hide the city card'); x.textContent = '×';
        x.addEventListener('click', () => { cityShut = true; placeCityCard(); });
        cityHead.append(x);
      }
      void fillScore(sig, place!);
      guide.querySelectorAll<HTMLElement>('[data-guide-row]').forEach(swipeRow);
      if (known) loadHappening(known.id);
      void loadCityPins(known?.slug ?? null, place!, sig);
    }
    guide.hidden = false;
    placeCityCard();
    return true;
  }
  // ---------- Opus score ----------
  /** The people a city's score counts: published professionals within AREA_KM. Preview samples count only when nobody real is there, and say so. */
  function scoreMembers(p: { lat: number; lng: number }) {
    const here = inPlace(ALL, { name: '', ...p }, AREA_KM).filter((l) => l.kind === 'musician');
    const real = here.filter((l) => !l.isSample).length;
    return real ? { n: real, sample: false } : { n: here.length, sample: here.length > 0 };
  }
  /** The city card's Population: the city itself, inside its own boundary (`cityPeople`), never a sum of the towns around it. */
  async function fillScore(sig: string, p: { id?: string; kind?: string; name: string; lat: number; lng: number }) {
    // A suburb or borough from Opus's own list has no reliable match among the towns (no names there): say nothing.
    const pop = p.kind === 'locality' ? null : await cityPopulation(p.lat, p.lng, !!p.id?.startsWith('g.'));
    const box = cityHead?.querySelector<HTMLElement>('[data-score-popbox]');
    if (!pop || !box || sig !== guideSig) return;
    const el = box.querySelector<HTMLElement>('[data-score-pop]')!;
    el.textContent = compact(pop);
    box.title = `${pop.toLocaleString('en-US')} people live in ${p.name} itself, not counting the towns around it. Source: GeoNames and national statistics.`;
    box.hidden = false;
  }
  /** The map's territory: one glow per city with people, by score level. Cities are the points members are listed under. */
  let territory: TerritoryPin[] = [];
  async function loadTerritory() {
    const pts = new Map<string, { lat: number; lng: number; n: number }>();
    for (const l of ALL) {
      if (l.kind !== 'musician' || l.onMap === false || !hasPoint(l)) continue;
      const c = l.metro ?? l.location, k = `${c.lat.toFixed(2)},${c.lng.toFixed(2)}`;
      const o = pts.get(k); if (o) o.n++; else pts.set(k, { lat: c.lat, lng: c.lng, n: 1 });
    }
    const top = [...pts.values()].sort((a, b) => b.n - a.n).slice(0, 300);
    const out: TerritoryPin[] = [];
    await Promise.all(top.map(async (c) => {
      const pop = await populationAround(c.lat, c.lng);
      const sc = pop ? score(scoreMembers(c).n, pop) : null;
      if (sc && sc.members) out.push({ lat: c.lat, lng: c.lng, level: sc.level });
    }));
    territory = out; map?.setTerritory(territory);
  }

  /** Every shelf is one row that runs past the edge (Bogo 2026-11-30). Touch and trackpads swipe it; a mouse gets two quiet arrows. */
  function swipeRow(row: HTMLElement) {
    const host = row.parentElement!;
    const mk = (dir: -1 | 1) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'wg__arw'; b.dataset.dir = String(dir); b.setAttribute('aria-label', dir < 0 ? 'Back' : 'More');
      b.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${dir < 0 ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'}"/></svg>`;
      b.addEventListener('click', (e) => { e.stopPropagation(); row.scrollBy({ left: dir * row.clientWidth * 0.8, behavior: glide() }); });
      host.append(b); return b;
    };
    const prev = mk(-1), next = mk(1);
    const sync = () => {
      prev.hidden = row.scrollLeft < 8; next.hidden = row.scrollLeft + row.clientWidth > row.scrollWidth - 8;
      row.classList.toggle('is-start', prev.hidden); row.classList.toggle('is-end', next.hidden);
    };
    row.addEventListener('scroll', sync, { passive: true }); new ResizeObserver(sync).observe(row);
    sync();
  }
  // What's Happening: upcoming public events in the city (real events only; nothing shows when there are none).
  type Happening = { title: string; when: string; venue: string; href: string; organizer: { name: string } };
  const happening = new Map<string, Happening[]>();
  async function loadHappening(id: string) {
    let list: Happening[] = happening.get(id) ?? [];
    if (!happening.has(id)) {
      try {
        const r = await fetch(`/api/events?place=${encodeURIComponent(id)}`, { credentials: 'same-origin' });
        list = r.ok ? ((await r.json()) as { events: Happening[] }).events.slice(0, 4) : [];
      } catch { list = []; }
      happening.set(id, list);
    }
    const sec = guide.querySelector<HTMLElement>(`[data-guide-events="${CSS.escape(id)}"]`);
    if (!sec || !list.length) return;
    sec.querySelector('.wg-ev')!.innerHTML = list.map((e) => `<a class="wg-ev__item" role="listitem" href="${esc(e.href)}"><span class="wg-ev__when">${esc(e.when)}</span><b>${esc(e.title)}</b><small>${esc(e.venue)} · Hosted by ${esc(e.organizer.name)}</small></a>`).join('');
    sec.hidden = false;
  }
  guide.addEventListener('click', (e) => {
    const t = e.target as Element;
    const tile = t.closest<HTMLElement>('.wt[data-id], .ptr[data-id]');
    if (tile) { select(tile.dataset.id!, 'card'); return; }
    const all = t.closest<HTMLElement>('[data-shelf]');
    if (all) {
      const sh = guideShelves[Number(all.dataset.shelf)];
      if (!sh) return;
      f.kinds = sh.filter.kind ? [sh.filter.kind] : [];
      f.specialty = sh.filter.specialty ?? '';
      f.forHire = HIRE_ENABLED && !!sh.filter.hire;
      changed();
      // Phones: the collection opens under World's own search, so it can be searched straight away.
      (phone.matches ? root.querySelector<HTMLElement>('.wp__search') ?? results : results).scrollIntoView?.({ block: 'start' });
      return;
    }
    if (t.closest('[data-guide-list]')) { guideOff = true; changed(); }
  });

  // ---------- My Cities ----------
  const myEl = $('[data-mycities]');
  let myIds: string[] = [];
  async function loadMyCities(force = false) {
    const s = await followState(force);
    myIds = s.signedIn ? [...s.ids] : [];
    renderMyCities();
  }
  function renderMyCities() {
    const list = myIds.map((id) => AREA_BY_ID.get(id)).filter((p): p is NonNullable<typeof p> => !!p);
    myEl.hidden = !loaded || !list.length || !!place;
    if (myEl.hidden) return;
    myEl.innerHTML = `<span class="wmy__label">My Cities</span>${list.map((p) => `<button type="button" class="wmy__city" data-my="${esc(p.id)}">${esc(p.name)}</button>`).join('')}<a class="wmy__all" href="/world/cities">All</a>`;
  }
  myEl.addEventListener('click', (e) => {
    const id = (e.target as Element).closest<HTMLElement>('[data-my]')?.dataset.my;
    const p = id ? AREA_BY_ID.get(id) : undefined;
    if (p) goPlace({ name: p.name, lat: p.lat, lng: p.lng });
  });
  window.addEventListener('opus:follows', () => loadMyCities());

  // ---------- Cards over the map ----------
  let cardIds = '';
  function renderCards(ls: Listing[]) {
    const show = mobile.matches && view === 'map' && !!map && inArea() && ls.length > 0;
    root.classList.toggle('has-cards', show);
    cards.hidden = !show;
    if (!show) { cardIds = ''; return; }
    const top = ls.filter(hasPoint).slice(0, 24);
    const ids = top.map((l) => l.id).join(',');
    if (ids === cardIds) return;
    cardIds = ids;
    track.innerHTML = top.map((l) => tileHtml(l, 'wide')).join('');
    if (!reduceMotion.matches) { cards.classList.remove('is-entering'); void cards.offsetWidth; cards.classList.add('is-entering'); }
    const keep = active ? track.querySelector<HTMLElement>(`.wt[data-id="${CSS.escape(active)}"]`) : null;
    track.scrollLeft = keep ? keep.offsetLeft - (track.clientWidth - keep.offsetWidth) / 2 : 0;
  }
  /** The card nearest the middle of the strip is the one you're on: its marker lights up and stays in view. */
  let carT = 0;
  track.addEventListener('scroll', () => {
    clearTimeout(carT);
    carT = window.setTimeout(() => {
      const mid = track.scrollLeft + track.clientWidth / 2;
      let best: HTMLElement | null = null, d = Infinity;
      track.querySelectorAll<HTMLElement>('.wt').forEach((c) => { const x = Math.abs(c.offsetLeft + c.offsetWidth / 2 - mid); if (x < d) { d = x; best = c; } });
      const id = (best as HTMLElement | null)?.dataset.id;
      if (!id || id === active) return;
      markActive(id);
      const l = byId.get(id);
      if (l && map) map.ensureVisible(l);
    }, 120);
  }, { passive: true });
  track.addEventListener('click', (e) => {
    const c = (e.target as Element).closest<HTMLElement>('.wt[data-id], .ptr[data-id]');
    if (c) select(c.dataset.id!, 'card');
  });
  function showCard(id: string) {
    const c = track.querySelector<HTMLElement>(`.wt[data-id="${CSS.escape(id)}"]`);
    if (!c || cards.hidden) return;
    track.scrollTo({ left: c.offsetLeft - (track.clientWidth - c.offsetWidth) / 2, behavior: glide() });
  }

  // ---------- Controls ----------
  root.querySelectorAll<HTMLButtonElement>('[data-kind]').forEach((b) =>
    b.addEventListener('click', () => {
      const k = b.dataset.kind as WorldFilters['kinds'][number] | '';
      f.kinds = k ? [k] : [];
      // Category-specific filters don't carry over to a category they don't apply to.
      if (k && k !== 'musician') { f.specialty = ''; f.genre = ''; f.forHire = false; }
      if (k !== 'studio') f.studioType = '';
      changed();
    }),
  );
  $('[data-kinds]').addEventListener('keydown', (e) => {
    const ev = e as KeyboardEvent;
    const d = ev.key === 'ArrowRight' ? 1 : ev.key === 'ArrowLeft' ? -1 : 0;
    if (!d) return;
    const all = [...root.querySelectorAll<HTMLButtonElement>('[data-kind]')];
    const cur = all.indexOf(document.activeElement as HTMLButtonElement);
    const i = cur >= 0 ? cur : all.findIndex((x) => x.getAttribute('aria-checked') === 'true');
    const n = all[(i + d + all.length) % all.length]!;
    n.focus(); n.click();
  });
  $<HTMLSelectElement>('[data-specialty]').addEventListener('change', (e) => { f.specialty = toSpecialty((e.target as HTMLSelectElement).value); changed(); });
  $<HTMLSelectElement>('[data-genre]').addEventListener('change', (e) => { f.genre = (e.target as HTMLSelectElement).value; changed(); });
  $<HTMLSelectElement>('[data-studio-type]').addEventListener('change', (e) => { f.studioType = (e.target as HTMLSelectElement).value as WorldFilters['studioType']; changed(); });
  document.querySelector<HTMLInputElement>('[data-hire]')?.addEventListener('change', (e) => { f.forHire = (e.target as HTMLInputElement).checked; changed(); });
  $<HTMLInputElement>('[data-verified]').addEventListener('change', (e) => { f.verifiedOnly = (e.target as HTMLInputElement).checked; changed(); });
  $<HTMLSelectElement>('[data-sort]').addEventListener('change', (e) => { sort = (e.target as HTMLSelectElement).value; changed(); });
  $<HTMLInputElement>('[data-inview]').addEventListener('change', (e) => { inView = (e.target as HTMLInputElement).checked; changed(); });
  $('[data-reset]').addEventListener('click', () => { resetFilters(); changed(); });

  // ---------- Universal search ----------
  let sugItems: Suggestion[] = [];
  let sugIndex = -1;
  const ICON: Record<Suggestion['type'], string> = {
    place: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>',
    specialty: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="12" cy="8" r="3.5"/><path d="M5 20c1.2-3.6 3.9-5.5 7-5.5s5.8 1.9 7 5.5"/></svg>',
    genre: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/></svg>',
    listing: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2.5"/></svg>',
  };
  const KIND_LABEL: Record<Suggestion['type'], string> = { place: 'Place', specialty: 'Specialty', genre: 'Genre', listing: 'Profile' };
  function closeSuggest() { sug.hidden = true; q.setAttribute('aria-expanded', 'false'); q.removeAttribute('aria-activedescendant'); sugIndex = -1; }
  const townDetail = (t: { region: string; country: string }) => [t.region, countryName(t.country)].filter(Boolean).join(', ');
  function openSuggest() {
    const typed = q.value;
    drawSuggest(loaded ? suggest(typed, ALL, PLACES) : []);
    // Any other town in the world, from the bundled list (a ZIP gives its city). Added when it arrives.
    if (!loaded) return;
    const zip = /^\d{5}$/.test(typed.trim());
    (zip ? zipPoint(typed.trim()).then((pt) => (pt ? geoPoint(pt) : null)).then((c) => (c ? [{ name: c.label, detail: `ZIP ${typed.trim()}`, lat: c.lat, lng: c.lng }] : []))
      : geoTowns(typed, 5).then((rows) => rows.map((t) => ({ name: t.name, detail: townDetail(t), lat: t.lat, lng: t.lng }))))
      .then((towns) => { if (q.value === typed && towns.length && document.activeElement === q) drawSuggest(withTowns(suggest(typed, ALL, PLACES), towns), true); })
      .catch(() => {});
  }
  function drawSuggest(items: Suggestion[], keep = false) {
    const was = keep ? sugIndex : -1;
    sugItems = items;
    if (!sugItems.length) { closeSuggest(); return; }
    sug.innerHTML = sugItems.map((s, i) => {
      const detail = s.type === 'place' ? `${s.detail}${s.count ? ` · ${s.count} on Opus` : ''}` : s.type === 'listing' ? s.detail : `${s.count} on Opus`;
      return `<li id="w-sg-${i}" role="option" aria-selected="false" data-i="${i}"><span class="wp__sg-ic">${ICON[s.type]}</span><span class="wp__sg-tx"><b>${esc(s.label)}</b><small>${esc(detail)}</small></span><em${s.type === 'place' ? ` data-clock="time" data-at="${s.lat},${s.lng}"` : ''}>${KIND_LABEL[s.type]}</em></li>`;
    }).join('');
    void fillClocks(sug);
    sug.hidden = false; q.setAttribute('aria-expanded', 'true'); sugIndex = -1;
    if (was >= 0 && was < sugItems.length) highlight(was);
  }
  function highlight(i: number) {
    sugIndex = (i + sugItems.length) % sugItems.length;
    sug.querySelectorAll('li').forEach((li, j) => li.setAttribute('aria-selected', String(j === sugIndex)));
    q.setAttribute('aria-activedescendant', `w-sg-${sugIndex}`);
    sug.querySelector(`#w-sg-${sugIndex}`)?.scrollIntoView({ block: 'nearest' });
  }
  function choose(s: Suggestion) {
    closeSuggest();
    q.value = ''; f.text = '';
    if (s.type === 'place') { goPlace({ name: s.label, lat: s.lat, lng: s.lng }); return; }
    if (s.type === 'specialty') { f.kinds = ['musician']; f.specialty = s.value; }
    if (s.type === 'genre') { f.kinds = ['musician']; f.genre = s.value; }
    if (s.type === 'listing') {
      // Show that one listing wherever it is: widen to worldwide, then open its preview.
      clearPlace(); resetFilters(); f.kinds = [];
      changed(); select(s.id, 'search'); return;
    }
    changed();
  }
  let qt = 0;
  q.addEventListener('input', () => {
    $<HTMLButtonElement>('[data-clear-q]').hidden = !q.value;
    openSuggest();
    clearTimeout(qt);
    qt = window.setTimeout(() => { f.text = q.value.trim(); render(true, true); }, 160);
  });
  q.addEventListener('focus', () => { if (mobile.matches && view === 'map' && sheet !== 'full') setSheet('full'); if (q.value) openSuggest(); });
  q.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' && sugItems.length && !sug.hidden) { e.preventDefault(); highlight(sugIndex + 1); }
    else if (e.key === 'ArrowUp' && sugItems.length && !sug.hidden) { e.preventDefault(); highlight(sugIndex - 1); }
    else if (e.key === 'Escape') { if (!sug.hidden) closeSuggest(); else if (q.value) { q.value = ''; f.text = ''; changed(); } }
    else if (e.key === 'Enter') {
      e.preventDefault();
      if (sugIndex >= 0 && sugItems[sugIndex]) { choose(sugItems[sugIndex]!); return; }
      // A city typed in full goes to that city; anything else stays a text search.
      const v = norm(q.value);
      const p = PLACES.find((x) => norm(x.name) === v) ?? (() => { const c = findCity(q.value); return c && norm(c.name) === v ? { name: c.name, lat: c.lat, lng: c.lng } : null; })();
      const first = sugItems.find((s) => s.type === 'place' && norm(s.label) === v);
      closeSuggest();
      if (p) { q.value = ''; f.text = ''; goPlace(p); }
      else if (first && first.type === 'place') { q.value = ''; f.text = ''; goPlace({ name: first.label, lat: first.lat, lng: first.lng }); }
      else { clearTimeout(qt); f.text = q.value.trim(); render(true, true); }
    }
  });
  sug.addEventListener('pointerdown', (e) => e.preventDefault()); // keep focus in the input
  sug.addEventListener('click', (e) => {
    const li = (e.target as Element).closest<HTMLElement>('[data-i]');
    if (li) choose(sugItems[Number(li.dataset.i)]!);
  });
  q.addEventListener('blur', () => setTimeout(closeSuggest, 120));
  $('[data-clear-q]').addEventListener('click', () => { q.value = ''; f.text = ''; closeSuggest(); changed(); q.focus(); });

  // A place: the globe turns to the city, marks it, and results follow the map. In List view the
  // same choice filters to members near the city, and the map picks it up when you switch back.
  function goPlace(p: { name: string; lat: number; lng: number }, openSheet = true) {
    rememberTown(p);
    map?.landmark.close();
    place = p; inView = true; guideOff = false; reach = 0; reachAt = null; radiusOpen = false;
    // The sheet opens first, so the camera frames the city in the map that stays visible above it.
    if (openSheet && mobile.matches && view === 'map') setSheet('half');
    if (map) { map.setPlace(p); flyTo(p); revealAfterArrival(); }
    else { camera = { center: [p.lng, p.lat], zoom: 10.2 }; flyOnBoot = true; }
    changed();
  }

  // ---------- Selection and previews (card ↔ marker ↔ preview) ----------
  const cardOf = (id: string) => results.querySelector<HTMLElement>(`:is(.wt, .ptr)[data-id="${CSS.escape(id)}"]`);
  function markActive(id: string | null) {
    active = id;
    results.querySelectorAll(':is(.wt, .ptr).is-active').forEach((x) => x.classList.remove('is-active'));
    if (id) cardOf(id)?.classList.add('is-active');
    track.querySelectorAll('.wt.is-active').forEach((x) => x.classList.remove('is-active'));
    if (id) track.querySelector(`.wt[data-id="${CSS.escape(id)}"]`)?.classList.add('is-active');
    map?.setActive(id);
  }
  /** Opening a profile from a card, a marker, or search: highlight both sides, then show the preview. */
  function select(id: string, from: 'card' | 'map' | 'search') {
    markActive(id);
    const l = byId.get(id);
    if (from === 'map') { cardOf(id)?.scrollIntoView({ block: 'nearest', behavior: glide() }); showCard(id); }
    // Keep the visitor's map position; only pan if the marker is off screen.
    if (from !== 'map' && l && map) { if (from === 'search') map.flyToListing(l); else map.ensureVisible(l); }
    openPreview(id);
  }
  results.addEventListener('click', (e) => {
    const c = (e.target as Element).closest<HTMLElement>('.wt[data-id], .ptr[data-id]');
    if (c) select(c.dataset.id!, 'card');
  });
  // People in "New in <city>" and "People to meet" are links to the profile (so they still work in a new tab), but a plain
  // tap opens the same card as everywhere else in World, at every width (QA D9: it jumped straight to the profile).
  root.querySelector<HTMLElement>('.world__panel')?.addEventListener('click', (e) => {
    const me = e as MouseEvent;
    if (me.defaultPrevented || me.button !== 0 || me.metaKey || me.ctrlKey || me.shiftKey || me.altKey) return;
    const t = e.target as Element;
    const person = t.closest<HTMLElement>('.wh__on [data-pid]');
    const link = t.closest<HTMLAnchorElement>('a[href]');
    if (!person || !link || !person.contains(link) || t.closest('button')) return;
    e.preventDefault();
    select(person.dataset.pid!, 'card');
  });
  // Warm the profile while the finger is still down (and on a short mouse hover), so the card usually opens complete.
  const warmFrom = (e: Event) => { const c = (e.target as Element).closest<HTMLElement>('.wt[data-id], .ptr[data-id]'); if (c) warmPreview(c.dataset.id!); };
  results.addEventListener('pointerdown', warmFrom);
  guide.addEventListener('pointerdown', warmFrom);
  track.addEventListener('pointerdown', warmFrom);
  let hoverWarm = 0;
  results.addEventListener('pointerover', (e) => { clearTimeout(hoverWarm); if ((e as PointerEvent).pointerType === 'mouse') hoverWarm = window.setTimeout(() => warmFrom(e), 120); });
  results.addEventListener('pointerover', (e) => { const c = (e.target as Element).closest<HTMLElement>('.wt'); map?.setHover(c?.dataset.id ?? null); });
  results.addEventListener('pointerleave', () => map?.setHover(null));
  results.addEventListener('focusin', (e) => { const c = (e.target as Element).closest<HTMLElement>('.wt'); map?.setHover(c?.dataset.id ?? null); });

  let pvToken = 0;
  let pvListing: Listing | null = null;

  // Connect from the card: signed-in members write the request right here instead of being sent to the full profile first.
  const wc = root.querySelector<HTMLDialogElement>('[data-wconnect]') ?? document.querySelector<HTMLDialogElement>('[data-wconnect]');
  const wcForm = wc?.querySelector<HTMLFormElement>('[data-wconnect-form]');
  let wcCta: HTMLAnchorElement | null = null;
  let wcHandle = '';
  if (wc && wcForm && typeof wc.showModal === 'function') {
    const ta = wcForm.querySelector<HTMLTextAreaElement>('textarea')!;
    const msg = wcForm.querySelector<HTMLElement>('[data-wc-msg]')!;
    const send = wcForm.querySelector<HTMLButtonElement>('[type=submit]')!;
    pvBody.addEventListener('click', (e) => {
      const a = (e.target as HTMLElement).closest<HTMLAnchorElement>('a.pv__btn');
      if (!a || !/[?&]connect=1/.test(a.href) || !document.documentElement.classList.contains('is-signed-in') || !pvListing) return;
      const handle = new URL(a.href).pathname.replace(/^\/+|\/+$/g, '');
      if (!handle || handle.includes('/')) return;
      e.preventDefault();
      wcCta = a; wcHandle = handle;
      const first = pvListing.name.split(' ')[0] || pvListing.name;
      wc.querySelector('[data-wc-title]')!.textContent = `Connect with ${pvListing.name}`;
      wc.querySelector('[data-wc-sub]')!.textContent = pvListing.kind === 'musician' ? [SPECIALTIES[pvListing.primarySpecialty]?.label, pvListing.location.city].filter(Boolean).join(' · ') : '';
      wc.querySelector('[data-wc-name]')!.textContent = first;
      const av = wc.querySelector<HTMLElement>('[data-wc-av]')!;
      av.style.backgroundImage = pvListing.photo ? `url("${pvListing.photo}")` : '';
      ta.value = ta.dataset.default ?? '';
      msg.textContent = ''; send.disabled = false; send.textContent = 'Send request';
      wc.showModal();
      ta.focus();
    });
    wc.querySelector('[data-wc-cancel]')?.addEventListener('click', () => wc.close());
    wc.addEventListener('click', (e) => { if (e.target === wc) wc.close(); });
    wcForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (send.disabled) return;
      send.disabled = true; send.textContent = 'Sending…'; msg.textContent = '';
      try {
        const r = await fetch('/api/connections', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify({ to: wcHandle, message: ta.value }) });
        const d = (await r.json().catch(() => ({}))) as { error?: string; connected?: boolean };
        // 409 means there is already a request or a connection: the card should say so rather than offer Connect again.
        if (!r.ok && r.status !== 409) { msg.textContent = d.error || 'That didn’t send. Please try again.'; send.disabled = false; send.textContent = 'Send request'; return; }
        if (wcCta) { wcCta.textContent = d.connected || /connected/i.test(d.error ?? '') ? 'Connected' : 'Requested'; wcCta.href = wcCta.href.replace(/[?&]connect=1/, ''); }
        wc.close();
      } catch {
        msg.textContent = 'That didn’t send. Check your connection and try again.'; send.disabled = false; send.textContent = 'Send request';
      }
    });
  }
  let returnFocus: HTMLElement | null = null;
  let pushed = false;
  let pvHide = 0;
  function onPvClosed(e?: Event) {
    if (e && (e.target !== pv || (e as TransitionEvent).propertyName !== 'transform' && (e as TransitionEvent).propertyName !== 'opacity')) return;
    pv.removeEventListener('transitionend', onPvClosed);
    clearTimeout(pvHide);
    if (!previewId) { pv.hidden = true; pvBody.innerHTML = ''; }
  }
  initPlayers();
  const asModal = () => mobile.matches || view === 'list';
  /** Where the preview sits depends on the view; the markup is the same everywhere. */
  function placePreview() {
    pv.dataset.pv = mobile.matches ? 'sheet' : view === 'list' ? 'drawer' : view === 'map' ? 'card' : 'panel';
    if (!asModal()) { scrim.hidden = true; scrim.classList.remove('is-on'); } else if (previewId && pv.classList.contains('is-open')) showScrim();
    pv.setAttribute('aria-modal', String(asModal()));
    // In Split view the profile slides out beside the directory: the directory stays usable, so another
    // card swaps the profile, and the map stays in view on the right.
    panel.removeAttribute('inert');
    if (asModal()) { panel.setAttribute('inert', ''); host.setAttribute('inert', ''); } else host.removeAttribute('inert');
  }
  /**
   * Opening is one frame of work, then motion only: the content is put in first (the cached profile, or the
   * finished card drawn from what the result already knows), the closed position is committed with one forced
   * layout, and only then does the sheet get `is-open`, so the slide always runs from the edge (Safari otherwise
   * sometimes skips it and the sheet jumps). After that only transform and opacity change until it settles.
   */
  async function openPreview(id: string, push = true) {
    const l = byId.get(id);
    if (!previewId) returnFocus = (document.activeElement as HTMLElement | null) ?? null;
    const wasOpen = !!previewId && pv.classList.contains('is-open');
    map?.landmark.close();
    previewId = id;
    placePreview();
    // A feature hint never sits on top of a profile: put away any that is showing (it comes back another time).
    // Closed through the guide itself: only hiding the element left its Escape listener on the page, which then
    // swallowed the Escape meant for this card (the card could not be closed from the keyboard while a hint was up).
    (window as unknown as { opusGuide?: { close(): void } }).opusGuide?.close();
    document.querySelectorAll<HTMLElement>('.hint:not([hidden])').forEach((h) => { h.hidden = true; });
    if (push && !pushed) { history.pushState({ pv: id }, ''); pushed = true; }
    writeUrl();
    const token = ++pvToken;
    pauseAll();
    // The living part (presence, public Demos, services) is asked at the same moment as the profile.
    const nowP = wantsNow(l) ? loadNow(id) : null;
    const cached = pvCache.get(id);
    // A profile seen in the last few minutes opens at once; otherwise the card opens with everything the
    // result already knows (photo, name, specialty, place) and only the rest drawn as shapes.
    const fresh = cached && Date.now() - cached.at < PV_TTL;
    if (fresh) showPreview(id, cached.data, token, false, nowP);
    else { pvBody.innerHTML = previewSkeleton(l); pvBody.scrollTop = 0; }
    revealPreview(wasOpen);
    pvBody.focus({ preventScroll: true });
    if (fresh) return;
    try {
      const d = await loadPreview(id);
      if (token !== pvToken) return;
      if (d === 404) { pvBody.innerHTML = previewError('This profile isn’t public anymore.', false, l); return; }
      // Give the living part a moment to land with the profile, so the card is drawn once instead of growing after.
      if (nowP) await Promise.race([nowP.catch(() => null), new Promise((r) => setTimeout(r, 350))]);
      if (token !== pvToken) return;
      showPreview(id, d, token, true, nowP);
    } catch (err) {
      if (token !== pvToken) return;
      console.error('Preview failed', err);
      const slow = (err as Error)?.name === 'AbortError';
      pvBody.innerHTML = previewError(slow ? 'This is taking too long. Check your connection.' : 'We couldn’t load this profile.', true, l);
    }
  }
  /** Show the preview container and slide it in. Re-opening while it is still closing just reverses the motion. */
  function revealPreview(wasOpen: boolean) {
    clearTimeout(pvHide);
    pv.removeEventListener('transitionend', onPvClosed);
    pv.style.transform = ''; pv.style.transition = '';
    if (wasOpen) return;
    const unhidden = pv.hidden;
    pv.hidden = false;
    pv.classList.remove('is-settled');
    // A fresh open starts at the top (a scroll position can't be set while the sheet is display:none).
    if (unhidden) { pvBody.scrollTop = 0; void pv.offsetHeight; } // and commit the closed position before animating from it
    pv.classList.add('is-open');
    showScrim();
    const settle = () => { if (previewId) pv.classList.add('is-settled'); };
    if (reduceMotion.matches) settle();
    else {
      const onEnd = (e: TransitionEvent) => { if (e.target === pv && e.propertyName === 'transform') { pv.removeEventListener('transitionend', onEnd); settle(); } };
      pv.addEventListener('transitionend', onEnd);
      setTimeout(settle, 700); // a transition that never ran (desktop panel without transform) still settles
    }
  }
  function showScrim() {
    if (!asModal()) return;
    scrim.style.opacity = '';
    scrim.hidden = false;
    void scrim.offsetHeight;
    scrim.classList.add('is-on');
  }
  function hideScrim() {
    scrim.classList.remove('is-on');
    scrim.style.opacity = '';
    if (reduceMotion.matches) { scrim.hidden = true; return; }
    setTimeout(() => { if (!previewId) scrim.hidden = true; }, 420);
  }
  const NOW_TTL = 30_000;
  const nowCache = new Map<string, { at: number; data: WorldNow }>();
  const signedIn = () => document.documentElement.classList.contains('is-signed-in');
  const wantsNow = (l?: Listing) => signedIn() && (!l || (l.kind === 'musician' && !l.isSample));
  /** Presence, public Demos and services for one member. Kept 30 seconds at most, so activity is never stale. */
  function loadNow(id: string): Promise<WorldNow | null> {
    const c = nowCache.get(id);
    if (c && Date.now() - c.at < NOW_TTL) return Promise.resolve(c.data);
    return fetch(`/api/world/${encodeURIComponent(id)}/now`, { credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(8000) })
      .then((r) => (r.ok ? (r.json() as Promise<WorldNow>) : null))
      .then((d) => { if (d) nowCache.set(id, { at: Date.now(), data: d }); return d; })
      .catch(() => null);
  }
  /** Fill the card's living slots. Drawn in place when known at render time; otherwise they grow in gently. */
  function fillNow(root: HTMLElement, n: WorldNow, grow: boolean) {
    const parts = nowParts(n);
    for (const [sel, html] of [['[data-pv-now]', parts.now], ['[data-pv-demos]', parts.demos], ['[data-pv-svc]', parts.svc]] as const) {
      const slot = root.querySelector<HTMLElement>(sel);
      if (!slot || !html) continue;
      slot.innerHTML = html; slot.hidden = false;
      if (grow && !reduceMotion.matches) slot.classList.add('is-growing');
    }
  }
  type PvData = { listing: Listing; detail: ProfileDetail };
  const PV_TTL = 5 * 60_000;
  const pvCache = new Map<string, { at: number; data: PvData }>();
  const pvInflight = new Map<string, Promise<PvData | 404>>();
  /** One request per profile at a time (a press, a hover and an open share it), given up after 12 seconds. */
  function loadPreview(id: string): Promise<PvData | 404> {
    const going = pvInflight.get(id);
    if (going) return going;
    const ctl = new AbortController();
    const stop = setTimeout(() => ctl.abort(), 12_000);
    const p = fetch(`/api/world/${encodeURIComponent(id)}`, { signal: ctl.signal }).then(async (r) => {
      if (r.status === 404) return 404 as const;
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const data = (await r.json()) as PvData;
      pvCache.set(id, { at: Date.now(), data });
      return data;
    }).finally(() => { clearTimeout(stop); pvInflight.delete(id); });
    pvInflight.set(id, p);
    return p;
  }
  /** Start loading a profile the moment a finger or pointer lands on its card, before the tap completes. */
  function warmPreview(id: string) {
    const c = pvCache.get(id);
    if (c && Date.now() - c.at < PV_TTL) return;
    loadPreview(id).catch(() => {});
  }
  /** The same picture, kept: the photo on screen is moved into the new card instead of being decoded again (no flash). */
  function keepPicture(from: Element | null, to: Element | null) {
    if (!from || !to) return;
    const a = from.querySelector('img')?.getAttribute('src') ?? null, b = to.querySelector('img')?.getAttribute('src') ?? null;
    if (a !== b) return;
    for (const { name, value } of [...to.attributes]) from.setAttribute(name, value);
    const alt = to.querySelector('img')?.getAttribute('alt');
    if (alt != null) from.querySelector('img')?.setAttribute('alt', alt);
    to.replaceWith(from);
  }
  // Desktop: the card is an overview that fits its height without scrolling inside itself. Measured, not guessed: after
  // anything changes the card's size or the window's, the least important parts step aside one at a time (pv--fit1..4,
  // world.css: the Demo, Services, the third work, then a smaller picture) until it fits. Phones keep everything in the sheet, which scrolls.
  const desk = matchMedia('(min-width: 961px)');
  const FIT_STEPS = 4;
  function fitPreview() {
    const pv = pvBody.firstElementChild as HTMLElement | null;
    if (!pv) return;
    for (let i = 1; i <= FIT_STEPS; i++) pv.classList.remove(`pv--fit${i}`);
    if (desk.matches && !pv.classList.contains('pv--loading')) {
      for (let i = 1; i <= FIT_STEPS && pvBody.scrollHeight > pvBody.clientHeight + 1; i++) pv.classList.add(`pv--fit${i}`);
    }
  }
  // Measured in the next frame, never inside the observer's own callback (that would change what it is observing).
  let fitFrame = 0;
  const fitSoon = () => { if (!fitFrame) fitFrame = requestAnimationFrame(() => { fitFrame = 0; fitPreview(); }); };
  const fitWatch = typeof ResizeObserver === 'function' ? new ResizeObserver(fitSoon) : null;
  fitWatch?.observe(pvBody);
  function showPreview(id: string, d: PvData, token: number, fade: boolean, nowP: Promise<WorldNow | null> | null = null) {
    const keep = pvBody.scrollTop;
    const tpl = document.createElement('template');
    tpl.innerHTML = previewHtml(d.listing, d.detail);
    const next = tpl.content.firstElementChild as HTMLElement | null;
    if (next) {
      void fillClocks(next);
      keepPicture(pvBody.querySelector('.pv__hero'), next.querySelector('.pv__hero'));
      keepPicture(pvBody.querySelector('.pv__wash'), next.querySelector('.pv__wash'));
      // Known now (cached, or it landed with the profile): drawn before the card is shown, so nothing grows in.
      const known = nowCache.get(id);
      if (nowP && known && Date.now() - known.at < NOW_TTL) fillNow(next, known.data, false);
      else if (nowP) nowP.then((n) => { if (n && token === pvToken && pvBody.contains(next)) fillNow(next, n, true); });
      pvBody.replaceChildren(next);
    } else pvBody.innerHTML = '';
    const card = pvBody.firstElementChild as HTMLElement | null;
    if (card) { fitWatch?.observe(card); fitPreview(); }
    if (fade && card) card.classList.add('pv--in');
    pvBody.scrollTop = fade ? keep : 0;
    if (!fade) pvBody.focus({ preventScroll: true });
    pvListing = d.listing;
    $('[data-preview-label]').textContent = d.listing.name;
    // Signed-in visitors see what they share with this member. A separate, private request: the profile itself stays cacheable.
    const slot = pvBody.querySelector<HTMLElement>('[data-pv-overlap]');
    if (slot && document.documentElement.classList.contains('is-signed-in')) {
      fetch(`/api/world/${encodeURIComponent(id)}/overlap`).then((x) => (x.ok ? x.json() : null)).then((o: OverlapView | null) => {
        if (!o || token !== pvToken) return;
        // Already connected: the card stops offering Connect; the button says so and opens their profile, where Message lives.
        const cta = pvBody.querySelector<HTMLAnchorElement>('a.pv__btn:not(.pv__btn--quiet)');
        if (o.connected && cta && /[?&]connect=1/.test(cta.href)) { cta.textContent = 'Connected'; cta.href = cta.href.replace(/[?&]connect=1/, ''); }
        const html = overlapHtml(o);
        if (html) { slot.innerHTML = html; slot.hidden = false; slot.classList.add('is-in'); }
      }).catch(() => {});
    }
  }
  function closePreview(fromHistory = false) {
    if (!previewId) return;
    const id = previewId;
    previewId = null; pvToken++;
    pauseAll();
    // Close from wherever the sheet is (a drag may have moved it): the transition carries on from that point.
    pv.style.transition = '';
    pv.style.transform = '';
    pv.classList.remove('is-open', 'is-settled', 'is-lifted');
    hideScrim();
    panel.removeAttribute('inert'); host.removeAttribute('inert');
    // Hidden only once the motion has finished (it used to be cut at 260ms, before the 360ms slide ended).
    if (reduceMotion.matches) onPvClosed();
    else { pv.addEventListener('transitionend', onPvClosed); clearTimeout(pvHide); pvHide = setTimeout(onPvClosed, 700); }
    if (!fromHistory && pushed) { pushed = false; history.back(); } else pushed = false;
    writeUrl();
    // Back to exactly where you were: same results, same scroll, focus on the card you opened.
    const card = cardOf(id);
    const back = card?.querySelector<HTMLElement>('.wc__hit') ?? returnFocus;
    back?.focus({ preventScroll: true });
  }
  pv.addEventListener('click', (e) => {
    const t = e.target as Element;
    if (t.closest('[data-preview-close]')) closePreview();
    if (t.closest('[data-preview-retry]') && previewId) openPreview(previewId, false);
    const g = t.closest<HTMLElement>('[data-g]');
    if (g) { const strip = g.closest('[data-gallery]')!.querySelector<HTMLElement>('.pg__strip')!; strip.scrollBy({ left: Number(g.dataset.g) * strip.clientWidth * 0.85, behavior: glide() }); }
  });
  scrim.addEventListener('click', () => closePreview());
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && previewId && !(e.target as Element)?.closest?.('[data-search]')) closePreview(); });
  addEventListener('popstate', () => { if (previewId) closePreview(true); });
  // Keep keyboard focus inside the drawer or sheet while it covers the page.
  pv.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab' || !asModal()) return;
    const els = [...pv.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), [tabindex="0"]')].filter((x) => x.offsetParent);
    if (!els.length) return;
    const first = els[0]!, last = els[els.length - 1]!;
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
  // Swipe the phone sheet down to close it. The sheet follows the finger 1:1 (transform only, no layout), the scrim
  // fades with it, and letting go either closes it (pulled past a quarter, or flicked) or springs it back.
  // It only takes the gesture while the profile is scrolled to the top (or on the handle bar), so scrolling the
  // profile never fights the sheet, and the page's own rubber-band is held off while dragging.
  let sw: { x0: number; y0: number; y: number; t: number; v: number; h: number; on: boolean; free: boolean } | null = null;
  pv.addEventListener('touchstart', (e) => {
    if (pv.dataset.pv !== 'sheet' || e.touches.length !== 1 || !previewId) { sw = null; return; }
    const bar = !!(e.target as Element).closest('.pvw__bar');
    if (!bar && pvBody.scrollTop > 0) { sw = null; return; }
    const y = e.touches[0]!.clientY;
    // `free`: nothing under the finger scrolls, so an upward pull is the sheet's too (it stretches and springs back).
    sw = { x0: e.touches[0]!.clientX, y0: y, y, t: e.timeStamp, v: 0, h: pv.offsetHeight, on: false, free: bar || pvBody.scrollHeight <= pvBody.clientHeight + 1 };
  }, { passive: true });
  pv.addEventListener('touchmove', (e) => {
    if (!sw) return;
    const y = e.touches[0]!.clientY, dy = y - sw.y0;
    if (!sw.on) {
      if (dy < -4 && !sw.free) { sw = null; return; } // scrolling up into the profile: leave it to the scroller
      const dx = Math.abs(e.touches[0]!.clientX - sw.x0);
      if (Math.max(dx, Math.abs(dy)) < 8) return;
      if (dx > Math.abs(dy)) { sw = null; return; } // sideways: a row's own swipe
      if (!sw.free && pvBody.scrollTop > 0) { sw = null; return; }
      sw.on = true; pv.classList.add('is-lifted'); pv.style.transition = 'none'; scrim.style.transition = 'none';
    }
    e.preventDefault();
    const d = dy < 0 ? stretch(dy, SHEET_LIMIT) : dy;
    sw.v = (y - sw.y) / Math.max(1, e.timeStamp - sw.t); sw.y = y; sw.t = e.timeStamp;
    pv.style.transform = `translate3d(0, ${d}px, 0)`;
    scrim.style.opacity = String(Math.min(1, Math.max(0, 1 - d / sw.h)));
  }, { passive: false });
  const swEnd = () => {
    if (!sw) return;
    const g = sw; sw = null;
    if (!g.on) return;
    scrim.style.transition = '';
    const d = Math.max(0, g.y - g.y0);
    if (d > g.h * 0.25 || (d > 16 && g.v > 0.6)) closePreview();
    else { pv.style.transition = ''; pv.style.transform = ''; scrim.style.opacity = ''; setTimeout(() => { if (!sw?.on) pv.classList.remove('is-lifted'); }, 500); }
  };
  pv.addEventListener('touchend', swEnd);
  pv.addEventListener('touchcancel', swEnd);

  // ---------- Mobile bottom sheet (Map view): drag between peek, half and full ----------
  const toggle = $<HTMLButtonElement>('[data-sheet-toggle]');
  let sheet: Sheet = 'peek';
  const peekPx = () => parseFloat(getComputedStyle(root).getPropertyValue('--peek')) || 136;
  const sheetY = (st: Sheet) => {
    const h = panel.offsetHeight;
    return st === 'full' ? 0 : st === 'half' ? Math.round(h * 0.45) : h - peekPx();
  };
  const sheetActive = () => mobile.matches && view === 'map';
  function setSheet(st: Sheet | boolean) {
    if (typeof st === 'boolean') st = st ? 'half' : 'peek';
    sheet = st;
    panel.dataset.sheet = st;
    root.dataset.sheet = st;
    panel.classList.toggle('is-open', st !== 'peek');
    toggle.setAttribute('aria-expanded', String(st !== 'peek'));
    // The position is written as the panel's own transform, not as an inherited custom property: changing a
    // custom property restyles every card inside the panel on each frame of a drag.
    if (sheetActive() && !root.classList.contains('is-nomap')) panel.style.transform = `translate3d(0, ${sheetY(st)}px, 0)`;
    else panel.style.transform = '';
    if (st !== 'full') panel.scrollTop = 0;
  }
  toggle.addEventListener('click', (e) => {
    if (dragMoved) { e.preventDefault(); return; }
    setSheet(sheet === 'peek' ? 'half' : sheet === 'half' ? 'full' : 'peek');
  });
  // Drag the sheet by its grip, or from anywhere on it while it isn't fully open (like a maps app).
  let dragStart = -1, dragBase = 0, dragMoved = false, lastY = 0, lastT = 0, vel = 0, dragY = 0, dragMax = 0;
  panel.addEventListener('pointerdown', (e) => {
    if (!sheetActive() || e.button > 0) return;
    if (sheet === 'full' && !toggle.contains(e.target as Node)) return;
    dragStart = e.clientY; dragBase = sheetY(sheet); dragY = dragBase; dragMax = panel.offsetHeight - peekPx(); dragMoved = false; lastY = e.clientY; lastT = e.timeStamp; vel = 0;
  });
  window.addEventListener('pointermove', (e) => {
    if (dragStart < 0) return;
    const dy = e.clientY - dragStart;
    if (!dragMoved && Math.abs(dy) < 6) return;
    if (!dragMoved) { dragMoved = true; panel.classList.add('is-dragging'); (document.activeElement as HTMLElement | null)?.blur?.(); }
    // Heights are read once when the drag starts; every move is a transform write only.
    // Past either end it gives a little and comes back (rubber.ts); where it settles is decided by the clamped position.
    const want = dragBase + dy, y = Math.max(0, Math.min(dragMax, want));
    dragY = y;
    panel.style.transform = `translate3d(0, ${y + stretch(want - y, want < 0 ? SHEET_LIMIT : 40)}px, 0)`;
    vel = (e.clientY - lastY) / Math.max(1, e.timeStamp - lastT); lastY = e.clientY; lastT = e.timeStamp;
  });
  const endDrag = () => {
    if (dragStart < 0) return;
    dragStart = -1;
    if (!dragMoved) return;
    panel.classList.remove('is-dragging');
    const y = dragY;
    const order: Sheet[] = ['full', 'half', 'peek'];
    let next = order.reduce((a, b) => (Math.abs(sheetY(b) - y) < Math.abs(sheetY(a) - y) ? b : a));
    if (Math.abs(vel) > 0.5) { // a flick moves one step in its direction
      const i = order.indexOf(sheet);
      next = order[Math.max(0, Math.min(2, i + (vel > 0 ? 1 : -1)))]!;
    }
    setSheet(next);
    setTimeout(() => (dragMoved = false), 0);
  };
  // A drag that ends over a card must not also select it.
  panel.addEventListener('click', (e) => { if (dragMoved) { e.stopPropagation(); e.preventDefault(); } }, true);
  window.addEventListener('pointerup', endDrag);
  window.addEventListener('pointercancel', endDrag);
  // Scrolling the results from half height opens the sheet fully, so the list is never cut off.
  panel.addEventListener('wheel', (e) => { if (sheetActive() && sheet !== 'full' && e.deltaY > 0) setSheet('full'); }, { passive: true });
  let touchY = 0;
  panel.addEventListener('touchmove', (e) => {
    if (sheetActive() && sheet === 'full' && panel.scrollTop <= 0 && (e.touches[0]?.clientY ?? 0) - touchY > 60) setSheet('half');
  }, { passive: true });
  panel.addEventListener('touchstart', (e) => { touchY = e.touches[0]?.clientY ?? 0; }, { passive: true });
  mobile.addEventListener('change', () => { setView(readPref()[device()] ?? view, false); setSheet(sheet); if (previewId) placePreview(); });
  // Mobile Safari fires resize as its toolbars show and hide while scrolling. Re-place the sheet once per frame at
  // most, only when the panel's height really changed, and never in the middle of a drag.
  let rzFrame = 0, rzH = 0;
  addEventListener('resize', () => {
    if (rzFrame || !sheetActive()) return;
    rzFrame = requestAnimationFrame(() => {
      rzFrame = 0;
      const h = panel.offsetHeight;
      if (h === rzH || dragStart >= 0) return;
      rzH = h;
      const keep = panel.scrollTop;
      setSheet(sheet);
      if (sheet === 'full') panel.scrollTop = keep;
    });
  });

  // ---------- Phones: Map / List pill ----------
  const modeBtn = $<HTMLButtonElement>('[data-mode]');
  const LIST_ICON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/></svg>';
  const MAP_ICON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14"/></svg>';
  function syncMode() {
    const isList = view === 'list';
    modeBtn.innerHTML = isList ? `${MAP_ICON}<span>Map</span>` : `${LIST_ICON}<span>List</span>`;
    modeBtn.setAttribute('aria-label', isList ? 'Show the map' : 'Show the list');
    modeBtn.hidden = !mobile.matches || mapFailed;
  }
  modeBtn.addEventListener('click', () => setView(view === 'list' ? 'map' : 'list'));

  /** Real counts for what's showing: each professional once (however many specialties), places counted apart. */
  function tally(ls: Listing[]) {
    const n = { musician: 0, studio: 0, organization: 0 };
    for (const l of ls) n[l.kind]++;
    const plural = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
    return [n.musician && plural(n.musician, 'professional', 'professionals'), n.studio && plural(n.studio, 'studio', 'studios'),
      n.organization && plural(n.organization, 'group', 'groups')].filter(Boolean).join(' · ');
  }

  // ---------- The entrance question ----------
  const whereEl = $('[data-where]');
  const whereNote = $('[data-where-note]');
  const whereForm = $<HTMLFormElement>('[data-where-form]');
  const whereQ = $<HTMLInputElement>('[data-where-q]');
  const whereList = $<HTMLUListElement>('[data-where-list]');
  const whereCityBtn = $<HTMLButtonElement>('[data-where-city]');
  const whereBtns = () => root.querySelectorAll<HTMLButtonElement>('[data-where-opts] button');
  const whereLabel = () => { $('[data-where-label]').textContent = from?.mode === 'city' ? from.name : 'Worldwide'; renderChips(); };
  whereLabel();

  function showWhere() {
    root.dataset.entry = 'ask';
    whereEl.hidden = false;
    whereNote.textContent = '';
    whereForm.hidden = true; whereCityBtn.setAttribute('aria-expanded', 'false');
    whereQ.value = ''; cityOpts = []; cityAt = -1; whereList.hidden = true; whereList.innerHTML = '';
    whereBtns().forEach((b) => (b.disabled = false));
    if (!reduceMotion.matches) { whereEl.classList.remove('is-in'); void whereEl.offsetWidth; }
    whereEl.classList.add('is-in');
    if (mobile.matches) setSheet('peek');
    requestAnimationFrame(() => $<HTMLElement>('#wx-title').focus({ preventScroll: true }));
  }
  /** An answer: remember it (a city name or "worldwide", nothing else), then open World there. */
  function answer(next: From, p?: { name: string; lat: number; lng: number }) {
    if (p) rememberTown(p);
    from = next; saveFrom(next); whereLabel();
    whereEl.classList.remove('is-in');
    setTimeout(() => { whereEl.hidden = true; }, reduceMotion.matches ? 0 : 380);
    // A city: the directory and controls stay hidden until the camera has settled on it (see goPlace).
    if (next.mode === 'city' && p && map) root.dataset.entry = 'arrive'; else delete root.dataset.entry;
    if (next.mode === 'city' && p) { map?.release(false); preparing().then(() => goPlace(p)); }
    else { map?.release(true); if (place) { clearPlace(); changed(); } }
    requestAnimationFrame(() => map?.resize());
  }
  /** "Preparing your world": a moment on the chosen answer before the zoom into the city begins. */
  function preparing(): Promise<void> {
    if (reduceMotion.matches) return Promise.resolve();
    const el = document.createElement('p');
    el.className = 'opus-prep'; el.setAttribute('role', 'status'); el.textContent = 'Preparing your world';
    document.body.append(el);
    requestAnimationFrame(() => el.classList.add('is-in'));
    return new Promise((res) => setTimeout(() => {
      el.classList.add('is-out'); setTimeout(() => el.remove(), 600); res();
    }, 1100));
  }
  /**
   * New territory: a signed-in member shared their location and the nearest Opus city isn't their home city.
   * Only the city is used, and nothing is saved unless they press a button. Copy is working copy.
   */
  async function newTerritory(c: { name: string; region?: string; country: string }) {
    const id = metroId(c);
    type Travel = { signedIn: boolean; home?: { id: string; name: string | null } | null; away?: { id: string } | null; cities?: string[] };
    let t: Travel;
    try { t = await (await fetch('/api/travel', { credentials: 'same-origin' })).json(); } catch { return; }
    if (!t.signedIn || !t.home) return;
    const backHome = t.home.id === id;
    if (backHome ? !t.away : t.away?.id === id) return; // nothing new to say
    document.querySelector('.terr')?.remove();
    const el = document.createElement('aside');
    el.className = 'terr'; el.setAttribute('role', 'status');
    const post = (body: object) => fetch('/api/travel', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.ok);
    const close = () => { el.classList.remove('is-in'); setTimeout(() => el.remove(), 400); };
    const done = (text: string) => { el.querySelector('.terr__row')!.remove(); el.querySelector('p')!.textContent = text; setTimeout(close, 3200); };
    el.innerHTML = backHome
      ? `<small>Welcome home</small><b>Back in ${esc(c.name)}.</b><p>Your page still says you’re away.</p><div class="terr__row"><button type="button" class="btn-app" data-t="home">I’m home</button><button type="button" class="btn-app btn-app--ghost" data-t="x">Not now</button></div>`
      : `<small>New territory</small><b>You’re in ${esc(c.name)}.</b><p>Away from ${esc(t.home.name ?? 'home')}. See who’s making music here and connect.</p><div class="terr__row"><button type="button" class="btn-app" data-t="here">I’m here now</button>${t.cities?.includes(id) ? '' : '<button type="button" class="btn-app btn-app--ghost" data-t="add">Add to my cities</button>'}<button type="button" class="btn-app btn-app--ghost" data-t="x">Not now</button></div>`;
    el.addEventListener('click', async (e) => {
      const act = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-t]')?.dataset.t;
      if (!act) return;
      if (act === 'x') return close();
      el.querySelectorAll('button').forEach((b) => (b.disabled = true));
      const ok = await post(act === 'home' ? { action: 'home' } : { action: act, city: id });
      if (!ok) return done('That didn’t save. You can set it in Customize page.');
      done(act === 'here' ? `Your page now says “In ${c.name} now”.` : act === 'add' ? `${c.name} is in your territory.` : 'Welcome back. Your page shows you at home.');
    });
    document.body.append(el);
    // After the camera has settled on the city.
    setTimeout(() => el.classList.add('is-in'), reduceMotion.matches ? 0 : 2600);
  }
  $('[data-where-open]').addEventListener('click', showWhere);
  $('[data-where-world]').addEventListener('click', () => answer({ mode: 'world' }));
  $('[data-where-me]').addEventListener('click', () => {
    if (!('geolocation' in navigator)) { whereNote.textContent = 'Location isn’t available in this browser. Enter a city or explore worldwide.'; return; }
    whereNote.textContent = 'Finding where you are…';
    whereBtns().forEach((b) => (b.disabled = true));
    // Asked only now, after the tap. The position stays in this page: only the nearest city is kept.
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const near = nearestCity(CITIES, { lat: pos.coords.latitude, lng: pos.coords.longitude });
        if (near && near.km < 1500) { answer({ mode: 'city', name: near.city.name }, near.city); newTerritory(near.city); }
        else { whereBtns().forEach((b) => (b.disabled = false)); whereNote.textContent = 'There’s no Opus city near you yet. Enter a city or explore worldwide.'; }
      },
      () => { whereBtns().forEach((b) => (b.disabled = false)); whereNote.textContent = 'Location is off. Enter a city or explore worldwide.'; },
      { enableHighAccuracy: false, timeout: 12000, maximumAge: 10 * 60 * 1000 },
    );
  });

  // Enter a city: cities and regions from the gazetteer plus every place Opus members are in.
  /** metro: a suburb or neighbouring city belongs to a metro area, and World opens that area (Hoover → Birmingham). */
  type CityOpt = { name: string; sub: string; lat: number; lng: number; metro?: { name: string; lat: number; lng: number } };
  function cityOptions(text: string): CityOpt[] {
    const t = norm(text);
    if (!t) return [];
    const seen = new Set<string>();
    const out: CityOpt[] = [];
    const add = (o: CityOpt, hay: string[]) => {
      if (seen.has(o.name) || !hay.some((h) => norm(h).startsWith(t) || norm(h).includes(` ${t}`))) return;
      seen.add(o.name); out.push(o);
    };
    for (const c of CITIES) add({ name: c.name, sub: [c.region, c.countryName].filter(Boolean).join(', '), lat: c.lat, lng: c.lng }, [c.name, c.region ?? '', c.countryName, ...(c.aliases ?? [])]);
    for (const p of AREAS) {
      if (p.kind !== 'locality') continue;
      const m = AREA_BY_ID.get(p.metroId);
      if (!m) continue;
      add({ name: p.name, sub: `${m.name} area${m.region ? `, ${m.region}` : ''}`, lat: p.lat, lng: p.lng, metro: { name: m.name, lat: m.lat, lng: m.lng } }, [p.name]);
    }
    for (const p of PLACES) add({ name: p.name, sub: '', lat: p.lat, lng: p.lng }, [p.name]);
    return out.slice(0, 6);
  }
  let cityOpts: CityOpt[] = [];
  let cityAt = -1;
  function drawCities() {
    whereList.innerHTML = cityOpts.map((o, i) => `<li role="option" id="wx-o${i}" data-i="${i}" aria-selected="${i === cityAt}"><b>${esc(o.name)}</b>${o.sub ? `<span>${esc(o.sub)}</span>` : ''}</li>`).join('')
      || (whereQ.value.trim() ? '<li class="wx__none" role="presentation">No match yet. Try a nearby city, or explore worldwide.</li>' : '');
    const open = !!whereList.innerHTML;
    whereList.hidden = !open; whereQ.setAttribute('aria-expanded', String(open && cityOpts.length > 0));
    if (cityAt >= 0) whereQ.setAttribute('aria-activedescendant', `wx-o${cityAt}`); else whereQ.removeAttribute('aria-activedescendant');
  }
  whereCityBtn.addEventListener('click', () => {
    const open = whereForm.hidden;
    whereForm.hidden = !open; whereCityBtn.setAttribute('aria-expanded', String(open));
    if (open) whereQ.focus();
  });
  whereQ.addEventListener('input', async () => {
    const v = whereQ.value.trim();
    // A US ZIP code: its approximate centre, then the nearest Opus city (looked up in the browser).
    if (/^\d{1,5}$/.test(v)) {
      cityOpts = []; cityAt = -1;
      if (v.length < 5) { whereList.hidden = true; whereList.innerHTML = ''; return; }
      const pt = await zipPoint(v).catch(() => null);
      if (whereQ.value.trim() !== v) return; // typed on meanwhile
      const town = pt ? await geoPoint(pt).catch(() => null) : null;
      const near = pt && !town ? nearestCity(CITIES, pt) : undefined;
      if (whereQ.value.trim() !== v) return;
      if (town) cityOpts = [{ name: town.label, sub: `ZIP ${v}`, lat: town.lat, lng: town.lng }];
      else if (near && near.km < 1500) cityOpts = [{ name: near.city.name, sub: `Nearest Opus city to ${v}`, lat: near.city.lat, lng: near.city.lng }];
      cityAt = cityOpts.length ? 0 : -1;
      whereList.innerHTML = cityOpts.length ? '' : `<li class="wx__none" role="presentation">${pt ? 'There’s no Opus city near that ZIP code yet.' : 'We don’t know that ZIP code. Try your city.'}</li>`;
      if (cityOpts.length) drawCities(); else { whereList.hidden = false; whereQ.setAttribute('aria-expanded', 'false'); }
      return;
    }
    cityOpts = cityOptions(whereQ.value); cityAt = cityOpts.length ? 0 : -1; drawCities();
    // Any other town in the world, from the bundled list.
    const towns = await geoTowns(v, 6).catch(() => []);
    if (whereQ.value.trim() !== v || !towns.length) return;
    const have = new Set(cityOpts.map((o) => norm(o.name)));
    cityOpts = [...cityOpts, ...towns.filter((t) => !have.has(norm(t.name))).map((t) => ({ name: t.name, sub: townDetail(t), lat: t.lat, lng: t.lng }))].slice(0, 6);
    if (cityAt < 0 && cityOpts.length) cityAt = 0;
    drawCities();
  });
  whereQ.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!cityOpts.length) return;
      cityAt = (cityAt + (e.key === 'ArrowDown' ? 1 : -1) + cityOpts.length) % cityOpts.length; drawCities();
    } else if (e.key === 'Escape') { whereList.hidden = true; }
  });
  const pickCity = (o?: CityOpt) => { if (o) answer({ mode: 'city', name: o.metro?.name ?? o.name }, o.metro ?? o); };
  whereForm.addEventListener('submit', (e) => { e.preventDefault(); pickCity(cityOpts[Math.max(0, cityAt)]); });
  whereList.addEventListener('pointerdown', (e) => e.preventDefault());
  whereList.addEventListener('click', (e) => { const li = (e.target as Element).closest<HTMLElement>('[data-i]'); if (li) pickCity(cityOpts[Number(li.dataset.i)]); });

  /**
   * How much of the map the directory covers, so the camera centres things in the part you can actually see:
   * the floating card in desktop Map view, the bottom sheet on phones (at the height it is opening to).
   * Read from layout (offsets), not from getBoundingClientRect: during the entrance the directory is still
   * translated off-screen, and framing against that position left the city behind the card once it slid in.
   */
  function mapInset() {
    if (sheetActive()) {
      const y = sheet === 'full' ? sheetY('peek') : sheetY(sheet);
      return { left: 0, bottom: Math.max(0, host.offsetHeight - (panel.offsetTop + y)) };
    }
    if (view !== 'map') return { left: 0, bottom: 0 };
    return { left: Math.max(0, Math.round(panel.offsetLeft + panel.offsetWidth - host.offsetLeft)), bottom: 0 };
  }
  async function settleHandoff(m: WorldMapApi) {
    const img = document.querySelector<HTMLImageElement>('[data-handoff]');
    await Promise.race([m.ready(), new Promise((r) => setTimeout(r, 6000))]);
    img?.classList.add('is-gone');
    setTimeout(() => img?.remove(), 900);
  }
  /** The directory and controls slide in as the camera starts down into the city the visitor chose. */
  function revealAfterArrival() { if (root.dataset.entry === 'arrive') delete root.dataset.entry; }
  // ---------- Map: mounted only when a view shows it ----------
  const hasWebGL = () => { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; } };
  function noMap() {
    mapFailed = true;
    $('[data-map-loading]').hidden = true; $('[data-map-fallback]').hidden = false;
    root.classList.add('is-nomap'); syncMode(); render();
  }
  let booting: Promise<void> | null = null;
  function boot(): Promise<void> {
    if (map || mapFailed || !loaded) return Promise.resolve();
    if (booting) return booting;
    if (!hasWebGL()) { noMap(); return Promise.resolve(); }
    $('[data-map-loading]').hidden = false;
    booting = (async () => {
      try {
        const { mountWorldMap } = await import('@/scripts/world-map');
        if (view === 'list') return; // switched away while loading
        // A city in the URL (from the homepage globe, a link or a search): World opens over it at the same
        // framing the homepage globe stops at, then flies down into the city. Every way in looks the same.
        const qc0 = params.get('city');
        let arrive = false;
        if (qc0 && (!place || norm(place.name) === norm(qc0))) {
          const p = cityAsked(params, PLACES);
          if (p) { place = { name: p.name, lat: p.lat, lng: p.lng }; camera = { center: [p.lng, p.lat], zoom: 2.9 }; arrive = true; params.delete('city'); syncControls(); renderChips(); }
        }
        // Back from a profile: open exactly where the member left the map, with no flight in.
        if (restore?.camera) { camera = restore.camera; arrive = false; flyOnBoot = false; }
        // From the homepage: open at exactly the view its camera stopped at, then move on from there.
        // This replaces any camera set while loading, so a city chosen meanwhile must still be flown to (flyOnBoot).
        const hand = handoff ? cameraFor(handoff, host, sheetActive() ? peekPx() : 0) : null;
        if (hand) { if (place && !arrive) flyOnBoot = true; camera = hand.camera; }
        const m = await mountWorldMap(host, matching(), {
          onSelect: (id) => select(id, 'map'),
          onMove: () => { if (inView) render(false); },
          onGroup: () => {
            // A grouped marker shows the members in that area: open the list in Map view or the sheet on phones.
            if (view === 'map' && !mobile.matches) { root.setAttribute('data-results-open', ''); }
            if (sheetActive()) setSheet('half');
          },
        }, { padBottom: sheetActive() ? peekPx() : 0, inset: mapInset, camera, pad: hand?.pad, landmark: { onToggle: (on) => { landmarkOpen = on; root.toggleAttribute('data-landmark', on); if (on && previewId) closePreview(); } } });
        if ((view as View) === 'list') { m.destroy(); return; } // switched to List while the map loaded
        map = m;
        root.classList.add('is-ready');
        $('[data-map-loading]').hidden = true;
        if (place) map.setPlace(place);
        placeCityCard(); map.setCityPins(cityPinRows);
        if (active) map.setActive(active);
        if (restore?.landmark) { const m0 = map; requestAnimationFrame(() => m0.landmark.open()); }
        map.setParties(partyPins);
        cityLive();
        map.setTerritory(territory);
        render(false);
        // If the visitor already answered while the map loaded, don't make them wait for the handoff frame to fade.
        if (hand) { if (flyOnBoot) void settleHandoff(m); else await settleHandoff(m); }
        // "Preparing your world" stays a moment on the arrived view, then gives way as the zoom into the city begins.
        const prep = document.querySelector<HTMLElement>('[data-prep]');
        if (prep) {
          if (arrive && !reduceMotion.matches) await new Promise((r) => setTimeout(r, 650));
          prep.classList.add('is-out');
          setTimeout(() => prep.remove(), 600);
        }
        if (arrive && place) { inView = true; if (hand || entering) root.dataset.entry = 'arrive'; if (hand) m.release(false); flyTo(place); revealAfterArrival(); changed(); if (askedView !== 'map' && mobile.matches && view === 'map') setSheet('half'); }
        else if (place && (flyOnBoot || !camera)) {
          // The visitor answered "Where are you connecting from?" while the map was still loading.
          flyOnBoot = false;
          if (hand && root.dataset.entry !== 'ask') m.release(false);
          flyTo(place); revealAfterArrival();
        } else revealAfterArrival();
      } catch (err) {
        console.error('Map failed to load', err);
        noMap();
      } finally { booting = null; }
    })();
    return booting;
  }
  // Left without a reload (src/scripts/soft-nav.ts): the map and its drawing context are given back.
  addEventListener('opus:going', () => { if (map) camera = map.getCamera(); /* where Back returns to */ try { map?.destroy(); } catch { /* already gone */ } map = null; }, { once: true });
  /** List view: remember the camera, then free the map entirely. */
  function suspendMap() {
    if (!map) return;
    camera = map.getCamera();
    map.destroy(); map = null; landmarkOpen = false; root.removeAttribute('data-landmark');
    root.classList.remove('is-ready');
  }

  // ---------- Data: real published members from the directory API ----------
  async function load() {
    try {
      // Someone who just went live sees themselves straight away (the shared list is cached for a few seconds).
      let fresh = '';
      try { const at = Number(sessionStorage.getItem('opus.world.fresh')); if (at && Date.now() - at < 10 * 60_000) fresh = `?fresh=${at}`; } catch { /* cached list */ }
      const r = await fetch(`/api/world${fresh}`);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const d = (await r.json()) as { listings: Listing[]; stats: WorldStats; includesSample: boolean };
      ALL = d.listings;
      PLACES = placeIndex(ALL);
      byId = new Map(ALL.map((l) => [l.id, l]));
      const s = d.stats;
      const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
      const parts = [
        s.musicians && plural(s.musicians, 'professional', 'professionals'), s.studios && plural(s.studios, 'studio', 'studios'),
        s.organizations && plural(s.organizations, 'group', 'groups'), s.countries && plural(s.countries, 'country', 'countries'),
      ].filter(Boolean);
      $('[data-stats-line]').textContent = parts.join(' · ');
      $('[data-stats]').hidden = ALL.length === 0;
      $('[data-sample-note]').hidden = !d.includesSample;
      loadError = false;
      if (SCORE_ENABLED) void loadTerritory();
    } catch (err) {
      console.error('Could not load World', err);
      loadError = true;
    }
    loaded = true;
    // A city in the URL works in every view, including List (no map).
    // The panel takes the city at once in every view, so the first thing drawn is the city itself, not the worldwide
    // list that the city would replace a moment later when the map arrives (Bogo's desktop review 2026-12-13: the
    // panel jumped from "People 67" to the city's shelves). Split keeps ?city for the map, which flies in on boot.
    const qc = params.get('city');
    if (qc && !place) {
      const p = cityAsked(params, PLACES);
      if (p) {
        place = { name: p.name, lat: p.lat, lng: p.lng };
        if (view === 'list') { camera = restore?.camera ?? { center: [p.lng, p.lat], zoom: 10.2 }; params.delete('city'); }
      }
    }
    syncControls(); renderChips();
    render();
    restoreScroll();
    renderMyCities();
    // Everything that arrives on its own (New in <city>, People to meet, the Live bar, My Cities) waits for this, so
    // each block appears once, in its final place, instead of above the results and then below the city.
    root.dataset.loaded = '';
    const p0 = params.get('p');
    if (p0 && byId.has(p0)) { params.delete('p'); select(p0, 'search'); }
  }

  // ---------- Live: listening parties happening now or soon (real parties only; nothing shows when there are none) ----------
  interface PartyItem { id: string; href: string; title: string; host: string; cover: string | null; live: boolean; soon: boolean; label: string; city: string | null; lat: number | null; lng: number | null; listening?: number }
  let partyPins: PartyPin[] = [];
  // Live sessions: LivePop.astro keeps the count per city and hands it over; a pin opens that city's list there.
  window.addEventListener('opus:live', (e) => { livePins = (e as CustomEvent<LivePin[]>).detail ?? []; cityLive(); });
  window.dispatchEvent(new Event('opus:live-ask'));
  async function loadParties() {
    let list: PartyItem[] = [];
    try {
      const r = await fetch('/api/parties');
      list = r.ok ? ((await r.json()) as { parties: PartyItem[] }).parties : [];
    } catch { list = []; }
    const box = root.querySelector<HTMLElement>('[data-parties]');
    if (!box) return;
    const now = list.filter((p) => p.live || p.soon);
    box.hidden = !now.length;
    box.innerHTML = now.length ? `<div class="wlive__head"><h3>${now.some((p) => p.live) ? 'Live now' : 'Starting soon'}</h3><a href="/party">All parties</a></div>` + now.slice(0, 4).map((p) =>
      `<a class="lp-row" href="${esc(p.href)}"><span class="lp-row__art"${p.cover ? ` style="background-image:url(${esc(p.cover)})"` : ''}></span>
        <span class="lp-row__main"><b>${esc(p.title)}</b><small>Listening party · ${esc(p.host)}${p.city ? ` · ${esc(p.city)}` : ''}${p.listening ? ` · ${p.listening} listening` : ''}</small></span>
        <span class="lp-row__when${p.live ? ' lp-row__when--live' : ''}">${esc(p.label)}</span></a>`).join('') : '';
    partyPins = list.filter((p) => p.lat != null && p.lng != null && p.soon && !p.live).map((p) => ({ id: p.id, href: p.href, title: p.title, host: p.host, live: p.live, label: p.label, lat: p.lat!, lng: p.lng! }));
    map?.setParties(partyPins);
  }
  loadParties();
  setInterval(() => { if (!document.hidden) loadParties(); }, 60_000);

  syncControls();
  setView(view, false);
  applyRz(false);
  if (asking) showWhere();
  load().then(() => { if (view !== 'list') boot(); });
  loadMyCities();
}
