/**
 * Profile Sound: the one thing in the profile header that plays.
 * Runs again on every visit (soft navigation) and keeps nothing at module scope.
 */
import type { HeaderSound } from '@/lib/profile-header';
import { find } from '@/scripts/play-preview';

interface Player { play(t: Omit<HeaderSound, 'ask'>): void; toggle(): void; state(): { src: string; playing: boolean } }

export function initProfileHeader() {
  const hd = document.querySelector<HTMLElement>('.pf-hd');
  if (!hd) return;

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
