/** The Motion Playground's native interactions (Bogo's addendum of 2026-12-25; docs/motion-playground.md): what the app uses, on the app's own code, beside what it was compared with. */
import { $, $$, I, icon, press, type Demo, type Kit } from './kit';
import { NAMES, SONGS, cover } from './everyday';
import { FACES } from '@/data/lab/identity';
import { facePic } from '@/lib/person';
import { edges } from '@/lib/stretch';
import { near, outline, settled, step, type Spring } from '@/lib/bend';
import { viewer } from '@/scripts/interact/object';
import { ring } from '@/scripts/interact/ring';
import { pop, turn } from '@/scripts/interact/small';
import { inline } from '@/scripts/motion/confirm';

const btn = (name: string, o = '', c = '') => `<button class="btn-app ${c}" type="button" ${o}>${name}</button>`;
const swatch = [cover(0), cover(1), FACES[2]!, FACES[1]!];

const glass: Demo = (r, k) => {
  r.innerHTML = `<div class="il-glass" style="--pic:url('${swatch[0]}')"><div class="menu il-gl" style="--w:var(--glass-thin)"><b>Thin</b><button class="menu__row" type="button">Copy link</button><button class="menu__row" type="button">Share</button></div>
    <div class="menu il-gl" style="--w:var(--glass-regular)"><b>Regular</b><button class="menu__row" type="button">Night drive</button><button class="menu__row" type="button">Next</button></div>
    <div class="menu il-gl" style="--w:var(--glass-dense)"><b>Dense</b><button class="menu__row" type="button">Who can hear it</button><button class="menu__row" type="button">Everyone</button></div>
    <div class="menu il-gl il-gl--solid"><b>Solid</b><button class="menu__row" type="button">When the device</button><button class="menu__row" type="button">can’t blur</button></div></div>
    <div class="il-row" role="group" aria-label="Behind it">${['Scenic', 'Amazing', 'Portrait', 'Bright'].map((n, i) => btn(n, `data-bg="${i}" aria-pressed="${!i}"`, 'btn-app--ghost btn-app--sm')).join('')}</div>`;
  const all = $$(r, '[data-bg]'), pick = (i: number) => { $(r, '.il-glass').style.setProperty('--pic', i === 3 ? 'linear-gradient(#fff, #fff)' : `url('${swatch[i]}')`); all.forEach((b, j) => b.setAttribute('aria-pressed', String(i === j))); };
  all.forEach((b, i) => press(k, b, () => pick(i)));
  return { async play() { for (const i of [1, 2, 3, 0]) { pick(i); k.arrive($$(r, '.il-gl')); await k.wait(900); } } };
};

const TABS: [string, string][] = [['Home', '<path d="M4 11.500 12 5l8 6.500V19a1 1 0 0 1-1 1h-4v-5H9v5H5a1 1 0 0 1-1-1z"/>'], ['Search', '<circle cx="11" cy="11" r="6"/><path d="m20 20-4.700-4.700"/>'], ['World', '<circle cx="12" cy="12" r="8"/><path d="M4 12h16M12 4c5 5 5 11 0 16M12 4c-5 5-5 11 0 16"/>'], ['Sounds', '<path d="M4 10v4M8 6v12M12 9v6M16 5v14M20 10v4"/>'], ['Sessions', '<circle cx="9" cy="9" r="3"/><circle cx="16.500" cy="10" r="2.300"/><path d="M3.500 18.500c.6-3 2.800-4.500 5.500-4.500s4.900 1.500 5.500 4.500M16 14.600c2.400 0 4 1.200 4.500 3.400"/>']];
const TOP = 26, TALL = 62;
/** The finger's bar. The five targets never move: only what is drawn does, so a tap is exactly as reliable as before. */
const bend: Demo = (r, k) => {
  r.innerHTML = `<div class="il-seg2 tabs" role="radiogroup" aria-label="Kind of bar" data-seg>${['Bending', 'Sliding'].map((n, i) => `<button class="tabs__tab" type="button" role="radio" aria-checked="${!i}">${n}</button>`).join('')}</div>
    <p class="il-bend__at" aria-live="polite">Home</p>
    <nav class="il-bend" aria-label="Example bar"><i class="il-bend__g" aria-hidden="true"></i><svg class="il-bend__e" aria-hidden="true"><path/></svg><i class="il-bend__on" aria-hidden="true"></i>${TABS.map(([n, d], i) => `<button type="button" aria-label="${n}"${i ? '' : ' aria-current="page"'}><span>${icon(d)}</span></button>`).join('')}</nav>`;
  const bar = $(r, '.il-bend'), g = $(r, '.il-bend__g'), path = r.querySelector<SVGPathElement>('.il-bend__e path')!, on = $(r, '.il-bend__on'), tabs = $$(bar, 'button'), kinds = $$(r, '[role="radio"]');
  let at = 0, raf = 0, last = 0, bends = true, w = 0, x: Spring = { x: 0, v: 0 }, up: Spring = { x: 0, v: 0 }, held: { id: number; x0: number; y0: number; on: boolean; to: number } | null = null, drop = false;
  const mid = (i: number) => (w / 5) * (i + 0.5), nearest = (p: number) => Math.max(0, Math.min(4, Math.floor(p / (w / 5))));
  const draw = () => {
    const wide = w / 5 * 1.5, lift = bends ? up.x * 15 * (k.lab.stretch / 100) : 0, d = outline(w, TALL, TOP, x.x, lift, wide);
    g.style.clipPath = `path('${d}')`; path.setAttribute('d', d);
    on.style.transform = `translate(${x.x - 27}px, ${-lift * 0.7}px) scale(${1 + up.x * 0.08})`;
    tabs.forEach((b, i) => { const n = near(mid(i) - x.x, wide) * up.x; b.firstElementChild!.setAttribute('style', n > 0.002 ? `transform:translateY(${(-lift * n * 0.8).toFixed(2)}px) scale(${(1 + (k.lab.magnify / 100) * n).toFixed(3)})` : ''); });
  };
  const run = (t: number) => {
    const ms = Math.min(64, last ? t - last : 16) * k.slow, tx = held?.on ? held.to : mid(at), tu = held?.on ? 1 : 0; last = t;
    x = step(x, tx, held?.on ? k.lab.stiff * 2.4 : k.lab.stiff, k.lab.damp, ms); up = step(up, tu, k.lab.stiff, Math.max(0.8, k.lab.damp), ms);
    if (k.mode !== 'fluid' || (settled(x, tx) && settled(up, tu, 0.004))) { x = { x: tx, v: 0 }; up = { x: k.mode === 'fluid' ? tu : 0, v: 0 }; draw(); raf = 0; last = 0; return; }
    draw(); raf = requestAnimationFrame(run);
  };
  const go = () => { raf ||= requestAnimationFrame(run); };
  const choose = (i: number) => { if (i !== at) { at = i; tabs.forEach((b, j) => { if (j === i) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); }); $(r, '.il-bend__at').textContent = TABS[i]![0]; } go(); };
  tabs.forEach((b, i) => press(k, b, () => { if (drop) { drop = false; return; } choose(i); }));
  const O = { signal: k.signal };
  bar.addEventListener('pointerdown', (e) => { drop = false; if (!e.isPrimary || e.button) return; held = { id: e.pointerId, x0: e.clientX, y0: e.clientY, on: false, to: 0 }; }, O);
  bar.addEventListener('pointermove', (e) => {
    if (held?.id !== e.pointerId) return;
    if (!held.on) { if (Math.abs(e.clientX - held.x0) < 8) return; held.on = true; bar.setPointerCapture(e.pointerId); }
    held.to = Math.max(mid(0), Math.min(mid(4), e.clientX - bar.getBoundingClientRect().left)); go();
  }, O);
  /** Let go over the bar and it is chosen, once. Pulled well away, or taken by the system, nothing is. */
  const end = (e: PointerEvent, keep: boolean) => { const h = held; if (h?.id !== e.pointerId) return; held = null; if (!h.on) return; drop = true; setTimeout(() => { drop = false; }, 60); if (keep && Math.abs(e.clientY - h.y0) < 72) choose(nearest(h.to)); else go(); };
  bar.addEventListener('pointerup', (e) => end(e, true), O); bar.addEventListener('pointercancel', (e) => end(e, false), O);
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && held?.on) { held = null; go(); } }, O);
  kinds.forEach((b, i) => press(k, b, () => { bends = !i; kinds.forEach((y, j) => y.setAttribute('aria-checked', String(i === j))); go(); }));
  const size = new ResizeObserver(() => { w = bar.clientWidth; x = { x: mid(at), v: 0 }; draw(); }); size.observe(bar);
  k.signal.addEventListener('abort', () => { size.disconnect(); cancelAnimationFrame(raf); }, { once: true });
  return { async play() {
    for (const kind of [0, 1]) { kinds[kind]!.click(); held = { id: -1, x0: 0, y0: 0, on: true, to: mid(0) }; for (let i = 0; i <= 40; i++) { held = { id: -1, x0: 0, y0: 0, on: true, to: mid(0) + (mid(4) - mid(0)) * (0.5 - Math.cos((i / 40) * Math.PI) / 2) }; go(); await k.wait(24); } held = null; choose(4); await k.wait(700); choose(0); await k.wait(600); }
    kinds[0]!.click();
  } };
};

/** One row of choices whose surface can move three ways. The words stand still in all of them. */
const chooser = (r: HTMLElement, k: Kit, names: string[], pull: () => number, c: string) => {
  const row = document.createElement('div'); row.className = 'il-st ' + c; row.setAttribute('role', 'radiogroup'); row.setAttribute('aria-label', 'Example');
  row.innerHTML = '<i aria-hidden="true"></i>' + names.map((n, i) => `<button type="button" role="radio" aria-checked="${!i}" tabindex="${i ? -1 : 0}">${n}</button>`).join(''); r.append(row);
  const all = $$(row, 'button'), lens = $(row, 'i'); let was = 0;
  const pick = (i: number, still = false) => {
    const b = all[i]!, e = edges(b.offsetLeft - was, { lead: 170 * k.lab.speed, pull: pull() }); was = b.offsetLeft;
    all.forEach((x, j) => { x.setAttribute('aria-checked', String(i === j)); x.tabIndex = i === j ? 0 : -1; });
    lens.style.transition = still || k.mode !== 'fluid' ? 'none' : `left ${e.start}ms ${k.ease}, right ${e.end}ms ${k.ease}`;
    lens.style.left = b.offsetLeft + 'px'; lens.style.right = row.clientWidth - b.offsetLeft - b.offsetWidth + 'px';
  };
  all.forEach((b, i) => press(k, b, () => pick(i)));
  row.addEventListener('keydown', (e) => { const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (!d) return; e.preventDefault(); const i = (all.indexOf(document.activeElement as HTMLElement) + d + all.length) % all.length; pick(i); all[i]!.focus(); }, { signal: k.signal });
  const size = new ResizeObserver(() => pick(all.findIndex((x) => x.getAttribute('aria-checked') === 'true'), true)); size.observe(row); k.signal.addEventListener('abort', () => size.disconnect(), { once: true });
  return pick;
};
const stretch: Demo = (r, k) => {
  const N = ['Overview', 'Works', 'Library', 'Photos'], part = (t: string) => { const f = document.createElement('figure'); f.className = 'il-fig'; f.innerHTML = `<figcaption>${t}</figcaption>`; r.append(f); return f; };
  const rows = [chooser(part('Sliding: both edges together'), k, N, () => 0, ''), chooser(part('Stretching: what the app uses'), k, N, () => 90 * (k.lab.stretch / 100) * k.lab.speed, ''), chooser(part('Stretching, in glass'), k, N, () => 90 * (k.lab.stretch / 100) * k.lab.speed, 'il-st--glass')];
  $$(r, '.il-fig')[2]!.style.setProperty('--pic', `url('${cover(0)}')`);
  return { async play() { for (const i of [1, 3, 0]) { rows.forEach((p) => p(i)); await k.wait(700); } for (const i of [2, 3, 1, 0]) { rows.forEach((p) => p(i)); await k.wait(110); } } };
};

const states: Demo = (r, k) => {
  const J: [string, string, string, string][] = [['Save', 'Saving', 'Saved', ''], ['Upload', 'Processing', 'Uploaded', 'btn-app--ghost'], ['Connect', 'Connecting', 'Requested', ''], ['Join', 'Joining', 'Return to Session', 'btn-app--ghost']];
  r.innerHTML = `<div class="il-states">${J.map(([n, , , c], i) => btn(n, `data-j="${i}"`, 'btn-app--lg ' + c)).join('')}</div><label class="il-sw"><span>Let the next one fail</span><span class="sw"><input type="checkbox" role="switch"><i></i></span></label><p class="il-note" role="status">Simulated: nothing is sent.</p>`;
  const note = $(r, '.il-note'), fail = $<HTMLInputElement>(r, 'input');
  const go = async (b: HTMLElement) => {
    if (b.hasAttribute('data-busy')) return; const j = J[Number(b.dataset.j)]!, bad = fail.checked; fail.checked = false;
    b.setAttribute('data-busy', ''); b.setAttribute('aria-busy', 'true'); note.textContent = j[1] + '…';
    await k.wait(900); b.removeAttribute('data-busy'); b.removeAttribute('aria-busy');
    if (bad) { b.textContent = 'Try again'; note.textContent = 'It didn’t go through. Nothing was lost.'; return; }
    note.textContent = j[2]; if (b.textContent === 'Try again') b.textContent = j[0];
    if (Number(b.dataset.j) < 2) inline(b, j[2]); else { b.textContent = j[2]; k.go(b.firstChild?.parentElement, [{ opacity: 0.4 }, { opacity: 1 }], k.ms('hover')); if (j[2] === 'Requested') { b.classList.add('btn-app--ghost'); } }
  };
  $$(r, '[data-j]').forEach((b) => press(k, b, () => void go(b)));
  return { async play() { $$(r, '[data-j]').forEach((b, i) => { b.textContent = J[i]![0]; }); for (const b of $$(r, '[data-j]')) { void go(b); await k.wait(1500); } fail.checked = true; await k.wait(1000); void go($(r, '[data-j]')); await k.wait(1800); void go($(r, '[data-j]')); } };
};

const heart: Demo = (r, k) => {
  let n = 24, on = false;
  r.innerHTML = `<div class="il-heart"><img src="${cover(0)}" alt="" width="280" height="280"><button type="button" class="icon-btn" aria-pressed="false" aria-label="Like">${I.heart}</button><b>24</b></div>`;
  const b = $(r, 'button'), c = $(r, 'b'), tap = () => { on = !on; b.setAttribute('aria-pressed', String(on)); c.textContent = String((n += on ? 1 : -1)); if (k.mode === 'fluid') { if (on) pop(b.querySelector('svg')); turn(c, on); } };
  press(k, b, tap); return { async play() { if (on) tap(); await k.wait(300); tap(); await k.wait(1100); tap(); await k.wait(500); tap(); await k.wait(120); tap(); await k.wait(120); tap(); } };
};

const copy: Demo = (r, k) => {
  r.innerHTML = `<div class="il-row">${btn('Copy link', '', 'btn-app--ghost btn-app--lg')}</div><p class="il-note">Said where you are looking. The button keeps its size.</p>`;
  const b = $(r, 'button'), go = () => { void navigator.clipboard?.writeText('https://opuscollect.net/').catch(() => undefined); inline(b, 'Copied'); };
  press(k, b, go); return { async play() { inline(b, 'Copied'); await k.wait(1900); } };
};

const why: Demo = (r, k) => {
  r.innerHTML = `<form class="il-why" novalidate><div class="field"><label for="il-w">Name</label><input class="input" id="il-w" placeholder="Night drive" autocomplete="off"></div><div class="field"><label for="il-d">Description</label><input class="input" id="il-d" autocomplete="off"></div><button class="btn-app btn-app--block btn-app--lg" type="submit" aria-disabled="true" aria-describedby="il-y">Publish</button><p id="il-y" role="status">Add a name to publish.</p></form>`;
  const f = $(r, 'form'), i = $<HTMLInputElement>(r, '#il-w'), b = $(r, 'button'), y = $(r, '#il-y');
  const set = () => { const ok = !!i.value.trim(); b.setAttribute('aria-disabled', String(!ok)); y.textContent = ok ? 'Ready.' : 'Add a name to publish.'; y.classList.remove('is-on'); };
  i.addEventListener('input', set, { signal: k.signal });
  // It can always be pressed and reached by keyboard. Pressed too early, it says why and goes to what is missing.
  f.addEventListener('submit', (e) => { e.preventDefault(); if (b.getAttribute('aria-disabled') === 'true') { y.classList.add('is-on'); k.go(y, [{ opacity: 0.3, transform: `translateY(${-k.far / 2}px)` }, { opacity: 1, transform: 'none' }], k.ms('hover')); i.focus(); } else inline(b, 'Published'); }, { signal: k.signal });
  return { async play() { i.value = ''; set(); await k.wait(500); b.click(); await k.wait(1200); i.value = 'Night drive'; set(); await k.wait(700); b.click(); } };
};

const switches: Demo = (r, k) => {
  const S = [['Show me when I’m online', 'Only your connections see it'], ['Show what I’m listening to', 'Off until you turn it on'], ['Email me about requests', 'At most six a day']];
  r.innerHTML = `<div class="il-group">${S.map(([a, b], i) => `<label class="il-sr"><span><b>${a}</b><small>${b}</small></span><span class="sw"><input type="checkbox" role="switch"${i === 1 ? '' : ' checked'}><i></i></span></label>`).join('')}</div><p class="il-note" role="status">Press anywhere on a row.</p>`;
  return { async play() { for (const i of $$<HTMLInputElement>(r, 'input')) { i.click(); await k.wait(480); } const q = $<HTMLInputElement>(r, 'input'); q.click(); await k.wait(90); q.click(); await k.wait(90); q.click(); } };
};

const rings: Demo = (r, k) => {
  const C = [['Photo', 'arrives'], ['Imported works', 'length not known'], ['Sound', 'breaks off']];
  r.innerHTML = `<div class="il-rings">${C.map(([a, b], i) => `<figure><div><img src="${cover([0, 1, 4][i]!)}" alt="" width="160" height="160"></div><figcaption><b>${a}</b><small>${b}</small></figcaption></figure>`).join('')}</div>${btn('Start', 'data-go')}<p class="il-note">Simulated here. In the app the fraction is what the browser reports as sent; without one it turns and names the stage.</p>`;
  const box = $$(r, '.il-rings figure > div'); let me = 0;
  const climb = async (z: ReturnType<typeof ring>, from: number, to: number, my: number) => { for (let f = from; f <= to + 0.001; f += 0.08) { if (my !== me) return false; z.set(f); await k.wait(110); } return my === me; };
  const go = async () => {
    const my = ++me; $$(r, '.ring').forEach((x) => x.remove());
    const [a, b, c] = box.map((h, i) => ring(h, ['Adding photo', 'Bringing in works', 'Uploading'][i]!)) as [ReturnType<typeof ring>, ReturnType<typeof ring>, ReturnType<typeof ring>];
    void climb(a, 0, 1, my).then(async (ok) => { if (!ok) return; a.wait('Finishing'); await k.wait(700); if (my === me) a.done(); });
    b.wait('Finding your works'); void k.wait(2900).then(() => { if (my === me) b.done(); });
    if (await climb(c, 0, 0.56, my)) c.fail('It didn’t finish', () => void climb(c, 0, 1, my).then((ok) => { if (ok) c.done(); }));
  };
  press(k, $(r, '[data-go]'), () => void go()); return { play: go };
};

const stack: Demo = (r, k) => {
  const f = (i: number) => `<span class="il-mf" style="--i:${i}">${facePic(FACES[i])}</span>`;
  r.innerHTML = `<div class="il-group il-mut"><button type="button" class="il-stack" aria-haspopup="dialog" aria-label="5 people you both know">${[0, 1, 2, 3, 4].map(f).join('')}</button><span><b>5 people you both know</b><small>${NAMES[0]}, ${NAMES[1]} and 3 more</small></span></div>${btn('Someone joins', 'data-in', 'btn-app--ghost')}
    <dialog class="sheet" aria-label="You both know"><div class="sheet__head"><h2>You both know</h2><button class="icon-btn" type="button" aria-label="Close" data-sheet-close>${I.close}</button></div><div class="sheet__body"><ul class="il-list">${NAMES.slice(0, 5).map((n, i) => `<li><span class="rowi">${facePic(FACES[i])}<span class="rowi__t"><b>${n}</b></span></span></li>`).join('')}</ul></div></dialog>`;
  const s = $(r, '.il-stack'), d = $<HTMLDialogElement>(r, 'dialog');
  const join = () => { const l = $$(s, '.il-mf').at(-1)!; k.go(l, [{ opacity: 0, transform: `translateX(${k.far * 1.5}px) scale(.9)` }, { opacity: 1, transform: 'none' }], k.ms('reflow')); };
  press(k, s, () => d.showModal()); press(k, $(r, '[data-in]'), join);
  k.signal.addEventListener('abort', () => { if (d.open) d.close(); }, { once: true });
  return { async play() { s.classList.add('is-open'); await k.wait(900); s.classList.remove('is-open'); await k.wait(400); join(); } };
};

const screen: Demo = (r, k) => {
  r.innerHTML = `<div class="il-gal">${[0, 1, 2, 3, 4, 5].map((i) => `<button type="button" aria-label="Open ${SONGS[i]}"><img src="${cover(i)}" alt="" width="200" height="200"></button>`).join('')}</div><p class="il-note">On a phone, pull it down to put it back.</p><dialog class="il-full" aria-label="Picture"><img alt=""></dialog>`;
  const d = $<HTMLDialogElement>(r, 'dialog'), img = $<HTMLImageElement>(d, 'img'), all = $$(r, '.il-gal button'); let from = all[0]!;
  const v = viewer(d, img, () => from.querySelector('img')), open = (b: HTMLElement) => { if (d.open) return; from = b; img.src = b.querySelector('img')!.src; void v.open(); };
  all.forEach((b) => press(k, b, () => open(b))); press(k, d, () => void v.shut());
  k.signal.addEventListener('abort', () => { if (d.open) d.close(); }, { once: true });
  return { async play() { if (d.open) return; open(all[4]!); await k.wait(1000); await v.shut(); await k.wait(300); open(all[1]!); await k.wait(120); await v.shut(); } };
};

/** The round Create becomes its menu, and the menu becomes the composer: one surface, three sizes, anchored where it was pressed. */
const create: Demo = (r, k) => {
  const rows = [['New post', 'post'], ['Upload sound', ''], ['Add work', ''], ['Start session', '']], plus = icon('<path d="M12 5v14M5 12h14"/>');
  r.innerHTML = `<div class="il-cr"><div class="il-cr__s glass" hidden><div class="il-cr__m" role="menu" aria-label="Create">${rows.map(([n, x]) => `<button class="menu__row" type="button" role="menuitem" data-x="${x}">${n}</button>`).join('')}</div><form class="il-cr__c" aria-label="New post" hidden><textarea class="input" rows="4" aria-label="Your post" placeholder="What are you working on?"></textarea><div>${btn('Post', 'data-post', 'btn-app--sm')}</div></form></div><button class="il-cr__b" type="button" aria-label="Create" aria-haspopup="menu" aria-expanded="false">${plus}</button></div>`;
  const s = $(r, '.il-cr__s'), b = $(r, '.il-cr__b'), m = $(r, '.il-cr__m'), c = $(r, '.il-cr__c'), text = $<HTMLTextAreaElement>(r, 'textarea'), items = $$(m, 'button'); let is: 'shut' | 'menu' | 'post' = 'shut', run: Animation | null = null;
  /** From the size it has this moment, so it can be turned round at any point. */
  const shown = () => { const c0 = run?.playState === 'running' ? getComputedStyle(s).clipPath.match(/[\d.]+(?=px)/g)?.map(Number) : null; return c0 && c0.length > 2 ? { w: s.offsetWidth - c0[1]!, h: s.offsetHeight - c0[0]! } : is === 'shut' ? { w: 52, h: 52 } : { w: s.offsetWidth, h: s.offsetHeight }; };
  const to = (next: typeof is) => {
    if (next === is) return; const a = shown(), was = is; run?.cancel(); is = next;
    if (next !== 'shut') { s.hidden = false; m.hidden = next !== 'menu'; c.hidden = next !== 'post'; }
    b.setAttribute('aria-expanded', String(next !== 'shut')); b.setAttribute('aria-label', next === 'shut' ? 'Create' : 'Close'); r.querySelector('.il-cr')!.classList.toggle('is-open', next !== 'shut');
    const W = s.offsetWidth, H = s.offsetHeight, cut = (w: number, h: number, q: number) => ({ clipPath: `inset(${Math.max(0, H - h)}px ${Math.max(0, W - w)}px 0px 0px round ${q}px)` }), end = next === 'shut' ? { w: 52, h: 52 } : { w: W, h: H };
    const done = () => { if (is === 'shut') s.hidden = true; };
    if (k.mode === 'fluid') { run = s.animate([cut(a.w, a.h, was === 'shut' ? 26 : 18), cut(end.w, end.h, next === 'shut' ? 26 : 18)], { duration: next === 'shut' ? 180 * k.lab.speed : 240 * k.lab.speed, easing: next === 'shut' ? 'cubic-bezier(0.32, 0.72, 0, 1)' : k.spring, fill: next === 'shut' ? 'forwards' : 'none' }); run.playbackRate = k.slow; run.finished.then(done, () => undefined); } else { if (next !== 'shut') k.go(s, [{ opacity: 0 }, { opacity: 1 }], k.ms('menu')); done(); }
    if (next === 'menu') { k.arrive([...items].reverse()); items.at(-1)!.focus({ preventScroll: true }); } else if (next === 'post') { k.arrive([text, c.lastElementChild]); text.focus({ preventScroll: true }); } else b.focus({ preventScroll: true });
  };
  press(k, b, () => to(is === 'shut' ? 'menu' : 'shut'));
  items.forEach((x) => press(k, x, () => to(x.dataset.x ? 'post' : 'shut')));
  c.addEventListener('submit', (e) => e.preventDefault(), { signal: k.signal }); press(k, $(r, '[data-post]'), () => { if (text.value.trim()) { text.value = ''; to('shut'); } else text.focus(); });
  r.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { to(is === 'post' ? 'menu' : 'shut'); return; } if (is !== 'menu') return;
    const i = items.indexOf(document.activeElement as HTMLElement), n = e.key === 'ArrowDown' ? i + 1 : e.key === 'ArrowUp' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : null; if (n !== null) { e.preventDefault(); items[(n + items.length) % items.length]!.focus(); }
  }, { signal: k.signal });
  document.addEventListener('pointerdown', (e) => { if (is === 'menu' && !(e.target as Element).closest('.il-cr')) to('shut'); }, { signal: k.signal });
  return { async play() { to('shut'); await k.wait(260); to('menu'); await k.wait(900); to('post'); await k.wait(1100); to('menu'); await k.wait(700); to('shut'); await k.wait(110); to('menu'); await k.wait(700); to('shut'); } };
};
export const NATIVE: Record<string, Demo> = { glass, bend, stretch, states, heart, copy, why, switches, ring: rings, stack, screen, create };
