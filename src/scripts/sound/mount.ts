/**
 * The signature sound card in the app. A page writes the place with `soundHtml` (src/lib/demos.ts); this builds a
 * card in each one. Every card on a page shares the one engine, so one sound plays at a time.
 * A place marked `data-queue` plays on into the next place with the same mark (a profile's tracklist).
 * The page also needs src/styles/sound.css.
 */
import { envelopePeaks, unpackPeaks, type Peaks } from '@/lib/sound';
import { isSoundKind } from '@/lib/sound-art';
import { mountSound, type Sound, type SoundCard } from './player';

interface Wire { id: string; src: string; title: string; by?: string; byHref?: string; href?: string; art?: string; ms: number; peaks?: number[]; wave?: string; meta?: string[]; kind?: string }

const cards = new Map<HTMLElement, SoundCard>();

function soundFrom(w: Wire): Sound {
  let peaks: Peaks | null = null;
  if (w.wave) { const p = unpackPeaks(w.wave); if (p.n) peaks = p; }
  else if (Array.isArray(w.peaks) && w.peaks.length) peaks = envelopePeaks(w.peaks);
  return { id: w.id, src: w.src, title: w.title, by: w.by ?? '', href: w.href, byHref: w.byHref, art: w.art ?? null, duration: Math.max(0, w.ms / 1000), peaks,
    meta: w.meta, kind: isSoundKind(w.kind) ? w.kind : 'demo' };
}

/** The card in a place, once it is built. */
export const cardOf = (host: Element | null | undefined): SoundCard | null => (host ? cards.get(host as HTMLElement) ?? null : null);

let watching = false;
/** Builds every card not yet built, now and whenever it is called again after new places were added. */
export function mountSounds(root: ParentNode = document): void {
  for (const host of root.querySelectorAll<HTMLElement>('[data-sound]')) {
    if (cards.has(host)) continue;
    let wire: Wire;
    try { wire = JSON.parse(host.dataset.sound!) as Wire; } catch { continue; }
    if (!wire?.id || !wire.src) continue;
    const q = host.dataset.queue;
    const queue = q ? () => [...document.querySelectorAll<HTMLElement>('[data-sound][data-queue="' + CSS.escape(q) + '"]')].filter((h) => h.offsetParent !== null).map((h) => cards.get(h)?.sound).filter((s): s is Sound => !!s) : undefined;
    cards.set(host, mountSound(host, soundFrom(wire), queue));
  }
  if (watching) return;
  watching = true;
  new MutationObserver(() => requestAnimationFrame(() => { for (const [h, c] of cards) { if (h.isConnected) c.refresh(); else { c.destroy(); cards.delete(h); } } }))
    .observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
}
