// Prints PASS/FAIL/BLOCKED counts per journey and variant from the JSON each journey saves to /tmp/qa-j/<J>-<view>-<theme>.json
import fs from 'node:fs';
const rows = [];
for (const f of fs.readdirSync((process.env.QJ || '/tmp/qa-j')+'').filter((x) => /^[A-E]-(desktop|phone)-(dark|light)\.json$/.test(x)).sort()) {
  const r = JSON.parse(fs.readFileSync((process.env.QJ || '/tmp/qa-j')+'/' + f));
  const c = { PASS: 0, FAIL: 0, BLOCKED: 0 }; for (const s of r) c[s.status] = (c[s.status] || 0) + 1;
  rows.push(`${f.replace('.json', '').padEnd(20)} PASS ${c.PASS}  FAIL ${c.FAIL}  BLOCKED ${c.BLOCKED}`);
  for (const s of r.filter((x) => x.status !== 'PASS')) rows.push(`    ${s.status} ${s.step} ${s.evidence.slice(0, 200)}`);
}
console.log(rows.join('\n'));
