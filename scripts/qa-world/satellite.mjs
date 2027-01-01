/**
 * World's Satellite switch: the same view before and after, no reload, nothing asked for while off, remembered on the
 * device and with the account, quick presses. Against a local server only:
 *   BASE=http://localhost:8796 STATE=<signed-in storage state.json> node scripts/qa-world/satellite.mjs
 */
import { createRequire } from 'node:module';
const { chromium } = createRequire('/')('playwright');
const BASE = process.env.BASE ?? 'http://localhost:8796', STATE = process.env.STATE;
(async()=>{
const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-webgl','--ignore-gpu-blocklist','--enable-unsafe-swiftshader'],...(process.env.HTTPS_PROXY?{proxy:{server:process.env.HTTPS_PROXY,bypass:'localhost,127.0.0.1'}}:{})});
let bad=0;const ok=(n,v,m='')=>{if(!v)bad++;console.log(v?'ok  ':'FAIL',n,v?'':m)};
for(const [w,h] of [[1440,900],[390,844]]){
const mob=w<861,c=await b.newContext({storageState:STATE,viewport:{width:w,height:h},ignoreHTTPSErrors:true,isMobile:mob,hasTouch:mob});const p=await c.newPage();
let sat=0,loads=0;const errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('request',r=>{if(/\/data\/earth|nationalmap|geopf|cyberjapan|elevation-tiles/.test(r.url()))sat++;if(r.isNavigationRequest())loads++});
const open=async u=>{await p.goto(BASE+u,{waitUntil:'domcontentloaded'});await p.waitForSelector('.wsat__btn');await p.waitForTimeout(6000)};
const pref=()=>p.evaluate(()=>fetch('/api/world-default').then(r=>r.json()));const post=v=>p.evaluate(v=>fetch('/api/world-default',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(v)}).then(r=>r.json()),v);
await open('/world/atlanta?people=50');await post({satellite:false});await p.evaluate(()=>localStorage.removeItem('opus.world.satellite'));await open('/world/atlanta?people=50');sat=0;
await p.mouse.move(w*.7,h*.3);if(!mob)await p.mouse.wheel(0,300);await p.waitForTimeout(2500);
ok(w+' off is the default',await p.getAttribute('.wsat__btn','aria-checked')==='false');ok(w+' nothing of Satellite is asked for while off',sat===0,sat);
await p.locator('[data-panel]').evaluate(e=>{e.scrollTop=240});await p.waitForTimeout(500);
const snap=()=>p.evaluate(()=>({pins:[...document.querySelectorAll('.wm--g,.wm-place')].map(e=>(e.style.transform.match(/-?[\d.]+px/g)||[]).map(x=>Math.round(parseFloat(x))).join()).join('|'),scroll:document.querySelector('[data-panel]').scrollTop,url:location.href,name:document.querySelector('[data-scope-name]').textContent,card:!!document.querySelector('.wm-city')}));
const a=await snap();loads=0;await p.locator('.wsat__btn').click();ok(w+' answers at once',await p.getAttribute('.wsat__btn','aria-checked')==='true');
await p.waitForFunction(()=>!document.querySelector('.wsat__btn').hasAttribute('data-loading'),null,{timeout:20000});await p.waitForTimeout(900);const s1=await snap();ok(w+' same view, panel, city, card',JSON.stringify(a)===JSON.stringify(s1),JSON.stringify([a,s1]));ok(w+' pictures came',sat>0);ok(w+' no reload',loads===0);
ok(w+' saved with the account',(await pref()).satellite===true);ok(w+' saving it keeps where World opens',(await pref()).pref.mode==='world');
await post({mode:'city',city:{name:'Lagos',lat:6.52,lng:3.37}});let q=await pref();ok(w+' and the other way round',q.satellite===true&&q.pref.mode==='city',JSON.stringify(q));await post({mode:'world'});ok(w+' world keeps satellite',(await pref()).satellite===true);
await open('/world/atlanta?people=50');ok(w+' still on after a reload',await p.getAttribute('.wsat__btn','aria-checked')==='true');
await p.evaluate(()=>localStorage.removeItem('opus.world.satellite'));await open('/world/atlanta?people=50');ok(w+' on, on a new device',await p.getAttribute('.wsat__btn','aria-checked')==='true');
for(let i=0;i<5;i++)await p.locator('.wsat__btn').click({delay:5});await p.waitForTimeout(2500);ok(w+' five quick presses end where they should',await p.getAttribute('.wsat__btn','aria-checked')==='false');ok(w+' and the last is what is saved',(await pref()).satellite===false);
sat=0;if(!mob){await p.mouse.wheel(0,500)}await p.waitForTimeout(2500);ok(w+' off again asks for nothing',sat===0,sat);
await p.locator('.wsat__3d').click();await p.waitForTimeout(1500);ok(w+' leans',await p.textContent('.wsat__3d')==='2D');await p.locator('.wsat__3d').click();await p.waitForTimeout(1500);ok(w+' and levels',await p.textContent('.wsat__3d')==='3D');
const box=await p.locator('.wsat__btn').boundingBox();ok(w+' target size',box.height>=(mob?44:40)&&box.width>=44);ok(w+' no errors',!errs.length,errs.join());await c.close()}
await b.close();console.log(bad?bad+' failed':'all pass');process.exit(bad?1:0)})()
