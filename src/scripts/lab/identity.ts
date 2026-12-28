/** The identity playground's own controls (src/pages/lab/identity/index.astro). State lives in the address. */
import { GROUPS, LOOK_IDS, PRESETS, SIMPLE, TOKEN, TOKENS, changes, decode, encode, exportTokens, isChanged, look, lookName, palette, ratio, setValue, summary, valueOf, type Group, type Look, type LookId, type Theme, type Token, type Value } from '@/lib/look';

const $ = <T extends HTMLElement>(q: string) => document.querySelector<T>(q)!;
const $$ = <T extends HTMLElement>(q: string) => [...document.querySelectorAll<T>(q)];
const SIZES: Record<string, [number, number]> = { desktop: [1440, 900], tablet: [820, 1180], phone: [390, 844] };
const SAVED = 'opus.lab.looks';

const q = new URLSearchParams(location.search);
const one = (k: string, all: string[], d: string) => (all.includes(q.get(k) ?? '') ? q.get(k)! : d);
const small = matchMedia('(max-width: 760px), (max-height: 500px) and (pointer: coarse)');
const screens = $$<HTMLOptionElement>('[data-screen] option').map((o) => o.value), idents = $$<HTMLOptionElement>('[data-ident] option').map((o) => o.value);
let looks: Look[] = [decode(q.get('c')) ?? look('e')];
if (decode(q.get('d'))) looks.push(decode(q.get('d'))!);
let slot = 0;
let screen = one('s', screens, 'home'), ident = one('id', idents, idents[0]!), theme = one('t', ['dark', 'light'], 'dark') as Theme, motion = one('m', ['fluid', 'reduced', 'off'], '');
let view = one('v', Object.keys(SIZES), 'desktop'), group: Group | 'Simple' | 'More' = 'Simple';
/** Each direction keeps what was changed on it while another is being looked at. */
const kept = new Map<LookId, Look>();

let sayT = 0;
const say = (t: string) => { const el = $('[data-say]'); el.textContent = t; el.classList.add('is-on'); clearTimeout(sayT); sayT = window.setTimeout(() => el.classList.remove('is-on'), 1800); };
const address = () => {
  const p = new URLSearchParams({ c: encode(looks[0]!), s: screen, t: theme });
  if (looks[1]) p.set('d', encode(looks[1]));
  if (!small.matches) p.set('v', view);
  if (motion) p.set('m', motion);
  if (screen === 'profile') p.set('id', ident);
  return location.pathname + '?' + p;
};
let urlT = 0;
const remember = () => { clearTimeout(urlT); urlT = window.setTimeout(() => history.replaceState(null, '', address()), 250); };

// ---------- the screens ----------
const stage = $('[data-stage]');
const frames = () => [...stage.querySelectorAll('iframe')];
const srcOf = (l: Look) => '/lab/identity/frame?' + new URLSearchParams({ s: screen, c: encode(l), t: theme, ...(motion && { m: motion }), ...(screen === 'profile' && { id: ident }) });
/** Compared screens are always one device each; one screen on a phone is simply the page. */
const size = (): [number, number] | null => (small.matches ? (looks[1] ? SIZES.phone! : null) : SIZES[view]!);
function build() {
  stage.replaceChildren(...looks.map((l, i) => {
    const box = document.createElement('figure'), hold = document.createElement('div'), f = document.createElement('iframe'), cap = document.createElement('figcaption');
    f.src = srcOf(l); f.title = lookName(l.id) + ' preview';
    cap.dataset.cap = String(i); hold.append(f); box.append(hold, cap);
    return box;
  }));
  stage.dataset.count = String(looks.length);
  fit(); captions();
}
const captions = () => $$('[data-cap]').forEach((c) => { const l = looks[Number(c.dataset.cap)]!; c.textContent = lookName(l.id) + (changes(l) ? ', changed' : ''); c.hidden = looks.length < 2; });
function fit() {
  const s = size(), n = looks.length;
  document.body.dataset.fit = s ? 'device' : 'page';
  frames().forEach((f) => {
    const hold = f.parentElement!;
    if (!s) { hold.style.cssText = ''; f.style.cssText = ''; return; }
    const pad = small.matches ? 8 : 24, capH = n > 1 ? 34 : 0;
    // Two desktops stand one above the other when that shows them larger.
    const room = (cols: number) => Math.min((stage.clientWidth - pad * (cols + 1)) / cols / s[0], (stage.clientHeight - pad * (n / cols + 1)) / (n / cols) / s[1] - capH / s[1], 1);
    const cols = n > 1 && room(1) > room(2) ? 1 : n, k = room(cols);
    stage.style.setProperty('--cols', String(cols));
    hold.style.width = s[0] * k + 'px'; hold.style.height = s[1] * k + 'px';
    f.style.width = s[0] + 'px'; f.style.height = s[1] + 'px'; f.style.transform = `scale(${k})`;
  });
}
const send = (i?: number) => frames().forEach((f, n) => { if (i === undefined || i === n) f.contentWindow?.postMessage({ opusLab: 'look', c: encode(looks[n]!), t: theme, m: motion }, location.origin); });
let raf = 0;
const live = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; send(slot); }); };
addEventListener('message', (e) => {
  if (e.origin !== location.origin) return;
  if (e.data?.opusLab === 'ready') send();
  if (e.data?.opusLab === 'go' && screens.includes(e.data.s)) go(e.data.s);
});
function go(s: string) { screen = s; draw(); frames().forEach((f, i) => f.contentWindow?.location.replace(srcOf(looks[i]!))); remember(); }

// ---------- the values ----------
const cur = () => looks[slot]!;
const el = (tag: string, cls = '', text = '') => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
const show = (t: Token, v: Value) => (t.type === 'range' ? v + t.unit : String(v).toUpperCase());
function set(key: string, v: Value | null) { looks[slot] = setValue(cur(), theme, key, v); live(); status(); remember(); }
function control(t: Token, name = t.label): HTMLElement {
  const row = el('div', 'ip-val'), id = 'v-' + t.key, v = valueOf(cur(), theme, t.key);
  row.dataset.key = t.key;
  const lab = el(t.type === 'pick' ? 'span' : 'label', 'ip-lab', name); if (t.type !== 'pick') (lab as HTMLLabelElement).htmlFor = id;
  const out = el('output', 'ip-num', t.type === 'pick' ? '' : show(t, v)), undo = el('button', 'ip-undo', 'Reset') as HTMLButtonElement;
  undo.type = 'button'; undo.setAttribute('aria-label', 'Reset ' + name);
  const top = el('div', 'ip-top'); top.append(lab, undo, out);
  const mark = () => { undo.hidden = !isChanged(cur(), theme, t.key); };
  undo.addEventListener('click', () => { set(t.key, null); const next = control(t, name); row.replaceWith(next); next.querySelector<HTMLElement>('input, .ip-opts button')?.focus(); });
  if (t.type === 'pick') {
    const seg = el('div', 'ip-opts'); seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', name);
    t.options.forEach(([k, n]) => { const b = el('button', '', n) as HTMLButtonElement; b.type = 'button'; b.setAttribute('aria-pressed', String(k === v)); b.addEventListener('click', () => { set(t.key, k); seg.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); mark(); }); seg.append(b); });
    row.append(top, seg);
  } else {
    const i = el('input') as HTMLInputElement; i.id = id; i.type = t.type === 'color' ? 'color' : 'range';
    if (t.type === 'range') { i.min = String(t.min); i.max = String(t.max); i.step = String(t.step); }
    i.value = String(v);
    i.addEventListener('input', () => { set(t.key, t.type === 'color' ? i.value : Number(i.value)); out.textContent = show(t, valueOf(cur(), theme, t.key)); mark(); });
    if (t.type === 'color') { row.classList.add('ip-val--color'); top.prepend(i); row.append(top); } else row.append(top, i);
  }
  mark();
  return row;
}
function status() {
  const l = cur(), off = l.id === 'now', pal = palette(l, theme), f = (k: string) => ratio(pal[k]!, pal.canvas!).toFixed(1);
  $('[data-name]').textContent = lookName(l.id) + (changes(l) ? ', changed' : '');
  $('[data-line]').textContent = off ? 'The app as it is, for comparison. Pick a direction to change its values.' : PRESETS[l.id as Exclude<LookId, 'now'>].line;
  $<HTMLButtonElement>('[data-reset]').disabled = !changes(l);
  // 4.5 to 1 is the least that small text needs, on the page and on a raised surface alike.
  const low = ['text', 'text2', 'text3'].some((k) => ratio(pal[k]!, pal.surface!) < 4.5);
  $('[data-contrast]').textContent = off ? '' : `Contrast ${f('text')}, ${f('text2')}, ${f('text3')}` + (low ? ': muted text is too faint' : '');
  $('[data-contrast]').classList.toggle('is-low', low && !off);
  $$('[data-look-id]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lookId === l.id)));
  captions();
}
function values() {
  const more = group === 'More', simple = group === 'Simple', off = cur().id === 'now';
  $('[data-more]').hidden = !more; $('[data-vals]').hidden = more;
  $('[data-vals]').replaceChildren(...(more || off ? [] : simple ? SIMPLE.map(([k, n]) => control(TOKEN.get(k)!, n)) : TOKENS.filter((t) => t.group === group).map((t) => control(t))));
  $$('[data-group]').forEach((b) => { b.setAttribute('aria-pressed', String(b.dataset.group === group)); (b as HTMLButtonElement).disabled = off && b.dataset.group !== 'More'; });
}
/** Everything that shows which screen, size, theme and look is on. */
function draw() {
  $<HTMLSelectElement>('[data-screen]').value = screen; $<HTMLSelectElement>('[data-ident]').value = ident; $('[data-id-wrap]').hidden = screen !== 'profile';
  $$('[data-theme-btn]').forEach((b) => b.setAttribute('aria-pressed', String(theme === 'light')));
  $$('[data-compare]').forEach((b) => b.setAttribute('aria-pressed', String(looks.length > 1)));
  $$('[data-view-btn]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.viewBtn === view)));
  $$('[data-motion]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.motion === (motion || (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'reduced' : 'fluid')))));
  $$('[data-slot]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.slot) === slot)));
  $('[data-slots]').hidden = looks.length < 2;
  document.body.dataset.view = view;
  if (cur().id === 'now') group = 'More';
  status(); values();
}
const wear = (l: Look) => { looks[slot] = l; live(); if (l.id !== 'now' && group === 'More') group = 'Simple'; draw(); remember(); };

// ---------- saved in this browser ----------
type Saved = { name: string; c: string };
const saved = (): Saved[] => { try { const v = JSON.parse(localStorage.getItem(SAVED) ?? '[]') as Saved[]; return Array.isArray(v) ? v.filter((x) => typeof x?.name === 'string' && decode(x.c)) : []; } catch { return []; } };
function keep(list: Saved[]) { try { localStorage.setItem(SAVED, JSON.stringify(list.slice(0, 40))); } catch { say('This browser would not save it'); } drawSaved(); }
function drawSaved() {
  $('[data-saved]').replaceChildren(...saved().map((x, i) => {
    const li = el('li'), use = el('button', 'ip-use', x.name) as HTMLButtonElement, copy = el('button', 'ip-undo', 'Duplicate') as HTMLButtonElement, del = el('button', 'ip-undo', 'Delete') as HTMLButtonElement;
    use.type = copy.type = del.type = 'button';
    use.addEventListener('click', () => { wear(decode(x.c)!); say(x.name); });
    copy.addEventListener('click', () => { const l = saved(); l.splice(i + 1, 0, { name: (x.name + ' copy').slice(0, 40), c: x.c }); keep(l); });
    del.addEventListener('click', () => { const l = saved(); l.splice(i, 1); keep(l); ($$('[data-saved] .ip-use')[Math.min(i, l.length - 1)] ?? $('[data-save] input')).focus(); });
    li.append(use, copy, del); return li;
  }));
}

// ---------- wiring ----------
$('[data-groups]').append(...['Simple' as const, ...GROUPS, 'More' as const].map((g) => { const b = el('button', '', g) as HTMLButtonElement; b.type = 'button'; b.dataset.group = g; b.addEventListener('click', () => { group = g; values(); $('[data-vals]').scrollTop = 0; }); return b; }));
$$('[data-look-id]').forEach((b) => b.addEventListener('click', () => { const id = b.dataset.lookId as LookId; if (!LOOK_IDS.includes(id) || cur().id === id) return; kept.set(cur().id, cur()); wear(kept.get(id) ?? look(id)); say(lookName(id) + (changes(cur()) ? ', with your changes' : '')); }));
$<HTMLSelectElement>('[data-screen]').addEventListener('change', (e) => go((e.target as HTMLSelectElement).value));
$<HTMLSelectElement>('[data-ident]').addEventListener('change', (e) => { ident = (e.target as HTMLSelectElement).value; go('profile'); });
$$('[data-theme-btn]').forEach((b) => b.addEventListener('click', () => { theme = theme === 'dark' ? 'light' : 'dark'; send(); draw(); remember(); }));
$$('[data-view-btn]').forEach((b) => b.addEventListener('click', () => { view = b.dataset.viewBtn!; fit(); draw(); remember(); }));
$$('[data-motion]').forEach((b) => b.addEventListener('click', () => { motion = b.dataset.motion!; send(); draw(); remember(); }));
$$('[data-compare]').forEach((b) => b.addEventListener('click', () => {
  // The other look starts as today's app: the first question is always what changed.
  if (looks.length > 1) { looks = [looks[slot]!]; slot = 0; } else { looks = [looks[0]!, look(looks[0]!.id === 'now' ? 'e' : 'now')]; slot = 0; }
  build(); draw(); remember();
}));
$$('[data-slot]').forEach((b) => b.addEventListener('click', () => { slot = Number(b.dataset.slot); draw(); }));
$('[data-reset]').addEventListener('click', () => { wear(look(cur().id)); say('Back to ' + lookName(cur().id)); });
$('[data-save]').addEventListener('submit', (e) => { e.preventDefault(); const i = $<HTMLInputElement>('[data-save] input'), name = i.value.trim(); if (!name) return; keep([{ name, c: encode(cur()) }, ...saved().filter((x) => x.name !== name)]); i.value = ''; say('Saved in this browser'); });
$$('[data-copy]').forEach((b) => b.addEventListener('click', async () => {
  const text = b.dataset.copy === 'link' ? location.origin + address() : b.dataset.copy === 'pick' ? 'My pick: ' + summary(cur()) + '\n' + location.origin + address() : b.dataset.copy === 'summary' ? summary(cur()) : exportTokens(cur());
  const out = $<HTMLTextAreaElement>('[data-out]');
  try { await navigator.clipboard.writeText(text); out.hidden = true; say('Copied'); } catch { out.hidden = false; out.value = text; out.focus(); out.select(); }
}));
$('[data-download]').addEventListener('click', () => { const a = document.createElement('a'), u = URL.createObjectURL(new Blob([exportTokens(cur())], { type: 'application/json' })); a.href = u; a.download = 'opus-look-' + cur().id + '.json'; a.click(); setTimeout(() => URL.revokeObjectURL(u), 1000); });
$('[data-wear]').addEventListener('click', () => { document.cookie = 'opus_look=' + encode(cur()) + '; path=/; max-age=1209600; samesite=lax'; say('Open any page of the preview to see it'); });
// The three side bars (/lab/sidebar) on exactly what is on screen here.
$$('[data-bars]').forEach((b) => b.addEventListener('click', () => { location.href = '/lab/sidebar?' + new URLSearchParams({ c: encode(cur()), t: theme }); }));
$('[data-unwear]').addEventListener('click', () => { document.cookie = 'opus_look=now; path=/; max-age=1209600; samesite=lax'; say('The preview is back to today’s look'); });
const tune = (on: boolean) => { document.body.classList.toggle('is-tuning', on); $('[data-tune]').setAttribute('aria-expanded', String(on)); $(on ? '[data-close]' : '[data-tune]').focus(); };
$('[data-tune]').addEventListener('click', () => tune(!document.body.classList.contains('is-tuning')));
$('[data-close]').addEventListener('click', () => tune(false));
const hide = (on: boolean) => { document.body.classList.toggle('is-bare', on); document.body.classList.remove('is-tuning'); $('[data-tune]').setAttribute('aria-expanded', 'false'); $('[data-show]').hidden = !on; fit(); (on ? $('[data-show]') : $$('[data-hide]').find((b) => b.offsetWidth) ?? $('[data-tune]')).focus(); };
// Press and hold: today's app under the thumb, the look again on letting go. The quickest way to feel what changed.
const held = $('[data-hold]');
const hold = (on: boolean) => { held.classList.toggle('is-held', on); frames()[slot]?.contentWindow?.postMessage({ opusLab: 'look', c: on ? 'now' : encode(cur()), t: theme, m: motion }, location.origin); };
held.addEventListener('pointerdown', (e) => { held.setPointerCapture(e.pointerId); hold(true); });
['pointerup', 'pointercancel', 'lostpointercapture'].forEach((k) => held.addEventListener(k, () => { if (held.classList.contains('is-held')) hold(false); }));
held.addEventListener('keydown', (e) => { if (!e.repeat && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); hold(true); } });
held.addEventListener('keyup', () => hold(false)); held.addEventListener('blur', () => { if (held.classList.contains('is-held')) hold(false); });
held.addEventListener('contextmenu', (e) => e.preventDefault());
$$('[data-hide]').forEach((b) => b.addEventListener('click', () => hide(true)));
$('[data-show]').addEventListener('click', () => hide(false));
addEventListener('keydown', (e) => { if (e.key === 'Escape') { if (document.body.classList.contains('is-bare')) hide(false); else if (document.body.classList.contains('is-tuning')) tune(false); } });
new ResizeObserver(fit).observe(stage);
small.addEventListener('change', fit);
build(); draw(); drawSaved();
