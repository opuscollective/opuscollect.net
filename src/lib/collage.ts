/**
 * Photo collages that keep every picture's own shape (Bogo 2026-12-13: no orphaned images, gaps or distortion).
 * Pictures are split into rows; within a row each takes width in proportion to its aspect ratio, so the row is one height
 * and every picture is shown whole (CSS: flex-grow = ratio, aspect-ratio = ratio). The split is chosen so that every
 * row is close to the target shape (width / height), with no lone picture left over unless it is wide enough to carry a
 * row of its own or it is the only one.
 */
export const DEFAULT_RATIO = 4 / 3;

/** Rows of indexes into `ratios`. `target` is the ideal row shape: about 3 on desktop, 1.6 on phones. */
export function collageRows(ratios: number[], target: number, maxPerRow = 4): number[][] {
  const n = ratios.length;
  if (!n) return [];
  const r = ratios.map((x) => (Number.isFinite(x) && x > 0.2 && x < 6 ? x : DEFAULT_RATIO));
  // cost[i] = best cost for the first i pictures; a row's cost is how far its shape is from the target, in log terms
  // (twice too wide is as bad as twice too tall), plus a charge for a lone narrow picture.
  const cost = new Array<number>(n + 1).fill(Infinity);
  const from = new Array<number>(n + 1).fill(0);
  cost[0] = 0;
  for (let i = 1; i <= n; i++) {
    let sum = 0;
    for (let k = 1; k <= Math.min(maxPerRow, i); k++) {
      sum += r[i - k]!;
      let c = Math.log(sum / target) ** 2;
      if (k === 1 && n > 1 && r[i - 1]! < 1.6) c += 1.5;
      if (cost[i - k]! + c < cost[i]!) { cost[i] = cost[i - k]! + c; from[i] = i - k; }
    }
  }
  const rows: number[][] = [];
  for (let i = n; i > 0; i = from[i]!) rows.unshift(Array.from({ length: i - from[i]! }, (_, j) => from[i]! + j));
  return rows;
}

/** A ratio rounded for markup, with the fallback for unknown sizes. */
export const ratioOf = (s: { w: number; h: number } | null | undefined) => (s && s.w > 0 && s.h > 0 ? Math.round((s.w / s.h) * 1000) / 1000 : DEFAULT_RATIO);
