/**
 * Live status on cards, in the browser: the Online dot and the note bubble on people, Open now / Closed on studios.
 * Any element with `data-pid="<profile id>"` gets `data-online` and, inside its `[data-face]`, a dot and a bubble;
 * any element with `data-sid="<studio id>"` gets its `[data-hours]` filled. Facts come from GET /api/status
 * (src/server/status.ts), asked again every two minutes while the page is visible, which is also what keeps the
 * signed-in viewer themselves showing as online. Nothing is drawn for offline, no note, or no hours.
 * Creating now (Opus Presence): a member in a live public Session gets `data-creating` and a red ring on their
 * circle, named for screen readers and on hover. Members only; the server sends nothing for visitors or hidden members.
 */
interface Live { online: string[]; notes: Record<string, string>; open: Record<string, boolean>; creating?: Record<string, { s: string; t: string; n: number; r: 0 | 1 }> }
let live: Live | null = null, at = 0, started = false;
const subs = new Set<() => void>();

async function pull() {
  try { const r = await fetch('/api/status', { credentials: 'same-origin' }); if (r.ok) { live = (await r.json()) as Live; at = Date.now(); subs.forEach((f) => f()); } } catch { /* offline: keep what we have */ }
}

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
    const c = live!.creating?.[id];
    el.toggleAttribute('data-creating', !!c);
    let ring = face.querySelector<HTMLElement>(':scope > .st-live');
    if (c) {
      const label = `Creating now: ${c.t}`;
      if (!ring) { ring = document.createElement('i'); ring.className = 'st-live'; const sr = document.createElement('span'); sr.className = 'sr-only'; ring.append(sr); face.append(ring); }
      if (ring.title !== label) { ring.title = label; ring.firstElementChild!.textContent = label; }
    } else ring?.remove();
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
