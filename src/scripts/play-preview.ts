import { appleJson, appleSongSearch } from '@/lib/apple-direct';
import { firstPreview, pickPreview } from '@/server/works-parse';
/**
 * 30-second previews (Bogo 2026-12-07: hear someone from World without leaving). Any `[data-play="<work id>"]` button
 * plays Apple's own preview for that work; one sound at a time; a work Apple doesn't have quietly loses its button.
 */
let audio: HTMLAudioElement | null = null;
// A fraction of a second of silence (a tiny WAV), only to open the player inside the tap.
const SILENCE = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';
let current: HTMLElement | null = null;
const known = new Map<string, string | null>();
// A player drawn beside the button (the profile's Featured block) follows along through these events on the button:
// `opus:preview-time` { t, d, url, playing } while it plays and once more when it stops.
const tell = (b: HTMLElement | null, playing: boolean, url = '') => b?.dispatchEvent(new CustomEvent('opus:preview-time', { bubbles: true, detail: { t: audio?.currentTime ?? 0, d: Number.isFinite(audio?.duration) ? audio!.duration : 0, url, playing } }));
const stop = () => { audio?.pause(); const was = current; current?.removeAttribute('data-playing'); current = null; tell(was, false); };

/** Finds a work's clip and remembers the answer: an address, '' or null when the catalogue has none, undefined when it could not be asked. */
export async function find(id: string): Promise<string | null | undefined> {
  if (known.has(id)) return known.get(id);
  try {
    const r = await fetch('/api/works/preview?id=' + encodeURIComponent(id));
    if (!r.ok) return undefined;
    const d = (await r.json()) as { url?: string | null; ask?: { title: string; artist: string; song?: string; album?: string } };
    let url = d.url ?? null;
    // Apple didn't answer Opus's server: this browser asks Apple itself.
    if (!url && d.ask) {
      const a = d.ask;
      if (a.song) url = pickPreview(await appleJson(`https://itunes.apple.com/lookup?id=${a.song}`), a.title, '') || null;
      if (!url && a.album) url = firstPreview(await appleJson(`https://itunes.apple.com/lookup?id=${a.album}&entity=song&limit=5`)) || null;
      if (!url) url = pickPreview(await appleJson(appleSongSearch([a.title, a.artist].join(' ').trim(), 25)), a.title, a.artist) || null;
    }
    known.set(id, url);
    return url;
  } catch { return undefined; /* try again on the next tap */ }
}
const none = (b: HTMLElement) => { b.setAttribute('data-noplay', ''); b.setAttribute('disabled', ''); b.setAttribute('aria-label', 'No preview for this one'); };
/** Asks ahead of the tap, so a button is only offered for something that plays, and plays at once. */
export async function prime(b: HTMLElement): Promise<void> { const url = await find(b.dataset.play!); if (url !== undefined && !url) none(b); }

document.addEventListener('click', async (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-play]');
  if (!b) return;
  e.preventDefault(); e.stopPropagation();
  if (current === b) { stop(); return; }
  stop();
  (window as Window & { opusPlayer?: { pause(): void } }).opusPlayer?.pause(); // one sound at a time
  const id = b.dataset.play!;
  // iPhones only let a sound start inside the tap itself. The lookup below finishes after it, so the player is
  // started here, silently, and the real preview is handed to the same player once it is known.
  audio ??= Object.assign(new Audio(), { preload: 'none' });
  if (!known.get(id)) { audio.src = SILENCE; audio.play().catch(() => {}); }
  b.setAttribute('aria-busy', 'true');
  await find(id);
  b.removeAttribute('aria-busy');
  const url = known.get(id);
  if (!url) { audio.pause(); if (known.has(id)) none(b); return; }
  audio.onended = () => { if (current) stop(); };
  audio.src = url;
  current = b; b.setAttribute('data-playing', '');
  audio.ontimeupdate = audio.onloadedmetadata = () => { if (current === b) tell(b, true, url); };
  audio.play().catch(stop);
});
// Seeking from that player: { id, ratio } moves the sound that is playing for that work.
document.addEventListener('opus:preview-seek', (e) => {
  const d = (e as CustomEvent<{ id: string; ratio: number }>).detail;
  if (!audio || !current || current.dataset.play !== d?.id || !Number.isFinite(audio.duration)) return;
  audio.currentTime = Math.max(0, Math.min(1, d.ratio)) * audio.duration;
});
// Leaving the card stops the sound.
document.addEventListener('opus:preview-close', stop);
