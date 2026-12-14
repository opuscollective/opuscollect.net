// After journey C (which blocks then unblocks), a former connection must not be able to open a conversation or message.
import { chromium, BASE, newCtx } from './lib.mjs';
import fs from 'node:fs';
const latest = (n) => (process.env.QJ || '/tmp/qa-j')+'/' + fs.readdirSync((process.env.QJ || '/tmp/qa-j')+'').filter((x) => x.includes(n) && x.endsWith('.json')).map((x) => [x, fs.statSync((process.env.QJ || '/tmp/qa-j')+'/' + x).mtimeMs]).sort((a, b) => a[1] - b[1]).pop()[0];
const b = await chromium.launch();
const ivo = await newCtx(b, 'desktop', 'dark', latest('Ivo')); const nell = await newCtx(b, 'desktop', 'dark', latest('Nell'));
const handle = latest('Nell').match(/Nell(.*)\.json/)[1];
const slug = (await (await ivo.request.get(BASE + '/api/messages')).json()).conversations?.[0];
const nh = JSON.parse(fs.readFileSync(latest('Nell'))).origins ? null : null;
// find Nell handle from the profile page link in Ivo's conversations or from filename
const r = await ivo.request.post(BASE + '/api/messages', { data: { to: 'nell-net-' + handle.replace(/^.*?(desktop|phone)/, '$1').replace(/([a-z]+)(dark|light)(.*)/, '$1-$2-$3') }, headers: { origin: BASE } });
console.log('open conversation with blocker after block/remove:', r.status(), (await r.text()).slice(0, 200));
await b.close();
