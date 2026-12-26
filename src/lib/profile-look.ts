/** How the top of a profile looks: its light, and how the banner is framed. Small on purpose: the editor loads it in the browser. */
/** How the top of the page is lit. */
export interface Look {
  /** auto = the featured artwork, banner = the banner's own light, none = plain black or white. */
  light: 'auto' | 'banner' | 'none';
  /** Banner framing: horizontal anchor (the vertical one is `bannerY`), zoom, and how strong and soft it is. */
  x: number; zoom: number; dim: number; blur: number;
}
export const DEFAULT_LOOK: Look = { light: 'auto', x: 50, zoom: 1, dim: 0, blur: 0 };

const num = (v: unknown, lo: number, hi: number, d: number) => { const n = Number(v); return v === null || v === '' || !Number.isFinite(n) ? d : Math.min(hi, Math.max(lo, n)); };

export function cleanLook(raw: unknown): Look {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    light: o.light === 'banner' || o.light === 'none' ? o.light : 'auto',
    x: Math.round(num(o.x, 0, 100, 50)), zoom: Math.round(num(o.zoom, 1, 3, 1) * 100) / 100, dim: Math.round(num(o.dim, 0, 70, 0)), blur: Math.round(num(o.blur, 0, 24, 0)),
  };
}

/** What a banner is drawn with: the picture is never cut in storage, only framed here. */
export const bannerStyle = (y: number, l: Look) => {
  const at = `${l.x}% ${y}%`;
  return [`object-position:${at}`, l.zoom > 1 ? `transform:scale(${l.zoom});transform-origin:${at}` : '', l.blur ? `filter:blur(${l.blur}px)` : ''].filter(Boolean).join(';');
};
