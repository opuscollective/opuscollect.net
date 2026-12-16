/** One small line glyph per Sounds type, drawn the way the rest of Opus draws icons (24px, 1.8 stroke). Shapes, never content. */
const P: Record<string, string> = {
  all: '<rect x="4" y="4" width="6.500" height="6.500" rx="1.500"/><rect x="13.500" y="4" width="6.500" height="6.500" rx="1.500"/><rect x="4" y="13.500" width="6.500" height="6.500" rx="1.500"/><rect x="13.500" y="13.500" width="6.500" height="6.500" rx="1.500"/>',
  demo: '<path d="M4 10v4M8 6.500v11M12 3.500v17M16 7.500v9M20 10.500v3"/>',
  verse: '<path d="M12 4a3 3 0 0 0-3 3v4a3 3 0 0 0 6 0V7a3 3 0 0 0-3-3zM6 11a6 6 0 0 0 12 0M12 17v3"/>',
  remix: '<path d="M4 8h10l-3-3M20 16H10l3 3M4 8l3 3M20 16l-3-3"/>',
  beat: '<path d="M4 17V7l16-2v10"/><circle cx="7" cy="17" r="2.500"/><circle cx="17" cy="15" r="2.500"/>',
  melody: '<path d="M3 12c2-6 4-6 6 0s4 6 6 0 4-6 6 0"/>',
  drums: '<ellipse cx="12" cy="9" rx="8" ry="3"/><path d="M4 9v6c0 1.700 3.600 3 8 3s8-1.300 8-3V9M8 4 11 9M16 4l-3 5"/>',
  sample: '<path d="M5 12h2M9 8v8M13 5v14M17 9v6M21 11v2"/>',
  oneshot: '<circle cx="12" cy="12" r="2.500"/><circle cx="12" cy="12" r="7"/>',
  vocal: '<path d="M12 3a4 4 0 0 0-4 4v3a4 4 0 0 0 8 0V7a4 4 0 0 0-4-4zM5 12a7 7 0 0 0 14 0M12 19v3"/>',
  stem: '<path d="M4 7h16M4 12h16M4 17h16"/><circle cx="8" cy="7" r="1.500" fill="currentColor"/><circle cx="15" cy="12" r="1.500" fill="currentColor"/><circle cx="10" cy="17" r="1.500" fill="currentColor"/>',
  pack: '<path d="M4 8 12 4l8 4-8 4zM4 8v8l8 4 8-4V8M12 12v8"/>',
};
export const soundGlyph = (k: string, size = 22) =>
  `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[k] ?? P.demo}</svg>`;
