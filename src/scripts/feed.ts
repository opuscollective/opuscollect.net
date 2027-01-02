/**
 * The feed in the browser: answering a post (like, comment, repost, save, share, the "···" menu), audio through the
 * shell's player, pictures whole, more posts as the page nears its end, the composer and the comments sheet.
 * Markup is src/lib/feed-html.ts; the sheets are FeedKit.astro.
 *
 * A page calls `initFeed()` once it is drawn. It may run many times in one document (members move between places
 * without a reload), so every listener sits on the page's own elements, which are replaced with the page; the one
 * window listener (the player's state) is wired once and looks the page up each time, holding on to nothing.
 */
import { postGone } from '@/scripts/interact/profile-place';
import { POSTS } from '@/lib/posts';
import { glide } from '@/lib/motion';
import { FEED, groupMoments } from '@/lib/feed';
import { clock } from '@/lib/demos';
import { confirmSheet } from './confirm-sheet';
import { wish, type Wish } from '@/lib/interact';
import { leave } from './interact/leave';
import { draft } from './interact/drafts';
import { sendBody } from './interact/busy';
import { pop, turn } from './interact/small';
import { viewer } from './interact/object';
import { closePost, initTiles, openPost, roomy } from './post-viewer';

interface Track { src: string; title: string; by: string; cover: string; href: string; ms: number }
interface PlayerState { src: string; playing: boolean; loading: boolean; t: number; d: number; error: string }
interface Player { play(t: Track): void; pause(): void; toggle(t?: Track): void; seek(f: number): void; close(): void; state(): PlayerState }
type W = Window & { opusPlayer?: Player; opusToast?: (t: string, o?: { error?: boolean }) => void; __feedPlayerWired?: boolean };
export const playing = () => w.opusPlayer?.state() ?? null;
const w = window as W;
const toast = (t: string, error = false) => w.opusToast?.(t, error ? { error: true } : undefined);

async function api<T = Record<string, unknown>>(url: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const o: RequestInit = { credentials: 'same-origin', ...init };
  if (init?.json !== undefined) { o.method = o.method ?? 'POST'; o.headers = { 'content-type': 'application/json', ...(o.headers ?? {}) }; o.body = JSON.stringify(init.json); }
  const r = await fetch(url, o);
  const data = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (!r.ok) throw new Error(data.error || 'Something went wrong. Try again.');
  return data;
}
const countLabel = (n: number) => (n <= 0 ? '' : n < 1000 ? String(n) : n < 10_000 ? (n / 1000).toFixed(1).replace(/\.0$/, '') + 'K' : Math.round(n / 1000) + 'K');
const setCount = (btn: Element | null, n: number | undefined) => { const s = btn?.querySelector('[data-n]'); if (s && typeof n === 'number') s.textContent = countLabel(n); };
const readCount = (btn: Element | null) => { const s = btn?.querySelector('[data-n]')?.textContent ?? ''; return /^\d+$/.test(s) ? Number(s) : null; };
const closeMenus = (root: ParentNode) => root.querySelectorAll<HTMLDetailsElement>('details.fp__more[open]').forEach((d) => (d.open = false));

/* ---------- audio: every sound on the page mirrors the shell's player ---------- */
const trackOf = (el: HTMLElement): Track => ({ src: new URL(el.dataset.src ?? '', location.href).pathname + new URL(el.dataset.src ?? '', location.href).search, title: el.dataset.title ?? '', by: el.dataset.by ?? '', cover: el.dataset.cover ?? '', href: el.dataset.href ?? '', ms: Number(el.dataset.ms) || 0 });
export function paintAudio(s: PlayerState) {
  document.querySelectorAll<HTMLElement>('[data-audio]').forEach((el) => {
    const mine = !!s.src && trackOf(el).src === s.src;
    el.dataset.state = mine ? (s.playing ? 'playing' : s.loading ? 'loading' : 'paused') : 'idle';
    const on = el.querySelector<HTMLElement>('[data-fa-on]'), time = el.querySelector<HTMLElement>('[data-fa-time]'), cur = el.querySelector<HTMLElement>('[data-fa-cur]'), seek = el.querySelector<HTMLElement>('[data-fa-seek]');
    const total = (Number(el.dataset.ms) || 0) / 1000;
    const f = mine && s.d ? Math.min(1, s.t / s.d) : 0;
    if (on) on.style.clipPath = `inset(0 ${(100 - f * 100).toFixed(2)}% 0 0)`;
    if (cur) cur.textContent = clock((mine ? s.t : 0) * 1000);
    if (time) time.textContent = mine && (s.t > 0 || s.playing) ? clock(s.t * 1000) : clock(total * 1000);
    if (seek) { seek.setAttribute('aria-valuenow', String(Math.round(mine ? s.t : 0))); seek.setAttribute('aria-valuetext', clock((mine ? s.t : 0) * 1000) + ' of ' + clock(total * 1000)); }
    el.querySelector('.fa__ctl, [data-fa-ctl]')?.setAttribute('aria-label', (mine && s.playing ? 'Pause ' : 'Play ') + (el.dataset.title ?? ''));
  });
}
/**
 * Plays a post's sound from a place in it: a part of the whole (0 to 1), or a moment in milliseconds, which is turned into a
 * part by the length the player itself measured. One that has not started yet starts, and moves as soon as that is known.
 */
function playFrom(el: HTMLElement, to: number | { ms: number }) {
  const p = w.opusPlayer; if (!p) return;
  const part = (d: number) => (typeof to === 'number' ? to : Math.min(1, to.ms / 1000 / d));
  const t = trackOf(el), s = p.state();
  if (s.src === t.src && s.d) { p.seek(part(s.d)); if (!s.playing) p.play(t); return; }
  const on = (e: Event) => { const n = (e as CustomEvent<PlayerState>).detail; if (n.src !== t.src) off(); else if (n.d) { off(); p.seek(part(n.d)); } };
  const off = () => { removeEventListener('opus:player', on); clearTimeout(end); }, end = setTimeout(() => off(), 8000);
  addEventListener('opus:player', on);
  p.play(t);
}
type Talk = HTMLElement & { loadComments?: (post: string) => void; tick?: (s: PlayerState) => void };
function wirePlayer() {
  if (w.__feedPlayerWired) return;
  w.__feedPlayerWired = true;
  window.addEventListener('opus:player', (e) => { const s = (e as CustomEvent<PlayerState>).detail; paintAudio(s); document.querySelectorAll<Talk>('[data-comments]').forEach((b) => b.tick?.(s)); });
  window.addEventListener('opus:going', keepPlace);
  window.addEventListener('opus:page', () => { shownAt = here(); });
  window.addEventListener('opus:put', (e) => { if ((e as CustomEvent<{ how: string }>).detail.how === 'pop') putBack(); });
}

/* ---------- Back returns to the post you left from, however far down it was ----------
 * Leaving a feed keeps what it had loaded, in this tab's memory only and for ten minutes. Back puts the later posts under the
 * fresh first page the server just sent, before the page is scrolled, then lines up the post that was at the top. */
interface Kept { at: number; html: string; next: string; post: string; top: number }
const kept = new Map<string, Kept>();
const here = () => location.pathname + location.search;
/** The address of the page that is showing. On Back the browser's address is already the next page's while this one is still up. */
let shownAt = here();
const liveList = () => document.querySelector<HTMLElement>('[data-feed] [data-feed-list]:not([hidden])');
const topPost = (list: HTMLElement) => [...list.children].find((c): c is HTMLElement => c instanceof HTMLElement && !!c.dataset.key && c.getBoundingClientRect().bottom > 80);
/** Where it stands in the window by layout alone: a page still arriving is drawn a few pixels off. */
const standsAt = (el: HTMLElement) => { let y = -scrollY; for (let e: HTMLElement | null = el; e; e = e.offsetParent as HTMLElement | null) y += e.offsetTop; return y; };
function keepPlace() {
  const list = liveList(), p = list && topPost(list);
  if (!list || !p || !list.offsetParent || list.children.length < 2) return;
  kept.delete(shownAt);
  kept.set(shownAt, { at: Date.now(), html: list.innerHTML, next: list.dataset.next ?? '', post: p.dataset.key!, top: standsAt(p) });
  if (kept.size > 4) kept.delete(kept.keys().next().value!);
}
function putBack() {
  const k = kept.get(here()), list = liveList();
  if (!k || !list || Date.now() - k.at > 600_000) return;
  const tpl = document.createElement('template');
  tpl.innerHTML = k.html;
  // A person's posts read from the middle (post-run.ts) grow at both ends: they come back exactly as they stood.
  if (list.dataset.run !== undefined) list.innerHTML = '';
  const has = new Set([...list.querySelectorAll<HTMLElement>('[data-post]')].map((p) => p.dataset.post));
  tpl.content.querySelectorAll<HTMLElement>('[data-post]').forEach((p) => { if (has.has(p.dataset.post)) p.remove(); });
  // What stands between the posts (people, sounds) is put in again by its own script, never kept as it was.
  tpl.content.querySelectorAll('[data-around]').forEach((r) => r.remove());
  tpl.content.querySelectorAll('details[open]').forEach((d) => d.removeAttribute('open'));
  freshRows(tpl.content);
  list.append(tpl.content);
  if (k.next) list.dataset.next = k.next; else delete list.dataset.next;
  // Counts and new posts may have moved things a little: the post itself decides, once the page has settled.
  addEventListener('opus:page', () => {
    const p = [...list.children].find((c): c is HTMLElement => (c as HTMLElement).dataset?.key === k.post);
    if (p?.isConnected) window.scrollBy({ top: standsAt(p) - k.top, behavior: 'instant' });
  }, { once: true });
}

/* ---------- a control that answers at once and is confirmed after (rules: wish() in src/lib/interact.ts) ---------- */
const wishes = new WeakMap<HTMLElement, Wish<boolean>>();
/** One toggle on a post. `send` says what the server settled on; `n` is the count that goes with it. */
function toggleOf(btn: HTMLElement, labels: [string, string], send: (on: boolean) => Promise<{ on: boolean; n?: number }>, settled?: (on: boolean) => void): Wish<boolean> {
  let w1 = wishes.get(btn);
  if (w1) return w1;
  const on0 = btn.getAttribute('aria-pressed') === 'true', shown = readCount(btn), text = btn.querySelector('[data-n]')?.textContent ?? '';
  // How many others did it. A count shortened to "1.2K" is left as it is until the server says.
  let others = shown !== null ? shown - Number(on0) : text ? null : 0;
  w1 = wish(on0, {
    show: (v) => { btn.setAttribute('aria-pressed', String(v)); btn.setAttribute('aria-label', labels[Number(v)]!); if (others !== null) setCount(btn, others + Number(v)); },
    send: async (v) => { const r = await send(v); if (typeof r.n === 'number') others = r.n - Number(r.on); return r.on; },
    failed: (e) => toast(e.message, true),
    settled: (v) => { if (others !== null) setCount(btn, others + Number(v)); if (v !== last) settled?.(v); last = v; },
  });
  let last = on0;
  wishes.set(btn, w1);
  return w1;
}
function audioClick(t: HTMLElement, e: MouseEvent): boolean {
  const el = t.closest<HTMLElement>('[data-audio]');
  if (!el || !w.opusPlayer) return false;
  if (t.closest('[data-fa-play]')) { w.opusPlayer.toggle(trackOf(el)); return true; }
  const seek = t.closest<HTMLElement>('[data-fa-seek]');
  if (seek) {
    const r = seek.getBoundingClientRect(), f = Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width)));
    if (scrubbed) { scrubbed = false; return true; } // already taken there by the drag that ends in this click
    const s = w.opusPlayer.state();
    // A paused sound is only moved; one that is not the sound in hand starts there.
    if (s.src === trackOf(el).src && s.d) w.opusPlayer.seek(f); else playFrom(el, f);
    return true;
  }
  return false;
}
/** The waveform follows a pointer that is held down and drawn along it, for the sound that is already in hand. */
let scrubbed = false;
function audioDrag(e: PointerEvent) {
  const seek = (e.target as Element | null)?.closest?.<HTMLElement>('[data-fa-seek]'), el = seek?.closest<HTMLElement>('[data-audio]'), p = w.opusPlayer;
  scrubbed = false;
  if (!seek || !el || !p || e.button !== 0 || p.state().src !== trackOf(el).src || !p.state().d) return;
  const x0 = e.clientX, life = new AbortController(), o = { signal: life.signal };
  seek.addEventListener('pointermove', (m) => {
    if (!scrubbed && Math.abs(m.clientX - x0) < 4) return;
    if (!scrubbed) { scrubbed = true; try { seek.setPointerCapture(m.pointerId); } catch { /* gone */ } }
    const r = seek.getBoundingClientRect(); p.seek(Math.max(0, Math.min(1, (m.clientX - r.left) / Math.max(1, r.width))));
  }, o);
  const end = () => { life.abort(); setTimeout(() => { scrubbed = false; }); };
  addEventListener('pointerup', end, o); addEventListener('pointercancel', end, o);
}
function audioKey(e: KeyboardEvent) {
  const seek = (e.target as Element | null)?.closest?.<HTMLElement>('[data-fa-seek]');
  const el = seek?.closest<HTMLElement>('[data-audio]');
  if (!seek || !el || !w.opusPlayer) return;
  const s = w.opusPlayer.state(), mine = s.src === trackOf(el).src;
  if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); w.opusPlayer.toggle(trackOf(el)); return; }
  if (!mine || !s.d) return;
  const step = e.shiftKey ? 15 : 5;
  const to = e.key === 'ArrowRight' ? s.t + step : e.key === 'ArrowLeft' ? s.t - step : e.key === 'Home' ? 0 : e.key === 'End' ? s.d - 1 : null;
  if (to === null) return;
  e.preventDefault();
  w.opusPlayer.seek(Math.max(0, Math.min(1, to / s.d)));
}

/* ---------- a picture, whole ---------- */
export function openPicture(src: string, from: HTMLElement) {
  const d = document.createElement('dialog');
  d.className = 'fpv';
  d.innerHTML = '<img alt="" /><button class="fpv__x" type="button" aria-label="Close"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="1.800" stroke-linecap="round"/></svg></button>';
  d.querySelector('img')!.src = src;
  document.body.append(d);
  const v = viewer(d, d.querySelector('img')!, () => (from.isConnected ? from : null));
  d.addEventListener('click', () => void v.shut());
  d.addEventListener('close', () => { d.remove(); from.focus({ preventScroll: true }); });
  void v.open();
}

/* ---------- several pictures in one post: a row the browser scrolls, with its place said ---------- */
/** Pictures that come back with a page that was left stand at the first one again, and say so. */
export function freshRows(root: ParentNode): void {
  root.querySelectorAll<HTMLElement>('.fp__car[data-at]').forEach((car) => {
    delete car.dataset.at; car.querySelector('[data-car-n]')!.textContent = `1/${car.querySelector('[data-car-row]')!.children.length}`;
    car.querySelectorAll<HTMLElement>('[data-car-go]').forEach((b) => { b.hidden = b.dataset.carGo === '-1'; });
  });
}
let rows = false;
function wireCarousels(): void {
  if (rows) return; rows = true;
  const at = (row: HTMLElement) => Math.round(Math.abs(row.scrollLeft) / Math.max(1, row.clientWidth));
  document.addEventListener('scroll', (e) => {
    const row = e.target as HTMLElement; if (!(row instanceof HTMLElement) || !row.matches('[data-car-row]')) return;
    const car = row.parentElement!, i = at(row), n = row.children.length;
    if (car.dataset.at === String(i)) return; car.dataset.at = String(i);
    car.querySelector('[data-car-n]')!.textContent = `${i + 1}/${n}`;
    const go = [...car.querySelectorAll<HTMLButtonElement>('[data-car-go]')], had = go.find((b) => b === document.activeElement);
    go.forEach((b) => { b.hidden = b.dataset.carGo === '1' ? i === n - 1 : i === 0; });
    if (had?.hidden) go.find((b) => b !== had)!.focus({ preventScroll: true });
  }, { capture: true, passive: true });
  document.addEventListener('click', (e) => {
    const b = (e.target as Element).closest?.<HTMLElement>('[data-car-go]'); if (!b) return;
    const row = b.parentElement!.querySelector<HTMLElement>('[data-car-row]')!;
    row.scrollTo({ left: (at(row) + Number(b.dataset.carGo)) * row.clientWidth, behavior: glide() });
  });
}

/* ---------- following ---------- */
function paintFollow(handle: string, on: boolean) {
  // Every Follow control for this person on the page says the same thing.
  document.querySelectorAll<HTMLElement>(`[data-follow][data-handle="${CSS.escape(handle)}"], [data-act="follow"][data-handle="${CSS.escape(handle)}"]`).forEach((b) => {
    b.setAttribute('aria-pressed', String(on));
    const name = b.dataset.name;
    if (b.matches('.menu__row')) b.textContent = (on ? 'Unfollow ' : 'Follow ') + (b.textContent ?? '').replace(/^(Unfollow|Follow)\s/, '');
    else b.textContent = on ? 'Following' : name ? 'Follow ' + name : 'Follow';
  });
}
const follows = new Map<string, Wish<boolean>>();
/** Follows or unfollows. The controls answer at once; a refusal puts them back and says why. */
export function follow(handle: string, on: boolean, done?: (on: boolean) => void): void {
  let f = follows.get(handle);
  if (!f || (!f.busy && f.confirmed === on)) {
    f = wish(!on, {
      show: (v) => paintFollow(handle, v),
      send: async (v) => (await api<{ following: boolean }>('/api/follow', { json: { handle, on: v } })).following,
      failed: (e) => toast(e.message, true),
      settled: (v) => { if (v === on) done?.(v); },
    });
    follows.set(handle, f);
  }
  f.set(on);
}

/* ---------- comments ---------- */
interface CommentItem { id: string; parent: string | null; moment: number | null; html: string }
function place(list: HTMLElement, c: CommentItem) {
  const tpl = document.createElement('template');
  tpl.innerHTML = c.html.trim();
  const node = tpl.content.firstElementChild as HTMLElement | null;
  if (!node || list.querySelector(`[data-c="${CSS.escape(c.id)}"]`)) return;
  if (c.parent) {
    // After the parent and the replies already under it.
    let after = list.querySelector<HTMLElement>(`[data-c="${CSS.escape(c.parent)}"]`);
    if (after) { while (after.nextElementSibling?.getAttribute('data-parent') === c.parent) after = after.nextElementSibling as HTMLElement; after.after(node); return; }
  }
  list.append(node);
}
/** Wires one comments block (`[data-comments]`) to a post. Used by the sheet and by the post's own page. */
export function bindComments(box: Talk) {
  if (box.dataset.bound) return;
  box.dataset.bound = '1';
  const list = box.querySelector<HTMLElement>('[data-c-list]')!, more = box.querySelector<HTMLButtonElement>('[data-c-more]')!;
  const form = box.querySelector<HTMLFormElement>('[data-c-form]')!, input = form.querySelector<HTMLTextAreaElement>('textarea')!, send = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
  const to = box.querySelector<HTMLElement>('[data-c-to]')!, toName = to.querySelector<HTMLElement>('[data-c-to-name]')!;
  const pin = form.querySelector<HTMLButtonElement>('[data-c-pin]')!;
  let next: string | null = null, parent = '';
  // A comment can point at a moment in the post's sound. The moment offered is the one being heard, and it holds still from
  // the first letter typed: what someone is writing about has passed by the time they finish the sentence.
  let timed = false, held: number | null = null, pinned = false;
  const sound = () => document.querySelector<HTMLElement>(`article[data-post="${CSS.escape(id())}"] [data-audio]`);
  const heard = (s = w.opusPlayer?.state()) => { const el = sound(); return el && s?.src && s.src === trackOf(el).src ? Math.round(s.t * 1000) : 0; };
  const paintPin = (s?: PlayerState) => {
    pin.hidden = !timed || !!parent || !sound() || (!pinned && !(held ?? heard(s))); // nothing heard yet = no moment to name
    if (pin.hidden) return;
    const t = clock(held ?? heard(s));
    if (pin.textContent !== 'At ' + t) { pin.textContent = 'At ' + t; pin.setAttribute('aria-label', 'Pin this comment to ' + t); }
    pin.setAttribute('aria-pressed', String(pinned));
  };
  const unpin = () => { pinned = false; held = null; paintPin(); };
  /** Where comments point, under the waveform of the post that is open. A feed's own sounds stay as they are. */
  const marks = () => {
    const row = sound()?.closest('.pov, .fpg--one') ? sound()!.querySelector('.fa__row') : null;
    return row ? row.querySelector<HTMLElement>('.fa__marks') ?? row.appendChild(Object.assign(document.createElement('div'), { className: 'fa__marks' })) : null;
  };
  /**
   * Draws every pointed comment as its writer's picture under the waveform. Ones that would stand on each other are one
   * picture with a count, and its preview holds them all. Read from the list each time, so the two never disagree.
   */
  let peek: HTMLElement | null = null, peekT = 0, seen = 0;
  const hush = () => { clearTimeout(peekT); peek?.remove(); peek = null; };
  const rowOf = (cid: string) => list.querySelector<HTMLElement>(`[data-c="${CSS.escape(cid)}"]`);
  const go = (cid: string) => {
    const row = rowOf(cid), el = sound(); if (!row || !el) return;
    playFrom(el, { ms: Number(row.querySelector<HTMLElement>('[data-c-at]')?.dataset.cAt) || 0 });
    // Beside the waveform the list goes to the comment; under it, the page stays where the waveform can be seen.
    const scroller = row.closest<HTMLElement>('.pov__talk'); if (!scroller) return;
    const a = row.getBoundingClientRect(), b = scroller.getBoundingClientRect();
    scroller.scrollBy({ top: a.top - b.top - (b.height - a.height) / 2, behavior: glide() });
    row.animate([{ backgroundColor: 'var(--fill-2)', boxShadow: '0 0 0 8px var(--fill-2)' }, { backgroundColor: 'transparent', boxShadow: '0 0 0 8px transparent' }], { duration: 1200, easing: 'ease-out' });
  };
  /** What was said there, over the waveform. The words are in the list for everyone; this is the same thing at a glance. */
  const show = (b: HTMLElement, m: HTMLElement) => {
    if (peek?.dataset.of === b.dataset.mark) { clearTimeout(peekT); return; }
    hush();
    peek = Object.assign(document.createElement('div'), { className: 'fa__peek' }); peek.dataset.of = b.dataset.mark; peek.setAttribute('aria-hidden', 'true');
    for (const cid of b.dataset.mark!.split(' ')) {
      const row = rowOf(cid); if (!row) continue;
      const one = Object.assign(document.createElement('button'), { type: 'button', className: 'fa__said', tabIndex: -1 }), face = row.querySelector('.fc__face')?.firstElementChild?.cloneNode(true);
      const words = row.querySelector('.fc__body')!.cloneNode(true) as HTMLElement; words.querySelector('.fc__at')?.remove();
      const add = (cls: string, text: string) => one.append(Object.assign(document.createElement('span'), { className: cls, textContent: text }));
      if (face) one.append(face);
      add('fa__who', row.querySelector('.fc__name__n')?.textContent ?? ''); add('fa__when', clock(Number(row.querySelector<HTMLElement>('[data-c-at]')?.dataset.cAt))); add('fa__words', words.textContent?.trim() ?? '');
      one.addEventListener('click', (e) => { e.stopPropagation(); go(cid); });
      peek.append(one);
    }
    m.append(peek);
    const half = peek.offsetWidth / 2, x = b.offsetLeft + b.offsetWidth / 2;
    peek.style.left = Math.max(half, Math.min(m.clientWidth - half, x)) - half + 'px';
    peek.style.transformOrigin = `${Math.max(0, Math.min(half * 2, x - Number.parseFloat(peek.style.left)))}px 100%`;
  };
  const later = () => { clearTimeout(peekT); peekT = window.setTimeout(hush, 140); };
  const mark = () => {
    const said = [...list.querySelectorAll<HTMLElement>('.fc [data-c-at]')].map((n) => ({ id: n.closest<HTMLElement>('[data-c]')!.dataset.c!, ms: Number(n.dataset.cAt) }));
    const m = sound()?.querySelector('.fa__marks') || said.length ? marks() : null, ms = Number(sound()?.dataset.ms) || 0;
    if (!m || !ms) return;
    hush(); m.replaceChildren();
    if (!said.length) return;
    m.append(document.createElement('i')); // holds the row's height while it is measured
    seen = m.clientWidth;
    const room = matchMedia('(pointer: coarse)').matches ? 40 : 28;
    for (const g of groupMoments(said, ms, seen, room)) {
      const b = document.createElement('button'), names = g.ids.map((c) => rowOf(c)?.querySelector('.fc__name__n')?.textContent ?? 'Comment'), face = rowOf(g.ids[0]!)?.querySelector('.fc__face')?.firstElementChild?.cloneNode(true);
      b.type = 'button'; b.className = 'fa__mark'; b.dataset.mark = g.ids.join(' '); b.dataset.at = String(g.ms); b.style.left = Math.min(100, (g.ms / ms) * 100) + '%';
      b.setAttribute('aria-label', g.ids.length > 1 ? `${g.ids.length} comments from ${clock(g.ms)}` : `${names[0]} at ${clock(g.ms)}`);
      if (face) b.append(face);
      if (g.ids.length > 1) b.append(Object.assign(document.createElement('span'), { className: 'fa__many', textContent: g.ids.length > 9 ? '9+' : String(g.ids.length) }));
      b.addEventListener('click', (e) => { e.stopPropagation(); show(b, m); go(g.ids[0]!); });
      b.addEventListener('focus', () => { if (b.matches(':focus-visible')) show(b, m); }); b.addEventListener('blur', later);
      m.append(b);
    }
    if (m.dataset.wired) return; m.dataset.wired = '1';
    // A pointer that rests on a picture shows its words, and may move on to them. A finger shows them with the press, until it touches elsewhere.
    m.addEventListener('pointerover', (e) => { if (e.pointerType !== 'mouse') return; const b = (e.target as Element).closest<HTMLElement>('.fa__mark'); if (b) show(b, m); else if ((e.target as Element).closest('.fa__peek')) clearTimeout(peekT); });
    m.addEventListener('pointerout', (e) => { if (e.pointerType === 'mouse' && !(e.relatedTarget as Element | null)?.closest?.('.fa__mark, .fa__peek')) later(); });
    const away = (e: Event) => { if (!m.isConnected) { document.removeEventListener('pointerdown', away, true); return; } if (!m.contains(e.target as Node)) hush(); };
    document.addEventListener('pointerdown', away, true);
    new ResizeObserver(() => { if (m.isConnected && m.clientWidth && Math.abs(m.clientWidth - seen) > 8) mark(); }).observe(m);
  };
  box.tick = (s) => {
    if (!timed) return;
    if (!pinned) paintPin(s);
    const t = heard(s); sound()?.querySelectorAll<HTMLElement>('.fa__mark').forEach((m) => { const d = t - Number(m.dataset.at); m.toggleAttribute('data-now', s.playing && d >= 0 && d < 3500); });
  };
  pin.addEventListener('click', () => { held ??= heard(); pinned = !pinned; if (!pinned && !input.value.trim()) held = null; paintPin(); input.focus(); });
  const id = () => box.dataset.post ?? '', uid = () => box.closest<HTMLElement>('[data-uid]')?.dataset.uid ?? document.querySelector<HTMLElement>('#fd-comments')?.dataset.uid;
  const grow = () => { input.style.height = 'auto'; input.style.height = Math.min(140, input.scrollHeight) + 'px'; send.disabled = !input.value.trim(); };
  const kept = () => { input.value = draft.get(uid(), 'comment.' + id()); grow(); };
  const setReply = (cid: string, name: string) => { parent = cid; to.hidden = !cid; toName.textContent = name; if (cid) { pinned = false; input.focus(); } paintPin(); };
  const load = async (first: boolean) => {
    if (!id()) return;
    const post = id();
    try {
      const r = await api<{ items: CommentItem[]; next: string | null; timed: boolean }>(`/api/posts/${encodeURIComponent(post)}/comments${!first && next ? '?cursor=' + encodeURIComponent(next) : ''}`);
      if (post !== id()) return; // the sheet moved on to another post
      if (first) list.innerHTML = '';
      timed = r.timed; paintPin();
      r.items.forEach((c) => place(list, c)); mark();
      next = r.next; more.hidden = !next; delete box.dataset.state;
    } catch (e) { if (post === id()) delete box.dataset.state; toast((e as Error).message, true); }
  };
  box.loadComments = (post: string) => { box.dataset.post = post; list.innerHTML = ''; timed = false; unpin(); box.dataset.state = 'loading'; next = null; more.hidden = true; setReply('', ''); kept(); void load(true); };
  more.addEventListener('click', () => void load(false));
  to.querySelector('button')?.addEventListener('click', () => setReply('', ''));
  input.addEventListener('input', () => { if (!pinned) { held = input.value.trim() ? held ?? heard() : null; paintPin(); } grow(); draft.set(uid(), 'comment.' + id(), input.value); });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); form.requestSubmit(); } });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const body = input.value.trim();
    if (!body || send.dataset.busy) return;
    send.dataset.busy = '1';
    try {
      const r = await api<CommentItem & { comments: number }>(`/api/posts/${encodeURIComponent(id())}/comments`, { json: { body, parent: parent || undefined, moment: pinned && !parent ? held ?? undefined : undefined } });
      place(list, r); mark();
      draft.set(uid(), 'comment.' + id(), ''); input.value = ''; input.style.height = 'auto'; send.disabled = true; unpin(); setReply('', '');
      list.querySelector(`[data-c="${CSS.escape(r.id)}"]`)?.scrollIntoView({ block: 'nearest', behavior: glide() });
      document.querySelectorAll(`[data-post="${CSS.escape(id())}"] [data-act="comment"]`).forEach((b) => setCount(b, r.comments));
    } catch (err) { toast((err as Error).message, true); }
    delete send.dataset.busy;
  });
  list.addEventListener('click', async (e) => {
    const t = e.target as HTMLElement, row = t.closest<HTMLElement>('[data-c]');
    if (!row) return;
    const at = t.closest<HTMLElement>('[data-c-at]'), el = at && sound();
    if (at) { if (el) playFrom(el, { ms: Number(at.dataset.cAt) }); return; }
    if (t.closest('.menu__row')) row.querySelectorAll('details').forEach((m) => { m.open = false; });
    if (t.closest('[data-c-reply]')) { setReply(row.dataset.parent || row.dataset.c!, 'Replying to ' + (t.closest<HTMLElement>('[data-c-reply]')!.dataset.name ?? '')); return; }
    if (t.closest('[data-c-remove]')) {
      if (!(await confirmSheet({ title: 'Delete this comment?', text: 'Replies to it are removed with it.', yes: 'Delete' }))) return;
      try {
        const r = await api<{ comments: number }>(`/api/posts/${encodeURIComponent(id())}/comments?c=${encodeURIComponent(row.dataset.c!)}`, { method: 'DELETE' });
        void leave([row, ...list.querySelectorAll<HTMLElement>(`[data-parent="${CSS.escape(row.dataset.c!)}"]`)]);
        document.querySelectorAll(`[data-post="${CSS.escape(id())}"] [data-act="comment"]`).forEach((b) => setCount(b, r.comments));
        list.querySelectorAll(`[data-c="${CSS.escape(row.dataset.c!)}"] .fc__at`).forEach((n) => n.remove()); mark();
      } catch (err) { toast((err as Error).message, true); }
    }
  });
  if (box.dataset.post && box.hasAttribute('data-auto')) { kept(); void load(true); }
}

/* ---------- a list of posts: answering them, and more as the end nears ---------- */
export function bindList(root: HTMLElement) {
  if (root.dataset.bound) return;
  root.dataset.bound = '1';
  root.addEventListener('keydown', audioKey);
  root.addEventListener('pointerdown', audioDrag);
  root.addEventListener('click', async (e) => {
    const t = e.target as HTMLElement;
    if (audioClick(t, e)) return;
    const pic = t.closest<HTMLElement>('[data-pic]');
    const art = t.closest<HTMLElement>('article[data-post]');
    // In a feed on a wide screen a post opens where it stands (post-viewer.ts). On its own page, in the viewer and on phones a picture opens alone.
    const opens = !!art && !art.matches('.fp--single') && !art.closest('dialog');
    if (pic) { if (opens && roomy()) openPost(art!); else openPicture(pic.dataset.pic!, pic); return; }
    const fbtn = t.closest<HTMLElement>('[data-follow]');
    if (fbtn) { follow(fbtn.dataset.handle!, fbtn.getAttribute('aria-pressed') !== 'true'); return; }
    const btn = t.closest<HTMLElement>('[data-act]');
    const post = art;
    if (!btn || !post) {
      const menus = !!root.querySelector('details.fp__more[open]');
      if (!t.closest('details.fp__more')) closeMenus(root);
      // The time, the words or the quiet space of a post opens it. A press that was putting a menu away, or choosing words, does only that.
      const door = t.closest<HTMLAnchorElement>('a[data-open]');
      if (!opens || menus || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || (!door && (t.closest('a, button, summary, details, input, iframe, [data-audio], .hl, .fp__acts') || String(getSelection() ?? '')))) return;
      if (roomy()) { e.preventDefault(); openPost(art!); }
      else if (!door && !(window as unknown as { opusGo?: (h: string) => boolean }).opusGo?.(art!.dataset.href!)) location.href = art!.dataset.href!;
      return;
    }
    const id = post.dataset.post!, href = post.dataset.href ?? '/p/' + id, act = btn.dataset.act;
    if (btn.dataset.busy) return;
    const pressed = btn.getAttribute('aria-pressed') === 'true';
    try {
      const say = (json: object) => api<{ liked?: boolean; likes?: number; saved?: boolean }>(`/api/posts/${encodeURIComponent(id)}`, { json });
      if (act === 'like') {
        toggleOf(btn, ['Like', 'Unlike'], async (on) => { const r = await say({ action: 'like', on }); return { on: !!r.liked, n: r.likes }; }).set(!pressed);
        if (!pressed) pop(btn.querySelector('svg'));
        turn(btn.querySelector('[data-n]'), !pressed);
      } else if (act === 'save') {
        toggleOf(btn, ['Save', 'Remove from saved'], async (on) => ({ on: !!(await say({ action: 'save', on })).saved }), (on) => toast(on ? 'Saved' : 'Removed from saved')).set(!pressed);
      } else if (act === 'repost') {
        toggleOf(btn, ['Repost', 'Undo repost'], async (on) => { const r = await api<{ reposted: boolean; reposts?: number }>('/api/posts', { json: { repost: { post: id, on } } }); return { on: r.reposted, n: r.reposts }; }, (on) => toast(on ? 'Reposted' : 'Repost removed')).set(!pressed);
      } else if (act === 'comment') {
        const inline = document.querySelector<HTMLElement>(`[data-comments][data-post="${CSS.escape(id)}"][data-auto] textarea`);
        if (inline) { inline.focus(); return; }
        if (opens && roomy()) { openPost(post, { write: true }); return; }
        const sheet = document.querySelector<HTMLDialogElement>('#fd-comments');
        const box = sheet?.querySelector<HTMLElement & { loadComments?: (p: string) => void }>('[data-comments]');
        if (!sheet || !box) { location.href = href; return; }
        box.loadComments?.(id);
        if (!sheet.open) sheet.showModal();
      } else if (act === 'share' || act === 'copy') {
        const url = new URL(href, location.origin).href;
        closeMenus(root);
        if (act === 'share' && navigator.share) { try { await navigator.share({ url }); } catch { /* dismissed */ } }
        else { await navigator.clipboard.writeText(url); toast('Link copied'); }
      } else if (act === 'follow') {
        closeMenus(root);
        follow(btn.dataset.handle!, !pressed, (on) => toast(on ? 'Following' : 'Unfollowed'));
      } else if (act === 'delete') {
        closeMenus(root);
        if (!(await confirmSheet({ title: 'Delete this post?', text: 'It is removed for everyone, with its pictures and audio.', yes: 'Delete' }))) return;
        btn.dataset.busy = '1';
        await api(`/api/posts/${encodeURIComponent(id)}`, { method: 'DELETE' });
        if (post.classList.contains('fp--single')) { location.href = document.querySelector<HTMLAnchorElement>('.fpg__back')?.getAttribute('href') ?? '/account/world'; return; }
        kept.clear(); postGone(id); await closePost();
        for (const x of document.querySelectorAll<HTMLElement>(`article[data-post="${CSS.escape(id)}"]`)) void leave([x]);
        document.querySelector(`[data-tiles="posts"] [data-key="${CSS.escape(id)}"]`)?.remove();
        toast('Post deleted');
      }
    } catch (err) { toast((err as Error).message, true); }
    delete btn.dataset.busy;
  });

  // A video in a post is played by the shared player code, fetched only where there is one to play.
  if (root.querySelector('[data-hl-play]') || root.querySelector('[data-feed-list]')) void import('@/scripts/highlights').then((m) => m.initHighlights());

  // More posts as the end nears: the page's own cursor, never an offset.
  const sentinel = root.querySelector<HTMLElement>('[data-feed-more]');
  if (!sentinel) return;
  let busy = false, tries = 0, failed = false;
  const word = sentinel.textContent || 'Loading';
  const ask = (text: string, label: string) => { sentinel.innerHTML = '<span></span> <button class="btn-app btn-app--ghost btn-app--sm" type="button"></button>'; sentinel.firstElementChild!.textContent = text; const b = sentinel.querySelector('button')!; b.textContent = label; b.addEventListener('click', () => { failed = false; tries = 0; sentinel.textContent = word; void loadMore(); }); };
  const loadMore = async () => {
    const list = root.querySelector<HTMLElement>('[data-feed-list]:not([hidden])');
    if (!list || busy || failed || !list.dataset.next) return;
    busy = true;
    try {
      const r = await api<{ html: string; next: string | null }>(list.dataset.src + (list.dataset.src!.includes('?') ? '&' : '?') + 'cursor=' + encodeURIComponent(list.dataset.next));
      const tpl = document.createElement('template');
      tpl.innerHTML = r.html;
      // A post already on the page (a repost of something above) is not shown twice.
      tpl.content.querySelectorAll<HTMLElement>('[data-post]').forEach((p) => { if (list.querySelector(`[data-post="${CSS.escape(p.dataset.post!)}"]`)) p.remove(); });
      list.append(tpl.content);
      if (r.next) list.dataset.next = r.next; else delete list.dataset.next;
      if (w.opusPlayer) paintAudio(w.opusPlayer.state());
    } catch { failed = true; ask(navigator.onLine === false ? 'You’re offline.' : 'More posts didn’t load.', 'Try again'); }
    busy = false;
    sync();
    // Still near the end (a short page, or one that held nothing new): look again rather than wait for a scroll.
    if (!failed && !sentinel.hidden && sentinel.getBoundingClientRect().top < innerHeight + 900) { if (++tries < 5) void loadMore(); else { failed = true; ask('', 'Show more'); } } else tries = 0;
  };
  const sync = () => {
    const list = root.querySelector<HTMLElement>('[data-feed-list]:not([hidden])');
    sentinel.hidden = !list?.dataset.next;
    const end = root.querySelector<HTMLElement>('[data-feed-end]');
    if (end) end.hidden = !!list?.dataset.next || !list?.querySelector('[data-post]');
  };
  (root as HTMLElement & { syncFeed?: () => void }).syncFeed = sync;
  new IntersectionObserver((en) => { if (en.some((x) => x.isIntersecting)) void loadMore(); }, { rootMargin: '900px 0px' }).observe(sentinel);
  sync();
}

/* ---------- Home's two tabs ---------- */
function bindTabs(root: HTMLElement) {
  const tabs = [...root.querySelectorAll<HTMLButtonElement>('[data-feed-tab]')];
  if (!tabs.length) return;
  // Each tab keeps its own place. Above the posts the two share the page, so there nothing moves at all.
  const left = new Map<string, number>();
  const pick = async (name: string) => {
    const from = tabs.find((b) => b.getAttribute('aria-selected') === 'true')?.dataset.feedTab, bar = root.querySelector<HTMLElement>('.fd-tabs')!;
    if (from === name) { if (scrollY > 0) window.scrollTo({ top: 0, behavior: glide() }); return; }
    const top = () => { const s = bar.style.position; bar.style.position = 'static'; const y = bar.getBoundingClientRect().top + scrollY; bar.style.position = s; return Math.max(0, y - (parseFloat(getComputedStyle(bar).top) || 0)); };
    const y0 = scrollY, head = top();
    if (from) left.set(from, y0);
    tabs.forEach((b) => { const on = b.dataset.feedTab === name; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; });
    root.querySelectorAll<HTMLElement>('[data-feed-list]').forEach((l) => (l.hidden = l.dataset.tab !== name));
    root.querySelectorAll<HTMLElement>('[data-live-for]').forEach((l) => (l.hidden = l.dataset.liveFor !== name));
    const list = root.querySelector<HTMLElement>(`[data-feed-list][data-tab="${name}"]`);
    const place = () => window.scrollTo({ top: y0 < head ? y0 : Math.max(head, left.get(name) ?? 0), behavior: 'instant' });
    place();
    const u = new URL(location.href);
    if (name === 'for-you') u.searchParams.delete('tab'); else u.searchParams.set('tab', name);
    history.replaceState(history.state, '', u); shownAt = here();
    if (list && !list.dataset.loaded) {
      list.dataset.loaded = '1';
      list.innerHTML = '<div class="fd-more">Loading</div>';
      try {
        const r = await api<{ html: string; next: string | null; count: number }>(list.dataset.src!);
        list.innerHTML = r.html || list.dataset.empty || '';
        if (r.next) list.dataset.next = r.next;
        if (w.opusPlayer) paintAudio(w.opusPlayer.state());
        root.dispatchEvent(new Event('opus:feed-shown'));
      } catch { list.innerHTML = '<div class="state state--plain fd-empty"><h2>The feed didn’t load.</h2><p>Check your connection and try again.</p></div>'; delete list.dataset.loaded; }
    }
    (root as HTMLElement & { syncFeed?: () => void }).syncFeed?.();
    if (tabs.some((b) => b.dataset.feedTab === name && b.getAttribute('aria-selected') === 'true') && Math.abs(scrollY - y0) > 1) place();
  };
  tabs.forEach((b, i) => {
    b.addEventListener('click', () => void pick(b.dataset.feedTab!));
    b.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { const n = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length]!; n.focus(); void pick(n.dataset.feedTab!); } });
  });
}

/* ---------- the composer ---------- */
function bindComposer(sheet: HTMLDialogElement) {
  if (sheet.dataset.bound) return;
  sheet.dataset.bound = '1';
  const $ = <T extends HTMLElement = HTMLElement>(s: string) => sheet.querySelector<T>(s)!;
  const text = $<HTMLTextAreaElement>('[data-new-text]'), count = $('[data-new-count]'), send = $<HTMLButtonElement>('[data-new-send]'), err = $('[data-new-err]');
  const picsBox = $('[data-new-pics]'), picIn = $<HTMLInputElement>('[data-new-pic-in]'), audIn = $<HTMLInputElement>('[data-new-aud-in]');
  const chip = $('[data-new-chip]'), attachBox = $('[data-new-attach]');
  const tools = { pic: $<HTMLButtonElement>('[data-new-pic]'), aud: $<HTMLButtonElement>('[data-new-aud]'), ref: $<HTMLButtonElement>('[data-new-ref]') };
  let pics: { blob: Blob; url: string }[] = [];
  let audio: { file: File; type: string; ms: number; peaks: string | null } | null = null;
  let ref: { kind: string; id: string; title: string; sub: string; cover: string | null } | null = null;
  let busy = false;
  const fail = (m: string) => { err.textContent = m; err.hidden = !m; };
  const cssUrl = (u: string) => 'url("' + u.replace(/["\\()\s]/g, (c) => '%' + c.charCodeAt(0).toString(16)) + '")';
  const sync = () => {
    const n = text.value.length;
    count.textContent = n > POSTS.bodyMax - 80 ? String(POSTS.bodyMax - n) : '';
    count.toggleAttribute('data-over', n > POSTS.bodyMax);
    send.disabled = busy || n > POSTS.bodyMax || (!text.value.trim() && !pics.length && !audio && !ref);
    // A post carries pictures, or one sound, or one shared thing.
    tools.pic.disabled = busy || !!audio || !!ref || pics.length >= POSTS.picsMax;
    tools.aud.disabled = busy || !!pics.length || !!ref || !!audio;
    tools.ref.disabled = busy || !!pics.length || !!audio || !!ref;
  };
  const drawPics = () => {
    picsBox.innerHTML = '';
    pics.forEach((p, i) => {
      const d = document.createElement('div');
      d.className = 'fnew__pic'; d.style.backgroundImage = cssUrl(p.url);
      d.innerHTML = `<button class="fnew__x" type="button" aria-label="Remove picture ${i + 1}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button>`;
      d.querySelector('button')!.addEventListener('click', () => { URL.revokeObjectURL(p.url); pics = pics.filter((x) => x !== p); drawPics(); sync(); });
      picsBox.append(d);
    });
  };
  const X = '<button class="fnew__x" type="button" data-chip-x aria-label="Remove"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button>';
  const drawChip = () => {
    chip.hidden = !audio && !ref;
    if (audio) {
      chip.innerHTML = `<i class="fnew__chip-pic" aria-hidden="true"></i><span class="fnew__chip-t"><input type="text" data-new-title maxlength="${FEED.audioTitleMax}" aria-label="Name this sound" placeholder="Name this sound" /><span>${clock(audio.ms)}</span></span>${X}`;
      chip.querySelector<HTMLInputElement>('[data-new-title]')!.value = audio.file.name.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_]+/g, ' ').trim().slice(0, FEED.audioTitleMax);
    } else if (ref) {
      chip.innerHTML = `<i class="fnew__chip-pic" aria-hidden="true"></i><span class="fnew__chip-t"><b></b><span></span></span>${X}`;
      chip.querySelector('b')!.textContent = ref.title; chip.querySelector('.fnew__chip-t span')!.textContent = ref.sub;
      if (ref.cover) chip.querySelector<HTMLElement>('.fnew__chip-pic')!.style.backgroundImage = cssUrl(ref.cover);
    }
    chip.querySelector('[data-chip-x]')?.addEventListener('click', () => { audio = null; ref = null; drawChip(); sync(); });
  };
  const uid = sheet.dataset.uid, keptLine = $('[data-new-kept]');
  const sentBox = $('[data-new-sent]'), sentT = $('[data-new-sent-t]'), meter = $('[data-new-meter]');
  const progress = (what: string, f: number | null) => { sentBox.hidden = f === null; if (f !== null) { const t = what + ' ' + Math.floor(f * 10) * 10 + '%'; if (sentT.textContent !== t) sentT.textContent = t; meter.style.setProperty('--f', String(f)); } };
  const reset = () => { draft.set(uid, 'post', ''); keptLine.hidden = true; pics.forEach((p) => URL.revokeObjectURL(p.url)); pics = []; audio = null; ref = null; text.value = ''; text.style.height = ''; askB.setAttribute('aria-pressed', 'false'); attachBox.hidden = true; fail(''); drawPics(); drawChip(); sync(); };

  text.addEventListener('input', () => { text.style.height = 'auto'; text.style.height = text.scrollHeight + 'px'; draft.set(uid, 'post', text.value); keptLine.hidden = true; sync(); });
  $('[data-new-drop]').addEventListener('click', () => { reset(); text.focus(); });
  if (!text.value) { text.value = draft.get(uid, 'post'); keptLine.hidden = !text.value; }
  text.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !send.disabled) { e.preventDefault(); send.click(); } });
  tools.pic.addEventListener('click', () => picIn.click());
  tools.aud.addEventListener('click', () => audIn.click());
  picIn.addEventListener('change', async () => {
    fail('');
    const { prepareImage } = await import('./image');
    for (const f of [...(picIn.files ?? [])].slice(0, POSTS.picsMax - pics.length)) {
      try { const blob = await prepareImage(f, POSTS.picSize, 'free'); pics.push({ blob, url: URL.createObjectURL(blob) }); }
      catch (e) { fail((e as Error).message); }
    }
    picIn.value = ''; drawPics(); sync();
  });
  audIn.addEventListener('change', async () => {
    fail('');
    const f = audIn.files?.[0];
    audIn.value = '';
    if (!f) return;
    const { measure, typeOf } = await import('./demo-upload');
    const type = typeOf(f);
    if (!type) return fail('Audio only: MP3, M4A, WAV, FLAC, AIFF or OGG.');
    if (f.size > FEED.audioMaxBytes) return fail('Audio on a post can be up to 10 MB. Longer work belongs in Sounds.');
    tools.aud.dataset.busy = '1';
    const m = await measure(f);
    delete tools.aud.dataset.busy;
    if (!m.ms) return fail('That audio couldn’t be read. Try an MP3, M4A or WAV.');
    if (m.ms > FEED.audioMaxMs) return fail('Audio on a post can be up to 5 minutes. Longer work belongs in Sounds.');
    audio = { file: f, type, ms: m.ms, peaks: m.peaks };
    drawChip(); sync();
  });
  const askB = $<HTMLButtonElement>('[data-new-ask]'), ASK = 'Looking for feedback on this.';
  const paintAsk = () => askB.setAttribute('aria-pressed', String(text.value.includes(ASK)));
  const type = (v: string) => { text.value = v; text.dispatchEvent(new Event('input')); };
  text.addEventListener('input', paintAsk);
  // Asking for ears is a line in their own words, there to be changed, and something to hear. Pressed again, the line goes.
  askB.addEventListener('click', () => {
    if (text.value.includes(ASK)) { type(text.value.replace(ASK, '').replace(/\n{3,}/g, '\n\n').trim()); return; }
    type((text.value.trim() ? text.value.trim() + '\n\n' : '') + ASK);
    if (!audio && !ref && !pics.length && attachBox.hidden) void choose(); else text.focus();
  });
  /** Their own things to share. `want`: one of them, already chosen where the press was (Share, on a Sound). */
  const choose = async (want = '') => {
    attachBox.hidden = false;
    attachBox.innerHTML = '<p class="fnew__none">Loading</p>';
    try {
      const r = await api<{ items: { kind: string; id: string; title: string; sub: string; cover: string | null }[] }>('/api/feed/attach');
      attachBox.innerHTML = '';
      const it0 = want ? r.items.find((x) => x.id === want) : undefined;
      if (it0) { pics.forEach((p) => URL.revokeObjectURL(p.url)); pics = []; audio = null; ref = it0; attachBox.hidden = true; drawPics(); drawChip(); sync(); return; }
      if (!r.items.length) { attachBox.innerHTML = '<p class="fnew__none">Your public sounds and releases appear here to share.</p>'; return; }
      for (const it of r.items) {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'fnew__opt';
        b.innerHTML = '<i aria-hidden="true"></i><span><b></b><small></small></span>';
        b.querySelector('b')!.textContent = it.title; b.querySelector('small')!.textContent = it.sub;
        if (it.cover) b.querySelector<HTMLElement>('i')!.style.backgroundImage = cssUrl(it.cover);
        b.addEventListener('click', () => { ref = it; attachBox.hidden = true; drawChip(); sync(); });
        attachBox.append(b);
      }
    } catch (e) { attachBox.innerHTML = ''; attachBox.hidden = true; fail((e as Error).message); }
  };
  tools.ref.addEventListener('click', () => { if (!attachBox.hidden) attachBox.hidden = true; else void choose(); });
  sheet.addEventListener('opus:attach', (e) => void choose((e as CustomEvent<string>).detail));

  send.addEventListener('click', async () => {
    if (busy || send.disabled) return;
    busy = true; send.dataset.busy = '1'; fail(''); sync();
    let id = '';
    try {
      const title = chip.querySelector<HTMLInputElement>('[data-new-title]')?.value.trim() ?? '';
      const made = await api<{ id: string; draft: boolean }>('/api/posts', { json: {
        body: text.value, pics: pics.length,
        audio: audio ? { ms: audio.ms, peaks: audio.peaks, title } : undefined,
        ref: ref ? { kind: ref.kind, id: ref.id } : undefined,
      } });
      id = made.id;
      // How much has really gone, across every picture: bytes, not a guess.
      const all = pics.reduce((n, p) => n + p.blob.size, 0); let gone = 0;
      for (const p of pics) { await sendBody(`/api/posts/${id}`, 'PUT', p.blob.type || 'image/jpeg', p.blob, (f) => progress(pics.length > 1 ? 'Sending pictures' : 'Sending picture', (gone + f * p.blob.size) / all)); gone += p.blob.size; }
      if (audio) await sendBody(`/api/posts/${id}?audio=1`, 'PUT', audio.type, audio.file, (f) => progress('Sending audio', f));
      if (made.draft) await api(`/api/posts/${id}`, { json: { action: 'publish' } });
      // The post itself, arriving at the top of the feed, is the confirmation.
      const list = document.querySelector<HTMLElement>('[data-feed-list][data-own]:not([hidden])') ?? document.querySelector<HTMLElement>('[data-feed-list][data-own]');
      if (list) {
        const r = await api<{ html: string }>('/api/feed?post=' + encodeURIComponent(id)).catch(() => null);
        if (r?.html) { list.querySelector('.fd-empty')?.remove(); list.insertAdjacentHTML('afterbegin', r.html); list.firstElementChild?.scrollIntoView({ block: 'center', behavior: glide() }); }
      } else { toast('Posted'); window.dispatchEvent(new CustomEvent('opus:posted', { detail: { id } })); }
      reset();
      sheet.close();
    } catch (e) {
      fail((e as Error).message);
      // A post that did not finish leaves nothing behind.
      if (id) void api(`/api/posts/${id}`, { method: 'DELETE' }).catch(() => {});
    }
    busy = false; delete send.dataset.busy; progress('', null); sync();
  });
  // Opening puts the cursor in the words.
  new MutationObserver(() => { if (sheet.open) setTimeout(() => { text.focus(); paintAsk(); if (text.value) { text.style.height = 'auto'; text.style.height = text.scrollHeight + 'px'; sync(); } }, 60); }).observe(sheet, { attributes: true, attributeFilter: ['open'] });
  sync();
}

/** Wire everything feed-shaped on this page. Safe to call again after the page changes. */
/** Sounds somewhere that is not a feed (Search): play in place, through the same player. */
export function listenIn(root: HTMLElement): void {
  wirePlayer();
  root.addEventListener('click', (e) => { if (audioClick(e.target as HTMLElement, e)) e.preventDefault(); });
  if (w.opusPlayer) paintAudio(w.opusPlayer.state());
}
export function initFeed(): void {
  wireCarousels();
  wirePlayer();
  initTiles();
  document.querySelectorAll<HTMLElement>('[data-feed]').forEach((root) => { bindList(root); bindTabs(root); });
  document.querySelectorAll<HTMLElement>('[data-comments]').forEach(bindComments);
  const composer = document.querySelector<HTMLDialogElement>('#fd-new');
  if (composer) bindComposer(composer);
  if (w.opusPlayer) paintAudio(w.opusPlayer.state());
}
