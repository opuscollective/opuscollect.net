import {createRequire} from 'node:module';const {chromium}=createRequire(import.meta.url)('playwright');
const b=await chromium.launch(),p=await(await b.newContext({viewport:{width:1280,height:800}})).newPage();p.on('pageerror',e=>console.log(e.message));
const S='http://localhost:8787/lab/interactions/stage?d=';await p.goto(S+'person');await p.click('[data-p="3"]');await p.waitForTimeout(600);
console.log(await p.evaluate(()=>{const e=document.querySelector('[data-back]');const r=e.getBoundingClientRect();return [e.outerHTML.slice(0,200),getComputedStyle(e).visibility,JSON.stringify(r),document.documentElement.dataset.motion,document.getAnimations().map(a=>a.playState+(a.animationName??'')+a.effect.target?.className)]}));
await p.goto(S+'stack');await p.waitForTimeout(200);console.log(await p.evaluate(()=>{const e=document.querySelector('.il-face .person__pic');return e?[e.outerHTML,JSON.stringify(e.getBoundingClientRect())]:document.querySelector('.il-face').outerHTML}));
await b.close();
