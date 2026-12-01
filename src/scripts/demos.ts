// Demos: one shared player for every row (tap the picture to play, tap again to pause; starting one stops the other),
export {};
// and Follow. The tap shows at once; the server's real answer replaces it.
let audio: HTMLAudioElement | null = null;
let row: HTMLElement | null = null;
const stop = () => { if (row) { row.classList.remove('is-playing'); const b = row.querySelector<HTMLElement>('[data-demo-bar]'); if (b) b.hidden = true; } row = null; };

document.addEventListener('click', async (e) => {
  const t = e.target as HTMLElement;
  const play = t.closest<HTMLButtonElement>('[data-demo-play]');
  if (play) {
    const li = play.closest<HTMLElement>('[data-demo]')!;
    audio ??= Object.assign(new Audio(), { preload: 'none' });
    if (row === li) { if (audio.paused) { void audio.play(); li.classList.add('is-playing'); } else { audio.pause(); li.classList.remove('is-playing'); } return; }
    stop(); row = li;
    const bar = li.querySelector<HTMLElement>('[data-demo-bar]'), fill = bar?.querySelector<HTMLElement>('i');
    audio.src = play.dataset.demoPlay!;
    audio.ontimeupdate = () => { if (fill && audio!.duration) fill.style.width = (audio!.currentTime / audio!.duration) * 100 + '%'; };
    audio.onended = stop;
    audio.onerror = () => { stop(); play.title = 'Couldn’t play that.'; };
    if (bar) { bar.hidden = false; if (fill) fill.style.width = '0'; }
    li.classList.add('is-playing');
    void audio.play().catch(() => stop());
    return;
  }
  // Seek by tapping the thin bar under a playing row.
  const bar = t.closest<HTMLElement>('[data-demo-bar]');
  if (bar && audio && audio.duration && bar.closest('[data-demo]') === row) { const r = bar.getBoundingClientRect(); audio.currentTime = Math.min(1, Math.max(0, ((e as MouseEvent).clientX - r.left) / r.width)) * audio.duration; return; }

  const fol = t.closest<HTMLButtonElement>('[data-demo-follow]');
  if (fol && !fol.dataset.busy) {
    const was = fol.getAttribute('aria-pressed') === 'true', label = fol.querySelector<HTMLElement>('[data-l]')!, n = fol.querySelector<HTMLElement>('[data-n]');
    const paint = (on: boolean, count?: number) => { fol.setAttribute('aria-pressed', String(on)); label.textContent = on ? 'Following' : 'Follow'; if (n && count !== undefined) n.textContent = String(count); };
    paint(!was); fol.dataset.busy = '1';
    try {
      const r = await fetch('/api/demos/' + encodeURIComponent(fol.dataset.demoFollow!), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ follow: !was }) });
      const d = (await r.json().catch(() => ({}))) as { following?: boolean; follows?: number; error?: string };
      if (!r.ok) throw new Error(d.error || 'Couldn’t save that.');
      paint(!!d.following, d.follows);
    } catch (x) { paint(was); fol.title = (x as Error).message; }
    finally { delete fol.dataset.busy; }
  }
});
