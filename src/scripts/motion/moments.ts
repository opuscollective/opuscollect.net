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

// ---- 1. Catalogue imported: the releases leave the source as one deck, fan open over the discography and are
// dealt into their places one by one, each landing with weight while the count climbs. Then a pane rises over the
// discography with the large green check ("Your catalogue has been imported"), and as it leaves one wave of light
// passes over the covers and the Line that measured the import closes into the small check that stays.
export function catalogue(root: HTMLElement) {
  const tl = new Timeline(), line = new Line(q(root, 'line')!), items = qa(root, 'it');
  const flat = () => shape.flat(1, line.fit().w - 1, line.h / 2);
  const ROLL = 300, PASS = 190, REST = 160, STEP = 45, LAND = 640, POP = 2500;
  function reset(): void {
    tl.clear(root); line.clear();
    root.dataset.state = 'idle';
    items.forEach((it) => { it.removeAttribute('data-in'); it.style.zIndex = ''; });
    text(q(root, 'say'), ''); text(q(root, 'sub'), ''); text(q(root, 'count'), '');
  }
  function play(result: ImportResult, level: Level): void {
    reset();
    const sum = importSummary(result), added = Math.min(items.length, result.added), full = mode() === 'full';
    const finish = () => {
      root.dataset.state = sum.tone;
      text(q(root, 'count'), String(added));
      text(q(root, 'say'), level === 'milestone' && sum.celebrate ? 'Your discography is on Opus.' : sum.text);
      text(q(root, 'sub'), level === 'milestone' && sum.celebrate ? sum.text : sum.detail);
      say(sum.detail ? sum.text + '. ' + sum.detail : sum.text);
      text(q(root, 'pop-say'), level === 'milestone' && sum.celebrate ? 'Your discography is on Opus' : 'Your catalogue has been imported');
      text(q(root, 'pop-sub'), sum.text);
      if (!sum.celebrate) { // a partial import is stated, not celebrated
        anim(q(root, 'words'), [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], 420);
        haptic('tick');
        return;
      }
      // The moment itself: a pane rises over the discography, the green ring closes, the check draws itself.
      // It takes no taps and leaves by itself; the quiet line above the discography is what stays.
      const UP = full ? POP : 0;
      const pop = q(root, 'pop'), tile = q(root, 'tile'), grid = q(root, 'grid');
      if (mode() === 'reduced') pop?.animate([{ opacity: 0 }, { opacity: 1, offset: 0.12 }, { opacity: 1, offset: 0.85 }, { opacity: 0 }], { duration: 2000 }); // no travel, the pane only fades
      anim(pop, [{ opacity: 0 }, { opacity: 1, offset: 200 / POP }, { opacity: 1, offset: 1 - 320 / POP }, { opacity: 0 }], POP, { ease: 'linear' });
      anim(tile, [{ transform: 'scale(0.86) translateY(14px)' }, { transform: 'none' }], 520, { ease: settle(0.26) });
      anim(tile, [{ transform: 'none' }, { transform: 'scale(0.96)' }], 320, { delay: POP - 320, ease: EASE.leave });
      anim(grid, [{ opacity: 1 }, { opacity: 0.32, offset: 260 / POP }, { opacity: 0.32, offset: 1 - 320 / POP }, { opacity: 1 }], POP, { ease: 'linear' });
      anim(tile?.querySelector('.ok-fill'), [{ opacity: 0, transform: 'scale(0.6)' }, { opacity: 0.13, transform: 'none' }], 420, { delay: 160 });
      anim(tile?.querySelector('.ok-ring'), [{ strokeDasharray: '0 2', opacity: 0 }, { opacity: 1, offset: 0.08 }, { strokeDasharray: '1 2', opacity: 1 }], 520, { delay: 180, ease: EASE.inOut });
      anim(tile?.querySelector('.ok-check'), [{ strokeDasharray: '0 2', opacity: 0 }, { opacity: 1, offset: 0.1 }, { strokeDasharray: '1 2', opacity: 1 }], 300, { delay: 660 });
      anim(tile?.querySelector('svg'), [{ transform: 'scale(1)' }, { transform: 'scale(1.1)', offset: 0.4 }, { transform: 'scale(1)' }], 460, { delay: 860, ease: 'ease-out' });
      anim(tile?.querySelector('b'), [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], 420, { delay: 520 });
      anim(tile?.querySelector('small'), [{ opacity: 0 }, { opacity: 1 }], 400, { delay: 700 });
      tl.at(full ? 860 : 0, () => haptic('success'));
      anim(q(root, 'words'), [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], 420, { delay: UP - 200 });
      tl.at(Math.max(0, UP - 320), () => {
        line.flag('track', false);
        void line.to(() => shape.check(13, line.fit().h / 2, Math.min(24, line.h * 0.8)), { ms: 720, a: 0, b: 1 }).then(() => line.sheen(700));
        // As the pane leaves, one wave across the whole discography: each cover lifts as the light passes it.
        const g = grid!.getBoundingClientRect();
        items.slice(0, added).forEach((it) => {
          const art = it.querySelector<HTMLElement>('[data-mo=art]')!, r = art.getBoundingClientRect();
          const delay = ((r.left - g.left) / g.width + ((r.top - g.top) / Math.max(1, g.height)) * 0.6) * 420;
          anim(art, [{ transform: 'none' }, { transform: 'translateY(-6px) scale(1.035)', offset: 0.4 }, { transform: 'none' }], 560, { delay, ease: 'ease-in-out' });
          anim(it.querySelector('[data-mo=sheen]'), [{ transform: 'translateX(-130%)', opacity: 1 }, { transform: 'translateX(130%)', opacity: 1 }], 760, { delay, ease: EASE.inOut });
        });
      });
    };
    line.set(flat, 0, 0).flag('track', true);
    root.dataset.state = 'working';
    if (!full) {
      items.slice(0, added).forEach((it) => it.setAttribute('data-in', ''));
      line.set(flat, 0, sum.progress).flag('track', sum.tone !== 'done');
      finish(); fadeIn(root);
      return;
    }
    // A gallery, not a deck: the covers pass through the middle of the discography one at a time, the one in the
    // centre large and its neighbours smaller and dimmer, then the row opens and each cover goes to its own place.
    const g = q(root, 'grid')!.getBoundingClientRect(), gx = g.left + g.width / 2;
    const first = items[0]!.querySelector<HTMLElement>('[data-mo=art]')!.getBoundingClientRect();
    const size = Math.min(g.height * 0.62, g.width * 0.36, 240), S = size / first.width;
    // A long discography is taller than the screen: the gallery stands in the part of it that is in view.
    const top = Math.max(g.top, 0), seen = Math.max(0, Math.min(innerHeight, g.bottom) - top);
    const gy = Math.max(g.top + size / 2 + 8, Math.min(g.top + g.height / 2, top + seen / 2));
    const pass = Math.min(PASS, 1500 / Math.max(1, added)), step = Math.min(STEP, 700 / Math.max(1, added));
    const c0 = -1.4, c1 = added - 1, CAR = ROLL + added * pass, OPEN = CAR + REST;
    const popEl = q(root, 'pop');
    if (popEl && g.height > innerHeight * 0.8) { popEl.style.placeItems = 'start center'; popEl.style.paddingTop = Math.max(0, gy - g.top - 130) + 'px'; }
    const centre = (t: number) => c0 + (c1 - c0) * (1 - Math.pow(1 - Math.min(1, Math.max(0, t / CAR)), 1.6));
    const place = (cx: number, cy: number, d: number, o?: number) => {
      const a = Math.abs(d), x = Math.sign(d) * size * (a <= 1 ? 0.9 * a : 0.9 + (a - 1) * 0.68);
      return {
        transform: 'translate(' + (gx - cx + x).toFixed(1) + 'px,' + (gy - cy).toFixed(1) + 'px) scale(' + (S * (1 - 0.26 * Math.min(a, 2))).toFixed(3) + ')',
        opacity: o ?? +(a < 1 ? 1 - 0.4 * a : Math.max(0, 0.6 * (1 - (a - 1) / 0.75))).toFixed(3),
      };
    };
    items.forEach((it) => anim(it.querySelector('[data-mo=art]'), [{ backgroundColor: 'transparent' }, { backgroundColor: 'transparent', offset: OPEN / (OPEN + 320) }, {}], OPEN + 320, { ease: 'linear' }));
    items.slice(0, added).forEach((it, i) => {
      const art = it.querySelector<HTMLElement>('[data-mo=art]')!, img = art.querySelector('img')!, r = art.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2, go = OPEN + i * step, total = go + LAND;
      const frames: Keyframe[] = [];
      for (let t = 0; t <= CAR; t += 40) frames.push({ ...place(cx, cy, i - centre(t)), offset: t / total, easing: 'linear' });
      const end = i - c1, held = Math.max(end, -2.1), seen = place(cx, cy, end).opacity;
      frames.push({ ...place(cx, cy, end), offset: CAR / total, easing: 'linear' });
      frames.push({ ...place(cx, cy, held, seen), offset: CAR / total, easing: 'linear' }); // a cover already out of sight waits just behind the row
      frames.push({ ...place(cx, cy, held, seen), offset: go / total, easing: settle(0.16) });
      frames.push({ transform: 'none', opacity: 1 });
      it.setAttribute('data-in', ''); it.style.zIndex = String(40 - Math.round(Math.abs(end)));
      anim(img, frames, total, { ease: 'linear' });
      anim(it.querySelector('figcaption'), [{ opacity: 0 }, { opacity: 0, offset: (go + LAND * 0.5) / (total + 200) }, { opacity: 1 }], total + 200, { ease: 'linear' });
      let reach = 0;
      while (reach < CAR && centre(reach) < i - 0.25) reach += 10;
      tl.at(reach, () => { // it reaches the middle: counted
        text(q(root, 'count'), String(i + 1));
        haptic('tick');
        void line.to(null, { ms: 240, b: (i + 1) / result.found });
      });
      tl.at(go + LAND * 0.45, () => {
        it.style.zIndex = '';
        anim(art, [{ transform: 'scale(1)' }, { transform: 'scale(0.95)', offset: 0.35 }, { transform: 'scale(1)' }], 300, { ease: 'ease-out' });
      });
    });
    tl.at(OPEN + Math.max(0, added - 1) * step + LAND * 0.85, finish);
  }
  return { play, reset };
}

// ---- 2. Profile completed: the portrait is a coin. It turns over, the green ring circles the blank face and the
// check draws itself; then it turns back to the portrait, its ring whole, and the profile is complete.
export function profile(root: HTMLElement) {
  const tl = new Timeline();
  const FLIP = 560, RING = 480, CHECK = 280, BACK = 1750, T = BACK + 620;
  function reset(): void { tl.clear(root); root.dataset.state = 'idle'; }
  function play(): void {
    reset();
    root.dataset.state = 'live';
    say('Your profile is complete.');
    if (mode() !== 'full') { haptic('success'); fadeIn(root); return; }
    const turn = (deg: number, lift = 1) => 'rotateY(' + deg + 'deg) scale(' + lift + ')';
    anim(q(root, 'coin'), [
      { transform: turn(0), easing: settle(0.24) },
      { transform: turn(180), offset: FLIP / T, easing: 'linear' },
      { transform: turn(180), offset: BACK / T, easing: settle(0.2) },
      { transform: turn(360) },
    ], T, { ease: 'linear' });
    // The coin leaves the surface as it turns and comes down with weight: that landing is the "bang".
    anim(q(root, 'pic'), [{ transform: 'scale(1)' }, { transform: 'scale(1.14)', offset: 0.45 }, { transform: 'scale(0.95)', offset: 0.8 }, { transform: 'scale(1)' }], FLIP, { ease: 'ease-in-out' });
    anim(q(root, 'hit'), [{ transform: 'scale(1)', opacity: 0.7 }, { transform: 'scale(1.5)', opacity: 0 }], 620, { delay: FLIP * 0.8, ease: 'ease-out' });
    const face = q(root, 'back');
    anim(face?.querySelector('.ok-ring'), [{ strokeDasharray: '0 2', opacity: 0 }, { opacity: 1, offset: 0.08 }, { strokeDasharray: '1 2', opacity: 1 }], RING, { delay: FLIP * 0.8, ease: EASE.inOut });
    anim(face?.querySelector('.ok-check'), [{ strokeDasharray: '0 2', opacity: 0 }, { opacity: 1, offset: 0.1 }, { strokeDasharray: '1 2', opacity: 1 }], CHECK, { delay: FLIP * 0.8 + RING - 40, ease: EASE.arrive });
    anim(face?.querySelector('svg'), [{ transform: 'scale(1)' }, { transform: 'scale(1.09)', offset: 0.4 }, { transform: 'scale(1)' }], 420, { delay: FLIP * 0.8 + RING + CHECK - 120, ease: 'ease-out' });
    tl.at(FLIP * 0.8, () => haptic('tick'));
    tl.at(FLIP * 0.8 + RING + CHECK - 100, () => haptic('success'));
    // While its back is turned the portrait's own ring closes, so it returns whole, with one pass of light.
    anim(root.querySelector('.sc-pro__ring .pr'), [{ strokeDasharray: '0.8 2', strokeWidth: 2.4 }, { strokeDasharray: '0.8 2', strokeWidth: 2.4 }], FLIP * 0.5, { ease: 'linear' });
    anim(root.querySelector('.sc-pro__ring .tr'), [{ opacity: 1 }, { opacity: 1 }], FLIP * 0.5, { ease: 'linear' });
    anim(root.querySelector('.sc-pro__ring .hi'), [{ strokeDasharray: '0.14 3', strokeDashoffset: 0.14, opacity: 0 }, { opacity: 1, offset: 0.15 }, { opacity: 1, offset: 0.8 }, { strokeDasharray: '0.14 3', strokeDashoffset: -1, opacity: 0 }], 900, { delay: BACK + 330, ease: EASE.inOut });
    anim(root.querySelector('.sc-pro__glow'), [{ opacity: 0 }, { opacity: 0.85, offset: 0.4 }, {}], 1700, { delay: BACK + 200, ease: 'ease-out' });
    anim(q(root, 'steps'), [{ opacity: 1 }, { opacity: 0 }], 260, { hold: true });
    anim(q(root, 'live'), [{ opacity: 0, transform: 'translateY(10px) scale(0.94)' }, { opacity: 1, transform: 'none' }], 560, { delay: BACK + 380, ease: settle(0.22) });
    anim(q(root, 'acts'), [{ opacity: 0 }, { opacity: 1 }], 400, { delay: BACK + 760 });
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
    const bars = [...q(root, 'wave')!.querySelectorAll<HTMLElement>('i')].filter((el) => el.offsetParent), n = bars.length, RUN = 580;
    anim(root.querySelector('.sc-demo__flat'), [{ opacity: 1 }, { opacity: 1, offset: 0.4 }, { opacity: 0 }], RUN + 300, { ease: 'linear' });
    bars.forEach((el, i) => {
      const at = (i / n) * RUN;
      anim(el, [{ transform: 'scaleY(0.03)', opacity: 0.4 }, { opacity: 1, offset: 0.3 }, {}], 560, { delay: at, ease: settle(0.4) });
      anim(el, [{ opacity: 1 }, { opacity: 0.3, offset: 0.5 }, { opacity: 1 }], 380, { delay: RUN + 560 + at * 0.8, ease: 'ease-in-out' }); // light crosses it once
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

// ======================================================================================================================
// In the app (rollout 2026-12-20). The scenes above are the playground's; these play on the real pages, always from a
// request's success branch or from a state the server has already confirmed.

/** A connection request accepted where it is listed: the Line closes around their picture and the button says it. */
export function connected(row: HTMLElement, btn: HTMLElement, name: string): void {
  const face = row.querySelector<HTMLElement>('.person__pic');
  const done = document.createElement('span');
  done.className = 'mo-conn';
  done.innerHTML = '<svg class="oc-tick" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.2 8.4l3.1 3.1 6.5-7" pathLength="1"/></svg><span>Connected</span>';
  btn.replaceWith(done);
  say('Connected with ' + name + '.');
  haptic('success');
  if (face) {
    face.classList.add('mo-ringed');
    const ring = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    ring.setAttribute('class', 'mo-ring'); ring.setAttribute('viewBox', '0 0 40 40'); ring.setAttribute('aria-hidden', 'true');
    ring.innerHTML = '<circle cx="20" cy="20" r="18.5" pathLength="1" transform="rotate(-90 20 20)"/>';
    face.append(ring);
    anim(ring.querySelector('circle'), [{ strokeDasharray: '0 2', opacity: 0 }, { opacity: 1, offset: 0.08 }, { strokeDasharray: '1 2', opacity: 1 }], 560, { ease: EASE.inOut });
    anim(face, [{ transform: 'scale(1)' }, { transform: 'scale(1.08)', offset: 0.55 }, { transform: 'scale(1)' }], 520, { delay: 420, ease: 'ease-out' });
  }
  anim(done.querySelector('path'), [{ strokeDasharray: '0 2', opacity: 0 }, { opacity: 1, offset: 0.1 }, { strokeDasharray: '1 2', opacity: 1 }], 260, { delay: 480, ease: EASE.arrive });
  anim(done.querySelector('span'), [{ opacity: 0, transform: 'translateX(-4px)' }, { opacity: 1, transform: 'none' }], 300, { delay: 520 });
}

/** The Session the member just started: a red Line draws under the title and the Live mark answers it, once. */
export function sessionLive(article: HTMLElement): void {
  const title = article.querySelector<HTMLElement>('.os__title'), live = article.querySelector<HTMLElement>('.live-word');
  if (!title || !live) return;
  say('Session started. You are live.');
  haptic('success');
  if (mode() !== 'full') { fadeIn(live); return; }
  const rule = document.createElement('i');
  rule.className = 'mo-rule'; rule.setAttribute('aria-hidden', 'true');
  title.append(rule);
  const a = anim(rule, [{ transform: 'scaleX(0)', opacity: 1 }, { transform: 'scaleX(1)', opacity: 1, offset: 0.55 }, { transform: 'scaleX(1)', opacity: 0 }], 1100, { ease: EASE.inOut, hold: true });
  if (a) a.onfinish = () => rule.remove(); else rule.remove();
  anim(live, [{ transform: 'scale(0.6)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], 560, { delay: 420, ease: settle(0.35) });
  anim(live.querySelector('i'), [{ boxShadow: '0 0 0 0 color-mix(in srgb, var(--now) 60%, transparent)' }, { boxShadow: '0 0 0 10px transparent' }], 900, { delay: 700, ease: 'ease-out' });
}

/** A Demo just published, on its own page: the waveform opens out of the flat line, then light crosses it once. */
export function demoArrived(player: HTMLElement | null): void {
  if (!player || mode() !== 'full') return;
  const bars = player.querySelector<HTMLElement>('.dp__wave');
  if (!bars) return;
  anim(bars, [{ transform: 'scaleY(0.04)', opacity: 0.5 }, { opacity: 1, offset: 0.3 }, { transform: 'none', opacity: 1 }], 720, { delay: 120, ease: settle(0.3) });
  anim(player.querySelector('.dp__play'), [{ transform: 'scale(0.6)', opacity: 0 }, { transform: 'none', opacity: 1 }], 520, { delay: 360, ease: settle(0.35) });
}
