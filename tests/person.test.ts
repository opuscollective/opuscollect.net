import { test } from 'node:test';
import assert from 'node:assert/strict';
import { facesHtml, personHtml } from '../src/lib/person.ts';

test('a person with no photo gets the Opus mark, never initials', () => {
  const html = personHtml({ name: 'June Park', href: '/june', line: 'Audio Engineer' });
  assert.match(html, /class="person__pic st-blank"/);
  assert.doesNotMatch(html, />JP<|>J</);
  assert.match(html, /<a class="person" href="\/june">/);
  assert.match(html, /<small>Audio Engineer<\/small>/);
});

test('someone who is not a member is not a link', () => {
  const html = personHtml({ name: 'Arden Cole', line: 'Not on Opus' }, { size: 'xl', stack: true });
  assert.match(html, /^<span class="person person--xl person--stack">/);
});

test('names, lines and photo addresses are escaped', () => {
  const html = personHtml({ name: '<b>x</b>', href: '/a"b', photo: '/media/p/a").jpg', line: 'A & B' });
  assert.doesNotMatch(html, /<b>x<\/b>/);
  assert.match(html, /A &amp; B/);
  assert.doesNotMatch(html, /url\(&quot;[^&]*"\)/);
  assert.doesNotMatch(html, /a"b/);
});

test('faces show at most three circles', () => {
  const html = facesHtml([{ name: 'a' }, { name: 'b' }, { name: 'c' }, { name: 'd' }]);
  assert.equal(html.match(/person__pic/g)?.length, 3);
});
