import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sampleAllowed, clanSampleClause } from '../src/lib/sample-data.ts';

test('samples need the switch and never reach production', () => {
  assert.equal(sampleAllowed({ SHOW_SAMPLE_DATA: '1', SITE_ENV: 'preview' }), true);
  assert.equal(sampleAllowed({ SHOW_SAMPLE_DATA: '1' }), true);
  assert.equal(sampleAllowed({ SHOW_SAMPLE_DATA: '1', SITE_ENV: 'production' }), false);
  assert.equal(sampleAllowed({ SHOW_SAMPLE_DATA: '0', SITE_ENV: 'preview' }), false);
  assert.equal(sampleAllowed({}), false);
});

test('sample groups are filtered out of the groups query unless allowed', () => {
  assert.match(clanSampleClause(false), /is_sample = 0/);
  assert.equal(clanSampleClause(true), '');
});
