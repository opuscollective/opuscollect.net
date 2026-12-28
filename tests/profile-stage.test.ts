import test from 'node:test';
import assert from 'node:assert/strict';
import { GROUND, nameSize, pick, shares, type Tone } from '../src/lib/profile-stage.ts';

const lin = (v: number) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const contrast = (a: number, b: number) => { const [x, y] = [lin(a), lin(b)].sort((p, q) => q - p) as [number, number]; return (x + 0.05) / (y + 0.05); };
// The header's own inks as greys: --text and --text-2 of each theme (profile-top.css).
const INK = { dark: { name: 0xf4, quiet: 0xca }, light: { name: 0x11, quiet: 0x3a } } as const;

test('words stay readable over any picture, once it is measured', () => {
  for (const tone of ['dark', 'light'] as Tone[]) for (let at = 0; at <= 255; at++) {
    const s = shares(tone, at), page = GROUND[tone].page;
    const on = (k: number) => page + (at - page) * k;
    assert.ok(contrast(INK[tone].name, on(s.name)) >= 4.5, `${tone} name over ${at}: ${contrast(INK[tone].name, on(s.name))}`);
    assert.ok(contrast(INK[tone].quiet, on(s.quiet)) >= 4.5, `${tone} quiet over ${at}: ${contrast(INK[tone].quiet, on(s.quiet))}`);
  }
});
test('with nothing measured the worst picture is assumed', () => {
  assert.deepEqual(shares('dark'), shares('dark', 255));
  assert.deepEqual(shares('light'), shares('light', 0));
});
test('a picture on the page\'s own side stays deeper than one against it', () => {
  assert.ok(shares('dark', 40).name > shares('dark', 240).name);
  assert.ok(shares('light', 230).name > shares('light', 20).name);
});
test('one bright pixel does not rule the picture', () => {
  assert.equal(pick([...Array(99).fill(20), 255], 0.9), 20);
  assert.equal(pick([], 0.9), 255);
  assert.equal(pick([], 0.1), 0);
});
test('a name has three sizes', () => {
  assert.equal(nameSize('Bogo'), 'l');
  assert.equal(nameSize('Marcus Delacroix'), 'm');
  assert.equal(nameSize('Alexandria Montgomery-Livingstone'), 's');
});
