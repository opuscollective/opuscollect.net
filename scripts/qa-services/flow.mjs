// End-to-end check of Services against the local server. Fixtures are clearly named test members.
import { execSync } from 'node:child_process';
const B = 'http://localhost:' + (process.env.PORT || 8787);
const repo = process.cwd();
const sql = (q) => execSync(`npx wrangler d1 execute opus-db --local --json --command ${JSON.stringify(q)}`, { cwd: repo, stdio: ['ignore', 'pipe', 'ignore'] }).toString();
let pass = 0, fail = 0;
const seen = (id) => { const x = JSON.parse(sql(`SELECT price_cents, updated_at FROM projects WHERE id = '${id}'`))[0].results[0]; return { price: x.price_cents, seen: x.updated_at }; };
const ok = (c, name, extra = '') => { if (c) pass++; else { fail++; console.log('FAIL', name, extra); } };
class U {
  constructor(n) { this.n = n; this.cookie = ''; }
  async req(path, body, method = 'POST') {
    const r = await fetch(B + path, { method, redirect: 'manual', headers: { 'content-type': 'application/json', cookie: this.cookie, origin: B }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.getSetCookie?.() ?? [];
    if (sc.length) this.cookie = [...new Map([...this.cookie.split('; ').filter(Boolean), ...sc.map((c) => c.split(';')[0])].map((c) => [c.split('=')[0], c])).values()].join('; ');
    let data = {}; const txt = await r.text(); try { data = JSON.parse(txt); } catch { data = { html: txt }; }
    return { status: r.status, data };
  }
  sv(action, body) { return this.req('/api/services/' + action, body); }
  get(path) { return this.req(path, null, 'GET'); }
}
const mk = async (n, specialty) => {
  const u = new U(n);
  const r = await u.req('/api/auth/register', { email: n + '-test@example.com', password: 'Test-pass-12345!', agree: true, adult: true });
  if (r.status !== 200) { const l = await u.req('/api/auth/login', { email: n + '-test@example.com', password: 'Test-pass-12345!' }); if (l.status !== 200) throw new Error('login ' + n + JSON.stringify(l.data)); }
  // Private early access: an account with no invitation opens nothing until its email is confirmed, so confirm first (dan stays unconfirmed on purpose).
  if (!n.startsWith('dan')) { sql(`UPDATE users SET email_verified_at = 1 WHERE email = '${n}-test@example.com'`); await u.req('/api/auth/login', { email: n + '-test@example.com', password: 'Test-pass-12345!' }); }
  await u.req('/api/profile', { displayName: n[0].toUpperCase() + n.slice(1) + ' Test', primarySpecialty: specialty, handle: n + '-test' });
  return u;
};
sql("DELETE FROM rate_limits");
const [ava, ben, cal, dan] = [await mk('ava', 'recording-artist'), await mk('ben', 'producer'), await mk('cal', 'producer'), await mk('dan', 'recording-artist')];
sql("UPDATE users SET email_verified_at = 1 WHERE email LIKE '%-test@example.com' AND email NOT LIKE 'dan%'; UPDATE profiles SET status = 'published' WHERE handle IN ('ava-test','ben-test','cal-test')");
// re-login so the session reflects the confirmed email
for (const u of [ava, ben, cal]) await u.req('/api/auth/login', { email: u.n + '-test@example.com', password: 'Test-pass-12345!' });

// --- listing
let r = await dan.sv('service', { title: 'Mix a song', category: 'mixing', price: '150', deliverables: 'Stereo mix' });
ok(r.status === 403 || r.status === 401, 'unconfirmed member cannot list (the private gate answers 401 before the service does)', JSON.stringify(r));
r = await ben.sv('service', { title: 'Mix a song', category: 'nope', price: '150' }); ok(r.status === 400 && r.data.field === 'category', 'bad category');
r = await ben.sv('service', { title: 'Mix a song', category: 'mixing', price: '5' }); ok(r.status === 400 && r.data.field === 'price', 'price floor');
r = await ben.sv('service', { title: 'Mix a song', category: 'mixing', price: '99999999' }); ok(r.status === 400, 'price ceiling');
r = await ben.sv('service', { title: 'Mix a song', category: 'mixing', priceKind: 'from', price: '150', deliverables: 'Stereo mix as WAV', turnaroundDays: '7', revisions: '1', mode: 'remote' });
ok(r.status === 200 && r.data.id, 'provider lists a service', JSON.stringify(r)); const sid = r.data.id;
r = await cal.sv('service', { id: sid, title: 'Hijacked', category: 'mixing', price: '150' }); ok(r.status === 404, 'another member cannot edit the service');
r = await cal.sv('service-state', { id: sid, to: 'removed' }); ok(r.status === 404, 'another member cannot remove the service');
r = await ava.get('/services'); ok(r.status === 200 && r.data.html.includes('Mix a song'), 'service is listed');
r = await new U('anon').get('/services/' + sid); ok(r.status === 302, 'visitor is sent to sign in');
r = await ava.get('/ben-test'); ok(r.data.html.includes('id="services"') && r.data.html.includes('Mix a song'), 'service on the profile for members');
r = await new U('anon').get('/ben-test'); ok(!r.data.html.includes('id="services"'), 'visitors do not see services on the profile');

// --- inquiry and project privacy
r = await ben.sv('inquire', { serviceId: sid, brief: 'I need my own thing mixed please.' }); ok(r.status === 400, 'cannot ask about your own service');
r = await ava.sv('inquire', { serviceId: sid, brief: 'short' }); ok(r.status === 400 && r.data.field === 'brief', 'brief required');
r = await ava.sv('inquire', { serviceId: sid, brief: 'A four minute R&B single, 40 stems, needed by January.' }); ok(r.status === 200, 'client asks', JSON.stringify(r)); const pid = r.data.id;
r = await cal.get('/projects/' + pid); ok(r.status === 404, 'a third member gets 404 on the project page');
r = await cal.sv('act', { id: pid, action: 'propose', scope: 'I will do it instead, cheaper and faster.', price: '50' }); ok(r.status === 404, 'a third member cannot act on the project');
r = await ava.sv('act', { id: pid, action: 'propose', scope: 'Client writes own proposal here ok.', price: '50' }); ok(r.status === 409, 'client cannot propose');
r = await ava.sv('act', { id: pid, action: 'paid' }); ok(r.status === 400, 'nobody can call paid');
r = await ava.sv('act', { id: pid, action: 'resolve_complete' }); ok(r.status === 400, 'member cannot use admin actions');
r = await ava.sv('act', { id: pid, action: 'accept', agree: true, ...seen(pid) }); ok(r.status === 409, 'cannot accept before a proposal');

// --- proposal needs payouts (mock payments are on)
r = await ben.sv('act', { id: pid, action: 'propose', scope: 'Full stereo mix, two rounds of notes, WAV and MP3.', price: '200', turnaroundDays: '7', revisions: '1' });
ok(r.status === 409 && r.data.field === 'payouts', 'proposal needs payouts first', JSON.stringify(r));
r = await ben.sv('payouts', {}); ok(r.status === 200 && String(r.data.url).includes('/services/payouts'), 'payout setup starts', JSON.stringify(r));
r = await ben.get('/services/payouts?mock=done'); ok(r.status === 200 && r.data.html.includes('You can be paid'), 'payout account becomes ready');
r = await ben.sv('act', { id: pid, action: 'propose', scope: 'Full stereo mix, two rounds of notes, WAV and MP3.', price: '200', turnaroundDays: '7', revisions: '1' }); ok(r.status === 200 && r.data.status === 'proposed', 'provider proposes', JSON.stringify(r));
r = await ben.sv('act', { id: pid, action: 'accept', agree: true, ...seen(pid) }); ok(r.status === 409, 'provider cannot accept own proposal');
r = await ava.sv('act', { id: pid, action: 'accept', agree: true, price: 20000, seen: 1 }); ok(r.status === 409, 'accepting a proposal that changed since it was read is refused', JSON.stringify(r));
r = await ava.sv('act', { id: pid, action: 'accept', agree: true, price: 5000, seen: seen(pid).seen }); ok(r.status === 409, 'accepting at another price is refused');
r = await ava.sv('act', { id: pid, action: 'accept' }); ok(r.status === 400 && r.data.field === 'agree', 'accept needs agreement');
r = await ava.sv('act', { id: pid, action: 'accept', agree: true, ...seen(pid) }); ok(r.status === 200 && r.data.status === 'accepted', 'client accepts, payment due', JSON.stringify(r));
r = await ben.sv('act', { id: pid, action: 'deliver' }); ok(r.status === 409, 'cannot deliver before payment');

// --- payment
r = await ben.sv('checkout', { id: pid }); ok(r.status === 404, 'provider cannot start checkout');
r = await cal.sv('checkout', { id: pid }); ok(r.status === 404, 'stranger cannot start checkout');
r = await ava.sv('checkout', { id: pid }); ok(r.status === 200 && String(r.data.url).includes('testpay='), 'client starts checkout', JSON.stringify(r));
const ref = decodeURIComponent(String(r.data.url).split('testpay=')[1]);
r = await ben.sv('test-pay', { id: pid, ref }); ok(r.status === 404, 'provider cannot mark it paid');
r = await ava.sv('test-pay', { id: pid, ref: 'mock_cs_wrong' }); ok(r.status === 409, 'wrong payment reference refused');
r = await ava.get('/projects/' + pid + '?testpay=' + encodeURIComponent(ref)); ok(r.data.html.includes('No money moves'), 'test payment page is labelled');
r = await ava.sv('test-pay', { id: pid, ref }); ok(r.status === 200, 'test payment completes', JSON.stringify(r));
r = await ava.sv('test-pay', { id: pid, ref }); ok(r.status === 409, 'the same payment cannot be used twice');
let row = JSON.parse(sql(`SELECT status, pay_state, fee_cents, fee_bps, price_cents FROM projects WHERE id = '${pid}'`))[0].results[0];
ok(row.status === 'active' && row.pay_state === 'paid' && row.fee_cents === 2000 && row.price_cents === 20000, 'paid project is active with a 10% fee recorded', JSON.stringify(row));

// --- delivery, revision, completion
r = await ava.sv('act', { id: pid, action: 'deliver' }); ok(r.status === 409, 'client cannot deliver');
r = await ben.sv('act', { id: pid, action: 'deliver', note: 'Files are in the Demo.' }); ok(r.status === 200, 'provider delivers');
r = await ava.sv('act', { id: pid, action: 'cancel' }); ok(r.status === 409, 'client cannot cancel a paid delivery');
r = await ava.sv('act', { id: pid, action: 'revise', note: 'x' }); ok(r.status === 400, 'revision needs a note');
r = await ava.sv('act', { id: pid, action: 'revise', note: 'Vocals up 1 dB in the hook please.' }); ok(r.status === 200, 'client asks for changes');
r = await ava.sv('act', { id: pid, action: 'cancel' }); ok(r.status === 409, 'client cannot cancel paid work while changes are being made');
r = await ben.sv('act', { id: pid, action: 'deliver' }); ok(r.status === 200, 'provider delivers again');
r = await ava.sv('act', { id: pid, action: 'revise', note: 'One more change please, thanks.' }); ok(r.status === 409, 'no revisions left');
r = await ben.sv('act', { id: pid, action: 'complete' }); ok(r.status === 409, 'provider cannot approve own delivery');
r = await ava.sv('act', { id: pid, action: 'complete' }); ok(r.status === 200 && r.data.status === 'completed', 'client approves');
row = JSON.parse(sql(`SELECT status, pay_state FROM projects WHERE id = '${pid}'`))[0].results[0]; ok(row.pay_state === 'released', 'payout released on approval', JSON.stringify(row));
r = await ava.sv('act', { id: pid, action: 'cancel' }); ok(r.status === 409, 'a completed project cannot be cancelled');
r = await ava.get('/projects/' + pid); ok(r.status === 200 && r.data.html.includes('approved the delivery'), 'record shows on the project page');
r = await ben.get('/projects/' + pid); ok(r.data.html.includes('You receive') && r.data.html.includes('$180'), 'provider sees what they receive');
ok(!(await ava.get('/projects/' + pid)).data.html.includes('You receive'), 'client is not shown the fee split');

// --- cancel with refund
r = await ava.sv('inquire', { serviceId: sid, brief: 'Second song, same as before, quick turnaround.' }); const p2 = r.data.id;
await ben.sv('act', { id: p2, action: 'propose', scope: 'Another full stereo mix with one round of notes.', price: '120' });
await ava.sv('act', { id: p2, action: 'accept', agree: true, ...seen(p2) });
r = await ava.sv('checkout', { id: p2 }); await ava.sv('test-pay', { id: p2, ref: decodeURIComponent(String(r.data.url).split('testpay=')[1]) });
r = await ben.sv('act', { id: p2, action: 'cancel' }); ok(r.status === 200, 'provider cancels before delivery');
row = JSON.parse(sql(`SELECT status, pay_state FROM projects WHERE id = '${p2}'`))[0].results[0]; ok(row.status === 'cancelled' && row.pay_state === 'refunded', 'cancel before delivery refunds', JSON.stringify(row));

// --- dispute
r = await ava.sv('inquire', { serviceId: sid, brief: 'Third song, this one is a ballad with strings.' }); const p3 = r.data.id;
await ben.sv('act', { id: p3, action: 'propose', scope: 'Full stereo mix of the ballad with one round.', price: '120' });
await ava.sv('act', { id: p3, action: 'accept', agree: true, ...seen(p3) });
r = await ava.sv('checkout', { id: p3 }); await ava.sv('test-pay', { id: p3, ref: decodeURIComponent(String(r.data.url).split('testpay=')[1]) });
await ben.sv('act', { id: p3, action: 'deliver' });
r = await ava.sv('act', { id: p3, action: 'dispute', note: 'The delivered file is a different song entirely.' }); ok(r.status === 200 && r.data.status === 'disputed', 'client asks for a review');
r = await ben.sv('act', { id: p3, action: 'deliver' }); ok(r.status === 409, 'a project under review is frozen');
r = await cal.get('/projects/' + p3); ok(r.status === 404, 'a non-admin stranger still gets 404 under review');

// --- opportunities
r = await ava.sv('opportunity', { title: 'Session guitarist for two songs', category: 'session', description: 'Two indie songs need rhythm and lead guitar parts recorded.', budgetMin: '100', budgetMax: '250' });
ok(r.status === 200, 'client posts a paid opportunity', JSON.stringify(r)); const oid = r.data.id;
r = await ava.sv('propose', { opportunityId: oid, scope: 'I will answer my own post for fun here.', price: '100' }); ok(r.status === 400, 'cannot propose on your own post');
r = await cal.sv('propose', { opportunityId: oid, scope: 'Both songs, DI and amped takes, within a week.', price: '180', turnaroundDays: '7' }); ok(r.status === 409 && r.data.field === 'payouts', 'proposer needs payouts');
await cal.sv('payouts', {}); await cal.get('/services/payouts?mock=done');
r = await cal.sv('propose', { opportunityId: oid, scope: 'Both songs, DI and amped takes, within a week.', price: '180', turnaroundDays: '7' }); ok(r.status === 200, 'professional sends a proposal', JSON.stringify(r)); const p4 = r.data.id;
r = await cal.sv('propose', { opportunityId: oid, scope: 'Both songs, DI and amped takes, within a week.', price: '170' }); ok(r.status === 409, 'one live proposal per person');
r = await ben.get('/projects/' + p4); ok(r.status === 404, 'another professional cannot read the proposal');
r = await ben.sv('propose', { opportunityId: oid, scope: 'I can also do both songs, in ten days.', price: '150' }); ok(r.status === 200, 'a second professional proposes'); const p5 = r.data.id;
r = await ben.get('/opportunities/' + oid); ok(r.status === 200 && !r.data.html.includes('Cal Test'), 'other professionals do not see who proposed');
r = await ava.get('/opportunities/' + oid); ok(r.data.html.includes('Cal Test') && r.data.html.includes('$180'), 'owner sees the proposal');
r = await cal.sv('opportunity-state', { id: oid, to: 'closed' }); ok(r.status === 404, 'only the owner closes a post');
r = await ava.sv('act', { id: p4, action: 'accept', agree: true, ...seen(p4) }); ok(r.status === 200, 'owner accepts the proposal');
row = JSON.parse(sql(`SELECT status FROM opportunities WHERE id = '${oid}'`))[0].results[0]; ok(row.status === 'filled', 'accepted opportunity is filled');
row = JSON.parse(sql(`SELECT status FROM projects WHERE id = '${p5}'`))[0].results[0]; ok(row.status === 'declined', 'the other proposal is closed when the post is filled', JSON.stringify(row));
r = await ava.sv('act', { id: p5, action: 'accept', agree: true, ...seen(p5) }); ok(r.status === 409, 'a second proposal cannot be accepted on a filled post');
r = await cal.get('/opportunities/' + oid); ok(r.status === 200, 'a proposer can still read the filled post');
r = await dan.get('/opportunities/' + oid); ok(r.status !== 200, 'a filled post is hidden from everyone else');
// unpaid cancel from Awaiting payment
r = await ava.sv('checkout', { id: p4 }); const ref4 = decodeURIComponent(String(r.data.url).split('testpay=')[1]);
r = await ava.sv('act', { id: p4, action: 'cancel' }); ok(r.status === 200, 'cancel before paying', JSON.stringify(r));
r = await ava.sv('test-pay', { id: p4, ref: ref4 }); ok(r.status === 409, 'a payment page left open cannot pay a cancelled project');

// --- pause hides, webhook is closed without Stripe
r = await ben.sv('service-state', { id: sid, to: 'paused' }); ok(r.status === 200, 'provider pauses');
r = await ava.get('/services/' + sid); ok(r.status === 404, 'a paused service is hidden from others');
r = await ava.sv('inquire', { serviceId: sid, brief: 'Asking about a paused service should fail.' }); ok(r.status === 404, 'cannot ask about a paused service');
r = await new U('x').req('/api/pay/webhook', { id: 'evt_x', type: 'checkout.session.completed' }); ok(r.status === 404 || r.status === 400, 'an unsigned webhook is refused (404 with no signing secret, 400 with one)');
r = await new U('x').sv('act', { id: pid, action: 'complete' }); ok(r.status === 401, 'signed-out API calls are refused');
console.log(`\n${pass} passed, ${fail} failed`);
