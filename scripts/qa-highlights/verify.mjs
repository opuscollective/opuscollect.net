// Highlights: on-demand player, viewer, fallback, manager. Needs a local server with SITE_ENV=preview on :4321. YouTube is simulated.
import { createRequire } from 'module'; const { chromium } = createRequire(import.meta.url)('playwright');
const B='http://localhost:4321'; const out=[]; const ok=(n,c)=>{out.push((c?'PASS ':'FAIL ')+n)};
const b=await chromium.launch(); 
async function page(w,h){const c=await b.newContext({viewport:{width:w,height:h}});const p=await c.newPage();
 await p.route('**/api/highlights/thumb**',r=>r.fulfill({path:'/home/user/opuscollect.net/src/assets/lab/profile/'+THUMB,contentType:'image/jpeg'}));
 await p.route('https://www.youtube-nocookie.com/**',r=>r.fulfill({contentType:'text/html',body:`<body style="margin:0;background:#123"><script>
   addEventListener('message',e=>{let d;try{d=JSON.parse(e.data)}catch{return}
   if(d.event==='listening'&&!window.done){window.done=1; const mode=new URLSearchParams(location.search).get('mock')|| (window.name||'');
     parent.postMessage(JSON.stringify(localStorage.__m==='err'?{event:'onError',info:150}:{event:'onStateChange',info:1}),'*');}
   if(d.func==='pauseVideo'){parent.postMessage(JSON.stringify({event:'onStateChange',info:2}),'*');document.title='paused'}
  });</script>mock`}));
 return p;}
import fs from 'fs';
const THUMB=fs.readdirSync('/home/user/opuscollect.net/src/assets/lab/profile').find(f=>/jpe?g$/.test(f));
for (const x of ['signature','editorial']) {
  const p=await page(1440,900);
  const reqs=[]; p.on('request',r=>{if(/youtube|ytimg|google/.test(r.url()))reqs.push(r.url())});
  await p.goto(B+`/lab/profile?x=${x}&d=full`,{waitUntil:'networkidle'});
  ok(x+' no third-party request before play', reqs.length===0);
  ok(x+' no iframe before play', await p.locator('iframe').count()===0);
  const n=await p.locator('[data-hl-play]').count(); ok(x+' has play buttons ('+n+')', n>0);
  // lead plays in place
  const lead=p.locator('.hl--lead [data-hl-play]').first();
  if(await lead.count()){ await lead.click(); await p.waitForTimeout(900);
    const src=await p.locator('.hl--lead iframe').getAttribute('src').catch(()=>null);
    ok(x+' lead plays in place via nocookie: '+src, !!src && src.startsWith('https://www.youtube-nocookie.com/embed/'));
    ok(x+' lead state playing', (await p.locator('.hl--lead .hl__frame').getAttribute('data-state'))==='playing');
    // start an Opus sound -> video paused
    const play=p.locator('[data-card] button[aria-label*="Play" i], [data-card] .snd__play').first();
    if(await play.count()){ await play.click(); await p.waitForTimeout(700);
      ok(x+' starting a sound pauses the video', (await p.locator('.hl--lead .hl__frame').getAttribute('data-state'))!=='playing'); } else ok(x+' sound play control found', false);
  } else ok(x+' lead present', false);
  await p.context().close();
}
// fallback: restricted
{ const p=await page(390,844); await p.addInitScript(()=>{});
  await p.route('https://www.youtube-nocookie.com/**',r=>r.fulfill({contentType:'text/html',body:`<script>addEventListener('message',e=>{let d;try{d=JSON.parse(e.data)}catch{return} if(d.event==='listening')parent.postMessage(JSON.stringify({event:'onError',info:150}),'*')})</script>`}));
  await p.goto(B+'/lab/profile?x=signature&d=real',{waitUntil:'networkidle'});
  await p.locator('[data-hl-play]').first().click(); await p.waitForTimeout(1200);
  const fall=p.locator('.hl__fall'); ok('restricted video shows fallback', await fall.count()===1);
  ok('fallback links to YouTube: '+(await fall.locator('a').getAttribute('href').catch(()=>'')), /youtube\.com\/watch\?v=29JN6ZOXIrw/.test(await fall.locator('a').getAttribute('href').catch(()=>'')||''));
  ok('fallback text: '+(await fall.textContent().catch(()=>'')), true);
  await p.screenshot({path:'/tmp/qa/fallback.png'});
  await p.context().close(); }
// manager (owner, real)
{ const p=await page(390,844);
  await p.route('**/api/highlights/lookup**',r=>r.fulfill({json:{ok:true,provider:'youtube',kind:'video',id:'dQw4w9WgXcQ',playable:true,title:'Mock title',author:'Mock channel',state:'ok'}}));
  await p.goto(B+'/lab/profile?x=signature&d=real&v=owner',{waitUntil:'networkidle'});
  await p.locator('[data-hl-manage]').first().click(); await p.waitForTimeout(500);
  ok('manager open', await p.locator('dialog#hl-manage[open]').count()===1);
  ok('manager lists Morning Aux', await p.locator('.hlm__row').count()===1);
  await p.locator('.hlm__add input').fill('https://youtu.be/dQw4w9WgXcQ?t=42'); await p.locator('.hlm__add button').click(); await p.waitForTimeout(700);
  ok('added row', await p.locator('.hlm__row').count()===2);
  await p.screenshot({path:'/tmp/qa/manager.png'});
  await p.locator('[data-hlm-save]').click(); await p.waitForTimeout(600);
  ok('saved: two cards on the page', await p.locator('[data-hl-host] [data-hl]').count()===2);
  ok('timestamp kept', (await p.locator('[data-hl-host] [data-hl][data-hl-start="42"]').count())===1);
  // a supporting card opens the viewer
  const card=p.locator('.hl:not(.hl--lead) [data-hl-play]').first(); const x='';
  if(await card.count()){ await card.scrollIntoViewIfNeeded(); await card.click(); await p.waitForTimeout(800);
    ok('viewer'+' viewer open', await p.locator('dialog.hlv[open]').count()===1);
    ok('viewer'+' viewer has player', await p.locator('dialog.hlv iframe').count()===1);
    const t1=await p.locator('.hlv__t').textContent(); await p.keyboard.press('ArrowRight'); await p.waitForTimeout(500);
    const t2=await p.locator('.hlv__t').textContent(); ok('viewer'+' viewer steps ('+t1+' -> '+t2+')', t1!==t2);
    ok('viewer'+' one player in viewer after step', await p.locator('dialog.hlv iframe').count()===1);
    await p.keyboard.press('Escape'); await p.waitForTimeout(400);
    ok('viewer'+' viewer closed and player removed', await p.locator('dialog.hlv[open]').count()===0 && await p.locator('dialog.hlv iframe').count()===0);
  } else ok('viewer'+' supporting card present', false);
  await p.reload({waitUntil:'networkidle'});
  ok('edit survives reload (this device)', await p.locator('[data-hl-host] [data-hl]').count()===2);
  await p.context().close(); }
// visitor with no highlights: limited
{ const p=await page(390,844); await p.goto(B+'/lab/profile?x=signature&who=limited',{waitUntil:'networkidle'});
  const vis=await p.locator('[data-hl-section]:visible').count(); ok('empty Highlights hidden from visitors (visible sections: '+vis+')', vis===0);
  await p.goto(B+'/lab/profile?x=editorial&who=limited',{waitUntil:'networkidle'});
  ok('editorial: empty Highlights hidden from visitors', await p.locator('[data-hl-section]:visible').count()===0);
  await p.context().close(); }
console.log(out.join('\n')); await b.close();
