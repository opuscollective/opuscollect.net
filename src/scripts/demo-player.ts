/**
 * Demo playback: every `[data-player]` on the page shares one audio element, so starting one stops the other and
 * switching between Demos, versions and contributions is one tap. Markup comes from `playerHtml` in src/lib/demos.ts.
 * The waveform is the file's measured peaks; a file with none shows a plain line, never an invented shape.
 * Each player remembers where it was, so going back to a version resumes there (useful for comparing two).
 */
import { clock } from '@/lib/demos';

let audio: HTMLAudioElement | null = null;
let active: HTMLElement | null = null;
const pos = new WeakMap<HTMLElement, number>();

const durOf = (el: HTMLElement) => (audio && active === el && Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : Number(el.dataset.ms || 0) / 1000);

function paint(el: HTMLElement, sec: number) {
  const d = durOf(el);
  const p = d > 0 ? Math.min(1, Math.max(0, sec / d)) : 0;
  el.style.setProperty('--p', (p * 100).toFixed(2) + '%');
  const cur = el.querySelector('[data-cur]');
  if (cur) cur.textContent = clock(sec * 1000);
  const s = el.querySelector<HTMLElement>('[data-seek]');
  if (s) { s.setAttribute('aria-valuenow', String(Math.round(sec))); s.setAttribute('aria-valuetext', `${clock(sec * 1000)} of ${clock(d * 1000)}`); }
}
function state(el: HTMLElement, s: 'idle' | 'loading' | 'playing' | 'paused') {
  el.dataset.state = s;
  const b = el.querySelector<HTMLElement>('[data-play]');
  if (b) { const what = b.getAttribute('aria-label')!.replace(/^(Play|Pause) /, ''); b.setAttribute('aria-label', (s === 'playing' || s === 'loading' ? 'Pause ' : 'Play ') + what); }
}
function fail(el: HTMLElement, msg: string) {
  state(el, 'idle');
  const e = el.querySelector<HTMLElement>('[data-err]');
  if (e) { e.textContent = msg; e.hidden = false; }
}

function ensureAudio() {
  if (audio) return audio;
  const a = (audio = new Audio());
  a.preload = 'auto';
  a.addEventListener('playing', () => active && state(active, 'playing'));
  a.addEventListener('waiting', () => active && !a.paused && state(active, 'loading'));
  a.addEventListener('pause', () => active && !a.ended && state(active, 'paused'));
  a.addEventListener('timeupdate', () => { if (active) { pos.set(active, a.currentTime); paint(active, a.currentTime); } });
  a.addEventListener('ended', () => { if (active) { pos.set(active, 0); paint(active, 0); state(active, 'idle'); } });
  a.addEventListener('error', () => {
    if (!active || !a.src) return;
    // Ask why: signed out, no longer allowed, or a file type this browser can't play.
    const el = active;
    fetch(a.src, { method: 'GET', headers: { range: 'bytes=0-0' }, credentials: 'same-origin' }).then((r) => {
      fail(el, r.status === 401 ? 'Sign in to listen.' : r.status === 403 || r.status === 404 ? 'This is no longer available to you.' : r.ok ? 'This browser can’t play this file type. Download it to listen.' : 'It didn’t load. Check your connection and try again.');
    }).catch(() => fail(el, 'It didn’t load. Check your connection and try again.'));
  });
  if ('mediaSession' in navigator) {
    navigator.mediaSession.setActionHandler('play', () => void a.play());
    navigator.mediaSession.setActionHandler('pause', () => a.pause());
    navigator.mediaSession.setActionHandler('seekto', (d) => { if (d.seekTime != null) a.currentTime = d.seekTime; });
  }
  return a;
}

function start(el: HTMLElement, at?: number) {
  const a = ensureAudio();
  const err = el.querySelector<HTMLElement>('[data-err]');
  if (err) err.hidden = true;
  if (active !== el) {
    if (active) { a.pause(); state(active, pos.get(active) ? 'paused' : 'idle'); }
    active = el;
    a.src = el.dataset.src!;
    const from = at ?? pos.get(el) ?? 0;
    if (from > 0) a.addEventListener('loadedmetadata', () => { try { a.currentTime = from; } catch { /* not seekable yet */ } }, { once: true });
    if ('mediaSession' in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title: el.dataset.title || 'Demo', artist: el.dataset.by || '', album: 'Opus Demos' });
  } else if (at != null) a.currentTime = at;
  state(el, 'loading');
  a.play().catch((e: DOMException) => { if (e.name !== 'AbortError' && active === el && a.paused && !a.error) state(el, 'paused'); });
}

function toggle(el: HTMLElement) {
  if (active === el && audio && !audio.paused) audio.pause();
  else start(el);
}

function seekTo(el: HTMLElement, sec: number, play: boolean) {
  const d = durOf(el);
  const t = Math.min(Math.max(0, sec), Math.max(0, d - 0.25));
  pos.set(el, t); paint(el, t);
  if (active === el && audio) audio.currentTime = t;
  else if (play) start(el, t);
}

const fraction = (seek: HTMLElement, x: number) => { const r = seek.getBoundingClientRect(); return r.width ? Math.min(1, Math.max(0, (x - r.left) / r.width)) : 0; };

let wired = false;
/** Wires every player on the page, now and any added later (the listeners are on the document). */
export function initPlayers() {
  if (wired) return;
  wired = true;
  document.addEventListener('click', (e) => {
    const b = (e.target as Element).closest?.('[data-play]');
    const el = b?.closest<HTMLElement>('[data-player]');
    if (el) toggle(el);
  });
  let drag: { el: HTMLElement; seek: HTMLElement } | null = null;
  document.addEventListener('pointerdown', (e) => {
    const seek = (e.target as Element).closest?.<HTMLElement>('[data-seek]');
    const el = seek?.closest<HTMLElement>('[data-player]');
    if (!seek || !el || e.button > 0) return;
    drag = { el, seek };
    seek.setPointerCapture?.(e.pointerId);
    paint(el, fraction(seek, e.clientX) * durOf(el));
  });
  document.addEventListener('pointermove', (e) => { if (drag) paint(drag.el, fraction(drag.seek, e.clientX) * durOf(drag.el)); });
  const drop = (e: PointerEvent, go: boolean) => {
    if (!drag) return;
    const { el, seek } = drag; drag = null;
    if (go) seekTo(el, fraction(seek, e.clientX) * durOf(el), true);
    else paint(el, pos.get(el) ?? 0);
  };
  document.addEventListener('pointerup', (e) => drop(e, true));
  document.addEventListener('pointercancel', (e) => drop(e, false));
  document.addEventListener('keydown', (e) => {
    const seek = (e.target as Element).closest?.<HTMLElement>('[data-seek]');
    const el = seek?.closest<HTMLElement>('[data-player]');
    if (!el) return;
    const now = pos.get(el) ?? 0, d = durOf(el);
    const to = e.key === 'ArrowRight' ? now + 5 : e.key === 'ArrowLeft' ? now - 5 : e.key === 'PageUp' ? now + 30 : e.key === 'PageDown' ? now - 30 : e.key === 'Home' ? 0 : e.key === 'End' ? d : null;
    if (to != null) { e.preventDefault(); seekTo(el, to, false); }
    else if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); toggle(el); }
  });
}
