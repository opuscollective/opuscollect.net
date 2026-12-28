/** The side bar playground's controls (src/pages/lab/sidebar.astro). State lives in the address. */
import { HIS_COLORS, PICK, PLACES, TOKEN, decode, encode, isChanged, look, setValue, valueOf, type Look, type Value } from '@/lib/look';

const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!, $$ = <T extends HTMLElement>(s: string) => [...document.querySelectorAll<T>(s)];
const WAYS: [string, string, string][] = [
  ['mono', 'A  Monochrome', 'Your choice: no colour, red only for unread'], ['glyph', 'B  Coloured icons', 'Every icon in its colour'], ['tile', 'C  App icons', 'Solid, drawn for Opus'],
  ['tint', 'D  Soft tint', 'A wash behind each'], ['active', 'E  When active', 'Colour where you are'], ['opus', 'F  Opus', 'Calm, then an app icon where you are'],
];
/** What each way of using colour can be adjusted by; the rest stays out of the panel. */
const ONLY: Record<string, string[]> = { bInk: ['mono', 'active'], bTile: ['tile', 'opus'], tArt: ['tile', 'opus'], bTint: ['tint'], bTileS: ['tile', 'tint', 'opus'], bGlyph: ['tile', 'tint', 'opus'], bTileR: ['tile', 'tint', 'opus'], bRest: ['opus'], tHov: ['active'], tSel: ['mono', 'glyph', 'tint', 'active'] };
const GROUPS: [string, string[]][] = [
  ['Colour', ['tHue', 'bSat', 'bLight', 'bInk', 'bRest', 'bTile', 'bTint', 'bTileS', 'bGlyph', 'bTileR', 'tArt', 'tSel', 'tHov']], ['Each place', PLACES],
  ['Unread', ['tCount', 'bRed']], ['Icons', ['tIcon', 'bSize', 'bStroke']], ['Text', ['bFont', 'bFs', 'bWhite', 'bW', 'bWOn']], ['Spacing', ['bRow', 'bGap', 'bWidth', 'bSel']],
  ['Create and account', ['tMake', 'tOpen', 'bMs', 'bR', 'tAcct']],
];
const q = new URLSearchParams(location.search), screens = $$<HTMLOptionElement>('[data-screen] option').map((o) => o.value);
const one = (k: string, all: string[], d: string) => (all.includes(q.get(k) ?? '') ? q.get(k)! : d);
const st: Record<string, string> = { v: one('v', ['compare', 'app', 'phone'], 'compare'), r: one('r', ['open', 'narrow'], 'open'), t: one('t', ['dark', 'light'], 'dark') };
let s = one('s', screens, 'home'), n = one('n', $$<HTMLOptionElement>('[data-count] option').map((o) => o.value), '3');
// Whose Atmospheric Black this is: the address, else the newest C this browser keeps, else what we know of the pick. It always wears Soft Graphite here.
const kept = () => { try { return (JSON.parse(localStorage.getItem('opus.lab.looks') ?? '[]') as { c: string }[]).map((x) => decode(x?.c)).find((x) => x?.id === 'c'); } catch { return undefined; } };
const start = decode(q.get('c')) ?? kept() ?? decode(PICK) ?? look('c');
let l: Look = setValue(start, 'dark', 'tBar', 'b');
const val = (k: string) => valueOf(l, 'dark', k), wear = (f?: string) => encode(f ? setValue(l, 'dark', 'tHue', f) : l);
const src = (f?: string, alone = false) => '/lab/identity/frame?' + new URLSearchParams({ s, c: wear(f), t: st.t!, r: st.r!, n, ...(s === 'profile' && { id: 'vivid' }), ...(alone && { w: '1440' }) });

const stage = $('[data-stage]'), frames = () => [...stage.querySelectorAll('iframe')];
const tell = (m: object) => frames().forEach((f) => f.contentWindow?.postMessage(m, location.origin));
function build() {
  stage.dataset.view = st.v!;
  stage.replaceChildren(...(st.v !== 'app' ? WAYS : [WAYS.find(([k]) => k === val('tHue'))!]).map(([k, name, line]) => {
    const sec = document.createElement('section'), cap = document.createElement('div'), h = document.createElement('h2'), p = document.createElement('p'), win = document.createElement('div'), f = document.createElement('iframe');
    cap.className = 'cap'; h.textContent = name; p.textContent = line; win.className = 'win'; f.title = name; f.dataset.f = k; f.src = src(k);
    cap.append(h, p);
    if (st.v !== 'app') { const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Use'; b.setAttribute('aria-label', 'Use ' + name); b.dataset.use = k; b.addEventListener('click', () => { set('tHue', k); values(); }); cap.append(b); }
    win.append(f); sec.append(cap, win); return sec;
  }));
  if (st.v === 'app') stage.querySelector('.cap')!.remove();
}
let raf = 0, urlT = 0;
/** What is on screen follows the settings at once; the address follows a moment later. */
function sync() {
  if (!raf) raf = requestAnimationFrame(() => { raf = 0; frames().forEach((f) => { if (st.v === 'app') f.dataset.f = String(val('tHue')); f.contentWindow?.postMessage({ opusLab: 'look', c: wear(f.dataset.f), t: st.t }, location.origin); }); });
  for (const k of ['v', 'r', 't']) $$('[data-' + k + ']').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset[k] === st[k])));
  $$('[data-use]').forEach((b) => { const on = b.dataset.use === val('tHue'); b.setAttribute('aria-pressed', String(on)); b.textContent = on ? 'Selected' : 'Use'; });
  $<HTMLSelectElement>('[data-screen]').value = s; $<HTMLSelectElement>('[data-count]').value = n; $<HTMLAnchorElement>('[data-full]').href = src(undefined, true);
  clearTimeout(urlT); urlT = window.setTimeout(() => history.replaceState(null, '', '?' + new URLSearchParams({ ...st, s, n, c: encode(l) })), 200);
}
function set(k: string, v: Value | null) { l = setValue(l, 'dark', k, v); sync(); }

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') => { const n = document.createElement(tag); n.className = cls; n.textContent = text; return n; };
function control(k: string): HTMLElement {
  const t = TOKEN.get(k)!, row = el('div', 'val'), top = el('div', 'val__t'), undo = el('button', 'val__u', 'Reset');
  const mark = () => { undo.hidden = !isChanged(l, 'dark', k); };
  undo.type = 'button'; undo.setAttribute('aria-label', 'Reset ' + t.label); undo.addEventListener('click', () => { set(k, null); const n = control(k); row.replaceWith(n); n.querySelector<HTMLElement>('input, .opts button')?.focus(); });
  if (t.type === 'pick') {
    const box = el('div', 'opts'); box.setAttribute('role', 'group'); box.setAttribute('aria-label', t.label);
    for (const [id, name] of t.options) { const b = el('button', '', name); b.type = 'button'; b.setAttribute('aria-pressed', String(id === val(k))); b.addEventListener('click', () => { set(k, id); [...box.children].forEach((x) => x.setAttribute('aria-pressed', String(x === b))); mark(); if (k === 'tHue' || k === 'tOpen') values(k); }); box.append(b); }
    top.append(el('span', '', t.label), undo); row.append(top, box);
  } else if (t.type === 'range') {
    const i = el('input'), out = el('output', '', val(k) + t.unit), lab = el('label', '', t.label); i.type = 'range'; i.id = 'v-' + k; lab.htmlFor = i.id; i.min = String(t.min); i.max = String(t.max); i.step = String(t.step); i.value = String(val(k));
    i.addEventListener('input', () => { set(k, Number(i.value)); out.textContent = val(k) + t.unit; mark(); });
    top.append(lab, undo, out); row.append(top, i);
  }
  mark(); return row;
}
const shown = (k: string) => (k === 'bR' ? ['fan', 'smart'].includes(String(val('tOpen'))) : ONLY[k]?.includes(String(val('tHue'))) ?? true);
function colour(k: string): HTMLElement {
  const lab = el('label', 'col'), i = el('input'); i.type = 'color'; i.value = String(val(k));
  i.addEventListener('input', () => set(k, i.value));
  lab.append(i, el('span', '', TOKEN.get(k)!.label)); return lab;
}
/** The places' colours together, and the two sets worth starting from. */
function palette(): HTMLElement[] {
  const box = el('div', 'cols'), sets = el('div', 'opts');
  const yours = el('button', '', 'Your starting colours'), ours = el('button', '', 'Refined'); yours.type = ours.type = 'button';
  yours.addEventListener('click', () => { for (const k of PLACES) l = setValue(l, 'dark', k, HIS_COLORS[k]!); sync(); values(); });
  ours.addEventListener('click', () => { for (const k of PLACES) l = setValue(l, 'dark', k, null); sync(); values(); });
  box.append(...PLACES.map(colour)); sets.append(ours, yours); return [sets, box];
}
function values(focus?: string) {
  const at = $('[data-values]'), y = at.scrollTop;
  at.replaceChildren(...GROUPS.flatMap(([name, keys]) => [el('h3', 'grp', name), ...(keys === PLACES ? palette() : keys.filter(shown).map((k) => (TOKEN.get(k)!.type === 'color' ? colour(k) : control(k))))]));
  at.scrollTop = y;
  if (focus) at.querySelector<HTMLElement>('[aria-label="' + TOKEN.get(focus)!.label + '"] [aria-pressed=true]')?.focus({ preventScroll: true });
}

for (const k of ['v', 'r', 't']) $$('[data-' + k + ']').forEach((b) => b.addEventListener('click', () => {
  if (st[k] === b.dataset[k]) return; st[k] = b.dataset[k]!;
  if (k === 'v') build(); if (k === 'r') tell({ opusLab: 'rail', narrow: st.r === 'narrow' });
  sync();
}));
const go = (to: string) => { s = to; frames().forEach((f) => f.contentWindow?.location.replace(src(f.dataset.f))); sync(); };
$<HTMLSelectElement>('[data-count]').addEventListener('change', (e) => { n = (e.target as HTMLSelectElement).value; tell({ opusLab: 'counts', n: Number(n) }); sync(); });
$('[data-screen]').addEventListener('change', (e) => go((e.target as HTMLSelectElement).value));
$('[data-create]').addEventListener('pointerdown', (e) => e.preventDefault()); // keeps the frames from losing the focus that holds Create open
$('[data-create]').addEventListener('click', () => tell({ opusLab: 'create' }));
$('[data-reset]').addEventListener('click', () => { l = setValue(start, 'dark', 'tBar', 'b'); for (const [, ks] of GROUPS) for (const k of ks) l = setValue(l, 'dark', k, null); values(); sync(); });
$('[data-wear]').addEventListener('click', (e) => { document.cookie = 'opus_look=' + encode(l) + '; path=/; max-age=1209600; samesite=lax'; const b = e.currentTarget as HTMLElement; b.textContent = 'In use'; $('[data-say]').textContent = 'Every page of the preview now wears this'; setTimeout(() => { b.textContent = 'Use on the preview'; }, 1600); });
$('[data-copy]').addEventListener('click', async (e) => { const b = e.currentTarget as HTMLElement, text = encode(l); try { await navigator.clipboard.writeText(text); b.textContent = 'Copied'; $('[data-say]').textContent = 'Settings copied'; } catch { prompt('Copy this', text); } setTimeout(() => { b.textContent = 'Copy settings'; }, 1600); });
const tune = (on: boolean) => { document.body.classList.toggle('is-tuning', on); $('[data-tune]').setAttribute('aria-expanded', String(on)); $(on ? '[data-done]' : '[data-tune]').focus(); };
$('[data-tune]').addEventListener('click', () => tune(!document.body.classList.contains('is-tuning'))); $('[data-done]').addEventListener('click', () => tune(false));
// A place chosen inside one bar opens in all of them; a frame that has just loaded is told what is set now.
addEventListener('message', (e) => { if (e.origin !== location.origin) return; if (e.data?.opusLab === 'go' && screens.includes(e.data.s)) go(e.data.s); if (e.data?.opusLab === 'ready') { sync(); (e.source as Window).postMessage({ opusLab: 'rail', narrow: st.r === 'narrow' }, location.origin); } });
build(); values(); sync();
