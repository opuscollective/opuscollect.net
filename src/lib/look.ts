/**
 * A "look" is one complete set of visual decisions for Opus: colour, type, shape, material, motion and the few
 * treatments that can be drawn more than one way (tabs, bubbles, a Session invitation). The identity playground
 * (/lab/identity) edits looks; `lookCss` turns one into the custom properties that src/styles/look.css reads.
 *
 * Pure and dependency-free, used by the server (the stylesheet at /lab/identity/look.css) and the browser (live
 * edits). Preview and local builds only: nothing on production asks for a look, so the product keeps its own tokens.
 * Rules and values are explained in docs/visual-identity.md; checked by tests/look.test.ts.
 */
import { placeColor } from './nav-color.ts';

export type Theme = 'dark' | 'light';
export type LookId = 'now' | 'a' | 'b' | 'c' | 'd' | 'e';
export type Value = string | number;
export type Values = Record<string, Value>;

interface Base { key: string; label: string; group: Group }
export interface ColorToken extends Base { type: 'color' }
export interface RangeToken extends Base { type: 'range'; min: number; max: number; step: number; unit: string }
export interface PickToken extends Base { type: 'pick'; options: [string, string][] }
export type Token = ColorToken | RangeToken | PickToken;
export type Group = 'Color' | 'Type' | 'Shape' | 'Material' | 'Motion' | 'Treatment' | 'Side bar';
export const GROUPS: Group[] = ['Color', 'Type', 'Shape', 'Material', 'Motion', 'Treatment', 'Side bar'];

const c = (key: string, label: string): ColorToken => ({ key, label, group: 'Color', type: 'color' });
const r = (group: Group, key: string, label: string, min: number, max: number, step: number, unit = ''): RangeToken => ({ key, label, group, type: 'range', min, max, step, unit });
const hue = (key: string, label: string): ColorToken => ({ key, label, group: 'Side bar', type: 'color' });
const p = (group: Group, key: string, label: string, options: [string, string][]): PickToken => ({ key, label, group, type: 'pick', options });

export const TOKENS: Token[] = [
  c('canvas', 'Canvas'), c('nav', 'Side bar'), c('surface', 'Surface'), c('elevated', 'Elevated'), c('hover', 'Hover'), c('selected', 'Selected'),
  c('text', 'Primary text'), c('text2', 'Secondary text'), c('text3', 'Muted text'),
  r('Color', 'lift', 'Darker or lighter', -14, 14, 1),  r('Color', 'contrast', 'Surface contrast', 0.4, 1.8, 0.05, '×'), r('Color', 'warmth', 'Warmth', 0, 10, 1), r('Color', 'cool', 'Coolness', 0, 10, 1),
  r('Color', 'divider', 'Divider', 0, 20, 0.5, '%'), r('Color', 'border', 'Border', 0, 30, 0.5, '%'), r('Color', 'shadow', 'Shadow', 0, 100, 2, '%'),

  p('Type', 'family', 'Family', [['system', 'System'], ['inter', 'Inter'], ['geist', 'Geist'], ['native', 'Native']]), r('Type', 'heft', 'Lighter or heavier', -80, 80, 10),
  r('Type', 'wBody', 'Body weight', 300, 500, 10), r('Type', 'wUi', 'Button weight', 400, 650, 10), r('Type', 'wName', 'Name weight', 400, 650, 10), r('Type', 'wHead', 'Heading weight', 450, 700, 10),
  r('Type', 'wDisplay', 'Display weight', 450, 750, 10),
  // One weight per role (docs/typography.md): a role is changed here, never in a feature's own sheet.
  r('Type', 'wTitle', 'Page title weight', 450, 750, 10), r('Type', 'wSect', 'Section title weight', 450, 700, 10), r('Type', 'wAuth', 'Sign-in title weight', 300, 700, 10), r('Type', 'wLabel', 'Small label weight', 400, 650, 10),
  r('Type', 'wTab', 'Tab weight', 400, 650, 10), r('Type', 'wTabOn', 'Chosen tab weight', 450, 700, 10), r('Type', 'wInput', 'Typed text weight', 380, 550, 10), r('Type', 'trackT', 'Title spacing', -45, 0, 1, '‰'), r('Type', 'wNav', 'Navigation weight', 350, 600, 10), r('Type', 'wNavOn', 'Current place weight', 400, 700, 10),
  r('Type', 'fsBody', 'Body size', 14, 18, 0.5, 'px'), r('Type', 'fsHead', 'Section size', 16, 24, 0.5, 'px'), r('Type', 'fsTitle', 'Page title size', 22, 36, 1, 'px'), r('Type', 'fsDisplay', 'Display name size', 26, 52, 1, 'px'),
  r('Type', 'track', 'Letter spacing', -30, 10, 1, '‰'), r('Type', 'lh', 'Line height', 1.3, 1.7, 0.01), r('Type', 'density', 'Density', 0.85, 1.2, 0.01, '×'),

  r('Shape', 'round', 'Sharper or rounder', 0.4, 1.5, 0.05, '×'),
  r('Shape', 'rSm', 'Small radius', 4, 14, 1, 'px'), r('Shape', 'rMd', 'Medium radius', 6, 20, 1, 'px'), r('Shape', 'rLg', 'Card radius', 10, 28, 1, 'px'), r('Shape', 'rPanel', 'Panel and menu radius', 10, 30, 1, 'px'),
  r('Shape', 'rBub', 'Bubble radius', 12, 26, 1, 'px'), r('Shape', 'rBtn', 'Button radius', 8, 30, 1, 'px'), r('Shape', 'rFind', 'Field radius', 8, 26, 1, 'px'),
  r('Shape', 'padX', 'Side padding', 12, 28, 1, 'px'), r('Shape', 'padY', 'Row padding', 6, 16, 1, 'px'), r('Shape', 'gap', 'Section spacing', 20, 56, 2, 'px'),
  r('Shape', 'railW', 'Side bar width', 220, 288, 2, 'px'), r('Shape', 'railRow', 'Navigation row', 36, 52, 1, 'px'), r('Shape', 'icon', 'Navigation icon', 20, 27, 0.5, 'px'),

  r('Material', 'alpha', 'Floating opacity', 40, 100, 1, '%'), r('Material', 'blur', 'Blur', 0, 40, 1, 'px'), r('Material', 'inner', 'Inner highlight', 0, 16, 0.5, '%'),
  r('Material', 'art', 'Artwork influence', 0, 100, 2, '%'), r('Material', 'ambient', 'Ambient light', 0, 60, 2, '%'),
  p('Material', 'navMat', 'Phone bar', [['solid', 'Solid'], ['smoke', 'Smoked'], ['clear', 'Clear']]), p('Material', 'compMat', 'Composer', [['tonal', 'Tonal'], ['lifted', 'Lifted'], ['line', 'Outlined']]),

  r('Motion', 'mPress', 'Press', 40, 160, 5, 'ms'), r('Motion', 'mHover', 'Hover', 60, 240, 5, 'ms'), r('Motion', 'mSel', 'Selection', 100, 400, 10, 'ms'), r('Motion', 'mMenu', 'Menus', 100, 320, 10, 'ms'), r('Motion', 'mModal', 'Dialogs', 140, 400, 10, 'ms'),
  r('Motion', 'mSheet', 'Phone sheets', 160, 440, 10, 'ms'), r('Motion', 'mSide', 'Side bar', 140, 440, 10, 'ms'), r('Motion', 'mPage', 'Changing screen', 0, 440, 10, 'ms'), r('Motion', 'mAtm', 'Atmosphere', 0, 1400, 50, 'ms'),
  p('Motion', 'ease', 'Easing', [['settle', 'Settle'], ['swift', 'Swift'], ['even', 'Even']]), r('Motion', 'press', 'Press depth', 0, 6, 0.5, '%'),

  p('Treatment', 'tNav', 'Current place', [['surface', 'Soft surface'], ['floating', 'Raised surface'], ['plain', 'Icon and weight only']]),
  p('Treatment', 'tTabs', 'Tabs', [['soft', 'Soft selection'], ['track', 'Floating in a track'], ['quiet', 'Quiet tone']]),
  p('Treatment', 'tHover', 'Hover', [['surface', 'Surface'], ['bright', 'Brighten']]),
  p('Treatment', 'tBtn', 'Main button', [['solid', 'Solid'], ['soft', 'Softened'], ['tonal', 'Tonal']]),
  p('Treatment', 'tCreate', 'Create', [['main', 'Main button'], ['quiet', 'Quiet surface']]),
  p('Treatment', 'tBub', 'Message bubbles', [['mono', 'Black and white'], ['soft', 'Soft white'], ['tonal', 'Tonal']]),
  p('Treatment', 'tInv', 'Session invitation', [['bubble', 'In the bubble'], ['card', 'Activity card'], ['atmos', 'Atmospheric']]),
  p('Treatment', 'tFace', 'Pictures', [['plain', 'Plain'], ['hairline', 'Hairline'], ['cut', 'Cut from the page']]),
  p('Treatment', 'tLive', 'Presence', [['ring', 'Ring and dot'], ['dot', 'Dot only'], ['fine', 'Fine ring']]),

  // Soft Graphite, the side bar chosen 2026-12-25 with Phosphor's icons, and what is still being decided about it: colour
  // (/lab/sidebar). The older navigation values above (weight, row, width, icon) move only the bar as it was.
  p('Side bar', 'tBar', 'Side bar', [['now', 'As it was'], ['b', 'Soft Graphite']]),
  p('Side bar', 'tHue', 'Colour', [['mono', 'Monochrome'], ['glyph', 'Coloured icons'], ['tile', 'App icons'], ['tint', 'Soft tint'], ['active', 'When active'], ['opus', 'Opus']]),
  hue('hHome', 'Home'), hue('hSearch', 'Search'), hue('hWorld', 'World'), hue('hSounds', 'Sounds'), hue('hSessions', 'Sessions'), hue('hMessages', 'Messages'), hue('hBell', 'Notifications'), hue('hCreate', 'Create'),
  r('Side bar', 'bSat', 'Saturation', 0, 160, 5, '%'), r('Side bar', 'bLight', 'Icon brightness', -20, 20, 1), r('Side bar', 'bInk', 'Neutral icon strength', 50, 100, 1, '%'),
  r('Side bar', 'bTile', 'Tile opacity', 30, 100, 2, '%'), r('Side bar', 'bTint', 'Tint opacity', 4, 50, 1, '%'), r('Side bar', 'bTileS', 'Tile size', 24, 32, 0.5, 'px'), r('Side bar', 'bGlyph', 'Drawing size', 14, 22, 0.5, 'px'), r('Side bar', 'bTileR', 'Tile corner', 5, 14, 0.5, 'px'),
  p('Side bar', 'tArt', 'Drawings on tiles', [['own', 'Drawn for Opus'], ['family', 'Same as the family']]), r('Side bar', 'bRest', 'Colour at rest', 0, 100, 2, '%'),
  p('Side bar', 'tSel', 'Current icon', [['solid', 'Solid'], ['line', 'Heavier line']]), p('Side bar', 'tHov', 'Colour on hover', [['none', 'None'], ['hint', 'A trace'], ['full', 'Full']]),
  p('Side bar', 'tIcon', 'Family', [['native', 'Native'], ['phosphor', 'Phosphor'], ['iconoir', 'Iconoir'], ['opus', 'Opus']]),
  r('Side bar', 'bSize', 'Icon size', 18, 24, 0.5, 'px'), r('Side bar', 'bStroke', 'Stroke', 1.2, 2, 0.05, 'px'),
  p('Side bar', 'bFont', 'Typeface', [['app', 'As the app'], ['geist', 'Geist'], ['inter', 'Inter'], ['system', 'System'], ['instrument', 'Instrument']]),
  r('Side bar', 'bFs', 'Text size', 14, 17, 0.25, 'px'), r('Side bar', 'bWhite', 'Text brightness', 80, 100, 1, '%'), r('Side bar', 'bW', 'Weight', 380, 560, 10), r('Side bar', 'bWOn', 'Current place weight', 440, 680, 10),
  r('Side bar', 'bRow', 'Row height', 38, 56, 1, 'px'), r('Side bar', 'bGap', 'Icon to text', 8, 18, 0.5, 'px'), r('Side bar', 'bWidth', 'Width', 208, 280, 2, 'px'), r('Side bar', 'bSel', 'Selected surface', 0, 14, 0.5, '%'),
  p('Side bar', 'tCount', 'Unread', [['badge', 'Red number'], ['dot', 'Red dot'], ['number', 'Plain number'], ['pill', 'Grey pill']]), hue('bRed', 'Badge red'), p('Side bar', 'tAcct', 'Account', [['surface', 'Always a surface'], ['rest', 'Lifts when used']]),
  p('Side bar', 'tMake', 'Create', [['circle', 'Circle'], ['centre', 'Wide'], ['disc', 'Circle and word']]), p('Side bar', 'tOpen', 'Create opens', [['grow', 'Circle to menu'], ['menu', 'Menu'], ['smart', 'Fan when narrow'], ['fan', 'Always a fan']]),
  r('Side bar', 'bR', 'Fan curve', 110, 280, 5, 'px'), r('Side bar', 'bMs', 'Create time', 0, 400, 10, 'ms'),
];
export const TOKEN = new Map(TOKENS.map((t) => [t.key, t]));

/** Colour is chosen per theme; everything else is shared by both. */
export const isColor = (key: string) => TOKEN.get(key)?.group === 'Color';

interface Preset { id: LookId; name: string; line: string; dark: Values; light: Values; shared: Values }
const pal = (hex: string, more: Values): Values => {
  const k = ['canvas', 'nav', 'surface', 'elevated', 'hover', 'selected', 'text', 'text2', 'text3'];
  return { ...Object.fromEntries(hex.split(' ').map((h, i) => [k[i]!, '#' + h.toLowerCase()])), lift: 0, contrast: 1, warmth: 0, cool: 0, ...more };
};
/** What every direction starts from: the brief's own middle values, so a preset states only what makes it itself. */
const COMMON: Values = {
  family: 'system', heft: 0, round: 1, wBody: 400, wUi: 530, wName: 520, wHead: 580, wDisplay: 620, wTitle: 500, wSect: 500, wAuth: 340, wLabel: 500, wTab: 530, wTabOn: 530, wInput: 400, trackT: -32, wNav: 430, wNavOn: 530, fsBody: 15.5, fsHead: 19, fsTitle: 27, fsDisplay: 38, track: -12, lh: 1.48, density: 1,
  rSm: 9, rMd: 12, rLg: 18, rPanel: 16, rBub: 20, rBtn: 22, rFind: 16, padX: 20, padY: 10, gap: 36, railW: 244, railRow: 44, icon: 23,
  alpha: 90, blur: 20, inner: 4, art: 40, ambient: 16, navMat: 'smoke', compMat: 'tonal',
  mPress: 90, mHover: 140, mSel: 200, mMenu: 180, mModal: 230, mSheet: 260, mSide: 250, mPage: 240, mAtm: 700, ease: 'settle', press: 2,
  tBar: 'now', tHue: 'mono', hHome: '#f5f5f7', hSearch: '#c7c7cc', hWorld: '#5c9dff', hSounds: '#a98bf5', hSessions: '#f07fa8', hMessages: '#38bdb8', hBell: '#e9ab45', hCreate: '#ffffff', bSat: 100, bLight: 0, bInk: 94, bTile: 100, bTint: 17, bTileS: 28, bGlyph: 18, bTileR: 8, tArt: 'own', bRest: 82, tSel: 'solid', tHov: 'hint',
  tIcon: 'phosphor', bSize: 20, bStroke: 1.5, bFont: 'app', bFs: 14.5, bWhite: 96, bW: 400, bWOn: 520, bRow: 42, bGap: 12, bWidth: 220, bSel: 6, tCount: 'badge', bRed: '#e22e2c', tAcct: 'surface', tMake: 'circle', tOpen: 'grow', bR: 160, bMs: 240,
  tNav: 'surface', tTabs: 'soft', tHover: 'surface', tBtn: 'solid', tCreate: 'main', tBub: 'mono', tInv: 'card', tFace: 'plain', tLive: 'ring',
};

export const PRESETS: Record<Exclude<LookId, 'now'>, Preset> = {
  a: { id: 'a', name: 'Obsidian', line: 'Today’s black, refined',
    dark: pal('0A0A0A 101010 171717 1E1E1E 252525 292929 F7F7F7 AAAAAA 929292', { divider: 7, border: 12, shadow: 60 }),
    light: pal('FFFFFF FAFAFA F5F5F5 FFFFFF F0F0F0 E9E9E9 111111 4A4A4A 696969', { divider: 8, border: 14, shadow: 20 }),
    shared: { ...COMMON, wNavOn: 560, wHead: 600, wDisplay: 650, wUi: 550, rLg: 16, rBub: 20, rMd: 11, inner: 3, art: 30, ambient: 10 } },
  b: { id: 'b', name: 'Soft Graphite', line: 'Warmer, lighter, softest type',
    dark: pal('191919 212121 262626 2C2C2C 313131 363636 F2F2F2 B4B4B4 999999', { divider: 5, border: 9, shadow: 30 }),
    light: pal('FBFBFA F4F4F2 F1F1EF FFFFFF ECECE9 E4E4E0 1F1F1E 52524F 6B6B67', { divider: 6, border: 11, shadow: 12 }),
    shared: { ...COMMON, wNav: 400, wNavOn: 500, wHead: 550, wDisplay: 570, wUi: 500, wName: 500, fsBody: 16, lh: 1.54, rBub: 22, rFind: 22, rMd: 13, rLg: 20, rPanel: 18, inner: 2, art: 24, ambient: 8, tTabs: 'quiet', tBub: 'tonal', tInv: 'bubble', tBtn: 'soft', tCreate: 'quiet', compMat: 'lifted' } },
  c: { id: 'c', name: 'Atmospheric Black', line: 'Soft black, a trace of cool',
    dark: pal('121214 19191C 1D1D20 242427 2B2B2F 303034 F4F4F5 B2B2B8 96969E', { divider: 5.5, border: 10, shadow: 44 }),
    light: pal('FBFBFC F3F3F5 F1F1F4 FFFFFF EAEAEE E1E1E6 18181B 4F4F57 696972', { divider: 7, border: 12, shadow: 14 }),
    shared: { ...COMMON, art: 30, ambient: 8, tTabs: 'track', tBub: 'soft', tInv: 'card', compMat: 'lifted', tBar: 'b' } },
  d: { id: 'd', name: 'Studio', line: 'The artwork lights the room',
    dark: pal('0A0A0B 0A0A0B 161618 1E1E21 262629 2D2D31 F1F1F2 B0B0B4 94949A', { divider: 4, border: 8, shadow: 64 }),
    light: pal('F4F4F5 F4F4F5 FCFCFD FFFFFF EAEAED E0E0E4 19191B 4C4C52 63636A', { divider: 6, border: 9, shadow: 18 }),
    shared: { ...COMMON, wDisplay: 560, fsDisplay: 42, wHead: 560, wNav: 420, fsHead: 20, gap: 46, padX: 22, rLg: 20, rPanel: 20, rBub: 22, alpha: 78, blur: 28, inner: 6, art: 86, ambient: 44, navMat: 'clear', compMat: 'lifted', tNav: 'plain', tTabs: 'quiet', tInv: 'atmos', tBub: 'soft', tFace: 'hairline', tLive: 'fine', mAtm: 850 } },
  e: { id: 'e', name: 'Opus Synthesis', line: 'Recommended: soft, exact, lit by the music',
    dark: pal('111112 161617 1B1B1D 232325 282829 2D2D2F F3F3F4 B4B4B8 9A9A9F', { divider: 5, border: 9, shadow: 46 }),
    light: pal('FBFBFB F4F4F5 F1F1F2 FFFFFF EBEBED E3E3E5 18181A 4E4E53 66666C', { divider: 6.5, border: 11, shadow: 14 }),
    shared: { ...COMMON, wNav: 420, wNavOn: 520, wHead: 560, wDisplay: 590, wUi: 520, wName: 510, lh: 1.5, rBub: 21, rFind: 20, inner: 5, art: 60, ambient: 30, tTabs: 'soft', tBub: 'soft', tInv: 'atmos', tBtn: 'solid', tCreate: 'quiet', compMat: 'lifted' } },
};
/** The side bar's places that carry a colour. */
export const PLACES = ['hHome', 'hSearch', 'hWorld', 'hSounds', 'hSessions', 'hMessages', 'hBell', 'hCreate'];
/** The colours Bogo's brief starts from, as given, beside the refined set the looks use. */
export const HIS_COLORS: Values = { hHome: '#f5f5f7', hSearch: '#c7c7cc', hWorld: '#4285f4', hSounds: '#a078f5', hSessions: '#ff5147', hMessages: '#34c759', hBell: '#ffae35', hCreate: '#ffffff' };
/** Bogo's own C, chosen 2026-12-25 as the primary direction, with Soft Graphite as its side bar. His type is as he set it.
 *  The dark tones are a step deeper than the preset's and the artwork's light is stronger, for the material brief of the
 *  same day ("too flat, generic"): glass needs a dark page and something to catch. (His two navigation weights are the
 *  earlier bar's; Soft Graphite has its own.) */
const WORN = 'c_d.canvas-0b0b0d_d.nav-131315_d.surface-151518_d.elevated-1a1a1d_d.hover-212124_d.selected-29292d_family-geist_wNav-520_wNavOn-510_art-46_ambient-26_bSize-24_bStroke-1.65_bFs-16.5_bW-520_bWOn-620_bRow-50_bGap-14.5_bWidth-240_bSel-7';
/**
 * How strong the type is (Bogo 2026-12-31: "our typography is slightly too thin"; "Do not indiscriminately bold
 * everything"). The same look four ways, compared at /lab/type. `opus` is worn: B's reading text with C's titles and places.
 */
const INK = '_d.text2-bebec4_d.text3-a3a3ab_l.text2-46464e_l.text3-5e5e67';
export const TYPE_LOOKS = {
  current: WORN,
  refined: WORN + INK + '_wBody-410_wUi-550_wName-550_wHead-600_wDisplay-610_wTitle-600_wSect-600_wAuth-550_wLabel-510_wTab-500_wTabOn-580_wInput-450_trackT-m28_bW-480_bWOn-600',
  confident: WORN + INK + '_wBody-430_wUi-600_wName-600_wHead-640_wDisplay-660_wTitle-650_wSect-640_wAuth-600_wLabel-550_wTab-540_wTabOn-620_wInput-470_trackT-m24_bW-520_bWOn-640_bStroke-1.6',
  opus: WORN + INK + '_wBody-420_wUi-570_wName-570_wHead-610_wDisplay-640_wTitle-640_wSect-600_wAuth-580_wLabel-520_wTab-520_wTabOn-600_wInput-460_trackT-m27',
};
export const PICK = TYPE_LOOKS.opus;
export const LOOK_IDS: LookId[] = ['now', 'a', 'b', 'c', 'd', 'e'];
export const lookName = (id: LookId) => (id === 'now' ? 'Opus today' : PRESETS[id].name);

/** A look being viewed: a preset, the values changed from it, and (for colour) which theme each change belongs to. */
export interface Look { id: LookId; dark: Values; light: Values; shared: Values }
export const look = (id: LookId): Look => ({ id, dark: {}, light: {}, shared: {} });

export function baseValue(id: LookId, theme: Theme, key: string): Value {
  const f = PRESETS[id === 'now' ? 'a' : id];
  return (isColor(key) ? f[theme][key] : f.shared[key])!;
}
export function valueOf(l: Look, theme: Theme, key: string): Value {
  return (isColor(key) ? l[theme][key] : l.shared[key]) ?? baseValue(l.id, theme, key);
}
export const isChanged = (l: Look, theme: Theme, key: string) => (isColor(key) ? l[theme] : l.shared)[key] !== undefined;
export function setValue(l: Look, theme: Theme, key: string, v: Value | null): Look {
  const slot = isColor(key) ? theme : 'shared', next = { ...l[slot] };
  if (v === null || v === baseValue(l.id, theme, key)) delete next[key]; else next[key] = v;
  return { ...l, [slot]: next };
}
export const changes = (l: Look) => Object.keys(l.dark).length + Object.keys(l.light).length + Object.keys(l.shared).length;

/** A value from outside (an address, a cookie, a file) is used only when it is exactly the kind of value its control makes. */
export function cleanValue(key: string, raw: unknown): Value | null {
  const t = TOKEN.get(key);
  if (!t) return null;
  if (t.type === 'color') return typeof raw === 'string' && /^#?[0-9a-f]{6}$/i.test(raw) ? '#' + raw.replace('#', '').toLowerCase() : null;
  if (t.type === 'pick') return t.options.some(([k]) => k === raw) ? (raw as string) : null;
  const n = typeof raw === 'number' ? raw : typeof raw === 'string' && /^-?\d{1,4}(\.\d{1,3})?$/.test(raw) ? Number(raw) : NaN;
  return Number.isFinite(n) ? Math.min(t.max, Math.max(t.min, n)) : null;
}

/** Short enough for an address or a cookie: `c` or `c_d.canvas-101012_rBub-22`. Colour changes say their theme. */
export function encode(l: Look): string {
  const part = (pre: string, v: Values) => Object.entries(v).map(([k, x]) => pre + k + '-' + String(x).replace('#', '').replace(/^-/, 'm'));
  return [l.id, ...part('d.', l.dark), ...part('l.', l.light), ...part('', l.shared)].join('_');
}
export function decode(raw: string | null | undefined): Look | null {
  if (!raw || raw.length > 3000) return null;
  const [id, ...rest] = raw.split('_');
  if (!LOOK_IDS.includes(id as LookId)) return null;
  let l = look(id as LookId);
  for (const x of rest) {
    const m = /^(?:([dl])\.)?([a-zA-Z0-9]+)-([a-z0-9.]+)$/.exec(x);
    if (!m) continue;
    const key = m[2]!, t = TOKEN.get(key), v = cleanValue(key, t?.type === 'range' ? m[3]!.replace(/^m/, '-') : m[3]!);
    if (v === null || isColor(key) !== !!m[1]) continue;
    l = setValue(l, m[1] === 'l' ? 'light' : 'dark', key, v);
  }
  return l;
}

// ---------- colour ----------
type Rgb = [number, number, number];
const rgb = (h: string): Rgb => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rgb;
const hex = (v: Rgb) => '#' + v.map((x) => Math.round(Math.min(255, Math.max(0, x))).toString(16).padStart(2, '0')).join('');
const lum = (h: string) => { const [a, b, d] = rgb(h).map((x) => { const s = x / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }) as Rgb; return 0.2126 * a + 0.7152 * b + 0.0722 * d; };
export function ratio(a: string, b: string): number { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }

const TONES = ['canvas', 'nav', 'surface', 'elevated', 'hover', 'selected'];
/** The palette after the sliders that move all of it: lift (every tone up or down together), contrast (distance from the canvas), warmth and coolness. */
export function palette(l: Look, theme: Theme): Record<string, string> {
  const get = (k: string) => String(valueOf(l, theme, k)), num = (k: string) => Number(valueOf(l, theme, k));
  const base = rgb(get('canvas')), k = num('contrast'), shift = num('cool') - num('warmth');
  const tone = (h: string): string => hex(rgb(h).map((x, i) => num('lift') + base[i]! + (x - base[i]!) * k + (i === 2 ? shift : i === 0 ? -shift : 0) * 0.6) as Rgb);
  return { ...Object.fromEntries(TONES.map((t) => [t, tone(get(t))])), text: get('text'), text2: get('text2'), text3: get('text3') };
}

const EASE: Record<string, string> = { settle: 'cubic-bezier(.2,.8,.2,1)', swift: 'cubic-bezier(.32,.72,0,1)', even: 'cubic-bezier(.4,0,.2,1)' };
const FAMILY: Record<string, string> = {
  system: "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI Variable Text', 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif",
  inter: "'Inter Variable', system-ui, sans-serif", instrument: "'Instrument Sans Variable', system-ui, sans-serif", geist: "'Geist Variable', system-ui, sans-serif", native: 'ui-sans-serif, system-ui, sans-serif',
};

/** Every custom property look.css reads, for one theme. */
export function lookVars(l: Look, theme: Theme): Record<string, string> {
  const pal = palette(l, theme), n = (k: string) => Number(valueOf(l, theme, k)), out: Record<string, string> = {};
  for (const [k, v] of Object.entries(pal)) out['--lk-' + k] = v;
  const ink = theme === 'dark' ? '255 255 255' : '10 10 14';
  out['--lk-divider'] = `rgb(${ink} / ${n('divider') / 100})`;
  out['--lk-border'] = `rgb(${ink} / ${n('border') / 100})`;
  const s = n('shadow') / 100;
  out['--lk-shadow'] = `0 1px 2px rgb(0 0 0 / ${(s * 0.35).toFixed(3)}), 0 10px 32px -8px rgb(0 0 0 / ${s.toFixed(3)})`;
  // On white the highlight is the paper itself, so it is drawn much stronger there and still reads as nothing.
  out['--lk-inner'] = `inset 0 1px 0 rgb(255 255 255 / ${(theme === 'dark' ? n('inner') / 100 : Math.min(0.9, n('inner') / 8)).toFixed(3)})`;
  for (const t of TOKENS) {
    // The highlight is a finished shadow above, so its number must not overwrite it.
    if (t.type !== 'range' || t.group === 'Color' || t.key === 'inner' || t.key === 'bWhite') continue;
    const all = /^w[A-Z]/.test(t.key) ? (x: number) => Math.min(750, Math.max(300, x + n('heft'))) : /^r[A-Z]/.test(t.key) ? (x: number) => Math.round(x * n('round') * 10) / 10 : (x: number) => x;
    const v = all(n(t.key)), name = '--lk-' + t.key;
    out[name] = t.key.startsWith('track') ? v / 1000 + 'em' : t.unit === 'px' || t.unit === 'ms' ? v + t.unit : t.key === 'press' ? String(1 - v / 100) : t.unit === '%' ? v + '%' : String(v);
  }
  // Where you are always outweighs where you could go, whatever the two sliders say.
  out['--lk-wNavOn'] = String(Math.min(750, Math.max(Number(out['--lk-wNavOn']), Number(out['--lk-wNav']) + 60)));
  out['--lk-bWOn'] = String(Math.max(n('bWOn'), n('bW') + 40));
  // Strokes are chosen in screen pixels and drawn in each family's own units, so what the drawings need is the ratio.
  out['--lk-bK'] = String(Math.round((n('bStroke') / n('bSize')) * 1e4) / 1e4);
  // The bar's own surface, as look-rail.css mixes it, near enough to judge a colour against.
  for (const k of PLACES) {
    const at = placeColor(String(valueOf(l, theme, k)), theme === 'dark', pal.nav!, n('bSat') / 100, n('bLight')), name = k.slice(1).toLowerCase();
    out['--h-' + name] = at.on; out['--ht-' + name] = at.tile; out['--hg-' + name] = at.glyph;
  }
  out['--lk-bRed'] = String(valueOf(l, theme, 'bRed'));
  // Names: near white on black, near black on white.
  const w = n('bWhite') / 100, g = theme === 'dark' ? Math.round(255 * w) : Math.round((1 - w) * 400) + 2;
  out['--lk-bWhite'] = `rgb(${g} ${g} ${Math.min(255, g + 2)})`;
  const own = String(valueOf(l, theme, 'bFont'));
  out['--lk-bFont'] = own === 'app' ? 'inherit' : FAMILY[own]!;
  out['--lk-ease'] = EASE[String(valueOf(l, theme, 'ease'))]!;
  out['--lk-font'] = FAMILY[String(valueOf(l, theme, 'family'))]!;
  return out;
}
/** The treatments, as attributes on <html>: `data-lk-tabs="soft"`. */
export function lookAttrs(l: Look): Record<string, string> {
  const out: Record<string, string> = {};
  for (const t of TOKENS) if (t.type === 'pick' && !['family', 'ease', 'bFont'].includes(t.key)) out['data-lk-' + t.key.replace(/^t(?=[A-Z])/, '').toLowerCase()] = String(valueOf(l, 'dark', t.key));
  return out;
}
/** Both themes as CSS, for a page whose theme can change after it loads. */
export function lookCss(l: Look): string {
  return (['light', 'dark'] as Theme[]).map((t) => `html[data-look][data-theme='${t}']{${Object.entries(lookVars(l, t)).map(([k, v]) => k + ':' + v).join(';')}}`).join('\n');
}

/** Words for a person: what this look is and only what was changed from its direction. */
export function summary(l: Look): string {
  const say = (k: string, v: Value) => { const t = TOKEN.get(k)!; return t.label + ' ' + (t.type === 'pick' ? t.options.find(([o]) => o === v)?.[1] : t.type === 'range' ? v + t.unit : v); };
  const list = (v: Values) => Object.entries(v).map(([k, x]) => say(k, x)).join(', ');
  return [lookName(l.id) + (changes(l) ? ', with:' : ', unchanged'), l.shared && list(l.shared), list(l.dark) && 'Dark: ' + list(l.dark), list(l.light) && 'Light: ' + list(l.light)].filter(Boolean).join('\n');
}
/** Design tokens as JSON, resolved, for keeping or handing over. */
export function exportTokens(l: Look): string {
  const theme = (t: Theme) => ({ ...palette(l, t), ...Object.fromEntries(['divider', 'border', 'shadow'].map((k) => [k, valueOf(l, t, k)])) });
  return JSON.stringify({ look: lookName(l.id), config: encode(l), dark: theme('dark'), light: theme('light'), shared: Object.fromEntries(TOKENS.filter((t) => t.group !== 'Color').map((t) => [t.key, valueOf(l, 'dark', t.key)])) }, null, 2);
}

/** The few questions worth answering first, in plain words. Everything else stays one tab away. */
export const SIMPLE: [string, string][] = [['lift', 'Darker or lighter'], ['contrast', 'Flatter or more layered'], ['heft', 'Lighter or heavier words'], ['fsBody', 'Reading size'], ['round', 'Sharper or rounder'], ['art', 'How much the artwork lights things'],
  ['tTabs', 'Tabs'], ['tInv', 'Session invitation'], ['tBub', 'My messages']];
