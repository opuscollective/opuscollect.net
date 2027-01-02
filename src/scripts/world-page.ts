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
import { readSatellite, satelliteControl, takeSatellite } from '@/scripts/world-satellite';
import { worldLooksHere } from '@/lib/features';
import { SHEET_LIMIT, stretch } from './rubber';
import { decorate, onlineAmong, watchLive } from './live-status';
import { GROUPS_ENABLED, HIRE_ENABLED } from '@/lib/features';
import { tileHtml, portraitTile, matches, isVerified, esc, type WorldFilters } from '@/lib/world';
import { portraitRowHtml } from '@/lib/person';
import { cityGuide, inPlace, type Shelf } from '@/lib/world-guide';
import { cleanDefault, cleanSpot, opensOn, restOfWorld, sharedNames, worldLine, worldwide, WORLDWIDE, type Spot, type WorldDefault } from '@/lib/world-scope';
import { cityGuideHeader, nowLine, popWords } from '@/lib/city-guide-html';
import { POP_SHORT, num, type Population } from '@/lib/population';
import { regionName } from '@/lib/place-short';
import { cityIn, opusPopulation } from '@/scripts/population';
import { guideFor } from '@/data/city-guides';
import { initFollowButtons, followState } from '@/scripts/city-follow';
import { FOLLOW_ICON } from '@/lib/city-guide-html';
import { motion, glide } from '@/lib/motion';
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
import { PLACE_BY_ID as AREA_BY_ID, metroId } from '@/data/places';
import { SPECIALTIES, toSpecialty } from '@/data/specialties';
import { hasPoint, type Listing } from '@/types/directory';
import type { ProfileDetail } from '@/server/world-detail';
import type { Camera, LivePin, PartyPin, WorldMapApi } from '@/scripts/world-map';
import { takeHandoff, cameraFor, readFrom } from '@/scripts/world-entry';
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
/** How many people or places a list draws before "Show more". */
const PAGE = 60;
/** A place (or all of Opus) with fewer people than this also says how to bring somebody. */
const SMALL = 6, SMALL_WORLD = 12;
/** This device's copy of where World opens, so it opens there at once. Both start with the prefix src/scripts/recent.ts clears at sign-out. */
const OPEN_KEY = 'opus.world.open.v1', LAST_KEY = 'opus.world.open.last';
const readJson = (k: string): unknown => { try { return JSON.parse(localStorage.getItem(k) ?? 'null'); } catch { return null; } };
const keepJson = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } };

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
    // On a phone the sheet already says the city, its time and how many are there: a card over the map would only cover it.
    const onMap = !!cityHead && !!map && !!place && view !== 'list' && !cityShut && !mobile.matches;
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
  watchLive(() => { decorate(root); drawNow(); });

  let ALL: Listing[] = [];
  let PLACES: Place[] = [];
  let byId = new Map<string, Listing>();
  let loaded = false;
  let loadError = false;

  const f: WorldFilters = { kinds: [], specialty: '', genre: '', forHire: false, studioType: '', verifiedOnly: false, text: '' };
  let sort = 'recommended';
  let active: string | null = null;
  let map: WorldMapApi | null = null;
  let mapFailed = false;
  /** The Opus Collective card is open on the map (the city's own card steps aside by CSS). */
  let landmarkOpen = false;
  let camera: Camera | null = null;
  /** The scope: a city, a piece of the map the member asked to search, or (neither) the whole world. The camera never changes it. */
  let place: { name: string; lat: number; lng: number } | null = null;
  let area: [number, number, number, number] | null = null;
  /** The city just left, one tap away from the worldwide view. */
  let before: Spot | null = null;
  let reach = 0; // 0 = off, else km around reachAt
  let reachAt: { name: string; lat: number; lng: number } | null = null;
  let previewId: string | null = null;
  /** A city was chosen before the map finished loading (a cold first visit): fly there as soon as it's up. */
  let flyOnBoot = false;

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
  type Snap = { href: string; at: number; camera: Camera | null; landmark?: boolean; view?: View; sheet?: Sheet; scroll: Record<string, number>; rows?: Record<string, number> };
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
    try { sessionStorage.setItem(BACK_KEY, JSON.stringify({ href: here(), at: Date.now(), camera: map?.getCamera() ?? camera, landmark: landmarkOpen, view, sheet, scroll, rows } satisfies Snap)); } catch { /* private mode */ }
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
    u.pathname = city ? `/world/${citySlug(city.name)}` : KIND_PATH[f.kinds[0] ?? ''];
    u.searchParams.delete('type'); u.searchParams.delete('view'); u.searchParams.delete('enter');
    set('q', f.text); set('specialty', f.specialty || ''); set('genre', f.genre); set('studio', f.studioType || '');
    set('hire', f.forHire ? '1' : ''); set('verified', f.verifiedOnly ? '1' : ''); set('city', city ? '' : place?.name); set('at', place && !ownCity(place) ? place.lat + ',' + place.lng : ''); set('p', previewId);
    history.replaceState(history.state, '', u);
  }

  // ---------- Arriving ----------
  // The rail's Search lands here with the cursor in World's search box.
  if (params.get('focus') === 'search') setTimeout(() => document.querySelector<HTMLInputElement>('.world [data-q]')?.focus(), 400);
  // Explore World on the public homepage lands here with ?enter=1 and the homepage camera (see world-entry.ts).
  const entering = params.get('enter') === '1';
  params.delete('enter');
  const handoff = entering ? takeHandoff() : null;
  const from = readFrom();
  if (entering && from?.mode === 'city') params.set('city', from.name);
  const member = document.cookie.split('; ').includes('opus_in=1');
  /** Example people, on previews only (the address asks for them; production answers with the real ones whatever it says). */
  const people = params.get('people');

  // ---------- Where World opens ----------
  // Worldwide, unless the member chose otherwise (Bogo 2027-01-01: "global by default and local by choice"). Their choice
  // is used on a plain arrival at /world and nowhere else: an address that names a city, a search or a person means that,
  // and Back means the place they left. Never read from the device's location, and never written to the profile.
  const plain = !entering && !restore && location.pathname.replace(/\/$/, '') === '/world' && !params.get('city') && !f.text && !f.kinds.length && !params.get('p');
  const popped = (() => { const w = (window as unknown as { __soft?: { count: number; arrived?: string } }).__soft; return w?.count ? w.arrived === 'pop' : (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)?.type === 'back_forward'; })();
  let pref: WorldDefault = WORLDWIDE, home: Spot | null = null;
  const takeOpen = (v: unknown) => { const r = v as { pref?: unknown; home?: unknown } | null; pref = cleanDefault(r?.pref); home = cleanSpot(r?.home); };
  const lastSpot = () => cleanSpot(readJson(LAST_KEY));
  const known = member ? readJson(OPEN_KEY) : null;
  takeOpen(known);
  /** The member's choice as Opus holds it. It corrects this device's copy, and only a device without one waits for it. */
  const asked = member ? fetch('/api/world-default', { credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : null)).then((v) => { if (v) { takeOpen(v); keepJson(OPEN_KEY, v); takeSatellite(v.satellite, map); } drawMenu(); }).catch(() => undefined) : Promise.resolve();
  const settled = known || !plain || popped ? Promise.resolve() : Promise.race([asked, new Promise<void>((r) => setTimeout(r, 2500))]);
  /** The city World opens on: what the address says, else the member's choice. */
  const firstPlace = (): Spot | undefined => cityAsked(params, PLACES) ?? (plain && !popped && member ? opensOn(pref, home, lastSpot()) ?? undefined : undefined);
  // A city is coming: while World loads, the panel shows only the loading shapes, not a count the city would replace.
  if (params.get('city') || (plain && !popped && opensOn(pref, home, lastSpot()))) root.dataset.incity = '';
  if (handoff) root.dataset.entry = 'arrive'; else delete root.dataset.entry;

  // ---------- View mode: Map, Split, List ----------
  const readPref = (): Partial<Record<'desktop' | 'phone', View>> => { try { return JSON.parse(localStorage.getItem(VIEW_KEY) ?? '{}'); } catch { return {}; } };
  const device = () => (mobile.matches ? 'phone' : 'desktop');
  /** Phones have Map and List only. Desktop has Split and List only (Bogo 2026-12-03:
   *  the directory can't be put away for a full map), so a saved or asked Map means Split. */
  const fit = (v: View | undefined): View => (mobile.matches ? (v === 'list' ? 'list' : 'map') : v === 'list' ? 'list' : 'split');
  // ?view=map|split|list (used by "Explore the World" on the homepage) wins over the saved choice for this visit.
  const askedView = new URLSearchParams(location.search).get('view');
  // A member's home (/world) opens centred, as one column: the hello, the search, then the directory (Bogo 2026-11-29).
  // The map is one tap away in the view switch, and a view they pick here is remembered for home on its own.
  // Phones open on the globe with the directory in a sheet over its lower half (Bogo 2027-01-01), unless the member last
  // chose the list, or the phone asks for less data. The same rule stands inline in WorldApp.astro, before the first paint.
  const saveData = !!(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
  let view: View = fit((['map', 'split', 'list'] as const).find((v) => v === askedView) ?? (mobile.matches ? restore?.view : undefined) ?? readPref()[device()] ?? (mobile.matches && saveData ? 'list' : undefined));

  let restoreSheet: Sheet | undefined = restore?.sheet;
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
    if (v === 'list') suspendMap(); else boot();
    if (mobile.matches) setSheet(v === 'list' ? 'full' : restoreSheet ?? 'half');
    restoreSheet = undefined;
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
    // The header above already names the place, so it is never a chip too.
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
    if (k === 'specialty') f.specialty = '';
    if (k === 'genre') f.genre = '';
    if (k === 'studioType') f.studioType = '';
    if (k === 'verified') f.verifiedOnly = false;
    if (k === 'hire') f.forHire = false;
    if (k === 'all') { resetAll(); return; }
    changed();
    q.focus();
  });

  function resetFilters() { f.specialty = ''; f.genre = ''; f.studioType = ''; f.verifiedOnly = false; f.forHire = false; sort = 'recommended'; }
  /** Everything typed or chosen goes; the city being looked at stays. */
  function resetAll() { resetFilters(); f.kinds = []; f.text = ''; q.value = ''; area = null; clearReach(); changed(); }
  /** Back to everybody. What was typed or filtered stays, and the city just left stays one tap away. */
  function returnWorld() {
    if (place) before = { name: place.name, lat: place.lat, lng: place.lng };
    place = null; area = null; reach = 0; reachAt = null; radiusOpen = false; flying = 0;
    map?.setPlace(null); map?.landmark.close();
    if (map) map.resetView(); else camera = null;
    flyOnBoot = false;
    changed();
    toTop();
  }
  /** A new scope starts at its top. In List (and on phones) the page or the panel is what scrolls. */
  function toTop() { for (const e of [panel, root, guide, results]) e.scrollTop = 0; }
  /** Something the visitor chose changed: sync controls and redraw with a gentle fade. */
  function changed() { page = PAGE; syncControls(); renderChips(); render(true, true); renderMyCities(); }

  // ---------- Results ----------
  // Lists follow the scope, never the camera (Bogo 2027-01-01: "panning the map should not unexpectedly replace the panel").
  let flying = 0, page = PAGE;
  const flyTo = (p: { lat: number; lng: number }) => {
    if (!map) return;
    const mine = ++flying;
    void map.flyToCity(p.lat, p.lng).then(() => { if (flying === mine) { flying = 0; frame(false); } });
  };
  const inBox = (b: [number, number, number, number], l: Listing) => hasPoint(l) && l.location.lat >= b[1] && l.location.lat <= b[3] && (b[0] <= b[2] ? l.location.lng >= b[0] && l.location.lng <= b[2] : l.location.lng >= b[0] || l.location.lng <= b[2]);
  const mapBox = (): [number, number, number, number] => { const b = map!.getBounds(); return [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]; };
  const inReach = () => reach > 0 && !!reachAt;
  const dist = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => {
    const r = Math.PI / 180;
    return Math.acos(Math.min(1, Math.sin(a.lat * r) * Math.sin(b.lat * r) + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.cos((a.lng - b.lng) * r)));
  };
  const km = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => dist(a, b) * 6371;
  const metroOf = (l: Listing) => l.metro ?? { name: l.location.city.replace(/ area$/, ''), lat: l.location.lat, lng: l.location.lng };
  function matching(): Listing[] { return ALL.filter((l) => matches(l, f)); }
  function visible(): Listing[] {
    let ls = matching();
    if (inReach()) {
      ls = ls.filter((l) => hasPoint(l) && km(reachAt!, l.location) <= reach).sort((a, b) => km(reachAt!, a.location) - km(reachAt!, b.location));
      return ls;
    } else if (area) ls = ls.filter((l) => inBox(area!, l));
    else if (place) ls = ls.filter((l) => hasPoint(l) && km(place!, metroOf(l)) <= NEAR_KM);
    const t = norm(f.text);
    /** What was typed is in the name itself: those come before people who only match by role or city. */
    const named = (l: Listing) => (!t ? 0 : norm(l.name).startsWith(t) ? 0 : norm(l.name).includes(t) ? 1 : 2);
    const score = (l: Listing) => (isVerified(l) ? 0 : 1);
    // Opus is about people: in a mixed list they come first, then groups, then studios (never paid placement).
    const rank = (l: Listing) => (l.kind === 'musician' ? 0 : l.kind === 'organization' ? 1 : 2);
    ls.sort((a, b) => {
      if (named(a) !== named(b)) return named(a) - named(b);
      if (sort === 'name') return a.name.localeCompare(b.name);
      if (sort === 'recent') return ((b as { joined?: number }).joined ?? 0) - ((a as { joined?: number }).joined ?? 0) || b.id.localeCompare(a.id);
      // Recommended: people first, verified first within each kind.
      return rank(a) - rank(b) || score(a) - score(b) || a.id.localeCompare(b.id);
    });
    return ls;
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
    // The newest people or places are drawn first and the rest on request, so a list of thousands opens as fast as one of ten.
    const more = parts.some((p) => p.items.length > page) ? '<button type="button" class="btn-app btn-app--soft wp__more" data-more>Show more</button>' : '';
    const draw = (items: Listing[]) => items.slice(0, page);
    if (portraits) return `<ul class="pgrid" role="list">${draw(ls).map((l) => portraitTile(l, { place: true, shared })).join('')}</ul>${more}`;
    const tiles = (items: Listing[]) => draw(items).map((l) => tileHtml(l, 'grid', shared)).join('');
    // Studios alone: owners still see that they can add theirs (Bogo 2026-12-03: "people need to know they can").
    if (parts.length < 2) return (parts[0]?.title === 'Studios' ? '<p class="wp__sec wp__sec--solo"><a class="wp__sec-a" href="/business">List your studio</a></p>' : '') + tiles(ls) + more;
    return parts.map((p) => `<h3 class="wp__sec">${p.title}<span>${num(p.items.length)}</span>${p.title === 'Studios' ? '<a class="wp__sec-a" href="/business">List your studio</a>' : ''}</h3>` + tiles(p.items)).join('') + more;
  }

  let lastIds = '';
  // Crossing the phone width redraws people in the other shape (portraits below it, tiles above).
  phone.addEventListener('change', () => { guideSig = ''; lastIds = ''; render(false); });
  function render(updateMap = true, animate = false) {
    if (!loaded) return;
    empty.hidden = true; widen.hidden = true;
    if (loadError) {
      results.innerHTML = ''; results.hidden = true; guide.hidden = true;
      count.textContent = '';
      showEmpty('We couldn’t load World.', 'Check your connection and try again.', [{ label: 'Try again', primary: true, run: () => { loaded = false; loadError = false; count.textContent = 'Loading World…'; empty.hidden = true; load(); } }]);
      return;
    }
    drawScope();
    // The Collective in the list: where there is no map to stand on, or when it is what was asked for.
    collectiveRow.hidden = !(f.text ? asksForCollective(f.text) : view === 'list' && !filterCount() && !f.kinds.length && (!place || (place.name === COLLECTIVE.founded.city && km(place, COLLECTIVE.founded) < 60)));
    const all = matching();
    if (updateMap) map?.setData(all);
    writeUrl();
    if (renderGuide()) {
      // The guide stands in for the list: no plain results underneath, and none drawn for nobody to see.
      results.hidden = true; results.innerHTML = ''; lastIds = '';
      count.textContent = '';
      if (active) cardOf(active)?.classList.add('is-active');
      decorate(root);
      frame(false);
      return;
    }
    const ls = visible();
    const ids = `${page}:${ls.map((l) => l.id).join(',')}`;
    if (ids !== lastIds || !results.firstElementChild || results.querySelector('.wt--skeleton')) {
      results.innerHTML = tilesHtml(ls);
      if (animate && !reduceMotion.matches) {
        results.classList.remove('is-entering'); void results.offsetWidth; results.classList.add('is-entering');
      }
      lastIds = ids;
    }
    if (active) cardOf(active)?.classList.add('is-active');
    decorate(root);
    results.hidden = ls.length === 0;
    frame(false);

    const scoped = !!place || !!area || inReach();
    const where = inReach() ? `within ${miles()} mi${reachAt!.name !== 'here' ? ` of ${reachAt!.name}` : ''}` : area ? 'in this area' : place ? `in ${place.name}` : 'worldwide';
    count.textContent = ls.length ? `${tally(ls)} ${where}` : '';
    if (!collectiveRow.hidden && !ls.length && f.text) {
      // What was asked for is the row above: nothing here says that nothing was found.
      count.textContent = '';
    } else if (ALL.length === 0) {
      showEmpty('Bring your people. Build your scene.', '', [member ? { label: 'Invite someone', primary: true, run: () => (location.href = '/account/invite') } : { label: 'Create your profile', primary: true, run: () => (location.href = '/sign-up') }]);
    } else if (!ls.length) {
      const far = scoped && all.length ? { label: `Show ${num(all.length)} worldwide`, primary: true, run: returnWorld } : null;
      const narrowed = filterCount() > 0 || !!f.text || f.kinds.length > 0;
      const what = kind() === 'studio' ? 'studios' : f.specialty ? SPECIALTIES[f.specialty].plural.toLowerCase() : 'matches';
      showEmpty(`No ${what} ${inReach() || area ? where : place ? `in ${place.name} yet` : 'yet'}.`, '', [
        ...(far ? [far] : []),
        ...(narrowed ? [{ label: f.text && !filterCount() && !f.kinds.length ? 'Clear search' : 'Clear filters', primary: !far, run: resetAll }] : []),
      ]);
      if (view === 'map') root.setAttribute('data-results-open', '');
    } else if (scoped && all.length > ls.length) {
      // Searching a city never hides that there is more elsewhere.
      widen.hidden = false; widen.querySelector('button')!.textContent = `Show all ${num(all.length)} worldwide`;
    }
    if (empty.hidden) emptySig = '';
  }
  /** Under a list that only covers part of the world: the same search, everywhere. */
  const widen = document.createElement('p'); widen.className = 'wp__widen'; widen.hidden = true;
  widen.innerHTML = '<button type="button" class="btn-app btn-app--soft" data-to-world></button>'; results.after(widen);
  results.addEventListener('click', (e) => { if ((e.target as Element).closest('[data-more]')) { page += PAGE; render(false); } });
  // Every way back to everybody: the header, Rest of World, and the line under a city's results.
  root.addEventListener('click', (e) => {
    const t = e.target as Element;
    if (t.closest('[data-to-world]')) returnWorld();
    else if (t.closest('[data-to-before]') && before) goPlace(before);
    else if (t.closest('[data-area]')) { area = mapBox(); if (place) { before = { ...place }; place = null; map?.setPlace(null); } reach = 0; reachAt = null; areaBtn.hidden = true; changed(); toTop(); }
  });
  /** What belongs to the map itself rather than the panel: the strip of people on a phone, and the offer to search here. */
  const areaBtn = $<HTMLButtonElement>('[data-area]');
  function frame(byHand: boolean) {
    renderCards();
    if (byHand) areaBtn.hidden = mobile.matches || view === 'list' || !map || map.getZoom() < 4;
    else if (!map || map.getZoom() < 4 || flying) areaBtn.hidden = true;
  }

  // ---------- The scope, said at the top of the panel ----------
  let shared = new Set<string>(), pops: Population | null = null, scopeSig = '';
  const scopeName = $('[data-scope-name]'), scopeLine = $('[data-scope-line]'), scopeUp = $('[data-scope-up]'), scopeBack = $<HTMLButtonElement>('[data-to-before]'), scopeFollow = $('[data-scope-follow]');
  function drawScope() {
    const local = !!place || !!area;
    const sig = [place?.name, place?.lat, area?.join(), before?.name, pops?.world].join('|');
    if (sig === scopeSig) return;
    scopeSig = sig;
    root.toggleAttribute('data-local', local);
    scopeUp.hidden = !local;
    scopeName.textContent = place ? place.name : area ? 'This area' : 'World';
    if (place) {
      const here = cityIn(pops, { ...place, id: cityFor(place)?.id });
      scopeLine.innerHTML = [regionOf(place) ? `<span>${esc(regionOf(place))}</span>` : '', `<span class="wsc__ck"><b data-clock="time" data-at="${place.lat},${place.lng}"></b><span data-clock="apart" data-at="${place.lat},${place.lng}"></span></span>`, here?.n ? `<span>${POP_SHORT} ${num(here.n)}</span>` : ''].filter(Boolean).join('');
      void fillClocks(scopeLine);
    } else scopeLine.textContent = area ? '' : pops ? worldLine(pops) : '';
    scopeBack.hidden = local || !before;
    if (before) scopeBack.querySelector('span')!.textContent = before.name;
    // Over the map a phone has no city card, so Follow City stands beside the city's name.
    const c = place ? cityFor(place) : null;
    scopeFollow.replaceChildren();
    if (c) { scopeFollow.innerHTML = `<button type="button" class="icon-btn wg__follow" data-follow="${esc(c.id)}" data-follow-name="${esc(c.city.name)}" aria-pressed="false" aria-label="Follow ${esc(c.city.name)}">${FOLLOW_ICON}<span class="sr-only" data-follow-label>Follow City</span></button>`; void initFollowButtons(scopeFollow); }
    drawMenu();
    requestAnimationFrame(() => { const was = peekH; measurePeek(); if (was !== peekH && sheetActive() && dragStart < 0) setSheet(sheet); });
    window.dispatchEvent(new CustomEvent('opus:world-scope', { detail: place?.name ?? '' }));
  }
  const regionOf = (p: Spot) => {
    const c = ownCity(p); if (c) return [c.region && regionName(c.region, c.country), c.countryName].filter(Boolean).join(', ');
    const l = ALL.find((x) => hasPoint(x) && km(p, metroOf(x)) < 5)?.location;
    return l ? [l.region && regionName(l.region, l.country), l.countryName ?? countryName(l.country)].filter(Boolean).join(', ') : '';
  };
  const same = (a: Spot | null | undefined, b: Spot | null | undefined) => !!a && !!b && km(a, b) < 5;

  // ---------- Where World opens, and finding the city near you ----------
  const menuEl = $('[data-scope-menu]');
  function drawMenu() {
    const box = menuEl.querySelector<HTMLElement>('.menu')!;
    const row = (mode: string, label: string, sub: string, on: boolean) => `<button type="button" class="menu__row wsc__o" data-open-on="${mode}" aria-pressed="${on}"><span><b>${esc(label)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</span><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5.5 12.5 4.2 4.2 8.800-9.400"/></svg></button>`;
    const custom = pref.mode === 'city' ? pref.city! : null, offer = place && !same(place, home) && !same(place, custom) ? place : null;
    box.innerHTML = (member ? '<p class="wsc__mh" id="wsc-mh">World opens on</p>'
      + row('world', 'Worldwide', '', pref.mode === 'world')
      + (home ? row('home', home.name, 'Your city', pref.mode === 'home') : '')
      + row('last', 'Last city explored', '', pref.mode === 'last')
      + (custom ? row('kept', custom.name, '', true) : '')
      + (offer ? row('city', `Set ${offer.name} as default`, '', false) : '') + '<hr />' : '')
      + '<button type="button" class="menu__row" data-near-me>Find the city near me</button>';
  }
  const toast = (m: string, error = false) => (window as unknown as { opusToast?: (m: string, o?: { error?: boolean }) => void }).opusToast?.(m, error ? { error } : undefined);
  menuEl.addEventListener('click', async (e) => {
    const t = e.target as Element, b = t.closest<HTMLElement>('[data-open-on]');
    if (t.closest('[data-near-me]')) { menuEl.removeAttribute('open'); nearMe(); return; }
    if (!b) return;
    menuEl.removeAttribute('open');
    const mode = b.dataset.openOn!, was = pref;
    if (mode === 'kept') return;
    pref = mode === 'city' && place ? { mode: 'city', city: { name: place.name, lat: place.lat, lng: place.lng } } : cleanDefault({ mode });
    drawMenu();
    const r = await fetch('/api/world-default', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(pref) }).catch(() => null);
    if (!r?.ok) { pref = was; drawMenu(); toast('That didn’t save. Try again.', true); return; }
    keepJson(OPEN_KEY, { pref, home });
    toast(pref.mode === 'world' ? 'World opens worldwide' : pref.mode === 'last' ? 'World opens on the last city you explored' : `World opens on ${(pref.mode === 'home' ? home : pref.city)?.name}`);
  });
  /** Asked only now, after the tap. The position stays in this page: only the nearest city is used. */
  function nearMe() {
    if (!('geolocation' in navigator)) { toast('Location isn’t available in this browser. Search for your city.', true); return; }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const near = nearestCity(CITIES, { lat: pos.coords.latitude, lng: pos.coords.longitude });
        if (near && near.km < 1500) { goPlace(near.city); void newTerritory(near.city); } else toast('There’s no city near you on Opus yet. Search for one.', true);
      },
      () => toast('Location is off. Search for your city.', true),
      { enableHighAccuracy: false, timeout: 12000, maximumAge: 10 * 60 * 1000 },
    );
  }
  drawMenu();

  // ---------- City guide ----------
  /** Nothing narrows the scope: it is shown as shelves (a city, or the whole world) instead of a list. */
  const guideMode = () => !reach && !area && !f.text && !f.kinds.length && filterCount() === 0 && ALL.length > 0;
  let guideSig = '';
  let guideShelves: Shelf[] = [];
  /** The followable city for a place: a metro World knows (its id is what follows and events use). */
  const cityFor = (p: Town) => { const c = ownCity(p); return c ? { id: metroId(c), slug: citySlug(c.name), city: c } : null; };
  const CHEV = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>';
  /** One row of people or places. Its name is the way to all of them when there are more than it shows. */
  function shelfHtml(sh: Shelf, i: number, go = `data-shelf="${i}"`): string {
    // Phones and tablets: a person shelf is a row of portraits (Bogo 2026-12-14).
    const person = sh.filter.kind === 'musician', ptr = phone.matches && person, roles = !sh.filter.specialty, here = sh.key === 'rest' ? undefined : place?.name;
    const row = ptr ? portraitRowHtml(sh.items.map((l) => portraitTile(l, { line: roles, place: true, shared, here })), { key: sh.key, label: sh.title })
      : `<div class="wg__row" role="list" data-guide-row data-prow="${sh.key}">${sh.items.map((l) => tileHtml(l, 'grid', shared, here)).join('')}</div>`;
    const open = go !== `data-shelf="${i}"` || sh.total > sh.items.length || sh.total > 3;
    const title = open ? `<button type="button" class="wg__go" ${go} aria-label="${esc(sh.title)}, see all">${esc(sh.title)}${CHEV}</button>` : esc(sh.title);
    return `<section class="wg__shelf${ptr ? ' wg__shelf--ptr' : ''}" style="--i:${Math.min(i, 4)}" aria-labelledby="wg-s${i}"><div class="wg__shead"><h3 id="wg-s${i}">${title}</h3></div><div class="wg__rowwrap">${row}</div></section>`;
  }
  /** Few people yet: the one thing that changes it. Never "nobody here", never a count of zero. */
  const inviteHtml = () => `<section class="wgi"><div><h3>Bring your people.</h3><p>Build your scene.</p></div><a class="btn-app btn-app--soft" href="${member ? '/account/invite' : '/sign-up'}">${member ? 'Invite' : 'Join Opus'}</a></section>`;
  function renderGuide(): boolean {
    if (!guideMode()) { guide.hidden = true; guideSig = ''; showCityTop(false); return false; }
    const sig = place ? `${place.name}|${place.lat}` : 'world';
    if (sig !== guideSig) {
      guideSig = sig;
      const g = place ? cityGuide(ALL, place) : null;
      const known = place ? cityFor(place) : null;
      const ed = guideFor(known?.slug);
      const here = place ? inPlace(ALL, place) : [];
      const rest = place ? restOfWorld(ALL, new Set(here.map((l) => l.id))) : [];
      guideShelves = g ? g.shelves : worldwide(ALL);
      const few = place ? g!.musicians < SMALL : ALL.filter((l) => l.kind === 'musician').length < SMALL_WORLD;
      guide.setAttribute('aria-label', place ? place.name : 'World');
      guide.innerHTML = (g && place ? cityGuideHeader(g, { at: place, region: ed?.region ?? regionOf(place), entry: ed, followId: known?.id }) : '')
        + (known ? `<section class="wg__shelf wg__events" data-guide-events="${esc(known.id)}" aria-labelledby="wg-ev" hidden><div class="wg__shead"><h3 id="wg-ev">What’s Happening</h3><a class="wg__all" href="/future?tab=our">All events</a></div><div class="wg-ev" role="list"></div></section>` : '')
        + guideShelves.map((sh, i) => shelfHtml(sh, i)).join('')
        + (few ? inviteHtml() : '')
        + (rest.length ? shelfHtml({ key: 'rest', title: 'Rest of World', items: rest, total: ALL.length, filter: { kind: 'musician' } }, guideShelves.length, 'data-to-world') : '');
      if (motion() === 'fluid') { guide.classList.remove('is-entering'); void guide.offsetWidth; guide.classList.add('is-entering'); }
      guide.querySelectorAll<HTMLElement>('[data-guide-row]').forEach(swipeRow);
      if (g && place) {
        initFollowButtons(guide);
        void fillClocks(guide);
        cityHead = guide.querySelector<HTMLElement>('.wg__head'); cityShut = false;
        if (cityHead) {
          cityHead.remove();
          const x = document.createElement('button'); x.type = 'button'; x.className = 'wg__x'; x.setAttribute('aria-label', 'Hide the city card'); x.textContent = '×';
          x.addEventListener('click', () => { cityShut = true; placeCityCard(); });
          cityHead.append(x);
        }
        cityPids = here.filter((l) => l.kind === 'musician').map((l) => l.id); cityStudios = g.studios; drawNow();
        fillPopulation(place, known?.id);
        if (known) loadHappening(known.id);
        void loadCityPins(known?.slug ?? null, place, sig);
      } else showCityTop(false);
    }
    guide.hidden = false;
    placeCityCard();
    return true;
  }
  // ---------- Opus Population ----------
  /** Who the card's quiet line counts as online: the people listed here whose dot this viewer already sees. */
  let cityPids: string[] = [], cityStudios = 0;
  function drawNow() {
    const el = cityHead?.querySelector<HTMLElement>('[data-now]');
    if (el) el.textContent = nowLine({ online: onlineAmong(cityPids), studios: cityStudios });
  }
  function fillPopulation(p: { id?: string; lat: number; lng: number }, id?: string) {
    const all = pops, box = cityHead?.querySelector<HTMLElement>('[data-pop]');
    if (!box) return;
    if (!all) { box.hidden = true; return; }
    box.hidden = false;
    const w = popWords(cityIn(all, { id: id ?? p.id, lat: p.lat, lng: p.lng })?.n ?? 0);
    box.querySelector('[data-pop-n]')!.textContent = w.n; box.querySelector('[data-pop-l]')!.textContent = w.label; box.querySelector('[data-pop-s]')!.textContent = w.short;
    box.classList.toggle('is-none', !w.n);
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
      if (sh.key === 'recent') sort = 'recent';
      changed();
      // Phones: the collection opens under World's own search, so it can be searched straight away.
      (phone.matches ? root.querySelector<HTMLElement>('.wp__search') ?? results : results).scrollIntoView?.({ block: 'start' });
      return;
    }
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
    myEl.hidden = !loaded || !list.length || !!place || !!area;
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
  function renderCards() {
    const box = mobile.matches && view === 'map' && map && !flying && map.getZoom() >= 4 ? mapBox() : null;
    const ls = box ? matching().filter((l) => inBox(box, l)) : [];
    const show = ls.length > 0;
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
  const KIND_LABEL: Record<Suggestion['type'], string> = { place: 'City', specialty: 'Role', genre: 'Genre', listing: 'Profile' };
  function closeSuggest() { sug.hidden = true; q.setAttribute('aria-expanded', 'false'); q.removeAttribute('aria-activedescendant'); sugIndex = -1; }
  const townDetail = (t: { region: string; country: string }) => [t.region, countryName(t.country)].filter(Boolean).join(', ');
  // The same number the city's card says, and none at all until it is known.
  const popLine = (c: { lat: number; lng: number }) => { const x = cityIn(pops, c); return x ? `${POP_SHORT} ${num(x.n)}` : ''; };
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
      const detail = s.type === 'place' ? [s.detail, popLine(s)].filter(Boolean).join(' · ') : s.type === 'listing' ? s.detail : `${s.count} on Opus`;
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
    if (mobile.matches) q.blur(); // a choice is made: the keyboard goes and the tab bar is back
    q.value = ''; f.text = '';
    if (s.type === 'place') { goPlace({ name: s.label, lat: s.lat, lng: s.lng }); return; }
    if (s.type === 'specialty') { f.kinds = ['musician']; f.specialty = s.value; }
    if (s.type === 'genre') { f.kinds = ['musician']; f.genre = s.value; }
    if (s.type === 'listing') {
      // One person or studio, wherever they are: their card opens over the city being looked at, which stays as it was.
      changed(); select(s.id, 'search'); return;
    }
    changed();
  }
  let qt = 0;
  q.addEventListener('input', () => {
    $<HTMLButtonElement>('[data-clear-q]').hidden = !q.value;
    openSuggest();
    clearTimeout(qt);
    qt = window.setTimeout(() => { f.text = q.value.trim(); page = PAGE; render(true, true); }, 160);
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
      if (mobile.matches) q.blur();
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

  // A city: the globe turns to it and marks it, and the panel becomes that city. With no map (List) the panel changes and
  // the map picks it up when it is opened.
  function goPlace(p: { name: string; lat: number; lng: number }, openSheet = true) {
    rememberTown(p);
    map?.landmark.close();
    place = { name: p.name, lat: p.lat, lng: p.lng }; area = null; before = null; reach = 0; reachAt = null; radiusOpen = false; areaBtn.hidden = true;
    keepJson(LAST_KEY, place);
    // The sheet opens first, so the camera frames the city in the map that stays visible above it.
    if (openSheet && mobile.matches && view === 'map') setSheet('half');
    if (map) { map.setPlace(p); flyTo(p); revealAfterArrival(); }
    else { camera = { center: [p.lng, p.lat], zoom: 10.2 }; flyOnBoot = true; }
    changed();
    toTop();
  }

  // ---------- Selection and previews (card ↔ marker ↔ preview) ----------
  const cardOf = (id: string) => (results.hidden ? guide : results).querySelector<HTMLElement>(`:is(.wt, .ptr)[data-id="${CSS.escape(id)}"]`);
  function markActive(id: string | null) {
    active = id;
    root.querySelectorAll('.world__panel :is(.wt, .ptr).is-active').forEach((x) => x.classList.remove('is-active'));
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
    // From far out the globe turns to them. Once a city is open the map stays where it is, so closing the card is exactly
    // the place it was opened from, and someone across the world never drags the map away.
    if (from !== 'map' && l && map && map.getZoom() < 4) map.ensureVisible(l);
    openPreview(id);
  }
  results.addEventListener('click', (e) => {
    const c = (e.target as Element).closest<HTMLElement>('.wt[data-id], .ptr[data-id]');
    if (c) select(c.dataset.id!, 'card');
  });
  // Warm the profile while the finger is still down (and on a short mouse hover), so the card usually opens complete.
  const warmFrom = (e: Event) => { const c = (e.target as Element).closest<HTMLElement>('.wt[data-id], .ptr[data-id]'); if (c) warmPreview(c.dataset.id!); };
  results.addEventListener('pointerdown', warmFrom);
  guide.addEventListener('pointerdown', warmFrom);
  track.addEventListener('pointerdown', warmFrom);
  let hoverWarm = 0;
  results.addEventListener('pointerover', (e) => { clearTimeout(hoverWarm); if ((e as PointerEvent).pointerType === 'mouse') hoverWarm = window.setTimeout(() => warmFrom(e), 120); });
  // Pointing at someone lights up where they are. It never moves the map.
  for (const box of [results, guide]) {
    const light = (e: Event) => map?.setHover((e.target as Element).closest<HTMLElement>('.wt[data-id]')?.dataset.id ?? null);
    box.addEventListener('pointerover', light); box.addEventListener('focusin', light);
    box.addEventListener('pointerleave', () => map?.setHover(null));
  }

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
  /** At rest the sheet still says where you are and keeps the search in reach. Measured, because a city's name can take two lines. */
  const searchBox = $('[data-search]');
  let peekH = 168;
  const peekPx = () => peekH;
  function measurePeek() {
    if (!sheetActive() || !panel.offsetHeight) return;
    let y = searchBox.offsetHeight + 12;
    for (let e: HTMLElement | null = searchBox; e && e !== panel; e = e.offsetParent as HTMLElement | null) y += e.offsetTop;
    if (y > 100 && y < panel.offsetHeight * 0.5 && y !== peekH) { peekH = y; root.style.setProperty('--peek', y + 'px'); }
  }
  const sheetY = (st: Sheet) => {
    const h = panel.offsetHeight;
    return st === 'full' ? 0 : st === 'half' ? Math.min(Math.round(h * 0.43), h - peekPx()) : h - peekPx();
  };
  /** Sessions on a phone is a page of its own, never half a sheet. */
  const sheetActive = () => mobile.matches && view === 'map' && !root.hasAttribute('data-sessions');
  function placeSheet() {
    const st = sheet;
    // The position is written as the panel's own transform, not as an inherited custom property: changing a
    // custom property restyles every card inside the panel on each frame of a drag.
    if (sheetActive() && !root.classList.contains('is-nomap')) panel.style.transform = `translate3d(0, ${sheetY(st)}px, 0)`;
    else panel.style.transform = '';
    if (sheetActive()) root.style.setProperty('--sheet-h', `${Math.max(0, panel.offsetHeight - sheetY(st === 'full' ? 'half' : st))}px`);
  }
  function setSheet(st: Sheet | boolean) {
    if (typeof st === 'boolean') st = st ? 'half' : 'peek';
    measurePeek();
    const moved = sheet !== st;
    sheet = st;
    panel.dataset.sheet = st;
    root.dataset.sheet = st;
    panel.classList.toggle('is-open', st !== 'peek');
    toggle.setAttribute('aria-expanded', String(st !== 'peek'));
    placeSheet();
    if (st !== 'full') panel.scrollTop = 0;
    // The Earth keeps to the part of the map above the sheet. A flight already knows where it is going.
    if (moved && map && !flying) map.reframe();
  }
  // The keyboard takes the tab bar away and brings it back, so the sheet's own height changes: what floats above it follows.
  let tall = panel.offsetHeight;
  new ResizeObserver(() => { if (panel.offsetHeight === tall) return; tall = panel.offsetHeight; if (dragStart < 0) { measurePeek(); placeSheet(); } }).observe(panel);
  toggle.addEventListener('click', (e) => {
    if (dragMoved) { e.preventDefault(); return; }
    setSheet(sheet === 'peek' ? 'half' : sheet === 'half' ? 'full' : 'peek');
  });
  // Drag the sheet by its grip, or from anywhere on it while it isn't fully open (like a maps app).
  let dragStart = -1, dragX = 0, byTouch = false, dragBase = 0, dragMoved = false, lastY = 0, lastT = 0, vel = 0, dragY = 0, dragMax = 0;
  panel.addEventListener('pointerdown', (e) => {
    if (!sheetActive() || e.button > 0) return;
    if (sheet === 'full' && !toggle.contains(e.target as Node)) return;
    startDrag(e.clientX, e.clientY, e.timeStamp);
  });
  function startDrag(x: number, y: number, t: number) { dragStart = y; dragX = x; dragBase = sheetY(sheet); dragY = dragBase; dragMax = panel.offsetHeight - peekPx(); dragMoved = false; lastY = y; lastT = t; vel = 0; }
  window.addEventListener('pointermove', (e) => { if (!byTouch) moveDrag(e.clientX, e.clientY, e.timeStamp); });
  function moveDrag(x: number, yNow: number, t: number) {
    if (dragStart < 0) return;
    const dy = yNow - dragStart;
    if (!dragMoved && Math.abs(x - dragX) > 8 && Math.abs(x - dragX) > Math.abs(dy)) { dragStart = -1; return; } // sideways: a row's own swipe
    if (!dragMoved && Math.abs(dy) < 6) return;
    if (!dragMoved) { dragMoved = true; panel.classList.add('is-dragging'); (document.activeElement as HTMLElement | null)?.blur?.(); }
    // Heights are read once when the drag starts; every move is a transform write only.
    // Past either end it gives a little and comes back (rubber.ts); where it settles is decided by the clamped position.
    const want = dragBase + dy, y = Math.max(0, Math.min(dragMax, want));
    dragY = y;
    panel.style.transform = `translate3d(0, ${y + stretch(want - y, want < 0 ? SHEET_LIMIT : 40)}px, 0)`;
    vel = (yNow - lastY) / Math.max(1, t - lastT); lastY = yNow; lastT = t;
  }
  const endDrag = () => {
    byTouch = false;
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
  // Fully open, at the top of the list: pulling down takes the sheet with the finger instead of jumping.
  let pull: { x: number; y: number } | null = null;
  panel.addEventListener('touchstart', (e) => {
    const t = e.touches[0]!;
    pull = e.touches.length === 1 && sheetActive() && sheet === 'full' && panel.scrollTop <= 0 && e.target !== document.activeElement && !(e.target as Element).closest('.wp__suggest') ? { x: t.clientX, y: t.clientY } : null;
  }, { passive: true });
  panel.addEventListener('touchmove', (e) => {
    const t = e.touches[0]!;
    if (pull && dragStart < 0) {
      const dy = t.clientY - pull.y, dx = Math.abs(t.clientX - pull.x);
      if (dy < -3 || (dx > 8 && dx > dy)) { pull = null; return; }
      if (dy < 4) return;
      byTouch = true; startDrag(pull.x, pull.y, e.timeStamp);
    }
    if (!byTouch) return;
    if (e.cancelable) e.preventDefault();
    moveDrag(t.clientX, t.clientY, e.timeStamp);
  }, { passive: false });
  for (const ev of ['touchend', 'touchcancel'] as const) panel.addEventListener(ev, () => { pull = null; if (byTouch) endDrag(); });
  // By keyboard, something further down the list opens the sheet, so what has the focus can be seen.
  panel.addEventListener('focusin', (e) => {
    const t = e.target as HTMLElement;
    if (sheetActive() && sheet !== 'full' && t.matches(':focus-visible') && !t.closest('.wsc, .wp__head, .world__grip') && dragStart < 0) setSheet('full');
  });
  // Sessions takes the whole screen on a phone, over the map; leaving it is the same sheet over the same map.
  window.addEventListener('opus:sessions-shown', () => { if (!mobile.matches || view === 'list') return; setSheet(sheet); if (!root.hasAttribute('data-sessions')) void boot(); });
  mobile.addEventListener('change', () => { setView(readPref()[device()] ?? view, false); setSheet(sheet); if (previewId) placePreview(); });
  // Mobile Safari fires resize as its toolbars show and hide while scrolling. Re-place the sheet once per frame at
  // most, only when the panel's height really changed, and never in the middle of a drag.
  let rzFrame = 0, rzH = 0;
  addEventListener('resize', () => {
    if (rzFrame || !sheetActive() || q === document.activeElement) return;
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

  /** Real counts for what's showing: each professional once (however many specialties), places counted apart. */
  function tally(ls: Listing[]) {
    const n = { musician: 0, studio: 0, organization: 0 };
    for (const l of ls) n[l.kind]++;
    const plural = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
    return [n.musician && plural(n.musician, 'creative', 'creatives'), n.studio && plural(n.studio, 'studio', 'studios'),
      n.organization && plural(n.organization, 'group', 'groups')].filter(Boolean).join(' · ');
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
  /**
   * How much of the map the directory covers, so the camera centres things in the part you can actually see:
   * the floating card in desktop Map view, the bottom sheet on phones (at the height it is opening to).
   * Read from layout (offsets), not from getBoundingClientRect: during the entrance the directory is still
   * translated off-screen, and framing against that position left the city behind the card once it slid in.
   */
  function mapInset() {
    if (sheetActive()) {
      const y = sheetY(sheet === 'full' ? 'half' : sheet);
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
    root.classList.add('is-nomap'); render();
  }
  let booting: Promise<void> | null = null;
  function boot(): Promise<void> {
    if (map || mapFailed || !loaded) return Promise.resolve();
    if (booting) return booting;
    if (mobile.matches && root.hasAttribute('data-sessions')) return Promise.resolve(); // Sessions covers the map: it is drawn when it is uncovered
    if (!hasWebGL()) { noMap(); return Promise.resolve(); }
    $('[data-map-loading]').hidden = false;
    booting = (async () => {
      try {
        const { mountWorldMap } = await import('@/scripts/world-map');
        // Satellite, where this build offers it. The street map is the default and the fallback.
        const sat = worldLooksHere(location.hostname) ? satelliteControl(member) : null;
        if (view === 'list') return; // switched away while loading
        // A city in the URL (from the homepage globe, a link or a search): World opens over it at the same
        // framing the homepage globe stops at, then flies down into the city. Every way in looks the same.
        let arrive = false;
        if (place && !flyOnBoot && !camera) { camera = { center: [place.lng, place.lat], zoom: 2.9 }; arrive = true; }
        // Back from a profile: open exactly where the member left the map, with no flight in.
        if (restore?.camera) { camera = restore.camera; arrive = false; flyOnBoot = false; }
        // From the homepage: open at exactly the view its camera stopped at, then move on from there.
        // This replaces any camera set while loading, so a city chosen meanwhile must still be flown to (flyOnBoot).
        const hand = handoff ? cameraFor(handoff, host, sheetActive() ? peekPx() : 0) : null;
        if (hand) { if (place && !arrive) flyOnBoot = true; camera = hand.camera; }
        const m = await mountWorldMap(host, matching(), {
          onSelect: (id) => select(id, 'map'),
          onMove: (byHand) => frame(byHand),
          onCity: (p) => { if (place && same(place, p)) { if (sheetActive()) setSheet('half'); toTop(); } else goPlace(p); },
          onSatellite: sat?.onSatellite, onView: sat?.onView,
          onGroup: () => {
            // A grouped marker shows the members in that area: open the list in Map view or the sheet on phones.
            if (view === 'map' && !mobile.matches) { root.setAttribute('data-results-open', ''); }
            if (sheetActive()) setSheet('half');
          },
        }, { padBottom: sheetActive() ? mapInset().bottom : 0, satellite: sat && { on: readSatellite() }, inset: mapInset, camera, pad: hand?.pad, landmark: { onToggle: (on) => { landmarkOpen = on; if (on && sheetActive()) setSheet('peek'); root.toggleAttribute('data-landmark', on); if (on && previewId) closePreview(); } } });
        if ((view as View) === 'list') { m.destroy(); return; } // switched to List while the map loaded
        map = m;
        sat?.mount(m);
        root.classList.add('is-ready');
        $('[data-map-loading]').hidden = true;
        if (place) map.setPlace(place);
        placeCityCard(); map.setCityPins(cityPinRows);
        if (active) map.setActive(active);
        if (restore?.landmark) { const m0 = map; requestAnimationFrame(() => m0.landmark.open()); }
        map.setParties(partyPins);
        cityLive();
        render();
        // If the visitor already answered while the map loaded, don't make them wait for the handoff frame to fade.
        if (hand) { if (flyOnBoot) void settleHandoff(m); else await settleHandoff(m); }
        if (arrive && place) { if (hand || entering) root.dataset.entry = 'arrive'; if (hand) m.release(false); flyTo(place); revealAfterArrival(); changed(); }
        else if (place && (flyOnBoot || !camera)) {
          // A city was chosen while the map was still loading.
          flyOnBoot = false;
          if (hand) m.release(false);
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
      const [r, p] = await Promise.all([fetch(people ? `/api/world?people=${encodeURIComponent(people)}` : `/api/world${fresh}`), people ? null : opusPopulation().catch(() => null), settled]);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const d = (await r.json()) as { listings: Listing[]; example?: boolean; population?: Population };
      ALL = d.listings;
      pops = d.population ?? p; scopeSig = ''; guideSig = '';
      shared = sharedNames(ALL);
      { const ex = $('[data-example]'); ex.hidden = !d.example; ex.textContent = d.example ? 'Example people. Preview only.' : ''; }
      PLACES = placeIndex(ALL);
      byId = new Map(ALL.map((l) => [l.id, l]));
      loadError = false;
    } catch (err) {
      console.error('Could not load World', err);
      loadError = true;
    }
    loaded = true;
    // A city in the URL works in every view, including List (no map).
    // The panel takes the city at once in every view, so the first thing drawn is the city itself, not the worldwide
    // list that the city would replace a moment later when the map arrives (Bogo's desktop review 2026-12-13: the
    // panel jumped from "People 67" to the city's shelves). Split keeps ?city for the map, which flies in on boot.
    if (!place) {
      const p = firstPlace();
      if (p) { place = { name: p.name, lat: p.lat, lng: p.lng }; if (view === 'list') camera = restore?.camera ?? { center: [p.lng, p.lat], zoom: 10.2 }; }
      params.delete('city');
    }
    if (place) keepJson(LAST_KEY, place);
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
  load().then(() => { if (view !== 'list') boot(); });
  loadMyCities();
}
