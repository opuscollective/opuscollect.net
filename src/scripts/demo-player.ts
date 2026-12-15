/**
 * Demo playback: every `[data-player]` on the page shares one audio element, so starting one stops the other and
 * switching between Demos, versions and contributions is one tap. Markup comes from `playerHtml` in src/lib/demos.ts.
 * The waveform is the file's measured peaks; a file with none shows a plain line, never an invented shape.
 * Each player remembers where it was, so going back to a version resumes there (useful for comparing two).
 * States on `data-state`: idle, loading, playing, paused, error. `--p` is how far it has played, `--b` how far it is loaded.
 */
import { clock, wavePath } from '@/lib/demos';
import { embedSrcOf } from '@/lib/integrations';

let audio: HTMLAudioElement | null = null;
let active: HTMLElement | null = null;
const pos = new WeakMap<HTMLElement, number>();

const durOf = (el: HTMLElement) => (el.dataset.widget ? Number(el.dataset.ms || 0) / 1000 : audio && active === el && Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : Number(el.dataset.ms || 0) / 1000);

function paint(el: HTMLElement, sec: number) {
  const d = durOf(el);
  const p = d > 0 ? Math.min(1, Math.max(0, sec / d)) : 0;
  el.style.setProperty('--p', (p * 100).toFixed(2) + '%');
  const cur = el.querySelector('[data-cur]');
  if (cur) cur.textContent = clock(sec * 1000);
  const s = el.querySelector<HTMLElement>('[data-seek]');
  if (s) { s.setAttribute('aria-valuenow', String(Math.round(sec))); s.setAttribute('aria-valuetext', `${clock(sec * 1000)} of ${clock(d * 1000)}`); }
}
function state(el: HTMLElement, s: 'idle' | 'loading' | 'playing' | 'paused' | 'error') {
  el.dataset.state = s;
  const b = el.querySelector<HTMLElement>('[data-play]');
  if (b) { const what = b.getAttribute('aria-label')!.replace(/^(Play|Pause) /, ''); b.setAttribute('aria-label', (s === 'playing' || s === 'loading' ? 'Pause ' : 'Play ') + what); }
  el.querySelector('[data-seek]')?.toggleAttribute('aria-busy', s === 'loading');
}
function fail(el: HTMLElement, msg: string) {
  state(el, 'error');
  const e = el.querySelector<HTMLElement>('[data-err]');
  if (e) { const t = e.querySelector('[data-err-t]'); if (t) t.textContent = msg; e.hidden = false; }
}
function buffered(el: HTMLElement) {
  if (!audio || active !== el) return;
  const d = durOf(el), t = audio.currentTime;
  let end = 0;
  for (let i = 0; i < audio.buffered.length; i++) if (audio.buffered.start(i) <= t + 0.5 && audio.buffered.end(i) > end) end = audio.buffered.end(i);
  el.style.setProperty('--b', (d > 0 ? Math.min(1, end / d) * 100 : 0).toFixed(1) + '%');
}

function ensureAudio() {
  if (audio) return audio;
  const a = (audio = new Audio());
  a.preload = 'auto';
  a.addEventListener('playing', () => active && state(active, 'playing'));
  a.addEventListener('waiting', () => active && !a.paused && state(active, 'loading'));
  a.addEventListener('pause', () => active && !a.ended && active.dataset.state !== 'error' && state(active, 'paused'));
  a.addEventListener('progress', () => active && buffered(active));
  a.addEventListener('loadedmetadata', () => active && buffered(active));
  a.addEventListener('durationchange', () => {
    if (!active || !Number.isFinite(a.duration)) return;
    const tot = active.querySelector('[data-tot]'); if (tot) tot.textContent = ' / ' + clock(a.duration * 1000);
    active.querySelector('[data-seek]')?.setAttribute('aria-valuemax', String(Math.round(a.duration)));
  });
  a.addEventListener('timeupdate', () => { if (active) { pos.set(active, a.currentTime); paint(active, a.currentTime); buffered(active); } });
  a.addEventListener('ended', () => { if (active) { pos.set(active, 0); paint(active, 0); state(active, 'idle'); } });
  a.addEventListener('error', () => {
    if (!active || !a.src) return;
    // Ask why: signed out, no longer allowed, or a file type this browser can't play.
    const el = active;
    fetch(a.src, { method: 'GET', headers: { range: 'bytes=0-0' }, credentials: 'same-origin' }).then((r) => {
      fail(el, r.status === 401 ? 'Sign in to listen.' : r.status === 403 || r.status === 404 ? 'This is no longer available to you.' : r.ok ? 'This browser can’t play this file type.' : 'It didn’t load. Check your connection and try again.');
    }).catch(() => fail(el, 'It didn’t load. Check your connection and try again.'));
  });
  if ('mediaSession' in navigator) {
    navigator.mediaSession.setActionHandler('play', () => void a.play());
    navigator.mediaSession.setActionHandler('pause', () => a.pause());
    navigator.mediaSession.setActionHandler('seekto', (d) => { if (d.seekTime != null) a.currentTime = d.seekTime; });
  }
  return a;
}

// ---------- provider embeds (off for every provider in this pass; see src/lib/integrations.ts) ----------
/** The one third-party frame alive on the page, if any. Never more than one: a list never holds several players from outside. */
let frame: HTMLIFrameElement | null = null;
function closeFrame() { if (!frame) return; const slot = frame.parentElement; frame.remove(); frame = null; if (slot) { slot.hidden = true; slot.closest('[data-link-player]')?.removeAttribute('data-open'); } }
/** Pressing play on a link Demo whose provider allows embedding: stop Opus's player, then make the frame (and only then). */
function openFrame(slot: HTMLElement) {
  // Only an address the registry itself would build is ever framed, whatever the markup says.
  const src = slot.dataset.embed ? embedSrcOf(slot.closest<HTMLElement>('[data-link-player]')?.dataset.provider, slot.dataset.embed, true) : null;
  if (!src) return;
  audio?.pause(); wStop();
  closeFrame();
  const f = document.createElement('iframe');
  f.src = src; f.title = (slot.dataset.title || 'Demo') + ', played by ' + (slot.dataset.from || 'its host');
  // The provider's own player, whole: its branding, controls and sign-in decide what plays. It can open its own
  // site in a new tab, and nothing else: no access to this page, no navigating it away.
  f.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-forms');
  f.setAttribute('allow', 'autoplay; encrypted-media; picture-in-picture');
  f.referrerPolicy = 'strict-origin-when-cross-origin';
  slot.replaceChildren(f); slot.hidden = false; frame = f;
  slot.closest('[data-link-player]')?.setAttribute('data-open', '');
}


// ---------- a provider's player driven by Opus's own (SoundCloud's widget; preview builds only for now) ----------
/**
 * The provider's own player does the playing, in a frame kept out of sight; Opus's play button and waveform send it
 * SoundCloud's documented widget messages (play, pause, seekTo) and listen for its events. Their script is not loaded
 * into this page: messages are plain JSON, accepted only from the frame we made and only from SoundCloud's widget
 * origin. Nothing is fetched by Opus's server and nothing is kept: the waveform is SoundCloud's own measurement of the
 * track, read by the browser each time. If the browser will not start a player the listener has not touched (iPhones),
 * the frame is shown whole so the first tap lands on SoundCloud's own button.
 */
const W_ORIGIN = 'https://w.soundcloud.com';
let w: { el: HTMLElement; frame: HTMLIFrameElement; ready: boolean; playing: boolean; want: boolean; at: number | null; timer: number } | null = null;
const wSend = (method: string, value?: unknown) => { try { w?.frame.contentWindow?.postMessage(JSON.stringify({ method, value }), W_ORIGIN); } catch { /* frame gone */ } };
function wStop() {
  if (!w) return;
  const { el, frame: f, timer } = w; w = null;
  clearTimeout(timer); f.remove();
  el.removeAttribute('data-now'); el.removeAttribute('data-reveal');
  if (el.dataset.state !== 'error') state(el, pos.get(el) ? 'paused' : 'idle');
}
/** If nothing plays a few seconds after asking, show SoundCloud's player itself: the first tap must be theirs. */
function wWatch() {
  if (!w) return;
  clearTimeout(w.timer);
  const me = w;
  w.timer = window.setTimeout(() => {
    if (w !== me || me.playing || !me.want) return;
    me.el.setAttribute('data-reveal', ''); state(me.el, 'paused');
    const e = me.el.querySelector<HTMLElement>('[data-err]');
    if (e) { const t = e.querySelector('[data-err-t]'); if (t) t.textContent = me.ready ? 'Press play on SoundCloud’s player below.' : 'SoundCloud didn’t answer. It may be private or removed.'; e.hidden = false; }
  }, me.ready ? 4000 : 12000);
}
function wStart(el: HTMLElement, at?: number) {
  closeFrame(); audio?.pause();
  if (active) { active.removeAttribute('data-now'); state(active, pos.get(active) ? 'paused' : 'idle'); active = null; }
  const err = el.querySelector<HTMLElement>('[data-err]'); if (err) err.hidden = true;
  if (w && w.el === el) {
    if (at != null) wSend('seekTo', Math.round(at * 1000));
    w.want = true; wSend('play'); if (!w.playing) { state(el, 'loading'); wWatch(); }
    return;
  }
  wStop();
  // Only an address the registry itself would build is ever framed, whatever the markup says.
  const src = embedSrcOf(el.dataset.provider, el.dataset.widget!, true);
  const slot = el.querySelector<HTMLElement>('[data-frame]');
  if (!src || !slot) return;
  const f = document.createElement('iframe');
  f.src = src; f.title = (el.dataset.title || 'Demo') + ', played by SoundCloud';
  f.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox');
  f.setAttribute('allow', 'autoplay; encrypted-media');
  f.referrerPolicy = 'strict-origin-when-cross-origin';
  slot.replaceChildren(f);
  w = { el, frame: f, ready: false, playing: false, want: true, at: at ?? pos.get(el) ?? null, timer: 0 };
  el.setAttribute('data-now', ''); state(el, 'loading'); wWatch();
}
function wToggle(el: HTMLElement) {
  if (w && w.el === el && w.playing) { w.want = false; wSend('pause'); }
  else wStart(el);
}
/** SoundCloud's waveform for the track (their JSON of samples), drawn as Opus's bars. Any failure leaves the plain line. */
async function wWave(el: HTMLElement, url: unknown) {
  try {
    if (typeof url !== 'string') return;
    const u = new URL(url);
    if (u.protocol !== 'https:' || !/(^|\.)sndcdn\.com$/.test(u.hostname)) return;
    u.pathname = u.pathname.replace(/\.png$/, '.json');
    const j = await (await fetch(u, { credentials: 'omit', referrerPolicy: 'no-referrer' })).json() as { samples?: unknown; height?: unknown };
    const raw = Array.isArray(j.samples) ? j.samples.filter((n): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0) : [];
    if (raw.length < 32) return;
    const top = Math.max(Number(j.height) || 0, ...raw.slice(0, 4000)) || 1, N = 160, peaks: number[] = [];
    for (let i = 0; i < N; i++) {
      let m = 0;
      for (let k = Math.floor((i * raw.length) / N), end = Math.max(k + 1, Math.floor(((i + 1) * raw.length) / N)); k < end; k++) m = Math.max(m, raw[k]!);
      peaks.push(Math.round(Math.min(1, m / top) * 100));
    }
    const wave = el.querySelector('[data-seek]'), on = el.querySelector('[data-on]');
    if (!wave || !on || !document.contains(el)) return;
    const NS = 'http://www.w3.org/2000/svg';
    const svg = (cls: string) => { const s = document.createElementNS(NS, 'svg'); s.setAttribute('class', 'dp__bars ' + cls); s.setAttribute('viewBox', `0 0 ${N * 3} 100`); s.setAttribute('preserveAspectRatio', 'none'); s.setAttribute('aria-hidden', 'true'); const p = document.createElementNS(NS, 'path'); p.setAttribute('d', wavePath(peaks)); s.append(p); return s; };
    wave.querySelector(':scope > .dp__line')?.replaceWith(svg(''));
    on.querySelector('.dp__line')?.replaceWith(svg('dp__bars--on'));
    el.classList.remove('dp--flat');
  } catch { /* the plain line stays */ }
}
function wListen() {
  window.addEventListener('message', (e) => {
    if (!w || e.origin !== W_ORIGIN || e.source !== w.frame.contentWindow || typeof e.data !== 'string' || e.data.length > 20000) return;
    let m: { method?: unknown; value?: any };
    try { m = JSON.parse(e.data); } catch { return; }
    const el = w.el;
    switch (m.method) {
      case 'ready':
        w.ready = true;
        for (const ev of ['play', 'pause', 'finish', 'playProgress', 'error']) wSend('addEventListener', ev);
        wSend('getDuration'); wSend('getCurrentSound');
        if (w.at) wSend('seekTo', Math.round(w.at * 1000));
        if (w.want) { wSend('play'); wWatch(); }
        break;
      case 'getDuration': {
        const ms = Number(m.value);
        if (ms > 0 && Number.isFinite(ms)) {
          el.dataset.ms = String(Math.round(ms));
          const tot = el.querySelector('[data-tot]'); if (tot) tot.textContent = ' / ' + clock(ms);
          el.querySelector('[data-seek]')?.setAttribute('aria-valuemax', String(Math.round(ms / 1000)));
        }
        break;
      }
      case 'getCurrentSound': {
        const s = m.value;
        if (!s || typeof s !== 'object') break;
        const by = el.querySelector('[data-from-by]'), name = typeof s.user?.username === 'string' ? s.user.username.slice(0, 80) : '';
        if (by && name) by.textContent = ' · ' + name;
        void wWave(el, s.waveform_url);
        break;
      }
      case 'play': w.playing = true; w.want = true; clearTimeout(w.timer); { const er = el.querySelector<HTMLElement>('[data-err]'); if (er) er.hidden = true; } state(el, 'playing'); break;
      case 'pause': w.playing = false; if (el.dataset.state !== 'error') state(el, 'paused'); break;
      case 'finish': w.playing = false; w.want = false; pos.set(el, 0); paint(el, 0); state(el, 'idle'); break;
      case 'playProgress': {
        const ms = Number(m.value?.currentPosition);
        if (Number.isFinite(ms) && !('scrub' in el.dataset)) { pos.set(el, ms / 1000); paint(el, ms / 1000); }
        break;
      }
      case 'error': clearTimeout(w.timer); w.playing = false; fail(el, 'SoundCloud couldn’t play this. It may be private or removed.'); break;
    }
  });
}

function start(el: HTMLElement, at?: number) {
  if (el.dataset.widget) return wStart(el, at);
  closeFrame(); wStop();
  const a = ensureAudio();
  const err = el.querySelector<HTMLElement>('[data-err]');
  if (err) err.hidden = true;
  if (active !== el) {
    if (active) { a.pause(); active.removeAttribute('data-now'); state(active, pos.get(active) ? 'paused' : 'idle'); }
    active = el;
    el.setAttribute('data-now', '');
    a.src = el.dataset.src!;
    const from = at ?? pos.get(el) ?? 0;
    if (from > 0) a.addEventListener('loadedmetadata', () => { try { a.currentTime = from; } catch { /* not seekable yet */ } }, { once: true });
    if ('mediaSession' in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title: el.dataset.title || 'Demo', artist: el.dataset.by || '', album: 'Opus Demos' });
  } else if (at != null) a.currentTime = at;
  state(el, 'loading');
  a.play().catch((e: DOMException) => { if (e.name !== 'AbortError' && active === el && a.paused && !a.error) state(el, 'paused'); });
}

function toggle(el: HTMLElement) {
  if (el.dataset.widget) return wToggle(el);
  if (active === el && audio && !audio.paused) audio.pause();
  else if (el.dataset.state === 'error') retry(el);
  else start(el);
}

/** Load it again from the start of the problem: same place, fresh request. */
function retry(el: HTMLElement) {
  const t = pos.get(el) ?? 0;
  if (w && w.el === el) wStop();
  if (active === el) { audio?.pause(); active = null; }
  pos.set(el, t);
  start(el, t);
}

function seekTo(el: HTMLElement, sec: number, play: boolean) {
  const d = durOf(el);
  const t = Math.min(Math.max(0, sec), Math.max(0, d - 0.25));
  pos.set(el, t); paint(el, t);
  if (el.dataset.widget) { if (w && w.el === el) wSend('seekTo', Math.round(t * 1000)); else if (play) wStart(el, t); return; }
  if (active === el && audio) audio.currentTime = t;
  else if (play) start(el, t);
}

/** Switching version: carry the listening position across and keep playing if it was playing, so two versions can be compared by ear. */
export function carryOver(from: HTMLElement | null, to: HTMLElement | null) {
  if (!to || !from || from === to) return;
  const wasPlaying = active === from && !!audio && !audio.paused;
  const t = active === from && audio ? audio.currentTime : pos.get(from) ?? 0;
  if (wasPlaying) start(to, t);
  else { pos.set(to, t); paint(to, t); }
}
/** Stop whatever is playing (used when a player is taken off screen). */
export function pauseAll() { audio?.pause(); if (w) { w.want = false; wSend('pause'); } }

const fraction = (seek: HTMLElement, x: number) => { const r = seek.getBoundingClientRect(); return r.width ? Math.min(1, Math.max(0, (x - r.left) / r.width)) : 0; };

let wired = false;
/** Wires every player on the page, now and any added later (the listeners are on the document). */
export function initPlayers() {
  if (wired) return;
  wired = true;
  wListen();
  document.addEventListener('click', (e) => {
    const t = e.target as Element;
    const ep = t.closest?.('[data-embed-play]');
    if (ep) { const slot = ep.closest('[data-link-player]')?.querySelector<HTMLElement>('[data-embed]'); if (slot) openFrame(slot); return; }
    const r = t.closest?.('[data-retry]');
    if (r) { const el = r.closest<HTMLElement>('[data-player]'); if (el) retry(el); return; }
    const b = t.closest?.('[data-play]');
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
    el.dataset.scrub = '';
    paint(el, fraction(seek, e.clientX) * durOf(el));
  });
  document.addEventListener('pointermove', (e) => {
    if (drag) paint(drag.el, fraction(drag.seek, e.clientX) * durOf(drag.el));
    else {
      const seek = (e.target as Element).closest?.<HTMLElement>('[data-seek]');
      if (seek && e.pointerType === 'mouse') seek.style.setProperty('--h', (fraction(seek, e.clientX) * 100).toFixed(1) + '%');
    }
  });
  const drop = (e: PointerEvent, go: boolean) => {
    if (!drag) return;
    const { el, seek } = drag; drag = null; delete el.dataset.scrub;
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
