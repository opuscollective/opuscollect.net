/** Where a profile banner is anchored vertically (0 = top, 100 = bottom); anything else is the middle. */
export const cleanBannerY = (v: unknown) => { const n = Math.round(Number(v)); return Number.isFinite(n) && v !== null && v !== '' ? Math.min(100, Math.max(0, n)) : 50; };
