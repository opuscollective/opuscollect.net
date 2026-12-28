/**
 * Explore's surface in the browser (markup: src/lib/explore-surface.ts, placing: explore-pack.js). It adds more as it is
 * reached, changes what is shown in place, opens a piece without leaving, and lets one press of play carry on to the
 * next sound. Search, playing, connecting and saving are src/scripts/explore.ts, on the same root.
 *
 * What the reader does here bends what comes next, in this page and for this visit only. It is not sent or kept.
 */
import { bandHtml, endHtml, editionHtml, measureHtml, networkHtml, openHtml, PER, type Ctx, type Round2 } from '@/lib/explore-surface';
import { byMaker, inCat, leanTo, weave, type Cat, type Lean, type Maker, type Piece } from '@/lib/explore-pieces';
import { arriveFrom, onScreen, spot } from '@/scripts/interact/object';

export interface Surface { x: Round2; pieces: Piece[]; people: Maker[]; ctx: Ctx }
interface Player { src: string; playing: boolean; t: number; d: number }
type W = Window & { __xpack?: (r?: ParentNode) => void; opusPlayer?: { state(): Player } };
const w = window as W;

export function mountSurface(root: HTMLElement, o: Surface): void {
  const off = new AbortController(), shell = { signal: off.signal }, opening = root.querySelector<HTMLElement>('[data-xopening]')!, top = root.querySelector<HTMLElement>('[data-xtop]')!, box = root.querySelector<HTMLDialogElement>('[data-xpiece]')!, card = box.querySelector<HTMLElement>('[data-xpiece-b]')!;
  addEventListener('opus:going', () => { off.abort(); more.disconnect(); wide.disconnect(); }, { once: true });
  const id = new Map(o.pieces.map((p) => [p.id, p])), { bare } = byMaker(o.pieces, o.people);
  let cat: Cat = 'all', lean: Lean = {}, since = '', left: Piece[] = [], shown: Piece[] = [], turn = 0;

  // ---------- the surface: a measure at a time, for as long as there is something ----------
  const flow = () => opening.querySelector<HTMLElement>('[data-flow]'), order = (l: Piece[]) => weave(l, o.ctx.me, o.ctx.t, lean, shown.slice(-7));
  const more = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) grow(); }, { rootMargin: '900px' });
  const end = () => { more.disconnect(); const f = flow(), s = document.createElement('div'); s.dataset.edge = ''; if (!f) return; if (left.length) { f.append(s); more.observe(s); } else f.insertAdjacentHTML('beforeend', endHtml(cat === 'all')); };
  function grow() {
    const f = flow(); if (!f || !left.length) return;
    f.querySelector('[data-edge]')?.remove();
    // A last handful is not left to stand alone under a full measure.
    const next = order(left), take = next.length <= PER + 5 ? next : next.slice(0, PER), t = document.createElement('template');
    left = left.filter((p) => !take.includes(p));
    t.innerHTML = (since ? `<p class="xs-since">${since}</p>` : '') + measureHtml(take, turn) + (cat === 'all' && o.x === 'd' ? bandHtml(turn, o.people, bare, o.ctx) : '');
    since = ''; shown.push(...take); turn++; const m = t.content.querySelector('[data-measure]')!; f.append(t.content); w.__xpack?.(m.parentElement!); end();
  }
  const start = (l: Piece[], drawn: number) => { const all = weave(l, o.ctx.me, o.ctx.t); shown = all.slice(0, drawn); left = all.slice(drawn); turn = drawn ? 1 : 0; end(); };
  let was = innerWidth; const wide = new ResizeObserver(() => { if (opening.clientWidth && opening.clientWidth !== was) { was = opening.clientWidth; w.__xpack?.(opening); } }); wide.observe(opening);
  void document.fonts?.ready.then(() => { if (root.isConnected) w.__xpack?.(opening); });

  // ---------- the bar ----------
  const kept = new Map<Cat, { nodes: Node[]; y: number; left: Piece[]; shown: Piece[]; turn: number }>(), bar = root.querySelector<HTMLElement>('[data-xbar]'), menu = root.querySelector<HTMLElement>('[data-moremenu]'), moreBtn = root.querySelector<HTMLElement>('[data-more]');
  const list = (c: Cat) => o.pieces.filter((p) => inCat(p, c));
  function show(c: Cat) {
    if (c === cat) { scrollTo({ top: 0, behavior: document.documentElement.dataset.motion === 'fluid' ? 'smooth' : 'instant' }); return; }
    kept.set(cat, { nodes: [...opening.childNodes], y: scrollY, left, shown, turn }); more.disconnect(); cat = c;
    bar!.querySelectorAll('[data-cat]').forEach((b) => b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.cat === c)));
    const k = kept.get(c); opening.style.animation = 'none'; void opening.offsetWidth; opening.style.animation = '';
    if (k) { opening.replaceChildren(...k.nodes); ({ left, shown, turn } = k); w.__xpack?.(opening); end2(); scrollTo({ top: k.y, behavior: 'instant' }); return; }
    if (c === 'people') { opening.innerHTML = networkHtml(weave(o.pieces, o.ctx.me, o.ctx.t, lean), o.people, o.ctx); left = []; } else { opening.innerHTML = '<div data-flow></div>'; shown = []; left = list(c); turn = 0; grow(); }
    scrollTo({ top: 0, behavior: 'instant' });
  }
  const end2 = () => { const e = opening.querySelector('[data-edge]'); if (e) more.observe(e); };
  const shut = () => { if (menu) menu.hidden = true; moreBtn?.setAttribute('aria-expanded', 'false'); };
  document.addEventListener('pointerdown', (e) => { if (menu && !menu.hidden && !(e.target as Element).closest('[data-xbar]')) shut(); }, shell);
  root.addEventListener('keydown', (e) => { if (e.key === 'Escape' && menu && !menu.hidden) { shut(); moreBtn?.focus(); } });
  // On a phone the field steps aside while going down and is back with the first pull up; the categories stay.
  let y = scrollY, gone = 0; addEventListener('scroll', () => { const n = Math.max(0, scrollY), d = n - y; y = n; if (Math.sign(d) !== Math.sign(gone)) gone = 0; gone += d; if (n < 80 || gone < -24) top.removeAttribute('data-down'); else if (gone > 24 && !top.contains(document.activeElement)) top.dataset.down = ''; }, { passive: true, ...shell });

  // ---------- a piece, opened over the page ----------
  const trail: string[] = []; let from: HTMLElement | null = null;
  const draw = (p: Piece) => { card.innerHTML = openHtml(p, o.pieces, o.ctx); box.querySelector<HTMLElement>('[data-back]')!.hidden = trail.length < 2; card.scrollTop = 0; dispatchEvent(new CustomEvent('opus:player')); };
  function openPiece(p: Piece, b: HTMLElement) {
    const at = b.querySelector<HTMLElement>('.xs-p') ?? b.closest('li')?.querySelector<HTMLElement>('.xs-snd'), s = at ? spot(at) : null, first = !box.open;
    if (first) { trail.length = 0; from = b; } trail.push(p.id); draw(p); if (first) box.showModal();
    lean = leanTo(lean, p, 0.5);
    const hero = card.querySelector<HTMLElement>('.xv-shots .xs-p, .xv-snd'); if (hero && s && onScreen(s) && innerWidth > 640) arriveFrom(hero, s, 320);
    else if (!first) card.animate([{ opacity: 0 }, { opacity: 1 }], { duration: document.documentElement.dataset.motion === 'fluid' ? 180 : 0 });
  }
  box.querySelector('[data-back]')!.addEventListener('click', () => { trail.pop(); const p = id.get(trail.at(-1) ?? ''); if (p) draw(p); });
  box.addEventListener('close', () => { from?.focus({ preventScroll: true }); from = null; });

  root.addEventListener('click', (e) => {
    const t = e.target as HTMLElement, at = (s: string) => t.closest<HTMLElement>(s); let b: HTMLElement | null;
    if ((b = at('[data-cat]'))) { shut(); show(b.dataset.cat as Cat); return; }
    if (at('[data-more]')) { const on = menu!.hidden; menu!.hidden = !on; if (on) { const b = bar!.getBoundingClientRect(), r = moreBtn!.getBoundingClientRect(); menu!.style.left = Math.max(0, Math.min(r.left - b.left, b.width - menu!.offsetWidth)) + 'px'; } moreBtn!.setAttribute('aria-expanded', String(on)); return; }
    if (at('[data-moremenu] [data-xtype]')) { shut(); return; }
    if ((b = at('[data-role]')) && b.tagName === 'BUTTON') { const r = b.dataset.role!; b.parentElement!.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); opening.querySelectorAll<HTMLElement>('.xn > li').forEach((li) => { li.hidden = !!r && li.dataset.role !== r; }); scrollTo({ top: 0, behavior: 'instant' }); return; }
    if ((b = at('[data-open]'))) { const p = id.get(b.dataset.open!); if (p) openPiece(p, b); return; }
    // Meeting somebody through a piece is the strongest thing a reader can say here.
    if ((b = at('[data-xfollow],[data-xconnect]'))) { const p = o.pieces.find((x) => x.by.handle === (b!.dataset.xfollow ?? b!.dataset.xconnect)); if (p) lean = leanTo(lean, p, 1); }
  });

  // ---------- one press, and it carries on ----------
  let on = '', near = false;
  addEventListener('opus:player', () => {
    const s = w.opusPlayer?.state(); if (!s) return;
    if (s.playing && s.src !== on) { on = s.src; const p = o.pieces.find((x) => x.sound?.src === s.src); if (p) { lean = leanTo(lean, p, 1); if (cat === 'all') since = 'Because you played ' + p.title.replace(/[&<>"]/g, (c) => '&#' + c.charCodeAt(0) + ';'); } }
    if (s.playing) { near = s.d > 0 && s.d - s.t < 1; return; }
    if (!near || s.src !== on || s.d - s.t > 0.4) return; near = false;
    // What plays next is what stands next; a hidden one, or one inside an opened piece, is not part of the page's order.
    const all = [...opening.querySelectorAll<HTMLElement>('[data-xtrack]')].filter((x) => x.offsetParent && !x.dataset.xtrack!.startsWith('work:')), i = all.findIndex((x) => x.dataset.xtrack === s.src), n = i >= 0 && !box.open && all[i + 1];
    if (n) n.querySelector<HTMLElement>('[data-xp]')?.click();
  }, shell);

  if (o.x === 'd') start(o.pieces, opening.querySelectorAll('[data-measure] > li').length);
  else if (o.x === 'f') { const first = weave(o.pieces, o.ctx.me, o.ctx.t), { used } = editionHtml(first, o.people, o.ctx); shown = first.filter((p) => used.has(p.id)); left = first.filter((p) => !used.has(p.id)); turn = 1; end(); }
}
