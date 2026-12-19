// Opus Insights against an isolated fixture database: numbers against expected.json (worked out separately by
// seed.py), permissions, and how long each view takes. LOCAL only.
// usage: node scripts/qa-insights/verify.mjs <base> <fixture folder> [member token]
import { readFileSync } from 'node:fs';
const [base, folder, member] = process.argv.slice(2);
const exp = JSON.parse(readFileSync(folder + '/expected.json', 'utf8'));
const admin = { cookie: 'opus_session=' + exp.admin_token + '; opus_in=1' };
let pass = 0, fail = 0;
const eq = (name, got, want) => { if (JSON.stringify(got) === JSON.stringify(want)) pass++; else { fail++; console.log('FAIL', name, 'got', JSON.stringify(got), 'want', JSON.stringify(want)); } };
const get = async (path, headers = admin) => { const t = Date.now(); const r = await fetch(base + path, { headers, redirect: 'manual' }); const body = await r.text(); return { status: r.status, loc: r.headers.get('location'), ms: Date.now() - t, body }; };
const view = async (q) => { const r = await get('/api/insights?team=0&fresh=1&' + q); eq(q + ' status', r.status, 200); const j = JSON.parse(r.body); eq(q + ' failed counts', j.failed, 0); return { j, ms: r.ms }; };

const times = {};
const ov = await view('v=overview'); times.overview = ov.ms;
const head = (k) => ov.j.heads.find((h) => h.key === k);
const more = (k) => ov.j.more.find((h) => h.key === k);
eq('total creatives', head('creatives').value, exp.creatives_total);
eq('weekly active', head('wac').value, exp.wac);
eq('new creatives 28d', head('new').value, exp.signups_28d_total);
eq('works', more('works').value, exp.works_total);
eq('sounds', more('sounds').value, exp.sounds_total);
eq('sessions', more('sessions').value, exp.sessions_total);
eq('connections', more('connections').value, exp.connections_accepted_total);
eq('messages', more('messages').value, exp.messages_total);
eq('live profiles', head('creatives').sub, exp.live_profiles.toLocaleString('en-US') + ' with a live profile');
eq('chart ends on the total', ov.j.chart.points.at(-1).v, exp.creatives_total);

const su = await view('chart=1&metric=signups'); times.signups = su.ms;
eq('sign-ups a day', su.j.points.map((p) => p.v), exp.signups_last_28_days);
eq('sign-ups before', su.j.before, exp.signups_prev_28d_total);
for (const m of ['active', 'returning', 'works', 'uploads', 'connections', 'sessions', 'messages']) { const r = await view('chart=1&metric=' + m); times[m] = r.ms; eq(m + ' has 28 points', r.j.points.length, 28); }

const en = await view('v=engagement'); times.engagement = en.ms;
eq('wac (engagement)', en.j.wac.now, exp.wac);
eq('wac before', en.j.wac.before, exp.wac_prev);
eq('opened 7d', en.j.opened.week, exp.opened_7d || (en.j.openedSince === null ? null : 0));

const re = await view('v=retention'); times.retention = re.ms;
if (re.j.measured) for (const k of re.j.kept) { eq('retention d' + k.days + ' eligible', k.eligible, exp.retention[k.days].eligible); eq('retention d' + k.days + ' kept', k.kept, k.eligible === 0 ? null : exp.retention[k.days].kept); } // nobody eligible = no figure, never 0%
else eq('retention unmeasured only when nobody opened', exp.opened_7d, 0);

const gr = await view('v=growth'); times.growth = gr.ms;
eq('funnel created', gr.j.stages.find((s) => s.key === 'created').n, exp.signups_28d_total);
eq('uncollected steps are not numbers', gr.j.stages.filter((s) => s.key === 'invite' || s.key === 'start').map((s) => s.n), [null, null]);
const he = await view('v=health'); times.health = he.ms;
eq('unconfirmed > 1 day', he.j.friction[0].value, exp.unconfirmed_older_than_1d);
eq('failures not collected are not numbers', he.j.failures.every((f) => f.n === null), true);
const au = await view('v=audience'); times.audience = au.ms;
eq('audience live', au.j.live, exp.live_profiles);
for (const r of ['24h', '7d', '90d', '1y', 'all']) { const x = await view('v=overview&range=' + r); times['overview ' + r] = x.ms; }
const cu = await view('v=overview&range=custom&from=2026-11-01&to=2026-11-30'); eq('custom range has 30 days', cu.j.chart.points.length, 30);
const bad = await get("/api/insights?v=x';DROP&metric=nope&range=zz&from=1&to=2"); eq('unknown asks fall back', [bad.status, JSON.parse(bad.body).view], [200, 'overview']);

// Permissions: signed out and ordinary members get nothing.
const none = {};
eq('api signed out', (await get('/api/insights', none)).status, 401);
for (const p of ['/account/access', '/account/access/manage']) { const r = await get(p, none); eq(p + ' signed out', [r.status, (r.loc || '').startsWith('/sign-in')], [302, true]); }
if (member) {
  const m = { cookie: 'opus_session=' + member + '; opus_in=1' };
  const a = await get('/api/insights', m); eq('api member', a.status, 403); eq('api member gets no numbers', /creatives|heads/.test(a.body), false);
  for (const p of ['/account/access', '/account/access?v=retention', '/account/access/manage']) { const r = await get(p, m); eq(p + ' member', [r.status, r.loc], [302, '/account']); }
  eq('access api member', (await fetch(base + '/api/access', { method: 'POST', headers: { ...m, 'content-type': 'application/json', origin: base }, body: '{"action":"members"}' })).status >= 400, true);
}
for (const p of ['/account/access', '/account/access/manage']) eq(p + ' admin', (await get(p)).status, 200);

console.log('size', exp.size, 'pass', pass, 'fail', fail);
console.log('ms', JSON.stringify(times));
process.exit(fail ? 1 : 0);
