import test from 'node:test';
import assert from 'node:assert/strict';
import { TONES, faceAttrs, initials, tone } from '../src/lib/face.ts';

test('initials are the first and last word, one letter for one word, and nothing for nothing', () => {
  for (const [n, i] of [['Pia Producer', 'PP'], ['Scenic', 'S'], ['DJ Kool Herc', 'DH'], ['  élan  vital ', 'ÉV'], ['@bogo', 'B'], ['21 Savage', '2S'], ['李 小龙', '李小'], ['"Q" Parker', 'QP'], ['', ''], ['✨', ''], [null, '']] as const) assert.equal(initials(n), i, String(n));
});
test('a name always has the same tone, and a list of names uses all of them', () => {
  assert.equal(tone('Pia Producer'), tone(' pia producer '));
  const seen = new Set<number>();
  for (const n of ['Pia Producer', 'Eli Engineer', 'Ines Calder', 'Keisha Bell', 'Mara Muse', 'Odessa One', 'Wes Writer', 'Rowan Bare', 'Demi Demos', 'Nia Newcomer', 'Theo M', 'Jules Ito', 'Kira W', 'Ana Reyes', 'Dre H']) { const t = tone(n); assert.ok(t >= 0 && t < TONES); seen.add(t); }
  assert.ok(seen.size >= 5, String(seen.size));
});
test('a name can never break out of the attribute, and a photo needs no initials', () => {
  assert.equal(faceAttrs('"><script> x'), ' data-i="SX" data-tone="' + tone('"><script> x') + '"');
  assert.equal(faceAttrs('Pia', '/media/x.jpg'), '');
});
