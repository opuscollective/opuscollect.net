import test from 'node:test';
import assert from 'node:assert/strict';
import { fromDiscordEvent, liveCount, voiceRooms } from '../src/lib/discord-events.ts';

const base = { id: '1234567890123', guild_id: '9876543210987', name: ' Beat cypher ', scheduled_start_time: '2026-12-01T20:00:00+00:00', status: 2 };

test('a live Discord event becomes a live session with a Discord-only join link', () => {
  const s = fromDiscordEvent({ ...base, description: 'Bring a loop', user_count: 14, image: 'abc123', scheduled_end_time: '2026-12-01T22:00:00+00:00' })!;
  assert.equal(s.status, 'live');
  assert.equal(s.title, 'Beat cypher');
  assert.equal(s.joinUrl, 'https://discord.com/events/9876543210987/1234567890123');
  assert.equal(s.people, 14);
  assert.equal(s.endAt! - s.startAt, 2 * 3_600_000);
  assert.match(s.imageUrl!, /^https:\/\/cdn\.discordapp\.com\/guild-events\/1234567890123\/abc123\.png/);
});

test('statuses map, and odd input is dropped', () => {
  assert.equal(fromDiscordEvent({ ...base, status: 1 })!.status, 'scheduled');
  assert.equal(fromDiscordEvent({ ...base, status: 3 })!.status, 'ended');
  assert.equal(fromDiscordEvent({ ...base, status: 4 })!.status, 'canceled');
  assert.equal(fromDiscordEvent({ ...base, status: 9 }), null);
  assert.equal(fromDiscordEvent({ ...base, id: '12/../evil' }), null);
  assert.equal(fromDiscordEvent({ ...base, name: '  ' }), null);
  assert.equal(fromDiscordEvent({ ...base, scheduled_start_time: 'soon' }), null);
  assert.equal(fromDiscordEvent({ ...base, image: '../x' })!.imageUrl, null);
});

test('pin counts stay short at any size', () => {
  assert.deepEqual([1, 999, 1000, 1250, 12_400, 100_000, 2_300_000].map(liveCount), ['1', '999', '1K', '1.2K', '12K', '100K', '2.3M']);
});

test('voice channels with two or more people are rooms; AFK and near-empty ones are not', () => {
  const w = {
    name: 'Sample', instant_invite: 'https://discord.com/invite/abc123',
    channels: [{ id: '11111111', name: "Kay's room" }, { id: '22222222', name: 'AFK' }, { id: '33333333', name: 'Join to create' }, { id: '44444444', name: 'Cypher' }],
    members: [{ channel_id: '11111111' }, { channel_id: '11111111' }, { channel_id: '11111111' }, { channel_id: '22222222' }, { channel_id: '22222222' }, { channel_id: '33333333' }, { channel_id: '44444444' }, { channel_id: '44444444' }, {}],
  };
  const rooms = voiceRooms(w, '9876543210987');
  assert.deepEqual(rooms.map((r) => [r.title, r.people]), [["Kay's room", 3], ['Cypher', 2]]);
  assert.equal(rooms[0].joinUrl, 'https://discord.com/invite/abc123');
  assert.equal(voiceRooms({ ...w, instant_invite: 'https://evil.example/x' }, '9876543210987')[0].joinUrl, 'https://discord.com/channels/9876543210987/11111111');
  assert.deepEqual(voiceRooms({}, '9876543210987'), []);
});
