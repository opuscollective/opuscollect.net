/**
 * Explore's third round in the browser (markup: src/lib/explore-3.ts, placing: explore-3-pack.js). Search, playing,
 * connecting and following are src/scripts/explore.ts on the same root.
 *   g  a press opens the piece at full size, and going down goes deeper into what was opened
 *   h  a press puts the piece in the column beside the stream; without a column, in a sheet
 *   i  a press opens the page where the piece stands; the light of the room follows what is on it
 * In all three a sound plays where it is, carries on to the next one, and what the reader did stays in this page only.
 */
import { aboutHtml, after, asideHtml, latticeHtml, pageHtml, streamHtml, type Piece3, type Round3, type Tab, type World3 } from '@/lib/explore-3';
import { leanTo, weave, type Cat, type Lean } from '@/lib/explore-pieces';

interface Player { src: string; playing: boolean; t: number; d: number }
type W = Window & { __xpack3?: (r?: ParentNode) => void; opusPlayer?: { state(): Player }; opusToast?: (t: string) => void };
const w = window as W, moving = () => document.documentElement.dataset.motion === 'fluid';

export function mountThird(root: HTMLElement, x: Round3, world: World3): void {
  const off = new AbortController(), shell = { signal: off.signal }; addEventListener('opus:going', () => { off.abort(); wide.disconnect(); lit?.disconnect(); }, { once: true });
  const opening = root.querySelector<HTMLElement>('[data-xopening]')!, bar = root.querySelector<HTMLElement>('[data-x3bar]'), sheet = root.querySelector<HTMLDialogElement>('[data-xpiece]')!, sheetB = sheet.querySelector<HTMLElement>('[data-xpiece-b]')!, view = root.querySelector<HTMLDialogElement>('[data-gview]'), aside = root.querySelector<HTMLElement>('[data-xaside]');
  const id = new Map(world.pieces.map((p) => [p.id, p])), pieceOf = (e: Element | null) => id.get((e?.closest<HTMLElement>('[data-piece]'))?.dataset.piece ?? '');
  let lean: Lean = {}, k = bar?.querySelector<HTMLElement>('[data-k]')?.dataset.k ?? '';
  const order = () => weave(world.pieces, world.me, world.t, lean) as Piece3[], repaint = () => dispatchEvent(new CustomEvent('opus:player'));
  let was = 0; const wide = new ResizeObserver(() => { if (opening.clientWidth && opening.clientWidth !== was) { was = opening.clientWidth; w.__xpack3?.(root); } }); wide.observe(opening);

  // ---------- the bar: a row of words on a desk, the word that is on for a phone ----------
  const kept = new Map<string, { nodes: Node[]; y: number }>(), body = () => opening.querySelector<HTMLElement>('[data-xbody]') ?? opening;
  function show(to: string) {
    bar!.toggleAttribute('data-open', false); if (to === k) { scrollTo({ top: 0, behavior: moving() ? 'smooth' : 'instant' }); return; }
    const b = body(); kept.set(k, { nodes: [...b.childNodes], y: scrollY }); k = to; bar!.querySelectorAll<HTMLElement>('[data-k]').forEach((e) => e.setAttribute('aria-pressed', String(e.dataset.k === to)));
    const had = kept.get(to); if (had) b.replaceChildren(...had.nodes); else b.innerHTML = x === 'h' ? streamHtml(world, to as Tab) : latticeHtml(world, to as Cat, order());
    w.__xpack3?.(b); repaint(); scrollTo({ top: had?.y ?? 0, behavior: 'instant' }); if (moving()) b.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180 });
  }
  document.addEventListener('pointerdown', (e) => { if (!(e.target as Element).closest('[data-x3bar]')) bar?.removeAttribute('data-open'); }, shell);

  // ---------- g: at full size, and down ----------
  const run = view?.querySelector<HTMLElement>('[data-grun]'); let shown: Piece3[] = [], drawn = 0;
  const pour = () => { if (!run || drawn >= shown.length) return; run.insertAdjacentHTML('beforeend', shown.slice(drawn, drawn + 6).map(pageHtml).join('')); drawn += 6; repaint(); };
  const step = (by: number) => { const l = [...run!.children] as HTMLElement[], i = l.findIndex((s) => s.offsetTop > run!.scrollTop - run!.clientHeight / 2); l[Math.max(0, i + by)]?.scrollIntoView({ behavior: moving() ? 'smooth' : 'instant' }); };
  if (view && run) {
    run.addEventListener('scroll', () => { if (run.scrollTop + run.clientHeight * 3 > run.scrollHeight) pour(); }, { passive: true });
    view.addEventListener('keydown', (e) => { const by = { ArrowDown: 1, ArrowUp: -1, j: 1, k: -1 }[e.key]; if (by && !(e.target as Element).closest('[data-xseek]')) { e.preventDefault(); step(by); } });
    view.addEventListener('click', (e) => { const b = (e.target as Element).closest<HTMLElement>('[data-step]'); if (b) step(Number(b.dataset.step)); });
    // The next thing with a sound carries the music on, once the reader is listening.
    let at = ''; new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { const p = pieceOf(e.target); if (!p || p.id === at) continue; at = p.id; if (p.sound && w.opusPlayer?.state().playing && w.opusPlayer.state().src !== p.sound.src) (e.target as HTMLElement).querySelector<HTMLElement>('[data-xp]')?.click(); } }, { root: run, threshold: 0.7 });
  }
  const openView = (p: Piece3) => { shown = after(p, order()); drawn = 0; run!.replaceChildren(); pour(); view!.showModal(); run!.scrollTop = 0; };

  // ---------- h: beside the stream ----------
  const closeAside = () => { if (!aside) return; aside.innerHTML = asideHtml(world); aside.scrollTop = 0; root.querySelectorAll('[data-on]').forEach((e) => e.removeAttribute('data-on')); };
  const beside = (p: Piece3) => { aside!.innerHTML = '<button class="x-ic ha-x" type="button" data-asidex aria-label="Close"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M6.500 6.500l11 11M17.500 6.500l-11 11"/></svg></button>' + aboutHtml(p, world); aside!.scrollTop = 0; repaint(); if (moving()) aside!.firstElementChild!.nextElementSibling!.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 210, easing: 'cubic-bezier(.2,.75,.25,1)' }); };
  const openSheet = (p: Piece3) => { sheetB.innerHTML = aboutHtml(p, world); sheetB.scrollTop = 0; repaint(); if (!sheet.open) sheet.showModal(); };

  // ---------- i: the page opens where the piece stands ----------
  let fold: HTMLElement | null = null, from: HTMLElement | null = null;
  function shut(back = false) { if (!fold) return; const f = fold, r = from; fold = null; const top = r?.getBoundingClientRect().top ?? 0; f.remove(); root.querySelectorAll('[data-on]').forEach((e) => e.removeAttribute('data-on')); if (r) { const now = r.getBoundingClientRect().top; scrollBy({ top: now - (top < 60 ? innerHeight * 0.2 : top), behavior: 'instant' }); r.focus({ preventScroll: true }); } if (!back && (history.state as { fold?: boolean } | null)?.fold) history.back(); }
  function unfold(p: Piece3, b: HTMLElement) {
    // Pressed inside an opened piece: that one gives its place to the next.
    const inside = !!fold?.contains(b), row = inside ? fold! : b.closest<HTMLElement>('.ir')!; const f = document.createElement('section'); f.className = 'io'; f.setAttribute('aria-label', p.title || 'Opened'); f.innerHTML = '<div class="io__in"><button class="x-ic io__x" type="button" data-foldx aria-label="Close"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M6.500 6.500l11 11M17.500 6.500l-11 11"/></svg></button>' + aboutHtml(p, world) + '</div>';
    if (!inside) { const above = fold && fold.compareDocumentPosition(row) & 4 ? fold.offsetHeight : 0; if (fold) { fold.remove(); scrollBy({ top: -above, behavior: 'instant' }); } from = b; if (!(history.state as { fold?: boolean } | null)?.fold) history.pushState({ ...(history.state ?? {}), fold: true }, ''); }
    root.querySelectorAll('[data-on]').forEach((e) => e.removeAttribute('data-on')); root.querySelector(`.ir [data-piece="${CSS.escape(p.id)}"], .ir[data-piece="${CSS.escape(p.id)}"]`)?.setAttribute('data-on', '');
    if (inside) fold!.replaceWith(f); else row.after(f); fold = f; repaint(); glow(p.tone);
    if (moving() && !inside) { const h = f.offsetHeight; f.style.overflow = 'clip'; f.animate([{ height: Math.min(120, h) + 'px', opacity: 0 }, { height: h + 'px', opacity: 1 }], { duration: 320, easing: 'cubic-bezier(.2,.75,.25,1)' }).finished.catch(() => undefined).then(() => { f.style.overflow = ''; }); }
    const y = scrollY + (inside ? f : f).getBoundingClientRect().top - (innerWidth < 961 ? 118 : 84); scrollTo({ top: y, behavior: moving() ? 'smooth' : 'instant' });
  }
  if (x === 'i') addEventListener('popstate', () => { if (fold && !(history.state as { fold?: boolean } | null)?.fold) shut(true); }, shell);

  // The light of the room: the colour of the largest thing on the page, one step behind it, and louder with the music.
  const light = root.querySelector<HTMLElement>('[data-x3light]'); let front = 0, tone = '';
  const glow = (c?: string) => { if (!light || !c || c === tone) return; tone = c; const [a, b] = [...light.children] as HTMLElement[]; front ^= 1; (front ? a! : b!).style.setProperty('--c', c); (front ? a! : b!).style.opacity = '1'; (front ? b! : a!).style.opacity = '0'; };
  const lit = light ? new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting && !fold) glow([...e.target.querySelectorAll<HTMLElement>('[data-tone]')].sort((a, b) => b.offsetWidth - a.offsetWidth)[0]?.dataset.tone); }, { rootMargin: '-45% 0px -45% 0px' }) : null;
  if (lit) { root.querySelectorAll('.ir--pics').forEach((r) => lit.observe(r)); glow(root.querySelector<HTMLElement>('.ir--pics [data-tone]')?.dataset.tone); }

  // ---------- presses ----------
  root.addEventListener('click', (e) => {
    const t = e.target as HTMLElement, at = (s: string) => t.closest<HTMLElement>(s); let b: HTMLElement | null;
    if ((b = at('[data-x3bar] [data-k]'))) { if (getComputedStyle(bar!).getPropertyValue('--fold').trim() === '1' && !bar!.hasAttribute('data-open')) { bar!.setAttribute('data-open', ''); return; } show(b.dataset.k!); return; }
    if (at('[data-asidex]')) { closeAside(); return; } if (at('[data-foldx]')) { shut(); return; }
    if ((b = at('[data-do]'))) { const reply = b.dataset.do === 'reply'; w.opusToast?.(reply ? 'In Opus this opens your answer to ' + b.dataset.to : 'In Opus this tells ' + b.dataset.to + ' you’re in'); return; }
    if ((b = at('[data-xconnect],[data-xfollow]'))) { const p = world.pieces.find((q) => q.by.handle === (b!.dataset.xconnect ?? b!.dataset.xfollow)); if (p) lean = leanTo(lean, p, 1); return; }
    if ((b = at('[data-open]'))) {
      const p = id.get(b.dataset.open!); if (!p) return; lean = leanTo(lean, p, 0.5);
      if (x === 'g') openView(p); else if (x === 'i') unfold(p, b); else if (aside && getComputedStyle(aside).display !== 'none') { beside(p); root.querySelectorAll('[data-on]').forEach((el) => el.removeAttribute('data-on')); b.closest('[data-piece]')?.setAttribute('data-on', ''); } else openSheet(p);
    }
  });
  root.addEventListener('keydown', (e) => { if (e.key !== 'Escape') return; if (bar?.hasAttribute('data-open')) bar.removeAttribute('data-open'); else if (fold) shut(); else if (aside?.querySelector('[data-asidex]')) closeAside(); });

  // ---------- one press, and it carries on ----------
  let on = '', near = false;
  addEventListener('opus:player', () => {
    const s = w.opusPlayer?.state(); if (!s) return; root.toggleAttribute('data-sounding', s.playing);
    const p = s.src ? world.pieces.find((q) => q.sound?.src === s.src) : undefined;
    if (s.playing && s.src !== on) { on = s.src; if (p) { lean = leanTo(lean, p, 1); if (x === 'h' && aside && getComputedStyle(aside).display !== 'none' && !aside.querySelector('[data-asidex]')) beside(p); } }
    if (light && p?.sound?.peaks?.length && s.d) light.style.setProperty('--loud', String((p.sound.peaks[Math.floor((s.t / s.d) * (p.sound.peaks.length - 1))] ?? 0) / 100));
    if (s.playing) { near = s.d > 0 && s.d - s.t < 1; return; }
    if (!near || s.src !== on || s.d - s.t > 0.4) return; near = false; if (view?.open || sheet.open) return;
    const all = [...body().querySelectorAll<HTMLElement>('[data-xtrack]')].filter((e) => e.offsetParent && !e.closest('.io') && !e.dataset.xtrack!.startsWith('work:')), i = all.findIndex((e) => e.dataset.xtrack === s.src), n = i >= 0 ? all.slice(i + 1).find((e) => e.dataset.xtrack !== s.src) : undefined; n?.querySelector<HTMLElement>('[data-xp]')?.click();
  }, shell);
}
