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
const stop = () => { audio?.pause(); current?.removeAttribute('data-playing'); current = null; };

document.addEventListener('click', async (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-play]');
  if (!b) return;
  e.preventDefault(); e.stopPropagation();
  if (current === b) { stop(); return; }
  stop();
  const id = b.dataset.play!;
  // iPhones only let a sound start inside the tap itself. The lookup below finishes after it, so the player is
  // started here, silently, and the real preview is handed to the same player once it is known.
  audio ??= Object.assign(new Audio(), { preload: 'none' });
  if (!known.get(id)) { audio.src = SILENCE; audio.play().catch(() => {}); }
  b.setAttribute('aria-busy', 'true');
  if (!known.has(id)) {
    try {
      const r = await fetch('/api/works/preview?id=' + encodeURIComponent(id));
      const d = (r.ok ? await r.json() : {}) as { url?: string | null; ask?: { title: string; artist: string; song?: string; album?: string } };
      let url = d.url ?? null;
      // Apple didn't answer Opus's server: this browser asks Apple itself.
      if (!url && d.ask) {
        const a = d.ask;
        if (a.song) url = pickPreview(await appleJson(`https://itunes.apple.com/lookup?id=${a.song}`), a.title, '') || null;
        if (!url && a.album) url = firstPreview(await appleJson(`https://itunes.apple.com/lookup?id=${a.album}&entity=song&limit=5`)) || null;
        if (!url) url = pickPreview(await appleJson(appleSongSearch([a.title, a.artist].join(' ').trim(), 25)), a.title, a.artist) || null;
      }
      known.set(id, url);
    } catch { /* try again on the next tap */ }
  }
  b.removeAttribute('aria-busy');
  const url = known.get(id);
  if (!url) { audio.pause(); if (known.has(id)) { b.setAttribute('data-noplay', ''); b.setAttribute('disabled', ''); b.setAttribute('aria-label', 'No preview for this one'); } return; }
  audio.onended = () => { if (current) stop(); };
  audio.src = url;
  current = b; b.setAttribute('data-playing', '');
  audio.play().catch(stop);
});
// Leaving the card stops the sound.
document.addEventListener('opus:preview-close', stop);
