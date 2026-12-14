// Feed posts: the post box (src/components/feed/Composer.astro) and the row actions (FeedRow.astro).
// A post with pictures goes up in three steps: create a draft, send each shrunk picture, publish.
import { POSTS } from '@/lib/posts';
import { prepareImage } from './image';

const api = async (url: string, init: RequestInit) => {
  const r = await fetch(url, { credentials: 'same-origin', ...init });
  const d = (await r.json().catch(() => ({}))) as Record<string, unknown> & { error?: string };
  if (!r.ok) throw new Error(d.error || 'Something went wrong. Try again.');
  return d;
};
const send = (url: string, body: unknown) => api(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

for (const form of document.querySelectorAll<HTMLFormElement>('[data-compose]')) {
  const text = form.querySelector<HTMLTextAreaElement>('textarea')!, file = form.querySelector<HTMLInputElement>('[data-file]')!;
  const tray = form.querySelector<HTMLElement>('[data-pics]')!, err = form.querySelector<HTMLElement>('[data-err]')!;
  const go = form.querySelector<HTMLButtonElement>('button[type=submit]')!;
  const pics: { blob: Blob; url: string }[] = [];
  const draw = () => {
    tray.hidden = !pics.length; tray.textContent = '';
    pics.forEach((p, i) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'pn__pic'; b.style.backgroundImage = `url("${p.url}")`; b.setAttribute('aria-label', 'Remove picture');
      b.addEventListener('click', () => { URL.revokeObjectURL(p.url); pics.splice(i, 1); draw(); });
      tray.append(b);
    });
  };
  const grow = () => { text.style.height = 'auto'; text.style.height = Math.min(320, text.scrollHeight) + 'px'; };
  text.addEventListener('input', grow);
  file.addEventListener('change', async () => {
    err.textContent = '';
    for (const f of [...(file.files ?? [])]) {
      if (pics.length >= POSTS.picsMax) { err.textContent = `Up to ${POSTS.picsMax} pictures.`; break; }
      try { const blob = await prepareImage(f, POSTS.picSize, 'free'); pics.push({ blob, url: URL.createObjectURL(blob) }); }
      catch (x) { err.textContent = (x as Error).message; }
    }
    file.value = ''; draw();
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault(); err.textContent = '';
    if (!text.value.trim() && !pics.length) { text.focus(); return; }
    go.disabled = true;
    const also = form.querySelector<HTMLInputElement>('[name=onFeed]');
    try {
      const d = await send('/api/posts', { body: text.value, pics: pics.length, sessionId: form.dataset.session || undefined, onFeed: also ? also.checked : true });
      const id = String(d.id);
      try {
        for (const p of pics) await api('/api/posts/' + id, { method: 'PUT', headers: { 'content-type': 'image/jpeg' }, body: p.blob });
        if (d.draft) await send('/api/posts/' + id, { action: 'publish' });
      } catch (x) { await api('/api/posts/' + id, { method: 'DELETE' }).catch(() => undefined); throw x; }
      location.reload();
    } catch (x) { err.textContent = (x as Error).message; go.disabled = false; }
  });
  // The song button swaps this box for the page's song-link form, and back.
  const song = document.querySelector<HTMLFormElement>('[data-post]');
  form.querySelector('[data-song-open]')?.addEventListener('click', () => { if (!song) return; form.hidden = true; song.hidden = false; song.querySelector<HTMLInputElement>('input[name=url]')?.focus(); });
  song?.querySelector('[data-song-close]')?.addEventListener('click', () => { song.hidden = true; form.hidden = false; text.focus(); });
}

document.addEventListener('click', async (e) => {
  const t = e.target as HTMLElement;
  const rp = t.closest<HTMLButtonElement>('[data-repost]');
  if (rp && !rp.disabled) {
    rp.disabled = true;
    const was = rp.getAttribute('aria-pressed') === 'true', n = rp.querySelector<HTMLElement>('[data-n]');
    const paint = (on: boolean) => { rp.setAttribute('aria-pressed', String(on)); if (n) { const c = Math.max(0, (Number(n.textContent) || 0) + (on === was ? 0 : on ? 1 : -1)); n.textContent = c ? String(c) : ''; } };
    paint(!was);
    try { await send('/api/posts', { repost: rp.dataset.post ? { post: rp.dataset.post } : { track: rp.dataset.track } }); }
    catch (x) { if (n) n.textContent = String(Math.max(0, (Number(n.textContent) || 0) + (was ? 1 : -1)) || ''); rp.setAttribute('aria-pressed', String(was)); rp.title = (x as Error).message; }
    rp.disabled = false;
    return;
  }
  const po = t.closest<HTMLElement>('[data-po]');
  if (!po) return;
  const del = t.closest<HTMLButtonElement>('[data-po-del]');
  if (del) {
    // A second tap confirms; no browser dialog.
    if (!del.dataset.sure) { del.dataset.sure = '1'; del.textContent = 'Tap again to delete'; return; }
    del.disabled = true;
    try { await api('/api/posts/' + po.dataset.po, { method: 'DELETE' }); po.closest('[data-fi]')?.remove(); }
    catch (x) { del.disabled = false; del.textContent = (x as Error).message; }
    return;
  }
  const feed = t.closest<HTMLButtonElement>('[data-po-feed]');
  if (feed) {
    const on = feed.getAttribute('aria-pressed') !== 'true';
    feed.disabled = true;
    try { await send('/api/posts/' + po.dataset.po, { action: 'feed', on }); feed.setAttribute('aria-pressed', String(on)); feed.textContent = on ? 'On my feed' : 'Put on my feed'; }
    catch (x) { feed.title = (x as Error).message; }
    feed.disabled = false;
  }
});
