
import { chromium } from 'playwright-core';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const VPS = [['1280x800',1280,800,false],['1920x1080',1920,1080,false],['390x844-portrait',390,844,true],['844x390-landscape',844,390,true],['1366x768',1366,768,false]];
const SCENES = ['Menu','Name','HowTo','Practice','Leaderboard','Teacher','L1','L2','L3','L4','L5','L6','LevelEnd','Shop','Results'];
const out = []; const errs = [];
for (const [nm,w,h,mobile] of VPS) {
  const ctx = await b.newContext({ viewport:{width:w,height:h}, deviceScaleFactor: 1, isMobile: mobile, hasTouch: mobile });
  const p = await ctx.newPage(); p.on('pageerror', e=>errs.push(nm+': '+e.message)); p.on('console', m=>{ if(m.type()==='error') errs.push(nm+' console: '+m.text()); });
  await p.route(/script.google.com/, (r) => r.abort()); // never talk to the real Sheet from a layout test
  await p.goto((process.env.BASE || 'http://localhost:4173/'));
  await p.waitForSelector('#credit');
  const portrait = mobile && h > w;
  if (portrait) { // rotate prompt covers the game
    await p.waitForTimeout(2500);
    await p.screenshot({ path: (process.env.SHOTDIR || 'shots') + '/credit_'+nm+'_rotate_prompt.png' });
    const r = await p.evaluate(()=>{ const c=document.querySelector('#credit').getBoundingClientRect(); return {text:document.querySelector('#credit').textContent, top:c.top, bottom:c.bottom, h:innerHeight, vis:getComputedStyle(document.querySelector('#credit')).display}; });
    out.push([nm,'rotate prompt',JSON.stringify(r)]);
    await p.setViewportSize({width:h,height:w}); // also check the game itself after turning the phone
  }
  console.error('vp', nm); await p.waitForFunction(() => window.__AA && document.querySelector('#ui .play'), null, { timeout: 40000 }).catch(async (e) => { console.error('TIMEOUT', nm, await p.evaluate(() => ({aa: !!window.__AA, ui: document.querySelector('#ui').innerHTML.slice(0,150), ld: document.querySelector('#loading')?.textContent, cw: innerWidth}))); await p.screenshot({path:'/tmp/to.png'}); throw e; });
  await p.waitForTimeout(1500);
  for (const key of SCENES) {
    await p.evaluate(({key}) => { const AA = window.__AA, S = AA.S; S.player = { name:'Riya S', role:'CFO', avatar:3 };
      S.run = { mode:'class', wallet: 300, total: 540, levels:{1:{stars:3},2:{stars:2}}, log:[], inventory:{peek:1,slow:0,shield:0,double:0,heart:0}, bestStreak:4, start:Date.now()-300000, end:null, speed:'standard', run_id:'t' };
      const sc = AA.game.scene.getScenes(true)[0];
      const res = { n:2, failed:false, stars:3, acc:0.92, correct:11, attempted:12, best:6, coins:140, bonus:50, wrongs:[], tip:'Tip', extra:{}, fastest:2100 };
      const data = key==='LevelEnd'? res : key==='Shop'? {next:3} : key==='Name'? {next:'menu'} : key==='HowTo'? {next:'menu'} : {};
      sc.scene.start(key, data); }, {key});
    await p.waitForTimeout(key.startsWith('L') && key.length===2 ? 1600 : 1100);
    const m = await p.evaluate(()=>{ const cv=document.querySelector('#game canvas').getBoundingClientRect(); const c=document.querySelector('#credit').getBoundingClientRect(); const ui=document.querySelector('#ui').getBoundingClientRect();
      let lowest=0; document.querySelectorAll('#ui button, #ui input, #ui .panel, #ui .screen > *').forEach(e=>{ const r=e.getBoundingClientRect(); if(r.width>0 && r.height>0) lowest=Math.max(lowest,r.bottom); });
      const f=getComputedStyle(document.querySelector('#credit'));
      return { canvasBottom:Math.round(cv.bottom), creditTop:Math.round(c.top), creditBottom:Math.round(c.bottom), vh:innerHeight, lowestUi:Math.round(lowest), font:f.fontSize, text:document.querySelector('#credit').textContent, centered: Math.abs((c.left+c.right)/2 - innerWidth/2) < 2 };});
    const ok = m.canvasBottom <= m.creditTop+1 && m.lowestUi <= m.creditTop+1 && m.text==='Developed by: Dr. Varda Sardana' && m.centered && m.creditBottom<=m.vh+1;
    out.push([nm,key, ok?'OK':'PROBLEM', JSON.stringify(m)]);
    if (['Menu','Name','L1','L3','Shop','Results','Leaderboard'].includes(key)) await p.screenshot({ path: (process.env.SHOTDIR || 'shots') + '/credit_'+nm+'_'+key+'.png' });
  }
  await ctx.close();
}
out.forEach(o=>console.log(o.join(' | ')));
console.log('ERRORS', errs.length? errs.slice(0,10) : 'none');
await b.close();
