/**
 * Turns the Earth behind the sign-in family (AuthFrame.astro). The page already shows the opening frame as a picture
 * (`.au__globe`, styles/auth.css); this draws the same view with the same shader (src/lib/auth-earth.ts), fades in over
 * it and lets it move: the planet turns once in forty minutes, the clouds a little faster, the light breathes. All of it is
 * below what the eye follows. It asks the server nothing about anyone: four static images, fetched once the page is
 * idle. Whenever it can't or shouldn't run (no WebGL, data saving, motion reduced or off, a lost context) the picture
 * stays. Paused while the tab is hidden or the planet is scrolled away.
 */
import { AIR, SCENES, SIDE } from '@/lib/auth-earth';
import { planet } from '@/scripts/planet';

const TURN = 2_400_000, CLOUDS = 5_400_000, BREATH = 84_000, FRAME = 40; // one turn, the clouds' lead, one breath of light, about 25 frames a second

const idle = (fn: () => void) => ('requestIdleCallback' in window ? requestIdleCallback(fn, { timeout: 2000 }) : setTimeout(fn, 400));

export function mountAuthGlobe(canvas: HTMLCanvasElement) {
  if (canvas.dataset.on !== undefined) return; // this page's scripts can run again (auth-soft.ts); the planet is one
  canvas.dataset.on = '';
  const root = document.documentElement;
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  if (conn?.saveData || (root.dataset.motion && root.dataset.motion !== 'fluid')) return;
  const start = () => idle(() => void run().catch(() => { /* decoration only: the picture stays */ }));
  if (document.readyState === 'complete') start(); else addEventListener('load', start, { once: true });

  async function run() {
    const paint = await planet(canvas);
    if (!paint) return;

    const host = canvas.parentElement!, frame = host.closest<HTMLElement>('.au')!;
    let raf = 0, last = 0, began = 0, seen = true, dead = false, stale = true;
    const beside = matchMedia(SIDE), here = () => SCENES[beside.matches ? 'side' : 'low'];
    let scene = here();
    let view: { x: number; y: number; w: number; h: number; px: number } | null = null;

    // Everything that can be seen of the planet and its air is drawn, as wide as the screen itself, so the picture has no
    // side of its own to show; and nothing else is, so a planet several screens wide costs no more than the pixels it shows.
    const measure = () => {
      stale = false; scene = here();
      const g = host.getBoundingClientRect(), f = beside.matches ? { left: 0, right: innerWidth, top: 0, bottom: innerHeight } : frame.getBoundingClientRect(), R = g.width / 2;
      const y0 = Math.max(g.top - R * AIR, f.top), y1 = beside.matches ? f.bottom : f.bottom + 160; // a little more below, for when the form moves it
      const cw = Math.ceil(f.right - f.left), ch = Math.ceil(y1 - y0);
      if (!R || cw <= 0 || ch <= 0) { view = null; return; }
      Object.assign(canvas.style, { left: f.left - g.left + 'px', top: y0 - g.top + 'px', width: cw + 'px', height: ch + 'px' });
      // Sharp on every screen without letting an ultra-wide or a 5K display decide how hard the graphics chip works.
      const most = cw > 900 ? 3_200_000 : 1_100_000;
      const dpr = Math.min(devicePixelRatio || 1, 2, Math.sqrt(most / (cw * ch)));
      const w = Math.round(cw * dpr), h = Math.round(ch * dpr);
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      view = { x: (f.left + cw / 2 - (g.left + R)) / R, y: (g.top + R - (y0 + ch / 2)) / R, w: cw / 2 / R, h: ch / 2 / R, px: 1 / (R * dpr) };
    };
    // The light answers a step (a code sent, a door opened): it swells for a moment and settles.
    let swell = -1e9;
    const draw = (t: number) => {
      if (stale) measure();
      if (!view || dead) return;
      const on = t - began, s = scene, breath = Math.sin((on / BREATH) * Math.PI * 2), u = Math.min(Math.max((t - swell) / 2600, 0), 1);
      const more = 1 + 0.32 * Math.sin(Math.PI * Math.pow(u, 0.55));
      paint({ box: [view.x, view.y, view.w, view.h], px: view.px, light: root.dataset.theme === 'light', drift: on / CLOUDS,
        pose: [s.pose[0] + (on / TURN) * Math.PI * 2, s.pose[1], s.pose[2]], sun: [s.sun[0] + 0.05 * breath, s.sun[1], s.sun[2]],
        look: [s.look[0] * (1 + 0.05 * breath) * more, s.look[1], s.look[2], s.look[3] * more] });
    };
    const loop = (t: number) => { if (t - last >= FRAME - 4) { last = t; draw(t); } raf = requestAnimationFrame(loop); };
    // Coming back to the tab continues from where the planet was, never from a jump ahead.
    let away = 0;
    const play = () => {
      cancelAnimationFrame(raf); raf = 0;
      if (document.hidden || !seen || dead) { away ||= performance.now(); return; }
      if (away) { began += performance.now() - away; away = 0; }
      raf = requestAnimationFrame(loop);
    };
    began = performance.now(); draw(began);
    canvas.classList.add('is-on');
    canvas.addEventListener('webglcontextlost', () => { dead = true; cancelAnimationFrame(raf); canvas.classList.remove('is-on'); });
    play();
    const moved = () => { stale = true; };
    addEventListener('resize', moved); beside.addEventListener('change', moved);
    addEventListener('opus:au-step', () => { swell = performance.now(); setTimeout(moved, 460); });
    if ('ResizeObserver' in window) new ResizeObserver(moved).observe(frame); // a form that grows moves the horizon
    document.addEventListener('visibilitychange', play);
    new IntersectionObserver((e) => { seen = e[e.length - 1].isIntersecting; play(); }).observe(canvas);
    new MutationObserver(() => {
      if (root.dataset.motion && root.dataset.motion !== 'fluid') { dead = true; cancelAnimationFrame(raf); canvas.classList.remove('is-on'); } // Motion turned down while here
      else { stale = true; draw(performance.now()); }
    }).observe(root, { attributes: true, attributeFilter: ['data-theme', 'data-motion'] });
  }
}
