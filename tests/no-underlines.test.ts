import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Opus does not underline controls, names or navigation (docs/visual-identity.md). An underline is kept only where a
 * link stands inside a sentence and nothing else would tell it from the words around it. Those rules are listed here,
 * so a new underline is a decision somebody makes and not one that returns by copying.
 */
const SENTENCES = ['.rel__note a', '.hero__studios a', '.app__alt a, .link', '.cdlg__msg a', '.ins-cap a', '.lp__host a', '.lp-credits a', '.lp-chat__empty a', '.ms-b a', '.au__alt a, .au__quiet', '.sm__alt a, .sm__link', '.link', '.fp__body a', '.nw__sum a', '.wg__credit a', '.sg__tt small a'];
/** Owned by the profile work (its own thread), and playgrounds that no page uses. Take a line out once its file is done. */
const ELSEWHERE = [/^src\/pages\/\[handle\]\.astro$/, /^src\/pages\/account\/profile\.astro$/, /^src\/styles\/lab\/profile-/];

const files = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? files(p) : /\.(css|astro)$/.test(f) ? [p] : []; });
test('an underline is only for a link inside a sentence', () => {
  const bad: string[] = [];
  for (const f of files('src').filter((x) => !ELSEWHERE.some((e) => e.test(x)))) {
    const css = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const m of css.matchAll(/([^{}]+)\{([^{}]*text-decoration(?:-line)?:[^;}]*underline[^{}]*)\}/g)) {
      const sel = m[1]!.trim().split('\n').pop()!.trim();
      if (!SENTENCES.includes(sel)) bad.push(f + ': ' + sel);
    }
  }
  assert.deepEqual(bad, []);
});
