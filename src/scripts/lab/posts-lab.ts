/**
 * Behaviour for the posts playground: one engine under three directions. What is open, which picture and what is playing
 * live here and not in the markup, so a post is the same post wherever it is drawn. Addresses: ?p=<post>&i=<picture>.
 */
import { findPost, postsOf, type Count, type Post, type Sound } from '@/data/lab/posts';
import { dur, glide, motion } from '@/lib/motion';
import { softLight } from '@/scripts/ambient';
import { pop, turn } from '@/scripts/interact/small';
import { rubber } from '@/scripts/rubber';
import { ME } from '@/data/lab/posts';
import { DRAW, kind, reelScene, type X } from './posts-draw';
import { answerHtml, clock, IC } from './posts-parts';

type Player = { play(t: object): void; pause(): void; toggle(t?: object): void; seek(f: number): void; state(): { src: string; playing: boolean; loading: boolean; t: number; d: number } };
const W = window as unknown as { opusPlayer: Player; opusToast?: (t: string) => void };
const q = new URLSearchParams(location.search), pick = <T extends string>(k: string, all: readonly T[], d: T) => (all.includes(q.get(k) as T) ? (q.get(k) as T) : d);
const s = { x: pick<X>('x', ['a', 'b', 'c'], 'a'), v: pick<'home' | 'profile'>('v', ['home', 'profile'], 'home'), n: pick<Count>('n', ['full', '1', '2', '3', 'words'], 'full'), t: pick<'dark' | 'light'>('t', ['dark', 'light'], 'dark'), pr: q.get('pr') === '1', read: q.get('read') === '1', mix: q.get('mix') === '1', tab: 'foryou' };
const $ = <T extends HTMLElement = HTMLElement>(c: string, r: ParentNode = document) => r.querySelector<T>(c), $$ = <T extends HTMLElement = HTMLElement>(c: string, r: ParentNode = document) => [...r.querySelectorAll<T>(c)];
const root = $('[data-posts]')!, stage = $('[data-draw]')!, op = $('[data-op]')!, light = $$('[data-room] i');
document.body.append($('[data-room]')!, op); // over the whole app, whatever moves the page
const idx = new Map<string, number>(), liked = new Set<string>(['hour']), saved = new Set<string>(), again = new Set<string>(), order: string[] = [], scrolls: Record<string, number> = {};
let list: Post[] = [], reel = 0, arranging = false;
const fluid = () => motion() === 'fluid', toast = (t: string) => W.opusToast?.(t);
const sounds = new Map<string, { s: Sound; p: Post }>();
const note = (p: Post) => { if (p.sound) sounds.set(p.sound.id, { s: p.sound, p }); p.release?.tracks.forEach((t) => t.sound && sounds.set(t.sound.id, { s: t.sound, p })); };
const get = (id: string) => { const p = list.find((x) => x.id === id) ?? findPost(id); if (p) note(p); return p; };

/* ----- the address ----- */
const addr = (p?: string | null, i = 0) => { const a = new URLSearchParams({ x: s.x, v: s.v }); if (s.n !== 'full') a.set('n', s.n); if (s.t === 'light') a.set('t', 'light'); if (s.pr) a.set('pr', '1'); if (s.read) a.set('read', '1'); if (s.mix && s.x === 'c') a.set('mix', '1'); if (q.get('bare')) a.set('bare', '1'); if (p) { a.set('p', p); if (i) a.set('i', String(i)); } return '?' + a; };
const put = (push: boolean, p?: string | null, i = 0) => history[push ? 'pushState' : 'replaceState']({ ...(push ? {} : history.state), lab: p ?? '' }, '', addr(p, i));

/* ----- drawing ----- */
const wide = () => innerWidth > 760;
function draw(): void {
  list = postsOf(s.v, s.n, s.pr); if (s.v === 'home' && s.tab === 'following') list = list.filter((p) => !p.via && ['bogo', 'imani', 'noa', 'theo', 'jonah'].includes(p.by.handle));
  if (s.v === 'profile' && order.length) list.sort((a, b) => (order.indexOf(a.id) + 1 || 99) - (order.indexOf(b.id) + 1 || 99));
  list.forEach(note);
  const d = DRAW[s.x], own = s.v === 'profile' && !s.read;
  root.dataset.x = s.x; root.dataset.v = s.v; op.dataset.x = s.x; document.documentElement.dataset.postsX = s.x;
  stage.innerHTML = own ? (s.mix && s.x === 'c' ? DRAW.b : d).profile(list, wide()) : d.home(list);
  if (!own && s.v === 'profile') $('.ask', stage)?.remove();
  if (own && s.x === 'c') { reel = Math.min(reel, list.length - 1); reelTo(reel, false); }
  stage.classList.toggle('is-arranging', arranging); if (arranging) $$('[data-pid]', stage).forEach((e) => { if (!e.closest('[data-reel-stage]')) e.draggable = true; });
  $('[data-home]')!.hidden = s.v !== 'home'; $('[data-profile]')!.hidden = s.v !== 'profile';
  $$('[data-set]').forEach((b) => { const [k, v] = b.dataset.set!.split(':'); if (k === 'mix') { b.hidden = s.x !== 'c'; b.setAttribute('aria-pressed', String(s.mix)); return; } const on = String(k === 'pr' ? (s.pr ? '1' : '') : (s as Record<string, unknown>)[k!]) === v; b.setAttribute('aria-pressed', String(k === 'pr' ? s.pr : on)); });
  $$('[data-way]').forEach((b) => b.setAttribute('aria-pressed', String((b.dataset.way === 'read') === s.read)));
  $('[data-arrange]')!.setAttribute('aria-pressed', String(arranging)); $('[data-arrange]')!.hidden = s.read || list.length < 2;
  $$('#app-rail [aria-current]').forEach((a) => a.removeAttribute('aria-current')); $$(s.v === 'home' ? '#app-rail a[href="/account/world"]' : '#app-rail [data-rail-me], #app-rail a[href="/me"], #app-rail a[href="/bogo"]').forEach((a) => a.setAttribute('aria-current', 'page'));
  dress(stage); wall(); watch(); roomFor(null); lit = '';
}
/** Everything a fresh piece of markup needs to know about what has already happened. */
function dress(r: ParentNode): void {
  $$('[data-act]', r).forEach((b) => mark(b)); paint(true);
  $$('[data-cr]', r).forEach((c) => { const i = idx.get(c.dataset.cr!) ?? 0; if (i) slideTo(c, i, true); else here(c, 0); });
}
const count = (p: Post, k: string) => (k === 'like' ? p.likes + (liked.has(p.id) ? 1 : 0) - (p.liked ? 1 : 0) : p.answers.length);
function mark(b: HTMLElement): void {
  const p = get(b.dataset.id!); if (!p) return; const k = b.dataset.act!, on = (k === 'like' ? liked : k === 'save' ? saved : again).has(p.id), n = $('[data-n]', b);
  if (b.hasAttribute('aria-pressed')) b.setAttribute('aria-pressed', String(on)); if (n) { const c = count(p, k); n.textContent = c ? String(c) : ''; }
}
/** B's wall: each piece goes where the wall is lowest. One that wants two columns gets them where two are nearly level, so no hole opens. */
function wall(): void {
  walls?.disconnect(); const w = $('[data-wall]', stage); if (!w) return; const els = [...w.children] as HTMLElement[];
  const fit = () => {
    const n = w.clientWidth > 1000 ? 3 : 2, gx = wide() ? 20 : 10, gy = wide() ? 36 : 26, cw = (w.clientWidth - gx * (n - 1)) / n, hs = Array<number>(n).fill(0);
    const level = wide() ? 110 : 60, left = [...els]; let held = 0;
    while (left.length) {
      // Something that wants both columns waits, for three pieces at most, until two columns are level.
      let best = 0; for (let i = 1; i < n - 1; i++) if (Math.max(hs[i]!, hs[i + 1]!) < Math.max(hs[best]!, hs[best + 1]!)) best = i;
      const flat = Math.abs(hs[best]! - hs[best + 1]!) < level, full = (e: HTMLElement) => !wide() && (e.matches('.b-ask') || e.dataset.k === 'sound'), wants = (e: HTMLElement) => full(e) || e.classList.contains('is-wide');
      let k = 0; const gap = hs[best]! - hs[best + 1]!;
      if (wants(left[0]!) && !flat && held < 4) {
        // The single piece that best evens the two columns goes first.
        let least = full(left[0]!) ? Math.abs(gap) - 20 : Infinity; left.slice(0, 8).forEach((e, i) => { if (wants(e)) return; e.style.width = cw + 'px'; const d = Math.abs(Math.abs(gap) - e.offsetHeight - gy); if (d < least) { least = d; k = i; } }); if (k) held++;
      } else held = 0;
      const e = left.splice(k, 1)[0]!, two = wants(e) && (flat || full(e)), c = two ? best : hs.indexOf(Math.min(...hs)), at = two ? Math.max(hs[c]!, hs[c + 1]!) : hs[c]!;
      e.style.width = (two ? cw * 2 + gx : cw) + 'px'; e.classList.toggle('is-two', two); e.style.left = c * (cw + gx) + 'px'; e.style.top = at + 'px';
      const h = at + e.offsetHeight + gy; hs[c] = h; if (two) hs[c + 1] = h;
    }
    w.style.height = Math.max(...hs) + 'px';
  };
  fit(); let wd = w.clientWidth; walls = new ResizeObserver(() => { if (wd !== w.clientWidth || !fitted) { wd = w.clientWidth; fitted = true; fit(); } }); walls.observe(w); void document.fonts.ready.then(fit); $$('img', w).forEach((i) => { if (!(i as HTMLImageElement).complete) i.addEventListener('load', fit, { once: true }); });
}
let fitted = false;
let walls: ResizeObserver | null = null;

/* ----- the page takes the light of the work in front of you (C) ----- */
let lit = '', seen: IntersectionObserver | null = null, which = 0;
const lightOf = (p: Post) => p.shots?.[idx.get(p.id) ?? 0]?.src ?? p.release?.cover ?? p.sound?.cover ?? p.video?.poster ?? '';
async function roomFor(p: Post | null, strong = false): Promise<void> {
  const src = s.x === 'c' && p ? lightOf(p) : ''; if (src === lit && !strong) return; lit = src;
  const soft = src ? await softLight(src) : null; if (lit !== src) return;
  op.style.setProperty('--lit', soft ? `url("${soft}")` : 'none'); which = 1 - which; const on = light[which]!, off = light[1 - which]!;
  on.style.backgroundImage = soft ? `url("${soft}")` : ''; on.classList.toggle('is-on', !!soft); off.classList.remove('is-on');
}
function watch(): void {
  seen?.disconnect(); if (s.x !== 'c') return;
  seen = new IntersectionObserver((es) => { const e = es.find((x) => x.isIntersecting); if (e && op.hidden) void roomFor(get((e.target as HTMLElement).dataset.pid!) ?? null); }, { rootMargin: '-46% 0px -46% 0px' });
  $$('.c-ps', stage).forEach((e) => seen!.observe(e));
}

/* ----- pictures in a row ----- */
function here(c: HTMLElement, i: number): void {
  const id = c.dataset.cr!, n = $$('.cr__s', c).length; idx.set(id, i);
  $$('[data-at]', c).forEach((e) => { e.textContent = String(i + 1); }); $$(`[data-at-of="${id}"]`).forEach((e) => { e.textContent = String(i + 1); });
  c.dataset.end = i === n - 1 ? '1' : ''; c.dataset.start = i ? '' : '1';
  const box = c.closest('[data-pid], [data-op]'); if (box) $$(`[data-line="${id}"] [data-seg]`, box).forEach((b) => (b.dataset.seg === String(i) ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current')));
}
function slideTo(c: HTMLElement, i: number, now = false): void {
  const t = $('[data-track]', c)!, sl = $$('.cr__s', c), e = sl[Math.max(0, Math.min(sl.length - 1, i))]; if (!e) return;
  t.scrollTo({ left: e.offsetLeft - t.offsetLeft - (c.classList.contains('cr--one') ? 0 : parseFloat(getComputedStyle(t).scrollPaddingLeft) || 0), behavior: now ? 'instant' : glide() }); const k = sl.indexOf(e);
  if (!now) { c.dataset.aim = String(k); clearTimeout(aiming); aiming = window.setTimeout(() => { delete c.dataset.aim; }, 700); } arrive(c, k, now);
}
let aiming = 0;
function arrive(c: HTMLElement, i: number, quiet = false): void {
  here(c, i); if (quiet) return; if (cur && op.contains(c)) put(false, cur, i); if (s.x === 'c') { const p = get(c.dataset.cr!); if (p) void roomFor(p); }
}
document.addEventListener('scroll', (e) => {
  const t = e.target as HTMLElement; if (!t.matches?.('[data-track]')) return;
  const c = t.closest<HTMLElement>('[data-cr]')!, sl = $$('.cr__s', c), max = t.scrollWidth - t.clientWidth;
  const i = t.scrollLeft >= max - 2 ? sl.length - 1 : sl.reduce((b, x, k) => (Math.abs(x.offsetLeft - t.offsetLeft - t.scrollLeft) < Math.abs(sl[b]!.offsetLeft - t.offsetLeft - t.scrollLeft) ? k : b), 0);
  if (c.dataset.aim !== undefined) { if (c.dataset.aim === String(i)) delete c.dataset.aim; return; }
  if (i !== (idx.get(c.dataset.cr!) ?? 0)) arrive(c, i);
}, { capture: true, passive: true });

/* ----- one sound at a time, wherever it is drawn ----- */
const track = (id: string) => { const e = sounds.get(id)!; return { src: e.s.src, title: e.s.title, by: e.s.by, cover: e.s.cover ?? '', href: '', ms: e.s.ms }; };
const srcOf = (id: string) => sounds.get(id)?.s.src;
/** Example recordings stand in for more than one track, so which one was pressed is remembered here. */
let on = '';
function play(id: string): void { const same = on === id, st = W.opusPlayer.state(); $$<HTMLVideoElement>('video').forEach((v) => v.pause()); if (!same && st.src === srcOf(id)) W.opusPlayer.seek(0); on = id; if (same) W.opusPlayer.toggle(track(id)); else W.opusPlayer.play(track(id)); tick(); }
let raf = 0;
const tick = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(function go() { paint(); if (W.opusPlayer.state().playing) raf = requestAnimationFrame(go); }); };
function paint(all = false): void {
  const st = W.opusPlayer?.state(); if (!st) return; const f = on && st.src === srcOf(on) && st.d ? Math.min(1, st.t / st.d) : 0, live = st.playing && !!f;
  const rel = on ? sounds.get(on)?.p : undefined;
  $$('[data-wave]').forEach((w) => { const me = w.dataset.wave === on; if (!me && !all && !w.dataset.f) return; w.style.setProperty('--f', String(me ? f : 0)); w.dataset.f = me ? '1' : ''; w.setAttribute('aria-valuenow', String(Math.round((me ? f : 0) * 100))); });
  $$('[data-time]').forEach((t) => { const x = sounds.get(t.dataset.time!); if (x) t.textContent = t.dataset.time === on && f ? clock(st.t) + ' / ' + clock(x.s.ms / 1000) : clock(x.s.ms / 1000); });
  $$('[data-play]').forEach((b) => { const mine = b.hasAttribute('data-rel') ? rel?.release?.tracks.some((t) => t.sound?.id === b.dataset.play) : b.dataset.play === on; b.classList.toggle('is-on', !!mine && (live || st.loading)); const sp = $('span', b); if (sp && b.hasAttribute('data-rel')) sp.textContent = mine && live ? 'Pause' : 'Play'; });
  $$('[data-trk]').forEach((b) => b.style.setProperty('--f', String(b.dataset.trk === on ? f : 0))); $$('[data-row]').forEach((b) => b.classList.toggle('is-on', b.dataset.row === on));
}
addEventListener('opus:player', () => {
  const st = W.opusPlayer.state(); if (st.playing) tick(); else paint(); if (!st.src) { on = ''; paint(true); }
  const t = on && !st.playing && st.d && st.t >= st.d - 0.05 ? sounds.get(on)?.p.release?.tracks : undefined, n = t?.[t.findIndex((x) => x.sound?.id === on) + 1]?.sound; if (n) play(n.id);
});
// Scrubbing: press or drag anywhere on the recording's shape, or on a film's line.
const along = (e: PointerEvent, el: HTMLElement) => { const b = el.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - b.left) / b.width)); };
document.addEventListener('pointerdown', (e) => {
  const w = (e.target as Element).closest<HTMLElement>('[data-wave], [data-vline]'); if (!w || e.button) return;
  const id = w.dataset.wave, v = id ? null : videoFor(w), to = (f: number) => { if (id) { if (on !== id) play(id); W.opusPlayer.seek(f); paint(); } else if (v?.duration) v.currentTime = f * v.duration; };
  let moved = false; const x0 = e.clientX; w.setPointerCapture(e.pointerId); if (e.pointerType !== 'touch') { to(along(e, w)); moved = true; }
  const mv = (m: PointerEvent) => { if (!moved && Math.abs(m.clientX - x0) < 4) return; moved = true; to(along(m, w)); };
  const up = (u: PointerEvent) => { w.removeEventListener('pointermove', mv); if (u.type === 'pointerup' && !moved) to(along(u, w)); };
  w.addEventListener('pointermove', mv); w.addEventListener('pointerup', up, { once: true }); w.addEventListener('pointercancel', up, { once: true });
});
/* film */
const videoFor = (el: Element) => { const box = el.closest('[data-pid], [data-op]') ?? document; return $<HTMLVideoElement>('video', box); };
for (const ev of ['play', 'pause', 'timeupdate']) document.addEventListener(ev, (e) => { const v = e.target as HTMLVideoElement; if (v.tagName !== 'VIDEO') return; const box = v.closest('[data-pid], [data-op]'); if (!box) return; $$('[data-vplay]', box).forEach((b) => b.classList.toggle('is-on', !v.paused)); v.closest('.vd')?.classList.toggle('is-playing', !v.paused); $$('[data-vline]', box).forEach((l) => l.style.setProperty('--f', String(v.duration ? v.currentTime / v.duration : 0))); }, true);

/* ----- opening: the work itself travels, the room forms around it ----- */
let cur: string | null = null, src: HTMLElement | null = null, pushed = false, busy: Animation[] = [], backTo: HTMLElement | null = null;
interface Spot { x: number; y: number; w: number; h: number; r: number }
const spot = (e: Element): Spot => { const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height, r: parseFloat(getComputedStyle(e).borderTopLeftRadius) || 0 }; };
/** What of a picture is showing, when it stands whole inside a larger box. */
const shown = (e: HTMLElement): Spot => { const b = spot(e), i = e as HTMLImageElement, w = i.naturalWidth || Number(e.getAttribute('width')), h = i.naturalHeight || Number(e.getAttribute('height')); if (!w || !h || getComputedStyle(e).objectFit !== 'contain') return b; const k = Math.min(b.w / w, b.h / h); return { x: b.x + (b.w - w * k) / 2, y: b.y + (b.h - h * k) / 2, w: w * k, h: h * k, r: b.r }; };
const visible = (r: Spot) => r.w > 0 && r.y + r.h > 0 && r.y < innerHeight && r.x + r.w > 0 && r.x < innerWidth;
const SPATIAL = 'cubic-bezier(0.32, 0.72, 0, 1)';
/** A copy of the opened thing over everything, moving between two places. Nothing underneath is laid out again or cut. */
function fly(el: HTMLElement, at: Spot, from: Spot, way: 'in' | 'out', ms: number): Animation {
  const text = !el.matches('img, video'), c = (el.tagName === 'VIDEO' ? Object.assign(document.createElement('img'), { src: (el as HTMLVideoElement).poster }) : el.cloneNode(true)) as HTMLElement, cs = getComputedStyle(el);
  c.removeAttribute('data-open'); c.removeAttribute('data-sh'); c.className += ' fly'; c.setAttribute('aria-hidden', 'true');
  Object.assign(c.style, { position: 'fixed', zIndex: '9', left: at.x + 'px', top: at.y + 'px', width: at.w + 'px', height: at.h + 'px', margin: '0', maxWidth: 'none', maxHeight: 'none', visibility: 'visible', pointerEvents: 'none', objectFit: 'cover', borderRadius: at.r + 'px', font: cs.font, letterSpacing: cs.letterSpacing, color: cs.color, transformOrigin: text ? '0 0' : '50% 50%' });
  op.append(c);
  const k = text ? 1 : Math.max(from.w / at.w, from.h / at.h), ix = Math.max(0, (at.w - from.w / k) / 2), iy = Math.max(0, (at.h - from.h / k) / 2);
  const away: Keyframe = text ? { transform: `translate(${from.x - at.x}px, ${from.y - at.y}px)`, opacity: way === 'in' ? 0.2 : 0 } : { transform: `translate(${from.x + from.w / 2 - at.x - at.w / 2}px, ${from.y + from.h / 2 - at.y - at.h / 2}px) scale(${k})`, clipPath: `inset(${iy}px ${ix}px round ${from.r / k}px)` };
  const rest: Keyframe = text ? { transform: 'none', opacity: 1 } : { transform: 'none', clipPath: `inset(0px round ${at.r}px)` };
  const a = c.animate(way === 'in' ? [away, rest] : [rest, away], { duration: dur(ms), easing: SPATIAL, fill: 'both' }); a.finished.catch(() => undefined).then(() => c.remove()); return a;
}
const origin = (id: string) => $(`[data-draw] article[data-pid="${id}"]`) ?? $(`[data-draw] [data-pid="${id}"]`);
const shared = (r: ParentNode | null, id: string): HTMLElement | null => { if (!r) return null; const i = idx.get(id) ?? 0; return $(`[data-sh="pic${i}"]`, r) ?? $('[data-sh="pic0"]', r) ?? $('[data-sh="wv"]', r) ?? (r instanceof HTMLElement && r.matches('[data-reel-to]') ? r : $('[data-sh="ln"]', r) && s.x === 'c' && $('.is-bare', r) ? $('[data-sh="ln"]', r) : null) ?? $('.wv', r) ?? $('[data-sh="tx"]', r); };
function fill(p: Post): void {
  op.innerHTML = `<div class="ov__back" data-close></div><div class="ov__body" role="document">${DRAW[s.x].open(p, s.pr)}</div><button type="button" class="ib ov__x" data-close aria-label="Close">${IC.close}</button><button type="button" class="ib ov__go ov__go--p" data-go-post="-1" aria-label="Previous post">${IC.prev}</button><button type="button" class="ib ov__go ov__go--n" data-go-post="1" aria-label="Next post">${IC.next}</button>`;
  op.dataset.k = kind(p); op.setAttribute('aria-label', 'Post by ' + p.by.name); op.hidden = false; dress(op);
  const at = list.findIndex((x) => x.id === p.id); $$('[data-go-post]', op).forEach((b) => { b.hidden = at < 0 || !list[at + Number(b.dataset.goPost)]; });
}
const settle = () => { busy.forEach((a) => a.cancel()); busy = []; $$('.fly', op).forEach((e) => e.remove()); };
function open(id: string, o: { from?: HTMLElement | null; push?: boolean; now?: boolean; answer?: boolean } = {}): void {
  const p = get(id); if (!p || cur === id) return; settle(); if (src) src.style.visibility = '';
  const box = o.from?.closest<HTMLElement>('[data-pid]') ?? origin(id), a = shared(box, id), from = a && shown(a), v = box && $<HTMLVideoElement>('video', box);
  backTo = (document.activeElement as HTMLElement) ?? null; cur = id; const wasV = v ? { t: v.currentTime, on: !v.paused } : null; v?.pause();
  fill(p); document.documentElement.classList.add('posts-open'); $$('main > *, #app-rail, .mtop, .qplus').forEach((e) => { if (!e.contains(op)) e.inert = true; }); root.inert = true;
  if (o.push !== false) { put(true, id, idx.get(id)); pushed = true; }
  const nv = $<HTMLVideoElement>('video', op); if (nv && wasV) { nv.currentTime = wasV.t; if (wasV.on) void nv.play(); }
  void roomFor(p, true);
  const b = shared(op, id); src = a;
  if (o.now || !fluid() || !from || !b || !visible(from)) { if (!o.now && motion() !== 'off') op.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 140 }); }
  else {
    const same = b.matches('img, video') === a!.matches('img, video'), at = shown(b);
    op.classList.add('is-in'); a!.style.visibility = 'hidden'; b.style.visibility = 'hidden';
    busy = [fly(b, at, same ? from : { ...from, w: at.w, h: at.h }, 'in', 380)]; const done = busy[0]!; done.finished.then(() => { b.style.visibility = ''; op.classList.remove('is-in'); }).catch(() => undefined);
  }
  op.focus({ preventScroll: true });
  if (o.answer) setTimeout(() => { const c = $$<HTMLInputElement>('.co__i', op).find((x) => x.offsetParent); c?.focus({ preventScroll: !wide() }); }, fluid() ? 300 : 0);
}
function shut(pulled = false): void {
  if (!cur) return; const id = cur, p = get(id)!; cur = null; if (src) src.style.visibility = ''; $$('.fly', op).forEach((e) => e.remove());
  const b = shared(op, id), v = $<HTMLVideoElement>('video', op), body = $('.ov__body', op)!;
  root.inert = false; $$('[inert]').forEach((e) => { e.inert = false; });
  // The post it was opened from shows the same picture, and if you moved on to another post, that one is where you land.
  let box = origin(id); if (s.v === 'profile' && s.x === 'c' && !s.read && !s.mix) { const k = list.findIndex((x) => x.id === id); if (k >= 0 && k !== reel) reelTo(k, false); box = $('[data-reel-stage] [data-pid]') ?? box; }
  const cr = box && $('[data-cr]', box); if (cr) slideTo(cr, idx.get(id) ?? 0, true);
  if (box) { const r = box.getBoundingClientRect(); if (r.bottom < 80 || r.top > innerHeight - 80) box.scrollIntoView({ block: 'center', behavior: 'instant' }); }
  const a = shared(box, id), to = a && shown(a), ov = box && $<HTMLVideoElement>('video', box); if (v && ov) { ov.currentTime = v.currentTime; if (!v.paused) void ov.play(); }
  const end = () => { op.hidden = true; op.innerHTML = ''; op.className = 'ov'; document.documentElement.classList.remove('posts-open'); if (a) a.style.visibility = ''; src = null; busy = []; void roomFor(s.x === 'c' ? p : null, true); (backTo?.isConnected && backTo !== document.body ? backTo : box ? $('[data-open], button', box) : null)?.focus?.({ preventScroll: true }); };
  const from = b && shown(b), ok = fluid() && a && to && b && from && visible(to) && visible(from);
  if (!ok) { const x = motion() === 'off' ? null : op.animate([{ opacity: 1 }, { opacity: 0 }], { duration: pulled ? 180 : 130, fill: 'forwards' }); if (x) { x.finished.then(() => { end(); x.cancel(); }).catch(end); } else end(); return; }
  const same = b.matches('img, video') === a.matches('img, video'); a.style.visibility = 'hidden'; b.style.visibility = 'hidden'; op.classList.add('is-out');
  const f = fly(b, from, same ? to : { ...to, w: from.w, h: from.h }, 'out', 320); body.style.pointerEvents = 'none'; busy = [f]; f.finished.then(end).catch(() => { if (!cur) end(); });
}
/** Closing is the browser's Back when this page put the step there, so both always agree. */
const leave = () => { if (!cur) return; if (pushed) { pushed = false; history.back(); } else { shut(); put(false, null); } };
addEventListener('popstate', () => { const p = new URLSearchParams(location.search).get('p'); if (!p) { pushed = false; shut(); } else if (p !== cur) { if (cur) swap(p, 0); else { open(p, { push: false }); pushed = true; } } });
function swap(id: string, dir: number): void {
  const p = get(id); if (!p) return; $<HTMLVideoElement>('video', op)?.pause(); settle(); if (src) { src.style.visibility = ''; src = null; } cur = id; fill(p); void roomFor(p, true);
  if (fluid() && dir) $('.ov__body', op)!.animate([{ opacity: 0, transform: `translateX(${dir * 28}px)` }, { opacity: 1, transform: 'none' }], { duration: dur(220), easing: 'cubic-bezier(.22,1,.36,1)' });
  op.focus({ preventScroll: true });
}
for (const ev of ['touchstart', 'wheel']) document.addEventListener(ev, (e) => { const c = (e.target as Element).closest?.<HTMLElement>('[data-cr]'); if (c) delete c.dataset.aim; }, { passive: true });
const go = (by: number) => { const k = list.findIndex((x) => x.id === cur), n = list[k + by]; if (k < 0 || !n) return; swap(n.id, by); put(false, n.id, idx.get(n.id)); };

/* a finger takes the opened post with it; far or fast enough lets it go home */
let g: { x: number; y: number; t: number; dy: number; on: boolean; no: boolean } | null = null;
op.addEventListener('touchstart', (e) => { const t = e.target as Element, p = e.touches[0]!; g = e.touches.length === 1 && !t.closest('.co, [data-wave], [data-vline], .is-zoomed') ? { x: p.clientX, y: p.clientY, t: e.timeStamp, dy: 0, on: false, no: false } : null; }, { passive: true });
op.addEventListener('touchmove', (e) => {
  if (!g || g.no || e.touches.length > 1) return; const p = e.touches[0]!, dx = p.clientX - g.x, dy = p.clientY - g.y;
  if (!g.on) { if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return; const sc = (e.target as Element).closest('[data-scroll]'); if (dy <= 0 || Math.abs(dx) > dy || (sc && sc.scrollTop > 0)) { g.no = true; return; } g.on = true; g.y = p.clientY; }
  e.preventDefault(); g.dy = Math.max(0, p.clientY - g.y); const b = $('.ov__body', op)!, k = Math.min(1, g.dy / 420);
  b.style.transform = `translate3d(${dx * 0.35}px, ${g.dy}px, 0) scale(${1 - k * 0.12})`; op.style.setProperty('--gone', String(k));
}, { passive: false });
const drop = (e: TouchEvent) => {
  const h = g; g = null; if (!h?.on) return; const b = $('.ov__body', op)!, fast = h.dy / Math.max(1, e.timeStamp - h.t) > 0.55 && h.dy > 40;
  if (e.type === 'touchend' && (h.dy > 120 || fast)) { leave(); return; }
  const was = b.style.transform; b.style.transform = ''; op.style.removeProperty('--gone'); if (fluid()) b.animate([{ transform: was }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.22,1,.36,1)' });
};
op.addEventListener('touchend', drop); op.addEventListener('touchcancel', drop);
/* closer: two fingers, or two presses; then the picture moves with the finger */
const zoomed = { img: null as HTMLElement | null, k: 1, x: 0, y: 0 };
const zoom = (img: HTMLElement | null, k: number, x = 0, y = 0, anim = true) => {
  if (zoomed.img && zoomed.img !== img) zoom(zoomed.img, 1); if (!img) return; k = Math.max(1, Math.min(4, k)); const b = img.getBoundingClientRect(), w = (b.width / zoomed.k) * (k - 1) / 2, h = (b.height / zoomed.k) * (k - 1) / 2;
  Object.assign(zoomed, k > 1.02 ? { img, k, x: Math.max(-w, Math.min(w, x)), y: Math.max(-h, Math.min(h, y)) } : { img: null, k: 1, x: 0, y: 0 });
  img.style.transition = anim && fluid() ? 'transform 260ms cubic-bezier(.22,1,.36,1)' : 'none'; img.style.transform = zoomed.k > 1 ? `translate(${zoomed.x}px, ${zoomed.y}px) scale(${zoomed.k})` : ''; img.classList.toggle('is-zoomed', zoomed.k > 1);
};
op.addEventListener('dblclick', (e) => { const i = (e.target as Element).closest<HTMLElement>('img.pic'); if (!i) return; const b = i.getBoundingClientRect(); if (zoomed.img === i) zoom(i, 1); else zoom(i, 2.4, (b.left + b.width / 2 - e.clientX) * 1.4, (b.top + b.height / 2 - e.clientY) * 1.4); });
const pts = new Map<number, PointerEvent>(); let p0: { d: number; k: number; x: number; y: number; cx: number; cy: number } | null = null;
const mid = () => { const a = [...pts.values()]; return { cx: a.reduce((s, p) => s + p.clientX, 0) / a.length, cy: a.reduce((s, p) => s + p.clientY, 0) / a.length, d: a.length > 1 ? Math.hypot(a[0]!.clientX - a[1]!.clientX, a[0]!.clientY - a[1]!.clientY) : 0 }; };
op.addEventListener('pointerdown', (e) => { const i = (e.target as Element).closest<HTMLElement>('img.pic'); if (!i) return; pts.set(e.pointerId, e); if (pts.size === 2 || zoomed.img === i) { p0 = { ...mid(), k: zoomed.k, x: zoomed.x, y: zoomed.y }; if (zoomed.img === i) i.setPointerCapture(e.pointerId); } });
op.addEventListener('pointermove', (e) => { if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, e); const i = (e.target as Element).closest<HTMLElement>('img.pic'); if (!p0 || !i) return; const m = mid(); zoom(i, p0.d && m.d ? (p0.k * m.d) / p0.d : p0.k, p0.x + m.cx - p0.cx, p0.y + m.cy - p0.cy, false); });
for (const ev of ['pointerup', 'pointercancel'] as const) addEventListener(ev, (e) => { pts.delete(e.pointerId); p0 = pts.size && zoomed.img ? { ...mid(), k: zoomed.k, x: zoomed.x, y: zoomed.y } : null; });

/* ----- C's showreel ----- */
function reelTo(i: number, anim = true): void {
  const p = list[i], st = $('[data-reel-stage]', stage); if (!p || !st) return; const dir = Math.sign(i - reel); reel = i; st.innerHTML = reelScene(p); dress(st); void roomFor(p);
  if (anim && fluid()) $('.c-st', st)!.animate([{ opacity: 0, transform: `translateX(${dir * 24}px)` }, { opacity: 1, transform: 'none' }], { duration: dur(240), easing: 'cubic-bezier(.22,1,.36,1)' });
  const b = $$('[data-reel-to]', stage); b.forEach((e, k) => e.setAttribute('aria-selected', String(k === i))); const t = $('[data-strip]', stage), e = b[i]; if (t && e) t.scrollTo({ left: e.offsetLeft - t.offsetLeft - t.clientWidth / 2 + e.offsetWidth / 2, behavior: anim ? glide() : 'instant' });
}
/* a finger on the showreel moves to the next piece, unless it is moving through pictures */
let rs: { x: number; y: number } | null = null;
stage.addEventListener('touchstart', (e) => { const t = e.target as Element; rs = t.closest('[data-reel-stage]') && !t.closest('[data-track], [data-wave], [data-vline]') ? { x: e.touches[0]!.clientX, y: e.touches[0]!.clientY } : null; }, { passive: true });
stage.addEventListener('touchmove', (e) => { if (!rs) return; const dx = e.touches[0]!.clientX - rs.x, dy = e.touches[0]!.clientY - rs.y, c = $('[data-reel-stage] .c-st', stage); if (Math.abs(dx) > Math.abs(dy) && c) c.style.transform = `translateX(${list[reel - Math.sign(dx)] ? dx * 0.6 : rubber(dx, 60)}px)`; }, { passive: true });
stage.addEventListener('touchend', (e) => { const r = rs; rs = null; if (!r) return; const dx = e.changedTouches[0]!.clientX - r.x, dy = e.changedTouches[0]!.clientY - r.y, c = $('[data-reel-stage] .c-st', stage); if (c) c.style.transform = ''; if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.4 && list[reel - Math.sign(dx)]) reelTo(reel - Math.sign(dx)); });

/* ----- arranging: the order is the maker's ----- */
function move(id: string, to: number): void {
  const ids = list.map((p) => p.id), k = ids.indexOf(id); to = Math.max(0, Math.min(ids.length - 1, to)); if (k < 0 || k === to) return; const was = new Map($$('[data-pid]', stage).map((e) => [e.dataset.pid, e.getBoundingClientRect()]));
  ids.splice(to, 0, ...ids.splice(k, 1)); order.splice(0, order.length, ...ids); reel = s.x === 'c' ? to : reel; const y = scrollY; draw(); scrollTo({ top: y, behavior: 'instant' });
  if (fluid()) $$('[data-pid]', stage).forEach((e) => { const a = was.get(e.dataset.pid), b = e.getBoundingClientRect(); if (a && (a.left !== b.left || a.top !== b.top)) e.animate([{ transform: `translate(${a.left - b.left}px, ${a.top - b.top}px)` }, { transform: 'none' }], { duration: dur(260), easing: 'cubic-bezier(.22,1,.36,1)' }); });
  $(`[data-pid="${id}"]`, stage)?.focus?.();
}
let held = '';
stage.addEventListener('dragstart', (e) => { const el = (e.target as Element).closest<HTMLElement>('[data-pid]'); if (!arranging || !el) return; held = el.dataset.pid!; e.dataTransfer!.effectAllowed = 'move'; e.dataTransfer!.setData('text/plain', held); });
stage.addEventListener('dragover', (e) => { if (held) e.preventDefault(); });
stage.addEventListener('drop', (e) => { const el = (e.target as Element).closest<HTMLElement>('[data-pid]'); if (!held || !el) return; e.preventDefault(); move(held, list.findIndex((p) => p.id === el.dataset.pid)); held = ''; });

/* ----- presses ----- */
function act(k: string, id: string, b: HTMLElement): void {
  const p = get(id)!; if (k === 'comment') { if (cur === id) { $$<HTMLInputElement>('.co__i', op).find((x) => x.offsetParent)?.focus(); } else open(id, { from: b, answer: true }); return; }
  if (k === 'share') { navigator.clipboard?.writeText(location.origin + location.pathname + addr(id, idx.get(id))).then(() => toast('Link copied'), () => toast('This post’s own address is in the bar')); return; }
  const set = k === 'like' ? liked : k === 'save' ? saved : again, now = !set.has(id); if (now) set.add(id); else set.delete(id);
  $$(`[data-act="${k}"][data-id="${id}"]`).forEach((e) => { mark(e); if (now) pop($('svg', e)); if (k === 'like') turn($('[data-n]', e), now); }); if (k === 'repost') toast(now ? 'Reposted. ' + p.by.name.split(' ')[0] + '’s name stays on it' : 'Repost taken back'); if (k === 'save') toast(now ? 'Saved' : 'Taken out of Saved');
}
document.addEventListener('click', (e) => {
  const t = e.target as Element, h = (c: string) => t.closest<HTMLElement>(c); let b: HTMLElement | null;
  if (arranging && (b = h('[data-draw] [data-pid]')) && !h('[data-way], [data-arrange]')) { if (!h('[data-reel-stage]')) { e.preventDefault(); e.stopPropagation(); const nx = (e as MouseEvent).clientX > b.getBoundingClientRect().left + b.offsetWidth / 2 ? 1 : -1; move(b.dataset.pid!, list.findIndex((p) => p.id === b!.dataset.pid) + nx); } return; }
  if ((b = h('[data-set]'))) { const [k, v] = b.dataset.set!.split(':'); scrolls[s.v + s.x] = scrollY; if (k === 'pr') s.pr = !s.pr; else if (k === 'mix') { s.mix = !s.mix; s.read = false; s.v = 'profile'; } else (s as Record<string, unknown>)[k!] = v; if (k === 't') theme(); if (k === 'n') { order.length = 0; reel = 0; } arranging = false; draw(); put(false, null); if (k === 'v') scrollTo({ top: scrolls[s.v + s.x] ?? 0, behavior: 'instant' }); h('details')?.removeAttribute('open'); return; }
  if ((b = h('[data-go]'))) { if (cur) { shut(); put(false, null); pushed = false; } if (s.v !== 'profile') { scrolls[s.v + s.x] = scrollY; s.v = 'profile'; draw(); put(true, null); scrollTo({ top: 0, behavior: 'instant' }); } return; }
  if ((b = h('[data-tab-f]'))) { s.tab = b.dataset.tabF!; $$('[data-tab-f]').forEach((x) => x.setAttribute('aria-selected', String(x === b))); draw(); return; }
  if ((b = h('[data-way]'))) { s.read = b.dataset.way === 'read'; arranging = false; draw(); put(false, null); return; }
  if (h('[data-arrange]')) { arranging = !arranging; draw(); if (arranging) toast(wide() ? 'Drag a piece, or press its left or right side' : 'Press a piece’s left or right side to move it'); return; }
  if (h('[data-ask]')) { toast('In Opus this opens a new post'); return; }
  if (h('[data-own]')) { $<HTMLInputElement>('[data-own-file]')!.click(); return; }
  if ((b = h('[data-close]'))) { leave(); return; }
  if ((b = h('[data-go-post]'))) { go(Number(b.dataset.goPost)); return; }
  if ((b = h('[data-step]'))) { const c = b.closest<HTMLElement>('[data-cr]')!; slideTo(c, (idx.get(c.dataset.cr!) ?? 0) + Number(b.dataset.step)); return; }
  if ((b = h('[data-seg]'))) { const box = b.closest('[data-pid], [data-op]')!, id = b.closest<HTMLElement>('[data-line]')!.dataset.line!; const c = $(`[data-cr="${id}"]`, box); if (c) slideTo(c, Number(b.dataset.seg)); return; }
  if ((b = h('[data-moment]'))) { const p = get(b.dataset.id!)!, m = Number(b.dataset.moment); if (p.sound) { if (on !== p.sound.id) play(p.sound.id); setTimeout(() => { W.opusPlayer.seek(m); paint(); }, 60); } else if (p.shots) { const c = $(`[data-cr="${p.id}"]`, op); if (c) slideTo(c, m); } else if (p.video) { const v = $<HTMLVideoElement>('video', op); if (v) v.currentTime = m * v.duration; } return; }
  if ((b = h('[data-vplay]'))) { const v = videoFor(b)!; if (v.paused) { W.opusPlayer.pause(); void v.play(); } else v.pause(); return; }
  if ((b = h('[data-play]'))) { const id = b.dataset.play!, r = sounds.get(on)?.p.release; play(b.hasAttribute('data-rel') && r?.tracks.some((x) => x.sound?.id === id) ? on : id); return; }
  if ((b = h('[data-name]'))) { toast(b.title); return; }
  if ((b = h('[data-alike]'))) { const on2 = b.getAttribute('aria-pressed') !== 'true', n = $('span', b)!; b.setAttribute('aria-pressed', String(on2)); n.textContent = String((Number(n.textContent) || 0) + (on2 ? 1 : -1) || ''); if (on2) pop($('svg', b)); return; }
  if ((b = h('[data-act]'))) { act(b.dataset.act!, b.dataset.id!, b); return; }
  if ((b = h('[data-more]'))) { toast('In Opus: Copy link, Mute, Block, Report'); return; }
  if ((b = h('[data-reel-to]'))) { reelTo(Number(b.dataset.reelTo)); return; }
  if ((b = h('[data-wave], [data-vline]'))) return;
  if ((b = h('[data-open]')) && !getSelection()?.toString()) { const i = b.dataset.pic; if (op.contains(b)) return; if (i) idx.set(b.dataset.open!, Number(i)); open(b.dataset.open!, { from: b }); }
});
document.addEventListener('input', (e) => { const i = (e.target as Element).closest<HTMLInputElement>('.co__i'); if (i) i.form!.querySelector<HTMLButtonElement>('.co__s')!.disabled = !i.value.trim(); });
document.addEventListener('submit', (e) => {
  const f = (e.target as Element).closest<HTMLFormElement>('[data-answer]'); if (!f) return; e.preventDefault(); const i = $<HTMLInputElement>('.co__i', f)!, text = i.value.trim(), p = get(f.dataset.answer!); if (!text || !p) return;
  const x = { by: ME, text, when: 'now', likes: 0 }; p.answers.push(x); i.value = ''; $<HTMLButtonElement>('.co__s', f)!.disabled = true; $$('[data-none]', op).forEach((n) => n.remove());
  $$(`[data-answers="${p.id}"]`).forEach((o) => { o.insertAdjacentHTML('beforeend', answerHtml(x, p, s.pr)); const l = o.lastElementChild!; if (fluid()) l.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'cubic-bezier(.22,1,.36,1)' }); if ((l as HTMLElement).offsetParent) l.scrollIntoView({ block: 'nearest', behavior: glide() }); }); $$(`[data-act="comment"][data-id="${p.id}"]`).forEach(mark);
});
addEventListener('keydown', (e) => {
  const t = e.target as HTMLElement; if (t.matches('input, textarea') && e.key !== 'Escape') return; if (e.metaKey || e.ctrlKey || e.altKey) return;
  const w = t.closest<HTMLElement>('[data-wave], [data-vline]'), by = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
  if (w && by) { e.preventDefault(); if (w.dataset.wave) { const st = W.opusPlayer.state(); if (on === w.dataset.wave && st.d) W.opusPlayer.seek((st.t + by * 5) / st.d); paint(); } else { const v = videoFor(w); if (v) v.currentTime += by; } return; }
  const c = t.closest<HTMLElement>('[data-track]')?.closest<HTMLElement>('[data-cr]');
  if (!cur) { if (c && by) { e.preventDefault(); slideTo(c, (idx.get(c.dataset.cr!) ?? 0) + by); } else if (by && t.closest('[data-strip]')) { e.preventDefault(); if (list[reel + by]) reelTo(reel + by); } else if (e.key === 'Enter' && t.closest('[data-strip]')) open(list[reel]!.id, { from: $('[data-reel-stage] [data-open]') }); return; }
  if (e.key === 'Escape') { e.preventDefault(); if (zoomed.img) zoom(zoomed.img, 1); else leave(); }
  else if (by) { e.preventDefault(); const cr = $('[data-cr]', op), i = idx.get(cur) ?? 0, n = cr ? $$('.cr__s', cr).length : 0; if (cr && i + by >= 0 && i + by < n) slideTo(cr, i + by); else go(by); }
  else if (e.key === ' ' && !t.matches('button, a')) { const b = $('[data-play], [data-vplay]', op); if (b) { e.preventDefault(); b.click(); } }
  else if (e.key === 'l') act('like', cur, t);
  else if (e.key === 'Tab') { const f = $$<HTMLElement>('button:not([hidden]):not([disabled]), a[href], input, [tabindex="0"]', op).filter((x) => x.offsetParent !== null), a = f[0], z = f[f.length - 1]; if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z?.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a?.focus(); } }
});
const theme = () => { const d = document.documentElement; d.dataset.theme = s.t; d.dataset.themePref = s.t; };
let w0 = wide(); addEventListener('resize', () => { if (wide() !== w0) { w0 = wide(); if (!cur) draw(); } });

/* His own two photographs, if he adds them: kept in this browser, shown in every direction. */
const KEY = 'lab.posts.eve';
const useOwn = (a: { src: string; w: number; h: number }[]) => { const p = findPost('eve')!; p.shots = a.map((x, i) => ({ ...x, alt: 'Your photo ' + (i + 1) })); idx.delete('eve'); };
try { const k = JSON.parse(localStorage.getItem(KEY) ?? 'null'); if (k) useOwn(k); } catch { /* none kept */ }
$<HTMLInputElement>('[data-own-file]')?.addEventListener('change', async (e) => {
  const fs = [...((e.target as HTMLInputElement).files ?? [])].slice(0, 4); if (!fs.length) return; const out = [];
  for (const f of fs) { const b = await createImageBitmap(f).catch(() => null); if (!b) continue; const k = Math.min(1, 1500 / Math.max(b.width, b.height)), c = document.createElement('canvas'); c.width = Math.round(b.width * k); c.height = Math.round(b.height * k); c.getContext('2d')!.drawImage(b, 0, 0, c.width, c.height); out.push({ src: c.toDataURL('image/jpeg', 0.84), w: c.width, h: c.height }); }
  if (!out.length) { toast('Those pictures couldn’t be read here'); return; } useOwn(out); try { localStorage.setItem(KEY, JSON.stringify(out)); } catch { /* shown for now only */ } draw(); toast('Your photographs are in, on this device only');
});

theme(); draw(); put(false, q.get('p'), Number(q.get('i')) || 0);
if (q.get('p')) { if (q.get('i')) idx.set(q.get('p')!, Number(q.get('i'))); open(q.get('p')!, { push: false, now: true }); }
document.documentElement.classList.add('posts-ready');
