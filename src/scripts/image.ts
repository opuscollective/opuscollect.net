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
  let bmp: ImageBitmap;
  try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch { throw new Error('We couldn’t read that image. Try a JPEG or PNG.'); }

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
        <input data-zoom type="range" min="1" max="4" step="0.01" value="1" style="flex:1;min-height:44px" aria-label="Zoom">
      </label>
    </div>
    <div class="sheet__foot"><button type="button" class="btn-app btn-app--ghost" data-cancel>Cancel</button><button type="button" class="btn-app" data-done>Use photo</button></div>`;
  document.body.append(dlg);
  const stage = dlg.querySelector<HTMLElement>('[data-stage]')!;
  const cv = dlg.querySelector<HTMLCanvasElement>('[data-cv]')!;
  const zoomIn = dlg.querySelector<HTMLInputElement>('[data-zoom]')!;
  const base = Math.min(bmp.width, bmp.height);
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
 * Lets the member choose which band of their banner shows. The image is kept whole in storage; this only picks the
 * vertical anchor (0 = top, 100 = bottom) used as `object-position` on the profile. Drag, arrow keys or the slider.
 * Resolves with the new anchor, or null if they cancel.
 */
export function positionBanner(src: string, start = 50): Promise<number | null> {
  const dlg = document.createElement('dialog');
  dlg.className = 'sheet';
  dlg.setAttribute('aria-label', 'Position your banner');
  dlg.innerHTML = `
    <div class="sheet__head"><h2>Position your banner</h2></div>
    <div class="sheet__body" style="display:grid;gap:16px">
      <div data-stage tabindex="0" role="img" aria-label="Banner preview. Drag up or down, or use the arrow keys." style="position:relative;width:100%;aspect-ratio:4/1;overflow:hidden;border-radius:var(--r-md);background:var(--fill-2);touch-action:none;cursor:grab;user-select:none;-webkit-user-select:none">
        <img data-img alt="" draggable="false" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;pointer-events:none">
      </div>
      <label style="display:flex;align-items:center;gap:12px;font-size:var(--fs-sub)">Position
        <input data-y type="range" min="0" max="100" step="1" style="flex:1;min-height:44px;accent-color:var(--text)" aria-label="Vertical position">
      </label>
    </div>
    <div class="sheet__foot"><button type="button" class="btn-app btn-app--ghost" data-cancel>Cancel</button><button type="button" class="btn-app" data-done>Save</button></div>`;
  document.body.append(dlg);
  const stage = dlg.querySelector<HTMLElement>('[data-stage]')!;
  const img = dlg.querySelector<HTMLImageElement>('[data-img]')!;
  const range = dlg.querySelector<HTMLInputElement>('[data-y]')!;
  let y = Math.min(100, Math.max(0, Math.round(start)));
  const draw = () => { y = Math.min(100, Math.max(0, Math.round(y))); img.style.objectPosition = `50% ${y}%`; range.value = String(y); };
  img.src = src;
  // How far the image overflows the stage, in pixels: dragging that far moves the anchor from 0 to 100.
  const overflow = () => {
    if (!img.naturalWidth) return 1;
    const shown = stage.clientWidth / img.naturalWidth * img.naturalHeight;
    return Math.max(1, shown - stage.clientHeight);
  };
  let drag: { id: number; y0: number; v0: number } | null = null;
  stage.addEventListener('pointerdown', (e) => { if (!img.naturalWidth) return; stage.setPointerCapture(e.pointerId); drag = { id: e.pointerId, y0: e.clientY, v0: y }; stage.style.cursor = 'grabbing'; });
  stage.addEventListener('pointermove', (e) => { if (!drag || drag.id !== e.pointerId) return; y = drag.v0 - (e.clientY - drag.y0) / overflow() * 100; draw(); });
  const up = () => { drag = null; stage.style.cursor = 'grab'; };
  stage.addEventListener('pointerup', up); stage.addEventListener('pointercancel', up);
  stage.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowUp') y -= 4; else if (e.key === 'ArrowDown') y += 4; else return;
    e.preventDefault(); draw();
  });
  range.addEventListener('input', () => { y = Number(range.value); draw(); });
  draw();
  return new Promise<number | null>((resolve) => {
    let settled = false;
    const finish = (v: number | null) => { if (settled) return; settled = true; dlg.close(); setTimeout(() => dlg.remove(), 400); resolve(v); };
    dlg.querySelector('[data-cancel]')!.addEventListener('click', () => finish(null));
    dlg.addEventListener('cancel', () => finish(null));
    dlg.addEventListener('close', () => finish(null));
    dlg.querySelector('[data-done]')!.addEventListener('click', () => finish(y));
    dlg.showModal();
  });
}
