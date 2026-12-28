/**
 * The Motion Playground's settings (/lab/interactions, preview and local builds only; docs/motion-playground.md): four
 * presets, what each control may be, how they travel in the address, and how they become the same custom properties the
 * product reads. Pure, so it is tested (tests/motion-lab.test.ts). "Opus" is what src/styles/tokens.css ships.
 */
import { CURVES, TIMINGS, bezier, springCurve } from './motion-system.ts';

export interface Lab {
  /** Motion at all, and the reduced version of it. */
  on: boolean; reduced: boolean;
  /** Every duration, times this. */
  speed: number;
  /** How things arrive. */
  ease: 'opus' | 'standard' | 'spatial' | 'linear';
  /** 0 settles without passing its place. */
  bounce: number;
  /** One dial over distance, blur and stagger. */
  amount: number;
  hover: number; press: number; distance: number; blur: number; shadow: number; stagger: number;
  /** What follows a finger: how hard it is pulled, how soon it stops, how far it gives, how much is enlarged. */
  stiff: number; damp: number; stretch: number; magnify: number;
  /** Glass: how much of the surface is there, and one dial over its light, edge and colour. */
  opacity: number; material: number;
}
export type PresetId = 'a' | 'b' | 'c' | 'd';
export const PRESETS: Record<PresetId, { name: string; line: string; v: Lab }> = {
  a: { name: 'Minimal', line: 'Fades and surfaces. Almost nothing travels.', v: { on: true, reduced: false, speed: 0.7, ease: 'standard', bounce: 0, amount: 0.5, hover: 0.5, press: 0.985, distance: 4, blur: 0, shadow: 0.4, stagger: 0, stiff: 700, damp: 1, stretch: 0, magnify: 0, opacity: 94, material: 0.5 } },
  b: { name: 'Native', line: 'Close to a phone’s own system: springs, a deeper press.', v: { on: true, reduced: false, speed: 1.15, ease: 'spatial', bounce: 0.15, amount: 1, hover: 0.8, press: 0.96, distance: 12, blur: 10, shadow: 0.8, stagger: 12, stiff: 380, damp: 0.86, stretch: 100, magnify: 12, opacity: 80, material: 1.2 } },
  c: { name: 'Expressive', line: 'Everything a step further. Tiring by the tenth time, on purpose.', v: { on: true, reduced: false, speed: 1.35, ease: 'opus', bounce: 0.32, amount: 1.4, hover: 1.6, press: 0.93, distance: 20, blur: 16, shadow: 1.3, stagger: 36, stiff: 260, damp: 0.6, stretch: 180, magnify: 24, opacity: 72, material: 1.6 } },
  d: { name: 'Opus', line: 'Recommended. What the app now uses.', v: { on: true, reduced: false, speed: 1, ease: 'opus', bounce: 0, amount: 1, hover: 1, press: 0.97, distance: 8, blur: 6, shadow: 0.8, stagger: 14, stiff: 520, damp: 1, stretch: 100, magnify: 8, opacity: 86, material: 1 } },
};
export const PRESET_IDS: PresetId[] = ['a', 'b', 'c', 'd'];
export type RangeKey = Exclude<keyof Lab, 'on' | 'reduced' | 'ease'>;
export const RANGES: { key: RangeKey; label: string; min: number; max: number; step: number; show: (v: number) => string }[] = [
  { key: 'speed', label: 'Duration', min: 0.4, max: 2, step: 0.05, show: (v) => '×' + v.toFixed(2) },
  { key: 'amount', label: 'Intensity', min: 0, max: 2, step: 0.05, show: (v) => Math.round(v * 100) + '%' },
  { key: 'bounce', label: 'Bounce', min: 0, max: 0.5, step: 0.01, show: (v) => (v ? Math.round(v * 100) + '%' : 'None') },
  { key: 'hover', label: 'Hover', min: 0, max: 2, step: 0.05, show: (v) => Math.round(v * 100) + '%' },
  { key: 'press', label: 'Press', min: 0.88, max: 1, step: 0.005, show: (v) => (v < 1 ? '−' + ((1 - v) * 100).toFixed(1) + '%' : 'None') },
  { key: 'distance', label: 'Distance', min: 0, max: 32, step: 1, show: (v) => v + 'px' },
  { key: 'blur', label: 'Blur', min: 0, max: 24, step: 1, show: (v) => (v ? v + 'px' : 'None') },
  { key: 'shadow', label: 'Shadow', min: 0, max: 2, step: 0.05, show: (v) => Math.round(v * 100) + '%' },
  { key: 'stagger', label: 'Stagger', min: 0, max: 60, step: 1, show: (v) => (v ? v + 'ms' : 'None') },
  { key: 'stiff', label: 'Spring strength', min: 120, max: 900, step: 10, show: (v) => String(v) },
  { key: 'damp', label: 'Damping', min: 0.4, max: 1.4, step: 0.02, show: (v) => (v >= 1 ? 'No overshoot' : Math.round(v * 100) + '%') },
  { key: 'stretch', label: 'Stretch', min: 0, max: 250, step: 5, show: (v) => (v ? v + '%' : 'None') },
  { key: 'magnify', label: 'Magnification', min: 0, max: 40, step: 1, show: (v) => (v ? '+' + v + '%' : 'None') },
  { key: 'opacity', label: 'Glass opacity', min: 50, max: 100, step: 1, show: (v) => v + '%' },
  { key: 'material', label: 'Glass intensity', min: 0, max: 2, step: 0.05, show: (v) => Math.round(v * 100) + '%' },
];
export const EASES: { key: Lab['ease']; label: string; curve: string }[] = [
  { key: 'opus', label: 'Ease out', curve: bezier(CURVES.find((c) => c.name === '--m-out')!.at) },
  { key: 'standard', label: 'Standard', curve: bezier(CURVES.find((c) => c.name === '--m-ease')!.at) },
  { key: 'spatial', label: 'Spatial', curve: bezier(CURVES.find((c) => c.name === '--m-spatial')!.at) },
  { key: 'linear', label: 'Linear', curve: 'linear' },
];
export const curveOf = (l: Lab) => EASES.find((e) => e.key === l.ease)!.curve;

/** Anything outside what a control allows comes back as the preset's own value. */
export function cleanLab(raw: unknown, base: PresetId = 'd'): Lab {
  const from = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>, out: Lab = { ...PRESETS[base].v };
  for (const r of RANGES) { const n = from[r.key]; if (typeof n === 'number' && n >= r.min && n <= r.max) out[r.key] = n; }
  if (typeof from.on === 'boolean') out.on = from.on;
  if (typeof from.reduced === 'boolean') out.reduced = from.reduced;
  if (EASES.some((e) => e.key === from.ease)) out.ease = from.ease as Lab['ease'];
  return out;
}
export const changed = (l: Lab, p: PresetId) => (Object.keys(l) as (keyof Lab)[]).filter((k) => l[k] !== PRESETS[p].v[k]);
/** In the address: the preset's letter, then only what differs from it. */
export function encodeLab(p: PresetId, l: Lab): string {
  return p + changed(l, p).map((k) => '_' + k + '-' + (typeof l[k] === 'boolean' ? Number(l[k]) : l[k])).join('');
}
export function decodeLab(s: string | null | undefined): { p: PresetId; l: Lab } {
  const [head, ...rest] = (s ?? '').split('_'), p = PRESET_IDS.includes(head as PresetId) ? (head as PresetId) : 'd', raw: Record<string, unknown> = { ...PRESETS[p].v };
  for (const x of rest) { const i = x.indexOf('-'), k = x.slice(0, i), v = x.slice(i + 1); raw[k] = k === 'ease' ? v : k === 'on' || k === 'reduced' ? v === '1' : v === '' ? undefined : Number(v); }
  return { p, l: cleanLab(raw, p) };
}

/** Timings that are older than the shared list but still in use; the same dial moves them. */
const OLDER: [string, number][] = [['--m-control', 210], ['--m-card', 220], ['--m-modal', 230], ['--m-page', 260], ['--m-travel', 500], ['--m-page-out', 90]];
/** The settings as the custom properties the product's own components read. */
export function labVars(l: Lab): Record<string, string> {
  const v: Record<string, string> = {}, still = !l.on || l.reduced;
  const ms = (n: number) => `calc(${+(n * l.speed).toFixed(1)}ms * var(--m-scale))`;
  for (const t of TIMINGS) v[t.name] = ms(t.ms);
  for (const [k, n] of OLDER) v[k] = ms(n);
  // Left alone, these are the app's own (tokens.css).
  if (l.ease !== 'opus') v['--m-out'] = v['--m-arrive'] = curveOf(l);
  if (l.bounce > 0) { v['--m-spring'] = springCurve(l.bounce); v['--m-pop'] = springCurve(Math.min(0.5, l.bounce + 0.1)); }
  v['--m-tap'] = String(still ? 1 : l.press);
  v['--m-tap-sm'] = String(still ? 1 : +(1 - (1 - l.press) * 2).toFixed(3));
  v['--m-press'] = String(still ? 1 : +(1 - (1 - l.press) * 0.66).toFixed(3));
  v['--m-step'] = (still ? 0 : +(l.distance * l.amount).toFixed(1)) + 'px';
  v['--il-hover'] = String(l.hover); v['--il-shadow'] = String(l.shadow);
  v['--il-blur'] = (still ? 0 : +(l.blur * l.amount).toFixed(1)) + 'px';
  // Glass is material, not motion, so it is the same with motion off. The three weights keep their distance from each other.
  if (l.opacity !== 86) { v['--glass-thin'] = l.opacity + '%'; v['--glass-regular'] = Math.min(100, l.opacity + 2) + '%'; v['--glass-dense'] = Math.min(100, l.opacity + 8) + '%'; }
  if (l.material !== 1) { v['--glass-blur'] = Math.round(24 * l.material) + 'px'; v['--glass-sat'] = String(+(1 + 0.5 * l.material).toFixed(2)); v['--glass-line'] = `color-mix(in srgb, var(--text) ${+(8.5 * l.material).toFixed(1)}%, transparent)`; }
  return v;
}
/** What "Copy settings" puts on the clipboard: readable, and enough to change tokens.css by hand. */
export function labText(p: PresetId, l: Lab, url: string): string {
  const diff = changed(l, p);
  return ['Opus motion settings: ' + PRESETS[p].name + (diff.length ? ', changed: ' + diff.join(', ') : ''), url, '',
    ...RANGES.map((r) => r.label + ': ' + r.show(l[r.key])), 'Easing: ' + EASES.find((e) => e.key === l.ease)!.label + ' ' + curveOf(l), '',
    ...TIMINGS.map((t) => t.name + ': ' + Math.round(t.ms * l.speed) + 'ms; /* ' + t.what + ' */')].join('\n');
}

/** Every demonstration, in the order they are listed. `where` says honestly what it is. */
export type Where = 'app' | 'lab' | 'try';
export const WHERE: Record<Where, string> = { app: 'In the app', lab: 'Playground only', try: 'Experiment' };
export interface DemoInfo { id: string; name: string; group: string; where: Where; line: string }
const d = (group: string, rows: [string, string, Where, string][]): DemoInfo[] => rows.map(([id, name, where, line]) => ({ id, name, group, where, line }));
export const DEMOS: DemoInfo[] = [
  ...d('Native', [
    ['stretch', 'Selection that stretches', 'app', 'The leading edge sets off first. The words never move. Change your mind halfway.'],
    ['bend', 'Bar that bends', 'lab', 'Press and slide along the bar; pull away to let go. A tap works as always.'],
    ['glass', 'Frosted glass', 'app', 'Three weights and a solid one, over pictures. Opacity and Intensity are under Adjust.'],
    ['create', 'Create to composer', 'lab', 'One surface: the button, its menu, then the post. The app opens the composer from the same place.'],
    ['screen', 'Picture to full screen', 'app', 'It grows out of the one you pressed and goes back there.'],
    ['states', 'Working, done, try again', 'app', 'The button keeps its size through all of it.'],
    ['ring', 'Progress ring', 'app', 'Measured, unmeasured, and broken off.'],
    ['heart', 'Like', 'app', 'It lands at once. Taking it back is quiet.'],
    ['copy', 'Copy link', 'app', 'The answer is where you pressed.'],
    ['why', 'Why it can’t be pressed', 'lab', 'Press Publish with no name: it says why and takes you there.'],
    ['switches', 'Switches', 'app', 'Follows quick changes without catching up.'],
    ['stack', 'People you both know', 'app', 'Rest a mouse on the faces, or press for the list.'],
  ]),
  ...d('Controls', [
    ['press', 'Buttons', 'app', 'Down in 80 ms, up a little slower. Hold one, or press it quickly several times.'],
    ['hover', 'Hover', 'app', 'A surface or a light change, never a line under the words. Needs a mouse; touch gets the press.'],
    ['select', 'Selection', 'app', 'One surface glides to what you choose, even if you change your mind on the way.'],
    ['menu', 'Menus', 'app', 'Each opens from the corner of its own button, upwards when there is no room below.'],
    ['fold', 'Sections that fold', 'app', 'Open and close it again halfway.'],
    ['code', 'Code entry', 'lab', 'Type, or paste 123 456. Any six digits work here; 000000 shows the error.'],
    ['badge', 'Unread count', 'lab', 'Only the digit that changed moves.'],
  ]),
  ...d('Navigation', [
    ['bar', 'Side bar and Create', 'lab', 'The real side bar. Collapse it, or open Create. Its design is decided in its own playground.'],
    ['header', 'Header that compacts', 'lab', 'Scroll the page inside the frame.'],
    ['theme', 'Theme change', 'try', 'The new theme opens from the button.'],
  ]),
  ...d('Lists', [
    ['filter', 'Filter results', 'app', 'What stays keeps its identity and glides to its new place.'],
    ['order', 'Reorder a playlist', 'app', 'Drag the handle, or select it and use the arrow keys. A tap on the handle shows Up and Down.'],
    ['swipe', 'Swipe actions', 'app', 'Swipe a row left. The same actions are always behind its button.'],
    ['remove', 'Remove and undo', 'app', 'The row goes, the gap closes, and Undo puts it back where it was.'],
  ]),
  ...d('Overlays', [
    ['sheet', 'Bottom sheet', 'app', 'On a phone it follows your finger; pull it down to close.'],
    ['toast', 'Messages that stack', 'app', 'Three at most, the same one never twice. One can be undone.'],
    ['confirm', 'Confirmation', 'app', 'The check draws once, for something finished.'],
  ]),
  ...d('Loading', [
    ['image', 'A picture arriving', 'app', 'Its place is kept. A soft version sharpens only if it was slow.'],
    ['load', 'Loading and empty', 'app', 'The shape of what is coming, then the thing itself in the same place.'],
    ['upload', 'Upload progress', 'app', 'Real bytes in the app. Here the transfer is simulated.'],
    ['link', 'Lost connection', 'app', 'Counts down to the next try, then offers a button. Simulated here.'],
  ]),
  ...d('Signature', [
    ['fan', 'Faces that open', 'app', 'Rest a mouse on them, or press. A press opens the list; it never joins anything.'],
    ['invite', 'Session invitation', 'lab', 'Press through its states. Only what changed moves.'],
    ['player', 'Player opening', 'app', 'One recording, one player. It keeps playing as it opens and closes.'],
    ['person', 'Person to profile', 'app', 'The picture you pressed becomes the profile’s own.'],
    ['count', 'Dashboard numbers', 'lab', 'Never counts up from zero. Example numbers.'],
  ]),
  ...d('Experiments', [
    ['flap', 'Split-flap', 'try', 'For one short line, once. Not for anything read often.'],
    ['light', 'Border light', 'try', 'The edge nearest the pointer catches light.'],
    ['depth', 'Carousel depth', 'try', 'Covers turn away as they leave the middle.'],
    ['compare', 'Before and after', 'try', 'Drag, or use the arrow keys.'],
    ['dither', 'Dithered portrait', 'try', 'A picture resolves out of dots. Artwork moments only.'],
  ]),
];
export const demoOf = (id: string | null | undefined) => DEMOS.find((x) => x.id === id) ?? DEMOS[0]!;
