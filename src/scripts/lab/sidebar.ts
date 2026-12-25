/** The side bar playground's controls (src/pages/lab/sidebar.astro). State lives in the address. */
import { PICK, TOKEN, decode, encode, isChanged, look, setValue, valueOf, type Look, type Value } from '@/lib/look';
import type { Family } from '@/data/lab/nav-icons';

const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!, $$ = <T extends HTMLElement>(s: string) => [...document.querySelectorAll<T>(s)];
const FAMS: [Family, string, string][] = [['native', 'Native', 'System style'], ['phosphor', 'Phosphor', 'Open and even'], ['iconoir', 'Iconoir', 'Geometric'], ['opus', 'Opus', 'From the mark']];
const GROUPS: [string, string[]][] = [
  ['Icons', ['tIcon', 'bSize', 'bStroke', 'bInk']], ['Type', ['bFont', 'bFs', 'bW', 'bWOn']], ['Spacing', ['bRow', 'bGap', 'bWidth']],
  ['Surfaces', ['bSel', 'tCount', 'tAcct']], ['Create', ['tMake', 'tOpen', 'bR', 'bMs']],
];
const q = new URLSearchParams(location.search), screens = $$<HTMLOptionElement>('[data-screen] option').map((o) => o.value);
const one = (k: string, all: string[], d: string) => (all.includes(q.get(k) ?? '') ? q.get(k)! : d);
const st: Record<string, string> = { v: one('v', ['compare', 'app'], 'compare'), r: one('r', ['open', 'narrow'], 'open'), t: one('t', ['dark', 'light'], 'dark') };
let s = one('s', screens, 'home');
// Whose Atmospheric Black this is: the address, else the newest C this browser keeps, else what we know of the pick. It always wears Soft Graphite here.
const kept = () => { try { return (JSON.parse(localStorage.getItem('opus.lab.looks') ?? '[]') as { c: string }[]).map((x) => decode(x?.c)).find((x) => x?.id === 'c'); } catch { return undefined; } };
const start = decode(q.get('c')) ?? kept() ?? decode(PICK) ?? look('c');
let l: Look = setValue(start, 'dark', 'tBar', 'b');
const val = (k: string) => valueOf(l, 'dark', k), wear = (f?: string) => encode(f ? setValue(l, 'dark', 'tIcon', f) : l);
const src = (f?: string, alone = false) => '/lab/identity/frame?' + new URLSearchParams({ s, c: wear(f), t: st.t!, r: st.r!, ...(s === 'profile' && { id: 'vivid' }), ...(alone && { w: '1440' }) });

const stage = $('[data-stage]'), frames = () => [...stage.querySelectorAll('iframe')];
const tell = (m: object) => frames().forEach((f) => f.contentWindow?.postMessage(m, location.origin));
function build() {
  stage.dataset.view = st.v!;
  stage.replaceChildren(...(st.v === 'compare' ? FAMS : [FAMS.find(([k]) => k === val('tIcon'))!]).map(([k, name, line]) => {
    const sec = document.createElement('section'), cap = document.createElement('div'), h = document.createElement('h2'), p = document.createElement('p'), win = document.createElement('div'), f = document.createElement('iframe');
    cap.className = 'cap'; h.textContent = name; p.textContent = line; win.className = 'win'; f.title = name + ' icons'; f.dataset.f = k; f.src = src(k);
    cap.append(h, p);
    if (st.v === 'compare') { const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Use'; b.setAttribute('aria-label', 'Use ' + name); b.dataset.use = k; b.addEventListener('click', () => { set('tIcon', k); values(); }); cap.append(b); }
    win.append(f); sec.append(cap, win); return sec;
  }));
  if (st.v !== 'compare') stage.querySelector('.cap')!.remove();
}
let raf = 0, urlT = 0;
/** What is on screen follows the settings at once; the address follows a moment later. */
function sync() {
  if (!raf) raf = requestAnimationFrame(() => { raf = 0; frames().forEach((f) => { if (st.v === 'app') f.dataset.f = String(val('tIcon')); f.contentWindow?.postMessage({ opusLab: 'look', c: wear(f.dataset.f), t: st.t }, location.origin); }); });
  for (const k of ['v', 'r', 't']) $$('[data-' + k + ']').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset[k] === st[k])));
  $$('[data-use]').forEach((b) => { const on = b.dataset.use === val('tIcon'); b.setAttribute('aria-pressed', String(on)); b.textContent = on ? 'Chosen' : 'Use'; });
  $<HTMLSelectElement>('[data-screen]').value = s; $<HTMLAnchorElement>('[data-full]').href = src(undefined, true);
  clearTimeout(urlT); urlT = window.setTimeout(() => history.replaceState(null, '', '?' + new URLSearchParams({ ...st, s, c: encode(l) })), 200);
}
function set(k: string, v: Value | null) { l = setValue(l, 'dark', k, v); sync(); }

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') => { const n = document.createElement(tag); n.className = cls; n.textContent = text; return n; };
function control(k: string): HTMLElement {
  const t = TOKEN.get(k)!, row = el('div', 'val'), top = el('div', 'val__t'), undo = el('button', 'val__u', 'Reset');
  const mark = () => { undo.hidden = !isChanged(l, 'dark', k); };
  undo.type = 'button'; undo.setAttribute('aria-label', 'Reset ' + t.label); undo.addEventListener('click', () => { set(k, null); const n = control(k); row.replaceWith(n); n.querySelector<HTMLElement>('input, .opts button')?.focus(); });
  if (t.type === 'pick') {
    const box = el('div', 'opts'); box.setAttribute('role', 'group'); box.setAttribute('aria-label', t.label);
    for (const [id, name] of t.options) { const b = el('button', '', name); b.type = 'button'; b.setAttribute('aria-pressed', String(id === val(k))); b.addEventListener('click', () => { set(k, id); [...box.children].forEach((x) => x.setAttribute('aria-pressed', String(x === b))); mark(); }); box.append(b); }
    top.append(el('span', '', t.label), undo); row.append(top, box);
  } else if (t.type === 'range') {
    const i = el('input'), out = el('output', '', val(k) + t.unit), lab = el('label', '', t.label); i.type = 'range'; i.id = 'v-' + k; lab.htmlFor = i.id; i.min = String(t.min); i.max = String(t.max); i.step = String(t.step); i.value = String(val(k));
    i.addEventListener('input', () => { set(k, Number(i.value)); out.textContent = val(k) + t.unit; mark(); });
    top.append(lab, undo, out); row.append(top, i);
  }
  mark(); return row;
}
const values = () => $('[data-values]').replaceChildren(...GROUPS.flatMap(([name, keys]) => [el('h3', 'grp', name), ...keys.map(control)]));

for (const k of ['v', 'r', 't']) $$('[data-' + k + ']').forEach((b) => b.addEventListener('click', () => {
  if (st[k] === b.dataset[k]) return; st[k] = b.dataset[k]!;
  if (k === 'v') build(); if (k === 'r') tell({ opusLab: 'rail', narrow: st.r === 'narrow' });
  sync();
}));
const go = (to: string) => { s = to; frames().forEach((f) => f.contentWindow?.location.replace(src(f.dataset.f))); sync(); };
$('[data-screen]').addEventListener('change', (e) => go((e.target as HTMLSelectElement).value));
$('[data-create]').addEventListener('pointerdown', (e) => e.preventDefault()); // keeps the frames from losing the focus that holds Create open
$('[data-create]').addEventListener('click', () => tell({ opusLab: 'create' }));
$('[data-reset]').addEventListener('click', () => { l = setValue(start, 'dark', 'tBar', 'b'); for (const [, ks] of GROUPS) for (const k of ks) l = setValue(l, 'dark', k, null); values(); sync(); });
$('[data-copy]').addEventListener('click', async (e) => { const b = e.currentTarget as HTMLElement, text = encode(l); try { await navigator.clipboard.writeText(text); b.textContent = 'Copied'; $('[data-say]').textContent = 'Settings copied'; } catch { prompt('Copy this', text); } setTimeout(() => { b.textContent = 'Copy settings'; }, 1600); });
const tune = (on: boolean) => { document.body.classList.toggle('is-tuning', on); $('[data-tune]').setAttribute('aria-expanded', String(on)); $(on ? '[data-done]' : '[data-tune]').focus(); };
$('[data-tune]').addEventListener('click', () => tune(!document.body.classList.contains('is-tuning'))); $('[data-done]').addEventListener('click', () => tune(false));
// A place chosen inside one bar opens in all of them; a frame that has just loaded is told what is set now.
addEventListener('message', (e) => { if (e.origin !== location.origin) return; if (e.data?.opusLab === 'go' && screens.includes(e.data.s)) go(e.data.s); if (e.data?.opusLab === 'ready') { sync(); (e.source as Window).postMessage({ opusLab: 'rail', narrow: st.r === 'narrow' }, location.origin); } });
build(); values(); sync();
