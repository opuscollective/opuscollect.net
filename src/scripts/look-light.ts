/**
 * The light a cover gives off: its strongest real colour, once per cover, from a 24 by 24 copy. Null for black, white and
 * grey artwork, or a picture this page may not read; the player is then simply neutral. Used while a look is on (look.css).
 */
import { paletteFrom } from '@/lib/sound';

const known = new Map<string, Promise<string | null>>();
export function lightFrom(url: string): Promise<string | null> {
  let p = known.get(url);
  if (!p) known.set(url, (p = read(url).catch(() => null)));
  return p;
}
async function read(url: string): Promise<string | null> {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.decoding = 'async';
  img.src = url;
  await img.decode();
  const c = document.createElement('canvas');
  c.width = c.height = 24;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, 24, 24);
  const pal = paletteFrom(ctx.getImageData(0, 0, 24, 24).data), top = pal.colors[0];
  return pal.vivid && top ? 'rgb(' + top.map(Math.round).join(' ') + ')' : null;
}
/** Light an element from a cover; the change is the element's own transition. A later cover wins over a slow one. */
export function light(el: HTMLElement, url: string): void {
  el.dataset.litBy = url;
  const set = (v: string | null) => { if (el.dataset.litBy === url) { if (v) el.style.setProperty('--lk-cover', v); else el.style.removeProperty('--lk-cover'); } };
  if (url) void lightFrom(url).then(set); else set(null);
}
