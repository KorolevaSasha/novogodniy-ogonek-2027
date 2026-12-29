// Real internet smoke test. Creates one temporary game room on a static origin.
const {chromium}=require('playwright');
const http=require('node:http');
const fs=require('node:fs/promises');
const path=require('node:path');
const assert=require('node:assert/strict');
async function main(){
  const pub=path.resolve(__dirname,'../public');
  let server,browser;
  try{
    let url=process.env.OGONEK_URL;
    if(!url){
      server=http.createServer(async(req,res)=>{
        const pathname=new URL(req.url,'http://localhost').pathname;
        const file=path.resolve(pub,pathname==='/'?'index.html':'.'+pathname);
        if(!file.startsWith(pub+path.sep)){res.writeHead(404).end();return;}
        try{const b=await fs.readFile(file);res.writeHead(200,{'Content-Type':({'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.webp':'image/webp','.wav':'audio/wav'})[path.extname(file)]||'application/octet-stream'});res.end(b);}
        catch{res.writeHead(404).end();}
      });
      await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
      url='http://127.0.0.1:'+server.address().port+'/';
    }
    browser=await chromium.launch({channel:'chrome',args:['--disable-background-timer-throttling','--disable-renderer-backgrounding']});
    async function device(){
      const ctx=await browser.newContext();
      if(process.env.OGONEK_TRANSPORT==='relay'){
        await ctx.route(/https?:\/\/[^/]*peerjs\.com\//,r=>r.abort());
        await ctx.routeWebSocket(/wss?:\/\/[^/]*peerjs\.com\//,s=>s.close());
      }
      if(process.env.OGONEK_TRANSPORT==='peer'){
        await ctx.routeWebSocket(/wss?:\/\/[^/]*emqx\.io/,s=>s.close());
      }
      const p=await ctx.newPage();p.setDefaultTimeout(30000);
      p.on('websocket',ws=>{
        const h=new URL(ws.url()).host;
        ws.on('socketerror',e=>console.log('WebSocket',h,String(e)));
        ws.once('framereceived',()=>console.log('Открыт канал',h));
      });
      p.on('pageerror',e=>console.error('Ошибка страницы:',e.message));
      return p;
    }
    const host=await device();await host.goto(url);
    await host.evaluate(()=>localStorage.setItem('og27:preferences',JSON.stringify({nameVersion:2,names:['Тест 1','Тест 2','Тест 3','Тест 4','Тест 5','Тест 6']})));
    await host.locator('[data-act=create]').click();
    const anchor=host.locator('.invite a');await anchor.waitFor();
    await host.waitForFunction(()=>document.querySelector('.invite a')?.hash.length>0,{},{timeout:8000}).catch(()=>{});
    const invite=await anchor.getAttribute('href');
    const code=new URL(invite).searchParams.get('room');
    const scan=await device(),manual=await device();
    await scan.goto(invite);await manual.goto(url);
    await manual.locator('[data-act=manual]').click();await manual.locator('[name=code]').fill(code);await manual.locator('#manual button').click();
    
    await Promise.all([scan.locator('[data-act=join][data-player="0"]').click(),manual.locator('[data-act=join][data-player="1"]').click()]);
    const guests=[scan,manual,...await Promise.all(Array.from({length:4},async(_,i)=>{
      const p=await device();await p.goto(invite);await p.locator('[data-act=join][data-player="'+(i+2)+'"]').click();return p;
    }))];
    await host.getByText('В комнате 6 / 6').waitFor();
    await host.locator('[data-act=menu]').click();await host.locator('[data-act=start][data-game="0"]').click();
    await Promise.all(guests.map((p,i)=>p.locator('[data-act=answer][data-value="'+(i%2)+'"]').click()));
    await host.getByText('Ответили 6 из 6').waitFor();
    await manual.reload();await manual.locator('[data-act=answer][aria-pressed=true]').waitFor();
    await guests[3].context().setOffline(true);await guests[4].context().setOffline(true);
    await host.locator('[data-act=reveal]').click();await host.locator('[data-act=next]').click();await host.locator('[data-act=next]').click();
    await host.getByText('Ответили 0 из 6').waitFor();
    await guests[3].context().setOffline(false);await guests[4].context().setOffline(false);
    await Promise.all(guests.map(async p=>{await p.getByText('Кто из нас сначала прочитает все отзывы в интернете, даже если покупает чайник?').waitFor();await p.locator('[data-act=answer][data-value="0"]').click()}));
    await host.getByText('Ответили 6 из 6').waitFor();
    await host.reload();await host.getByText('Ответили 6 из 6').waitFor();
    await host.locator('[data-act=reveal]').click();await scan.locator('.votes').waitFor();await manual.locator('.votes').waitFor();
    assert.equal(await host.locator('.vote').count(),6);
    console.log('Проверены QR-ссылка, ручной код, шесть независимых ответов, раскрытие и восстановление ведущей и игрока на '+new URL(url).hostname+' ('+(process.env.OGONEK_TRANSPORT||'автоматически')+').');
  }finally{if(browser)await browser.close();if(server)await new Promise(r=>server.close(r));}
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
