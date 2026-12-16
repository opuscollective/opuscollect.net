/**
 * The Opus sound card (PROPOSAL, 2026-12-15, playground /lab/player): the rules, with no browser in them
 * (tests/sound.test.ts). Drawing lives in src/scripts/sound/, the look in src/styles/sound.css.
 *
 * A waveform is always measured from the audio: per slice of time the highest sample, the lowest sample and the
 * loudness (RMS). Nothing here invents a shape; a sound with no measurement is a flat line.
 */

/** Measured audio, one entry per slice of time, each 0..1. `hi` is above the centre line, `lo` below it. */
export interface Peaks { n: number; hi: Float32Array; lo: Float32Array; rms: Float32Array }

export const PEAK_SLICES = 2000;

/** Measure decoded audio (one Float32Array per channel) into `n` slices. Channels are averaged, like a mono mix. */
export function measurePeaks(channels: readonly Float32Array[], n = PEAK_SLICES): Peaks {
  const len = channels[0]?.length ?? 0;
  const out: Peaks = { n, hi: new Float32Array(n), lo: new Float32Array(n), rms: new Float32Array(n) };
  if (!len) return out;
  const k = 1 / channels.length;
  for (let i = 0; i < n; i++) {
    const a = Math.floor((i * len) / n), b = Math.max(a + 1, Math.floor(((i + 1) * len) / n));
    let hi = 0, lo = 0, sq = 0;
    for (let j = a; j < b && j < len; j++) {
      let v = 0;
      for (const c of channels) v += c[j] ?? 0;
      v *= k;
      if (v > hi) hi = v; else if (v < lo) lo = v;
      sq += v * v;
    }
    out.hi[i] = Math.min(1, hi); out.lo[i] = Math.min(1, Math.abs(lo)); out.rms[i] = Math.min(1, Math.sqrt(sq / (b - a)));
  }
  return out;
}

/** Stored form: three bytes per slice (hi, lo, rms), base64. 2,000 slices are 8 KB, small enough to sit beside the file's row. */
export function packPeaks(p: Peaks): string {
  let s = '';
  for (let i = 0; i < p.n; i++) s += String.fromCharCode(Math.round(p.hi[i]! * 255), Math.round(p.lo[i]! * 255), Math.round(p.rms[i]! * 255));
  return btoa(s);
}
export function unpackPeaks(b64: string): Peaks {
  let s = '';
  try { s = atob(b64.replace(/-/g, '+').replace(/_/g, '/')); } catch { /* not a measurement: a flat line */ }
  const n = Math.floor(s.length / 3), p: Peaks = { n, hi: new Float32Array(n), lo: new Float32Array(n), rms: new Float32Array(n) };
  for (let i = 0; i < n; i++) { p.hi[i] = s.charCodeAt(i * 3) / 255; p.lo[i] = s.charCodeAt(i * 3 + 1) / 255; p.rms[i] = s.charCodeAt(i * 3 + 2) / 255; }
  return p;
}

/** The stored form in the URL-safe alphabet, so it can travel in an address beside an upload. */
export const packPeaksUrl = (p: Peaks): string => packPeaks(p).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/**
 * Older uploads kept one number per slice: the highest sample, 0..100, 160 slices. That is a real measurement of the
 * outline (drawn the same above and below the line, as it was measured), but the loudness inside it was never taken:
 * `rms` stays 0, so no inner body is drawn, and the light reads the outline instead (`energyAt`).
 */
export function envelopePeaks(values: readonly number[]): Peaks {
  const n = values.length, p: Peaks = { n, hi: new Float32Array(n), lo: new Float32Array(n), rms: new Float32Array(n) };
  for (let i = 0; i < n; i++) { const v = Math.max(0, Math.min(1, (values[i] ?? 0) / 100)); p.hi[i] = v; p.lo[i] = v; }
  return p;
}

/**
 * The measurement at `count` columns. Fewer columns than slices: each column keeps the loudest slice it covers, so a
 * transient is never averaged away. More columns than slices: the nearest slice, never an invented in-between.
 */
export function columns(p: Peaks, count: number): Peaks {
  const out: Peaks = { n: count, hi: new Float32Array(count), lo: new Float32Array(count), rms: new Float32Array(count) };
  if (!p.n) return out;
  for (let i = 0; i < count; i++) {
    const a = Math.floor((i * p.n) / count), b = Math.max(a + 1, Math.floor(((i + 1) * p.n) / count));
    let hi = 0, lo = 0, sq = 0, m = 0;
    for (let j = a; j < b && j < p.n; j++) { if (p.hi[j]! > hi) hi = p.hi[j]!; if (p.lo[j]! > lo) lo = p.lo[j]!; sq += p.rms[j]! * p.rms[j]!; m++; }
    out.hi[i] = hi; out.lo[i] = lo; out.rms[i] = m ? Math.sqrt(sq / m) : 0;
  }
  return out;
}

/** Loudness at a moment (0..1 of the sound), for light that follows the audio without touching the audio itself. */
export function energyAt(p: Peaks, at: number): number {
  if (!p.n) return 0;
  const i = Math.max(0, Math.min(p.n - 1, Math.floor(at * p.n)));
  // A measurement with no loudness in it (an older upload's outline): about a third of the peak, for the light only.
  return p.rms[i]! || p.hi[i]! * 0.35;
}

/**
 * The thinnest stroke that stays crisp: whole device pixels only. One device pixel at 1x and 2x (0.5 CSS px on a
 * Retina display), two at 3x (0.67 CSS px), where a single pixel is too faint to read. `gap` strokes sit between.
 */
export function strokePlan(dpr: number, cssWidth: number, gap = 2): { stroke: number; pitch: number; count: number } {
  const d = Math.max(1, dpr || 1), stroke = Math.max(1, Math.round(d / 2)), pitch = stroke * (1 + Math.max(1, gap));
  return { stroke, pitch, count: Math.max(1, Math.floor((cssWidth * d) / pitch)) };
}

export function fmtTime(seconds: number): string {
  const s = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0)), m = Math.floor(s / 60), h = Math.floor(m / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? h + ':' + String(m % 60).padStart(2, '0') + ':' + ss : m + ':' + ss;
}
/** How a screen reader hears the position. */
export function spokenTime(seconds: number, duration: number): string {
  const part = (v: number) => { const s = Math.max(0, Math.floor(v)), m = Math.floor(s / 60); return (m ? m + (m === 1 ? ' minute ' : ' minutes ') : '') + (s % 60) + (s % 60 === 1 ? ' second' : ' seconds'); };
  return part(seconds) + ' of ' + part(duration);
}

/** Seeking from the keyboard: arrows 5 s (Shift 15 s), Page keys a tenth, Home and End, digits 0 to 9 as tenths. Null = not a seek key. */
export function seekKey(key: string, shift: boolean, time: number, duration: number): number | null {
  if (!(duration > 0)) return null;
  const step = shift ? 15 : 5, clamp = (v: number) => Math.max(0, Math.min(duration, v));
  switch (key) {
    case 'ArrowRight': case 'ArrowUp': return clamp(time + step);
    case 'ArrowLeft': case 'ArrowDown': return clamp(time - step);
    case 'PageUp': return clamp(time + duration / 10);
    case 'PageDown': return clamp(time - duration / 10);
    case 'Home': return 0;
    case 'End': return duration;
  }
  return /^[0-9]$/.test(key) ? (duration * Number(key)) / 10 : null;
}

// ---- Living artwork: the colours a cover really has.

export type RGB = [number, number, number];
export interface Palette {
  /** Up to four colours the artwork is made of, the most present first. Empty for a cover with no colour in it. */
  colors: RGB[];
  /** The artwork's average colour and brightness (0 black, 1 white). */
  mean: RGB; luma: number;
  /** False for black, white and grey covers: the card then takes the neutral (silver) light. */
  vivid: boolean;
}
const lumaOf = (r: number, g: number, b: number) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
/** A pixel with a colour of its own: not black, white, grey, or the faint tint of a white coat in a JPEG. */
function coloured(r: number, g: number, b: number): boolean {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 510;
  return d >= 44 && d / (255 - Math.abs(max + min - 255)) >= 0.25 && l >= 0.12 && l <= 0.93;
}

/**
 * Read a small copy of the cover (RGBA bytes, any size; 32 by 32 is plenty). Pixels are grouped by hue; a group counts
 * by how much of the cover it fills and how much colour it carries, so a pink sky outweighs a white coat and a grey
 * disc gives no colour at all. No colour is ever made up: every entry is the average of real pixels.
 */
export function paletteFrom(rgba: ArrayLike<number>): Palette {
  const BINS = 12, sum = Array.from({ length: BINS }, () => [0, 0, 0, 0, 0]); // r, g, b, weight, pixels
  let mr = 0, mg = 0, mb = 0, px = 0;
  for (let i = 0; i + 3 < rgba.length; i += 4) {
    const r = rgba[i]!, g = rgba[i + 1]!, b = rgba[i + 2]!;
    if (rgba[i + 3]! < 128) continue;
    mr += r; mg += g; mb += b; px++;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 510, d = max - min;
    if (!coloured(r, g, b)) continue;
    const sat = d / (255 - Math.abs(max + min - 255));
    let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    if (h < 0) h += 6;
    const bin = sum[Math.min(BINS - 1, Math.floor((h / 6) * BINS))]!, w = sat * (1 - Math.abs(l - 0.55));
    bin[0]! += r * w; bin[1]! += g * w; bin[2]! += b * w; bin[3]! += w; bin[4]!++;
  }
  if (!px) return { colors: [], mean: [128, 128, 128], luma: 0.5, vivid: false };
  const mean: RGB = [Math.round(mr / px), Math.round(mg / px), Math.round(mb / px)];
  const top = Math.max(...sum.map((b) => b[3]!));
  const colors = sum
    .filter((b) => b[4]! / px >= 0.05 && b[3]! >= top * 0.08) // a face or a logo is not what the cover is made of
    .sort((a, b) => b[3]! - a[3]!)
    .slice(0, 4)
    .map((b): RGB => [Math.round(b[0]! / b[3]!), Math.round(b[1]! / b[3]!), Math.round(b[2]! / b[3]!)]);
  const covered = sum.reduce((n, b) => n + b[4]!, 0) / px;
  return { colors, mean, luma: lumaOf(mean[0], mean[1], mean[2]), vivid: colors.length > 0 && covered >= 0.12 };
}

/**
 * The light a cover gives: the same small copy, kept to its colours. A pixel with no colour of its own (the white
 * coat, the black hair, the parental-advisory box) takes the colour around it; every colour is then set to one depth
 * (`value`, its strongest channel: deep under dark glass, bright under frosted white) and made a little purer, so
 * what spreads behind the card is the cover's pink, orange and violet where they really are, never grey mud.
 * Changes `rgba` in place (a square of `size` pixels) and returns its brightness. Only for covers that have colour.
 */
export const deepen = (c: readonly number[], value: number): RGB => {
  // Purer: the weakest channel is at most 30% of the strongest, so a skin tone reads as the orange it is, not as tan.
  const max = Math.max(1, c[0]!, c[1]!, c[2]!), min = Math.min(c[0]!, c[1]!, c[2]!), k = value / max;
  const pure = Math.max(1.25, min / max > 0.3 ? 0.7 / (1 - min / max) : 1);
  return c.slice(0, 3).map((v) => Math.max(0, Math.min(255, Math.round((max - (max - v) * pure) * k)))) as RGB;
};
export function lightField(rgba: Uint8ClampedArray | number[], size: number, fallback: RGB, value = 222): number {
  const n = size * size, keep = new Uint8Array(n), src = Array.from(rgba);
  for (let i = 0; i < n; i++) {
    keep[i] = coloured(src[i * 4]!, src[i * 4 + 1]!, src[i * 4 + 2]!) ? 1 : 0;
  }
  let total = 0;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x;
    let r = src[i * 4]!, g = src[i * 4 + 1]!, b = src[i * 4 + 2]!;
    if (!keep[i]) {
      let sr = 0, sg = 0, sb = 0, w = 0;
      for (let rad = 2; rad <= size && !w; rad *= 2) {
        for (let yy = Math.max(0, y - rad); yy <= Math.min(size - 1, y + rad); yy++) for (let xx = Math.max(0, x - rad); xx <= Math.min(size - 1, x + rad); xx++) {
          const j = yy * size + xx;
          if (!keep[j]) continue;
          const k = 1 / (1 + (xx - x) * (xx - x) + (yy - y) * (yy - y));
          sr += src[j * 4]! * k; sg += src[j * 4 + 1]! * k; sb += src[j * 4 + 2]! * k; w += k;
        }
      }
      if (w) { r = sr / w; g = sg / w; b = sb / w; } else [r, g, b] = fallback;
    }
    [r, g, b] = deepen([r, g, b], value);
    rgba[i * 4] = r; rgba[i * 4 + 1] = g; rgba[i * 4 + 2] = b; rgba[i * 4 + 3] = 255;
    total += lumaOf(r, g, b);
  }
  return n ? total / n : 0.5;
}

/**
 * How much glass stands between the artwork's light and the words, 0..1. Type on the card is always the scheme's own
 * ink (white on dark glass, charcoal on frosted white), so the only risk is a cover as bright, or as dark, as the
 * type: the brighter the cover under white type, the denser the glass. Checked in the tests against white and black covers.
 */
export function veilFor(luma: number, scheme: 'dark' | 'light'): number {
  const l = Math.max(0, Math.min(1, luma));
  return Math.round((scheme === 'dark' ? 0.12 + l * 0.5 : 0.5 + (1 - l) * 0.3) * 100) / 100;
}
/** WCAG contrast of the scheme's type against the worst the glass can show (the cover's average colour through the veil). */
export function contrastThrough(luma: number, scheme: 'dark' | 'light'): number {
  const v = veilFor(luma, scheme), lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const glass = scheme === 'dark' ? 0.05 : 1, ink = scheme === 'dark' ? 0.957 : 0.102;
  const back = lin(glass * v + luma * (1 - v)), fore = lin(ink);
  return (Math.max(back, fore) + 0.05) / (Math.min(back, fore) + 0.05);
}
