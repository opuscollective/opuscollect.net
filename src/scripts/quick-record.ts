/**
 * Record idea: a voice memo, then the ordinary upload page. The browser asks for the microphone the first time; recording
 * is always visible (the dot, the clock, the level) and the microphone is released the moment it stops or the sheet
 * closes. The take stays in this browser until the member uses it: nothing reaches Opus from here. The strokes are the
 * measured loudness of what was just heard.
 */
import { toInt16, wavHeader } from '@/lib/wav';
import { clock } from '@/lib/demos';
import { dropFile, holdFile } from './hand-off';
import { toast } from './ui';
import capture from './capture-worklet.js?url&no-inline';

const MAX_MS = 5 * 60_000;
interface Options { now: boolean; uid: string; say(text: string): void; use(file: File): void }

/** Draws the recorder into `body`. Returns what puts it away. */
export function record(body: HTMLElement, o: Options): () => void {
  body.innerHTML = '<div class="qa-rec" data-s="idle"><canvas class="qa-rec__w" aria-hidden="true"></canvas><p class="qa-rec__t"><i aria-hidden="true"></i><span data-t>0:00</span></p><p class="qa-note" data-n>Only you hear it until you decide otherwise.</p><div class="qa-rec__b"><button type="button" class="btn-app btn-app--ghost" data-redo hidden>Record again</button><button type="button" class="qa-rec__go" data-go aria-label="Record"><i aria-hidden="true"></i></button><button type="button" class="btn-app" data-use hidden>Continue</button></div></div>';
  const box = body.firstElementChild as HTMLElement, q = <T extends HTMLElement>(s: string) => body.querySelector<T>(s)!;
  const cv = q<HTMLCanvasElement>('canvas'), time = q('[data-t]'), note = q('[data-n]'), btn = q<HTMLButtonElement>('[data-go]'), redo = q<HTMLButtonElement>('[data-redo]'), use = q<HTMLButtonElement>('[data-use]');
  let ctx: AudioContext | null = null, mic: MediaStream | null = null, chunks: Int16Array<ArrayBuffer>[] = [], samples = 0, rate = 48_000, peak = 0, peaks: number[] = [], frame = 0, last = 0, gone = false;
  let take: File | null = null, url = '', player: HTMLAudioElement | null = null, used = false;

  const draw = (at = 1) => {
    const w = cv.clientWidth, h = cv.clientHeight, d = devicePixelRatio || 1; if (!w) return;
    if (cv.width !== Math.round(w * d)) { cv.width = Math.round(w * d); cv.height = Math.round(h * d); }
    const g = cv.getContext('2d')!, ink = getComputedStyle(cv).color, step = 5, n = Math.floor(w / step);
    g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h); g.fillStyle = ink;
    // While recording: the last few seconds, newest at the right. After: the whole take, played part brighter.
    const live = box.dataset.s === 'on', show = live ? peaks.slice(-n) : Array.from({ length: Math.min(n, peaks.length) }, (_, i, ) => Math.max(...peaks.slice(Math.floor((i * peaks.length) / Math.min(n, peaks.length)), Math.max(Math.floor((i * peaks.length) / Math.min(n, peaks.length)) + 1, Math.floor(((i + 1) * peaks.length) / Math.min(n, peaks.length))))));
    const x0 = live ? w - show.length * step : (w - show.length * step) / 2;
    show.forEach((p, i) => { const y = Math.max(2, Math.sqrt(p) * h); g.globalAlpha = live || i / show.length <= at ? 1 : 0.35; g.fillRect(x0 + i * step, (h - y) / 2, 2, y); });
  };
  const state = (s: 'idle' | 'asking' | 'on' | 'done') => {
    box.dataset.s = s; btn.setAttribute('aria-label', s === 'on' ? 'Stop' : s === 'done' ? 'Play' : 'Record');
    redo.hidden = use.hidden = s !== 'done'; btn.disabled = s === 'asking';
  };
  const release = () => { cancelAnimationFrame(frame); mic?.getTracks().forEach((t) => t.stop()); mic = null; void ctx?.close().catch(() => undefined); ctx = null; };
  const tick = () => {
    const ms = (samples / rate) * 1000; time.textContent = clock(ms);
    if (performance.now() - last > 60) { last = performance.now(); peaks.push(peak); peak = 0; draw(); }
    if (ms >= MAX_MS) { finish(); toast('Five minutes is the most for one idea.'); return; }
    frame = requestAnimationFrame(tick);
  };
  async function start() {
    player?.pause(); if (url) URL.revokeObjectURL(url); url = ''; take = null; player = null; chunks = []; samples = 0; peaks = []; peak = 0; time.textContent = '0:00';
    void dropFile(); state('asking'); note.textContent = 'Allow the microphone to record.';
    try {
      // The room as it is: a voice call's clean-up would eat a guitar or a held note.
      mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      if (gone) { release(); return; }
      ctx = new AudioContext(); rate = ctx.sampleRate;
      await ctx.audioWorklet.addModule(capture);
      if (gone || !ctx) { release(); return; }
      const node = new AudioWorkletNode(ctx, 'opus-capture', { numberOfOutputs: 1, channelCount: 1, channelCountMode: 'explicit' });
      node.port.onmessage = (e: MessageEvent<Float32Array>) => { if (box.dataset.s !== 'on') return; const x = e.data; for (let i = 0; i < x.length; i += 4) { const v = Math.abs(x[i]!); if (v > peak) peak = v; } chunks.push(toInt16(x) as Int16Array<ArrayBuffer>); samples += x.length; };
      const quiet = ctx.createGain(); quiet.gain.value = 0; // never played back into the room
      ctx.createMediaStreamSource(mic).connect(node); node.connect(quiet); quiet.connect(ctx.destination);
      await ctx.resume();
      mic.getAudioTracks()[0]?.addEventListener('ended', () => { if (box.dataset.s === 'on') finish(); });
      state('on'); note.textContent = 'Recording'; o.say('Recording'); last = performance.now(); tick(); btn.focus({ preventScroll: true });
    } catch (e) {
      release(); state('idle'); const no = (e as Error).name;
      note.textContent = no === 'NotAllowedError' || no === 'SecurityError' ? 'The microphone is off for Opus. Turn it on in your browser’s settings for this site, then press Record.' : no === 'NotFoundError' ? 'No microphone was found.' : 'Recording didn’t start. Try again.';
      o.say(note.textContent);
    }
  }
  function finish() {
    if (box.dataset.s !== 'on') return;
    release();
    if (samples < rate / 4) { state('idle'); peaks = []; draw(); note.textContent = 'That was too short. Press Record to try again.'; o.say(note.textContent); return; }
    const day = new Date().toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).replace(/[:]/g, '.');
    take = new File([wavHeader(samples, rate), ...chunks], 'Idea ' + day.replace(/[\u202f,]/g, ' ').replace(/ +/g, ' ') + '.wav', { type: 'audio/wav' }); chunks = [];
    void holdFile(o.uid, take).catch(() => undefined);
    state('done'); draw(); note.textContent = 'Name it and choose who can hear it next.'; o.say('Recorded, ' + time.textContent); if (!gone) use.focus({ preventScroll: true });
  }
  function play() {
    if (!take) return;
    if (!player) { url = URL.createObjectURL(take); player = document.createElement('audio'); player.src = url; player.onended = player.onpause = () => { box.classList.remove('is-playing'); btn.setAttribute('aria-label', 'Play'); if (player?.ended) draw(); }; }
    if (!player.paused) { player.pause(); return; }
    document.querySelectorAll('audio').forEach((a) => a.pause()); (window as unknown as { opusPlayer?: { pause?: () => void } }).opusPlayer?.pause?.();
    void player.play(); box.classList.add('is-playing'); btn.setAttribute('aria-label', 'Pause');
    const run = () => { if (!player || player.paused) return; draw(player.currentTime / (player.duration || 1)); requestAnimationFrame(run); }; run();
  }
  btn.addEventListener('click', () => { const s = box.dataset.s; if (s === 'on') finish(); else if (s === 'done') play(); else void start(); });
  redo.addEventListener('click', () => void start());
  use.addEventListener('click', () => { if (!take) return; used = true; use.setAttribute('data-busy', ''); player?.pause(); o.use(take); });
  if (o.now) void start(); else btn.focus({ preventScroll: true });
  return () => {
    if (gone) return; gone = true;
    const on = box.dataset.s === 'on'; if (on) finish(); release(); player?.pause(); if (url) setTimeout(() => URL.revokeObjectURL(url), 1000);
    // Closed without choosing: the idea isn't lost by a stray tap.
    if (take && !used) toast('Your recording is kept here for 30 minutes.', { ms: 8000, action: { label: 'Continue', run: () => { location.href = '/sounds/new?kind=demo&file=1'; } } });
  };
}
