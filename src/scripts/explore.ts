/**
 * Explore in the browser: one field, three states, and the actions on what is found. The markup is src/lib/explore-html.ts.
 *   Explore    nothing typed, the field at rest: the opening the page was made with
 *   Searching  the field is in use and empty: recents, sentences that find something, the kinds of thing there are
 *   Results    something is asked: the address carries it (?q= &type= &on=), so Back, a reload and a shared link all return to it
 * Moving between them never leaves the page and never loses the opening: it is put aside, not drawn again.
 *
 * What was looked for is kept on this device only (the same list as the quick panel's), and only once a search was used:
 * a result opened, or Enter pressed. The page script may run many times in one document, so everything is wired to
 * `root`, which goes with the page, and shell listeners are taken off on `opus:going`.
 */
import { completeHtml, focusHtml, peekHtml, resultsHtml, wallOrder } from '@/lib/explore-html';
import { TYPE_LABEL, isType, type Completion, type XResult, type XType } from '@/lib/explore-search';
import type { XPage } from '@/lib/explore';
import { softLight } from '@/scripts/ambient';
import { readRecent } from '@/scripts/recent';

export interface Ask { q: string; type: XType | null; on: string[] }
export type Answer = XResult & { complete: Completion[] };
export interface Source { ask(a: Ask, settled: boolean, signal: AbortSignal): Promise<Answer>; /** Finds a release's 30-second preview. */ clip(id: string): Promise<string | null | undefined> }
interface Track { src: string; title: string; by: string; cover: string; href: string; ms: number }
interface PlayerState { src: string; playing: boolean; loading: boolean; t: number; d: number }
type W = Window & { opusToast?: (t: string, o?: { error?: boolean }) => void; opusPlayer?: { play(t: Track): void; toggle(t?: Track): void; pause(): void; seek(f: number): void; state(): PlayerState }; opusGo?: (h: string, o?: { replace?: boolean }) => boolean; __soft?: { arrived?: string }; __explore?: Kept };
/** What Back needs, for this visit only: the last answers, and where each row and the stage stood. */
interface Kept { answers: Map<string, Answer & { seen: number }>; rows: number[]; stage: number; at: string }
const w = window as W;

const RECENT = 'opus.recent.v1.search';
interface Seen { q: string; at: number }
// The quick panel files opened results under the same key; words are filed beside them.
const readWords = (): Seen[] => { try { const v = JSON.parse(localStorage.getItem(RECENT + '.words') || '[]'); return Array.isArray(v) ? v.filter((x) => typeof x?.q === 'string') : []; } catch { return []; } };
const writeWords = (l: Seen[]) => { try { localStorage.setItem(RECENT + '.words', JSON.stringify(l.slice(0, 8))); } catch { /* private mode */ } };
const keepWord = (q: string) => { const t = q.trim(); if (t.length > 1) writeWords([{ q: t, at: Date.now() }, ...readWords().filter((x) => x.q.toLowerCase() !== t.toLowerCase())]); };

const calm = () => document.documentElement.dataset.motion !== 'fluid';
const toast = (t: string, error = false) => w.opusToast?.(t, { error });
async function post(url: string, body: unknown): Promise<Record<string, unknown>> {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify(body) });
  const j = (await r.json().catch(() => ({}))) as Record<string, unknown> & { error?: string };
  if (!r.ok) throw new Error(j.error || 'That didn’t work. Please try again.');
  return j;
}

export function mountExplore(root: HTMLElement, page: XPage, source: Source): void {
  const $ = <T extends HTMLElement = HTMLElement>(s: string) => root.querySelector<T>(s)!;
  const field = $<HTMLInputElement>('[data-xfield]'), clear = $('[data-xclear]'), cancel = $('[data-xcancel]'), opening = $('[data-xopening]'), focus = $('[data-xfocus]'), results = $('[data-xresults]'), comp = $('[data-xcomp]'), said = $('[data-xsaid]');
  const kept: Kept = (w.__explore ??= { answers: new Map(), rows: [], stage: 0, at: '' });
  const off = new AbortController(), shell = { signal: off.signal };
  addEventListener('opus:going', () => { keepPlace(); off.abort(); /* a letter still on its way must not write into the next page's address */ turn++; clearTimeout(timer); clearTimeout(slow); flight?.abort(); near?.disconnect(); }, { once: true });

  // The stage runs edge to edge; its words stand on the column the field stands on.
  const column = () => root.style.setProperty('--x-col', root.clientWidth + 'px'); column(); addEventListener('resize', column, shell);

  // ---------- the three states ----------
  let state: 'open' | 'focus' | 'results' = 'open', ask: Ask = { q: '', type: null, on: [] }, kinds: { type: XType; label: string; total: number }[] = [], turn = 0, timer = 0, slow = 0, flight: AbortController | null = null, openY = 0;
  const show = (s: typeof state) => {
    if (s === state) return;
    if (state === 'open') openY = scrollY;
    const was = state; state = s; root.dataset.state = s;
    opening.hidden = s !== 'open'; focus.hidden = s !== 'focus'; results.hidden = s !== 'results'; cancel.hidden = s === 'open';
    if (s === 'open') scrollTo({ top: openY, behavior: 'instant' }); else if (was === 'open') scrollTo({ top: 0, behavior: 'instant' });
    if (s === 'open') stage?.wake();
  };
  const key = (a: Ask) => a.q.trim().toLowerCase() + '|' + (a.type ?? '') + '|' + a.on.join(',');
  const address = (a: Ask) => { const u = new URL(location.href); for (const [k, v] of [['q', a.q.trim()], ['type', a.type ?? ''], ['on', a.on.join('|')]] as const) v ? u.searchParams.set(k, v) : u.searchParams.delete(k); return u; };
  const asked = (a: Ask) => !!(a.q.trim() || a.type);
  /** The first search is a step in history, so Back returns to Explore; every letter after it is the same step. */
  const file = (a: Ask) => { const u = address(a); if (u.href === location.href) return; if (!new URL(location.href).searchParams.has('q') && !new URL(location.href).searchParams.has('type') && asked(a)) { const st = history.state; history.replaceState({ ...(st ?? {}), xY: openY, softY: openY }, ''); /* the opening's own place; softY is where the router reads it when Back comes by way of another page */ history.pushState(st, '', u); } else history.replaceState(history.state, '', u); };

  const draw = (res: Answer) => {
    // How many of each kind belongs to the whole search; narrowing to one kind keeps the others in reach.
    if (!ask.type) kinds = res.sections.map((s) => ({ type: s.type, label: s.label, total: s.total + (res.top?.type === s.type ? 1 : 0) }));
    if (!ask.type && res.top && !kinds.some((k) => k.type === res.top!.type)) kinds.unshift({ type: res.top.type, label: TYPE_LABEL[res.top.type], total: 1 });
    if (ask.type && !kinds.some((k) => k.type === ask.type) && res.total) kinds = [{ type: ask.type, label: TYPE_LABEL[ask.type], total: res.total }, ...kinds];
    const held = document.activeElement?.closest?.<HTMLElement>('[data-xtype],[data-xon]'), at = held && results.contains(held) ? (held.dataset.xon ? `[data-xon="${CSS.escape(held.dataset.xon)}"]` : `.x-kinds [data-xtype="${held.dataset.xtype}"]`) : '';
    results.innerHTML = resultsHtml(res, { type: ask.type, on: ask.on, kinds });
    comp.innerHTML = document.activeElement === field ? completeHtml(res.complete, ask.q.trim()) : ''; comp.hidden = !comp.childElementCount;
    if (at) results.querySelector<HTMLElement>(at)?.focus();
    fillSheet(res); paint(); watchClips(results); results.removeAttribute('aria-busy'); root.removeAttribute('data-slow');
    said.textContent = res.total ? res.total + (res.total === 1 ? ' result' : ' results') : res.near ? 'Nothing matches all of that. Showing the closest.' : 'Nothing found';
  };
  async function run(a: Ask, settled = true, put = true): Promise<void> {
    ask = a; clear.hidden = !field.value; clearTimeout(timer); flight?.abort();
    if (put) file(a);
    if (!asked(a)) { turn++; comp.hidden = true; if (document.activeElement === field) openFocus(); else show('open'); return; }
    const mine = ++turn, have = kept.answers.get(key(a));
    show('results');
    // An answer stands for a moment; after that it is drawn at once and asked for again, so nobody meets a room that has closed.
    if (have) { draw(have); if (!settled && Date.now() - have.seen < 15_000) return; }
    flight = new AbortController(); results.setAttribute('aria-busy', 'true');
    clearTimeout(slow); if (!have) slow = window.setTimeout(() => { if (mine === turn) root.dataset.slow = ''; }, 250);
    try {
      const res = await source.ask(a, settled, flight.signal);
      if (kept.answers.size > 60) kept.answers.clear();
      kept.answers.set(key(a), { ...res, seen: Date.now() });
      if (mine === turn) draw(res);
    } catch (e) {
      if (mine !== turn || (e as Error).name === 'AbortError') return;
      results.removeAttribute('aria-busy'); root.removeAttribute('data-slow');
      if (!have) results.innerHTML = '<div class="x-none"><h2>Search didn’t load.</h2><button class="btn-app btn-app--soft" type="button" data-xretry>Try again</button></div>';
    } finally { clearTimeout(slow); }
  }
  const openFocus = () => { focus.innerHTML = focusHtml(page, readWords().map((x) => x.q)); show('focus'); };
  const leave = () => { field.value = ''; field.blur(); kinds = []; const deep = asked(ask); ask = { q: '', type: null, on: [] }; if (deep) file(ask); clear.hidden = true; comp.hidden = true; turn++; show('open'); };

  field.addEventListener('focus', () => { if (!field.value.trim() && !ask.type) openFocus(); });
  field.addEventListener('input', () => { clearTimeout(timer); clear.hidden = !field.value; const q = field.value, next: Ask = { q, type: q.trim() ? null : ask.type, on: [] };
    if (!q.trim()) { void run({ q: '', type: null, on: [] }); return; }
    // What was already asked answers at once; otherwise a short pause, so a word is one question.
    timer = window.setTimeout(() => void run(next, false), kept.answers.has(key(next)) ? 0 : 140); });
  field.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); if (field.value.trim()) { keepWord(field.value); void run({ ...ask, q: field.value }); } field.blur(); comp.hidden = true; }
    else if (e.key === 'Escape') { e.preventDefault(); if (field.value) { field.value = ''; void run({ q: '', type: null, on: [] }); } else leave(); }
    else if (e.key === 'ArrowDown') { const first = root.querySelector<HTMLElement>('[data-xcomp]:not([hidden]) button, [data-xfocus]:not([hidden]) .x-line, [data-xresults]:not([hidden]) .x-r__a'); if (first) { e.preventDefault(); first.focus(); } }
  });
  // Up and down through what is offered, from the field and back to it.
  root.addEventListener('keydown', (e) => {
    const t = e.target as HTMLElement; if (t === field || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') || !t.matches('.x-comp, .x-line, .x-r__a')) return;
    const all = [...root.querySelectorAll<HTMLElement>('[data-xcomp]:not([hidden]) .x-comp, [data-xfocus]:not([hidden]) .x-line, [data-xresults]:not([hidden]) .x-r__a')], i = all.indexOf(t) + (e.key === 'ArrowDown' ? 1 : -1);
    e.preventDefault(); (i < 0 ? field : all[i])?.focus();
  });
  cancel.addEventListener('click', leave);
  clear.addEventListener('click', () => { field.value = ''; field.focus(); void run({ q: '', type: null, on: [] }); });
  // Outside the field with nothing asked: back to Explore, as it was.
  document.addEventListener('pointerdown', (e) => { if (state === 'focus' && !(e.target as Element).closest('[data-xhead],[data-xfocus],#app-rail,.pdock')) leave(); }, shell);

  addEventListener('popstate', (e) => { if (!root.isConnected) return; const a = fromAddress(); if (key(a) === key(ask)) return; field.value = a.q; if (asked(a)) void run(a, false, false); else { ask = a; field.blur(); comp.hidden = true; clear.hidden = true; turn++; show('open'); const y = (e.state as { xY?: number } | null)?.xY ?? openY; /* the browser puts its own idea of the place back after this event */ requestAnimationFrame(() => requestAnimationFrame(() => { if (state === 'open') scrollTo({ top: y, behavior: 'instant' }); })); } }, shell);
  const fromAddress = (): Ask => { const p = new URLSearchParams(location.search), t = p.get('type'); return { q: (p.get('q') ?? '').slice(0, 200), type: isType(t) ? t : null, on: (p.get('on') ?? '').split('|').filter(Boolean) }; };

  // ---------- filters, as a sheet on phones ----------
  const sheet = document.getElementById('x-filters') as HTMLDialogElement | null;
  function fillSheet(res: XResult) { const b = sheet?.querySelector('[data-xsheet]'); if (b) b.innerHTML = res.filters.map((f) => `<button type="button" class="x-opt" data-xon="${f.key.replace(/"/g, '&quot;')}" aria-pressed="${ask.on.includes(f.key)}"><span></span><small>${f.n}</small></button>`).join(''); b?.querySelectorAll('.x-opt span').forEach((el, i) => { el.textContent = res.filters[i]!.label; }); const go = sheet?.querySelector('[data-xshow]'); if (go) go.textContent = 'Show ' + res.total; }
  const press = (e: Event) => {
    const t = e.target as HTMLElement, on = t.closest<HTMLElement>('[data-xon]');
    if (!on) return false;
    const k = on.dataset.xon!; void run({ ...ask, on: ask.on.includes(k) ? ask.on.filter((x) => x !== k) : [...ask.on, k] }); return true;
  };
  sheet?.addEventListener('click', press);

  // ---------- playing, without leaving ----------
  const tracks = new Map<string, string>(); // a preview's address, to the work it belongs to
  const readTrack = (b: HTMLElement) => JSON.parse(b.dataset.xp!) as { k: 'sound' | 'work'; id?: string } & Track;
  let wanted = 0;
  async function play(b: HTMLElement) {
    const t = readTrack(b), mine = ++wanted; if (!w.opusPlayer) return;
    if (t.k === 'sound') { w.opusPlayer.toggle(t); return; }
    const known = clips.get(t.id!);
    if (known === undefined) { b.setAttribute('aria-busy', 'true'); const u = await source.clip(t.id!); b.removeAttribute('aria-busy'); if (u !== undefined) clips.set(t.id!, u); if (mine !== wanted) return; if (u === undefined) { toast('That preview didn’t load. Try again.', true); return; } }
    const url = clips.get(t.id!); if (!url) { quiet(b); return; }
    tracks.set(url, t.id!); w.opusPlayer.toggle({ ...t, src: url, ms: 30_000 });
  }
  const clips = new Map<string, string | null>();
  const quiet = (b: HTMLElement) => { b.hidden = true; b.closest('.x-strand--work')?.setAttribute('data-none', ''); };
  // A release's preview is found as its button comes near the screen, so a press answers at once and a button never lies.
  const near = 'IntersectionObserver' in window ? new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { near!.unobserve(e.target); const b = e.target as HTMLElement, id = readTrack(b).id!; if (clips.has(id)) { if (!clips.get(id)) quiet(b); } else void source.clip(id).then((u) => { if (u === undefined) return; clips.set(id, u); if (!u) quiet(b); }); } }, { rootMargin: '80px' }) : null;
  const watchClips = (el: ParentNode) => el.querySelectorAll<HTMLElement>('[data-xp*="work"]').forEach((b) => { if (readTrack(b).k === 'work') near?.observe(b); });
  function paint() {
    const s = w.opusPlayer?.state(); if (!s) return;
    const mine = tracks.has(s.src) ? 'work:' + tracks.get(s.src) : s.src, f = s.d ? Math.min(1, s.t / s.d) : 0;
    root.querySelectorAll<HTMLElement>('[data-xtrack]').forEach((el) => {
      const on = !!mine && el.dataset.xtrack === mine; if (!on && !el.hasAttribute('data-now')) return;
      el.toggleAttribute('data-now', on); el.dataset.play = on ? (s.playing ? 'playing' : s.loading ? 'loading' : 'paused') : '';
      el.style.setProperty('--f', String(on ? f : 0));
      el.querySelector('[data-xp]')?.setAttribute('aria-label', (on && s.playing ? 'Pause ' : 'Play ') + (JSON.parse(el.querySelector<HTMLElement>('[data-xp]')!.dataset.xp!) as Track).title);
      el.querySelector('[data-xseek]')?.setAttribute('aria-valuenow', String(Math.round(on ? s.t : 0)));
    });
  }
  addEventListener('opus:player', paint, shell);
  const seekTo = (el: HTMLElement, f: number) => { const b = el.closest('[data-xtrack]')?.querySelector<HTMLElement>('[data-xp]'); if (!b || !w.opusPlayer) return; const t = readTrack(b); if (w.opusPlayer.state().src !== t.src) w.opusPlayer.play(t); const go = () => w.opusPlayer!.seek(f); if (w.opusPlayer.state().d) go(); else setTimeout(go, 400); };
  root.addEventListener('keydown', (e) => { const s = (e.target as HTMLElement).closest?.<HTMLElement>('[data-xseek]'), p = w.opusPlayer?.state(); if (!s || !p) return;
    if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); void play(s.closest('[data-xtrack]')!.querySelector('[data-xp]')!); return; }
    const by = { ArrowRight: 5, ArrowLeft: -5 }[e.key]; if (by && p.d && s.closest('[data-now]')) { e.preventDefault(); e.stopPropagation(); w.opusPlayer!.seek(Math.max(0, Math.min(1, (p.t + by) / p.d))); } }, true);

  // ---------- the stage ----------
  const stage = mountStage(root, { playing: () => !!w.opusPlayer?.state().playing && !!root.querySelector('[data-act] [data-now]'), play: (b) => void play(b), kept });

  // ---------- presses ----------
  const done = (b: HTMLElement, text: string) => { if (b.hasAttribute('data-icon')) { b.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6.5 12.500 3.500 3.500 7.500-8"/></svg>'; b.setAttribute('aria-label', text); b.setAttribute('disabled', ''); return; } b.textContent = text; b.setAttribute('disabled', ''); b.classList.add('btn-app--soft'); };
  root.addEventListener('click', async (e) => {
    const t = e.target as HTMLElement, at = <T extends HTMLElement = HTMLElement>(s: string) => t.closest<T>(s);
    let b: HTMLElement | null;
    if ((b = at('[data-xp]'))) { e.preventDefault(); void play(b); return; }
    if ((b = at('[data-xseek]'))) { const r = b.getBoundingClientRect(); seekTo(b, Math.max(0, Math.min(1, ((e as MouseEvent).clientX - r.left) / Math.max(1, r.width)))); return; }
    if ((b = at('[data-xforget]'))) { writeWords(readWords().filter((x) => x.q !== b!.dataset.xforget)); openAgain(); return; }
    if (at('[data-xforget-all]')) { writeWords([]); openAgain(); return; }
    if ((b = at('[data-xq]'))) { if ((e as MouseEvent).metaKey || (e as MouseEvent).ctrlKey) return; e.preventDefault(); field.value = b.dataset.xq!; if (!b.hasAttribute('data-keep')) { keepWord(field.value); field.blur(); } void run({ q: field.value, type: null, on: [] }); comp.hidden = true; scrollTo({ top: 0, behavior: 'instant' }); return; }
    if ((b = at('[data-xtype]'))) { void run({ q: field.value, type: isType(b.dataset.xtype) ? b.dataset.xtype : null, on: [] }); field.blur(); return; }
    if (press(e)) return;
    if (at('[data-xretry]')) { void run(ask); return; }
    if (at('[data-xopen]')) { if (field.value.trim()) keepWord(field.value); return; }
    if ((b = at('[data-xconnect]'))) return act(b, () => post('/api/connections', { to: b!.dataset.xconnect, message: '' }), () => { done(b!, 'Requested'); toast('Request sent to ' + b!.dataset.name); });
    if ((b = at('[data-xjoin]'))) return act(b, () => post('/api/sessions/' + b!.dataset.xjoin, { action: 'join' }), () => { done(b!, 'Asked to join'); toast('Asked to join. The host will answer.'); });
    if ((b = at('[data-xfollow]'))) { const on = b.getAttribute('aria-pressed') !== 'true'; flip(b, on, on ? 'Following' : 'Follow'); try { await post('/api/follow', { handle: b.dataset.xfollow, on }); } catch (er) { flip(b, !on, on ? 'Follow' : 'Following'); toast((er as Error).message, true); } return; }
    if ((b = at('[data-xsave]'))) { const on = b.getAttribute('aria-pressed') !== 'true', id = b.dataset.id!; flip(b, on); try { await (b.dataset.xsave === 'work' ? post('/api/explore', { save: id, on }) : post('/api/demos/' + encodeURIComponent(id), { action: 'save', on })); if (on) toast('Saved'); } catch (er) { flip(b, !on); toast((er as Error).message, true); } return; }
    if ((b = at('[data-peek]'))) { if (!at('.xc__hit') || at('a')) return; peek(Number(b.dataset.peek), b); }
  });
  const flip = (b: HTMLElement, on: boolean, text?: string) => { b.setAttribute('aria-pressed', String(on)); if (text) b.textContent = text; };
  async function act(b: HTMLElement, send: () => Promise<unknown>, ok: () => void) { b.dataset.busy = ''; try { await send(); ok(); } catch (er) { toast((er as Error).message, true); } finally { delete b.dataset.busy; } }
  const openAgain = () => { focus.innerHTML = focusHtml(page, readWords().map((x) => x.q)); field.focus(); };
  const box = root.querySelector<HTMLDialogElement>('[data-xpeek]'), wall = box ? wallOrder(page) : [];
  function peek(i: number, from: HTMLElement) { const h = wall[i] && peekHtml(wall[i]!); if (!box || !h) return; box.querySelector('[data-xpeek-b]')!.innerHTML = h; watchClips(box); paint(); box.showModal(); box.addEventListener('close', () => from.querySelector<HTMLElement>('.xc__hit')?.focus({ preventScroll: true }), { once: true }); }

  // ---------- recently viewed: this device's own memory ----------
  const rec = root.querySelector<HTMLElement>('[data-xrecent]');
  if (rec) { const list = readRecent(page.me.uid).filter((r) => r.kind !== 'session').slice(0, 10); rec.hidden = list.length < 2; rec.querySelector('ul')!.replaceChildren(...list.map((r) => { const li = document.createElement('li'), a = document.createElement('a'), f = document.createElement('span'), b = document.createElement('span'); a.href = r.href; f.className = 'x-face x-face--md' + (r.kind === 'profile' ? '' : ' x-face--sq') + (r.img ? '' : ' st-blank'); if (r.img) f.style.backgroundImage = 'url("' + r.img.replace(/["\\()\s]/g, encodeURIComponent) + '")'; b.textContent = r.title; a.append(f, b); li.append(a); return li; })); }

  // ---------- where everything stood ----------
  const rowsOf = () => [...opening.querySelectorAll<HTMLElement>('.x-row')];
  function keepPlace() { kept.rows = rowsOf().map((r) => r.scrollLeft); kept.stage = stage?.at() ?? 0; kept.at = location.pathname; }
  if (w.__soft?.arrived === 'pop' && kept.at === location.pathname) { rowsOf().forEach((r, i) => { r.scrollLeft = kept.rows[i] ?? 0; }); stage?.to(kept.stage, false); }
  watchClips(opening);
  const first = fromAddress(); field.value = first.q;
  if (asked(first)) void run(first, false, false); else if (matchMedia('(min-width: 961px) and (hover: hover)').matches && new URLSearchParams(location.search).get('focus') === '1') field.focus();
  paint();
}

/** One thing at a time. The browser's own scrolling carries it; this only knows which one is here, lights the room and, when something is playing, plays the next one's too. */
function mountStage(root: HTMLElement, o: { playing(): boolean; play(b: HTMLElement): void; kept: Kept }) {
  const el = root.querySelector<HTMLElement>('[data-stage]'), track = el?.querySelector<HTMLElement>('[data-track]');
  if (!el || !track) return null;
  const acts = [...track.querySelectorAll<HTMLElement>('[data-act]')], dots = [...el.querySelectorAll<HTMLElement>('[data-to]')], light = el.querySelector<HTMLElement>('[data-xlight]')!, [one, two] = [...light.children] as HTMLElement[];
  let now = -1, front = false;
  const upright = () => track.scrollHeight > track.clientHeight + 4 && track.scrollWidth <= track.clientWidth + 4;
  const to = (i: number, smooth = true) => { const a = acts[Math.max(0, Math.min(acts.length - 1, i))]!; const how = { behavior: smooth && !calm() ? 'smooth' : 'instant' } as const; upright() ? track.scrollTo({ top: a.offsetTop, ...how }) : track.scrollTo({ left: a.offsetLeft, ...how }); };
  const here = (i: number) => {
    if (i === now) return; const first = now < 0, music = !first && o.playing(); now = i;
    acts.forEach((a, j) => { a.toggleAttribute('data-here', j === i); a.inert = Math.abs(j - i) > 0 && !upright(); });
    dots.forEach((d, j) => { j === i ? d.setAttribute('aria-current', 'true') : d.removeAttribute('aria-current'); });
    const d = dots[i]; if (d) { const s = d.parentElement!; s.scrollTo({ left: d.offsetLeft - s.clientWidth / 2 + d.offsetWidth / 2, behavior: first || calm() ? 'instant' : 'smooth' }); }
    const u = acts[i]!.dataset.pic; void (u ? softLight(u) : Promise.resolve(null)).then((l) => { if (now !== i) return; const a = front ? one! : two!, b = front ? two! : one!; front = !front; a.style.backgroundImage = l ? `url("${l}")` : 'none'; a.style.opacity = l ? '1' : '0'; b.style.opacity = '0'; });
    if (music) { const b = acts[i]!.querySelector<HTMLElement>('[data-xp]'); if (b) o.play(b); }
  };
  let tick = 0; const see = () => { const up = upright(), at = up ? track.scrollTop : track.scrollLeft, size = up ? track.clientHeight : track.clientWidth; here(Math.max(0, Math.min(acts.length - 1, Math.round(at / Math.max(1, size))))); };
  track.addEventListener('scroll', () => { clearTimeout(tick); tick = window.setTimeout(see, 70); }, { passive: true });
  el.addEventListener('click', (e) => { const t = e.target as HTMLElement, g = t.closest<HTMLElement>('[data-go]'), d = t.closest<HTMLElement>('[data-to]'); if (g) to(now + Number(g.dataset.go)); else if (d) to(Number(d.dataset.to)); });
  track.addEventListener('keydown', (e) => { const by = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: upright() ? 1 : 0, ArrowUp: upright() ? -1 : 0 }[e.key]; if (!by || (e.target as HTMLElement).closest('[data-xseek]')) return; e.preventDefault(); to(now + by); });
  see();
  return { to, at: () => Math.max(0, now), wake: () => { const i = Math.max(0, now); to(i, false); } };
}
