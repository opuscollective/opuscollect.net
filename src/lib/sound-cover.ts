/**
 * The picture of a sound, wherever one is listed: its own artwork, else the cover Opus draws for it
 * (sound-art.ts: the same drawing on every device, from the sound's id). So a sound always leads with a picture.
 */
import { isSoundKind, soundArtUrl } from '@/lib/sound-art';

const KIND_ART: Record<string, string> = { verse: 'open-verse', melody: 'melodic-loop', drums: 'drum-loop', oneshot: 'one-shot', vocal: 'acapella', pack: 'sound-pack' };

export function soundCover(s: { art: string | null; kind: string; id: string }): string {
  if (s.art) return s.art;
  const k = KIND_ART[s.kind] ?? s.kind;
  return soundArtUrl(isSoundKind(k) ? k : 'demo', s.id);
}
