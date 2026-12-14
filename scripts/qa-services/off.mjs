import { execSync } from 'node:child_process';
const B='http://localhost:' + (process.env.PORT || 8787), repo=process.cwd();
const sql=(q)=>JSON.parse(execSync(`npx wrangler d1 execute opus-db --local --json --command ${JSON.stringify(q)}`,{cwd:repo,stdio:['ignore','pipe','ignore']}).toString())[0].results;
let pass=0,fail=0; const ok=(c,n,e='')=>{c?pass++:(fail++,console.log('FAIL',n,e));};
class U{constructor(n){this.n=n;this.cookie='';}
 async req(path,body,method='POST'){const r=await fetch(B+path,{method,redirect:'manual',headers:{'content-type':'application/json',cookie:this.cookie,origin:B},body:body?JSON.stringify(body):undefined});const sc=r.headers.getSetCookie?.()??[];if(sc.length)this.cookie=[...new Map([...this.cookie.split('; ').filter(Boolean),...sc.map(c=>c.split(';')[0])].map(c=>[c.split('=')[0],c])).values()].join('; ');const t=await r.text();let d;try{d=JSON.parse(t)}catch{d={html:t}};return{status:r.status,data:d};}
 sv(a,b){return this.req('/api/services/'+a,b);} get(p){return this.req(p,null,'GET');}}
sql("DELETE FROM rate_limits; UPDATE pro_services SET status='active'");
const ava=new U('ava'),ben=new U('ben');
for(const u of [ava,ben]){const l=await u.req('/api/auth/login',{email:u.n+'-test@example.com',password:'Test-pass-12345!'}); if(l.status!==200) throw new Error('login');}
const sid=sql("SELECT id FROM pro_services WHERE status='active' LIMIT 1")[0].id;
let r=await ben.sv('service',{title:'Tiny job',category:'mixing',price:'20',deliverables:'x y z'}); ok(r.status===400&&r.data.field==='price','$30 floor',JSON.stringify(r));
r=await ava.get('/services'); ok(r.data.html.includes('coming soon'),'services page says payments are coming soon');
r=await ava.sv('inquire',{serviceId:sid,brief:'Payments-off run: one song to mix this month.'}); ok(r.status===200,'inquire',JSON.stringify(r)); const pid=r.data.id;
r=await ben.sv('act',{id:pid,action:'propose',scope:'Full stereo mix with one round of notes.',price:'150',turnaroundDays:'7',revisions:'1'}); ok(r.status===200,'propose without payouts when payments are off',JSON.stringify(r));
let x=sql(`SELECT price_cents, updated_at FROM projects WHERE id='${pid}'`)[0];
r=await ava.get('/projects/'+pid); ok(r.data.html.includes('does not handle, protect or guarantee'),'accept box says Opus does not protect payment');
r=await ava.sv('act',{id:pid,action:'accept',agree:true,price:x.price_cents,seen:x.updated_at}); ok(r.status===200&&r.data.status==='active','accept goes straight to In progress',JSON.stringify(r));
x=sql(`SELECT status,pay_state,fee_cents,pay_provider FROM projects WHERE id='${pid}'`)[0]; ok(x.pay_state==='none'&&x.fee_cents===0&&x.pay_provider==='','nothing recorded as paid, no fee',JSON.stringify(x));
r=await ava.sv('checkout',{id:pid}); ok(r.status===409,'no checkout when payments are off');
r=await ava.sv('test-pay',{id:pid,ref:'x'}); ok(r.status===404,'no test payment when payments are off');
r=await ben.get('/projects/'+pid); ok(r.data.html.includes('not recorded as paid')&&!r.data.html.includes('You receive')&&!r.data.html.includes('Test payment'),'project page: not paid, no fee split');
r=await ben.get('/services/payouts'); ok(r.status===302,'payouts page is closed');
r=await ava.get('/api/messages/unread'); ok(r.data.services===true,'shell is told Services is on',JSON.stringify(r.data).slice(0,200));
r=await ava.get('/business'); ok(!r.data.html.includes('Opus takes 20'),'Business page no longer states 20%');
await ben.sv('act',{id:pid,action:'deliver'}); r=await ava.sv('act',{id:pid,action:'complete'}); ok(r.status===200,'complete');
x=sql(`SELECT pay_state FROM projects WHERE id='${pid}'`)[0]; ok(x.pay_state==='none','completed project is still not paid');
console.log(pass+' passed, '+fail+' failed');
