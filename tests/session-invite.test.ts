import test from 'node:test';
import assert from 'node:assert/strict';
import { inviteAction, inviteHtml, inviteState, type InviteCard, type InviteSession } from '../src/lib/session-invite.ts';

const card = (s: Partial<InviteSession> = {}): InviteCard => ({ href: '/sessions/abc', title: 'Late <Night>', sub: 'Hosted by Dre Halston', session: { state: 'live', host: 'Dre Halston', faces: [null, null], count: 3, spots: 6, seat: 'invited', when: 'Fri 8 PM', private: false, ...s } });

test('the action is one the server would accept', () => {
  const T: [Partial<InviteSession>, string, string][] = [
    [{}, 'live', 'Join Session'], [{ seat: null }, 'ask', 'Ask to join'], [{ seat: 'requested' }, 'asked', 'Waiting for Dre'], [{ seat: 'declined' }, 'declined', 'Not this time'],
    [{ seat: null, locked: true }, 'locked', 'Room is locked'], [{ locked: true }, 'live', 'Join Session'], [{ seat: 'host' }, 'in', 'Open Session'], [{ seat: 'accepted', count: 6 }, 'in', 'Open Session'],
    [{ count: 6 }, 'full', 'Session is full'], [{ state: 'upcoming' }, 'upcoming', 'Answer invite'], [{ state: 'upcoming', seat: null }, 'upcoming', 'View Session'],
    [{ state: 'ended' }, 'expired', 'View Session'], [{ state: 'ended', seat: 'accepted' }, 'ended', 'View Session'],
  ];
  for (const [s, state, action] of T) { assert.equal(inviteState(card(s)), state, JSON.stringify(s)); assert.equal(inviteAction(card(s)), action, JSON.stringify(s)); }
});
test('a Session this person may not open says so and nothing else', () => {
  const h = inviteHtml({ ...card(), gone: true });
  assert.ok(!/Dre|Night|href|of 6/.test(h)); assert.match(h, /isn’t open to you/);
});
test('people are in a Session that is happening and going to one that is not, and words are escaped', () => {
  assert.match(inviteHtml(card()), /3 of 6 in</); assert.match(inviteHtml(card({ state: 'upcoming' })), /3 of 6 going</); assert.match(inviteHtml(card({ state: 'ended', count: 1 })), /1 person</);
  assert.match(inviteHtml(card()), /Late &lt;Night&gt;/);
  // A quote in a picture's address cannot end the quoted url() it stands in.
  assert.match(inviteHtml(card({ faces: ['/a.jpg")url(x'] })), /--inv-art:url\(&quot;\/a\.jpg%22\)url\(x&quot;\)"/);
});
test('something with nothing to press is not drawn as a button', () => { for (const s of [{ seat: 'requested' }, { seat: 'declined' }, { count: 6 }, { seat: null, locked: true }]) assert.match(inviteHtml(card(s)), /ms-card__b is-quiet/); });
