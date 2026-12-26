/** The picture behind a profile's name: how much of it stays there, from how bright it is there (src/lib/profile-stage.ts),
 *  and which ink the app's controls take at its top. Runs once per page; nothing here is needed for the page to be right. */
import { pick, shares } from '@/lib/profile-stage';

const N = 24;
function read(bn: HTMLElement, img: HTMLImageElement): void {
  const c = document.createElement('canvas'); c.width = c.height = N;
  const x = c.getContext('2d', { willReadFrequently: true }), w = img.clientWidth, h = bn.clientHeight;
  if (!x || !w || !h || !img.naturalWidth) return;
  // The same part the page shows: cut to cover, at the place and the zoom the member chose, as dark as they made it.
  const [px, py] = img.style.objectPosition.split(' ').map((v) => (parseFloat(v) || 0) / 100), zoom = parseFloat(/scale\(([\d.]+)\)/.exec(img.style.transform)?.[1] ?? '1') || 1;
  const k = Math.max(w / img.naturalWidth, h / img.naturalHeight) * zoom, left = 1 - (Number(bn.dataset.dim) || 0) / 100;
  const sw = w / k, sh = h / k;
  x.drawImage(img, (img.naturalWidth - sw) * (px ?? 0.5), (img.naturalHeight - sh) * (py ?? 0.5), sw, sh, 0, 0, N, N);
  const d = x.getImageData(0, 0, N, N).data;
  const rows = (from: number, to: number) => { const o: number[] = []; for (let r = Math.floor(from * N); r < Math.min(N, Math.ceil(to * N)); r++) for (let i = 0; i < N; i++) { const p = (r * N + i) * 4; o.push((d[p]! * 0.3 + d[p + 1]! * 0.59 + d[p + 2]! * 0.11) * left); } return o; };
  const hd = bn.parentElement!.querySelector<HTMLElement>('.pf-hd')!, box = bn.getBoundingClientRect(), at = (hd.getBoundingClientRect().top - box.top) / h;
  const behind = rows(at, Math.min(1, at + 0.4));
  const dark = shares('dark', pick(behind, 0.94)), light = shares('light', pick(behind, 0.06));
  for (const [n, v] of [['--sd1', dark.name], ['--sd2', dark.quiet], ['--sl1', light.name], ['--sl2', light.quiet]] as const) bn.style.setProperty(n, String(v));
  const top = rows(0, 0.2);
  bn.dataset.top = top.reduce((a, b) => a + b, 0) / top.length > 150 ? 'bright' : 'deep';
}
export function initStage(root: ParentNode = document): void {
  // "more" only where something is held back.
  root.querySelectorAll<HTMLElement>('[data-hbio].is-long').forEach((b) => { const p = b.querySelector('p')!; if (p.clientHeight && p.scrollHeight <= p.clientHeight + 2) { b.classList.remove('is-long'); b.querySelector('[data-hbio-more]')?.remove(); } });
  root.querySelectorAll<HTMLElement>('[data-stage]').forEach((bn) => {
    const img = bn.querySelector('img');
    if (!img) return;
    const go = () => {
      // A tall photograph left where it was put shows its upper part, where the person is; a place the member chose is kept.
      const tall = img.naturalWidth < img.naturalHeight * 1.5;
      bn.toggleAttribute('data-tall', tall);
      if (tall && img.style.objectPosition.endsWith(' 50%') && !img.style.transform) img.style.objectPosition = img.style.objectPosition.replace(/ 50%$/, ' 20%');
      try { read(bn, img); } catch { /* a picture this page may not read keeps the safe shares */ }
    };
    if (img.complete && img.naturalWidth) go(); else img.addEventListener('load', go, { once: true });
  });
}

/** The owner changes whether they are open to sessions where it is said. Only the status is touched; hours stay as they are. */
export function initStatus(toast: (t: string, error?: boolean) => void): void {
  const box = document.querySelector<HTMLDetailsElement>('[data-avail]');
  if (!box) return;
  const label = box.querySelector<HTMLElement>('[data-avail-label]')!, dot = box.querySelector<HTMLElement>('[data-avail-dot]')!;
  let busy = false;
  box.addEventListener('click', async (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('[data-avail-set]');
    if (!b || busy) return;
    box.open = false;
    if (b.getAttribute('aria-pressed') === 'true') return;
    busy = true; box.dataset.busy = '';
    try {
      const now = await fetch('/api/availability'), doc = (await now.json()) as { availability?: Record<string, unknown> };
      if (!now.ok || !doc.availability) throw new Error();
      const r = await fetch('/api/availability', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...doc.availability, status: b.dataset.availSet }) });
      const j = (await r.json().catch(() => ({}))) as { error?: string; availability?: { status: string } };
      if (!r.ok || !j.availability) { toast(j.error || 'Couldn’t change it. Try again.', true); return; }
      // What the server kept is what is shown.
      box.querySelectorAll<HTMLElement>('[data-avail-set]').forEach((x) => {
        const on = x.dataset.availSet === j.availability!.status; x.setAttribute('aria-pressed', String(on));
        if (on) label.textContent = x.querySelector('b')!.textContent;
      });
      dot.classList.toggle('is-on', j.availability.status === 'open' || j.availability.status === 'inquiry');
      // The Availability section further down says the same thing, or steps aside when there is nothing to offer.
      const sec = document.getElementById('availability'), said = sec?.querySelector('.pf-av b');
      if (sec && said) { sec.hidden = j.availability.status === 'off'; said.textContent = label.textContent; sec.querySelector('.pf-av__dot')?.classList.toggle('is-on', dot.classList.contains('is-on')); }
      toast(label.textContent + '');
    } catch { toast('Couldn’t change it. Check your connection and try again.', true); }
    finally { busy = false; delete box.dataset.busy; }
  });
}
