/**
 * Automatic sound artwork (PROPOSAL, Bogo 2026-12-16, playground /lab/player): the picture a sound has when its
 * creator uploaded none. Uploading a cover is always optional; a custom cover simply replaces this.
 *
 * One visual DNA for every category: a graphite plate, fine silver linework, one restrained atmospheric colour, and a
 * silhouette that reads at 40px. Each category has its own family of drawing; a sound's own id picks the variation, so
 * the same sound has the same picture on every device and visit. Where the audio was measured, the drawing is shaped by
 * it (a voice memo is its own waveform, a drum loop its own transients). Pure and procedural: an SVG string, no
 * network, no model, no cost. Tests: tests/sound-art.test.ts.
 */
import type { Peaks } from './sound';

export const SOUND_KINDS = [
  ['demo', 'Demo'], ['open-verse', 'Open verse'], ['beat', 'Beat'], ['drum-loop', 'Drum loop'], ['melodic-loop', 'Melodic loop'],
  ['loop', 'Loop'], ['sample', 'Sample'], ['one-shot', 'One-shot'], ['voice-memo', 'Voice memo'], ['acapella', 'Acapella'],
  ['stem', 'Stem'], ['instrumental', 'Instrumental'], ['sound-pack', 'Sound pack'], ['remix', 'Remix opportunity'],
] as const;
export type SoundKind = (typeof SOUND_KINDS)[number][0];
export const isSoundKind = (v: unknown): v is SoundKind => SOUND_KINDS.some(([k]) => k === v);

/** Each family's atmosphere: a hue, kept quiet. The sound's id moves it a few degrees. */
const HUE: Record<SoundKind, number> = {
  demo: 222, 'open-verse': 268, beat: 18, 'drum-loop': 6, 'melodic-loop': 190, loop: 160, sample: 42,
  'one-shot': 340, 'voice-memo': 208, acapella: 292, stem: 132, instrumental: 250, 'sound-pack': 30, remix: 318,
};

/** A small seeded generator (mulberry32 over an FNV hash of the seed): the same seed always draws the same picture. */
export function seeded(seed: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) { h ^= seed.charCodeAt(i); h = Math.imul(h, 16777619); }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const S = 240, C = S / 2;
const f = (n: number) => (Math.round(n * 10) / 10).toString();
const INK = '#e9ebef', DIM = '#8d9199';
/** Every stroke's weight, in one place: fine at full size (228px), still a silhouette at 40px. */
const LW = 1.4;
const line = (d: string, o: { w?: number; c?: string; a?: number } = {}) =>
  '<path d="' + d + '" fill="none" stroke="' + (o.c ?? INK) + '" stroke-width="' + f((o.w ?? 1) * LW) + '" stroke-opacity="' + (o.a ?? 1) + '" stroke-linecap="round" stroke-linejoin="round"/>';
const dot = (x: number, y: number, r: number, o: { c?: string; a?: number } = {}) =>
  '<circle cx="' + f(x) + '" cy="' + f(y) + '" r="' + f(r) + '" fill="' + (o.c ?? INK) + '" fill-opacity="' + (o.a ?? 1) + '"/>';
const ring = (x: number, y: number, r: number, o: { w?: number; c?: string; a?: number } = {}) =>
  '<circle cx="' + f(x) + '" cy="' + f(y) + '" r="' + f(r) + '" fill="none" stroke="' + (o.c ?? INK) + '" stroke-width="' + f((o.w ?? 1) * LW) + '" stroke-opacity="' + (o.a ?? 1) + '"/>';
const arcPath = (r: number, a0: number, a1: number, cx = C, cy = C) => {
  const x0 = cx + r * Math.cos(a0), y0 = cy + r * Math.sin(a0), x1 = cx + r * Math.cos(a1), y1 = cy + r * Math.sin(a1);
  return 'M' + f(x0) + ' ' + f(y0) + 'A' + f(r) + ' ' + f(r) + ' 0 ' + (a1 - a0 > Math.PI ? 1 : 0) + ' 1 ' + f(x1) + ' ' + f(y1);
};
const poly = (pts: Array<[number, number]>, close = false) => pts.map((p, i) => (i ? 'L' : 'M') + f(p[0]) + ' ' + f(p[1])).join('') + (close ? 'Z' : '');

/** The measurement at `n` points (the loudest slice each covers), or null when the sound was never measured. */
function shape(p: Peaks | null | undefined, n: number): { hi: number[]; lo: number[]; rms: number[] } | null {
  if (!p || !p.n) return null;
  const hi: number[] = [], lo: number[] = [], rms: number[] = [];
  let top = 0;
  for (let i = 0; i < n; i++) {
    const a = Math.floor((i * p.n) / n), b = Math.max(a + 1, Math.floor(((i + 1) * p.n) / n));
    let h = 0, l = 0, r = 0;
    for (let j = a; j < b && j < p.n; j++) { if (p.hi[j]! > h) h = p.hi[j]!; if (p.lo[j]! > l) l = p.lo[j]!; if (p.rms[j]! > r) r = p.rms[j]!; }
    hi.push(h); lo.push(l); rms.push(r); top = Math.max(top, h, l);
  }
  if (top <= 0.001) return null;
  const k = 1 / top;
  return { hi: hi.map((v) => v * k), lo: lo.map((v) => v * k), rms: rms.map((v) => v * k) };
}

type Draw = (rnd: () => number, tint: string, p: Peaks | null | undefined) => string;

const FAMILY: Record<SoundKind, Draw> = {
  // Demo: a circle still being drawn. Rings that are not closed yet.
  demo: (rnd, tint) => {
    let out = '';
    const n = 4 + Math.floor(rnd() * 2), turn = rnd() * Math.PI * 2;
    for (let i = 0; i < n; i++) {
      const r = 34 + i * (62 / (n - 1)), a0 = turn + i * (0.5 + rnd() * 0.5), sweep = Math.PI * (1.15 + rnd() * 0.6);
      out += line(arcPath(r, a0, a0 + sweep), { w: i === n - 1 ? 1.4 : 1, a: 0.5 + (i / n) * 0.5, c: i === 1 ? tint : INK });
      const ex = C + r * Math.cos(a0 + sweep), ey = C + r * Math.sin(a0 + sweep);
      if (i === n - 1) out += dot(ex, ey, 2.6);
    }
    return out;
  },
  // Open verse: a staff with a space left open, and one line arriving to fill it.
  'open-verse': (rnd, tint) => {
    let out = '';
    const gap0 = 96 + rnd() * 20, gap1 = gap0 + 52 + rnd() * 14, rows = 5, top = 76, step = 22;
    for (let i = 0; i < rows; i++) {
      const y = top + i * step;
      out += line('M36 ' + f(y) + 'H' + f(gap0), { a: 0.85 }) + line('M' + f(gap1) + ' ' + f(y) + 'H204', { a: 0.3 });
    }
    const row = 1 + Math.floor(rnd() * 3), y = top + row * step, lift = 14 + rnd() * 14;
    out += line('M' + f(gap0) + ' ' + f(y) + 'C' + f(gap0 + 18) + ' ' + f(y - lift) + ' ' + f(gap1 - 18) + ' ' + f(y + lift) + ' ' + f(gap1) + ' ' + f(y), { c: tint, w: 1.4 });
    out += line('M' + f(gap0) + ' ' + f(top - 10) + 'V' + f(top + (rows - 1) * step + 10), { a: 0.5, w: 0.8 }) + line('M' + f(gap1) + ' ' + f(top - 10) + 'V' + f(top + (rows - 1) * step + 10), { a: 0.5, w: 0.8 });
    return out;
  },
  // Beat: sixteen steps in four bars. Where the hits land, the step is struck.
  beat: (rnd, tint) => {
    let out = '';
    const g = 4, pitch = 40, o = C - (pitch * (g - 1)) / 2;
    for (let r = 0; r < g; r++) for (let c = 0; c < g; c++) {
      const x = o + c * pitch, y = o + r * pitch, hit = c === 0 || rnd() < (r === 0 ? 0.55 : 0.34), strong = hit && (c === 0 || rnd() < 0.3);
      out += hit ? dot(x, y, strong ? 9 : 5.5, { c: strong && r === 1 ? tint : INK, a: strong ? 1 : 0.85 }) : ring(x, y, 5.5, { a: 0.32, w: 0.8 });
    }
    return out;
  },
  // Drum loop: a turn of the loop, with a stroke at every transient. Measured when the audio was.
  'drum-loop': (rnd, tint, p) => {
    let out = ring(C, C, 44, { a: 0.35, w: 0.8 });
    const n = 64, m = shape(p, n), turn = -Math.PI / 2;
    for (let i = 0; i < n; i++) {
      let v: number;
      if (m) { const prev = m.rms[(i + n - 1) % n]!; v = Math.max(0, m.hi[i]! - prev * 0.6); }
      else v = i % 16 === 0 ? 1 : i % 8 === 0 ? 0.75 : i % 4 === 0 ? 0.45 + rnd() * 0.2 : rnd() < 0.3 ? 0.25 + rnd() * 0.2 : 0.04;
      const a = turn + (i / n) * Math.PI * 2, r0 = 50, r1 = r0 + 4 + Math.min(1, v) * 50;
      out += line('M' + f(C + r0 * Math.cos(a)) + ' ' + f(C + r0 * Math.sin(a)) + 'L' + f(C + r1 * Math.cos(a)) + ' ' + f(C + r1 * Math.sin(a)), { w: v > 0.6 ? 1.6 : 1, a: 0.4 + Math.min(1, v) * 0.6, c: v > 0.85 ? tint : INK });
    }
    return out + dot(C, C, 3);
  },
  // Melodic loop: one line that never ends, folding through itself.
  'melodic-loop': (rnd, tint) => {
    let out = '';
    const a = 2 + Math.floor(rnd() * 2), b = a + 1, ph = rnd() * Math.PI, layers = 5;
    for (let k = 0; k < layers; k++) {
      const pts: Array<[number, number]> = [], R = 84 - k * 9;
      for (let i = 0; i <= 220; i++) { const t = (i / 220) * Math.PI * 2; pts.push([C + R * Math.sin(a * t + ph + k * 0.09), C + R * Math.sin(b * t)]); }
      out += line(poly(pts), { w: k === 0 ? 1.3 : 0.9, a: 1 - k * 0.17, c: k === 2 ? tint : INK });
    }
    return out;
  },
  // Loop: rings turned through one another, a thing that comes back round.
  loop: (rnd, tint) => {
    let out = '';
    const n = 5 + Math.floor(rnd() * 3), turn = rnd() * 180, squash = 0.36 + rnd() * 0.16;
    for (let i = 0; i < n; i++) {
      out += '<ellipse cx="' + C + '" cy="' + C + '" rx="84" ry="' + f(84 * squash) + '" transform="rotate(' + f(turn + (i * 180) / n) + ' ' + C + ' ' + C + ')" fill="none" stroke="' + (i === 0 ? tint : INK) + '" stroke-width="' + (i === 0 ? 1.4 : 0.9) + '" stroke-opacity="' + f(0.45 + (i / n) * 0.5) + '"/>';
    }
    return out + dot(C, C, 2.6);
  },
  // Sample: a piece lifted out of something longer. Crop marks around the part that was taken.
  sample: (rnd, tint, p) => {
    let out = '';
    const n = 34, m = shape(p, n), x0 = 28, w = 184, cut0 = 0.26 + rnd() * 0.14, cut1 = cut0 + 0.32 + rnd() * 0.1;
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1), x = x0 + u * w, inside = u >= cut0 && u <= cut1;
      const v = m ? Math.max(m.hi[i]!, m.lo[i]!) : 0.2 + 0.8 * Math.abs(Math.sin(u * 9 + rnd() * 0.8)) * (0.5 + rnd() * 0.5);
      const hgt = 4 + v * 52;
      out += line('M' + f(x) + ' ' + f(C - hgt) + 'V' + f(C + hgt), { w: inside ? 1.5 : 0.9, a: inside ? 1 : 0.34, c: inside && i % 7 === 0 ? tint : INK });
    }
    const l = x0 + cut0 * w - 5, r = x0 + cut1 * w + 5, t = 44, b = 196, k = 14;
    for (const [x, y, dx, dy] of [[l, t, 1, 1], [r, t, -1, 1], [l, b, 1, -1], [r, b, -1, -1]] as const)
      out += line('M' + f(x + dx * k) + ' ' + y + 'H' + f(x) + 'V' + (y + dy * k), { w: 1.2 });
    return out;
  },
  // One-shot: struck once. A point, and the sound leaving it.
  'one-shot': (rnd, tint, p) => {
    let out = '';
    const n = 30, m = shape(p, n), x0 = 60 + rnd() * 10, tilt = (rnd() - 0.5) * 0.3;
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1), x = x0 + u * 150, v = m ? Math.max(m.hi[i]!, m.lo[i]!) : Math.exp(-u * (3 + rnd())) * (0.85 + rnd() * 0.15);
      const hgt = 2 + v * 74, y = C + (x - x0) * tilt;
      out += line('M' + f(x) + ' ' + f(y - hgt) + 'V' + f(y + hgt), { w: i < 3 ? 1.5 : 0.9, a: 0.35 + v * 0.65 });
    }
    return ring(x0 - 16, C, 14, { c: tint, w: 1.2 }) + dot(x0 - 16, C, 5) + out;
  },
  // Voice memo: the recording itself. Its own waveform, measured, drawn fine.
  'voice-memo': (rnd, tint, p) => {
    let out = '';
    const n = 60, m = shape(p, n), x0 = 30, w = 180;
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1), x = x0 + u * w;
      const up = m ? m.hi[i]! : 0, dn = m ? m.lo[i]! : 0, core = m ? m.rms[i]! : 0;
      out += line('M' + f(x) + ' ' + f(C - 1 - up * 70) + 'V' + f(C + 1 + dn * 70), { w: 0.9, a: 0.5 });
      if (core > 0.02) out += line('M' + f(x) + ' ' + f(C - core * 70) + 'V' + f(C + core * 70), { w: 1.1, c: core > 0.62 ? tint : INK });
    }
    // Spoken, so held in the round of a microphone's grille: two brackets, nothing more.
    return out + line(arcPath(104, Math.PI * 0.86, Math.PI * 1.14), { a: 0.5, w: 0.9 }) + line(arcPath(104, -Math.PI * 0.14, Math.PI * 0.14), { a: 0.5, w: 0.9 }) + (m ? '' : line('M30 120H210', { a: 0.6 }));
  },
  // Acapella: a voice alone. Sound leaving one point, as breath.
  acapella: (rnd, tint) => {
    let out = '';
    const n = 7 + Math.floor(rnd() * 2), ox = 52, open = 0.5 + rnd() * 0.22, wobble = rnd() * Math.PI * 2;
    for (let i = 0; i < n; i++) {
      const r = 26 + i * 21, k = open * (1 - i * 0.04), a0 = -k + Math.sin(wobble + i) * 0.06, a1 = k + Math.sin(wobble + i * 1.7) * 0.06;
      out += line(arcPath(r, a0, a1, ox, C), { w: i === 0 ? 1.5 : 1, a: 1 - (i / n) * 0.75, c: i === 2 ? tint : INK });
    }
    return out + dot(ox, C, 4);
  },
  // Stem: one layer of several. Parallel lanes, each with its own rhythm.
  stem: (rnd, tint) => {
    let out = '';
    const lanes = 4, top = 66, step = 36, pick = Math.floor(rnd() * lanes);
    for (let i = 0; i < lanes; i++) {
      const y = top + i * step, mine = i === pick;
      let x = 30;
      while (x < 208) {
        const on = 6 + rnd() * (mine ? 40 : 26), off = 4 + rnd() * 14, x1 = Math.min(210, x + on);
        out += line('M' + f(x) + ' ' + y + 'H' + f(x1), { w: mine ? 3.4 : 1.3, a: mine ? 1 : 0.6, c: mine ? tint : INK });
        x = x1 + off;
      }
    }
    return out + line('M30 ' + (top - 16) + 'V' + (top + (lanes - 1) * step + 16), { a: 0.4, w: 0.8 });
  },
  // Instrumental: a string between two points, sounding all its harmonics.
  instrumental: (rnd, tint) => {
    let out = '';
    const hs = 4 + Math.floor(rnd() * 2), x0 = 32, x1 = 208, lean = (rnd() - 0.5) * 0.5;
    for (let hN = 1; hN <= hs; hN++) for (const sign of [1, -1]) {
      const pts: Array<[number, number]> = [], amp = 62 / Math.pow(hN, 0.62);
      for (let i = 0; i <= 90; i++) { const u = i / 90; pts.push([x0 + u * (x1 - x0), C + sign * amp * Math.sin(Math.PI * hN * u) * (1 + lean * (u - 0.5))]); }
      out += line(poly(pts), { w: hN === 1 ? 1.3 : 0.85, a: hN === 1 ? 1 : 0.75 - hN * 0.09, c: hN === 2 && sign === 1 ? tint : INK });
    }
    return out + dot(x0, C, 3.2) + dot(x1, C, 3.2);
  },
  // Sound pack: many sounds kept together. A tray of small marks, each a different sound.
  'sound-pack': (rnd, tint) => {
    let out = '';
    const g = 3, cell = 52, gap = 10, o = C - (g * cell + (g - 1) * gap) / 2, lit = Math.floor(rnd() * 9);
    for (let i = 0; i < g * g; i++) {
      const x = o + (i % g) * (cell + gap), y = o + Math.floor(i / g) * (cell + gap), cx = x + cell / 2, cy = y + cell / 2, c = i === lit ? tint : INK;
      out += '<rect x="' + f(x) + '" y="' + f(y) + '" width="' + cell + '" height="' + cell + '" rx="7" fill="none" stroke="' + INK + '" stroke-width="0.8" stroke-opacity="0.38"/>';
      const kind = Math.floor(rnd() * 5);
      if (kind === 0) out += dot(cx, cy, 5, { c });
      else if (kind === 1) out += ring(cx, cy, 11, { c, w: 1.1 });
      else if (kind === 2) out += [-12, -6, 0, 6, 12].map((dx, j) => line('M' + f(cx + dx) + ' ' + f(cy - 4 - ((j * 7 + i * 3) % 11)) + 'V' + f(cy + 4 + ((j * 5 + i) % 9)), { c, w: 1 })).join('');
      else if (kind === 3) out += line('M' + f(cx - 15) + ' ' + f(cy) + 'C' + f(cx - 7) + ' ' + f(cy - 16) + ' ' + f(cx + 7) + ' ' + f(cy + 16) + ' ' + f(cx + 15) + ' ' + f(cy), { c, w: 1.1 });
      else out += line('M' + f(cx - 14) + ' ' + f(cy) + 'H' + f(cx + 14), { c, w: 1.1 }) + dot(cx - 4, cy, 2.6, { c });
    }
    return out;
  },
  // Remix opportunity: the same form twice, the second turned. What they share is where the work is.
  remix: (rnd, tint) => {
    const r = 58, off = 30 + rnd() * 10, ang = rnd() * Math.PI, dx = Math.cos(ang) * off, dy = Math.sin(ang) * off;
    const ax = C - dx / 2, ay = C - dy / 2, bx = C + dx / 2, by = C + dy / 2;
    let out = ring(ax, ay, r, { w: 1.2 }) + ring(bx, by, r, { w: 1.2, a: 0.55 });
    // Hatch only the part both circles cover.
    let hatch = '';
    for (let i = -8; i <= 8; i++) { const o = i * 9; hatch += line('M' + f(C + o - 90) + ' ' + f(C - 90) + 'L' + f(C + o + 90) + ' ' + f(C + 90), { c: tint, w: 1, a: 0.95 }); }
    out += '<clipPath id="rx"><circle cx="' + f(ax) + '" cy="' + f(ay) + '" r="' + r + '"/></clipPath><clipPath id="ry"><circle cx="' + f(bx) + '" cy="' + f(by) + '" r="' + r + '"/></clipPath>';
    out += '<g clip-path="url(#rx)"><g clip-path="url(#ry)">' + hatch + '</g></g>';
    return out + dot(ax, ay, 2.4) + dot(bx, by, 2.4, { a: 0.55 });
  },
};

/** The family's colour for this sound, as "h s% l%" (restrained: low saturation, mid lightness). */
export function artHue(kind: SoundKind, seed: string): number {
  return (HUE[kind] + Math.round((seeded(seed + ':hue')() - 0.5) * 28) + 360) % 360;
}

/**
 * The artwork for a sound with no cover: a complete SVG document (240 by 240, square). `seed` is the sound's own id;
 * `peaks` is its measurement when there is one. The same inputs always give the same string.
 */
export function soundArt(kind: SoundKind, seed: string, peaks?: Peaks | null): string {
  const rnd = seeded(kind + ':' + seed), hue = artHue(kind, seed);
  const tint = 'hsl(' + hue + ' 46% 72%)', glow = 'hsl(' + hue + ' 42% 46%)';
  const gx = 22 + rnd() * 56, gy = 14 + rnd() * 34;
  const body = FAMILY[kind](rnd, tint, peaks);
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + S + ' ' + S + '" width="' + S + '" height="' + S + '">' +
    '<defs><linearGradient id="pl" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#24262b"/><stop offset="0.55" stop-color="#141518"/><stop offset="1" stop-color="#1c1e22"/></linearGradient>' +
    '<radialGradient id="at" cx="' + f(gx) + '%" cy="' + f(gy) + '%" r="78%"><stop offset="0" stop-color="' + glow + '" stop-opacity="0.5"/><stop offset="0.6" stop-color="' + glow + '" stop-opacity="0.12"/><stop offset="1" stop-color="' + glow + '" stop-opacity="0"/></radialGradient></defs>' +
    '<rect width="' + S + '" height="' + S + '" fill="url(#pl)"/><rect width="' + S + '" height="' + S + '" fill="url(#at)"/>' +
    '<rect x="0.5" y="0.5" width="' + (S - 1) + '" height="' + (S - 1) + '" fill="none" stroke="' + DIM + '" stroke-opacity="0.18"/>' +
    body + '</svg>'
  );
}

/** The same picture as an address an <img> can show. */
export const soundArtUrl = (kind: SoundKind, seed: string, peaks?: Peaks | null): string => 'data:image/svg+xml,' + encodeURIComponent(soundArt(kind, seed, peaks));
