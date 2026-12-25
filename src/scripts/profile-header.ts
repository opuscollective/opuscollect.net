/**
 * The profile header in the browser: the lists behind the numbers, Profile Sound, and the short bio's "more".
 * Runs again on every visit (soft navigation) and keeps nothing at module scope.
 */
import type { HeaderSound } from '@/lib/profile-header';
import { initProfilePeople } from '@/scripts/profile-people';
import { find } from '@/scripts/play-preview';

interface Player { play(t: Omit<HeaderSound, 'ask'>): void; toggle(): void; state(): { src: string; playing: boolean } }

export function initProfileHeader() {
  const hd = document.querySelector<HTMLElement>('.pf-hd');
  if (!hd) return;

  // ----- the short bio -----
  const box = hd.querySelector<HTMLElement>('[data-hbio]'), more = hd.querySelector<HTMLButtonElement>('[data-hbio-more]');
  if (box && more) {
    more.addEventListener('click', (e) => { e.stopPropagation(); const on = box.classList.toggle('is-open'); more.textContent = on ? 'less' : 'more'; more.setAttribute('aria-expanded', String(on)); });
    // Nothing is cut at this width: there is nothing to open.
    requestAnimationFrame(() => { const p = box.querySelector('p')!; if (p.scrollHeight <= p.clientHeight + 2) more.hidden = true; });
  }

  // ----- Works opens the Works tab, or the work itself when there is no tab -----
  hd.querySelector('[data-goto-works]')?.addEventListener('click', () => {
    const tab = document.querySelector<HTMLButtonElement>('[data-ptab="works"]');
    if (tab) { tab.click(); document.querySelector('.ptabs')?.scrollIntoView({ block: 'start', behavior: smooth() }); return; }
    document.querySelector('#featured, [data-sec="works"], [data-sec="credits"]')?.scrollIntoView({ block: 'center', behavior: smooth() });
  });

  initProfilePeople(); // the lists behind the numbers

  // ----- Profile Sound: starts only on a press, in the player that keeps playing -----
  const snd = hd.querySelector<HTMLButtonElement>('[data-psound]');
  if (snd) {
    const t = JSON.parse(snd.dataset.psound!) as HeaderSound;
    const player = () => (window as unknown as { opusPlayer?: Player }).opusPlayer;
    const paint = (s: { src: string; playing: boolean }) => { if (!snd.isConnected) return; const on = !!t.src && s.src === t.src && s.playing; snd.toggleAttribute('data-playing', on); snd.setAttribute('aria-label', (on ? 'Pause ' : 'Play ') + t.title); };
    window.addEventListener('opus:player', (e) => paint((e as CustomEvent).detail));
    const at = player()?.state(); if (at) paint(at);
    // Known before the press, so an iPhone lets it start inside the tap; a release with no clip offers no button.
    if (!t.src && t.ask) void find(t.ask).then((u) => { if (u) t.src = u; else if (u !== undefined) snd.hidden = true; });
    snd.addEventListener('click', async () => {
      const p = player(); if (!p || snd.dataset.busy !== undefined) return;
      if (t.src && p.state().src === t.src) { p.toggle(); return; }
      if (!t.src && t.ask) { snd.dataset.busy = ''; t.src = (await find(t.ask)) ?? ''; delete snd.dataset.busy; }
      if (!t.src) { window.opusToast?.('There’s no preview of this one right now.', { error: true }); return; }
      const { ask: _ask, ...track } = t; void _ask;
      p.play(track);
    });
  }
}
const smooth = (): ScrollBehavior => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');
