/** The shape of the side bar's Create fan (src/scripts/lab/nav-lab.ts). Pure; tests/fan.test.ts. */
const ITEM = 46;

/**
 * Where the fan's actions stand, measured from the plus: rows an even step apart, bowed to the right by an arc of radius
 * `r` whose ends stand just clear of the bar's edge, so the words start almost on one line. Null when there is no room
 * for it, and the menu is used.
 */
export function arc(n: number, r: number, edge: number, up: number, down: number, right: number): { at: [number, number][]; dy: number } | null {
  const step = n > 4 ? 54 : 60, tall = (step * (n - 1)) / 2, half = tall + ITEM / 2, R = Math.max(r, tall + 16);
  const near = edge + ITEM / 2 + 10, bow = (y: number) => Math.sqrt(R * R - y * y) - Math.sqrt(R * R - tall * tall);
  if (2 * half > up + down || near + bow(0) + 190 > right) return null;
  const dy = half > up ? half - up : half > down ? down - half : 0;
  return { dy, at: Array.from({ length: n }, (_, i) => { const y = (i - (n - 1) / 2) * step; return [Math.round(near + bow(y)), Math.round(y + dy)]; }) };
}
