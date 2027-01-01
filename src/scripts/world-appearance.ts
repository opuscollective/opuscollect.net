/**
 * Map appearance: one button among World's map controls. On a computer it opens a small pane beside the map, so the map
 * itself is the preview; on a phone, the ordinary sheet. The choice is kept on this device (opus.world.look).
 */
import { LOOKS, LOOK_NAMES, type LookState } from '@/lib/world-looks';
import type { WorldMapApi } from './world-map';

export const LOOK_KEY = 'opus.world.look';
const save = (s: LookState) => { try { localStorage.setItem(LOOK_KEY, JSON.stringify(s)); } catch { /* private window: it lasts for this visit */ } };
const X = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';

export function mountAppearance(host: HTMLElement, api: WorldMapApi) {
  const look = api.look; if (!look) return () => undefined;
  const group = document.createElement('div'); group.className = 'maplibregl-ctrl maplibregl-ctrl-group wlk__ctl';
  const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'wlk__btn'; btn.setAttribute('aria-label', 'Map appearance'); btn.setAttribute('aria-haspopup', 'dialog'); btn.setAttribute('aria-expanded', 'false');
  btn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 4 8.500 4.500L12 13 3.500 8.500zM3.500 12.300 12 16.800l8.500-4.500M3.500 16 12 20.500 20.500 16"/></svg>';
  group.append(btn); api.addControl(group);

  const d = document.createElement('dialog'); d.className = 'wlk'; d.setAttribute('aria-label', 'Map appearance');
  const row = (k: string, name: string, line: string) => `<label class="wlk__row" data-row="${k}"><span><b>${name}</b><small>${line}</small></span><span class="sw"><input type="checkbox" role="switch" data-k="${k}" /><i aria-hidden="true"></i></span></label>`;
  d.innerHTML = `<div class="sheet__head"><h2>Map</h2><button class="icon-btn" type="button" data-sheet-close aria-label="Close">${X}</button></div>
    <div class="sheet__body">
      <div class="wlk__looks" role="radiogroup" aria-label="Map style">${LOOKS.map((l) => `<button type="button" role="radio" data-look="${l}" aria-label="${LOOK_NAMES[l][0]}. ${LOOK_NAMES[l][1]}"><span class="wlk__pic" style="background-image:url(/images/earth/looks/${l}.webp)"></span>${LOOK_NAMES[l][0]}</button>`).join('')}</div>
      ${row('labels', 'Names', 'City and place names over Satellite')}${row('tilt', 'Tilt and turn', 'Off keeps north up, seen from above')}
      <p class="wlk__note">Pictures were taken over several years. They are not live.</p>
    </div>`;
  host.append(d);
  const radios = [...d.querySelectorAll<HTMLButtonElement>('[data-look]')], boxes = [...d.querySelectorAll<HTMLInputElement>('[data-k]')];
  function paint() {
    const s = look!.get();
    for (const r of radios) { const on = r.dataset.look === s.look; r.setAttribute('aria-checked', String(on)); r.tabIndex = on ? 0 : -1; }
    for (const b of boxes) b.checked = !!s[b.dataset.k as 'labels' | 'tilt'];
    // Names are a choice only where they can be left out.
    d.querySelector<HTMLElement>('[data-row="labels"]')!.classList.toggle('is-off', s.look !== 'satellite');
    d.querySelector<HTMLInputElement>('[data-k="labels"]')!.disabled = s.look !== 'satellite';
  }
  const put = (p: Partial<LookState>) => { const s = { ...look!.get(), ...p }; look!.set(s); save(s); paint(); };
  for (const r of radios) r.addEventListener('click', () => put({ look: r.dataset.look as LookState['look'] }));
  d.querySelector('.wlk__looks')!.addEventListener('keydown', (e) => {
    const k = (e as KeyboardEvent).key, step = k === 'ArrowRight' || k === 'ArrowDown' ? 1 : k === 'ArrowLeft' || k === 'ArrowUp' ? -1 : 0;
    if (!step) return; e.preventDefault();
    const n = radios[(radios.findIndex((r) => r.getAttribute('aria-checked') === 'true') + step + radios.length) % radios.length]!; n.click(); n.focus();
  });
  for (const b of boxes) b.addEventListener('change', () => put({ [b.dataset.k!]: b.checked }));

  const phone = matchMedia('(max-width: 860px)');
  const close = () => { if (d.open) d.close(); };
  btn.addEventListener('click', () => {
    if (d.open) return close();
    paint();
    d.classList.toggle('sheet', phone.matches); d.classList.toggle('glass', !phone.matches); d.classList.toggle('wlk--pane', !phone.matches);
    if (phone.matches) d.showModal(); else { d.show(); radios.find((r) => r.tabIndex === 0)?.focus({ preventScroll: true }); }
    btn.setAttribute('aria-expanded', 'true');
  });
  d.addEventListener('close', () => { btn.setAttribute('aria-expanded', 'false'); if (!phone.matches) btn.focus({ preventScroll: true }); });
  d.addEventListener('click', (e) => { if (!phone.matches && (e.target as Element).closest('[data-sheet-close]')) { e.stopPropagation(); close(); } });
  d.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !phone.matches) { e.stopPropagation(); close(); } });
  for (const ev of ['mousedown', 'touchstart', 'dblclick', 'wheel'] as const) d.addEventListener(ev, (e) => e.stopPropagation(), { passive: true });
  const outside = (e: Event) => { if (d.open && !phone.matches && !d.contains(e.target as Node) && !btn.contains(e.target as Node)) close(); };
  document.addEventListener('pointerdown', outside, true);
  return () => { document.removeEventListener('pointerdown', outside, true); close(); d.remove(); };
}
