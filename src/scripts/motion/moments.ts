/**
 * The completion experiences. Each one animates the thing that was completed, where it is, using the Line.
 *
 * How they are built, so they are safe to use on real pages:
 *  - The finished state is plain CSS on `data-state`. A moment sets the state first, then plays INTO it, so stopping
 *    at any frame (a tap, a navigation, Reduced or Off) leaves the screen correct.
 *  - Call a moment only from the success branch of the request. Nothing here waits for a tap or holds one back.
 *  - Under Reduced the finished state fades in; under Off it is simply there. The words are read out either way.
 *
 * Hooks are `data-mo` attributes inside the root element; the markup in src/pages/lab/motion.astro is the reference.
 */
import { importSummary, type ImportResult, type Level } from '@/lib/motion-language';
import { anim, EASE, fadeIn, haptic, mode, say, settle, Timeline } from './core';
import { Line, shape } from './line';

const q = <T extends HTMLElement = HTMLElement>(root: Element, name: string) => root.querySelector<T>('[data-mo="' + name + '"]');
const qa = (root: Element, name: string) => [...root.querySelectorAll<HTMLElement>('[data-mo="' + name + '"]')];
const text = (el: Element | null, s: string) => { if (el) el.textContent = s; };

// ---- 1. Catalogue imported: the real artwork leaves the source and lands in the discography, one by one.
export function catalogue(root: HTMLElement) {
  const tl = new Timeline(), line = new Line(q(root, 'line')!), items = qa(root, 'it');
  const flat = () => shape.flat(1, line.fit().w - 1, line.h / 2);
  function reset(): void {
    tl.clear(root); line.clear();
    root.dataset.state = 'idle';
    items.forEach((it) => { it.removeAttribute('data-in'); it.style.zIndex = ''; });
    text(q(root, 'say'), ''); text(q(root, 'sub'), ''); text(q(root, 'count'), '');
  }
  function play(result: ImportResult, level: Level): void {
    reset();
    const sum = importSummary(result), added = Math.min(items.length, result.added), full = mode() === 'full';
    const pile = q(root, 'pile')!.getBoundingClientRect();
    const finish = () => {
      root.dataset.state = sum.tone;
      text(q(root, 'count'), String(added));
      text(q(root, 'say'), level === 'milestone' && sum.celebrate ? 'Your discography is on Opus.' : sum.text);
      text(q(root, 'sub'), level === 'milestone' && sum.celebrate ? sum.text : sum.detail);
      say(sum.detail ? sum.text + '. ' + sum.detail : sum.text);
      anim(q(root, 'words'), [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], 420);
      if (!sum.celebrate) { haptic('tick'); return; } // a partial import is stated, not celebrated
      // The Line that measured the import gathers into the check.
      line.flag('track', false);
      void line.to(() => shape.check(13, line.fit().h / 2, Math.min(24, line.h * 0.8)), { ms: 720, a: 0, b: 1 }).then(() => line.sheen(700));
      haptic('success');
      if (level === 'milestone') items.forEach((it, i) => anim(it.querySelector('.sc-sheen i'), [{ transform: 'translateX(-130%)', opacity: 1 }, { transform: 'translateX(130%)', opacity: 1 }], 900, { delay: 500 + i * 70, ease: EASE.inOut }));
    };
    line.set(flat, 0, 0).flag('track', true);
    root.dataset.state = 'working';
    if (!full) {
      items.slice(0, added).forEach((it) => it.setAttribute('data-in', ''));
      line.set(flat, 0, sum.progress).flag('track', sum.tone !== 'done');
      finish(); fadeIn(root);
      return;
    }
    const step = 115;
    items.slice(0, added).forEach((it, i) => {
      const art = it.querySelector<HTMLElement>('.sc-cat__art')!, r = art.getBoundingClientRect();
      const dx = pile.left + pile.width / 2 - (r.left + r.width / 2), dy = pile.top + pile.height / 2 - (r.top + r.height / 2), s = pile.width / r.width;
      tl.at(i * step, () => {
        it.setAttribute('data-in', ''); it.style.zIndex = String(20 - i);
        anim(art, [{ transform: 'translate(' + dx + 'px,' + dy + 'px) scale(' + s + ') rotate(' + (i % 2 ? 5 : -6) + 'deg)', opacity: 0 }, { opacity: 1, offset: 0.12 }, { transform: 'none', opacity: 1 }], 680, { ease: settle(0.22) });
        anim(it.querySelector('figcaption'), [{ opacity: 0 }, { opacity: 1 }], 300, { delay: 380 });
      });
      tl.at(i * step + 330, () => void line.to(null, { ms: 300, b: (i + 1) / result.found }));
    });
    tl.at(Math.max(0, added - 1) * step + 720, finish);
  }
  return { play, reset };
}

// ---- 2. Profile completed: the ring around the portrait closes, light goes round once, the page is live.
export function profile(root: HTMLElement) {
  const tl = new Timeline();
  function reset(): void { tl.clear(root); root.dataset.state = 'idle'; }
  function play(): void {
    reset();
    root.dataset.state = 'live';
    say('Your page is live.');
    if (mode() !== 'full') { haptic('success'); fadeIn(root); return; }
    const ring = root.querySelector('.sc-pro__ring .pr'), hi = root.querySelector('.sc-pro__ring .hi');
    anim(ring, [{ strokeDasharray: '0.8 2', strokeWidth: 2.4 }, { strokeDasharray: '1 2', strokeWidth: 2.4, offset: 0.55 }, { strokeDasharray: '1 2', strokeWidth: 2.4, offset: 0.85 }, { strokeDasharray: '1 2' }], 1500, { ease: EASE.inOut });
    anim(root.querySelector('.sc-pro__ring .tr'), [{ opacity: 1 }, { opacity: 1, offset: 0.5 }, { opacity: 0 }], 1200);
    anim(hi, [{ strokeDasharray: '0.14 3', strokeDashoffset: 0.14, opacity: 0 }, { opacity: 1, offset: 0.15 }, { opacity: 1, offset: 0.8 }, { strokeDasharray: '0.14 3', strokeDashoffset: -1, opacity: 0 }], 1000, { delay: 760, ease: EASE.inOut });
    anim(q(root, 'pic'), [{ transform: 'scale(1)' }, { transform: 'scale(1.045)', offset: 0.35 }, { transform: 'scale(1)' }], 700, { delay: 780, ease: 'ease-out' });
    anim(root.querySelector('.sc-pro__glow'), [{ opacity: 0 }, { opacity: 0.85, offset: 0.4 }, {}], 1800, { delay: 700, ease: 'ease-out' });
    anim(q(root, 'steps'), [{ opacity: 1 }, { opacity: 0 }], 260, { hold: true });
    anim(q(root, 'live'), [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], 520, { delay: 980 });
    anim(q(root, 'acts'), [{ opacity: 0 }, { opacity: 1 }], 400, { delay: 1350 });
    tl.at(800, () => haptic('success'));
  }
  return { play, reset };
}

// ---- 3. Connection: a request reaches half way and waits. Accepted, the Line arrives and brings the two together.
export function connection(root: HTMLElement) {
  const tl = new Timeline(), stage = q(root, 'stage')!, line = new Line(stage), a = q(root, 'a')!, b = q(root, 'b')!;
  const pa = () => a.querySelector('img')!, pb = () => b.querySelector('img')!;
  const ends = () => { line.fit(); const A = line.centre(pa()), B = line.centre(pb()); return { x1: A.x + A.r + 8, x2: B.x - B.r - 8, y: A.y, A, B }; };
  const flat = () => { const e = ends(); return shape.flat(e.x1, e.x2, e.y); };
  const arc = () => { const e = ends(); return shape.arc(e.x1, e.y, e.x2, e.y, Math.min(16, (e.x2 - e.x1) * 0.09)); };
  let state: 'idle' | 'requested' | 'connected' = 'idle';
  const set = (s: typeof state) => { state = s; root.dataset.state = s; };
  const measure = () => { const r = stage.getBoundingClientRect(), ra = pa().getBoundingClientRect(), rb = pb().getBoundingClientRect(); root.style.setProperty('--pull', Math.max(0, (rb.left - ra.right + 16) / 2) + 'px'); return r; };
  function reset(): void { tl.clear(root); line.clear(); set('idle'); text(q(root, 'say'), ''); }
  /** Routine: quiet, in place, no celebration. The other person has not answered. */
  function request(): void {
    if (state !== 'idle') reset();
    set('requested');
    text(q(root, 'say'), 'Requested'); say('Request sent.');
    line.set(flat, 0, 0).flag('track', true).flag('open', true);
    void line.to(null, { ms: 420, b: 0.46 });
    anim(q(root, 'dot'), [{ opacity: 0, transform: 'translate(-50%, -50%) scale(0.2)' }, { opacity: 1, transform: 'translate(-50%, -50%) scale(1)' }], 300, { delay: 300, ease: settle() });
    haptic('tick');
    if (mode() === 'reduced') fadeIn(stage);
  }
  /** Mutual: confirmed by the server that both sides accepted. */
  function accept(name: string): void {
    if (state === 'connected') reset();
    const from = state;
    tl.clear(root);
    text(q(root, 'say'), '');
    const done = () => { text(q(root, 'say'), 'Connected with ' + name); say('Connected with ' + name + '.'); };
    if (mode() !== 'full') { measure(); line.clear(); set('connected'); done(); haptic('success'); fadeIn(root); return; }
    if (from === 'idle') line.set(flat, 0, 0);
    line.flag('track', false).flag('open', false);
    void line.to(arc, { ms: 640, b: 1 }).then(() => line.sheen(620));
    anim(q(root, 'dot'), [{ opacity: 1 }, { opacity: 0 }], 200, { hold: true });
    tl.at(1180, () => {
      measure();
      void line.to(null, { ms: 300, a: 0.5, b: 0.5 }); // the Line draws in, and they follow it
      set('connected');
      const pull = root.style.getPropertyValue('--pull');
      anim(a, [{ transform: 'translateX(0)' }, { transform: 'translateX(' + pull + ')' }], 760, { ease: settle(0.28) });
      anim(b, [{ transform: 'translateX(0)' }, { transform: 'translateX(-' + pull + ')' }], 760, { ease: settle(0.28) });
      qa(root, 'city').forEach((c) => anim(c, [{ opacity: 1 }, { opacity: 0 }], 200));
    });
    tl.at(1560, () => haptic('success'));
    tl.at(1700, () => {
      done();
      anim(q(root, 'say'), [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], 420);
      anim(q(root, 'acts'), [{ opacity: 0 }, { opacity: 1 }], 400, { delay: 200 });
      // What is left of the Line: a short stroke under the two of them.
      const under = () => { line.fit(); const A = line.centre(pa()), B = line.centre(pb()), cx = (A.x + B.x) / 2; return shape.flat(cx - 20, cx + 20, A.y + A.r + 12); };
      line.set(under, 0.5, 0.5);
      void line.to(null, { ms: 420, a: 0, b: 1 }).then(() => line.sheen(600));
    });
  }
  addEventListener('resize', () => { if (state === 'connected') measure(); });
  return { request, accept, reset, state: () => state };
}

// ---- 4. Demo published: the flat line it was as a draft opens into its measured waveform.
export function demo(root: HTMLElement) {
  const tl = new Timeline();
  function reset(): void { tl.clear(root); root.dataset.state = 'draft'; }
  function play(): void {
    reset();
    root.dataset.state = 'public';
    say('Demo published. Public.');
    if (mode() !== 'full') { haptic('success'); fadeIn(root); return; }
    const bars = [...q(root, 'wave')!.querySelectorAll<HTMLElement>('i')], n = bars.length;
    anim(root.querySelector('.sc-demo__flat'), [{ opacity: 1 }, { opacity: 1, offset: 0.4 }, { opacity: 0 }], n * 9 + 300, { ease: 'linear' });
    bars.forEach((el, i) => {
      anim(el, [{ transform: 'scaleY(0.03)', opacity: 0.4 }, { opacity: 1, offset: 0.3 }, {}], 560, { delay: i * 9, ease: settle(0.4) });
      anim(el, [{ opacity: 1 }, { opacity: 0.3, offset: 0.5 }, { opacity: 1 }], 380, { delay: n * 9 + 560 + i * 7, ease: 'ease-in-out' }); // light crosses it once
    });
    anim(q(root, 'play'), [{ transform: 'scale(0.5)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], 520, { delay: 420, ease: settle(0.35) });
    anim(root.querySelector('.sc-demo__aud .is-b'), [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], 360, { delay: 520 });
    anim(root.querySelector('.sc-demo__aud .is-a'), [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-6px)' }], 260, { delay: 440, hold: false });
    anim(q(root, 'time'), [{ opacity: 0 }, { opacity: 1 }], 400, { delay: 700 });
    tl.at(560, () => haptic('success'));
  }
  return { play, reset };
}

// ---- 5. Session: the Line is drawn under the title, rolls up around the host and turns Live. Ending unrolls it.
export function session(root: HTMLElement) {
  const tl = new Timeline(), stage = q(root, 'stage')!, line = new Line(stage), host = q(root, 'host')!;
  let tick = 0, started = 0;
  const under = () => { line.fit(); const c = line.centre(host); return shape.flat(c.x + c.r + 14, line.w, line.h - 1); };
  const ring = () => { line.fit(); const c = line.centre(host); return shape.ring(c.x, c.y, c.r + 5); };
  const clockText = (s: number) => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  function reset(): void { tl.clear(root); clearInterval(tick); line.clear(); root.dataset.state = 'idle'; text(q(root, 'clock'), '0:00'); text(q(root, 'say'), ''); }
  function live(): void {
    root.dataset.state = 'live';
    started = Date.now();
    clearInterval(tick);
    tick = window.setInterval(() => text(q(root, 'clock'), clockText(Math.round((Date.now() - started) / 1000))), 1000);
  }
  function start(): void {
    reset();
    say('Session started. You are live.');
    if (mode() !== 'full') { line.set(ring, 0, 1).flag('now', true); live(); haptic('success'); fadeIn(root); return; }
    line.set(under, 0, 0);
    void line.to(null, { ms: 340, b: 1 }).then(() => {
      line.flag('now', true);
      return line.to(ring, { ms: 820, bounce: 0.32 });
    }).then(() => {
      live();
      haptic('success');
      anim(root.querySelector('.sc-ses__ripple'), [{ transform: 'scale(1)', opacity: 0.55 }, { transform: 'scale(1.5)', opacity: 0 }], 900, { ease: 'ease-out' });
      anim(q(root, 'tag'), [{ opacity: 0, transform: 'translateX(-6px)' }, { opacity: 1, transform: 'none' }], 360);
      anim(q(root, 'clock'), [{ opacity: 0 }, { opacity: 1 }], 360, { delay: 120 });
    });
  }
  function end(): void {
    if (root.dataset.state !== 'live') return;
    tl.clear(root); clearInterval(tick);
    const took = clockText(Math.max(1, Math.round((Date.now() - started) / 1000)));
    root.dataset.state = 'done';
    text(q(root, 'say'), 'Session complete · ' + took); say('Session complete.');
    line.flag('now', false);
    const flat = () => { line.fit(); return shape.flat(0, line.w, line.h - 1); };
    if (mode() !== 'full') { line.set(flat, 0, 1); haptic('tick'); fadeIn(root); return; }
    void line.to(flat, { ms: 760, bounce: 0.18 }).then(() => line.sheen(800));
    anim(q(root, 'say'), [{ opacity: 0, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }], 420, { delay: 300 });
    tl.at(420, () => haptic('tick'));
  }
  return { start, end, reset };
}
