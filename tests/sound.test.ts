import test from 'node:test';
import assert from 'node:assert/strict';
import { columns, contrastThrough, energyAt, fmtTime, measurePeaks, packPeaks, paletteFrom, seekKey, spokenTime, strokePlan, unpackPeaks, veilFor } from '../src/lib/sound.ts';

const tone = (n: number, amp: (i: number) => number) => Float32Array.from({ length: n }, (_, i) => Math.sin(i * 0.9) * amp(i));

test('peaks are measured from the samples, silence stays a flat line', () => {
  const quietThenLoud = tone(8000, (i) => (i < 4000 ? 0 : 0.8));
  const p = measurePeaks([quietThenLoud], 8);
  assert.equal(p.n, 8);
  for (let i = 0; i < 4; i++) { assert.equal(p.hi[i], 0); assert.equal(p.lo[i], 0); assert.equal(p.rms[i], 0); }
  for (let i = 4; i < 8; i++) { assert.ok(p.hi[i]! > 0.7 && p.hi[i]! <= 0.8001); assert.ok(p.lo[i]! > 0.7); assert.ok(p.rms[i]! > 0.4 && p.rms[i]! < 0.7); }
  const empty = measurePeaks([], 4);
  assert.deepEqual([...empty.hi], [0, 0, 0, 0]);
});

test('hi and lo are separate: an asymmetric signal keeps its shape', () => {
  const up = Float32Array.from({ length: 1000 }, (_, i) => (i % 10 === 0 ? 0.9 : -0.1));
  const p = measurePeaks([up], 2);
  assert.ok(p.hi[0]! > 0.89 && p.lo[0]! < 0.11);
});

test('stereo is measured as its mono mix', () => {
  const l = Float32Array.from({ length: 100 }, () => 0.8), r = Float32Array.from({ length: 100 }, () => -0.8);
  assert.equal(measurePeaks([l, r], 1).hi[0], 0);
});

test('pack and unpack keep the measurement to a byte', () => {
  const p = measurePeaks([tone(20000, (i) => i / 20000)], 50), back = unpackPeaks(packPeaks(p));
  assert.equal(back.n, 50);
  for (let i = 0; i < 50; i++) assert.ok(Math.abs(back.hi[i]! - p.hi[i]!) <= 1 / 255);
  assert.equal(unpackPeaks('not base64 !!').n, 0);
});

test('fewer columns keep the loudest slice; more columns never invent one', () => {
  const p = measurePeaks([tone(4000, (i) => (i >= 1000 && i < 1100 ? 1 : 0.1))], 40);
  const few = columns(p, 4);
  assert.ok(few.hi[1]! > 0.9, 'the transient survives');
  assert.ok(few.hi[0]! < 0.11);
  const many = columns(p, 80);
  for (let i = 0; i < 80; i++) assert.equal(many.hi[i], p.hi[Math.floor(i / 2)]);
  assert.equal(columns(unpackPeaks(''), 5).hi[2], 0);
});

test('energy follows the measurement', () => {
  const p = measurePeaks([tone(8000, (i) => (i < 4000 ? 0 : 0.8))], 8);
  assert.equal(energyAt(p, 0.1), 0);
  assert.ok(energyAt(p, 0.9) > 0.4);
  assert.equal(energyAt(unpackPeaks(''), 0.5), 0);
});

test('strokes are whole device pixels', () => {
  assert.deepEqual(strokePlan(1, 300), { stroke: 1, pitch: 3, count: 100 });
  assert.equal(strokePlan(2, 300).stroke, 1); // half a CSS pixel
  assert.equal(strokePlan(2, 300).count, 200);
  assert.equal(strokePlan(3, 300).stroke, 2);
  assert.equal(strokePlan(2, 300, 1).pitch, 2);
});

test('time, written and spoken', () => {
  assert.equal(fmtTime(0), '0:00'); assert.equal(fmtTime(61.9), '1:01'); assert.equal(fmtTime(3725), '1:02:05'); assert.equal(fmtTime(NaN), '0:00');
  assert.equal(spokenTime(61, 185), '1 minute 1 second of 3 minutes 5 seconds');
});

test('seeking from the keyboard', () => {
  assert.equal(seekKey('ArrowRight', false, 10, 100), 15);
  assert.equal(seekKey('ArrowLeft', true, 10, 100), 0);
  assert.equal(seekKey('ArrowRight', false, 98, 100), 100);
  assert.equal(seekKey('Home', false, 50, 100), 0);
  assert.equal(seekKey('End', false, 50, 100), 100);
  assert.equal(seekKey('3', false, 50, 100), 30);
  assert.equal(seekKey('PageUp', false, 50, 100), 60);
  assert.equal(seekKey('a', false, 50, 100), null);
  assert.equal(seekKey('ArrowRight', false, 0, 0), null);
});

const fill = (pixels: Array<[number, number, number, number]>) => { const out: number[] = []; for (const [r, g, b, n] of pixels) for (let i = 0; i < n; i++) out.push(r, g, b, 255); return out; };

test('the palette is the colours the cover really has', () => {
  const sunset = paletteFrom(fill([[232, 92, 120, 400], [240, 130, 70, 300], [150, 70, 170, 200], [250, 250, 250, 124]]));
  assert.equal(sunset.vivid, true);
  assert.ok(sunset.colors.length >= 3);
  const [r, g, b] = sunset.colors[0]!;
  assert.ok(r > 200 && g < 150, 'the largest colour leads: ' + [r, g, b]);
  assert.ok(sunset.colors.every(([cr, cg, cb]) => Math.max(cr, cg, cb) - Math.min(cr, cg, cb) > 40), 'the white coat is not a colour');
});

test('black, white and grey covers have no colour, so the card stays neutral', () => {
  for (const px of [[[8, 8, 8, 1024]], [[250, 250, 250, 1024]], [[128, 130, 129, 1000], [200, 30, 30, 24]]] as Array<Array<[number, number, number, number]>>) {
    const p = paletteFrom(fill(px));
    assert.equal(p.vivid, false);
  }
  assert.ok(paletteFrom(fill([[250, 250, 250, 10]])).luma > 0.95);
  assert.equal(paletteFrom([]).vivid, false);
});

test('type stays readable through the glass on any cover', () => {
  for (const scheme of ['dark', 'light'] as const) {
    for (let l = 0; l <= 1.0001; l += 0.05) {
      assert.ok(contrastThrough(l, scheme) >= 4.5, scheme + ' at luma ' + l.toFixed(2) + ': ' + contrastThrough(l, scheme).toFixed(2));
      assert.ok(veilFor(l, scheme) <= 0.86, 'the glass never becomes a solid block');
    }
  }
  assert.ok(veilFor(1, 'dark') > veilFor(0, 'dark'));
  assert.ok(veilFor(0, 'light') > veilFor(1, 'light'));
});

test('the light keeps the cover\'s colours and drops its greys', async () => {
  const { lightField } = await import('../src/lib/sound.ts');
  const px: number[] = [];
  for (let i = 0; i < 16; i++) px.push(...(i === 5 ? [250, 250, 250, 255] : i === 10 ? [10, 10, 10, 255] : [120, 40, 70, 255]));
  const luma = lightField(px, 4, [255, 0, 0]);
  for (let i = 0; i < 16; i++) {
    const [r, g, b] = [px[i * 4]!, px[i * 4 + 1]!, px[i * 4 + 2]!];
    assert.ok(r > g && r > b && r - g > 60, 'pixel ' + i + ' is the cover\'s pink: ' + [r, g, b]);
    assert.ok(Math.max(r, g, b) >= 200, 'and it glows');
    assert.ok(Math.min(r, g, b) < 60, 'purer than it was');
  }
  assert.ok(luma > 0.2 && luma < 0.7);
});

test('an older upload keeps its outline and invents no loudness', async () => {
  const { envelopePeaks, energyAt, packPeaksUrl, unpackPeaks, measurePeaks } = await import('../src/lib/sound.ts');
  const p = envelopePeaks([0, 50, 100, 150, -4]);
  assert.deepEqual([...p.hi].map((v) => +v.toFixed(2)), [0, 0.5, 1, 1, 0]);
  assert.deepEqual([...p.lo], [...p.hi]);
  assert.ok([...p.rms].every((v) => v === 0));
  assert.ok(energyAt(p, 0.5) > 0 && energyAt(p, 0.5) < 1); // the light still has something to follow
  const m = measurePeaks([Float32Array.from({ length: 4000 }, (_, i) => Math.sin(i / 7) * (i / 4000))], 200);
  const url = packPeaksUrl(m);
  assert.match(url, /^[A-Za-z0-9_-]+$/);
  const back = unpackPeaks(url);
  assert.equal(back.n, 200);
  assert.ok(Math.abs(back.hi[150]! - m.hi[150]!) < 1 / 255 + 1e-6);
});

test('a stored full measurement is checked, and still feeds the old player', async () => {
  const { parseWave, parsePeaks, waveOf, WAVE_TAG, DEMO_LIMITS } = await import('../src/lib/demos.ts');
  const { packPeaksUrl, measurePeaks } = await import('../src/lib/sound.ts');
  const url = packPeaksUrl(measurePeaks([Float32Array.from({ length: 40000 }, (_, i) => Math.sin(i / 9) * 0.5)], 2000));
  assert.equal(parseWave(url), url);
  for (const bad of [null, '', 'abc', url + '!!!!', '<script>'.repeat(20), 'A'.repeat(8004)]) assert.equal(parseWave(bad), null);
  assert.equal(waveOf(WAVE_TAG + url), url);
  assert.equal(waveOf('1,2,3'), null);
  const old = parsePeaks(WAVE_TAG + url)!;
  assert.equal(old.length, DEMO_LIMITS.peaks);
  assert.ok(old.every((v) => v >= 0 && v <= 100) && Math.max(...old) === 100);
  assert.equal(parsePeaks(WAVE_TAG + 'AAAA'.repeat(40)), null); // silence: a plain line
});
