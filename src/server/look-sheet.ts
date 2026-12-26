/** The stylesheet of a look, put together from its values (src/lib/look.ts), look.css, look-rail.css, look-glass.css and look-calm.css. */
import css from '@/styles/look.css?inline';
import rail from '@/styles/look-rail.css?inline';
import glass from '@/styles/look-glass.css?inline';
import calm from '@/styles/look-calm.css?inline';
import inter from '@/assets/lab/fonts/inter.woff2?url';
import geist from '@/assets/lab/fonts/geist.woff2?url';
import instrument from '@/assets/lab/fonts/instrument.woff2?url';
import { PICK, decode, look, lookCss, type Look } from '../lib/look';

const face = (name: string, url: string, more = '') => `@font-face{font-family:'${name}';src:url('${url}') format('woff2');font-weight:100 900;font-display:swap${more}}`;
const GEIST = face('Geist Variable', geist);
const rules = (l: Look) => [lookCss(l), css, rail, glass, calm].join('\n');

/** Any look, with every family the playground offers. */
export const labSheet = (l: Look) => [face('Inter Variable', inter), GEIST, face('Instrument Sans Variable', instrument, ';ascent-override:108%') /* its own metrics sit a pixel high beside an icon */, rules(l)].join('\n');

/** The look Opus wears, with its one typeface. `PICK_HREF` changes when the sheet does, so a browser may keep it for good. */
export const PICKED = decode(PICK) ?? look('c');
export const PICK_FONT = geist;
export const PICK_SHEET = [GEIST, rules(PICKED)].join('\n');
let h = 0x811c9dc5;
for (let i = 0; i < PICK_SHEET.length; i++) h = Math.imul(h ^ PICK_SHEET.charCodeAt(i), 0x01000193) >>> 0;
export const PICK_HREF = '/look.css?v=' + h.toString(36);
