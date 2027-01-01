/**
 * One screen becoming the next on the sign-in family, in place. Whatever stays (the line, its arrow, the second button, the
 * quiet links, the planet on a phone) travels from where it was to where it belongs; what is said changes over it. The
 * change itself has already happened when anything moves, so nothing waits for motion and focus is never held back.
 * With Motion reduced or off the change simply happens.
 */
const STAYS = '.au__globe, .au__brand, .au__foot, .dcc, .spc, .su__consent, [data-si-resend], [data-su-other]';
const SAID = '.au__t, .au__lead, .dcc, .spc, .su__consent, [data-si-resend], [data-su-other]';
const EASE = 'cubic-bezier(.2, .8, .2, 1)', MOVE = 340, SAY = 240;
const seen = (e: Element) => e.getClientRects().length > 0;

export function step(root: HTMLElement | null, change: () => void) {
  const main = root?.closest<HTMLElement>('.auk') ?? root, still = document.documentElement.dataset.motion !== 'fluid';
  if (!main || still || !main.animate) { change(); dispatchEvent(new Event('opus:au-step')); return; }
  const pane = main.querySelector<HTMLElement>('.au__main') ?? main;
  const at = new Map<Element, DOMRect>(), words = new Map<Element, string>();
  // A step taken in the middle of another starts from what the eye sees now.
  main.querySelectorAll<HTMLElement>(`${STAYS}, ${SAID}`).forEach((e) => { if (seen(e)) { at.set(e, e.getBoundingClientRect()); if (e.matches(SAID)) words.set(e, e.textContent ?? ''); } });
  const ghosts = new Map<Element, HTMLElement>();
  words.forEach((_, e) => { const g = e.cloneNode(true) as HTMLElement; [g, ...g.querySelectorAll('*')].forEach((x) => [...x.attributes].forEach((a) => { if (/^(id$|name$|data-(?!astro))/.test(a.name)) x.removeAttribute(a.name); })); ghosts.set(e, g); });
  change();
  const box = pane.getBoundingClientRect(), k = box.width / (pane.offsetWidth || 1); // a large monitor draws the form a size up
  const run = (e: Element, frames: Keyframe[], ms: number, delay = 0) => e.animate(frames, { duration: ms, delay, easing: EASE, fill: 'backwards' });
  const leave = (e: Element) => {
    const r = at.get(e)!, g = ghosts.get(e)!;
    Object.assign(g.style, { position: 'absolute', left: (r.left - box.left) / k + 'px', top: (r.top - box.top) / k + 'px', width: r.width / k + 'px', margin: '0', pointerEvents: 'none' });
    g.setAttribute('aria-hidden', 'true'); g.inert = true; g.dataset.ghost = '';
    pane.append(g);
    g.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, easing: 'ease', fill: 'forwards' }).finished.finally(() => g.remove());
  };
  words.forEach((said, e) => { if (!e.isConnected || !seen(e) || (e.textContent !== said && e.matches('.au__t, .au__lead'))) leave(e); });
  main.querySelectorAll<HTMLElement>(`${STAYS}, ${SAID}`).forEach((e) => {
    if (e.closest('[data-ghost]') || !seen(e)) return;
    const was = at.get(e);
    if (!was || (words.has(e) && e.matches('.au__t, .au__lead') && words.get(e) !== e.textContent)) { run(e, [{ opacity: 0 }, { opacity: 1 }], SAY, 70); return; }
    if (!e.matches(STAYS)) return;
    const dy = was.top - e.getBoundingClientRect().top;
    if (Math.abs(dy) > 0.5) run(e, [{ transform: `translateY(${dy / (e.matches('.au__globe') ? 1 : k)}px)` }, { transform: 'none' }], MOVE);
  });
  // The code's six places arrive one after another along the same line.
  main.querySelectorAll('.otp').forEach((o) => { if (seen(o) && !at.has(o)) o.querySelectorAll('.otp__c').forEach((c, i) => run(c, [{ opacity: 0 }, { opacity: 1 }], 200, 40 + i * 28)); });
  dispatchEvent(new Event('opus:au-step'));
}
