/**
 * The shell's side of presence (Bogo 2026-12-23), one per document, members only. Rules: src/lib/online.ts.
 *
 * - **The beat**: the only timed request that says "I am here" (`GET /api/presence?beat`, an empty answer). One every
 *   two minutes per browser: tabs share the last beat through localStorage, so ten tabs cost what one does. In view and
 *   used in the last half hour, or a sound playing, or a status still running: it beats. Otherwise it stays silent and
 *   the member stops being Online by themselves five minutes later. Coming back beats at once.
 * - **Listening** (opt-in): when the shell player starts or stops, its post is told to the server, only while the
 *   member shares it. The server checks the switch again and keeps a pointer, never a history.
 */
import { BEAT_MS, shouldBeat } from '@/lib/online';

const read = (k: string) => { try { return localStorage.getItem(k) ?? ''; } catch { return ''; } };
const write = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };
/** Kept by src/scripts/online.ts: when the member's own status ends, and whether they share what they listen to. */
export const STATUS_KEY = 'opus.presence.until', SHARE_KEY = 'opus.presence.listen', BEAT_KEY = 'opus.presence.beat';
interface Playing { src: string; playing: boolean; href?: string; d: number }

export function startPresence() {
  const w = window as Window & { __presence?: boolean };
  if (w.__presence || document.cookie.split('; ').indexOf('opus_in=1') < 0) return;
  w.__presence = true;
  let used = Date.now(), playing = false, told = '';
  const beat = () => {
    const now = Date.now();
    if (!shouldBeat({ hidden: document.hidden, idleFor: now - used, playing, statusUntil: Number(read(STATUS_KEY)) || 0 }, now)) return;
    const last = Number(read(BEAT_KEY)) || 0;
    if (last <= now && now - last < BEAT_MS - 5_000) return;
    write(BEAT_KEY, String(now));
    // With a status running, the answer says when it really ends: it may have been changed or cleared on another device.
    const on = Number(read(STATUS_KEY)) > now;
    void fetch('/api/presence?beat' + (on ? '=status' : ''), { credentials: 'same-origin', keepalive: true })
      .then((r) => { const u = on && r.ok ? r.headers.get('x-status-until') : null; if (u !== null) write(STATUS_KEY, u === '0' ? '' : u); }).catch(() => undefined);
  };
  const touch = () => { const away = Date.now() - used > BEAT_MS; used = Date.now(); if (away) beat(); };
  for (const ev of ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const) window.addEventListener(ev, touch, { passive: true });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { used = Date.now(); beat(); } });
  window.setInterval(beat, 30_000);

  const tell = (href: string, ms: number) => {
    if (href === told) return;
    told = href;
    void fetch('/api/presence', { method: 'POST', credentials: 'same-origin', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ listening: href || null, ms }) }).catch(() => undefined);
  };
  window.addEventListener('opus:player', (e) => {
    const s = (e as CustomEvent<Playing>).detail;
    if (s.playing && !playing) told = ''; // started again: the last pointer may have run out
    playing = s.playing;
    if (read(SHARE_KEY) !== '1') { told = ''; return; }
    if (s.playing) tell(s.href ?? '', Math.round(s.d * 1000)); else if (told && !s.src) tell('', 0);
  });
  // A pause is not "listening" either, but a short one (the next song, a phone call) is not worth two requests.
  window.setInterval(() => { if (told && !playing) tell('', 0); }, 20_000);
}
