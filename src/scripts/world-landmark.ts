/**
 * The Opus Collective landmark on World's map (Bogo 2026-12-31): permanent, at city level, in the city it was founded in.
 *
 * It is not a listing, a person or the city. The city keeps its own ring, name and card on its point; the landmark
 * stands a little way off on a fine stem, on whichever side is freest, so neither covers the other. By distance:
 *   far    the globe: a small plate, no words          mid   a region: larger
 *   city   the plate with its name                     off   street level: gone, so it never reads as an address
 * Pressing it opens its card out of the plate itself. Nothing here blurs live, and only the card's opening animates
 * anything but transform and opacity.
 */
import maplibregl from 'maplibre-gl';
import { dur, motion } from '@/lib/motion';
import { COLLECTIVE, factLine, type CollectiveFacts } from '@/lib/collective';
import { ocSvg, plateHtml } from '@/lib/landmark';
import { SEAL_SVG } from '@/lib/person';
import '@/styles/collective.css';

export type LandmarkLevel = 'far' | 'mid' | 'city' | 'off';
/** Which of the four the map's zoom asks for. Past 12.6 a pin would claim a street. */
export const landmarkLevel = (zoom: number): LandmarkLevel => (zoom > 12.6 ? 'off' : zoom >= 7.6 ? 'city' : zoom >= 3.6 ? 'mid' : 'far');
/** Plate size, and how far the plate's centre stands from the city's point. */
const SHAPE: Record<Exclude<LandmarkLevel, 'off'>, { s: number; x: number; y: number }> = {
  far: { s: 30, x: 24, y: 20 }, mid: { s: 40, x: 42, y: 30 }, city: { s: 54, x: 104, y: 38 },
};
const SIDES = { se: [1, 1], sw: [-1, 1], ne: [1, -1], nw: [-1, -1] } as const;
type Side = keyof typeof SIDES;

export interface LandmarkApi { open(focus?: boolean): void; close(focus?: boolean): void; isOpen(): boolean; destroy(): void }
export interface LandmarkOpts {
  /** The part of the map that is covered (a floating panel, a phone's sheet), so the card stays in what can be seen. */
  inset?: () => { left: number; bottom: number };
  onToggle?: (open: boolean) => void;
  /** The numbers on the card. None, or a failure, and the card simply says what the Collective is. */
  facts?: () => Promise<CollectiveFacts | null>;
}

const readFacts = () => fetch(COLLECTIVE.href.replace('/', '/api/'), { credentials: 'same-origin' }).then((r) => (r.ok ? (r.json() as Promise<CollectiveFacts>) : null)).catch(() => null);

export function mountLandmark(map: maplibregl.Map, o: LandmarkOpts = {}): LandmarkApi {
  const { lat, lng, city, region } = COLLECTIVE.founded;
  const host = map.getContainer();
  const el = document.createElement('div');
  el.className = 'lm';
  el.innerHTML = `<i class="lm__stem" aria-hidden="true"></i>
    <div class="lm__at">
      <i class="lm__air" aria-hidden="true"></i>
      <button type="button" class="lm__m" aria-expanded="false" aria-label="${COLLECTIVE.name}, the founding community. Founded in ${city}, ${region}">${plateHtml()}</button>
      <span class="lm__name" aria-hidden="true">${COLLECTIVE.name}</span>
    </div>
    <section class="lm__card" role="dialog" tabindex="-1" aria-label="${COLLECTIVE.name}" hidden>
      <div class="lm__in">
        <span class="lmk lm__big" aria-hidden="true">${ocSvg(4)}</span>
        <button type="button" class="lm__x" aria-label="Close"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
        <div class="lm__words">
          <h3>${COLLECTIVE.name} <span class="ptr__vb" title="Opus Verified">${SEAL_SVG}<span class="sr-only">Opus Verified</span></span></h3>
          <p class="lm__where">${city}, ${region} · Founding location</p>
          <p class="lm__line">${COLLECTIVE.line}</p>
          <p class="lm__facts" data-lm-facts></p>
          <a class="btn-app btn-app--block lm__go" href="${COLLECTIVE.href}">View Opus Collective</a>
        </div>
      </div>
    </section>`;
  const q = <T extends HTMLElement>(s: string) => el.querySelector<T>(s)!;
  const at = q('.lm__at'), stem = q('.lm__stem'), btn = q<HTMLButtonElement>('.lm__m'), card = q('.lm__card'), inner = q('.lm__in'), big = q('.lm__big'), words = q('.lm__words');
  const marker = new maplibregl.Marker({ element: el, anchor: 'center', opacityWhenCovered: '0' }).setLngLat([lng, lat]).addTo(map);
  // MapLibre names every marker and makes it a button; here the button is the plate inside it.
  for (const a of ['role', 'aria-label', 'tabindex']) el.removeAttribute(a);

  // ---- Where the plate stands ----
  let side: Side = 'se', level: LandmarkLevel | '' = '', open = false, small = false;
  const spot = (sd: Side, lv: Exclude<LandmarkLevel, 'off'>) => { const s = SHAPE[lv], [dx, dy] = SIDES[sd]; const near = small && lv === 'city'; return { x: (near ? 92 : s.x) * dx, y: (near ? 4 : s.y) * dy, s: s.s }; };
  /** On a narrow map the name stands under the plate, where it always fits. */
  const measure = () => { small = host.clientWidth < 640; el.toggleAttribute('data-small', small); };
  function stand() {
    if (!level || level === 'off') return;
    const p = spot(side, level), d = Math.hypot(p.x, p.y);
    el.style.setProperty('--lmk', p.s + 'px');
    at.style.transform = `translate(${p.x}px, ${p.y}px)`;
    stem.style.width = Math.max(0, d - p.s / 2) + 'px';
    stem.style.transform = `rotate(${Math.atan2(p.y, p.x)}rad)`;
    el.dataset.side = side;
  }
  /** Stays where it is unless something is in the way and another side has more room. Measured at rest only. */
  function settle() {
    if (open || !level || level === 'off' || el.classList.contains('maplibregl-marker-covered')) return;
    const o0 = map.project([lng, lat]), box = host.getBoundingClientRect();
    if (o0.x < -160 || o0.y < -160 || o0.x > box.width + 160 || o0.y > box.height + 160) return;
    const others = [...(host.closest('.world')?.querySelectorAll<HTMLElement>('.wcar:not([hidden])') ?? []), ...host.querySelectorAll<HTMLElement>('.maplibregl-ctrl-group, .maplibregl-marker:not(.gl-label):not(.lm):not(.wm-place):not(.maplibregl-marker-covered), .wm-place span')].map((m) => m.getBoundingClientRect())
      .filter((r) => r.width && Math.abs(r.left + r.width / 2 - box.left - o0.x) < 480 && Math.abs(r.top + r.height / 2 - box.top - o0.y) < 480);
    const named = level === 'city';
    const cost = (sd: Side) => {
      const p = spot(sd, level as 'far'), w = named && !small ? 128 : 0, h = p.s / 2 + 4, u = named && small ? 24 : 0, k = u ? 62 : h;
      const l = box.left + o0.x + p.x - k - (SIDES[sd][0] < 0 ? w : 0), r = box.left + o0.x + p.x + k + (SIDES[sd][0] > 0 ? w : 0), t = box.top + o0.y + p.y - h, b = t + h * 2 + u;
      let c = 0;
      for (const m of others) c += Math.max(0, Math.min(r, m.right) - Math.max(l, m.left)) * Math.max(0, Math.min(b, m.bottom) - Math.max(t, m.top));
      // Off the edge of the map counts as covered.
      return c + (Math.max(0, box.left + 8 - l) + Math.max(0, r - box.right + 8)) * h * 2;
    };
    const now = cost(side);
    if (!now) return;
    let best: Side = side, low = now * 0.6;
    for (const sd of Object.keys(SIDES) as Side[]) { const c = cost(sd); if (c < low) { low = c; best = sd; } }
    if (best !== side) { side = best; stand(); }
  }
  /** An open card that has been panned or turned out of sight is closed, so what it covered comes back. */
  function kept() {
    if (!open) return;
    const c = card.getBoundingClientRect(), b = host.getBoundingClientRect();
    if (el.classList.contains('maplibregl-marker-covered') || c.right < b.left + 40 || c.left > b.right - 40 || c.bottom < b.top + 40 || c.top > b.bottom - 40) close();
  }
  function zoomed() {
    measure();
    const lv = landmarkLevel(map.getZoom());
    if (lv === level) return;
    level = lv; el.dataset.level = lv;
    btn.tabIndex = lv === 'off' || open ? -1 : 0;
    if (lv === 'off') close(); else stand();
  }

  // ---- The card ----
  const line = q('[data-lm-facts]');
  let asked: Promise<void> | null = null;
  const ask = () => (asked ??= (o.facts ?? readFacts)().then((f) => {
    const t = f ? factLine(f) : '';
    line.textContent = t || 'The founding community of Opus';
    if (!f) asked = null; // asked again next time
  }));
  /** In the part of the map that can be seen, as near to the plate as it can be. Offsets are from the city's point. */
  function placeCard() {
    const p = map.project([lng, lat]), i = o.inset?.() ?? { left: 0, bottom: 0 };
    const w = card.offsetWidth, h = card.offsetHeight, m = 16, plate = spot(side, level as 'city');
    const minX = i.left + m, maxX = Math.max(minX, host.clientWidth - m - w), minY = m + 8, maxY = Math.max(minY, host.clientHeight - i.bottom - m - h);
    const x = Math.min(maxX, Math.max(minX, p.x + plate.x - w / 2)), y = Math.min(maxY, Math.max(minY, p.y + plate.y - h / 2));
    card.style.left = Math.round(x - p.x) + 'px'; card.style.top = Math.round(y - p.y) + 'px';
    return { w, h, x: p.x + plate.x - x, y: p.y + plate.y - y, s: plate.s };
  }
  let anims: Animation[] = [];
  const stopAnims = () => { for (const a of anims) a.cancel(); anims = []; };
  /** The card's own shape, from the plate (0) to whole (1). */
  function frames() {
    const g = placeCard(), r = g.s / 2;
    const px = (v: number) => Math.max(0, v).toFixed(1) + 'px';
    const from = `inset(${px(g.y - r)} ${px(g.w - g.x - r)} ${px(g.h - g.y - r)} ${px(g.x - r)} round ${(g.s * 0.3).toFixed(1)}px)`;
    const b = { x: big.offsetLeft + big.offsetWidth / 2, y: big.offsetTop + big.offsetHeight / 2, s: big.offsetWidth };
    return { from, mark: `translate(${(g.x - b.x).toFixed(1)}px, ${(g.y - b.y).toFixed(1)}px) scale(${(g.s / b.s).toFixed(3)})` };
  }
  function show(focus: 'go' | 'card' | '' = 'card') {
    if (open || !level || level === 'off') return;
    open = true; stopAnims(); void ask();
    card.hidden = false; btn.setAttribute('aria-expanded', 'true'); btn.tabIndex = -1;
    const f = frames(), fluid = motion() === 'fluid', t = dur(fluid ? 420 : 160), ease = 'cubic-bezier(0.2, 0.75, 0.25, 1)';
    el.dataset.open = ''; o.onToggle?.(true);
    if (fluid) {
      anims = [
        inner.animate([{ clipPath: f.from }, { clipPath: 'inset(0 0 0 0 round 22px)' }], { duration: t, easing: ease }),
        big.animate([{ transform: f.mark }, { transform: 'none' }], { duration: t, easing: ease }),
        words.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: t * 0.7, delay: t * 0.28, easing: ease, fill: 'backwards' }),
      ];
    } else if (t) anims = [card.animate([{ opacity: 0 }, { opacity: 1 }], { duration: t })];
    // A key goes to the button; a finger or a mouse only hands the card over, with no ring drawn.
    if (focus) (focus === 'go' ? q('.lm__go') : card).focus({ preventScroll: true });
  }
  function close(focus = false) {
    if (!open) return;
    open = false; stopAnims(); btn.setAttribute('aria-expanded', 'false'); btn.tabIndex = level === 'off' ? -1 : 0;
    if (focus) btn.focus({ preventScroll: true });
    const done = () => { if (open) return; card.hidden = true; delete el.dataset.open; stopAnims(); settle(); };
    o.onToggle?.(false);
    const t = dur(motion() === 'fluid' ? 240 : 120);
    if (!t || level === 'off') { done(); return; }
    if (motion() === 'fluid') {
      const f = frames(), ease = 'cubic-bezier(0.2, 0.75, 0.25, 1)';
      anims = [
        words.animate([{ opacity: 1 }, { opacity: 0 }], { duration: t * 0.45, fill: 'forwards' }),
        big.animate([{ transform: 'none' }, { transform: f.mark }], { duration: t, easing: ease, fill: 'forwards' }),
        inner.animate([{ clipPath: 'inset(0 0 0 0 round 22px)' }, { clipPath: f.from }], { duration: t, easing: ease, fill: 'forwards' }),
      ];
    } else anims = [card.animate([{ opacity: 1 }, { opacity: 0 }], { duration: t, fill: 'forwards' })];
    anims.at(-1)!.finished.then(done, () => {});
  }

  btn.addEventListener('click', (e) => { show(e.detail ? 'card' : 'go'); });
  btn.addEventListener('pointerenter', () => void ask(), { once: true });
  q('.lm__x').addEventListener('click', () => close(true));
  for (const ev of ['mousedown', 'touchstart', 'dblclick', 'wheel'] as const) card.addEventListener(ev, (e) => e.stopPropagation(), { passive: true });
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && open && (document.activeElement === document.body || el.contains(document.activeElement))) { e.stopPropagation(); close(true); } };
  // Before World's own Escape: one press closes one thing.
  window.addEventListener('keydown', onKey, true);
  // Its own presses go on to the page (soft-nav.ts reads the link there), so the map has to leave them out.
  map.on('click', (e) => { if (!el.contains(e.originalEvent.target as Node)) close(); });
  map.on('zoom', zoomed); map.on('moveend', settle); map.on('moveend', kept); map.on('idle', settle);
  zoomed(); settle();
  // The numbers are there before anyone asks for the card.
  map.once('idle', () => void ask());

  return {
    open: (focus = false) => show(focus ? 'go' : ''), close: (focus) => close(focus), isOpen: () => open,
    destroy() { stopAnims(); window.removeEventListener('keydown', onKey, true); map.off('zoom', zoomed); map.off('moveend', settle); map.off('moveend', kept); map.off('idle', settle); marker.remove(); },
  };
}
