/**
 * Live status on cards, in the browser: the Online dot and the note bubble on people, Open now / Closed on studios.
 * Any element with `data-pid="<profile id>"` gets `data-online` and, inside its `[data-face]`, a dot and a bubble;
 * any element with `data-sid="<studio id>"` gets its `[data-hours]` filled. Facts come from GET /api/status
 * (src/server/status.ts), asked again every two minutes while the page is visible, which is also what keeps the
 * signed-in viewer themselves showing as online. Nothing is drawn for offline, no note, or no hours.
 * In Session (Opus Presence): a member in a live Session gets `data-creating` and a red ring on their circle, named
 * for screen readers and on hover ("In Session · <name>", "Hosting · <name>", "In a private Session"). An element
 * with `data-presence-line` inside the card is filled with the same words. Members only; the server sends only what
 * this viewer may see (src/server/presence.ts `marksFor`).
 */
import { presenceLabel, type SessionMark } from '@/lib/session-room';
interface Live { online: string[]; notes: Record<string, string>; open: Record<string, boolean>; creating?: Record<string, SessionMark>; modes?: Record<string, 'dnd' | 'idle'> }
let live: Live | null = null, at = 0, started = false;
const subs = new Set<() => void>();

async function pull() {
  try { const r = await fetch('/api/status', { credentials: 'same-origin' }); if (r.ok) { live = (await r.json()) as Live; at = Date.now(); subs.forEach((f) => f()); } } catch { /* offline: keep what we have */ }
}

/** How many of these people show as online to this viewer. Invisible members are never in the answer at all. */
export const onlineAmong = (ids: string[]): number => { const on = new Set(live?.online); return ids.filter((i) => on.has(i)).length; };

/** Draw the current status onto everything under `root`. Safe to call after every re-render. */
export function decorate(root: ParentNode = document) {
  if (!live) return;
  const on = new Set(live.online);
  root.querySelectorAll<HTMLElement>('[data-pid]').forEach((el) => {
    const id = el.dataset.pid!, face = el.matches('[data-face]') ? el : el.querySelector<HTMLElement>('[data-face]');
    el.toggleAttribute('data-online', on.has(id));
    if (!face) return;
    let dot = face.querySelector<HTMLElement>(':scope > .st-dot');
    if (on.has(id) && !dot) { dot = document.createElement('i'); dot.className = 'st-dot'; dot.title = 'Online'; face.append(dot); const sr = document.createElement('span'); sr.className = 'sr-only'; sr.textContent = 'Online'; dot.append(sr); }
    else if (!on.has(id)) dot?.remove();
    // Do Not Disturb and Away: the same dot, said differently (told about connections only).
    const mode = live!.modes?.[id] ?? '', word = mode === 'dnd' ? 'Do Not Disturb' : mode === 'idle' ? 'Away' : 'Online';
    if (dot && dot.title !== word) { dot.title = word; dot.firstElementChild!.textContent = word; if (mode) dot.dataset.mode = mode; else delete dot.dataset.mode; }
    const c = live!.creating?.[id];
    el.toggleAttribute('data-creating', !!c);
    let ring = face.querySelector<HTMLElement>(':scope > .st-live');
    if (c) {
      const label = presenceLabel(c) + (c.k ? ' · Locked' : '');
      // A slot for the words, where a card has one ("In Session · Late Night Recording" under the name).
      el.querySelectorAll<HTMLElement>('[data-presence-line]').forEach((n) => { n.hidden = false; n.replaceChildren(Object.assign(document.createElement('i'), { className: 'live-dot' }), document.createTextNode(label)); if (n instanceof HTMLAnchorElement) { if (c.s) n.href = '/sessions/' + c.s; else n.removeAttribute('href'); } });
      if (!ring) { ring = document.createElement('i'); ring.className = 'st-live'; const sr = document.createElement('span'); sr.className = 'sr-only'; ring.append(sr); face.append(ring); }
      if (ring.title !== label) { ring.title = label; ring.firstElementChild!.textContent = label; }
    } else { ring?.remove(); el.querySelectorAll<HTMLElement>('[data-presence-line]').forEach((n) => { n.hidden = true; }); }
    const text = live!.notes[id] ?? '';
    let note = face.querySelector<HTMLElement>(':scope > .st-note');
    if (text) { if (!note) { note = document.createElement('span'); note.className = 'st-note'; face.append(note); } if (note.textContent !== text) note.textContent = text; }
    else note?.remove();
  });
  root.querySelectorAll<HTMLElement>('[data-sid]').forEach((el) => {
    const h = el.querySelector<HTMLElement>('[data-hours]'), open = live!.open[el.dataset.sid!];
    if (!h) return;
    h.hidden = open === undefined;
    if (open !== undefined) { h.textContent = open ? 'Open now' : 'Closed'; h.classList.toggle('is-open', open); }
  });
}

/** Call `cb` now (if status is known) and whenever it changes. Starts the two-minute refresh on first use. */
export function watchLive(cb: () => void = () => decorate()) {
  subs.add(cb);
  if (live) cb();
  if (started) return;
  started = true;
  void pull();
  setInterval(() => { if (!document.hidden) void pull(); }, 120_000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - at > 120_000) void pull(); });
}
