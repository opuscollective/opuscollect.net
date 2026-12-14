// What does Start session do with its default place (the Opus Discord) when Discord is unreachable? Records time, URL and any raw error.
import { chromium, BASE, newCtx, shot, text, users, watch } from './lib.mjs';
const b = await chromium.launch(); const U = await users(b);
for (const view of ['desktop', 'phone']) {
  const p = await (await newCtx(b, view, 'dark', U.third.state)).newPage(); const log = watch(p);
  await p.goto(BASE + '/sessions/new'); await p.waitForTimeout(1500);
  const t0 = Date.now(); await p.click('[data-go]'); await p.waitForTimeout(6000);
  console.log(view, 'after', Date.now() - t0, 'ms url', p.url().replace(BASE, ''), '|', (await text(p, 700)).slice(120, 520));
  await shot(p, `B-${view}-discord-default-start`); console.log(log);
}
await b.close();
