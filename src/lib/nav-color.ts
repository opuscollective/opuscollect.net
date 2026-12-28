/**
 * Colour for the side bar's places (src/lib/look.ts, /lab/sidebar). One colour is chosen per place; what is drawn is
 * worked out from it for each theme, so any colour a person picks stays visible:
 *   --h-<place>   the colour on the bar itself, never under 3:1 against it (4.5:1 is for words; these are pictures)
 *   --ht-<place>  the colour as an app-icon tile, deep enough for a white drawing on it to reach 3:1
 *   --hg-<place>  the drawing on that tile: white, or near black on a pale tile
 * A neutral colour is ink, not paint: it turns over with the theme. Pure; tests/nav-color.test.ts.
 */
type Three = [number, number, number];
const toLin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toSrgb = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
const lin = (h: string) => [1, 3, 5].map((i) => toLin(parseInt(h.slice(i, i + 2), 16) / 255)) as Three;

export function toOklch(h: string): Three {
  const [r, g, b] = lin(h);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, k = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, Math.hypot(a, k), Math.atan2(k, a)];
}
/** The nearest colour a screen can show: the lightness and the hue are kept, the strength gives way. */
export function fromOklch([L, C, h]: Three): string {
  for (let c = C; ; c -= 0.004) {
    const a = Math.max(0, c) * Math.cos(h), b = Math.max(0, c) * Math.sin(h);
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
    const v = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
    if (c <= 0 || v.every((x) => x > -0.001 && x < 1.001)) return '#' + v.map((x) => Math.round(255 * toSrgb(Math.min(1, Math.max(0, x)))).toString(16).padStart(2, '0')).join('');
  }
}
const lum = (h: string) => { const [r, g, b] = lin(h); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a: string, b: string) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

export interface Place { on: string; tile: string; glyph: string }
/** `sat` 1 is the colour as chosen; `light` moves its lightness, in hundredths. `bar` is what it stands on. */
export function placeColor(hex: string, dark: boolean, bar: string, sat = 1, light = 0): Place {
  const [L0, C0, h] = toOklch(hex), plain = C0 < 0.03, C = C0 * sat, ink = '#131316';
  const L = Math.min(0.98, Math.max(0.2, (plain && !dark ? 1.14 - L0 : L0) + (dark ? light : -light) / 100));
  const until = (from: number, step: number, ok: (c: string) => boolean) => { let l = from, c = fromOklch([l, C, h]); while (!ok(c) && l > 0.1 && l < 0.99) c = fromOklch([(l += step), C, h]); return c; };
  const on = until(L, dark ? 0.01 : -0.01, (c) => contrast(c, bar) >= 3);
  if (plain) return { on, tile: on, glyph: contrast('#ffffff', on) >= contrast(ink, on) ? '#ffffff' : ink };
  // White belongs on it unless reaching 3:1 would turn the colour into another one (amber into brown): then the drawing is dark.
  const own = Math.min(0.98, Math.max(0.3, L0 + light / 100)), deep = until(Math.min(own, 0.72), -0.005, (c) => contrast('#ffffff', c) >= 3);
  if (own - toOklch(deep)[0] > 0.1) return { on, tile: fromOklch([own, C, h]), glyph: ink };
  return { on, tile: deep, glyph: '#ffffff' };
}
