const assert = require('node:assert/strict');
const path = require('node:path');
const http = require('node:http');
const fs = require('node:fs/promises');
const {chromium} = require('playwright');

async function main(){
  const pub=path.resolve(__dirname,'../public');
  const server=http.createServer(async(req,res)=>{
    if(req.url==='/'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end('<!doctype html><meta charset="utf-8"><main></main>');return;}
    const file=path.resolve(pub,'.'+req.url);
    if(!file.startsWith(pub+path.sep)){res.writeHead(404).end();return;}
    try {const bytes=await fs.readFile(file);res.writeHead(200,{'Content-Type':({'.js':'text/javascript','.css':'text/css','.wav':'audio/wav'})[path.extname(file)]||'application/octet-stream'});res.end(bytes);}
    catch {res.writeHead(404).end();}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  let browser;
  try{
    browser=await chromium.launch({channel:process.env.CHROME_CHANNEL||'chrome',args:['--autoplay-policy=no-user-gesture-required']});
    const p=await browser.newPage({viewport:{width:1366,height:768}});
    const errors=[];p.on('pageerror',e=>errors.push(e.message));
    p.on('dialog',d=>d.accept());
    await p.goto('http://127.0.0.1:'+server.address().port+'/');
    async function init(){
      await p.evaluate(async()=>{
        const m=await import('./music.js');window.m=m;
        const engine=await import('./engine.js');
        const page=document.querySelector('main');
        const store=engine.fresh({pairs:['Пара А','Пара Б','Пара В']},true);
        engine.act(store,'host','start',{game:2});
        const NativeAudio=window.Audio;
        window.players=[];
        window.Audio=class extends NativeAudio{constructor(...a){super(...a);window.players.push(this);}};
        window.draw=(host=true)=>{
          window.room=engine.view(store,host?'host':0);
          page.replaceChildren(m.musicBoard(window.room,host,async(action,payload)=>{
            engine.act(store,'host',action,payload);
            window.draw();
          },window.draw));
        };
        window.edit=()=>page.replaceChildren(m.musicSettings(window.edit));
      });
    }
    await init();
    assert.equal(await p.evaluate(()=>m.songs.length),43);
    assert.deepEqual(await p.evaluate(()=>[m.matchSong('13. Мелодия.mp3'),m.matchSong('Блестящие - А я все летала.mp3'),m.matchSong('3 сентября.mp3'),m.matchSong('неизвестно.mp3')]),[12,12,7,-1]);
    await p.evaluate(()=>edit());
    await p.getByRole('heading',{name:'Трава у дома'}).waitFor();
    await p.locator('.mu-markers').waitFor();
    const bytes=await fs.readFile(path.join(pub,'assets/music/rehearsal-1.wav'));
    await p.locator('input[multiple]').setInputFiles([{name:'01.wav',mimeType:'audio/wav',buffer:bytes},{name:'А я всё летала.wav',mimeType:'audio/wav',buffer:bytes}]);
    await p.getByText('Загружено 2 из 43.',{exact:false}).waitFor();
    await p.waitForFunction(()=>document.querySelector('audio')?.duration>26);
    const nums=p.locator('input[type=number]');
    await nums.nth(1).fill('.45');await nums.nth(2).fill('.45');await nums.nth(3).fill('.95');
    await p.locator('.mu-cost select').selectOption('300');
    await p.getByRole('button',{name:'Сохранить точки и стоимость'}).click();
    await p.reload();await init();await p.evaluate(()=>edit());
    await p.waitForFunction(()=>document.querySelector('audio')?.duration>26);
    assert.equal(await p.locator('.mu-cost select').inputValue(),'300');
    assert.equal(await p.locator('input[type=number]').nth(1).inputValue(),'0.45');
    await p.evaluate(()=>{m.stopMusic();draw();});
    assert.equal(await p.locator('.mu-tile').count(),43);
    assert.equal(await p.locator('.mu-category').count(),8);
    assert.equal(await p.locator('.mu-tile').first().textContent(),'300');
    await p.locator('.mu-tile').first().click();
    await p.getByRole('heading',{name:'А теперь вы!'}).waitFor();
    await p.getByRole('button',{name:'Проверить'}).click();
    await p.getByRole('heading',{name:'Трава у дома'}).waitFor();
    await p.getByText('Фрагмент завершён',{exact:true}).waitFor();
    await p.getByRole('button',{name:'Засчитать · +300'}).click();
    assert.equal(await p.locator('.mu-tile').first().isDisabled(),true);
    assert.deepEqual(await p.evaluate(()=>room.music.played),[{song:0,pair:0,points:300}]);
    await p.getByRole('button',{name:'Отменить последний ход'}).click();assert.equal(await p.locator('.mu-tile').first().isDisabled(),false);
    await p.locator('.mu-tile').nth(1).click();
    await p.getByText('Звучит репетиционная мелодия').waitFor();
    await p.evaluate(()=>draw(false));
    assert.ok(await p.evaluate(()=>players.every(audio=>audio.paused)));
    assert.deepEqual(errors,[]);
    console.log('Музыка: 43 карточки, 8 категорий, сопоставление, IndexedDB, сохранение настроек после перезагрузки, воспроизведение и автоостановка, таймер, проверка, начисление, отмена, демозапись и остановка при выходе — проверено в Chrome.');
  }finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
