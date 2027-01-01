/**
 * A post, opened where it stands (docs/post-viewer.md): the work on a dark stage, the conversation beside it. Wide
 * screens only; on phones a post opens as its own page and comments stay a sheet.
 *
 * It is the same post, not a copy: the article itself is taken out of the feed and put back where it was, so a like, a
 * count, a carousel's place and a sound that is playing are one thing in both places. A profile's tile has no article on
 * the page, so that one is fetched, and the tiles beside it are one press away. While it is open the address is the
 * post's own; Back, Escape and the quiet space around the work all close it.
 */
import { bindComments, bindList, paintAudio, playing } from './feed';
import { WAVE_ALL, waveHtml } from '@/lib/feed-html';
import { HOME, TRAVEL, arriveFrom, onScreen, over, spot, type Spot } from './interact/object';
import { softLight } from './ambient';
import { dur, motion } from '@/lib/motion';

/** Room for a stage and a conversation side by side. */
export const roomy = () => matchMedia('(min-width: 961px) and (min-height: 480px)').matches;

interface Open {
  post: HTMLElement;
  /** The article's own children, in order, to be put back. */
  parts: ChildNode[];
  /** What stands where the post was in its feed; none for a tile. */
  hold: HTMLElement | null;
  /** Where the work stood inside the post, from the post's own corner. */
  from: Spot | null;
  tile: HTMLElement | null;
}
let d: HTMLDialogElement | null = null, side: HTMLElement, now: Open | null = null, shutting: Promise<void> | null = null, turn = 0;
const q = <T extends HTMLElement = HTMLElement>(s: string, root: ParentNode = d!) => root.querySelector<T>(s)!;
const icon = (p: string) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${p}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
/** Moved without being restarted where the browser can: a video that is playing carries on. */
const put = (to: HTMLElement, n: ChildNode, before: ChildNode | null = null) => {
  const t = to as HTMLElement & { moveBefore?: (n: Node, b: Node | null) => void };
  if (t.moveBefore && n.isConnected && to.isConnected) t.moveBefore(n, before); else to.insertBefore(n, before);
};
/** What travels between the two places: a sound's cover, else the picture, carousel or video itself. */
const work = (post: HTMLElement) => post.querySelector<HTMLElement>('.fa__cover, .fr__cover') ?? post.querySelector<HTMLElement>('.fp__media > * > .fp__pic, .fp__media > *');

function build(): HTMLDialogElement {
  const el = document.createElement('dialog');
  el.className = 'pov';
  el.innerHTML = `<button class="pov__b pov__x" type="button" data-pov-x aria-label="Close" title="Close">${icon('M6 6l12 12M18 6L6 18')}</button>`
    + `<button class="pov__b pov__go" type="button" data-pov-go="-1" aria-label="Previous post" hidden>${icon('M15 5l-7 7 7 7')}</button>`
    + `<button class="pov__b pov__go" type="button" data-pov-go="1" aria-label="Next post" hidden>${icon('M9 5l7 7-7 7')}</button>`
    + '<div class="pov__in" data-pov-in></div>';
  side = document.createElement('section');
  side.className = 'pov__side'; side.setAttribute('aria-label', 'Conversation'); side.setAttribute('data-comments', ''); side.setAttribute('data-auto', '');
  side.innerHTML = '<div class="pov__who"></div><div class="pov__talk"><div class="pov__say"></div></div><div class="pov__foot"></div>';
  // The comments block every post uses, in two parts: the list scrolls, the field stays in reach.
  const kit = document.querySelector<HTMLElement>('#fd-comments'), box = kit?.querySelector('[data-comments]')?.cloneNode(true) as HTMLElement | undefined;
  box?.querySelector('[data-c-list]')?.replaceChildren();
  box?.querySelectorAll(':scope > :is(.fcs__list, .fcs__none, .fcs__more)').forEach((c) => q('.pov__talk', side).append(c));
  box?.querySelectorAll(':scope > :is(.fcs__to, .fcs__form)').forEach((c) => q('.pov__foot', side).append(c));
  el.dataset.uid = kit?.dataset.uid ?? '';
  document.body.append(el);
  el.append(side); bindComments(side); side.remove();
  bindList(el);

  // Whatever closes it (Escape, Back, the scrim) goes the same way. ui.ts calls close() on Back.
  el.close = () => void closePost();
  el.addEventListener('cancel', (e) => { if (e.target === el) { e.preventDefault(); void closePost(); } });
  el.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    if (t.closest('[data-pov-x]') || t.matches('.pov, .pov__in, .pov__stage, .fp__media')) { void closePost(); return; }
    const go = t.closest<HTMLElement>('[data-pov-go]'); if (go) { void step(Number(go.dataset.povGo)); return; }
    // A link leads on: the post goes back to its place first, so the sound carries on and Back returns here.
    const a = t.closest<HTMLAnchorElement>('a[href]');
    if (!a || e.defaultPrevented || a.target || a.origin !== location.origin || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault(); e.stopPropagation();
    const own = now && new URL(now.post.dataset.href ?? '', location.href).pathname === a.pathname;
    if (own) return; // the post that is already open
    void (async () => {
      const back = new Promise<void>((r) => { addEventListener('popstate', () => r(), { once: true }); setTimeout(r, 400); });
      await closePost(true); await back;
      if (!(window as unknown as { opusGo?: (h: string) => boolean }).opusGo?.(a.href)) location.href = a.href;
    })();
  });
  el.addEventListener('keydown', (e) => {
    if ((e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') || e.altKey || e.metaKey || e.ctrlKey || (e.target as Element).closest('textarea, input, [data-fa-seek], .menu')) return;
    const by = e.key === 'ArrowRight' ? 1 : -1, row = el.querySelector<HTMLElement>('[data-car-row]'), at = row ? Math.round(row.scrollLeft / Math.max(1, row.clientWidth)) + by : -1;
    if (row && at >= 0 && at < row.children.length) row.scrollTo({ left: at * row.clientWidth, behavior: motion() === 'fluid' ? 'smooth' : 'auto' });
    else if (now?.tile) void step(by); else return;
    e.preventDefault();
  });
  // Left some other way with the post still out of its feed: it is put back before the feed is filed away (feed.ts).
  addEventListener('opus:going', () => { if (now) { restore(); HTMLDialogElement.prototype.close.call(el); } }, { capture: true });
  return el;
}

/** Arranges a post for the viewer: the work on the stage, everything else beside it. */
function compose(post: HTMLElement): ChildNode[] {
  const parts = [...post.childNodes], one = (s: string) => parts.find((n): n is HTMLElement => n instanceof HTMLElement && n.matches(s));
  const media = one('.fp__media'), row = media?.querySelector<HTMLElement>('[data-car-row]'), at = row ? Math.round(row.scrollLeft / Math.max(1, row.clientWidth)) : 0;
  put(q('[data-pov-in]'), post);
  post.classList.add('fp--open'); post.classList.toggle('fp--words', !media);
  if (media) {
    const stage = Object.assign(document.createElement('div'), { className: 'pov__stage' });
    post.append(stage); put(stage, media);
    const sound = media.querySelector<HTMLElement>('[data-audio]'), cover = sound?.dataset.cover;
    if (sound?.dataset.peaks && !sound.querySelector('.fa__bars--x')) {
      const peaks = sound.dataset.peaks.split(',').map(Number), wave = sound.querySelector('.fa__wave')!;
      wave.insertAdjacentHTML('afterbegin', waveHtml(peaks, WAVE_ALL, 'x')); wave.querySelector('[data-fa-on]')!.insertAdjacentHTML('beforeend', waveHtml(peaks, WAVE_ALL, 'x', 'fa__bars--on'));
    }
    if (cover) void softLight(cover).then((v) => { if (v) stage.style.setProperty('--light', `url(${v})`); });
  }
  post.append(side);
  const who = q('.pov__who', side), say = q('.pov__say', side), foot = q('.pov__foot', side);
  for (const s of ['.fp__face', '.fp__head']) { const n = one(s); if (n) who.append(n); }
  for (const s of ['.fp__via', '.fp__body']) { const n = one(s); if (n) say.append(n); }
  const acts = one('.fp__acts'); if (acts) foot.prepend(acts);
  q('.pov__talk', side).scrollTop = 0;
  if (row) row.scrollTo({ left: at * row.clientWidth, behavior: 'instant' });
  const s = playing(); if (s) paintAudio(s);
  (side as HTMLElement & { loadComments?: (id: string) => void }).loadComments?.(post.dataset.post!);
  return parts;
}
/** Puts the post back exactly as it stood. */
function restore(): void {
  if (!now) return;
  const { post, parts, hold } = now; now = null; turn++;
  const row = post.querySelector<HTMLElement>('[data-car-row]'), at = row ? Math.round(row.scrollLeft / Math.max(1, row.clientWidth)) : 0;
  post.querySelectorAll('.fa__marks, .fa__bars--x').forEach((m) => m.remove());
  closeMenus(post);
  if (hold?.isConnected) { put(hold.parentElement!, post, hold); hold.remove(); } else post.remove();
  side.remove(); side.dataset.post = '';
  for (const n of parts) put(post, n);
  post.querySelector(':scope > .pov__stage')?.remove();
  post.classList.remove('fp--open', 'fp--words');
  if (row) row.scrollTo({ left: at * row.clientWidth, behavior: 'instant' });
}
const closeMenus = (root: ParentNode) => root.querySelectorAll<HTMLDetailsElement>('details[open]').forEach((m) => { m.open = false; });

/** Shows it: the work travels from where it was, the conversation comes in beside it. */
function arrive(from: Spot | null): void {
  if (motion() !== 'fluid') return;
  const w = now!.post.querySelector('.pov__stage') ? work(now!.post) : null;
  d!.animate([{ backgroundColor: 'rgb(0 0 0 / 0)' }, { backgroundColor: getComputedStyle(d!).backgroundColor }], { duration: dur(240), easing: 'ease-out' });
  if (w && from && onScreen(from)) arriveFrom(w, from, 320);
  else w?.animate([{ opacity: 0, transform: 'scale(.97)' }, { opacity: 1, transform: 'none' }], { duration: dur(240), easing: TRAVEL });
  side.animate([{ opacity: 0, transform: now!.post.matches('.fp--words') ? 'translateY(10px)' : 'translateX(24px)' }, { opacity: 1, transform: 'none' }], { duration: dur(280), easing: TRAVEL });
  const rest = now!.post.querySelector('.fa__t'); rest?.animate([{ opacity: 0 }, { opacity: 0, offset: 0.3 }, { opacity: 1 }], { duration: dur(320) });
}
/** The address is the post's own while it is open, so it can be copied, shared and reloaded. */
const address = (href: string) => { try { history.replaceState(history.state, '', href); } catch { /* sandboxed frame */ } };

/** Opens a post from a feed. `write` puts the cursor in the comment field. */
export function openPost(post: HTMLElement, o: { write?: boolean } = {}): void {
  if (now || shutting) return;
  d ??= build();
  const w = work(post), b = post.getBoundingClientRect(), from = w ? spot(w) : null;
  const hold = document.createElement('div');
  hold.className = 'pov-hold'; hold.style.height = b.height + 'px'; hold.dataset.key = post.dataset.key ?? '';
  closeMenus(post);
  d.showModal();
  post.before(hold);
  now = { post, parts: [], hold, from: from && { ...from, x: from.x - b.left, y: from.y - b.top }, tile: null };
  d.setAttribute('aria-label', `Post by ${post.querySelector('.fp__name__n')?.textContent ?? ''}`);
  now.parts = compose(post);
  nav(); address(post.dataset.href!); arrive(from); first(o.write);
}
const first = (write = false) => { if (write) q<HTMLTextAreaElement>('textarea', side).focus({ preventScroll: true }); else { d!.tabIndex = -1; d!.focus({ preventScroll: true }); } };

/* ---------- from a profile's grid ---------- */
const idOf = (tile: HTMLElement) => /^\/p\/([\w-]+)/.exec(tile.querySelector('.pt__a')?.getAttribute('href') ?? '')?.[1] ?? '';
const got = new Map<string, Promise<HTMLElement | null>>();
/** The post behind a tile, asked of the server each time it is opened: a like on it is never an old one. */
function fetchPost(id: string): Promise<HTMLElement | null> {
  let p = got.get(id);
  if (!p) {
    p = fetch('/api/feed?post=' + encodeURIComponent(id), { credentials: 'same-origin' }).then(async (r) => {
      if (!r.ok) return null;
      const t = document.createElement('template'); t.innerHTML = ((await r.json()) as { html: string }).html;
      return t.content.querySelector<HTMLElement>('article[data-post]');
    }).catch(() => null);
    got.set(id, p); setTimeout(() => got.delete(id), 15_000);
  }
  return p;
}
const beside = (tile: HTMLElement, by: number) => { let n: Element | null = tile; do n = by > 0 ? n.nextElementSibling : n.previousElementSibling; while (n && ((n as HTMLElement).hidden || !n.matches('.pt--post'))); return n as HTMLElement | null; };
function nav(): void {
  d!.querySelectorAll<HTMLButtonElement>('[data-pov-go]').forEach((b) => { b.hidden = !now?.tile || !beside(now.tile, Number(b.dataset.povGo)); });
}
async function step(by: number): Promise<void> {
  const tile = now?.tile && beside(now.tile, by); if (!tile) return;
  const at = ++turn, id = idOf(tile), post = await fetchPost(id);
  if (!post || at !== turn || !now || shutting) { if (!post && at === turn) lost(); return; }
  restore(); got.delete(id);
  now = { post: document.adoptNode(post), parts: [], hold: null, from: null, tile };
  now.parts = compose(now.post);
  nav(); address(now.post.dataset.href!); first();
  if (motion() === 'fluid') now.post.animate([{ opacity: 0, transform: `translateX(${by * 14}px)` }, { opacity: 1, transform: 'none' }], { duration: dur(200), easing: TRAVEL });
  tile.scrollIntoView({ block: 'nearest' });
  const ahead = beside(tile, by); if (ahead) void fetchPost(idOf(ahead));
}
const lost = () => (window as unknown as { opusToast?: (t: string, o?: object) => void }).opusToast?.('That post didn’t open. Try again.', { error: true });
let asked = '';
async function openTile(tile: HTMLElement): Promise<void> {
  const id = idOf(tile); if (!id || asked === id || now || shutting) return;
  asked = id; const post = await fetchPost(id); if (asked !== id) return; asked = '';
  if (!post || !tile.isConnected || now || document.querySelector('dialog[open]')) { if (!post) lost(); return; }
  d ??= build(); got.delete(id);
  const from = spot(tile.querySelector('.pt__p')!);
  d.showModal();
  now = { post: document.adoptNode(post), parts: [], hold: null, from: null, tile };
  d.setAttribute('aria-label', `Post by ${post.querySelector('.fp__name__n')?.textContent ?? ''}`);
  now.parts = compose(now.post);
  nav(); address(now.post.dataset.href!);
  // A picture that is not here yet has no size to travel to.
  const pic = now.post.querySelector<HTMLImageElement>('.pov__stage .fp__pic img');
  if (pic && !(pic.complete && pic.naturalWidth) && !pic.hasAttribute('width')) { pic.loading = 'eager'; await Promise.race([pic.decode().catch(() => undefined), new Promise((r) => setTimeout(r, 200))]); if (!now || now.tile !== tile) return; }
  arrive(from); first();
}

/* ---------- closing ---------- */
/** Puts the post back where it was. `still` skips the way back, when the page is about to change. */
export function closePost(still = false): Promise<void> {
  if (!d?.open || !now) return shutting ?? Promise.resolve();
  if (shutting) return shutting;
  return (shutting = (async () => {
    const el = d!, { post, hold, from, tile } = now!;
    if (!still && motion() === 'fluid') {
      const w = post.querySelector('.pov__stage') ? work(post) : null, h = hold?.getBoundingClientRect();
      const home: Spot | null = tile ? (tile.isConnected ? spot(tile.querySelector('.pt__p')!) : null) : from && h ? { ...from, x: from.x + h.left, y: from.y + h.top } : null;
      [el, side, post, w].forEach((n) => n?.getAnimations().forEach((a) => a.cancel()));
      const runs = [
        el.animate([{ backgroundColor: getComputedStyle(el).backgroundColor }, { backgroundColor: 'rgb(0 0 0 / 0)' }], { duration: dur(240), easing: 'ease-out', fill: 'forwards' }),
        side.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: w ? 'translateX(16px)' : 'translateY(8px)' }], { duration: dur(160), easing: 'ease-out', fill: 'forwards' }),
      ];
      el.classList.add('is-closing');
      post.querySelector('.fa__t')?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: dur(120), fill: 'forwards' });
      if (w) {
        const at = spot(w);
        runs.push(w.animate([{ transform: 'none', clipPath: `inset(0px round ${at.r}px)` }, home && onScreen(home) && at.w ? over(at, home) : { opacity: 0, transform: 'scale(.96)' }], { duration: dur(260), easing: HOME, fill: 'forwards' }));
      }
      await Promise.race([Promise.allSettled(runs.map((a) => a.finished)), new Promise((r) => setTimeout(r, 420))]);
      post.querySelectorAll('.fa__t').forEach((n) => n.getAnimations().forEach((a) => a.cancel()));
      if (w) w.getAnimations().forEach((a) => a.cancel());
      side.getAnimations().forEach((a) => a.cancel());
    }
    const href = tile?.querySelector<HTMLElement>('.pt__a') ?? post.querySelector<HTMLElement>('a[data-open]');
    restore();
    HTMLDialogElement.prototype.close.call(el);
    el.getAnimations().forEach((a) => a.cancel()); el.classList.remove('is-closing');
    href?.focus({ preventScroll: true });
    shutting = null;
  })());
}

let wired = false;
/** A profile's tiles open in place on a wide screen; the link under them still leads to the post's own page. */
export function initTiles(): void {
  if (wired) return; wired = true;
  document.addEventListener('click', (e) => {
    const a = (e.target as Element | null)?.closest?.<HTMLElement>('[data-tiles="posts"] .pt--post .pt__a');
    if (!a || !roomy() || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.closest('.is-arranging')) return;
    e.preventDefault();
    try { sessionStorage.removeItem('opus.grid'); } catch { /* nothing was kept */ }
    void openTile(a.closest<HTMLElement>('.pt--post')!);
  });
}
