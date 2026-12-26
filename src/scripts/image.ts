import { bannerStyle, cleanLook, type Look } from '../lib/profile-look';

/**
 * Prepares a photo for upload in the browser: applies EXIF orientation, crops (optional),
 * resizes, and re-encodes as JPEG. Re-encoding through a canvas drops all metadata,
 * including GPS location. The server strips metadata again as a second safeguard.
 */
export async function prepareImage(file: File, maxSize: number, crop: 'square' | 'free'): Promise<Blob> {
  if (file.size > 25 * 1024 * 1024) throw new Error('That image is too large. Use one under 25 MB.');
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error('We couldn’t read that image. Try a JPEG or PNG.');
  }
  let sx = 0, sy = 0, sw = bmp.width, sh = bmp.height;
  if (crop === 'square') { const s = Math.min(sw, sh); sx = (sw - s) / 2; sy = (sh - s) / 2; sw = sh = s; }
  const scale = Math.min(1, maxSize / Math.max(sw, sh));
  const w = Math.round(sw * scale), h = Math.round(sh * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bmp, sx, sy, sw, sh, 0, 0, w, h);
  bmp.close();
  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', 0.86));
  if (!blob) throw new Error('We couldn’t process that image.');
  if (blob.size > 5 * 1024 * 1024) throw new Error('That image is still too large after resizing.');
  return blob;
}

/**
 * Lets the member frame a profile photo: a square view with a circle showing what people will see. Drag to move,
 * pinch, scroll or use the slider to zoom. Resolves with a cleaned square JPEG (resized, metadata-free), or null if
 * they cancel. Works with touch, mouse and keyboard.
 */
export async function cropPhoto(file: File, size = 800): Promise<Blob | null> {
  if (file.size > 25 * 1024 * 1024) throw new Error('That image is too large. Use one under 25 MB.');
  const read = (f: File) => createImageBitmap(f, { imageOrientation: 'from-image' }).catch(() => { throw new Error('We couldn’t read that image. Try a JPEG or PNG.'); });
  let bmp = await read(file);

  const dlg = document.createElement('dialog');
  dlg.className = 'sheet';
  dlg.setAttribute('aria-label', 'Frame your photo');
  dlg.innerHTML = `
    <div class="sheet__head"><h2>Frame your photo</h2></div>
    <div class="sheet__body" style="display:grid;gap:16px;justify-items:center">
      <div data-stage tabindex="0" role="img" aria-label="Photo preview. Drag to move, use the slider or plus and minus keys to zoom." style="position:relative;width:min(100%,320px);aspect-ratio:1;overflow:hidden;border-radius:var(--r-md);background:#000;touch-action:none;cursor:grab;user-select:none;-webkit-user-select:none">
        <canvas data-cv style="position:absolute;inset:0;width:100%;height:100%"></canvas>
        <div style="position:absolute;inset:6%;border-radius:50%;box-shadow:0 0 0 999px rgba(0,0,0,.55);outline:1.5px solid rgba(255,255,255,.85);pointer-events:none"></div>
      </div>
      <label style="display:flex;align-items:center;gap:12px;width:min(100%,320px);font-size:var(--fs-sub)">Zoom
        <input data-zoom type="range" min="1" max="4" step="0.01" value="1" style="flex:1;min-height:44px;accent-color:var(--text)" aria-label="Zoom">
      </label>
      <div style="display:flex;gap:8px">
        <label class="btn-app btn-app--ghost btn-app--sm" style="position:relative;overflow:hidden">Choose another<input data-again type="file" accept="image/jpeg,image/png,image/webp,image/heic" style="position:absolute;inset:0;opacity:0;cursor:pointer"></label>
        <button type="button" class="btn-app btn-app--ghost btn-app--sm" data-reset>Reset</button>
      </div>
    </div>
    <div class="sheet__foot"><button type="button" class="btn-app btn-app--ghost" data-cancel>Cancel</button><button type="button" class="btn-app" data-done>Use photo</button></div>`;
  document.body.append(dlg);
  const stage = dlg.querySelector<HTMLElement>('[data-stage]')!;
  const cv = dlg.querySelector<HTMLCanvasElement>('[data-cv]')!;
  const zoomIn = dlg.querySelector<HTMLInputElement>('[data-zoom]')!;
  let base = Math.min(bmp.width, bmp.height);
  // The circle is the inner 88% of the square, so the saved picture is that square region (people see it as a circle).
  let zoom = 1, cx = bmp.width / 2, cy = bmp.height / 2;
  const clamp = () => {
    zoom = Math.min(4, Math.max(1, zoom));
    const side = base / zoom;
    cx = Math.min(bmp.width - side / 2, Math.max(side / 2, cx));
    cy = Math.min(bmp.height - side / 2, Math.max(side / 2, cy));
  };
  const paint = (c: HTMLCanvasElement, px: number) => {
    c.width = px; c.height = px;
    const side = base / zoom, g = c.getContext('2d')!;
    g.fillStyle = '#000'; g.fillRect(0, 0, px, px);
    g.drawImage(bmp, cx - side / 2, cy - side / 2, side, side, 0, 0, px, px);
  };
  const draw = () => { clamp(); zoomIn.value = String(zoom); paint(cv, Math.max(2, Math.round(stage.clientWidth * (window.devicePixelRatio || 1)))); };

  const pts = new Map<number, { x: number; y: number }>();
  let pinch = 0;
  stage.addEventListener('pointerdown', (e) => { stage.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); stage.style.cursor = 'grabbing'; if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); } });
  stage.addEventListener('pointermove', (e) => {
    const p = pts.get(e.pointerId); if (!p) return;
    const k = (base / zoom) / stage.clientWidth;
    if (pts.size === 1) { cx -= (e.clientX - p.x) * k; cy -= (e.clientY - p.y) * k; }
    p.x = e.clientX; p.y = e.clientY;
    if (pts.size === 2) { const [a, b] = [...pts.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch) zoom *= d / pinch; pinch = d; }
    draw();
  });
  const up = (e: PointerEvent) => { pts.delete(e.pointerId); pinch = 0; if (!pts.size) stage.style.cursor = 'grab'; };
  stage.addEventListener('pointerup', up); stage.addEventListener('pointercancel', up);
  stage.addEventListener('wheel', (e) => { e.preventDefault(); zoom *= Math.exp(-e.deltaY / 400); draw(); }, { passive: false });
  zoomIn.addEventListener('input', () => { zoom = Number(zoomIn.value); draw(); });
  stage.addEventListener('keydown', (e) => {
    const step = (base / zoom) * 0.05; let hit = true;
    if (e.key === 'ArrowLeft') cx -= step; else if (e.key === 'ArrowRight') cx += step;
    else if (e.key === 'ArrowUp') cy -= step; else if (e.key === 'ArrowDown') cy += step;
    else if (e.key === '+' || e.key === '=') zoom *= 1.1; else if (e.key === '-') zoom /= 1.1; else hit = false;
    if (hit) { e.preventDefault(); draw(); }
  });

  const middle = () => { base = Math.min(bmp.width, bmp.height); zoom = 1; cx = bmp.width / 2; cy = bmp.height / 2; draw(); };
  dlg.querySelector('[data-reset]')!.addEventListener('click', middle);
  dlg.querySelector<HTMLInputElement>('[data-again]')!.addEventListener('change', async (e) => {
    const f = (e.target as HTMLInputElement).files?.[0]; if (!f) return;
    try { const next = await read(f); bmp.close(); bmp = next; middle(); } catch (err) { window.opusToast?.((err as Error).message, { error: true }); }
  });

  return new Promise<Blob | null>((resolve, reject) => {
    let settled = false;
    const finish = (v: Blob | null, err?: Error) => { if (settled) return; settled = true; bmp.close(); dlg.close(); setTimeout(() => dlg.remove(), 400); err ? reject(err) : resolve(v); };
    dlg.querySelector('[data-cancel]')!.addEventListener('click', () => finish(null));
    dlg.addEventListener('cancel', () => finish(null));
    dlg.addEventListener('close', () => finish(null));
    dlg.querySelector('[data-done]')!.addEventListener('click', () => {
      const out = document.createElement('canvas');
      paint(out, Math.min(size, Math.round(base / zoom)));
      out.toBlob((b) => (b ? (b.size > 5 * 1024 * 1024 ? finish(null, new Error('That image is still too large after resizing.')) : finish(b)) : finish(null, new Error('We couldn’t process that image.'))), 'image/jpeg', 0.86);
    });
    dlg.showModal();
    requestAnimationFrame(draw);
  });
}

/**
 * Frames a banner: drag to move it, pinch, scroll or slide to zoom, and choose how dark and how soft it is. Both crops
 * are shown as they are made, the wide one and the phone's. The picture is kept whole in storage; what comes back is only
 * how it is drawn (`bannerStyle` in src/lib/profile-look.ts), or null when they cancel.
 */
export type BannerFrame = Pick<Look, 'x' | 'zoom' | 'dim' | 'blur'> & { y: number };
export function frameBanner(src: string, start: BannerFrame): Promise<BannerFrame | null> {
  const dlg = document.createElement('dialog');
  dlg.className = 'sheet';
  dlg.setAttribute('aria-label', 'Adjust your banner');
  const slider = (k: string, label: string, min: number, max: number, step: number) =>
    `<label style="display:grid;grid-template-columns:5rem minmax(0,1fr);align-items:center;font-size:var(--fs-sub)">${label}<input data-k="${k}" type="range" min="${min}" max="${max}" step="${step}" style="min-height:44px;accent-color:var(--text)"></label>`;
  const pic = '<img data-img alt="" draggable="false" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;pointer-events:none"><i data-dim style="position:absolute;inset:0;background:#000;pointer-events:none"></i>';
  dlg.innerHTML = `
    <div class="sheet__head"><h2>Adjust your banner</h2></div>
    <div class="sheet__body" style="display:grid;gap:14px">
      <div data-stage tabindex="0" role="img" aria-label="Banner. Drag it, or use the arrow keys and plus and minus." style="position:relative;width:100%;aspect-ratio:4/1;overflow:hidden;border-radius:var(--r-md);background:var(--fill-2);touch-action:none;cursor:grab;user-select:none;-webkit-user-select:none">${pic}</div>
      <div style="display:flex;align-items:center;gap:14px;font-size:var(--fs-meta);color:var(--text-2)"><div style="position:relative;width:132px;aspect-ratio:12/5;overflow:hidden;border-radius:var(--r-sm);background:var(--fill-2)">${pic}</div>On a phone</div>
      <div>${slider('zoom', 'Zoom', 1, 3, 0.01)}${slider('dim', 'Darken', 0, 70, 1)}${slider('blur', 'Soften', 0, 24, 1)}</div>
    </div>
    <div class="sheet__foot"><button type="button" class="btn-app btn-app--ghost" data-reset style="margin-right:auto">Reset</button><button type="button" class="btn-app btn-app--ghost" data-cancel>Cancel</button><button type="button" class="btn-app" data-done>Save</button></div>`;
  document.body.append(dlg);
  const stage = dlg.querySelector<HTMLElement>('[data-stage]')!, imgs = [...dlg.querySelectorAll<HTMLImageElement>('[data-img]')], img = imgs[0]!;
  const v: BannerFrame = { ...start };
  const draw = () => {
    const l = cleanLook({ ...v, light: 'auto' }); v.x = Math.min(100, Math.max(0, v.x)); v.y = Math.min(100, Math.max(0, v.y)); v.zoom = l.zoom; v.dim = l.dim; v.blur = l.blur;
    for (const i of imgs) i.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:cover;pointer-events:none;' + bannerStyle(v.y, { ...l, x: v.x });
    dlg.querySelectorAll<HTMLElement>('[data-dim]').forEach((d) => { d.style.opacity = String(v.dim / 100); });
    dlg.querySelectorAll<HTMLInputElement>('[data-k]').forEach((i) => { i.value = String(v[i.dataset.k as 'zoom']); });
  };
  imgs.forEach((i) => { i.src = src; });
  /** How many pixels of travel stand between one edge of the picture and the other, each way. */
  const travel = () => {
    const w = stage.clientWidth, h = stage.clientHeight, k = img.naturalWidth ? Math.max(w / img.naturalWidth, h / img.naturalHeight) : 0;
    return { x: Math.max(1, (img.naturalWidth * k - w) * v.zoom + (v.zoom - 1) * w), y: Math.max(1, (img.naturalHeight * k - h) * v.zoom + (v.zoom - 1) * h) };
  };
  const pts = new Map<number, { x: number; y: number }>();
  let pinch = 0;
  const gap = () => { const [a, b] = [...pts.values()]; return Math.hypot(a!.x - b!.x, a!.y - b!.y); };
  stage.addEventListener('pointerdown', (e) => { stage.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); stage.style.cursor = 'grabbing'; if (pts.size === 2) pinch = gap(); });
  stage.addEventListener('pointermove', (e) => {
    const p = pts.get(e.pointerId); if (!p) return;
    const t = travel(), dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (pts.size === 1) { if (t.x > 1) v.x -= dx / t.x * 100; if (t.y > 1) v.y -= dy / t.y * 100; }
    else if (pts.size === 2) { const d = gap(); if (pinch) v.zoom *= d / pinch; pinch = d; }
    draw();
  });
  const up = (e: PointerEvent) => { pts.delete(e.pointerId); pinch = 0; if (!pts.size) stage.style.cursor = 'grab'; };
  stage.addEventListener('pointerup', up); stage.addEventListener('pointercancel', up);
  stage.addEventListener('wheel', (e) => { e.preventDefault(); v.zoom *= Math.exp(-e.deltaY / 500); draw(); }, { passive: false });
  stage.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowUp') v.y -= 4; else if (e.key === 'ArrowDown') v.y += 4; else if (e.key === 'ArrowLeft') v.x -= 4; else if (e.key === 'ArrowRight') v.x += 4;
    else if (e.key === '+' || e.key === '=') v.zoom += .1; else if (e.key === '-') v.zoom -= .1; else return;
    e.preventDefault(); draw();
  });
  dlg.querySelectorAll<HTMLInputElement>('[data-k]').forEach((i) => i.addEventListener('input', () => { v[i.dataset.k as 'zoom'] = Number(i.value); draw(); }));
  dlg.querySelector('[data-reset]')!.addEventListener('click', () => { Object.assign(v, { x: 50, y: 50, zoom: 1, dim: 0, blur: 0 }); draw(); });
  draw();
  return new Promise((resolve) => {
    let settled = false;
    const finish = (r: BannerFrame | null) => { if (settled) return; settled = true; dlg.close(); setTimeout(() => dlg.remove(), 400); resolve(r); };
    dlg.querySelector('[data-cancel]')!.addEventListener('click', () => finish(null));
    dlg.addEventListener('close', () => finish(null));
    dlg.querySelector('[data-done]')!.addEventListener('click', () => finish({ ...v, x: Math.round(v.x), y: Math.round(v.y) }));
    dlg.showModal();
  });
}
