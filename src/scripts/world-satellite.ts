/**
 * Satellite: one switch on the map (Bogo 2027-01-01: "a single elegant Satellite control"). Pressing it is the whole
 * interaction. Beside it, once a city is near, 3D leans the map and 2D puts it back overhead with north up.
 * The choice is kept on this device and with the account (/api/world-default).
 */
import { SATELLITE_KEY } from '@/lib/world-looks';
import type { SatelliteState } from './world-earth';
import type { WorldMapApi } from './world-map';

export const readSatellite = (): boolean => { try { return localStorage.getItem(SATELLITE_KEY) === '1'; } catch { return false; } };
const keep = (on: boolean) => { try { localStorage.setItem(SATELLITE_KEY, on ? '1' : '0'); } catch { /* private window: it lasts for this visit */ } };

let touched = false;
/** The account's choice arrives after this device's. It wins, unless the switch was pressed meanwhile. */
export function takeSatellite(v: unknown, map: WorldMapApi | null) {
  if (typeof v !== 'boolean' || touched || v === readSatellite()) return;
  keep(v); map?.satellite?.set(v);
}

const ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.6"/><path d="M4.500 8.300c2.300.5 3.300 1.500 3.300 3.100 0 1.800 2.400 1.700 2.400 3.700 0 1.700-.7 2.600-.9 5M14 3.700c-1 1.700-.5 3 1.200 3.500 1.900.6 1.300 2.300 3 2.900 1 .4 1.700.3 2.300.2M20 15.400c-1.600-.9-3.300-.6-4 .8-.5 1.100-.1 2.300-.3 3.600"/></svg>';

export function satelliteControl(member: boolean) {
  const box = document.createElement('div'); box.className = 'maplibregl-ctrl wsat';
  box.innerHTML = `<p class="wsat__say" role="status"></p>
    <button class="wsat__3d" type="button" hidden></button>
    <button class="wsat__btn" type="button" role="switch" aria-checked="false">${ICON}<span>Satellite</span></button>`;
  const btn = box.querySelector<HTMLButtonElement>('.wsat__btn')!, lean = box.querySelector<HTMLButtonElement>('.wsat__3d')!, say = box.querySelector<HTMLElement>('.wsat__say')!;
  let api: WorldMapApi | null = null, saving = 0, hush = 0;
  const paint = (s: SatelliteState) => {
    btn.setAttribute('aria-checked', String(s !== 'off')); btn.toggleAttribute('data-loading', s === 'loading');
    clearTimeout(hush); say.textContent = s === 'none' ? 'No satellite imagery this close here. Showing the map.' : '';
    if (s === 'none') hush = window.setTimeout(() => { say.textContent = ''; }, 6000);
  };
  btn.addEventListener('click', () => {
    if (!api?.satellite) return;
    const on = !api.satellite.wanted(); touched = true; keep(on); api.satellite.set(on);
    if (!member) return;
    // Several quick presses are one choice.
    clearTimeout(saving); saving = window.setTimeout(() => { void fetch('/api/world-default', { method: 'POST', credentials: 'same-origin', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ satellite: on }) }).catch(() => undefined); }, 600);
  });
  lean.addEventListener('click', () => api?.lean());
  return {
    onSatellite: paint,
    onView(v: { leaning: boolean; near: boolean }) {
      lean.hidden = !v.leaning && !v.near;
      const t = v.leaning ? '2D' : '3D'; if (lean.textContent !== t) { lean.textContent = t; lean.setAttribute('aria-label', v.leaning ? 'Back to north, seen from above' : 'See the map in perspective'); }
    },
    mount(m: WorldMapApi) { api = m; m.addControl(box); },
  };
}
