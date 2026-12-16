/**
 * The Opus sound card (PROPOSAL, playground /lab/player): one audio engine for the page and one reusable card.
 * Rules: src/lib/sound.ts. Waveform: ./wave.ts. Look: src/styles/sound.css. Motion follows the Motion setting.
 *
 *   mountSound(host, sound)   host carries data-comp="axis" (Signature) and data-size (post | compact | mini), and
 *                             data-wave (bar, the default | precision | continuous | line). The earlier compositions (console | atmos |
 *                             line) and data-size="track" remain for the playground's comparison only.
 *                             One material: frosted glass, which follows the theme.
 *   engine                    one <audio> for every card: one sound at a time, positions remembered per sound,
 *                             continuous playback through the queue the playing card was given
 *
 * The card never invents a waveform: no measurement is a flat line. Light follows the measured loudness of the moment
 * being played (no analyser on the audio element, so it also works for audio the browser may not read, such as a provider's).
 */
import { deepen, energyAt, fmtTime, lightField, paletteFrom, seekKey, spokenTime, veilFor, type Palette, type Peaks } from '@/lib/sound';
import { mode } from '@/scripts/motion/core';
import { soundArtUrl, type SoundKind } from '@/lib/sound-art';
import { Wave, type WaveStyle } from './wave';

export interface Sound {
  id: string; src: string; title: string; by: string;
  /** In the app: where the title and the name lead (the sound's own page, the person's profile). */
  href?: string; byHref?: string;
  art?: string | null;
  /** What kind of sound it is. With no cover of its own, this picks the family its automatic artwork is drawn from. */
  kind?: SoundKind;
  duration: number;
  peaks: Peaks | null;
  /** Shown only where relevant: "84 BPM", "F major", "Demo", "Open to collaborate". */
  meta?: string[];
  /** Who can hear it, said quietly: "Only you", "Connections". */
  note?: string;
  loop?: boolean;
  /** An outside provider's credit, kept visible wherever its audio plays. */
  credit?: { label: string; href?: string };
}

// ---- The engine

class Engine extends EventTarget {
  readonly audio = new Audio();
  current: Sound | null = null;
  playing = false;
  continuous = true;
  /** Why the current sound would not play, in words for the card. */
  failed: { id: string; msg: string } | null = null;
  /** Playing was asked for and the audio has not arrived yet. */
  waiting = false;
  private queue: () => Sound[] = () => [];
  private at = new Map<string, number>();

  constructor() {
    super();
    const a = this.audio;
    a.preload = 'metadata';
    a.addEventListener('play', () => this.set(true));
    a.addEventListener('pause', () => { this.wait(false); this.set(false); });
    a.addEventListener('waiting', () => this.wait(!a.paused));
    a.addEventListener('playing', () => this.wait(false));
    a.addEventListener('error', () => {
      const s = this.current;
      if (!s || !a.getAttribute('src')) return;
      // Ask why: signed out, no longer allowed, or a file type this browser can't play.
      const lost = 'It didn’t load. Check your connection and try again.';
      fetch(s.src, { headers: { range: 'bytes=0-0' }, credentials: 'same-origin' })
        .then((r) => (r.status === 401 ? 'Sign in to listen.' : r.status === 403 || r.status === 404 ? 'This is no longer available to you.' : r.ok ? 'This browser can’t play this file type.' : lost), () => lost)
        .then((msg) => { if (this.current?.id !== s.id) return; this.failed = { id: s.id, msg }; this.waiting = false; this.playing = false; this.dispatchEvent(new Event('change')); });
    });
    // One sound at a time across the page, the older Demo player included (src/scripts/demo-player.ts).
    document.addEventListener('opus:audio', (e) => { if ((e as CustomEvent).detail !== 'sound' && this.playing) this.pause(); });
    if ('mediaSession' in navigator) {
      navigator.mediaSession.setActionHandler('play', () => { if (this.current) this.play(this.current); });
      navigator.mediaSession.setActionHandler('pause', () => this.pause());
      navigator.mediaSession.setActionHandler('seekto', (d) => { if (d.seekTime != null && this.current) this.seek(this.current, d.seekTime); });
    }
    a.addEventListener('ended', () => {
      if (this.current) this.at.set(this.current.id, 0);
      const next = this.continuous ? this.neighbour(1) : null;
      if (next) this.play(next); else { this.set(false); this.dispatchEvent(new Event('change')); }
    });
  }
  private wait(on: boolean): void { if (this.waiting !== on) { this.waiting = on; this.dispatchEvent(new Event('change')); } }
  private set(on: boolean): void { if (this.playing !== on) { this.playing = on; this.dispatchEvent(new Event('change')); } }
  private remember(): void { if (this.current && !this.audio.ended && this.audio.readyState > 0) this.at.set(this.current.id, this.audio.currentTime); }

  duration(s: Sound): number { const d = this.current?.id === s.id ? this.audio.duration : NaN; return Number.isFinite(d) && d > 0 ? d : s.duration; }
  time(s: Sound): number {
    if (this.current?.id !== s.id) return this.at.get(s.id) ?? 0;
    // Until the file's length is known the element can't be moved: the asked-for place stands in.
    return this.audio.readyState > 0 ? this.audio.currentTime : (this.at.get(s.id) ?? 0);
  }
  neighbour(step: 1 | -1): Sound | null {
    const q = this.queue(), i = q.findIndex((s) => s.id === this.current?.id);
    return i < 0 ? null : (q[i + step] ?? null);
  }

  private load(s: Sound, queue?: () => Sound[]): void {
    if (queue) this.queue = queue;
    if (this.current?.id === s.id) return;
    this.remember();
    this.current = s;
    this.failed = null;
    if ('mediaSession' in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title: s.title, artist: s.by, album: 'Opus' });
    this.audio.loop = !!s.loop;
    this.audio.src = s.src;
    // The place is read when the file is ready, so a seek made while it loads is kept.
    this.audio.addEventListener('loadedmetadata', () => {
      const from = this.current?.id === s.id ? (this.at.get(s.id) ?? 0) : 0;
      if (from > 0) this.audio.currentTime = from;
    }, { once: true });
    this.dispatchEvent(new Event('change'));
  }
  play(s: Sound, queue?: () => Sound[]): void {
    // Pressing play on a sound that failed asks for it again, from where it was.
    if (this.failed?.id === s.id) { this.failed = null; this.current = null; }
    document.dispatchEvent(new CustomEvent('opus:audio', { detail: 'sound' }));
    this.load(s, queue);
    if (this.audio.readyState < 3) this.wait(true);
    void this.audio.play().catch(() => { this.wait(false); this.set(false); });
  }
  pause(): void { this.remember(); this.audio.pause(); }
  toggle(s: Sound, queue?: () => Sound[]): void { if (this.current?.id === s.id && this.playing) this.pause(); else this.play(s, queue); }
  seek(s: Sound, seconds: number, queue?: () => Sound[]): void {
    this.at.set(s.id, seconds);
    if (this.current?.id !== s.id) { this.play(s, queue); return; }
    if (this.audio.readyState > 0) this.audio.currentTime = seconds;
    this.dispatchEvent(new Event('change'));
  }
  /** Another take of the same thing (a Demo's versions): the listening place moves across, and it keeps playing if it was. */
  carry(from: Sound, to: Sound, queue?: () => Sound[]): void {
    if (from.id === to.id) return;
    const on = this.current?.id === from.id && this.playing, t = this.time(from);
    this.remember();
    this.at.set(to.id, Math.max(0, Math.min(t, to.duration - 0.25)));
    if (on) this.play(to, queue); else this.dispatchEvent(new Event('change'));
  }
  stop(): void { this.pause(); this.current = null; this.audio.removeAttribute('src'); this.audio.load(); this.dispatchEvent(new Event('change')); }
  /** A sound whose file changed (the playground's "your own audio"): forget where it was. */
  forget(id: string): void { this.at.delete(id); if (this.current?.id === id) this.stop(); }
}
export const engine = new Engine();

// ---- One loop for every card that has something moving. Idle cards cost nothing.

const moving = new Set<SoundCard>();
let last = 0, looping = false;
function loop(now: number): void {
  const dt = Math.min(0.05, (now - last) / 1000 || 0.016); last = now;
  for (const c of moving) if (!c.frame(dt)) moving.delete(c);
  if (moving.size) requestAnimationFrame(loop); else looping = false;
}
function wake(c: SoundCard): void {
  moving.add(c);
  if (!looping) { looping = true; last = performance.now(); requestAnimationFrame(loop); }
}

// ---- The card

const PLAY = [[8.5, 5, 14, 8.5, 14, 15.5, 8.5, 19], [14, 8.5, 19.5, 12, 19.5, 12, 14, 15.5]];
const PAUSE = [[7, 5, 10.6, 5, 10.6, 19, 7, 19], [13.4, 5, 17, 5, 17, 19, 13.4, 19]];
const pathOf = (a: number[], b: number[], t: number) => {
  const p = a.map((v, i) => Math.round((v + (b[i]! - v) * t) * 100) / 100);
  return 'M' + p[0] + ' ' + p[1] + 'L' + p[2] + ' ' + p[3] + 'L' + p[4] + ' ' + p[5] + 'L' + p[6] + ' ' + p[7] + 'Z';
};
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag); e.className = cls; if (text != null) e.textContent = text; return e;
};
const NEUTRAL: Palette = { colors: [], mean: [128, 128, 132], luma: 0.5, vivid: false };
const paletteCache = new Map<string, Palette>();
/** The picture a sound shows: its own cover, else the artwork drawn for it (the same every time, from its id and its measurement). */
const drawn = new Map<string, string>();
export function artOf(s: Sound): string {
  if (s.art) return s.art;
  const key = (s.kind ?? 'demo') + '|' + s.id + '|' + (s.peaks ? s.peaks.n : 0);
  let url = drawn.get(key);
  if (!url) { url = soundArtUrl(s.kind ?? 'demo', s.id, s.peaks); drawn.set(key, url); }
  return url;
}

export class SoundCard {
  sound: Sound;
  readonly wave: Wave;
  queue: () => Sound[] = () => [this.sound];
  private parts: Record<string, HTMLElement> = {};
  private glyph: SVGPathElement[] = [];
  private ambArt: HTMLCanvasElement;
  private palette: Palette = NEUTRAL;
  private glyphT = 0; private phase = Math.random() * 20; private vel = 0; private energy = 0;
  private shown = 0; private glowAt = { x: 0, y: 0, ok: false };
  private revealFrom = -1; private revealMs = 900; private sheenAt = -1;
  private scrub: number | null = null;
  private wasPlaying = false;
  private off: Array<() => void> = [];

  constructor(readonly host: HTMLElement, sound: Sound) {
    this.sound = sound;
    host.classList.add('snd');
    host.innerHTML = '';
    const p = this.parts, add = <T extends HTMLElement>(name: string, node: T, to: HTMLElement = host): T => { p[name] = node; to.append(node); return node; };

    const amb = add('amb', el('div', 'snd__amb')); amb.setAttribute('aria-hidden', 'true');
    this.ambArt = document.createElement('canvas'); this.ambArt.className = 'snd__amb-art'; this.ambArt.width = this.ambArt.height = 24; amb.append(this.ambArt);
    add('light', el('i', 'snd__amb-light'), amb);
    add('glow', el('i', 'snd__amb-glow'), amb);
    add('glass', el('div', 'snd__glass')).setAttribute('aria-hidden', 'true');

    const body = add('body', el('div', 'snd__body'));
    const art = add('art', el('div', 'snd__art'), body);
    add('img', document.createElement('img'), art).setAttribute('alt', '');
    add('ok', el('span', 'snd__ok'), art).innerHTML = '<svg viewBox="0 0 100 100" aria-hidden="true"><circle class="snd__ok-ring" cx="50" cy="50" r="42" pathLength="1" transform="rotate(-90 50 50)"/><path class="snd__ok-check" d="M31 52 L44 65 L70 37" pathLength="1"/></svg>';

    const id = add('id', el('div', 'snd__id'), body);
    add('title', el('h3', 'snd__title'), id);
    add('by', el('p', 'snd__by'), id);
    add('meta', el('p', 'snd__meta'), id);
    add('err', el('p', 'snd__err'), id).setAttribute('role', 'status');

    const play = add('play', el('button', 'snd__play'), body) as HTMLButtonElement;
    play.type = 'button';
    play.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path/><path/></svg>';
    this.glyph = [...play.querySelectorAll('path')];

    const wv = add('wv', el('div', 'snd__wave'), body);
    wv.tabIndex = 0; wv.setAttribute('role', 'slider'); wv.setAttribute('aria-valuemin', '0');
    const canvas = document.createElement('canvas'); wv.append(canvas);
    add('tip', el('output', 'snd__tip'), wv).setAttribute('aria-hidden', 'true');
    this.wave = new Wave(canvas);

    add('now', el('span', 'snd__now', '0:00'), body);
    add('dur', el('span', 'snd__dur'), body);
    add('credit', el('a', 'snd__credit'), id);
    const next = add('next', el('button', 'snd__next'), body) as HTMLButtonElement;
    next.type = 'button'; next.setAttribute('aria-label', 'Next'); next.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 5.5 15 12l-9 6.5zM16.5 5.5h2v13h-2z"/></svg>';
    const close = add('close', el('button', 'snd__close'), body) as HTMLButtonElement;
    close.type = 'button'; close.setAttribute('aria-label', 'Close player'); close.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';

    play.addEventListener('click', () => engine.toggle(this.sound, this.queue));
    next.addEventListener('click', () => { const n = engine.neighbour(1); if (n) engine.play(n); });
    close.addEventListener('click', () => engine.stop());
    this.bindSeek(wv);

    const onChange = () => this.sync();
    engine.addEventListener('change', onChange);
    this.off.push(() => engine.removeEventListener('change', onChange));
    const ro = new ResizeObserver(() => { this.glowAt.ok = false; if (this.wave.measure()) this.wave.draw(); });
    ro.observe(canvas); ro.observe(host);
    this.off.push(() => ro.disconnect());

    this.setSound(sound);
  }

  destroy(): void { this.off.forEach((f) => f()); moving.delete(this); }

  private get current(): boolean { return engine.current?.id === this.sound.id; }
  private get playing(): boolean { return this.current && engine.playing; }
  get duration(): number { return engine.duration(this.sound); }

  /** `swap`: a different sound takes this card's place (the persistent player, a queue): the new one arrives, it does not cut. */
  setSound(s: Sound, o: { reveal?: boolean; swap?: boolean } = {}): void {
    const changed = this.sound.id !== s.id;
    this.sound = s;
    const p = this.parts;
    const linked = (node: HTMLElement, text: string, href?: string) => {
      if (!href) { node.textContent = text; return; }
      const a = document.createElement('a'); a.href = href; a.textContent = text; node.replaceChildren(a);
    };
    linked(p.title!, s.title, s.href);
    linked(p.by!, s.by, s.byHref); p.by!.hidden = !s.by;
    const meta = p.meta!; meta.textContent = (s.meta ?? []).join(' · ');
    if (s.note) { const n = el('span', 'snd__note', s.note); if (meta.textContent) meta.append(' · '); meta.append(n); }
    meta.hidden = !meta.textContent;
    const credit = p.credit as HTMLAnchorElement;
    credit.hidden = !s.credit; credit.textContent = s.credit?.label ?? '';
    if (s.credit?.href) { credit.href = s.credit.href; credit.target = '_blank'; credit.rel = 'noopener'; } else credit.removeAttribute('href');
    p.dur!.textContent = fmtTime(s.duration);
    p.play!.setAttribute('aria-label', 'Play ' + s.title);
    p.wv!.setAttribute('aria-label', 'Position in ' + s.title);
    this.wave.setPeaks(s.peaks);
    this.wave.setStyle((this.host.dataset.wave as WaveStyle) || 'bar');
    // Its own cover, or the one drawn for it. Either way it is a picture, and the light is read from it.
    const art = artOf(s);
    this.host.dataset.art = s.art ? 'yes' : 'auto';
    const img = p.img as HTMLImageElement;
    if (img.getAttribute('src') !== art) img.src = art;
    this.host.style.setProperty('--art', 'url("' + art + '")');
    this.light();
    const d = this.duration;
    this.shown = d ? Math.min(1, engine.time(s) / d) : 0;
    this.glowAt.ok = false;
    if (o.swap && changed && mode() === 'full') {
      const arrive = { duration: 360, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' };
      p.id!.animate([{ opacity: 0, transform: 'translateY(5px)' }, { opacity: 1, transform: 'none' }], arrive);
      p.art!.animate([{ opacity: 0, transform: 'scale(0.94)' }, { opacity: 1, transform: 'none' }], arrive);
      p.amb!.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 700, easing: 'ease-out' });
      this.revealIn(620);
    } else if (o.reveal) this.revealIn(); else { this.wave.reveal = 1; this.revealFrom = -1; }
    this.sync();
  }

  /** Scheme, glass density and light. Call again when the theme or the glass changes. */
  refresh(): void { this.light(); if (this.wave.measure()) this.wave.touch(); this.wave.draw(); }
  setWave(style: WaveStyle, gap?: number): void {
    this.host.dataset.wave = style; this.wave.setStyle(style);
    if (gap) this.wave.setGap(gap);
    if (this.wave.measure()) this.wave.touch();
    this.revealIn(520);
  }

  private scheme(): 'dark' | 'light' {
    return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
  }

  private light(): void {
    const s = this.sound, host = this.host, scheme = this.scheme();
    host.dataset.scheme = scheme;
    const apply = (pal: Palette, fieldLuma?: number) => {
      this.palette = pal;
      const c = pal.vivid ? pal.colors : [];
      const tone = (i: number): string => {
        const v = c[i] ?? c[0];
        if (v) return deepen(v, scheme === 'dark' ? 205 : 240).join(' ');
        const g = scheme === 'dark' ? [208 - i * 26, 212 - i * 26, 220 - i * 24] : [150 + i * 22, 154 + i * 22, 162 + i * 20]; // silver, never a tint
        return g.join(' ');
      };
      host.style.setProperty('--c1', tone(0)); host.style.setProperty('--c2', tone(1)); host.style.setProperty('--c3', tone(2));
      this.wave.tint = [tone(0), tone(1)];
      host.style.setProperty('--snd-veil', String(veilFor(fieldLuma ?? pal.luma, scheme)));
      host.dataset.vivid = pal.vivid ? 'yes' : 'no';
    };
    const ctx = this.ambArt.getContext('2d', { willReadFrequently: true })!;
    const art = artOf(s);
    const known = paletteCache.get(art);
    const img = this.parts.img as HTMLImageElement;
    const read = () => {
      if (this.sound !== s) return;
      try {
        ctx.drawImage(img, 0, 0, 24, 24);
        const px = ctx.getImageData(0, 0, 24, 24), pal = known ?? paletteFrom(px.data);
        paletteCache.set(art, pal);
        let luma: number | undefined;
        if (pal.vivid) { luma = lightField(px.data, 24, pal.colors[0]!, scheme === 'dark' ? 176 : 240); ctx.putImageData(px, 0, 0); }
        apply(pal, luma);
      } catch { apply(known ?? NEUTRAL); }
    };
    if (known) apply(known);
    if (img.complete && img.naturalWidth) read(); else img.addEventListener('load', read, { once: true });
  }

  /** The waveform opens from a flat line, left to right. Reduced or Off: it is simply there. */
  revealIn(ms = 900): void {
    if (mode() !== 'full') { this.wave.reveal = 1; this.wave.touch(); this.wave.draw(); return; }
    this.revealMs = ms; this.revealFrom = performance.now(); this.wave.reveal = 0; wake(this);
  }
  /** Hold the waveform shut (an upload that is not published yet). */
  flat(): void { this.revealFrom = -1; this.wave.reveal = 0; this.wave.touch(); this.wave.draw(); }

  private sync(): void {
    const playing = this.playing, host = this.host;
    const failed = engine.failed?.id === this.sound.id ? engine.failed.msg : '';
    host.dataset.state = failed ? 'error' : playing ? 'playing' : this.current ? 'paused' : 'idle';
    host.toggleAttribute('data-busy', this.current && engine.waiting && !failed);
    const err = this.parts.err!;
    if (err.textContent !== failed) err.textContent = failed;
    err.hidden = !failed;
    this.parts.play!.setAttribute('aria-pressed', String(playing));
    this.parts.play!.setAttribute('aria-label', (playing ? 'Pause ' : 'Play ') + this.sound.title);
    if (playing && !this.wasPlaying && mode() === 'full' && engine.time(this.sound) > 1) this.sheenAt = performance.now();
    this.wasPlaying = playing;
    this.readout();
    wake(this);
  }

  private readout(): void {
    const d = this.duration, t = this.scrub != null ? this.scrub * d : engine.time(this.sound), wv = this.parts.wv!;
    this.parts.now!.textContent = fmtTime(t);
    this.parts.dur!.textContent = fmtTime(d);
    wv.setAttribute('aria-valuemax', String(Math.round(d)));
    wv.setAttribute('aria-valuenow', String(Math.round(t)));
    wv.setAttribute('aria-valuetext', spokenTime(t, d));
  }

  /** One frame. Returns false when nothing is moving any more. */
  frame(dt: number): boolean {
    const m = mode(), playing = this.playing, d = this.duration, now = performance.now();
    const target = this.scrub ?? (d ? Math.min(1, engine.time(this.sound) / d) : 0);
    let busy = playing || this.scrub != null;
    // A jump (a tap on the waveform, a key) is travelled, quickly; playback and a dragging finger are followed exactly.
    const gap = target - this.shown;
    if (this.scrub != null || m !== 'full' || Math.abs(gap) < 0.006) this.shown = target;
    else { this.shown += gap * Math.min(1, dt * 16); busy = true; }
    const pos = this.shown;

    // Play becomes pause: the triangle's two halves straighten into the bars.
    const gt = playing ? 1 : 0;
    if (this.glyphT !== gt) {
      this.glyphT = m === 'full' ? Math.max(0, Math.min(1, this.glyphT + (gt ? 1 : -1) * dt * 5.5)) : gt;
      busy = true;
    }
    const e = this.glyphT, k = e * e * (3 - 2 * e);
    this.glyph[0]!.setAttribute('d', pathOf(PLAY[0]!, PAUSE[0]!, k)); this.glyph[1]!.setAttribute('d', pathOf(PLAY[1]!, PAUSE[1]!, k));

    // Light follows the loudness of the moment; when the sound stops it settles, it does not cut.
    const loud = playing && this.sound.peaks ? Math.min(1, energyAt(this.sound.peaks, pos) * 2.4) : 0;
    this.energy += (loud - this.energy) * Math.min(1, dt * 7);
    const glowTo = playing ? (m === 'full' ? 0.3 + this.energy * 0.7 : 0.5) : 0;
    this.wave.glow += (glowTo - this.wave.glow) * Math.min(1, dt * (playing ? 9 : 3.2));
    if (Math.abs(glowTo - this.wave.glow) > 0.004) busy = true; else this.wave.glow = glowTo;

    // The artwork's light drifts while it plays and comes to rest over about a second when it pauses.
    const velTo = playing && m === 'full' ? 1 : 0;
    this.vel += (velTo - this.vel) * Math.min(1, dt * (playing ? 1.6 : 2.4));
    if (this.vel > 0.004) {
      this.phase += dt * this.vel; busy = true;
      const ph = this.phase, lift = this.energy * this.vel;
      this.ambArt.style.transform = 'translate3d(' + (Math.sin(ph * 0.31) * 3.2).toFixed(2) + '%,' + (Math.cos(ph * 0.23) * 2.6).toFixed(2) + '%,0) scale(' + (1.06 + lift * 0.05).toFixed(3) + ') rotate(' + (Math.sin(ph * 0.17) * 5).toFixed(2) + 'deg)';
      const l = this.parts.light!;
      l.style.transform = 'translate3d(' + (Math.cos(ph * 0.27) * -4).toFixed(2) + '%,' + (Math.sin(ph * 0.21) * 3).toFixed(2) + '%,0) scale(' + (1 + lift * 0.08).toFixed(3) + ')';
      l.style.opacity = (0.62 + lift * 0.38).toFixed(3);
    }
    // The music lights the glass from within: one light under the glass, standing at the playhead.
    const g = this.parts.glow!;
    if (this.vel > 0.004 || this.scrub != null && this.current) {
      if (!this.glowAt.ok) this.placeGlow();
      const lit = Math.max(this.vel, 0) * (0.3 + this.energy * 0.7);
      g.style.transform = 'translate3d(' + (this.glowAt.x + this.wave.xOf(pos)).toFixed(1) + 'px,' + this.glowAt.y.toFixed(1) + 'px,0) scale(' + (0.9 + this.energy * 0.25).toFixed(3) + ')';
      g.style.opacity = (lit * (this.palette.vivid ? 1 : 0.55)).toFixed(3);
    } else if (g.style.opacity !== '0') g.style.opacity = '0';


    if (this.revealFrom >= 0) {
      const r = Math.min(1, (now - this.revealFrom) / this.revealMs);
      this.wave.reveal = r; busy = true;
      if (r >= 1) this.revealFrom = -1;
    }
    if (this.sheenAt >= 0) {
      const s = (now - this.sheenAt) / 700;
      this.wave.sheen = s <= 1 ? s : -1; busy = true;
      if (s > 1) this.sheenAt = -1;
    }
    this.wave.held = this.scrub != null; this.wave.animate = m === 'full'; this.wave.progress = pos; this.wave.live = this.vel > 0.004 ? this.vel : 0; this.wave.seconds = d;
    this.wave.draw(now);
    if (this.wave.busy) busy = true;
    if (playing || this.scrub != null) this.readout();
    return busy;
  }

  /** Where the waveform sits in the card, read once per layout (never per frame). */
  private placeGlow(): void {
    const h = this.host.getBoundingClientRect(), w = this.parts.wv!.getBoundingClientRect(), g = this.parts.glow!;
    const gw = Math.max(120, Math.min(380, h.width * 0.46)), gh = Math.max(90, h.height * 1.15);
    g.style.width = gw + 'px'; g.style.height = gh + 'px'; g.style.margin = -gh / 2 + 'px 0 0 ' + -gw / 2 + 'px';
    this.glowAt = { x: w.left - h.left, y: w.top - h.top + w.height / 2, ok: true };
  }

  private bindSeek(wv: HTMLElement): void {
    const tip = this.parts.tip!;
    const place = (frac: number) => {
      tip.textContent = fmtTime(frac * this.duration);
      tip.style.transform = 'translate3d(' + this.wave.xOf(frac).toFixed(1) + 'px,0,0) translateX(-50%)';
    };
    const fracOf = (ev: PointerEvent) => this.wave.at(ev.clientX - wv.getBoundingClientRect().left);
    let down = false, startX = 0, startY = 0, decided = false;
    wv.addEventListener('pointerdown', (ev) => {
      if (ev.button || this.host.dataset.pub === 'pending') return;
      down = true; decided = ev.pointerType === 'mouse'; startX = ev.clientX; startY = ev.clientY;
      if (decided) { wv.setPointerCapture(ev.pointerId); this.scrub = fracOf(ev); wv.dataset.scrub = ''; place(this.scrub); wake(this); }
    });
    wv.addEventListener('pointermove', (ev) => {
      if (!down) {
        if (ev.pointerType === 'mouse') { this.wave.hover = fracOf(ev); place(this.wave.hover); wv.dataset.hover = ''; wake(this); }
        return;
      }
      if (!decided) {
        // A finger: sideways scrubs, up and down is the page scrolling.
        const dx = Math.abs(ev.clientX - startX), dy = Math.abs(ev.clientY - startY);
        if (dy > 8 && dy > dx) { down = false; return; }
        if (dx < 6) return;
        decided = true; wv.setPointerCapture(ev.pointerId); wv.dataset.scrub = '';
      }
      this.scrub = fracOf(ev); this.wave.hover = null; place(this.scrub); wake(this);
    });
    const end = (ev: PointerEvent, commit: boolean) => {
      if (!down) return;
      down = false;
      const frac = this.scrub ?? (commit ? fracOf(ev) : null);
      this.scrub = null; delete wv.dataset.scrub;
      if (commit && frac != null) engine.seek(this.sound, frac * this.duration, this.queue);
      wake(this);
    };
    wv.addEventListener('pointerup', (ev) => end(ev, true));
    wv.addEventListener('pointercancel', (ev) => end(ev, false));
    wv.addEventListener('pointerleave', () => { this.wave.hover = null; delete wv.dataset.hover; wake(this); });
    wv.addEventListener('keydown', (ev) => {
      if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
      if (ev.key === ' ' || ev.key === 'Enter' || ev.key === 'k') { ev.preventDefault(); engine.toggle(this.sound, this.queue); return; }
      const to = seekKey(ev.key, ev.shiftKey, engine.time(this.sound), this.duration);
      if (to == null) return;
      ev.preventDefault();
      engine.seek(this.sound, Math.min(to, this.duration - 0.05), this.queue);
      this.readout(); wake(this);
    });
  }
}

export function mountSound(host: HTMLElement, sound: Sound, queue?: () => Sound[]): SoundCard {
  const card = new SoundCard(host, sound);
  if (queue) card.queue = queue;
  return card;
}

/** The persistent player: one card that follows whatever is playing. It fades; it never slides (it is glass over the page). */
export function mountMini(host: HTMLElement): { setWave(style: WaveStyle): void } {
  let card: SoundCard | null = null;
  host.dataset.size = 'mini'; host.dataset.comp = 'axis'; host.dataset.wave ||= 'bar'; host.dataset.dock = '';
  host.setAttribute('role', 'region'); host.setAttribute('aria-label', 'Now playing');
  const sync = () => {
    const s = engine.current;
    if (!s) { delete host.dataset.on; host.inert = true; return; }
    if (!card) card = new SoundCard(host, s); else if (card.sound.id !== s.id) card.setSound(s, { swap: true });
    host.dataset.on = ''; host.inert = false;
    (host.querySelector('.snd__next') as HTMLButtonElement).disabled = !engine.neighbour(1);
  };
  engine.addEventListener('change', sync);
  new MutationObserver(() => requestAnimationFrame(() => card?.refresh())).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  sync();
  return { setWave: (style) => { if (card) card.setWave(style); else host.dataset.wave = style; } };
}
