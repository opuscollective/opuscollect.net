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

/**
 * The compositions of a sound that says nothing more about itself than "a song, unfinished" (almost every sound): eight
 * different pictures in one material, so a list of sounds reads as eight records and not one record eight times (Bogo
 * 2027-01-01: "its repetition ... makes the experience feel less personalized"). Mostly tone and mass, few lines; each is
 * one or two paths, because a cover travels inside the page.
 */
const many = (d: string[], o: { w?: number; c?: string; a?: number; cap?: string } = {}) =>
  '<path d="' + d.join('') + '" fill="none" stroke="' + (o.c ?? INK) + '" stroke-width="' + f(o.w ?? 1.6) + '" stroke-opacity="' + (o.a ?? 1) + '" stroke-linecap="' + (o.cap ?? 'round') + '"/>';
/** A made-up loudness curve, smooth, between 0 and 1. A picture, never offered as the sound's own waveform. */
const swell = (rnd: () => number) => { const a = 1 + Math.floor(rnd() * 3), b = 4 + Math.floor(rnd() * 5), p1 = rnd() * 6.3, p2 = rnd() * 6.3; return (u: number) => Math.min(1, Math.max(0.05, (0.5 + 0.5 * Math.sin(a * Math.PI * u + p1)) * 0.72 + (0.5 + 0.5 * Math.sin(b * Math.PI * u + p2)) * 0.28)); };
const grad = (id: string, a: number, b: number, turn = 90) => '<linearGradient id="' + id + '" gradientTransform="rotate(' + turn + ' .5 .5)"><stop offset="0" stop-color="' + INK + '" stop-opacity="' + a + '"/><stop offset="1" stop-color="' + INK + '" stop-opacity="' + b + '"/></linearGradient>';
type Scene = (rnd: () => number, tint: string) => string;
const SCENES: Scene[] = [
  // Moon: one body, lit from its edge, standing over a horizon.
  (rnd, tint) => {
    const r = 54 + rnd() * 26, x = 78 + rnd() * 84, y = 92 + rnd() * 30, h = 150 + rnd() * 26;
    return grad('a', 0.92, 0.04, 60 + rnd() * 60) + '<clipPath id="c"><rect width="240" height="' + f(h) + '"/></clipPath><circle cx="' + f(x) + '" cy="' + f(y) + '" r="' + f(r) + '" fill="url(#a)" clip-path="url(#c)"/>' + many(['M0 ' + f(h) + 'H240'], { w: 1, a: 0.5, c: tint });
  },
  // Ripple: bands of tone leaving one corner, each a little quieter.
  (rnd, tint) => {
    const n = 5 + Math.floor(rnd() * 3), cx = rnd() < 0.5 ? 0 : 240, cy = rnd() < 0.5 ? 0 : 240, step = 250 / n; let out = '';
    for (let i = n; i > 0; i--) out += '<circle cx="' + cx + '" cy="' + cy + '" r="' + f(i * step + rnd() * 10) + '" fill="' + (i === 1 ? tint : INK) + '" fill-opacity="' + f(i === 1 ? 0.7 : 0.1 + rnd() * 0.06) + '"/>';
    return out;
  },
  // Folds: sheets of tone laid over one another, each with its own edge of light.
  (rnd) => {
    const n = 4 + Math.floor(rnd() * 2), lean = (rnd() - 0.5) * 90; let out = grad('a', 0.34, 0, 0);
    for (let i = 0; i < n; i++) { const x = 20 + i * (190 / n) + rnd() * 14, b = x + lean, k = 30 + rnd() * 30; out += '<path d="M' + f(x) + ' 0C' + f(x + k) + ' 80 ' + f(b - k) + ' 160 ' + f(b) + ' 240H' + f(b + 110) + 'C' + f(b + 110 - k) + ' 160 ' + f(x + 110 + k) + ' 80 ' + f(x + 110) + ' 0Z" fill="url(#a)"/>'; }
    return out;
  },
  // Turn: a disc of strokes, loud on one side and quiet on the other.
  (rnd, tint) => {
    const v = swell(rnd), n = 72, d: string[] = [], r0 = 30 + rnd() * 22;
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, r1 = r0 + 6 + v(Math.abs((i / n) * 2 - 1)) * 54; d.push('M' + f(C + r0 * Math.cos(a)) + ' ' + f(C + r0 * Math.sin(a)) + 'L' + f(C + r1 * Math.cos(a)) + ' ' + f(C + r1 * Math.sin(a))); }
    return many(d, { w: 1.7, a: 0.78 }) + dot(C, C, 3, { c: tint });
  },
  // Terrain: lines of level, one range behind the next.
  (rnd, tint) => {
    const d: string[] = [], n = 9, v = swell(rnd), w = swell(rnd), lit = 2 + Math.floor(rnd() * 5); let one = '';
    for (let k = 0; k < n; k++) { let p = ''; const y = 78 + k * 15; for (let i = 0; i <= 24; i++) { const u = i / 24, e = Math.sin(Math.PI * u); p += (i ? 'L' : 'M') + Math.round(u * 240) + ' ' + Math.round(y - e * e * (v(u) * (n - k) + w(1 - u) * k) * 7.5); } if (k === lit) one = p; else d.push(p); }
    return many(d, { w: 1.5, a: 0.55 }) + many([one], { w: 2, c: tint });
  },
  // Eclipse: two bodies, one passing in front of the other.
  (rnd, tint) => {
    const r = 62 + rnd() * 14, t = rnd() * Math.PI * 2, o = 16 + rnd() * 22, x = C + Math.cos(t) * o, y = C + Math.sin(t) * o;
    return grad('a', 0.85, 0.1, (t * 180) / Math.PI + 180) + '<circle cx="120" cy="120" r="' + f(r) + '" fill="url(#a)"/><circle cx="' + f(x) + '" cy="' + f(y) + '" r="' + f(r - 2) + '" fill="#101114"/>' + ring(x, y, r - 2, { w: 0.7, a: 0.45, c: tint });
  },
  // Grain: a field of points, heavier where the sound would be.
  (rnd, tint) => {
    const v = swell(rnd), g = 12, set = ['', '', '', ''], W = [2, 4.5, 8, 12]; 
    for (let y = 0; y < g; y++) for (let x = 0; x < g; x++) { const e = v(x / (g - 1)) * (1 - Math.abs(y - 5.5) / 6.5); set[Math.min(3, Math.floor(e * 4.6))] += 'M' + (21 + x * 18) + ' ' + (21 + y * 18) + 'h0'; }
    return set.map((d, i) => d && '<path d="' + d + '" stroke="' + (i === 3 ? tint : INK) + '" stroke-opacity="' + f(0.35 + i * 0.18) + '" stroke-width="' + W[i] + '" stroke-linecap="round"/>').join('');
  },
  // Rooms: one doorway inside another, the last one lit.
  (rnd, tint) => {
    const n = 4 + Math.floor(rnd() * 2), dx = (rnd() - 0.5) * 44; let out = grad('a', 0.9, 0.25, 90);
    for (let i = 0; i < n; i++) { const k = i / (n - 1), w = 178 - k * 122, x = C - w / 2 + dx * k, y = 34 + k * 62; out += '<path d="M' + f(x) + ' 240V' + f(y + w / 2) + 'a' + f(w / 2) + ' ' + f(w / 2) + ' 0 0 1 ' + f(w) + ' 0V240z" fill="' + (i === n - 1 ? 'url(#a)' : INK) + '" fill-opacity="' + (i === n - 1 ? 1 : 0.09) + '"/>'; }
    return out + many(['M0 239H240'], { w: 1, a: 0.3, c: tint });
  },
];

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
  // A song in progress: one of eight compositions, chosen by the sound's id.
  demo: (rnd, tint) => SCENES[Math.floor(rnd() * SCENES.length)]!(rnd, tint),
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

const LIGHTS = [206, 222, 240, 262, 22];
/** The plate's own depth: five graphites, from near black to slate. */
const PLATE = [['#26282d', '#141518', '#1c1e22'], ['#33363c', '#1d1f23', '#131417'], ['#17181b', '#0e0f11', '#222429'], ['#3c3f46', '#24262b', '#17181c'], ['#1d1f23', '#2a2d32', '#121316']] as const;

/** The family's colour for this sound, as "h s% l%" (restrained: low saturation, mid lightness). */
export function artHue(kind: SoundKind, seed: string): number {
  const r = seeded(seed + ':hue')();
  // A song's plate is one of five quiet lights (steel, slate, ink, dusk, ember); every other kind keeps its own.
  return kind === 'demo' ? LIGHTS[Math.floor(r * LIGHTS.length)]! : (HUE[kind] + Math.round((r - 0.5) * 28) + 360) % 360;
}

/**
 * The artwork for a sound with no cover: a complete SVG document (240 by 240, square). `seed` is the sound's own id;
 * `peaks` is its measurement when there is one. The same inputs always give the same string.
 */
export function soundArt(kind: SoundKind, seed: string, peaks?: Peaks | null): string {
  const rnd = seeded(kind + ':' + seed), hue = artHue(kind, seed);
  // Graphite first: the colour is a breath of light in the plate, never the picture (the interface stays black and white).
  const tint = 'hsl(' + hue + ' 30% 76%)', glow = 'hsl(' + hue + ' ' + Math.round(8 + rnd() * 18) + '% ' + Math.round(38 + rnd() * 18) + '%)';
  const [p0, p1, p2] = PLATE[Math.floor(rnd() * PLATE.length)]!;
  const gx = 22 + rnd() * 56, gy = 14 + rnd() * 34;
  const body = FAMILY[kind](rnd, tint, peaks);
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + S + ' ' + S + '" width="' + S + '" height="' + S + '">' +
    '<defs><linearGradient id="pl" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + p0 + '"/><stop offset="0.55" stop-color="' + p1 + '"/><stop offset="1" stop-color="' + p2 + '"/></linearGradient>' +
    '<radialGradient id="at" cx="' + f(gx) + '%" cy="' + f(gy) + '%" r="78%"><stop offset="0" stop-color="' + glow + '" stop-opacity="0.5"/><stop offset="0.6" stop-color="' + glow + '" stop-opacity="0.12"/><stop offset="1" stop-color="' + glow + '" stop-opacity="0"/></radialGradient></defs>' +
    '<rect width="' + S + '" height="' + S + '" fill="url(#pl)"/><rect width="' + S + '" height="' + S + '" fill="url(#at)"/>' +
    '<rect x="0.5" y="0.5" width="' + (S - 1) + '" height="' + (S - 1) + '" fill="none" stroke="' + DIM + '" stroke-opacity="0.18"/>' +
    body + '</svg>'
  );
}

/** The same picture as an address an <img> can show. */
export const soundArtUrl = (kind: SoundKind, seed: string, peaks?: Peaks | null): string => 'data:image/svg+xml,' + encodeURIComponent(soundArt(kind, seed, peaks)).replace(/%20/g, ' ').replace(/%3D/g, '=').replace(/%3A/g, ':').replace(/%2F/g, '/').replace(/%2C/g, ',');
