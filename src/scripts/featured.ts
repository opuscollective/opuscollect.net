/**
 * The profile's Featured block (Bogo 2026-12-21: "should feel like an experience... without leaving the profile").
 * Beside the play control: a fine seek line that becomes the preview's own waveform once the browser has measured it
 * (never drawn from nothing: a clip it cannot read stays a line), the track list opened in place, and Share.
 * The sound itself is `play-preview.ts` (Apple's 30-second preview); this only listens to it.
 */
import { prime } from '@/scripts/play-preview';
const fmt = (s: number) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export function initFeatured(): void {
  const root = document.querySelector<HTMLElement>('[data-ft]');
  if (!root) return;
  const id = root.dataset.ft!;
  const wave = root.querySelector<HTMLElement>('[data-ft-wave]');
  const canvas = wave?.querySelector('canvas') ?? null;
  const time = root.querySelector<HTMLElement>('[data-ft-time]');
  let peaks: number[] | null = null, ratio = 0, measured = '';

  const draw = () => {
    if (!canvas || !wave) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 3), w = wave.clientWidth, h = wave.clientHeight;
    if (!w || !h) return;
    if (canvas.width !== Math.round(w * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    const g = canvas.getContext('2d'); if (!g) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
    const ink = getComputedStyle(wave).color, mid = h / 2;
    if (!peaks) {
      // Not measured: one hairline, lit where it has played.
      g.fillStyle = ink; g.globalAlpha = .22; g.fillRect(0, mid - 1, w, 2);
      g.globalAlpha = 1; g.fillRect(0, mid - 1, w * ratio, 2);
      return;
    }
    // Fine 2px strokes, evenly spaced; as many as fit, each the loudest moment of its slice.
    const step = 5, n = Math.max(8, Math.floor(w / step)), per = peaks.length / n;
    for (let i = 0; i < n; i++) {
      let v = 0; for (let j = Math.floor(i * per); j < Math.max(Math.floor(i * per) + 1, Math.floor((i + 1) * per)); j++) v = Math.max(v, peaks[j] ?? 0);
      const bar = Math.max(2, v * (h - 4)), x = i * step + (w - n * step) / 2 + 1.5;
      g.globalAlpha = (i + .5) / n <= ratio ? 1 : .26; g.fillStyle = ink;
      g.beginPath(); g.roundRect(x, mid - bar / 2, 2, bar, 1); g.fill();
    }
    g.globalAlpha = 1;
  };

  // The preview is measured once, in this browser, from the same file that plays. A file that cannot be read stays a line.
  const measure = async (url: string) => {
    if (measured === url) return; measured = url;
    try {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      const buf = await (await fetch(url, { mode: 'cors', credentials: 'omit' })).arrayBuffer();
      const ctx = new AC(); const audio = await ctx.decodeAudioData(buf); void ctx.close();
      const data = audio.getChannelData(0), N = 240, size = Math.floor(data.length / N); if (size < 1) return;
      const out: number[] = []; let top = 0;
      for (let i = 0; i < N; i++) { let m = 0; for (let j = i * size; j < (i + 1) * size; j += 8) { const a = Math.abs(data[j]!); if (a > m) m = a; } out.push(m); if (m > top) top = m; }
      if (top <= 0) return;
      peaks = out.map((v) => v / top); wave?.setAttribute('data-measured', ''); draw();
    } catch { /* stays a line */ }
  };

  root.addEventListener('opus:preview-time', (e) => {
    const d = (e as CustomEvent<{ t: number; d: number; url: string; playing: boolean }>).detail;
    root.toggleAttribute('data-playing', d.playing);
    // The seek line and the times appear with the first sound, not before it.
    if (d.playing && !root.hasAttribute('data-started')) { root.setAttribute('data-started', ''); wave?.setAttribute('tabindex', '0'); }
    if (d.d > 0) { ratio = d.t / d.d; if (time) time.textContent = fmt(d.t) + ' / ' + fmt(d.d); wave?.setAttribute('aria-valuenow', String(Math.round(ratio * 100))); wave?.setAttribute('aria-valuetext', fmt(d.t) + ' of ' + fmt(d.d)); }
    if (d.url) void measure(d.url);
    draw();
  });
  const seek = (r: number) => document.dispatchEvent(new CustomEvent('opus:preview-seek', { detail: { id, ratio: r } }));
  const at = (x: number) => { const b = wave!.getBoundingClientRect(); return (x - b.left) / b.width; };
  wave?.addEventListener('pointerdown', (e) => {
    if (!root.hasAttribute('data-playing')) { root.querySelector<HTMLElement>('[data-play]')?.click(); return; }
    wave.setPointerCapture(e.pointerId); seek(at(e.clientX));
    const move = (m: PointerEvent) => seek(at(m.clientX));
    const up = () => { wave.removeEventListener('pointermove', move); wave.removeEventListener('pointerup', up); wave.removeEventListener('pointercancel', up); };
    wave.addEventListener('pointermove', move); wave.addEventListener('pointerup', up); wave.addEventListener('pointercancel', up);
  });
  wave?.addEventListener('keydown', (e) => {
    const k = e.key; if (k !== 'ArrowLeft' && k !== 'ArrowRight' && k !== 'Home' && k !== 'End') return;
    e.preventDefault(); seek(k === 'Home' ? 0 : k === 'End' ? .999 : ratio + (k === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? .5 : 1 / 6));
  });
  if (wave && 'ResizeObserver' in window) new ResizeObserver(draw).observe(wave);
  draw();

  // Is there a clip? Asked before the tap; the control waits (at most a moment) so it never turns into something else under the finger.
  const pb = root.querySelector<HTMLElement>('[data-play]'), bar = root.querySelector<HTMLElement>('[data-ft-bar]');
  if (pb && bar && !pb.hasAttribute('data-noplay')) {
    bar.setAttribute('data-asking', '');
    const shown = () => bar.removeAttribute('data-asking');
    const t = setTimeout(shown, 1200);
    void prime(pb).finally(() => { clearTimeout(t); shown(); });
  }

  // Track list, opened in place. Asked for once, on the first press.
  const tb = root.querySelector<HTMLButtonElement>('[data-ft-tracks]'), list = root.querySelector<HTMLElement>('[data-ft-list]');
  let loaded = false;
  tb?.addEventListener('click', async () => {
    if (!list) return;
    const open = tb.getAttribute('aria-expanded') !== 'true';
    tb.setAttribute('aria-expanded', String(open)); list.hidden = !open;
    if (!open || loaded) return;
    loaded = true; list.innerHTML = '<p class="ftl__s">Loading tracks</p>';
    try {
      const r = await fetch('/api/works/' + encodeURIComponent(id) + '/tracks');
      const d = (r.ok ? await r.json() : null) as { tracks?: { n: number; title: string; ms: number; explicit: boolean }[] } | null;
      if (!d) throw new Error('failed');
      const rows = d.tracks ?? [];
      list.innerHTML = rows.length
        ? '<ol class="ftl" role="list">' + rows.map((t) => `<li><span class="ftl__n">${t.n}</span><span class="ftl__t">${esc(t.title)}${t.explicit ? '<i aria-label="Explicit">E</i>' : ''}</span><span class="ftl__len">${t.ms > 0 ? fmt(t.ms / 1000) : ''}</span></li>`).join('') + '</ol>'
        : `<p class="ftl__s">The track list isn’t on Opus yet. <a href="/r/${encodeURIComponent(id)}">Open the release</a></p>`;
    } catch { loaded = false; list.innerHTML = '<p class="ftl__s">Couldn’t load the tracks. Press Tracklist to try again.</p>'; }
  });

  // Share: the phone's share sheet, else the address is copied.
  root.querySelector<HTMLButtonElement>('[data-ft-share]')?.addEventListener('click', async (e) => {
    const b = e.currentTarget as HTMLButtonElement, url = new URL(b.dataset.ftShare!, location.href).href, title = b.dataset.title ?? document.title;
    const toast = (window as unknown as { opusToast?: (t: string, o?: { error?: boolean }) => void }).opusToast;
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) { await navigator.share({ title, url }); return; }
      await navigator.clipboard.writeText(url); toast?.('Link copied');
    } catch (err) { if ((err as Error)?.name !== 'AbortError') toast?.('Couldn’t copy the link', { error: true }); }
  });
}
