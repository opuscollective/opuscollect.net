/**
 * Feature guidance in the browser: draws the one item `pick` allows (src/lib/guide.ts has the list and the rules),
 * positions hints against their anchor, and remembers what a member put away (this device at once, their account
 * through /api/guide, so a dismissal follows them to their other devices).
 *
 * A hint is a spotlight (Bogo 2026-12-24: "blur out everything on the screen... literally hone in on that feature"):
 * the page is dimmed and blurred except the one control, which keeps working, with "Skip tips" on every hint.
 *
 * Other code may call:
 *   opusGuide.show(item)            show one now if the pacing rules allow (returns false if not shown)
 *   opusGuide.show(item, true)      the member asked for it ("What's new"): skip the pacing rules
 *   opusGuide.dismiss(id, version)  remember it as seen
 *   opusGuide.isSeen(id, version)
 *   opusGuide.reset()               forget everything (Settings, "Show tips again")
 */
import { GUIDES, SETTLE_MS, cleanSeen, eligible, mayShow, mergeSeen, pick, seen, type GuideContext, type GuideItem, type Seen } from '@/lib/guide';

interface Store { seen: Seen; shown: number[]; first: number; views: Record<string, number> }
const KEY = 'opus.guide.v1';
const MAX_VIEWS = 3; // shown this many times without an answer = stop asking

const load = (): Store => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '{}');
    return { seen: cleanSeen(v.seen), shown: Array.isArray(v.shown) ? v.shown.filter((n: unknown) => typeof n === 'number').slice(-10) : [], first: typeof v.first === 'number' ? v.first : Date.now(), views: v.views && typeof v.views === 'object' ? v.views : {} };
  } catch { return { seen: {}, shown: [], first: Date.now(), views: {} }; }
};
let store = load();
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch { /* private mode: this visit only */ } };

const phone = () => matchMedia('(max-width: 960px)').matches;
const member = () => document.documentElement.classList.contains('is-signed-in');

function visible(el: Element | null): el is HTMLElement {
  if (!(el instanceof HTMLElement)) return false;
  const r = el.getBoundingClientRect();
  if (r.width < 8 || r.height < 8) return false;
  if (r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) return false;
  const cs = getComputedStyle(el);
  return cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) > 0.05;
}
function anchorOf(item: GuideItem): HTMLElement | null {
  if (!item.anchor) return null;
  for (const el of Array.from(document.querySelectorAll(item.anchor))) if (visible(el)) return el;
  return null;
}

/** Busy = leave them alone: music, a call, an upload, typing, a dialog, the drawer or Messages open. */
export function busy(): boolean {
  const d = document;
  if (d.querySelector('form [data-save], .pe-actions, .mb-actions, .hw__actions, .st-actions, dialog[open], .mk:not([hidden]), #rail-search.is-open, [data-uploading], .is-uploading, .hint:not([hidden]), .world__preview.is-open')) return true;
  if (d.documentElement.matches('.msh-open, .kb-open, .drawer-open')) return true;
  for (const m of Array.from(d.querySelectorAll('audio, video'))) if (!(m as HTMLMediaElement).paused) return true;
  const a = d.activeElement;
  if (a && (a.matches('input, textarea, select') || (a as HTMLElement).isContentEditable)) return true;
  if (location.pathname.startsWith('/sessions/') && /[?&]call=/.test(location.search)) return true;
  return d.visibilityState !== 'visible';
}

const context = (): GuideContext => ({
  path: location.pathname, phone: phone(), days: Math.floor((Date.now() - store.first) / 86_400_000),
  seen: store.seen, shown: store.shown, now: Date.now(), busy: busy(), has: (i) => !!anchorOf(i),
});

let live: HTMLElement | null = null;
function say(text: string) {
  if (!live) { live = document.createElement('div'); live.className = 'sr-only'; live.setAttribute('role', 'status'); live.setAttribute('aria-live', 'polite'); document.body.append(live); }
  live.textContent = ''; setTimeout(() => { if (live) live.textContent = text; }, 60);
}

function remember(item: Pick<GuideItem, 'id' | 'version'>) {
  store.seen[item.id] = Math.max(store.seen[item.id] ?? 0, item.version);
  save();
  if (member()) fetch('/api/guide', { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ seen: { [item.id]: item.version } }) }).catch(() => { /* kept on this device; sent again with the next dismissal */ });
}
/** "Skip tips": every tip there is, not only the tour, is put away, on this device and on the account, in one request. */
function skipTips() {
  const all: Seen = {};
  for (const i of GUIDES) { all[i.id] = i.version; store.seen[i.id] = Math.max(store.seen[i.id] ?? 0, i.version); }
  save();
  if (member()) fetch('/api/guide', { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ seen: all }) }).catch(() => { /* kept on this device */ });
}
function counted(item: GuideItem) {
  store.shown = [...store.shown.filter((t) => Date.now() - t < 86_400_000), Date.now()];
  store.views[item.id] = (store.views[item.id] ?? 0) + 1;
  if (store.views[item.id] >= MAX_VIEWS) remember(item); else save();
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);
let closeCurrent: (() => void) | null = null;

/* ---------- hint ---------- */
function showHint(item: GuideItem, anchor: HTMLElement) {
  const h = document.createElement('div');
  const id = 'guide-' + item.id;
  h.className = 'hint m-essential'; h.id = id;
  h.setAttribute('role', 'dialog'); h.setAttribute('aria-modal', 'true'); h.setAttribute('aria-labelledby', id + '-t'); h.setAttribute('aria-describedby', id + '-b');
  h.innerHTML = '<i class="hint__arrow" aria-hidden="true"></i><h3 id="' + id + '-t">' + esc(item.title) + '</h3><p id="' + id + '-b">' + esc(item.body) + '</p>'
    + '<div class="hint__acts">' + '<button type="button" class="hint__btn hint__btn--quiet" data-guide-skip>Skip tips</button>' + (item.go ? '<a class="hint__btn" href="' + esc(item.go.href) + '" data-guide-go>' + esc(item.go.label) + '</a>' : '<button type="button" class="hint__btn" data-guide-x>Got it</button>') + '</div>';
  // The spotlight: one blurred layer with a hole cut where the control is (the hole takes no clicks, so the control
  // still works) and a ring that lands on it. The corner follows the control's own.
  const veil = document.createElement('div'), ring = document.createElement('i');
  veil.className = 'spot m-essential'; ring.className = 'spot__ring m-essential'; ring.setAttribute('aria-hidden', 'true');
  const corner = parseFloat(getComputedStyle(anchor).borderTopLeftRadius) || 0;
  document.body.append(veil, ring, h);
  anchor.setAttribute('aria-details', id);
  anchor.setAttribute('data-guide-on', '');
  const arrow = h.querySelector('.hint__arrow') as HTMLElement;

  const place = () => {
    if (!anchor.isConnected || !visible(anchor)) { h.hidden = veil.hidden = ring.hidden = true; return; }
    h.hidden = veil.hidden = ring.hidden = false;
    const a = anchor.getBoundingClientRect(), w = h.offsetWidth, ht = h.offsetHeight, gap = 20, pad = 12;
    const o = 8, X = a.left - o, Y = a.top - o, W = a.width + o * 2, H = a.height + o * 2, R = Math.min((corner || 8) + o, W / 2, H / 2);
    const arc = (x: number, y: number) => 'A' + R + ' ' + R + ' 0 0 1 ' + x + ' ' + y;
    veil.style.clipPath = 'path(evenodd, "M0 0H' + innerWidth + 'V' + innerHeight + 'H0Z M' + (X + R) + ' ' + Y + 'H' + (X + W - R) + arc(X + W, Y + R) + 'V' + (Y + H - R) + arc(X + W - R, Y + H) + 'H' + (X + R) + arc(X, Y + H - R) + 'V' + (Y + R) + arc(X + R, Y) + 'Z")';
    ring.style.cssText = 'left:' + X + 'px;top:' + Y + 'px;width:' + W + 'px;height:' + H + 'px;border-radius:' + R + 'px';
    // Beside a tall, narrow thing on the left edge (the rail): to its right. Otherwise below, else above.
    const side = a.left < 40 && a.width < 320 && innerWidth - a.right > w + gap + pad && innerWidth > 960;
    let x: number, y: number;
    if (side) {
      x = a.right + gap; y = Math.min(Math.max(pad, a.top + a.height / 2 - 28), innerHeight - ht - pad);
      arrow.style.cssText = 'left:-5px;top:' + Math.round(Math.min(Math.max(14, a.top + a.height / 2 - y - 6), ht - 26)) + 'px';
      h.style.setProperty('--hint-from', '0px');
    } else {
      const below = innerHeight - a.bottom > ht + gap + pad || a.top < ht + gap + pad;
      x = Math.min(Math.max(pad, a.left + a.width / 2 - w / 2), innerWidth - w - pad);
      y = below ? a.bottom + gap : a.top - ht - gap;
      const ax = Math.round(Math.min(Math.max(16, a.left + a.width / 2 - x - 6), w - 28));
      arrow.style.cssText = 'left:' + ax + 'px;' + (below ? 'top:-5px' : 'bottom:-5px');
      h.style.setProperty('--hint-from', below ? '-6px' : '6px');
    }
    h.style.left = Math.round(x) + 'px'; h.style.top = Math.round(y) + 'px';
  };
  let raf = 0;
  const move = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(place); };
  place();
  addEventListener('scroll', move, { passive: true, capture: true });
  addEventListener('resize', move);

  // Every way a hint goes away runs close(), so its Escape, scroll and resize listeners never outlive it: Got it,
  // Skip tips, the blurred page, Escape, using the anchor, following its link, guide.close() (another guide, leaving the page) and the
  // anchor itself leaving the page or no longer being drawn (a list re-drawn, Back from Sessions), checked once a second.
  const watch = setInterval(() => { if (!anchor.getClientRects().length) close(false); }, 1000);
  const close = (keep: boolean) => {
    clearInterval(watch);
    removeEventListener('scroll', move, { capture: true } as EventListenerOptions);
    removeEventListener('resize', move);
    document.removeEventListener('keydown', key);
    anchor.removeEventListener('click', used);
    anchor.removeAttribute('aria-details'); anchor.removeAttribute('data-guide-on');
    h.remove(); ring.remove(); closeCurrent = null;
    veil.classList.add('is-out'); setTimeout(() => veil.remove(), 160);
    if (keep) remember(item);
  };
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { e.stopPropagation(); close(true); anchor.focus?.(); return; }
    if (e.key !== 'Tab') return; // what is blurred is not reachable by keyboard either
    const b = Array.from(h.querySelectorAll<HTMLElement>('button, a')), i = b.indexOf(document.activeElement as HTMLElement);
    e.preventDefault(); (i < 0 ? b[e.shiftKey ? 0 : b.length - 1] : b[(i + (e.shiftKey ? -1 : 1) + b.length) % b.length])?.focus();
  };
  const used = () => close(true);
  // A press on the blurred page puts the tip away; the page behind does not scroll under it.
  veil.addEventListener('click', () => close(true));
  for (const el of [veil, h]) for (const t of ['wheel', 'touchmove']) el.addEventListener(t, (e) => e.preventDefault(), { passive: false });
  h.addEventListener('click', (e) => { const t = e.target as Element; if (t.closest('[data-guide-x]')) close(true);
    else if (t.closest('[data-guide-skip]')) { close(false); skipTips(); } // one request: two at once could overwrite each other
    // After the click, so the link (which must still be in the page to be followed) does its job first.
    else if (t.closest('[data-guide-go]')) { remember(item); setTimeout(() => close(false), 0); } });
  document.addEventListener('keydown', key);
  anchor.addEventListener('click', used);
  closeCurrent = () => close(false);
  h.tabIndex = -1; h.focus({ preventScroll: true });
  say('Tip. ' + item.title + '. ' + item.body);
}

/* ---------- announcement ---------- */
function showAnnounce(item: GuideItem): boolean {
  const slot = (item.anchor && document.querySelector(item.anchor)) || document.querySelector('[data-guide-slot]');
  const host = slot || document.querySelector('main .pg, main .app__wrap');
  if (!host) return false;
  const a = document.createElement('aside');
  a.className = 'announce'; a.setAttribute('aria-label', 'New on Opus');
  a.innerHTML = '<span class="announce__new">New</span><div class="announce__t"><h3>' + esc(item.title) + '</h3><p>' + esc(item.body) + '</p>'
    + (item.go ? '<a class="announce__go" href="' + esc(item.go.href) + '" data-guide-go>' + esc(item.go.label) + '</a>' : '') + '</div>'
    + '<button type="button" class="announce__x" aria-label="Dismiss"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>';
  if (slot) slot.append(a); else { const head = host.querySelector(':scope > .pg-head, :scope > header'); if (head) head.after(a); else host.prepend(a); }
  const close = (keep: boolean) => { a.classList.add('is-out'); setTimeout(() => a.remove(), 170); closeCurrent = null; if (keep) remember(item); };
  a.addEventListener('click', (e) => { const t = e.target as Element; if (t.closest('.announce__x')) close(true); else if (t.closest('[data-guide-go]')) remember(item); });
  closeCurrent = () => close(false);
  return true;
}

/* ---------- introduction ---------- */
function showIntro(item: GuideItem) {
  const d = document.createElement('dialog');
  d.className = 'sheet'; d.setAttribute('aria-labelledby', 'guide-' + item.id + '-t');
  d.innerHTML = '<div class="sheet__head"><h2 id="guide-' + item.id + '-t">' + esc(item.title) + '</h2></div><div class="sheet__body"><p>' + esc(item.body) + '</p></div>'
    + '<div class="sheet__foot">' + (item.go ? '<button type="button" class="btn-app btn-app--ghost" data-sheet-close>Not now</button><a class="btn-app" href="' + esc(item.go.href) + '">' + esc(item.go.label) + '</a>' : '<button type="button" class="btn-app" data-sheet-close autofocus>Got it</button>') + '</div>';
  document.body.append(d);
  d.addEventListener('close', () => { remember(item); d.remove(); closeCurrent = null; });
  d.showModal();
  closeCurrent = () => d.close();
}

function draw(item: GuideItem): boolean {
  if (closeCurrent) return false;
  if (item.kind === 'hint') { const a = anchorOf(item); if (!a) return false; showHint(item, a); }
  else if (item.kind === 'announce') { if (!showAnnounce(item)) return false; }
  else showIntro(item);
  counted(item);
  return true;
}

export const guide = {
  show(item: GuideItem, asked = false): boolean {
    if (!asked && (seen(store.seen, item) || !mayShow(context(), item.tour) || !eligible(item, { ...context(), has: (i) => i.kind !== 'hint' || !!anchorOf(i) }))) return false;
    return draw(item);
  },
  dismiss(id: string, version = 1) { remember({ id, version }); },
  isSeen(id: string, version = 1) { return seen(store.seen, { id, version }); },
  async reset() { store = { seen: {}, shown: [], first: store.first, views: {} }; save(); try { await fetch('/api/guide', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ reset: true }) }); } catch { /* this device is reset */ } },
  close() { closeCurrent?.(); },
};

export function initGuide(): void {
  (window as unknown as { opusGuide: typeof guide }).opusGuide = guide;
  if (!member()) return;
  save(); // keeps `first`
  // Quiet dots: a mark on the anchor, no pop-up.
  for (const i of GUIDES) if (i.quiet && eligible(i, context())) anchorOf(i)?.setAttribute('data-guide-dot', '');
  // A tour cue that is due here but held back (too soon after the last one, or the member is busy) is tried again for
  // a minute, so walking briskly from place to place doesn't skip any.
  let again = 0, tries = 0;
  const run = () => {
    clearTimeout(again);
    const c = context(), item = pick(GUIDES, c);
    if (item) draw(item);
    else if (tries++ < 10 && GUIDES.some((i) => i.tour && eligible(i, c))) again = window.setTimeout(run, 6000);
  };
  const start = async () => {
    // Once a visit, learn what this member already put away on another device.
    try {
      if (!sessionStorage.getItem('opus.guide.sync')) {
        const r = await fetch('/api/guide', { headers: { accept: 'application/json' } });
        if (r.ok) { store.seen = mergeSeen(store.seen, cleanSeen((await r.json()).seen)); save(); sessionStorage.setItem('opus.guide.sync', '1'); }
      }
    } catch { /* offline: this device's memory is used */ }
    run();
  };
  setTimeout(start, SETTLE_MS);
  // Leaving the page with guidance up puts it away without counting as an answer.
  addEventListener('pagehide', () => closeCurrent?.());
  // Members move between places without a load (soft-nav.ts), and World turns into Sessions in place: put away what
  // was up and look again once the new place has settled.
  const later = () => { clearTimeout(again); tries = 0; again = window.setTimeout(run, SETTLE_MS); };
  addEventListener('opus:going', () => { clearTimeout(again); closeCurrent?.(); });
  addEventListener('opus:page', later);
  addEventListener('opus:sessions', () => { closeCurrent?.(); later(); });
}
