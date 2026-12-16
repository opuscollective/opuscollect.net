/**
 * Demo uploads from the browser: read the file's real length and waveform, then send it with progress.
 * The waveform is measured here (the Worker never decodes audio, so it costs nothing to run) from the decoded
 * samples: the loudest point of each of 160 slices. A file this browser can't decode is sent without one and
 * plays with a plain line instead.
 */
import { DEMO_AUDIO, DEMO_LIMITS, TYPE_BY_EXT } from '@/lib/demos';
import { measurePeaks, packPeaksUrl } from '@/lib/sound';

/** The audio type we will send: the browser's, else by the file's extension. '' = not an audio file we take. */
export function typeOf(file: File): string {
  const t = file.type.toLowerCase();
  if (DEMO_AUDIO[t]) return t;
  const ext = file.name.toLowerCase().split('.').pop() ?? '';
  return TYPE_BY_EXT[ext] ?? '';
}

/** A title from a file name: "my_song-v2 FINAL.mp3" becomes "my song v2 FINAL". */
export const titleFrom = (name: string) => name.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, DEMO_LIMITS.titleMax);

function lengthByElement(file: File): Promise<number> {
  return new Promise((resolve) => {
    const a = new Audio(), u = URL.createObjectURL(file);
    const done = (ms: number) => { URL.revokeObjectURL(u); resolve(ms); };
    a.preload = 'metadata';
    a.onloadedmetadata = () => done(Number.isFinite(a.duration) ? Math.round(a.duration * 1000) : 0);
    a.onerror = () => done(0);
    setTimeout(() => done(0), 8000);
    a.src = u;
  });
}

async function decode(buf: ArrayBuffer): Promise<AudioBuffer | null> {
  const W = window as unknown as { OfflineAudioContext?: typeof OfflineAudioContext; webkitOfflineAudioContext?: typeof OfflineAudioContext };
  const Ctx = W.OfflineAudioContext ?? W.webkitOfflineAudioContext;
  if (!Ctx) return null;
  // A low sample rate keeps a long file small in memory on phones; the shape of the waveform is the same.
  for (const rate of [8000, 22050, 44100]) {
    try { return await new Ctx(1, 1, rate).decodeAudioData(buf.slice(0)); } catch { /* try the next rate; some browsers refuse low ones */ }
  }
  return null;
}

export interface Measured { ms: number; peaks: string | null;
  /** The full measurement for the sound card: 2,000 slices of highest, lowest and loudness (src/lib/sound.ts). */
  wave?: string | null }
/** The file's length and its waveform. `ms` 0 means the browser couldn't read it at all. */
export async function measure(file: File): Promise<Measured> {
  let ms = 0, peaks: string | null = null, wave: string | null = null;
  try {
    const audio = await decode(await file.arrayBuffer());
    if (audio && audio.length > 0) {
      ms = Math.round(audio.duration * 1000);
      const n = DEMO_LIMITS.peaks, per = audio.length / n, step = Math.max(1, Math.floor(per / 2000));
      const out = new Array<number>(n).fill(0);
      for (let c = 0; c < Math.min(2, audio.numberOfChannels); c++) {
        const data = audio.getChannelData(c);
        for (let i = 0; i < n; i++) {
          let max = 0;
          for (let j = Math.floor(i * per), end = Math.min(data.length, Math.floor((i + 1) * per)); j < end; j += step) { const v = Math.abs(data[j]!); if (v > max) max = v; }
          if (max > out[i]!) out[i] = max;
        }
      }
      const top = Math.max(...out);
      if (top > 0) peaks = out.map((v) => Math.round((v / top) * 100)).join(',');
      if (top > 0) wave = packPeaksUrl(measurePeaks(Array.from({ length: Math.min(2, audio.numberOfChannels) }, (_, c) => audio.getChannelData(c))));
    }
  } catch { /* not decodable here */ }
  if (!ms) ms = await lengthByElement(file);
  return { ms, peaks, wave };
}

export interface SendMeta { role: 'version' | 'file' | 'contribution'; kind?: string; label?: string; note?: string }
/** Sends the file. Rejects with a message that is safe to show. */
export function sendFile(demoId: string, file: File, m: Measured, meta: SendMeta, onProgress: (fraction: number) => void): Promise<{ fileId: string; href: string }> {
  return new Promise((resolve, reject) => {
    const q = new URLSearchParams({ role: meta.role, ms: String(m.ms) });
    if (meta.kind) q.set('kind', meta.kind);
    if (meta.label) q.set('label', meta.label);
    if (meta.note) q.set('note', meta.note);
    if (m.peaks) q.set('peaks', m.peaks);
    if (m.wave) q.set('wave', m.wave);
    const x = new XMLHttpRequest();
    x.open('POST', `/api/demos/${encodeURIComponent(demoId)}/files?${q}`);
    x.setRequestHeader('content-type', typeOf(file));
    x.setRequestHeader('x-opus-rights', '1');
    x.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(e.loaded / e.total); };
    x.onload = () => {
      let d: { error?: string; fileId?: string; href?: string } = {};
      try { d = JSON.parse(x.responseText); } catch { /* not JSON */ }
      if (x.status >= 200 && x.status < 300 && d.fileId) resolve({ fileId: d.fileId, href: d.href ?? '' });
      else reject(new Error(d.error || (x.status === 413 ? 'That file is too large.' : 'The upload didn’t finish. Please try again.')));
    };
    x.onerror = () => reject(new Error('The connection dropped. Check it and try again; nothing was saved.'));
    x.onabort = () => reject(new Error('Upload canceled.'));
    x.send(file);
  });
}

/** Checks a picked file before anything is sent. Returns a message, or '' when it is fine. */
export function problemWith(file: File): string {
  if (!typeOf(file)) return 'Choose an audio file: MP3, M4A, WAV, FLAC, AIFF or OGG.';
  if (file.size > DEMO_LIMITS.fileBytes) return `That file is ${Math.round(file.size / 1048576)} MB. Keep each file under ${Math.floor(DEMO_LIMITS.fileBytes / 1048576)} MB (an MP3 or M4A bounce is plenty for a demo).`;
  if (!file.size) return 'That file looks empty.';
  return '';
}
