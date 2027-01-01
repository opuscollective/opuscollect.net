/**
 * The shell's side of presence (Bogo 2026-12-23), one per document, members only. Rules: src/lib/online.ts.
 *
 * - **The beat**: the only timed request that says "I am here" (`GET /api/presence?beat`, an empty answer). One every
 *   two minutes per browser: tabs share the last beat through localStorage, so ten tabs cost what one does. In view and
 *   used in the last half hour, or a sound playing, or a status still running: it beats. Otherwise it stays silent and
 *   the member stops being Online by themselves five minutes later. Coming back beats at once.
 * - **Automatic status** (opt-in, src/lib/studio.ts): for a member who switched it on, the beat also asks whether their
 *   Discord shows a music app. A page that is not beating (behind that app, or untouched) still asks, quietly: that
 *   request counts as "here" only when the answer is yes. It stops four hours after Opus was last touched unless the
 *   last answer was yes. Closing Opus stops everything.
 * - **Listening** (opt-in): when the shell player starts or stops, its post is told to the server, only while the
 *   member shares it. The server checks the switch again and keeps a pointer, never a history.
 */
import { BEAT_MS, shouldBeat } from '@/lib/online';
import { AWAY_AFTER_MS } from '@/lib/alerts';
import { shouldAskStudio } from '@/lib/studio';

const read = (k: string) => { try { return localStorage.getItem(k) ?? ''; } catch { return ''; } };
const write = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };
/** Kept by src/scripts/online.ts: when the member's own status ends, and whether they share what they listen to. */
export const STATUS_KEY = 'opus.presence.until', SHARE_KEY = 'opus.presence.listen', BEAT_KEY = 'opus.presence.beat';
/** Whether the member switched automatic status on (kept by the status sheet and the shell's summary), and when the last check said yes. */
export const STUDIO_KEY = 'opus.presence.studio', STUDIO_HIT_KEY = 'opus.presence.studio.hit';
interface Playing { src: string; playing: boolean; href?: string; d: number }

export function startPresence() {
  const w = window as Window & { __presence?: boolean };
  if (w.__presence || document.cookie.split('; ').indexOf('opus_in=1') < 0) return;
  w.__presence = true;
  let used = Date.now(), playing = false, told = '';
  let again = 0, said = '';
  const beat = (soon = false) => {
    const now = Date.now();
    const here = shouldBeat({ hidden: document.hidden, idleFor: now - used, playing, statusUntil: Number(read(STATUS_KEY)) || 0 }, now);
    const studio = read(STUDIO_KEY) === '1';
    // Not here by the usual rules: only the quiet studio check may still go out.
    if (!here && !shouldAskStudio({ on: studio, idleFor: now - used, lastHit: Number(read(STUDIO_HIT_KEY)) || 0 }, now)) return;
    const last = Number(read(BEAT_KEY)) || 0;
    if (!soon && last <= now && now - last < BEAT_MS - 5_000) return;
    write(BEAT_KEY, String(now));
    // With a status running, the answer says when it really ends: it may have been changed or cleared on another device.
    const on = Number(read(STATUS_KEY)) > now;
    const asks = [on ? 'status' : '', studio ? 'studio' : ''].filter(Boolean).join('.');
    void fetch(here ? '/api/presence?beat' + (asks ? '=' + asks : '') + '&idle=' + (playing ? 0 : Math.floor((now - used) / 60_000)) : '/api/presence?studio', { credentials: 'same-origin', keepalive: true })
      .then((r) => {
        if (!r.ok) return;
        const u = on && here ? r.headers.get('x-status-until') : null; if (u !== null) write(STATUS_KEY, u === '0' ? '' : u);
        const s = r.headers.get('x-studio');
        if (s === 'off') { write(STUDIO_KEY, ''); write(STUDIO_HIT_KEY, ''); }
        else if (s === 'yes') write(STUDIO_HIT_KEY, String(Date.now()));
        else if (s === 'no') write(STUDIO_HIT_KEY, '');
        // The answer changed: a page showing the Online row draws it now instead of at its next refresh.
        if ((s === 'yes' || s === 'no') && s !== said) { said = s; window.dispatchEvent(new Event('opus:studio-said')); }
        // Discord was not read yet (the listener was asleep): ask again shortly, four times at most. The last beat is
        // put back too, so if this page is left meanwhile the next one asks instead of waiting out two minutes.
        if (s === 'wait' && again < 4) { again++; write(BEAT_KEY, String(Date.now() - BEAT_MS)); window.setTimeout(() => beat(), 5_000); } else if (s !== 'wait') again = 0;
      }).catch(() => undefined);
  };
  // The shell's summary says whether automatic status is on (it may have been switched on another device); switching it on asks at once.
  window.addEventListener('opus:me', (e) => { const on = (e as CustomEvent<{ studio?: boolean }>).detail?.studio === true; if (on !== (read(STUDIO_KEY) === '1')) { write(STUDIO_KEY, on ? '1' : ''); if (on) beat(true); } });
  window.addEventListener('opus:studio', () => { said = ''; again = 0; beat(true); });
  // Back after long enough to read as Away: that is told at once, not at the next beat.
  const touch = () => { const away = Date.now() - used; used = Date.now(); if (away > BEAT_MS) beat(away > AWAY_AFTER_MS); };
  for (const ev of ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const) window.addEventListener(ev, touch, { passive: true });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { used = Date.now(); beat(); } });
  window.setInterval(() => beat(), 30_000);
  // Opening Opus: the first beat goes out once the page has settled, not half a minute later.
  window.setTimeout(() => beat(), 2_500);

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
