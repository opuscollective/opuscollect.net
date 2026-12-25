/** The Motion Playground's controls (src/pages/lab/interactions/index.astro). What you see is in the address, so it can be sent. */
import { DEMOS, PRESETS, PRESET_IDS, RANGES, WHERE, changed, decodeLab, demoOf, encodeLab, labText, type Lab, type PresetId } from '@/lib/motion-lab';

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!, $$ = <T extends HTMLElement = HTMLElement>(s: string) => [...document.querySelectorAll<T>(s)];
const q = new URLSearchParams(location.search), MINE = 'opus.lab.motion';
let { p, l } = decodeLab(q.get('c')); if (!q.get('c') && matchMedia('(prefers-reduced-motion: reduce)').matches) l.reduced = true; // the device's own setting
let d = demoOf(q.get('d')).id;
const seg: Record<string, string> = { v: 'one', x: '1', w: 'fit', t: 'dark' };
for (const b of $$('[data-seg]')) if (q.get(b.dataset.seg!) === b.dataset.v) seg[b.dataset.seg!] = b.dataset.v!;
let effect = true;

interface View { c: string; e: boolean; name: string }
const views = (): View[] => seg.v === 'before' ? [{ c: encodeLab(p, { ...l, on: false }), e: effect, name: 'Without motion' }, { c: encodeLab(p, l), e: effect, name: PRESETS[p].name + (changed(l, p).length ? ', adjusted' : '') }]
  : seg.v === 'four' ? PRESET_IDS.map((x) => ({ c: x === p ? encodeLab(p, l) : x, e: effect, name: PRESETS[x].name })) : [{ c: encodeLab(p, l), e: effect, name: '' }];
const src = (v: View) => '/lab/interactions/stage?' + new URLSearchParams({ d, c: v.c, t: seg.t!, x: seg.x!, ...(!v.e && { e: '0' }) });
const box = $('[data-frames]'), frames = () => $$<HTMLIFrameElement>('.mp-f iframe');
const tell = (f: HTMLIFrameElement, m: object) => f.contentWindow?.postMessage(m, location.origin);
const say = (t: string) => { const s = $('[data-say]'); s.textContent = t; s.classList.add('is-on'); clearTimeout(Number(s.dataset.t)); s.dataset.t = String(setTimeout(() => s.classList.remove('is-on'), 1800)); };

/** The frames are kept and told what changed, so a setting can be moved while something is playing. */
function draw(): void {
  const vs = views();
  if (frames().length !== vs.length) box.replaceChildren(...vs.map((v) => { const f = document.createElement('figure'), i = document.createElement('iframe'), n = document.createElement('figcaption'); f.className = 'mp-f'; i.title = v.name || 'Demonstration'; i.src = src(v); f.append(n, i); return f; }));
  else frames().forEach((f, i) => tell(f, { opusMotion: 'set', d, c: vs[i]!.c, slow: Number(seg.x), theme: seg.t, effect: vs[i]!.e }));
  $$('.mp-f figcaption').forEach((n, i) => { n.textContent = vs[i]!.name; n.hidden = !vs[i]!.name; });
  box.dataset.n = String(vs.length); box.dataset.w = seg.w!; document.body.dataset.t = seg.t!;
  const info = demoOf(d); $('[data-name]').textContent = info.name; $('[data-where]').textContent = WHERE[info.where]; $('[data-line]').textContent = info.line; $<HTMLSelectElement>('[data-pick]').value = d;
  $$('[data-d]').forEach((b) => { if (b.dataset.d === d) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
  $$('[data-p]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.p === p)));
  $$('[data-seg]').forEach((b) => b.setAttribute('aria-pressed', String(seg[b.dataset.seg!] === b.dataset.v)));
  for (const r of RANGES) { const i = $<HTMLInputElement>(`[data-range="${r.key}"]`); i.value = String(l[r.key]); i.setAttribute('aria-valuetext', r.show(l[r.key])); $(`[data-out="${r.key}"]`).textContent = r.show(l[r.key]); }
  $$<HTMLInputElement>('[data-flag]').forEach((i) => { i.checked = l[i.dataset.flag as 'on']; }); $<HTMLSelectElement>('[data-ease]').value = l.ease; $<HTMLInputElement>('[data-effect]').checked = effect;
  $<HTMLButtonElement>('[data-reset]').disabled = !changed(l, p).length;
  const u = new URLSearchParams({ d, c: encodeLab(p, l) }); for (const [k, v] of Object.entries(seg)) if (v !== { v: 'one', x: '1', w: 'fit', t: 'dark' }[k]) u.set(k, v);
  history.replaceState(null, '', '?' + u); $<HTMLAnchorElement>('[data-full]').href = src(views().at(-1)!);
}
const set = (n: Partial<Lab>) => { l = { ...l, ...n }; draw(); };
const play = () => frames().forEach((f) => tell(f, { opusMotion: 'play' }));
const go = (id: string) => { d = id; draw(); };
const tune = (on: boolean) => { document.body.classList.toggle('is-tune', on); $('[data-tune]').setAttribute('aria-expanded', String(on)); if (matchMedia('(max-width: 1100px)').matches) $(on ? '[data-done]' : '[data-tune]').focus({ preventScroll: true }); };
const bare = (on: boolean) => { document.body.classList.toggle('is-bare', on); $('[data-show]').hidden = !on; if (on) $('[data-show]').focus(); };
const mine = (): string | null => { try { return localStorage.getItem(MINE); } catch { return null; } };

document.addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLElement>('button'); if (!b) return; const D = b.dataset;
  if (D.p) { p = D.p as PresetId; l = { ...PRESETS[p].v }; draw(); say(PRESETS[p].line); }
  else if (D.d) go(D.d); else if (D.seg) { seg[D.seg] = D.v!; draw(); }
  else if (D.go) { const i = DEMOS.findIndex((x) => x.id === d); go(DEMOS[(i + Number(D.go) + DEMOS.length) % DEMOS.length]!.id); }
  else if ('play' in D) play(); else if ('again' in D) frames().forEach((f) => tell(f, { opusMotion: 'reset' }));
  else if ('tune' in D) tune(!document.body.classList.contains('is-tune')); else if ('done' in D) tune(false);
  else if ('hide' in D) bare(true); else if ('show' in D) bare(false);
  else if ('reset' in D) { l = { ...PRESETS[p].v }; draw(); }
  else if ('save' in D) { try { localStorage.setItem(MINE, encodeLab(p, l)); $('[data-mine]').hidden = false; say('Saved on this device'); } catch { say('This browser won’t keep it. Copy the settings instead.'); } }
  else if ('mine' in D) { ({ p, l } = decodeLab(mine())); draw(); say('Your settings'); }
  else if ('copy' in D) navigator.clipboard.writeText(labText(p, l, location.href)).then(() => say('Copied'), () => say('Couldn’t copy. The address holds the same settings.'));
});
document.addEventListener('input', (e) => { const i = e.target as HTMLInputElement; if (i.dataset.range) set({ [i.dataset.range]: Number(i.value) }); });
document.addEventListener('change', (e) => {
  const i = e.target as HTMLInputElement;
  if (i.dataset.flag) set({ [i.dataset.flag]: i.checked }); else if ('ease' in i.dataset) set({ ease: i.value as Lab['ease'] });
  else if ('effect' in i.dataset) { effect = i.checked; draw(); } else if ('pick' in i.dataset) go(i.value);
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && document.body.classList.contains('is-tune')) { tune(false); return; }
  if (e.metaKey || e.ctrlKey || e.altKey || (e.target as Element).matches('input, select, textarea')) return;
  if (e.key === 'h') bare(!document.body.classList.contains('is-bare')); else if (e.key === 'r') play(); else if (e.key === 'Escape') bare(false);
});
// A frame that has just loaded is told where things are now: a setting may have moved while it was loading.
addEventListener('message', (e) => { if (e.origin === location.origin && e.data?.opusMotion === 'ready') { const i = frames().findIndex((f) => f.contentWindow === e.source), v = views()[i]; if (v) tell(frames()[i]!, { opusMotion: 'set', d, c: v.c, slow: Number(seg.x), theme: seg.t, effect: v.e }); } });
$('[data-mine]').hidden = !mine();
draw();
