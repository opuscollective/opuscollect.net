/**
 * Profile Highlights in the browser: play a video in place, the expanded viewer, and the owner's manager.
 * Rules and markup: src/lib/highlights.ts. Look: src/styles/highlights.css.
 *
 * Nothing of a provider's is loaded until a press. The player is an iframe whose address Opus builds from a checked
 * id (YouTube's privacy-enhanced host); it talks to this page through YouTube's documented messages only, which is
 * how a refusal becomes a designed fallback and how one sound at a time is kept: starting a video pauses Opus's
 * player and any other video, and starting a sound pauses the video.
 */
import { HIGHLIGHT_CAPTION_MAX, HIGHLIGHT_MAX, HIGHLIGHT_TITLE_MAX, KIND_LABEL, highlightsHtml, move, ordered, recognise, stillPath, isVimeoId, vimeoEmbed, vimeoWatch, youtubeEmbed, youtubeError, youtubeWatch, type DrawOptions, type HighlightItem } from '@/lib/highlights';
import { esc } from '@/lib/html';
import { engine } from '@/scripts/sound/player';

const YT_ORIGIN = 'https://www.youtube-nocookie.com', VM_ORIGIN = 'https://player.vimeo.com';
const watchOn = (id: string, start: number) => isVimeoId(id) ? { href: vimeoWatch(id), name: 'Vimeo' } : { href: youtubeWatch(id, start), name: 'YouTube' };
const X = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
const CHEV = (d: 'l' | 'r') => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d === 'l' ? 'm14.5 6-6 6 6 6' : 'm9.5 6 6 6-6 6'}"/></svg>`;
const OUT = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 16 16 8M9.5 8H16v6.5"/></svg>';

// ---- Players. Every live iframe is known here, so one can be told to stop when something else starts.

interface Live { frame: HTMLElement; iframe: HTMLIFrameElement; id: string; start: number; playing: boolean; poll: number }
const live = new Set<Live>();
const post = (p: Live, func: string) => { try { if (isVimeoId(p.id)) p.iframe.contentWindow?.postMessage(JSON.stringify({ method: func === 'pauseVideo' ? 'pause' : 'play' }), VM_ORIGIN); else p.iframe.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args: [] }), YT_ORIGIN); } catch { /* gone */ } };
export function pauseVideos(except?: Live): void { for (const p of live) if (p !== except && p.playing) post(p, 'pauseVideo'); }

function fallback(p: Live, code: number): void {
  const why = youtubeError(code);
  stop(p);
  p.frame.dataset.state = 'error';
  const box = document.createElement('div');
  box.className = 'hl__fall';
  box.innerHTML = `<p>${esc(why.line)}</p><a class="btn-app btn-app--sm" href="${esc(watchOn(p.id, p.start).href)}" target="_blank" rel="noopener">Watch on ${watchOn(p.id, p.start).name} ${OUT}</a>`;
  p.frame.querySelector('.hl__fall')?.remove();
  p.frame.append(box);
}
function stop(p: Live): void {
  clearInterval(p.poll);
  p.iframe.remove();
  live.delete(p);
  if (p.frame.dataset.state !== 'error') delete p.frame.dataset.state;
}
/** Take every player out of `root` (a closing viewer, a list about to be re-drawn). */
export function stopVideos(root: ParentNode = document): void { for (const p of [...live]) if (root.contains(p.frame)) { stop(p); p.frame.querySelector('.hl__fall')?.remove(); } }

let listening = false;
function listen(): void {
  if (listening) return;
  listening = true;
  const started = (p: Live) => { clearInterval(p.poll); if (engine.playing) engine.pause(); (window as unknown as { opusPlayer?: { pause(): void } }).opusPlayer?.pause(); document.querySelectorAll<HTMLMediaElement>('audio, video').forEach((m) => { if (!m.paused) m.pause(); }); pauseVideos(p); };
  // Vimeo's documented player messages: play, pause, ended and error, once we have said we are listening.
  window.addEventListener('message', (e) => {
    if (e.origin !== VM_ORIGIN) return;
    const p = [...live].find((x) => x.iframe.contentWindow === e.source);
    if (!p) return;
    let d: { event?: string };
    try { d = typeof e.data === 'string' ? JSON.parse(e.data) : e.data; } catch { return; }
    if (d?.event === 'error') { fallback(p, 101); return; }
    if (d?.event === 'play' || d?.event === 'playing') { p.playing = true; p.frame.dataset.state = 'playing'; started(p); }
    if (d?.event === 'pause' || d?.event === 'ended' || d?.event === 'finish') { p.playing = false; p.frame.dataset.state = d.event === 'pause' ? 'paused' : 'ended'; }
  });
  window.addEventListener('opus:player', (e) => { if ((e as CustomEvent<{ playing: boolean }>).detail.playing) pauseVideos(); });
  window.addEventListener('message', (e) => {
    if (e.origin !== YT_ORIGIN || typeof e.data !== 'string') return;
    const p = [...live].find((x) => x.iframe.contentWindow === e.source);
    if (!p) return;
    let d: { event?: string; info?: unknown };
    try { d = JSON.parse(e.data); } catch { return; }
    if (d.event === 'onError') { fallback(p, Number(d.info)); return; }
    const state = d.event === 'onStateChange' ? Number(d.info) : d.event === 'infoDelivery' && d.info && typeof d.info === 'object' ? Number((d.info as { playerState?: unknown }).playerState ?? NaN) : NaN;
    if (Number.isNaN(state)) return;
    p.playing = state === 1 || state === 3;
    p.frame.dataset.state = state === 1 ? 'playing' : state === 0 ? 'ended' : state === 2 ? 'paused' : p.frame.dataset.state ?? 'loading';
    if (state === 1) started(p);
  });
  // One sound at a time: Opus's own player, or any audio element on the page, starting stops a video.
  engine.addEventListener('change', () => { if (engine.playing) pauseVideos(); });
  document.addEventListener('play', () => pauseVideos(), true);
}

/** Put the official player into a frame (`.hl__frame` or the viewer's stage) and start it. */
export function playIn(frame: HTMLElement, id: string, start = 0, title = 'Video'): void {
  listen();
  const had = [...live].find((p) => p.frame === frame);
  if (had) stop(had);
  frame.querySelector('.hl__fall')?.remove();
  const iframe = document.createElement('iframe');
  iframe.className = 'hl__player';
  iframe.title = title;
  iframe.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
  iframe.allowFullscreen = true;
  iframe.referrerPolicy = 'strict-origin-when-cross-origin'; // YouTube refuses a player that arrives with no referrer
  iframe.src = isVimeoId(id) ? vimeoEmbed(id, { start }) : youtubeEmbed(id, { start, origin: location.origin });
  const p: Live = { frame, iframe, id, start, playing: false, poll: 0 };
  frame.dataset.state = 'loading';
  iframe.addEventListener('load', () => {
    if (isVimeoId(id)) {
      for (const value of ['play', 'pause', 'ended', 'error']) try { iframe.contentWindow?.postMessage(JSON.stringify({ method: 'addEventListener', value }), VM_ORIGIN); } catch { /* gone */ }
      if (frame.dataset.state === 'loading') frame.dataset.state = 'ready';
      return;
    }
    // YouTube's handshake: say we are listening (until it answers), then ask for state and errors.
    const hello = () => { try { iframe.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), YT_ORIGIN); for (const ev of ['onStateChange', 'onError']) iframe.contentWindow?.postMessage(JSON.stringify({ event: 'command', func: 'addEventListener', args: [ev], id: 1, channel: 'widget' }), YT_ORIGIN); } catch { /* gone */ } };
    hello();
    let n = 0;
    p.poll = window.setInterval(() => { if (++n > 20) clearInterval(p.poll); else hello(); }, 500);
    if (frame.dataset.state === 'loading') frame.dataset.state = 'ready';
  });
  live.add(p);
  frame.append(iframe);
  if (engine.playing) engine.pause();
  (window as unknown as { opusPlayer?: { pause(): void } }).opusPlayer?.pause();
  pauseVideos(p);
}

// ---- The viewer: one dark stage for any playable highlight, with the still as its light.

interface Viewable { id: string; start: number; tall: boolean; title: string; caption: string; meta: string; href: string }
let viewer: HTMLDialogElement | null = null, viewing: Viewable[] = [], at = 0, opener: HTMLElement | null = null;

function viewableOf(li: HTMLElement): Viewable | null {
  const id = li.dataset.hlId;
  if (!id) return null;
  const start = Number(li.dataset.hlStart) || 0;
  return { id, start, tall: 'hlTall' in li.dataset, title: li.querySelector('.hl__t')?.textContent ?? '', caption: li.querySelector('.hl__c')?.textContent ?? '', meta: li.querySelector('.hl__m')?.textContent ?? '', href: watchOn(id, start).href };
}
function show(i: number): void {
  if (!viewer) return;
  at = (i + viewing.length) % viewing.length;
  const v = viewing[at]!, stage = viewer.querySelector<HTMLElement>('.hlv__stage')!;
  stopVideos(viewer);
  stage.toggleAttribute('data-tall', v.tall);
  viewer.querySelector<HTMLElement>('.hlv__light')!.style.backgroundImage = `url("${stillPath(v.id)}")`;
  viewer.querySelector('.hlv__t')!.textContent = v.title;
  const c = viewer.querySelector<HTMLElement>('.hlv__c')!; c.textContent = v.caption; c.hidden = !v.caption;
  viewer.querySelector('.hlv__m')!.textContent = v.meta;
  const out = viewer.querySelector<HTMLAnchorElement>('.hlv__out')!; out.href = v.href; out.firstChild!.textContent = 'Watch on ' + watchOn(v.id, 0).name + ' ';
  viewer.querySelectorAll<HTMLElement>('.hlv__nav').forEach((b) => { b.hidden = viewing.length < 2; });
  playIn(stage, v.id, v.start, v.title);
}
function openViewer(list: Viewable[], i: number, from: HTMLElement): void {
  if (!viewer) {
    viewer = document.createElement('dialog');
    viewer.className = 'hlv';
    viewer.setAttribute('aria-label', 'Highlight');
    viewer.innerHTML = `<div class="hlv__light" aria-hidden="true"></div>`
      + `<button type="button" class="hlv__x" data-hlv-close aria-label="Close">${X}</button>`
      + `<button type="button" class="hlv__nav hlv__nav--p" data-hlv-step="-1" aria-label="Previous highlight">${CHEV('l')}</button>`
      + `<button type="button" class="hlv__nav hlv__nav--n" data-hlv-step="1" aria-label="Next highlight">${CHEV('r')}</button>`
      + `<div class="hlv__in"><div class="hlv__stage hl__frame"></div>`
      + `<div class="hlv__w"><div><h2 class="hlv__t"></h2><p class="hlv__c"></p><p class="hlv__m"></p></div><a class="hlv__out" target="_blank" rel="noopener">Watch on YouTube ${OUT}</a></div></div>`;
    document.body.append(viewer);
    viewer.addEventListener('click', (e) => {
      const el = e.target as HTMLElement;
      const step = el.closest<HTMLElement>('[data-hlv-step]');
      if (step) show(at + Number(step.dataset.hlvStep));
      else if (el.closest('[data-hlv-close]') || el === viewer || el.classList.contains('hlv__in')) viewer!.close();
    });
    viewer.addEventListener('keydown', (e) => { if (viewing.length > 1 && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) show(at + (e.key === 'ArrowLeft' ? -1 : 1)); });
    viewer.addEventListener('close', () => { stopVideos(viewer!); opener?.focus(); });
  }
  viewing = list; opener = from;
  viewer.showModal();
  show(i);
}

// ---- Wiring: one delegated listener for every list on the page.

let wired = false;
export function initHighlights(): void {
  if (wired) return;
  wired = true;
  document.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-hl-play]');
    if (!btn) return;
    const li = btn.closest<HTMLElement>('.hl'), id = li?.dataset.hlId;
    if (!li || !id) return;
    e.preventDefault();
    if (li.classList.contains('hl--lead')) { playIn(btn, id, Number(li.dataset.hlStart) || 0, li.querySelector('.hl__t')?.textContent ?? 'Video'); return; }
    const cards = [...(li.closest('[data-hls]')?.querySelectorAll<HTMLElement>('.hl[data-hl-id]') ?? [li])];
    const list = cards.map(viewableOf).filter(Boolean) as Viewable[];
    openViewer(list, Math.max(0, cards.indexOf(li)), btn);
  });
  // A still YouTube doesn't have: the card keeps its shape on a quiet plate.
  document.addEventListener('error', (e) => { const img = e.target as HTMLElement; if (img instanceof HTMLImageElement && img.classList.contains('hl__img') && !img.closest('.pt')) { img.closest('.hl__frame')?.classList.add('hl__frame--plate'); img.remove(); } }, true);
}

// ---- The owner's manager: add by pasting a link, caption, pin, reorder, remove. Saving is the caller's.

export interface ManagerOptions {
  items: HighlightItem[];
  /** Called with the cleaned list. Resolve to keep the sheet open on failure (throw with a message for the member). */
  save: (items: HighlightItem[]) => Promise<void> | void;
  /** Ask the server what a link is (title, channel). Optional: without it a card is drawn from the link alone. */
  lookup?: (url: string) => Promise<{ title?: string; author?: string; state?: string } | null>;
}
const UP = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 14 6-6 6 6"/></svg>';
const DOWN = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 10 6 6 6-6"/></svg>';
const PIN = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 4h6l-1 5 3 3v2H7v-2l3-3zM12 14v6"/></svg>';
const BIN = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12"/></svg>';

export function openManager(o: ManagerOptions): void {
  let items: HighlightItem[] = o.items.filter((x) => recognise(x.url)).map((x) => ({ ...x }));
  document.getElementById('hl-manage')?.remove();
  const d = document.createElement('dialog');
  d.className = 'sheet sheet--wide hlm'; d.id = 'hl-manage';
  d.setAttribute('aria-labelledby', 'hlm-h');
  d.innerHTML = `<div class="sheet__head"><h2 id="hlm-h">Highlights</h2><button type="button" class="icon-btn" data-hlm-close aria-label="Close">${X}</button></div>`
    + `<div class="sheet__body"><form class="hlm__add" novalidate><label class="sr-only" for="hlm-url">Paste a link</label>`
    + `<input class="input" id="hlm-url" type="url" inputmode="url" autocomplete="off" placeholder="Paste a YouTube or Vimeo link" maxlength="500" />`
    + `<button class="btn-app" type="submit">Add</button></form><p class="hlm__say" role="status" aria-live="polite"></p><ol class="hlm__list" role="list"></ol></div>`
    + `<div class="sheet__foot"><button type="button" class="btn-app btn-app--ghost" data-hlm-close>Cancel</button><button type="button" class="btn-app" data-hlm-save>Save</button></div>`;
  document.body.append(d);
  const list = d.querySelector<HTMLElement>('.hlm__list')!, say = d.querySelector<HTMLElement>('.hlm__say')!, url = d.querySelector<HTMLInputElement>('#hlm-url')!;
  const tell = (line: string, bad = false) => { say.textContent = line; say.classList.toggle('is-bad', bad); };

  const draw = (focus?: { i: number; what: string }) => {
    list.innerHTML = items.map((x, i) => {
      const r = recognise(x.url)!;
      const pic = r.playable && r.id ? `<img src="${esc(stillPath(r.id))}" alt="" loading="lazy" />` : '';
      return `<li class="hlm__row" data-i="${i}">`
        + `<div class="hlm__pic${pic ? '' : ' hlm__pic--plate'}">${pic}</div>`
        + `<div class="hlm__f"><input class="input" data-f="title" value="${esc(x.title)}" maxlength="${HIGHLIGHT_TITLE_MAX}" placeholder="Title" aria-label="Title" />`
        + `<input class="input" data-f="caption" value="${esc(x.caption ?? '')}" maxlength="${HIGHLIGHT_CAPTION_MAX}" placeholder="Caption (optional)" aria-label="Caption" />`
        + `<p class="hlm__src">${esc(r.source)}${r.provider !== 'link' ? ' · ' + esc(KIND_LABEL[r.kind]) : ''}${r.playable ? ' · plays on Opus' : ' · opens ' + esc(r.source)}</p></div>`
        + `<div class="hlm__acts"><button type="button" class="icon-btn" data-a="pin" aria-pressed="${x.pinned ? 'true' : 'false'}" aria-label="${x.pinned ? 'Unpin' : 'Pin'} ${esc(x.title || 'highlight')}" title="${x.pinned ? 'Pinned' : 'Pin'}">${PIN}</button>`
        + `<button type="button" class="icon-btn" data-a="up" aria-label="Move up"${i === 0 ? ' disabled' : ''}>${UP}</button>`
        + `<button type="button" class="icon-btn" data-a="down" aria-label="Move down"${i === items.length - 1 ? ' disabled' : ''}>${DOWN}</button>`
        + `<button type="button" class="icon-btn" data-a="remove" aria-label="Remove ${esc(x.title || 'highlight')}">${BIN}</button></div></li>`;
    }).join('');
    url.disabled = items.length >= HIGHLIGHT_MAX;
    if (focus) (list.querySelector<HTMLElement>(`[data-i="${focus.i}"] [data-a="${focus.what}"]:not(:disabled)`) ?? list.querySelector<HTMLElement>(`[data-i="${focus.i}"] [data-a]:not(:disabled)`))?.focus();
  };

  d.querySelector('form')!.addEventListener('submit', async (e) => {
    e.preventDefault();
    const raw = url.value.trim(), r = recognise(raw);
    if (!raw) return;
    if (!r) { tell('That doesn’t look like a link.', true); return; }
    if (items.some((x) => x.url === r.href)) { tell('That link is already a highlight.', true); return; }
    if (items.length >= HIGHLIGHT_MAX) { tell('A profile holds ' + HIGHLIGHT_MAX + ' highlights.', true); return; }
    const item: HighlightItem = { title: '', url: r.href };
    items = [item, ...items];
    url.value = '';
    tell(r.playable ? 'YouTube ' + KIND_LABEL[r.kind].toLowerCase() + ' recognised.' : 'Added as a link to ' + r.source + '.');
    draw();
    list.querySelector<HTMLInputElement>('[data-f="title"]')?.focus();
    if (o.lookup && r.provider === 'youtube') {
      const found = await o.lookup(r.href).catch(() => null);
      if (!found || !items.includes(item)) return;
      const input = list.querySelector<HTMLInputElement>(`[data-i="${items.indexOf(item)}"] [data-f="title"]`);
      if (found.title && !item.title && input && !input.value) { item.title = found.title.slice(0, HIGHLIGHT_TITLE_MAX); input.value = item.title; input.select(); }
      if (found.state === 'restricted') tell('Its owner doesn’t allow playing on other sites. It will open on YouTube.');
      else if (found.state === 'unavailable') tell('YouTube says this video is private or removed.', true);
    }
  });
  list.addEventListener('input', (e) => {
    const f = e.target as HTMLInputElement, i = Number(f.closest<HTMLElement>('[data-i]')?.dataset.i);
    const x = items[i]; if (!x) return;
    if (f.dataset.f === 'title') x.title = f.value; else if (f.dataset.f === 'caption') { if (f.value.trim()) x.caption = f.value; else delete x.caption; }
  });
  list.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-a]'), i = Number(b?.closest<HTMLElement>('[data-i]')?.dataset.i);
    if (!b || !items[i]) return;
    const a = b.dataset.a!;
    if (a === 'pin') { const on = !items[i]!.pinned; items.forEach((x) => delete x.pinned); if (on) items[i]!.pinned = true; draw({ i, what: 'pin' }); }
    else if (a === 'up') { items = move(items, i, i - 1); draw({ i: i - 1, what: 'up' }); }
    else if (a === 'down') { items = move(items, i, i + 1); draw({ i: i + 1, what: 'down' }); }
    else if (a === 'remove') { items.splice(i, 1); tell('Removed. Save to keep the change.'); draw({ i: Math.min(i, items.length - 1), what: 'remove' }); }
  });
  d.addEventListener('click', async (e) => {
    const el = e.target as HTMLElement;
    if (el.closest('[data-hlm-close]')) { d.close(); return; }
    const save = el.closest<HTMLButtonElement>('[data-hlm-save]');
    if (!save) return;
    save.dataset.busy = ''; save.disabled = true;
    try { await o.save(items.map((x) => ({ ...x, title: x.title.trim() }))); d.close(); }
    catch (err) { tell(err instanceof Error && err.message ? err.message : 'That didn’t save. Try again.', true); }
    finally { delete save.dataset.busy; save.disabled = false; }
  });
  d.addEventListener('close', () => d.remove());
  draw();
  d.showModal();
  url.focus();
}

/** Re-draw a section's list after a change (the same markup the server draws). */
export function redraw(host: HTMLElement, items: readonly HighlightItem[], o: DrawOptions = {}): void {
  stopVideos(host);
  host.innerHTML = highlightsHtml(ordered(items), o);
}
