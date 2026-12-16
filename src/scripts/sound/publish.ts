/**
 * Demo published, around the sound card (PROPOSAL, playground /lab/player; replaces the flat-line version in
 * src/scripts/motion/moments.ts once approved). Call `published(card)` only from the publish request's success
 * branch; a failure calls nothing here and the card simply stays an unpublished upload.
 *
 * The order: the artwork settles into place, its colours light the card from behind it, the waveform draws itself
 * from the line, a green ring and check confirm on the artwork, then leave. What remains is the playable card.
 * As everywhere in the motion language: the finished state is plain CSS, the moment animates INTO it, so stopping at
 * any frame, Reduced or Off leaves the card correct. One confirmation: do not also call confirm().
 */
import { anim, EASE, haptic, mode, say, settle, Timeline } from '@/scripts/motion/core';
import type { SoundCard } from './player';

const lines = new WeakMap<SoundCard, Timeline>();

/** Before publishing: the upload as a quiet draft. Art present, no light, the waveform still a line, not playable. */
export function hold(card: SoundCard): void {
  lines.get(card)?.clear(card.host);
  card.host.dataset.pub = 'pending';
  delete card.host.dataset.ok;
  card.flat();
}

export function published(card: SoundCard, text = 'Demo published'): void {
  const host = card.host, tl = new Timeline(), m = mode();
  lines.get(card)?.clear(host); lines.set(card, tl);
  const q = (s: string) => host.querySelector<HTMLElement>(s);
  delete host.dataset.pub;
  say(text);

  if (m !== 'full') {
    card.revealIn();
    if (m === 'reduced') { host.dataset.ok = ''; q('.snd__ok')?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200 }); tl.at(1600, () => delete host.dataset.ok); }
    return;
  }

  // 1. The artwork settles.
  anim(q('.snd__art'), [{ transform: 'translateY(-14px) scale(1.1)', opacity: 0.4 }, { transform: 'none', opacity: 1 }], 620, { ease: settle(0.22) });
  // 2. Its colours light the card, from behind the artwork outward.
  // Grown from larger than the card, never smaller: the light's own edge must not show while it arrives.
  anim(q('.snd__amb'), [{ opacity: 0, transform: 'scale(1.3)' }, { opacity: 1, transform: 'none' }], 1300, { delay: 160, ease: EASE.arrive });
  anim(q('.snd__id'), [{ opacity: 0.55 }, { opacity: 1 }], 500, { delay: 200 });
  // 3. The waveform draws itself out of the line.
  card.flat();
  tl.at(380, () => card.revealIn(950));
  // 4. Confirmed: ring, then check, on the artwork.
  tl.at(1180, () => {
    host.dataset.ok = '';
    haptic('success');
    anim(q('.snd__ok'), [{ opacity: 0, transform: 'scale(0.82)' }, { opacity: 1, transform: 'none' }], 420, { ease: settle(0.3) });
    anim(q('.snd__ok-ring'), [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], 460, { ease: EASE.inOut });
    anim(q('.snd__ok-check'), [{ strokeDashoffset: 1 }, { strokeDashoffset: 1, offset: 0.01 }, { strokeDashoffset: 0 }], 300, { delay: 380, ease: EASE.arrive });
  });
  // 5. It leaves; the card stays, ready to play.
  tl.at(2900, () => {
    const a = q('.snd__ok')?.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(0.94)' }], { duration: 320, easing: EASE.leave, fill: 'forwards' });
    const done = () => { delete host.dataset.ok; a?.cancel(); };
    if (a) a.onfinish = done; else done();
    anim(q('.snd__play'), [{ transform: 'scale(0.9)' }, { transform: 'none' }], 420, { ease: settle(0.3) });
  });
}
