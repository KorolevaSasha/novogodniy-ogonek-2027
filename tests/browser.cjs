/* Run against the local game server. Dependencies: playwright, sharp, jsqr. */
const {chromium}=require('playwright');
const sharp=require('sharp');
const jsQR=require(process.env.JSQR_PATH||'jsqr');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const base=process.env.QUIZ_URL||'http://127.0.0.1:8277/';
const output=path.resolve(__dirname,'../screenshots');
fs.mkdirSync(output,{recursive:true});
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true,args:['--disable-background-networking','--disable-background-timer-throttling','--disable-renderer-backgrounding']});
 const errors=[];
 try{
  async function tab(width,height,mobile=false){
   const context=await browser.newContext({viewport:{width,height},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1});
   const page=await context.newPage();page.setDefaultTimeout(16000);
   page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());return page;
  }
  const action=(page,name)=>page.locator('[data-act="'+name+'"]').first();
  async function click(page,name){
   const parent=action(page,name).locator('xpath=ancestor::details[1]'); if(await parent.count() && !await action(page,name).isVisible())await parent.locator('summary').click();
   if(['menu','reveal','next','finish','pause','resume','resetQuestion','final'].includes(name)){
     await Promise.all([page.waitForResponse(r=>r.url().endsWith('/api/room')&&JSON.parse(r.request().postData()||'{}').command),action(page,name).click()]);
   }else await action(page,name).click();
  }
  async function capture(page,name,fit=true){
   await page.screenshot({path:path.join(output,name+'.png'),animations:'disabled'});
   const overflow=await page.evaluate(()=>({x:document.documentElement.scrollWidth-innerWidth,y:document.documentElement.scrollHeight-innerHeight}));
   assert.ok(overflow.x<=1,name+' horizontal overflow '+overflow.x);
   if(fit&&!process.env.SKIP_LAYOUT)assert.ok(overflow.y<=1,name+' vertical overflow '+overflow.y);
  }
  const host=await tab(1366,768);await host.goto(base);
  await action(host,'create').waitFor();await capture(host,'01-start');
  await click(host,'create');await host.waitForURL(/host/);
  const code=new URL(host.url()).searchParams.get('room');
  const qr=host.locator('.qr img,.qr canvas,img.qr,canvas.qr,.qr svg,#qr img,#qr canvas').first();
  await qr.waitFor();
  const {data,info}=await sharp(await qr.screenshot()).ensureAlpha().raw().toBuffer({resolveWithObject:true});
  const decoded=jsQR(new Uint8ClampedArray(data),info.width,info.height);
  assert.ok(decoded,'QR должен считываться');const target=new URL(decoded.data);
  assert.equal(target.searchParams.get('room'),code);assert.ok(!target.searchParams.has('host'));
  // Keep the scanner URL for the assertion above. Use loopback for headless clients on this same machine.
  target.host=new URL(base).host;
  const players=await Promise.all(Array.from({length:6},async(_,i)=>{
   const p=await tab(i%2?390:360,i%2?844:800,true);
   await p.goto(target.href);await p.locator('[data-act="join"][data-player="'+i+'"]').click();
   await p.locator('[data-act="join"]').first().waitFor({state:'detached'});return p;
  }));
  async function state(){return host.evaluate(async code=>{
   const key=JSON.parse(localStorage.getItem('og27:key:'+code));
   return (await fetch('./api/room',{method:'POST',body:JSON.stringify({code,key})})).json();
  },code)}
  async function until(fn){const start=Date.now();while(!await fn()){if(Date.now()-start>16000)throw Error('Истекло ожидание состояния комнаты');await new Promise(r=>setTimeout(r,120))}}
  await until(async()=>(await state()).online.every(Boolean));await capture(host,'02-lobby');
  await click(host,'menu');await host.locator('[data-act="start"][data-game="0"]').waitFor();await capture(host,'03-menu');
  async function start(game){await host.locator('[data-act="start"][data-game="'+game+'"]').click();await host.locator('.contest-rules').waitFor();await host.getByRole('button',{name:'Начать конкурс',exact:true}).click()}
  await start(0);
  await Promise.all(players.map((p,i)=>p.locator('[data-act="answer"][data-value="'+(i%2)+'"]').click()));
  await until(async()=>(await state()).answered.every(Boolean));
  await players[0].locator('[data-act=answer][data-value="2"]').click();
  await players[0].locator('[data-act=answer][data-value="2"][aria-pressed=true]').waitFor();
  await players[0].locator('[data-act=answer][data-value="3"]').click();
  await players[0].locator('[data-act=answer][data-value="3"][aria-pressed=true]').waitFor();
  assert.equal((await state()).answers,null);
  await capture(players[0],'04-phone',false);await capture(host,'05-vote');
  await players[0].reload();await players[0].locator('[data-act="answer"]').first().waitFor();
  await players[1].context().setOffline(true);await click(host,'reveal');
  assert.deepEqual((await state()).points,[3,3,1,1,0,0]);await capture(host,'06-results');
  await players[1].context().setOffline(false);
  await host.reload();await click(host,'next');assert.deepEqual((await state()).answers,[[0,2,3],[1],[0],[1],[0],[1]]);
  await click(host,'next');await players[1].locator('[data-act="answer"]').first().waitFor();
  await click(host,'pause');assert.ok((await state()).paused);await click(host,'resume');
  await click(host,'resetQuestion');
  while((await state()).screen==='game'){
    const s=await state();
    // Carry the other thirteen questions through the actual presenter controls.
    if(s.phase==='ask')await click(host,'reveal');else await click(host,'next');
  }await click(host,'menu');
  await start(1);
  await Promise.all(players.map(p=>p.locator('[data-act="answer"][data-value="0"]').click()));
  await until(async()=>(await state()).answered.every(Boolean));await click(host,'reveal');
  assert.deepEqual((await state()).points,[1,1,1]);await capture(host,'07-family');
  while((await state()).screen==='game'){
    const s=await state();
    if(s.phase==='ask'){
      if(s.index===23){
        const words=[['Снег','  Цветы','снег'],['цветы',' снег ','праздник'],['Дом','Окно','Стол'],['Ночь','Река','Море'],['Зима','Рыба','Лес'],['Песок','Лето','Вода']];
        assert.equal(await host.locator('.timer').count(),0);
        await Promise.all(players.map(async(p,i)=>{
          const boxes=p.locator('#assoc input');
          await boxes.nth(0).fill(words[i][0]);await boxes.nth(1).fill(words[i][1]);await boxes.nth(2).fill(words[i][2]);
        }));
        assert.equal((await state()).answered.filter(Boolean).length,0);
        await players[1].reload();
        await players[1].locator('#assoc input').nth(0).waitFor();
        assert.equal(await players[1].locator('#assoc input').nth(0).inputValue(),'цветы');
        await Promise.all(players.map(async p=>{await click(p,'submitAssoc');await p.getByText('Ответ принят ✓').waitFor()}));
        await until(async()=>(await state()).answered.every(Boolean));
      }
      await click(host,'reveal');
      if(s.index===23){assert.equal((await state()).points[0],2);await capture(host,'14-matches');}
    }else{if(s.phase==='intro')await capture(host,'13-telepathy-rules');await click(host,'next');}
  }
  await click(host,'menu');await start(2);await host.getByRole('button',{name:'Начать конкурс'}).click();await host.locator('.mu-tile').first().waitFor();await capture(host,'08-music');
  assert.equal(await host.locator('.mu-tile').count(),49);
  await host.locator('.mu-tile').first().click();await host.getByRole('button',{name:'А теперь вы!',exact:true}).click();
  await host.getByRole('button',{name:'Проверить',exact:true}).click();await host.getByRole('button',{name:/Засчитать ·/}).click();
  assert.equal((await state()).music.turn,1);await host.getByRole('button',{name:'Отменить последний ход'}).click();assert.equal((await state()).music.turn,0);
  await host.locator('.mu-actions').getByRole('button',{name:'Завершить конкурс'}).click();await click(host,'menu');await start(3);
  await players[0].locator('[data-act="answer"][data-value="1"]').click();
  await players[1].locator('[data-act="answer"][data-value="1"]').click();
  await until(async()=>(await state()).answered.filter(Boolean).length===2);
  assert.equal(await players[2].locator('[data-act="answer"]').count(),0);
  await capture(host,'09-history');await click(host,'reveal');assert.deepEqual((await state()).points,[1,1]);
  while((await state()).screen==='game'){
    const s=await state();
    if(s.phase==='ask'){if(s.index===10){await capture(host,'12-sofa');await players[0].locator('[data-act=answer][data-value="0"]').click();await players[1].locator('[data-act=answer][data-value="0"]').click();await until(async()=>(await state()).answered.filter(Boolean).length===2);}await click(host,'reveal');if(s.index===10)assert.deepEqual((await state()).points,[1,1]);}else await click(host,'next');
  }
  await click(host,'menu');await click(host,'final');await capture(host,'10-final');
  await host.setViewportSize({width:1920,height:1080});await capture(host,'11-final-1080');
  assert.deepEqual(errors,[]);console.log('PASS: independent host + six phone contexts, QR decoding, reconnect, reload, four contests, result privacy and totals, final, viewport checks.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
