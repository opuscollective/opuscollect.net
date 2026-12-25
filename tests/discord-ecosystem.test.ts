import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { BLUEPRINT, CHANNELS, ONBOARDING, ROLES, SERVER_GUIDE } from '../src/data/discord-server.ts';
import { TAXONOMY } from '../src/data/taxonomy.ts';
import { COMMANDS, GIVEN, MAPPABLE, capacity, compareServer, goal, goals, hello, home, noCard, panel, plainName, powersOf, profileCard, quiet, roleChanges, rolesFor, sessionList, signedByDiscord, specialtyRole, topOf, whyNotGive } from '../src/lib/discord-ecosystem.ts';

const G = '1', SITE = 'https://opus.test';
const role = (id: string, name: string, position = 1, permissions = '0', managed = false) => ({ id, name, position, permissions, managed });

test('Opus can never give a team role or one given by hand', () => {
  for (const r of GIVEN) assert.equal(r.owner, 'opus');
  assert.ok(!MAPPABLE.some((r) => ['team', 'moderator', 'founding', 'guide'].includes(r.key)));
  assert.ok(!GIVEN.some((r) => r.key === 'core'));
});

test('a role with any power, above the bot, managed or for everyone is refused', () => {
  assert.equal(whyNotGive(role('5', 'x', 3), G, 10), '');
  assert.match(whyNotGive(undefined, G, 10), /no longer/);
  assert.match(whyNotGive(role(G, '@everyone', 0), G, 10), /everyone/);
  assert.match(whyNotGive(role('5', 'x', 3, '0', true), G, 10), /another app/);
  assert.match(whyNotGive(role('5', 'x', 10), G, 10), /above/);
  for (const n of [3, 4, 5, 28, 1, 2, 13, 17, 40]) assert.match(whyNotGive(role('5', 'x', 3, String(1n << BigInt(n))), G, 10), /carries/, String(n));
  assert.ok(powersOf('not a number').includes('Administrator'));
  assert.equal(powersOf(String((1n << 10n) | (1n << 11n) | (1n << 20n))).length, 0);
  assert.equal(topOf([role('5', 'a', 3), role('6', 'b', 9)], ['5']), 3);
});

test('a role that opens a hidden channel, or has power inside one, is refused', () => {
  const V = String(1n << 10n), o = (id: string, allow: string, deny = '0') => ({ id, type: 0, allow, deny });
  const ch = (...permission_overwrites: ReturnType<typeof o>[]) => [{ id: '9', name: 'team', type: 0, permission_overwrites }];
  const why = (c: ReturnType<typeof ch>, all?: string) => whyNotGive(role('5', 'x', 3), G, 10, c, all);
  assert.match(why(ch(o(G, '0', V), o('5', V))), /into team/);
  assert.match(why(ch(o('5', String(1n << 13n)))), /Manage Messages in team/);
  assert.match(why(ch(o('5', V)), '0'), /into team/);
  assert.equal(why(ch(o('5', V)), V), '');
  assert.equal(why(ch(o(G, '0', V), o('6', V))), '');
  const CONNECT = String(1n << 20n), SEND = String(1n << 11n);
  assert.match(why(ch(o(G, '0', CONNECT), o('5', CONNECT)), String((1n << 10n) | (1n << 20n))), /more than everyone else has in team/);
  assert.match(why(ch(o(G, '0', SEND), o('5', SEND)), String((1n << 10n) | (1n << 11n))), /more than everyone else/);
  // A server that hides everything from everyone and opens it with one role.
  assert.match(whyNotGive(role('5', 'x', 3, V), G, 10, [], '0'), /everyone else doesn’t have/);
  assert.equal(whyNotGive(role('5', 'x', 3, V), G, 10, [], V), '');
});

test('what a role says about someone needs their own yes, and nothing is held by someone who is out', () => {
  const f = { inside: true, shown: false, verified: true, specialties: ['producer'] };
  assert.deepEqual([...rolesFor(f)], ['member']);
  assert.deepEqual([...rolesFor({ ...f, shown: true })].sort(), ['member', 'producers', 'verified']);
  assert.equal(rolesFor({ ...f, inside: false, shown: true }).size, 0);
});

test('every specialty but "other" has one role', () => {
  const none = TAXONOMY.filter((s) => !specialtyRole(s.id)).map((s) => s.disciplines[0]);
  assert.deepEqual([...new Set(none)], ['other']);
  assert.equal(specialtyRole('beatmaker'), 'producers');
  assert.equal(specialtyRole('rapper'), 'artists');
  assert.equal(specialtyRole('dj'), 'musicians');
  assert.equal(specialtyRole('mixing-engineer'), 'engineers');
  assert.equal(specialtyRole('nope'), null);
});

test('role changes touch only chosen, allowed roles, settle at once and never take a specialty away', () => {
  const chosen = { member: '10', verified: '11', producers: '12', artists: '13', team: '99' }, may = () => true;
  assert.deepEqual(roleChanges(new Set(['member', 'producers']), ['50'], chosen, may), { add: ['10', '12'], remove: [] });
  assert.deepEqual(roleChanges(new Set(['member', 'producers']), ['50', '10', '12'], chosen, may), { add: [], remove: [] });
  assert.deepEqual(roleChanges(new Set(), ['50', '99', '10', '11', '12'], chosen, may), { add: [], remove: ['10', '11'] });
  assert.deepEqual(roleChanges(new Set(['member', 'team']), [], chosen, (id) => id !== '10'), { add: [], remove: [] });
  assert.deepEqual(roleChanges(new Set(), ['10'], chosen, () => false), { add: [], remove: ['10'] }); // opened up since: it still comes off
  assert.deepEqual(roleChanges(new Set(['member']), [], {}, may), { add: [], remove: [] });
  // Two names pointing at one role: it is not given and taken in the same breath.
  assert.deepEqual(roleChanges(new Set(['member']), ['10'], { member: '10', verified: '10' }, may), { add: [], remove: [] });
});

test('comparing finds decorated names, never proposes a removal and lists the rest', () => {
  assert.equal(plainName('『🎧』 Producer ・'), 'producer');
  const roles = [role(G, '@everyone', 0), role('2', '🎧・Producer', 4), role('3', 'Level 10', 2), role('4', 'MEE6', 9, '8', true), role('5', 'Core Collective', 5, String(1n << 13n))];
  const channels = [{ id: '20', name: '📢・announcements', type: 5 }, { id: '21', name: 'rules', type: 0 }, { id: '22', name: 'memes', type: 0, parent_id: '23' }, { id: '23', name: 'General Chatting', type: 4 }, { id: '24', name: 'Late night', type: 2 }];
  const d = compareServer(roles, channels, G, {}, new Set(['24']));
  const by = (l: { key: string; verdict: string; now: string | null; note: string }[], k: string) => l.find((x) => x.key === k)!;
  assert.equal(d.deletes, 0);
  assert.equal(by(d.roles, 'producers').verdict, 'rename');
  assert.equal(by(d.roles, 'core').verdict, 'keep');
  assert.match(by(d.roles, 'core').note, /Manage Messages/);
  assert.equal(by(d.roles, 'member').verdict, 'add');
  assert.equal(by(d.channels, 'welcome').now, 'rules');
  assert.equal(by(d.channels, 'c-community').now, 'General Chatting');
  assert.deepEqual(d.otherRoles.map((r) => r.name), ['Level 10']);
  assert.deepEqual(d.otherChannels.map((c) => c.name), ['memes']);
  assert.equal(d.otherChannels[0].under, 'General Chatting');
  // The admin's own choice wins over the name.
  assert.equal(by(compareServer(roles, channels, G, { member: '3' }).roles, 'member').now, 'Level 10');
});

test('capacity speaks up at 60, 75, 85 and 95 percent', () => {
  assert.deepEqual([299, 300, 375, 425, 475, 500].map((n) => capacity(n, 500).load), ['fine', 'watch', 'soon', 'near', 'full', 'full']);
});

test('the plan is whole: unique keys, real references, a small number of roles', () => {
  const rk = ROLES.map((r) => r.key), ck = CHANNELS.map((c) => c.key);
  assert.equal(new Set(rk).size, rk.length); assert.equal(new Set(ck).size, ck.length);
  assert.equal(new Set(ROLES.map((r) => plainName(r.name))).size, ROLES.length);
  assert.ok(ROLES.length <= 20);
  for (const c of CHANNELS) if (c.under) assert.equal(CHANNELS.find((x) => x.key === c.under)?.kind, 'category');
  for (const q of ONBOARDING) for (const o of q.options) {
    for (const r of ('roles' in o ? o.roles : [])) assert.ok(['specialty', 'notify'].includes(ROLES.find((x) => x.key === r)!.family), r);
    for (const c of ('channels' in o ? o.channels : [])) assert.ok(ck.includes(c), c);
    assert.ok(o.title.length <= 50);
  }
  for (const g of SERVER_GUIDE) assert.ok(ck.includes(g.channel));
});

test('every Blueprint step opens a page that exists', () => {
  for (const g of BLUEPRINT) for (const s of g.steps) {
    const p = s.path.split('?')[0];
    assert.ok(existsSync('src/pages' + p + '.astro') || existsSync('src/pages' + p + '/index.astro'), p);
    assert.ok(!/event|future|coming soon/i.test(s.text + s.path));
  }
});

test('messages fit Discord: up to five rows of five, short labels, nobody pinged, only links to Opus', () => {
  const list = Array.from({ length: 9 }, (_, i) => ({ title: 'T' + i, host: 'H', href: '/sessions/' + i, live: true, startAt: 0, left: 1, looking: '' }));
  const all = [panel(SITE), hello(SITE, 'invited', '/invite/abc'), hello(SITE, 'private', null), hello(SITE, 'open', null), hello(SITE, 'connect', null), home(SITE, { name: 'A', handle: 'a', shown: true }), home(SITE, { name: 'A', handle: null, shown: false }), noCard(), goals(), ...BLUEPRINT.map((g) => goal(SITE, g.key)!), sessionList(SITE, list), sessionList(SITE, []), profileCard(SITE, { name: 'A', handle: 'a', role: 'Producer', city: 'Atlanta', tagline: '', verified: true })];
  for (const m of all) {
    assert.deepEqual(m.allowed_mentions, { parse: [] });
    assert.ok((m.components ?? []).length <= 5);
    for (const r of m.components ?? []) { assert.ok(r.components.length >= 1 && r.components.length <= 5); for (const b of r.components) { assert.ok(b.label.length >= 1 && b.label.length <= 80); assert.ok(b.url ? b.style === 5 && b.url.startsWith(SITE + '/') : /^op:/.test(b.custom_id!)); } }
    assert.ok(!/—|coming soon/i.test(JSON.stringify(m)));
  }
  assert.ok(!JSON.stringify(hello(SITE, 'private', '/invite/secret')).includes('secret'));
  assert.equal(goal(SITE, 'nope'), null);
  for (const c of COMMANDS) assert.deepEqual([c.contexts[0], c.integration_types[0]], [0, 0]);
});

test('a member’s words can’t format, ping or pose as a link', () => {
  const q = quiet('**@everyone** <@123> [x](https://evil.example) `c`\u202e\n#hi');
  assert.ok(!/(^|[^\\])[*`_~|<>[\]()#@]/.test(q), q);
  assert.ok(!q.includes('https://')); assert.ok(!q.includes('\u202e') && !q.includes('\n'));
});

test('only what Discord signed, just now, over exactly these bytes', async () => {
  const k = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']) as CryptoKeyPair;
  const hex = (b: ArrayBuffer) => Buffer.from(b).toString('hex');
  const pub = hex(await crypto.subtle.exportKey('raw', k.publicKey)), at = Date.now(), ts = String(Math.floor(at / 1000));
  const sign = async (s: string) => hex(await crypto.subtle.sign('Ed25519', k.privateKey, new TextEncoder().encode(s)));
  const sig = await sign(ts + '{"type":1}');
  assert.equal(await signedByDiscord(pub, sig, ts, '{"type":1}', at), true);
  assert.equal(await signedByDiscord(pub, sig, ts, '{"type":2}', at), false);
  assert.equal(await signedByDiscord(pub, sig, String(Number(ts) + 1), '{"type":1}', at), false);
  assert.equal(await signedByDiscord(pub, sig, ts, '{"type":1}', at + 301_000), false);
  for (const [a, b, c] of [['', sig, ts], [pub, null, ts], [pub, 'zz', ts], [pub, sig, null], [pub, '00'.repeat(64), ts], ['00'.repeat(32), sig, ts]] as const) assert.equal(await signedByDiscord(a, b, c, '{"type":1}', at), false);
});

test('nothing in Opus can delete or edit an existing role or channel from the server page', () => {
  const src = readFileSync('src/server/discord-ecosystem.ts', 'utf8');
  assert.ok(!/channels\/\$\{[^}]+\}`, '(DELETE|PATCH)'/.test(src));
  assert.ok(!/\/roles\/\$\{[^}]+\}`, '(DELETE|PATCH)'/.test(src));
});
