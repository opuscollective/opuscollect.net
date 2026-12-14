// Payment verification for Services against the local server (mock payments + locally signed Stripe-shaped events).
// Phases: 1 = authorization, simultaneous actions, webhooks; 2 = payout and refund failures (MOCK_PAY_FAIL=release,refund); 3 = recovery.
import { execSync } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
const B = 'http://localhost:' + (process.env.PORT || 8787), repo = process.cwd(), SECRET = 'whsec_local_test_only', STATE = '/tmp/qa/verify-state.json';
const phase = Number(process.argv[2] || 1);
const q = (s) => JSON.parse(execSync(`npx wrangler d1 execute opus-db --local --json --command ${JSON.stringify(s)}`, { cwd: repo, stdio: ['ignore', 'pipe', 'ignore'] }).toString())[0].results;
let pass = 0, fail = 0;
const ok = (c, name, extra = '') => { if (c) { pass++; console.log('  ok  ', name); } else { fail++; console.log('  FAIL', name, extra); } };
class U {
  constructor(n) { this.n = n; this.cookie = ''; }
  async req(path, body, method = 'POST', origin = B) {
    const go = () => fetch(B + path, { method, redirect: 'manual', headers: { 'content-type': 'application/json', cookie: this.cookie, origin }, body: body ? JSON.stringify(body) : undefined });
    // The first request of a burst sometimes reuses a keep-alive socket that local workerd already closed ("other side closed"): that request never reached the app, so send it once more.
    const r = await go().catch((e) => (e?.cause?.code === 'UND_ERR_SOCKET' ? go() : Promise.reject(e)));
    const sc = r.headers.getSetCookie?.() ?? [];
    if (sc.length) this.cookie = [...new Map([...this.cookie.split('; ').filter(Boolean), ...sc.map((c) => c.split(';')[0])].map((c) => [c.split('=')[0], c])).values()].join('; ');
    let data = {}; const txt = await r.text(); try { data = JSON.parse(txt); } catch { data = { html: txt }; }
    return { status: r.status, data };
  }
  sv(a, b) { return this.req('/api/services/' + a, b); }
  get(p) { return this.req(p, null, 'GET'); }
}
const login = async (n) => { const u = new U(n); const l = await u.req('/api/auth/login', { email: n + '-test@example.com', password: 'Test-pass-12345!' }); if (l.status !== 200) throw new Error('login ' + n); return u; };
q('DELETE FROM rate_limits');
const [ava, ben, cal, dan] = [await login('ava'), await login('ben'), await login('cal'), await login('dan')];
const anon = new U('anon');
const proj = (id) => q(`SELECT status, pay_state, pay_ref, pay_intent, pay_provider, price_cents, fee_cents, updated_at FROM projects WHERE id = '${id}'`)[0];
const events = (id, action) => q(`SELECT COUNT(*) AS n FROM project_events WHERE project_id = '${id}' AND action = '${action}'`)[0].n;
const seen = (id) => { const x = proj(id); return { price: x.price_cents, seen: x.updated_at }; };
const many = (n, f) => Promise.all(Array.from({ length: n }, (_, i) => f(i)));
const wins = (rs) => rs.filter((r) => r.status === 200).length;

let sid;
async function service() {
  if (sid) return sid;
  const r = await ben.sv('service', { title: 'Verification mix', category: 'mixing', priceKind: 'from', price: '100', deliverables: 'Stereo mix', turnaroundDays: '7', revisions: '1', mode: 'remote' });
  if (r.status !== 200) throw new Error('service ' + JSON.stringify(r)); sid = r.data.id; return sid;
}
/** A project taken to a stage: 'proposed' | 'accepted' | 'paid' | 'delivered'. */
async function make(stage, price = '120') {
  q('DELETE FROM rate_limits');
  let r = await ava.sv('inquire', { serviceId: await service(), brief: 'Verification project, please mix one song for me.' }); if (r.status !== 200) throw new Error('inquire ' + JSON.stringify(r));
  const id = r.data.id;
  r = await ben.sv('act', { id, action: 'propose', scope: 'One stereo mix with one round of notes.', price, turnaroundDays: '7', revisions: '1' }); if (r.status !== 200) throw new Error('propose ' + JSON.stringify(r));
  if (stage === 'proposed') return { id };
  r = await ava.sv('act', { id, action: 'accept', agree: true, ...seen(id) }); if (r.status !== 200) throw new Error('accept ' + JSON.stringify(r));
  r = await ava.sv('checkout', { id }); const ref = decodeURIComponent(String(r.data.url).split('testpay=')[1]);
  if (stage === 'accepted') return { id, ref };
  r = await ava.sv('test-pay', { id, ref }); if (r.status !== 200) throw new Error('pay ' + JSON.stringify(r));
  if (stage === 'paid') return { id, ref };
  r = await ben.sv('act', { id, action: 'deliver' }); if (r.status !== 200) throw new Error('deliver ' + JSON.stringify(r));
  return { id, ref };
}
const sign = (body, t = Math.floor(Date.now() / 1000), secret = SECRET) => 't=' + t + ',v1=' + createHmac('sha256', secret).update(t + '.' + body).digest('hex');
async function hook(ev, opts = {}) {
  const body = opts.body ?? JSON.stringify(ev);
  const headers = { 'content-type': 'application/json' };
  if (opts.sig !== null) headers['stripe-signature'] = opts.sig ?? sign(JSON.stringify(ev), opts.t, opts.secret);
  const r = await fetch(B + '/api/pay/webhook', { method: 'POST', headers, body });
  let data = {}; try { data = await r.json(); } catch {}
  return { status: r.status, data };
}
const evt = (type, object, extra = {}) => ({ id: 'evt_' + Math.random().toString(36).slice(2), type, livemode: false, data: { object }, ...extra });
/** Turn a mock project into one that looks like it went through Stripe test checkout, so signed events can find it. */
const asStripe = (id, ref) => q(`UPDATE projects SET pay_provider = 'stripe', pay_ref = '${ref}' WHERE id = '${id}'`);

if (phase === 1) {
  console.log('\nA. Payment authorization');
  const a = await make('accepted');
  for (const [who, name] of [[anon, 'signed out'], [cal, 'another member'], [dan, 'unconfirmed member'], [ben, 'the provider']]) {
    let r = await who.sv('checkout', { id: a.id }); ok(r.status !== 200, name + ' cannot open the payment page', r.status);
    r = await who.sv('test-pay', { id: a.id, ref: a.ref }); ok(r.status !== 200, name + ' cannot mark the project paid', r.status);
  }
  let r = await ava.req('/api/services/test-pay', { id: a.id, ref: a.ref }, 'POST', 'https://evil.example'); ok(r.status !== 200 && proj(a.id).pay_state === 'unpaid', 'a request from another site is refused', r.status);
  r = await ava.sv('test-pay', { id: a.id, ref: a.ref + 'x' }); ok(r.status === 409, 'a made-up payment reference is refused');
  const other = await make('accepted');
  r = await ava.sv('test-pay', { id: a.id, ref: other.ref }); ok(r.status === 409 && proj(a.id).pay_state === 'unpaid', 'another project’s payment reference is refused');
  for (const act of ['deliver', 'complete', 'cancel', 'dispute', 'resolve_complete', 'resolve_cancel']) {
    r = await cal.sv('act', { id: a.id, action: act, note: 'I am not part of this project at all.' }); ok(r.status === 404, 'a stranger cannot ' + act, r.status);
  }
  r = await ava.sv('act', { id: a.id, action: 'resolve_complete' }); ok(r.status !== 200, 'a member cannot use the admin resolution', r.status);
  r = await ben.sv('act', { id: a.id, action: 'complete' }); ok(r.status === 409, 'the provider cannot approve their own delivery');
  r = await cal.sv('retry-release', { id: a.id }); ok(r.status !== 200 || r.data.ok === false, 'a stranger cannot trigger a payout');
  r = await ava.get('/services/payouts'); ok(r.status === 200, 'payout page loads for a member'); 

  console.log('\nB. Simultaneous actions');
  const p = await make('proposed');
  let rs = await many(8, () => ava.sv('act', { id: p.id, action: 'accept', agree: true, ...seen(p.id) }));
  ok(wins(rs) === 1 && events(p.id, 'accept') === 1, '8 accepts at once: exactly one wins', wins(rs) + ' wins, ' + events(p.id, 'accept') + ' events');
  r = await ava.sv('checkout', { id: p.id }); const pref = decodeURIComponent(String(r.data.url).split('testpay=')[1]);
  rs = await many(8, () => ava.sv('test-pay', { id: p.id, ref: pref }));
  ok(wins(rs) === 1 && events(p.id, 'paid') === 1, '8 payments at once: paid exactly once', wins(rs) + ' wins, ' + events(p.id, 'paid') + ' events');
  rs = await many(6, () => ben.sv('act', { id: p.id, action: 'deliver' }));
  ok(wins(rs) === 1 && events(p.id, 'deliver') === 1, '6 deliveries at once: one', wins(rs) + '/' + events(p.id, 'deliver'));
  rs = await many(8, (i) => i % 2 ? ava.sv('act', { id: p.id, action: 'complete' }) : ava.sv('act', { id: p.id, action: 'dispute', note: 'Racing an approval against a review request here.' }));
  let x = proj(p.id);
  ok(wins(rs) === 1, 'approve and ask-for-review at once: one outcome', wins(rs) + ' wins');
  ok((x.status === 'completed' && events(p.id, 'release') <= 1) || (x.status === 'disputed' && events(p.id, 'release') === 0 && x.pay_state !== 'released'), 'the outcome is consistent: ' + x.status + ' / ' + x.pay_state);
  const c = await make('paid');
  rs = await many(6, () => ava.sv('act', { id: c.id, action: 'cancel' }));
  x = proj(c.id); ok(wins(rs) === 1 && x.status === 'cancelled' && x.pay_state === 'refunded', '6 cancels of a paid project at once: one refund', wins(rs) + ' ' + JSON.stringify(x));
  const d = await make('delivered');
  rs = await many(6, () => ava.sv('act', { id: d.id, action: 'complete' }));
  ok(wins(rs) === 1 && events(d.id, 'release') === 1 && proj(d.id).pay_state === 'released', '6 approvals at once: one payout', wins(rs) + '/' + events(d.id, 'release'));
  rs = await many(6, () => ben.get('/projects/' + d.id)); ok(events(d.id, 'release') === 1, 'reloading the page does not pay out again');
  const e = await make('paid');
  rs = await Promise.all([ava.sv('act', { id: e.id, action: 'cancel' }), ben.sv('act', { id: e.id, action: 'deliver' }), ava.sv('act', { id: e.id, action: 'cancel' }), ben.sv('act', { id: e.id, action: 'deliver' })]);
  x = proj(e.id); ok(wins(rs) === 1 && ((x.status === 'cancelled' && x.pay_state === 'refunded') || (x.status === 'delivered' && x.pay_state === 'paid')), 'cancel against deliver at once: one wins, money matches (' + x.status + ' / ' + x.pay_state + ')', wins(rs));
  // two professionals' proposals on one post, accepted at the same moment
  q('DELETE FROM rate_limits');
  r = await ava.sv('opportunity', { title: 'Verification session part', category: 'session', description: 'One guitar part recorded for a verification run.', budgetMin: '100', budgetMax: '250' }); const oid = r.data.id;
  const pb = (await ben.sv('propose', { opportunityId: oid, scope: 'I will record the part within a week.', price: '150' })).data.id;
  const pc = (await cal.sv('propose', { opportunityId: oid, scope: 'I can record the part in five days.', price: '160' })).data.id;
  rs = await Promise.all([ava.sv('act', { id: pb, action: 'accept', agree: true, ...seen(pb) }), ava.sv('act', { id: pc, action: 'accept', agree: true, ...seen(pc) })]);
  const st = [proj(pb).status, proj(pc).status];
  ok(wins(rs) === 1 && st.filter((s) => s === 'accepted').length === 1, 'two proposals on one post accepted at once: one project', wins(rs) + ' ' + st.join(','));

  console.log('\nC. Messages from the payment service (signed locally, Stripe’s format)');
  const w = await make('accepted'); asStripe(w.id, 'cs_test_w');
  const paidEv = evt('checkout.session.completed', { id: 'cs_test_w', client_reference_id: w.id, payment_status: 'paid', payment_intent: 'pi_test_w', amount_total: 12000, currency: 'usd' });
  r = await hook(paidEv, { sig: null }); ok(r.status === 400 && proj(w.id).pay_state === 'unpaid', 'no signature: refused');
  r = await hook(paidEv, { secret: 'whsec_wrong' }); ok(r.status === 400, 'signed with the wrong secret: refused');
  r = await hook(paidEv, { t: Math.floor(Date.now() / 1000) - 3600 }); ok(r.status === 400, 'an old message replayed an hour later: refused');
  r = await hook(paidEv, { body: JSON.stringify({ ...paidEv, data: { object: { ...paidEv.data.object, amount_total: 1 } } }) }); ok(r.status === 400, 'a message altered after signing: refused');
  r = await hook({ ...paidEv, id: 'evt_live', livemode: true }); ok(r.status === 200 && r.data.ignored === 'live' && proj(w.id).pay_state === 'unpaid', 'a live-mode message is dropped');
  ok(proj(w.id).pay_state === 'unpaid', 'nothing above marked the project paid');
  const under = await make('accepted'); asStripe(under.id, 'cs_test_u');
  r = await hook(evt('checkout.session.completed', { id: 'cs_test_u', client_reference_id: under.id, payment_status: 'paid', payment_intent: 'pi_test_u', amount_total: 100, currency: 'usd' }));
  ok(proj(under.id).pay_state === 'unpaid' && events(under.id, 'payment_mismatch') >= 1, 'a payment for the wrong amount does not mark the project paid (answer ' + r.status + ', so the service sends it again until it is returned)');
  r = await hook(evt('checkout.session.completed', { id: 'cs_test_w', client_reference_id: w.id, payment_status: 'unpaid', payment_intent: 'pi_test_w', amount_total: 12000, currency: 'usd' })); ok(proj(w.id).pay_state === 'unpaid', 'a session that is not paid changes nothing');
  rs = await many(6, () => hook(paidEv));
  x = proj(w.id); ok(x.status === 'active' && x.pay_state === 'paid' && x.pay_intent === 'pi_test_w' && events(w.id, 'paid') === 1, 'the same paid message delivered 6 times at once: paid once', JSON.stringify(rs.map((r) => r.data.outcome || r.status)) + events(w.id, 'paid'));
  r = await hook(paidEv); ok(r.status === 200 && r.data.outcome === 'duplicate', 'delivered again later: recognised as a duplicate');
  r = await hook({ ...paidEv, id: 'evt_other_id' }); ok(r.status === 200 && events(w.id, 'paid') === 1, 'the same payment under a new message id: still paid once');
  // chargeback
  const cbEv = evt('charge.dispute.created', { id: 'dp_test_w', payment_intent: 'pi_test_w' });
  rs = await many(4, () => hook(cbEv));
  x = proj(w.id); ok(x.status === 'disputed' && x.pay_state === 'disputed' && events(w.id, 'chargeback') === 1, 'a chargeback freezes the project, recorded once', JSON.stringify(x));
  r = await ben.sv('act', { id: w.id, action: 'deliver' }); ok(r.status === 409, 'a frozen project cannot be delivered');
  r = await ava.sv('act', { id: w.id, action: 'complete' }); ok(r.status === 409 && events(w.id, 'release') === 0, 'a frozen project cannot be approved or paid out');
  r = await ava.sv('act', { id: w.id, action: 'cancel' }); ok(r.status === 409, 'a frozen project cannot be cancelled by the client');
  // chargeback after the payout already went
  const late = await make('delivered'); await ava.sv('act', { id: late.id, action: 'complete' }); q(`UPDATE projects SET pay_provider = 'stripe', pay_intent = 'pi_test_late' WHERE id = '${late.id}'`);
  r = await hook(evt('charge.dispute.created', { id: 'dp_late', payment_intent: 'pi_test_late' }));
  x = proj(late.id); ok(x.pay_state === 'disputed' && x.status === 'completed' && events(late.id, 'chargeback') === 1, 'a chargeback after payout is recorded on the finished project (' + x.status + ' / ' + x.pay_state + ')');
  // refund made in Stripe's dashboard
  const rf = await make('paid'); q(`UPDATE projects SET pay_provider = 'stripe', pay_intent = 'pi_test_rf' WHERE id = '${rf.id}'`);
  r = await hook(evt('charge.refunded', { id: 'ch_rf', payment_intent: 'pi_test_rf', refunded: false })); ok(proj(rf.id).pay_state === 'paid', 'a partial refund message does not mark the project refunded');
  rs = await many(4, () => hook(evt('charge.refunded', { id: 'ch_rf', payment_intent: 'pi_test_rf', refunded: true })));
  ok(proj(rf.id).pay_state === 'refunded' && events(rf.id, 'refunded') === 1, 'a refund made at the payment service is recorded once');
  await ben.sv('act', { id: rf.id, action: 'deliver' }); r = await ava.sv('act', { id: rf.id, action: 'complete' });
  x = proj(rf.id); ok(events(rf.id, 'release') === 0 && x.pay_state === 'refunded', 'a refunded project never pays out, even if approved (' + x.status + ')');
  r = await hook(evt('charge.refunded', { id: 'ch_none', payment_intent: '', refunded: true })); ok(r.status === 200, 'a message about an unknown payment is accepted and changes nothing');
  r = await hook(evt('payment_intent.created', { id: 'pi_x' })); ok(r.status === 200 && r.data.outcome === 'ignored', 'a message type Opus does not use is ignored');
  q(`UPDATE pay_accounts SET provider = 'stripe', account_id = 'acct_test_cal' WHERE user_id = (SELECT id FROM users WHERE email = 'cal-test@example.com')`);
  r = await hook(evt('account.updated', { id: 'acct_test_cal', payouts_enabled: false, capabilities: { transfers: 'active' } }));
  ok(q(`SELECT ready FROM pay_accounts WHERE account_id = 'acct_test_cal'`)[0].ready === 0, 'a payout account the service disabled is marked not ready');
  writeFileSync(STATE, JSON.stringify({ sid }));
}

if (phase === 2) {
  console.log('\nD. Failures at the payment service (the test service is set to refuse payouts and refunds)');
  sid = JSON.parse(readFileSync(STATE, 'utf8')).sid;
  const d = await make('delivered');
  let r = await ava.sv('act', { id: d.id, action: 'complete' });
  let x = proj(d.id); ok(r.status === 200 && x.status === 'completed' && x.pay_state === 'paid' && events(d.id, 'release') === 0 && events(d.id, 'release_failed') >= 1, 'payout refused: the approval stands, the project is not shown as paid out', JSON.stringify(x));
  r = await ben.get('/projects/' + d.id); ok(r.status === 200 && !/paid out/i.test(r.data.html.replace(/not (yet )?(been )?paid out/gi, '')), 'the provider’s page does not claim the payout went');
  const c = await make('paid');
  r = await ava.sv('act', { id: c.id, action: 'cancel' });
  x = proj(c.id); ok(r.status !== 200 && x.status === 'active' && x.pay_state === 'paid', 'refund refused: the cancel does not go through and nothing is marked refunded', r.status + ' ' + JSON.stringify(x));
  const rs = await many(4, () => ava.sv('act', { id: c.id, action: 'cancel' }));
  x = proj(c.id); ok(wins(rs) === 0 && x.status === 'active' && x.pay_state === 'paid', 'four more attempts at once: still consistent, not stuck', JSON.stringify(x));
  writeFileSync(STATE, JSON.stringify({ sid, d: d.id, c: c.id }));
}

if (phase === 3) {
  console.log('\nE. Recovery once the payment service answers again');
  const s = JSON.parse(readFileSync(STATE, 'utf8')); sid = s.sid;
  q('DELETE FROM rate_limits');
  await many(5, () => ben.get('/projects/' + s.d));
  let x = proj(s.d); ok(x.pay_state === 'released' && events(s.d, 'release') === 1, 'the waiting payout goes out once when the provider opens the project', JSON.stringify(x) + events(s.d, 'release'));
  const r = await ava.sv('act', { id: s.c, action: 'cancel' });
  x = proj(s.c); ok(r.status === 200 && x.status === 'cancelled' && x.pay_state === 'refunded', 'the cancel and refund that failed earlier now complete', JSON.stringify(x));
}
console.log(`\nphase ${phase}: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
