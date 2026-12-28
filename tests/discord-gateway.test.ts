import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyVoice, backoff, gatewayUrl, inChannel, snapshot, GATEWAY_URL, INTENTS } from '../src/lib/discord-gateway.ts';

const A = '100000000000000001', B = '100000000000000002', BOT = '100000000000000009', C1 = '200000000000000001', C2 = '200000000000000002';

test('intents are guilds and voice states only', () => assert.equal(INTENTS, 129));

test('snapshot lists people in voice, with names, without bots', () => {
  const m = snapshot({
    voice_states: [{ user_id: A, channel_id: C1, self_mute: true }, { user_id: BOT, channel_id: C1 }, { user_id: B, channel_id: null }, { user_id: 'x', channel_id: C1 }],
    members: [{ nick: 'Ava', user: { id: A, username: 'ava1' } }, { user: { id: BOT, username: 'music', bot: true } }],
  });
  assert.deepEqual([...m.values()], [{ id: A, channel: C1, muted: true, deaf: false, name: 'Ava', avatar: null, at: 0 }]);
});

test('join, mute, move and leave each report the channels that changed', () => {
  const m = snapshot({});
  assert.deepEqual(applyVoice(m, { user_id: A, channel_id: C1, member: { user: { id: A, global_name: 'Ava G', username: 'ava' } } }, 5), [C1]);
  assert.equal(inChannel(m, C1)[0].name, 'Ava G');
  assert.deepEqual(applyVoice(m, { user_id: A, channel_id: C1 }), [], 'nothing shown changed');
  assert.equal(inChannel(m, C1)[0].name, 'Ava G', 'the name is kept when an event carries none');
  assert.deepEqual(applyVoice(m, { user_id: A, channel_id: C1, self_deaf: true }), [C1]);
  assert.deepEqual(inChannel(m, C1)[0], { id: A, channel: C1, muted: true, deaf: true, name: 'Ava G', avatar: null, at: 5 });
  assert.deepEqual(applyVoice(m, { user_id: A, channel_id: C2 }), [C1, C2]);
  assert.deepEqual(applyVoice(m, { user_id: A, channel_id: null }), [C2]);
  assert.equal(m.size, 0);
  assert.deepEqual(applyVoice(m, { user_id: A, channel_id: null }), []);
});

test('a bot joining is never listed', () => {
  const m = snapshot({});
  assert.deepEqual(applyVoice(m, { user_id: BOT, channel_id: C1, member: { user: { id: BOT, bot: true } } }), []);
  assert.equal(m.size, 0);
});

test('names lose control characters and are cut', () => {
  const m = snapshot({});
  applyVoice(m, { user_id: A, channel_id: C1, member: { nick: 'A\u0007va' + 'x'.repeat(80) } });
  assert.equal(inChannel(m, C1)[0].name.length, 40);
  assert.ok(!inChannel(m, C1)[0].name.includes('\u0007'));
});

test('backoff grows and stops at five minutes', () => {
  assert.equal(backoff(1), 2000); assert.equal(backoff(2), 4000); assert.equal(backoff(50), 300_000);
});

test('only a loopback stand-in replaces Discord', () => {
  assert.equal(gatewayUrl('http://127.0.0.1:8793'), 'ws://127.0.0.1:8793/gateway');
  assert.equal(gatewayUrl('http://evil.example:80'), GATEWAY_URL);
  assert.equal(gatewayUrl('https://127.0.0.1:8793'), GATEWAY_URL);
  assert.equal(gatewayUrl(undefined), GATEWAY_URL);
});
