/**
 * Create (+): one menu, the same five actions everywhere, opened by the circle in the side bar and the circle beside the
 * phone's bar (`[data-create]`). The button never leaves its place: it is the plus, and while the menu is open it is the
 * close control. The rows are in the page from the start (createHtml); what each one does is quick-actions.ts, by its
 * `data-qa`. Notes: docs/quick-actions.md. Styles: src/styles/create.css.
 *
 * It opens on the press, not on the release, and one movement is enough: press, slide to an action, let go. A press that
 * is let go on the button leaves it open. Opening and closing each start from wherever the menu stands, so turning round
 * midway never jumps.
 */
import { motion } from '@/lib/motion';
import { TIMINGS, springCurve } from '@/lib/motion-system';

const EDGE = 12, GAP = 8;
const ms = (name: string) => TIMINGS.find((t) => t.name === name)!.ms, OPEN = ms('--m-create'), CLOSE = ms('--m-create-back');
/** Passes its place by about two per cent and settles. Where the browser cannot draw one, the platform's own curve. */
const spring = typeof CSS !== 'undefined' && CSS.supports?.('transition-timing-function', 'linear(0, 1)') ? springCurve(0.22, 40) : 'cubic-bezier(.32,.72,0,1)';
const BACK = 'cubic-bezier(.4,0,.8,.4)';

let menu: HTMLElement | null = null, btn: HTMLElement | null = null;
let runs: Animation[] = [];

const rows = () => [...menu!.querySelectorAll<HTMLElement>('[role="menuitem"]')].filter((r) => !r.hidden);
const isOpen = () => !!btn;
/** The one lit row, by mouse, finger or key. None: the menu itself holds focus, so the arrow keys still work. */
const light = (r: HTMLElement | null) => { const t = r ?? menu!; if (document.activeElement !== t) t.focus({ preventScroll: true }); };
const rowAt = (x: number, y: number) => { const r = document.elementFromPoint(x, y)?.closest<HTMLElement>('[role="menuitem"]'); return r && menu!.contains(r) ? r : null; };

/** Where it stands and what it grows from. Phones: over the plus, to the same edge. Side bar: in the empty part under Create, else beside the bar. */
function place(b: HTMLElement) {
  const m = menu!, r = b.getBoundingClientRect(), w = m.offsetWidth, h = m.offsetHeight, cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  const bar = document.querySelector('#app-rail')?.getBoundingClientRect();
  let left: number, top: number;
  if (innerWidth <= 640) { left = r.right - w; top = r.top - GAP - 2 - h; }
  else {
    const below = [...document.querySelectorAll<HTMLElement>('#app-rail .sdock, #app-rail .rail__acct')].filter((n) => n.offsetParent).map((n) => n.getBoundingClientRect().top), floor = Math.min(innerHeight - EDGE, ...below) - GAP;
    if (bar && bar.width >= w + 16 && r.bottom + GAP + h <= floor) { left = cx - w / 2; top = r.bottom + GAP; }
    // Beside it: the nearest row level with the button when there is room under it, else standing on the button's foot.
    else { left = (bar && bar.right > r.right ? bar.right : r.right) + GAP; top = r.top + h + EDGE <= innerHeight ? r.top : r.bottom - h; }
  }
  left = Math.round(Math.max(EDGE, Math.min(innerWidth - w - EDGE, left))); top = Math.round(Math.max(EDGE, Math.min(innerHeight - h - EDGE, top)));
  m.style.left = left + 'px'; m.style.top = top + 'px'; m.style.transformOrigin = `${Math.round(cx - left)}px ${Math.round(cy - top)}px`;
}

/** Moves from where it is now. */
function run(open: boolean, done?: () => void) {
  const m = menu!, how = motion(), cs = getComputedStyle(m), fresh = open && !runs.length;
  const at = { opacity: fresh ? '0' : cs.opacity, transform: fresh ? 'scale(.32)' : cs.transform };
  runs.forEach((a) => a.cancel()); runs = [];
  if (how === 'off') { done?.(); return; }
  const now: Animation[] = [m.animate([{ opacity: at.opacity }, { opacity: open ? 1 : 0 }], { duration: how === 'fluid' ? (open ? 130 : CLOSE) : 110, easing: open ? 'ease-out' : how === 'fluid' ? BACK : 'ease-in', fill: 'both' })];
  if (how === 'fluid') now.push(m.animate([{ transform: at.transform }, { transform: open ? 'none' : 'scale(.32)' }], { duration: open ? OPEN : CLOSE, easing: open ? spring : BACK, fill: 'both' }));
  runs = now;
  void Promise.all(now.map((a) => a.finished)).then(() => { if (runs !== now) return; done?.(); now.forEach((a) => a.cancel()); runs = []; }).catch(() => undefined);
}

const say = (b: HTMLElement, on: boolean) => { b.setAttribute('aria-expanded', String(on)); dispatchEvent(new CustomEvent('opus:create', { detail: on })); };

function open(b: HTMLElement, first: boolean) {
  const m = menu!; if (btn) return;
  btn = b; m.hidden = false; m.inert = false;
  if (!runs.length) place(b);
  run(true); say(b, true);
  if (first) light(rows()[0] ?? null); else light(null);
}
/** `focus`: back to the button (Escape, a choice). A press elsewhere keeps its own focus. */
export function closeCreate(focus = false, now = false) {
  const m = menu, b = btn; if (!m) return;
  if (!b) { if (now && runs.length) { runs.forEach((a) => a.cancel()); runs = []; m.hidden = true; } return; }
  btn = null; say(b, false);
  if (focus) b.focus({ preventScroll: true });
  m.inert = true;
  const gone = () => { m.hidden = true; };
  if (now) { runs.forEach((a) => a.cancel()); runs = []; gone(); } else run(false, gone);
}

let begun = false;
export function initCreate() {
  menu = document.querySelector<HTMLElement>('[data-create-menu]');
  if (begun || !menu) return; begun = true;
  const m = menu;
  document.documentElement.style.setProperty('--create-spring', spring);

  // ---------- the button ----------
  let byPress = false, late = 0; // a press already did it: the click that follows says nothing new
  document.querySelectorAll<HTMLElement>('[data-create]').forEach((b) => {
    b.addEventListener('pointerdown', (e) => {
      if (e.button || !e.isPrimary) return;
      byPress = true; clearTimeout(late);
      if (isOpen()) { closeCreate(); return; }
      open(b, false);
      e.preventDefault(); // focus stays in the menu
      // Slide to an action and let go.
      const move = (v: PointerEvent) => { if (v.pointerId === e.pointerId && isOpen()) light(rowAt(v.clientX, v.clientY)); };
      const end = (v: PointerEvent) => {
        if (v.pointerId !== e.pointerId) return;
        removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end);
        const r = v.type === 'pointerup' && isOpen() ? rowAt(v.clientX, v.clientY) : null;
        if (r) r.click();
        late = window.setTimeout(() => { byPress = false; }, 60); // let go away from the button, no click comes
      };
      addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end);
    });
    b.addEventListener('click', (e) => {
      if (byPress) { byPress = false; return; }
      if (isOpen()) closeCreate(true); else open(b, e.detail === 0); // a key, a screen reader, a script
    });
    b.addEventListener('keydown', (e) => { if (!isOpen() && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); open(b, true); if (e.key === 'ArrowUp') light(rows().at(-1) ?? null); } });
    b.addEventListener('contextmenu', (e) => { if (isOpen()) e.preventDefault(); });
  });

  // ---------- the rows ----------
  m.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && isOpen()) light(rowAt(e.clientX, e.clientY)); });
  m.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && isOpen()) light(null); });
  // First of all, so whatever the choice opens gives focus back to the button and not to a row that has gone.
  addEventListener('click', (e) => { if (isOpen() && (e.target as Element).closest?.('[data-create-menu] [role="menuitem"]')) closeCreate(true); }, true);

  // ---------- away ----------
  document.addEventListener('pointerdown', (e) => {
    const t = e.target as Element; if (!isOpen() || m.contains(t) || t.closest('[data-create]')) return;
    closeCreate();
    // The press that puts it away does nothing else to the page, as in a native menu. The bar's own places stay live.
    if (!t.closest('#app-rail')) {
      const eat = (c: Event) => { c.preventDefault(); c.stopImmediatePropagation(); };
      addEventListener('click', eat, { capture: true, once: true });
      const off = () => setTimeout(() => removeEventListener('click', eat, true), 60);
      addEventListener('pointerup', off, { once: true }); addEventListener('pointercancel', off, { once: true });
    }
  }, true);
  addEventListener('keydown', (e) => {
    if (!isOpen()) return;
    const all = rows(), i = all.indexOf(document.activeElement as HTMLElement), n = all.length, k = e.key;
    if (k === 'Tab') { closeCreate(true); return; } // focus is on the button again, and Tab goes on from there
    if (k === 'Escape') closeCreate(true);
    else {
      const to = k === 'ArrowDown' ? (i + 1) % n : k === 'ArrowUp' ? (i <= 0 ? n - 1 : i - 1) : k === 'Home' ? 0 : k === 'End' ? n - 1
        : k === ' ' && i >= 0 ? -2 : k.length === 1 && k !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey ? all.findIndex((r) => r.textContent!.trim().toLowerCase().startsWith(k.toLowerCase())) : -1;
      if (to === -1) return;
      if (to === -2) all[i]!.click(); else light(all[to]!);
    }
    e.preventDefault(); e.stopImmediatePropagation();
  }, true);
  addEventListener('resize', () => closeCreate(false, true));
  addEventListener('blur', () => closeCreate());
  addEventListener('opus:going', () => closeCreate(false, true));
}
