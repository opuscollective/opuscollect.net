/**
 * The light a picture gives the page, made once instead of blurred live. A cover is read at 32 by 32, blurred and coloured
 * up there, and that tiny picture is what the page stretches: the same soft light as a 44px blur, with nothing for the
 * phone to work out again as the page scrolls. A picture this page may not read gives no light.
 *   .atmos i, .hj-amb i   the page's own light (background-image); .pf-bn i, a profile's with no banner
 *   .fa, .fr              an audio post's (--fa-art)
 *   .ft__amb img          a profile's featured release (src)
 */
const N = 32, R = 4;
const known = new Map<string, Promise<string | null>>();

function box(d: Uint8ClampedArray, step: number, line: number): void { // one pass along rows or columns, edges held
  const row = new Float32Array(N);
  for (let l = 0; l < N; l++) for (let c = 0; c < 3; c++) {
    for (let i = 0; i < N; i++) { let s = 0; for (let k = -R; k <= R; k++) s += d[(l * line + Math.min(N - 1, Math.max(0, i + k)) * step) * 4 + c]!; row[i] = s / (2 * R + 1); }
    for (let i = 0; i < N; i++) d[(l * line + i * step) * 4 + c] = row[i]!;
  }
}
async function make(url: string): Promise<string | null> {
  const img = new Image();
  img.crossOrigin = 'anonymous'; img.decoding = 'async'; img.src = url;
  await img.decode();
  const c = document.createElement('canvas'); c.width = c.height = N;
  const x = c.getContext('2d', { willReadFrequently: true });
  if (!x) return null;
  const s = Math.min(img.naturalWidth, img.naturalHeight) || N; // the middle of it, uncropped pictures being rare here
  x.imageSmoothingQuality = 'high';
  x.drawImage(img, ((img.naturalWidth || N) - s) / 2, ((img.naturalHeight || N) - s) / 2, s, s, 0, 0, N, N);
  const p = x.getImageData(0, 0, N, N), d = p.data;
  for (let i = 0; i < 2; i++) { box(d, 1, N); box(d, N, 1); }
  for (let i = 0; i < d.length; i += 4) { const g = d[i]! * 0.3 + d[i + 1]! * 0.59 + d[i + 2]! * 0.11; for (let k = 0; k < 3; k++) d[i + k] = g + (d[i + k]! - g) * 1.6; d[i + 3] = 255; }
  x.putImageData(p, 0, 0);
  return c.toDataURL('image/png');
}
export function softLight(url: string): Promise<string | null> {
  let p = known.get(url);
  if (!p) known.set(url, (p = make(url).catch(() => { known.delete(url); return null; }))); // asked again the next time it is drawn
  return p;
}

const ADDRESS = /url\((["']?)(.*?)\1\)/;
const from = (v: string) => { const m = ADDRESS.exec(v); return m && !m[2]!.startsWith('data:image/png') ? m[2]! : ''; };
const seen = new WeakMap<Element, string>();
function draw(el: HTMLElement): void {
  const img = el instanceof HTMLImageElement, sound = el.matches('.fa, .fr');
  const url = img ? (el.src.startsWith('data:image/png') ? '' : el.currentSrc || el.src) : from(sound ? el.style.getPropertyValue('--fa-art') : el.style.backgroundImage);
  if (!url || seen.get(el) === url) return;
  seen.set(el, url); delete el.dataset.soft;
  void softLight(url).then((v) => {
    if (seen.get(el) !== url || !v) return;
    if (img) el.src = v; else if (sound) el.style.setProperty('--fa-art', 'url(' + v + ')'); else el.style.backgroundImage = 'url(' + v + ')';
    el.dataset.soft = '';
  });
}
const WHAT = '.atmos i, .pf-bn i, .hj-amb i, .fa, .fr, .ft__amb img';
export function startAmbient(): void {
  const main = document.getElementById('main');
  if (!main) return;
  let due = 0;
  const all = () => { due = 0; if (!main.querySelector('[data-world], .world')) main.querySelectorAll<HTMLElement>(WHAT).forEach(draw); };
  all();
  // A page put in without a reload, more of the feed, Home choosing another picture.
  new MutationObserver(() => { due ||= requestAnimationFrame(all); }).observe(main, { subtree: true, childList: true, attributes: true, attributeFilter: ['style'] });
}
