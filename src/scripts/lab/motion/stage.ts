/** One demonstration, alone on a page (src/pages/lab/interactions/stage.astro). The playground tells it its settings by message. */
import { decodeLab, demoOf, labVars, type Lab } from '@/lib/motion-lab';
import { initUi } from '@/scripts/ui';
import { EVERYDAY } from './everyday';
import { SIGNATURE } from './signature';
import { NATIVE } from './native';
import { initTabLens } from '@/scripts/tab-lens';
import { Kit, type Shown } from './kit';

const root = document.documentElement, q = new URLSearchParams(location.search), k = new Kit(), all = { ...EVERYDAY, ...SIGNATURE, ...NATIVE };
let shown: Shown = {}, id = demoOf(q.get('d')).id;
const wear = (l: Lab) => {
  k.lab = l;
  for (const n of ['--glass-thin', '--glass-regular', '--glass-dense', '--glass-blur', '--glass-sat', '--glass-line']) root.style.removeProperty(n);
  for (const [n, v] of Object.entries(labVars(l))) root.style.setProperty(n, v);
  if (root.dataset.motion !== k.mode) { root.dataset.motion = k.mode; dispatchEvent(new CustomEvent('opus:motion', { detail: k.mode })); }
};
const mount = (next = id) => { id = next; k.end(); document.querySelector('.toasts')?.replaceChildren(); const m = document.querySelector<HTMLElement>('[data-stage]')!; const box = document.createElement('div'); box.className = 'il il--' + id; m.replaceChildren(box); shown = all[id]?.(box, k) ?? {}; };
const play = () => void shown.play?.();

// Slow motion: every animation on the page, the browser's and ours, runs at the chosen rate. Only while it is not 1.
let raf = 0; const seen = new WeakSet<Animation>();
const slow = () => { raf = 0; for (const a of document.getAnimations()) if (!seen.has(a) && !(a.timeline && a.timeline !== document.timeline)) { seen.add(a); a.playbackRate = k.slow; } if (k.slow !== 1) raf = requestAnimationFrame(slow); };

interface Told { opusMotion?: 'set' | 'play' | 'reset'; c?: string; slow?: number; effect?: boolean; theme?: string; d?: string }
const set = (m: Told) => {
  if (m.theme) root.dataset.theme = root.dataset.themePref = m.theme;
  if (m.slow) { k.slow = m.slow; if (!raf) raf = requestAnimationFrame(slow); }
  k.effect = m.effect ?? k.effect; wear(m.c ? decodeLab(m.c).l : k.lab);
  if (m.d && m.d !== id) mount(m.d);
};
addEventListener('message', (e) => {
  if (e.origin !== location.origin) return; const m = e.data as Told;
  if (m?.opusMotion === 'set') set(m); else if (m?.opusMotion === 'play') play(); else if (m?.opusMotion === 'reset') mount();
});
initUi(); initTabLens();
const c0 = q.get('c') ?? (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'd_reduced-1' : 'd'); // the device's own setting, unless the address says otherwise
set({ c: c0, slow: Number(q.get('x')) || 1, effect: q.get('e') !== '0', theme: q.get('t') === 'light' ? 'light' : 'dark' });
mount();
document.querySelector('[data-stage-play]')?.addEventListener('click', play);
if (parent !== window) parent.postMessage({ opusMotion: 'ready' }, location.origin);
root.dataset.ready = '';
