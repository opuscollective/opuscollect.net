/**
 * The Opus waveform: fine, upright strokes of even pitch, the same above the centre line as below it (Bogo 2027-01-01:
 * "one recognizable Opus waveform language ... the detailed, symmetrical, thin-bar waveform as the foundation"). Every
 * place that shows a sound draws it with this, so a sound has one shape on Home, in Sounds, in a profile's Library, in
 * Messages and when it is opened; only how many strokes there are changes with the room there is.
 *
 * Measured, never made up: a stroke is the loudest measurement in its slice. With no measurement the caller draws a
 * plain line. Strokes stand three to four pixels apart, so they never close into a block (the old Sounds list drew all 160
 * in a 300px row) nor thin out into a picket fence. Where a place has very different widths it draws the sizes it needs and
 * its own container query shows the one that keeps that pitch (Bogo 2027-01-01: "the detailed, symmetrical signature
 * waveform should carry throughout the platform").
 */
/** How many strokes, by the width there is: about 110px, 160, 220, 320, 400 and 530 or more (every measurement). */
export const WAVE = { tile: 32, narrow: 48, small: 64, row: 96, wide: 120, all: 160 } as const;

/** `n` strokes from measured peaks (0 to 100), on a field 4n wide and 100 high. */
export function strokes(peaks: number[], n: number): string {
  let d = '';
  for (let i = 0; i < n; i++) {
    const from = Math.floor((i * peaks.length) / n), to = Math.max(from + 1, Math.floor(((i + 1) * peaks.length) / n));
    let top = 0;
    for (let j = from; j < to && j < peaks.length; j++) top = Math.max(top, peaks[j] ?? 0);
    const h = Math.max(3, Math.min(100, top)) * 0.46;
    d += `M${i * 4 + 2} ${(50 - h).toFixed(1)}V${(50 + h).toFixed(1)}`;
  }
  return d;
}

/** One drawing of it. `cls` belongs to the place; the stroke itself is styled once, by `.owave` in system.css. */
export const waveSvg = (peaks: number[], n: number, cls: string): string =>
  `<svg class="owave ${cls}" viewBox="0 0 ${n * 4} 100" preserveAspectRatio="none" aria-hidden="true"><path d="${strokes(peaks, n)}"/></svg>`;
