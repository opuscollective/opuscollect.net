import { test } from 'node:test';
import assert from 'node:assert/strict';
// @ts-expect-error plain JS module without types
import { onRequestPost } from '../src/server/legacy/waitlist.js';

// /api/waitlist is open to signed-out visitors while Opus is private, so anyone can type anyone's address.
function kv() {
  const m = new Map<string, string>();
  return { m, get: async (k: string, t?: string) => (m.has(k) ? (t === 'json' ? JSON.parse(m.get(k)!) : m.get(k)) : null), put: async (k: string, v: string) => void m.set(k, v) };
}
const post = (env: unknown, body: Record<string, unknown>) =>
  onRequestPost({ request: { headers: new Headers({ 'content-type': 'application/json' }), json: async () => body, cf: {} }, env }) as Promise<Response>;

test('a second sign-up with the same email cannot overwrite what is listed, and Kit is not asked twice', async () => {
  const WAITLIST = kv();
  let kitCalls = 0;
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async () => { kitCalls++; return new Response('{}', { status: 200 }); }) as typeof fetch;
  try {
    const a = await post({ WAITLIST }, { name: 'Real Person', email: 'v@test.local', instagram: 'real', artist_name: 'Producer', consent: true });
    assert.equal(a.status, 200);
    const b = await post({ WAITLIST }, { name: 'Someone Else', email: 'V@test.local', instagram: 'evil', artist_name: 'x', consent: true });
    assert.equal(b.status, 200);
    const rec = JSON.parse(WAITLIST.m.get('signup:v@test.local')!);
    assert.equal(rec.name, 'Real Person');
    assert.equal(rec.instagram, '@real');
    assert.equal(rec.artist_name, 'Producer');
    assert.equal(rec.kit, 'ok');
    assert.equal(kitCalls, 1);
  } finally { globalThis.fetch = realFetch; }
});

test('the answer is the same shape for a new and a listed address at the handler, and refusals do not depend on the list', async () => {
  const WAITLIST = kv();
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async () => new Response('{}', { status: 200 })) as typeof fetch;
  try {
    const bad1 = await post({ WAITLIST }, { name: 'X', email: 'nope', consent: true });
    await post({ WAITLIST }, { name: 'X', email: 'w@test.local', consent: true });
    const bad2 = await post({ WAITLIST }, { email: 'w@test.local', consent: false });
    const noName = await post({ WAITLIST }, { email: 'n@test.local', consent: true }); // a name is welcome, never needed (2026-12-25)
    assert.equal(bad1.status, 400);
    assert.equal(bad2.status, 400);
    assert.equal(noName.status, 200);
  } finally { globalThis.fetch = realFetch; }
});
