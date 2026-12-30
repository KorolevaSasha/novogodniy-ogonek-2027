import {songs, categories} from './song-bank.js';
export {songs};

const storageKey = 'ogonek2027.music.v1';
const pointValues = [100,200,300,400,500,600,700];
const instructions = ['Допойте одну строчку припева','Допойте две строчки припева','Продолжите куплет','Продолжите песню','Продолжите песню','Продолжите песню','Продолжите песню'];
const marks = ['start','stop','checkStart','checkEnd'];
const markLabels = ['Начало задания','Остановка','Начало проверки','Конец проверки'];
const defaults = song => ({points:song.points, start:0, stop:18, checkStart:18, checkEnd:25});
let settings = songs.map(defaults);
let volume = .8;
export function exportMusic() {
  return {version:2,catalogVersion:3,volume,tracks:settings.map((row,i)=>({id:songs[i].id,...row}))};
}
export function importMusic(data) {
  if (!data || ![1,2].includes(data.version) || !Array.isArray(data.tracks) || data.version===1&&![43,56].includes(data.tracks.length) ||
    !Number.isFinite(data.volume) || data.volume < 0 || data.volume > 1)
    throw Error('Файл музыкальных настроек не подходит.');
  const tracks = songs.map((song,i) => {
    const row=(data.version===2?data.tracks.find(track=>track.id===song.id):data.tracks[song.id])||defaults(song);
    if (!row || !pointValues.includes(row.points) ||
      marks.some(key => !Number.isFinite(row[key]) || row[key]<0) ||
      row.start >= row.stop || row.checkStart >= row.checkEnd)
      throw Error('Проверьте стоимость и порядок точек в настройках.');
    return {...Object.fromEntries(marks.map(key=>[key,row[key]])),points:data.catalogVersion!==3?song.points:row.points};
  });
  localStorage.setItem(storageKey, JSON.stringify({version:2,catalogVersion:3,volume:data.volume,tracks:tracks.map((row,i)=>({id:songs[i].id,...row}))}));
  settings = tracks;
  volume = data.volume;
}
try {
  const saved = localStorage.getItem(storageKey);
  if (saved) importMusic(JSON.parse(saved));
} catch { /* Сохраняем повреждённую копию до следующего ручного сохранения. */ }
function persist() { localStorage.setItem(storageKey,JSON.stringify(exportMusic())); }
let dbOpening;
function db() {
  if (!dbOpening) dbOpening = new Promise((resolve,reject) => {
    const request = indexedDB.open('ogonek2027-audio',1);
    request.onupgradeneeded = () => request.result.createObjectStore('files');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }).catch(error=>{ dbOpening=null; throw error; });
  return dbOpening;
}
async function fileOperation(mode, operation) {
  const conn = await db();
  return new Promise((resolve,reject) => {
    const tx=conn.transaction('files',mode);
    const req=operation(tx.objectStore('files'));
    tx.oncomplete=()=>resolve(req.result);
    tx.onabort=()=>reject(tx.error || Error('Не удалось сохранить аудиофайл.'));
  });
}
const fileAt = i => fileOperation('readonly',store=>store.get(songs[i].id));
const fileKeys = async () => {const keys=await fileOperation('readonly',store=>store.getAllKeys());return songs.map((song,i)=>keys.includes(song.id)?i:-1).filter(i=>i>=0)};
const putFile = (i,file) => fileOperation('readwrite',store=>store.put(file,songs[i].id));
const demoUrl = i => new URL('./assets/music/rehearsal-'+(1+i%2)+'.wav',import.meta.url).href;
const el=(tag,cls,txt)=>{
  const node=document.createElement(tag);
  if(cls) node.className=cls;
  if(txt!==undefined) node.textContent=txt;
  return node;
};
function btn(label,action,cls='') {
  const b=el('button',cls,label);
  b.type='button';
  b.onclick=async()=>{
    if (b.disabled) return;
    b.disabled=true;
    try { await action(); } catch(error) { window.alert(error.message || 'Не удалось выполнить действие.'); }
    finally { b.disabled=false; }
  };
  return b;
}
function volumeControl(audio) {
  const label=el('label','mu-volume','Громкость');
  const input=el('input'); input.type='range'; input.min=0; input.max=1; input.step=.01; input.value=volume;
  input.oninput=()=>{volume=Number(input.value);audio.volume=volume;};
  input.onchange=persist;
  label.append(input);
  return label;
}
let active=null, editorCleanup=null;
function clearActive() {
  if (!active) return;
  const {audio,url,watch}=active;
  active=null;
  clearInterval(watch);
  audio.onended=null; audio.onerror=null; audio.pause(); audio.removeAttribute('src'); audio.load();
  if(url?.startsWith('blob:')) URL.revokeObjectURL(url);
}
export function stopMusic() {
  clearActive();
  if (editorCleanup) {editorCleanup();editorCleanup=null;}
}
function status(value) {if (active) {active.message=value;if(active.label) active.label.textContent=value;}}
async function playClip(ctx) {
  if (ctx!==active) return;
  const {audio,range}=ctx;
  if (!ctx.url || !range) return;
  if (Number.isFinite(audio.duration) && (range[0]>=audio.duration || range[1]>audio.duration+.15)) {
    status('Точки фрагмента выходят за пределы записи. Исправьте их в настройках.');
    return;
  }
  audio.currentTime=range[0];
  ctx.finished=false;
  try { await audio.play(); if (ctx===active) status(ctx.demoFile?'Звучит репетиционная мелодия':'Идёт воспроизведение'); }
  catch { if(ctx===active) status('Нажмите «Воспроизвести фрагмент».'); }
}
async function prepareClip(ctx,room) {
  try {
    const file=await fileAt(ctx.song);
    if (ctx!==active) return;
    if (!file && !room.demo) {status('Включите песню в Яндекс Музыке, остановите вручную и нажмите «А теперь вы!».');return;}
    ctx.demoFile=!file;
    const cfg=file?settings[ctx.song]:defaults(songs[ctx.song]);
    ctx.range=ctx.phase==='intro'?[cfg.start,cfg.stop]:[cfg.checkStart,cfg.checkEnd];
    ctx.url=file?URL.createObjectURL(file):demoUrl(ctx.song);
    const a=ctx.audio;
    a.volume=volume;
    const complete=()=>{
      if(ctx!==active||ctx.finished) return;
      ctx.finished=true;
      a.pause();
      status('Фрагмент завершён');
      if(ctx.phase==='intro') Promise.resolve(ctx.dispatch('musicPhase',{phase:'sing'})).catch(()=>status('Не удалось начать отсчёт. Нажмите «А теперь вы!».'));
    };
    a.onended=complete;
    a.onerror=()=>status('Браузер не смог открыть запись. Попробуйте загрузить MP3 или M4A.');
    a.onloadedmetadata=()=>playClip(ctx);
    ctx.watch=setInterval(()=>{if(!a.paused && a.currentTime>=ctx.range[1])complete();},40);
    a.src=ctx.url;
    a.load();
  } catch { if(ctx===active) status('Браузеру недоступно хранилище аудиофайлов. Проверьте разрешения.'); }
}
function showScores(root,room) {
  const row=el('div','mu-scores');
  const teamList=room.musicTeams||room.pairs.map(name=>({name}));
  const totals=room.tables?.music || teamList.map((_,i)=>room.music.played.reduce((sum,e)=>sum+(e.pair===i?e.points:0),0));
  teamList.forEach((team,i)=>{
    const current=room.music.phase==='videos'?(room.music.videos||[]).length:room.music.turn;
    const item=el('div','mu-score'+(current===i?' current':''));
    const label=el('span','',team.name);if(team.players&&room.names)label.append(el('small','mu-team-members',team.players.map(id=>room.names[id]).join(', ')));
    item.append(label,el('b','',String(totals[i])));
    row.append(item);
  });
  root.append(row);
}
function countdown(node,deadline) {
  const tick=()=>{node.textContent=String(Math.max(0,Math.ceil((deadline-Date.now())/1000)));};
  tick();
  const handle=setInterval(()=>{if(!node.isConnected)clearInterval(handle);else tick();},200);
}
let teamDraft=null,teamDraftToken=null;
function setupMusicTeams(root,room,host,dispatch,redraw){
  clearActive();root.append(el('h2','','Команды музыкального конкурса'));
  if(!host){root.append(el('p','mu-note','Ведущая распределяет участников по командам.'));return root}
  if(teamDraftToken!==room.token){teamDraftToken=room.token;teamDraft=null}
  const createDraft=count=>({count,names:Array.from({length:count},(_,i)=>'Команда '+(i+1)),members:room.names.map((_,i)=>i%count)});
  teamDraft??=createDraft(2);
  const controls=el('div','mu-actions');
  for(const count of [2,3])controls.append(btn(count+' команды',()=>{teamDraft=createDraft(count);redraw()},teamDraft.count===count?'primary':'secondary'));
  root.append(controls,el('p','mu-note','Выберите команду каждого участника. В каждой команде должно быть '+6/teamDraft.count+' игрока.'));
  const panel=el('div','mu-team-setup');
  for(let t=0;t<teamDraft.count;t++){
    const label=el('label','','Название команды '+(t+1)),input=el('input');input.value=teamDraft.names[t];input.maxLength=60;input.oninput=()=>teamDraft.names[t]=input.value;label.append(input);panel.append(label);
  }
  room.names.forEach((name,i)=>{
    const label=el('label','',name),select=el('select');select.setAttribute('aria-label','Команда для '+name);
    for(let t=0;t<teamDraft.count;t++){const option=el('option','','Команда '+(t+1));option.value=t;select.append(option)}
    select.value=String(teamDraft.members[i]);select.onchange=()=>teamDraft.members[i]=Number(select.value);label.append(select);panel.append(label);
  });
  root.append(panel,btn('Начать конкурс',()=>dispatch('setMusicTeams',{teams:teamDraft.names.map((name,t)=>({name,players:teamDraft.members.map((team,i)=>team===t?i:-1).filter(i=>i>=0)}))}),'primary'));
  return root;
}
let videoPointsDraft='',videoPointsToken=null;
const videoLinks=['https://www.youtube.com/watch?v=2RwJ6q6sonE','https://www.youtube.com/watch?v=sVliUuduGq8','https://www.youtube.com/watch?v=9KTPWUzo7sI'];
function videoRound(root,room,host,dispatch){
 clearActive();
 showScores(root,room);
 const played=room.music.videos||[],pair=played.length,teamList=room.musicTeams||room.pairs.map(name=>({name}));
 root.append(el('h2','',pair>=teamList.length?'Видео-раунд завершён':'Допой, если сможешь · Видео-раунд'));
 const list=el('div','mu-video-list');list.style.setProperty('--video-teams',String(teamList.length));
 teamList.forEach((team,i)=>{
  const name=team.name;const card=el('article','panel mu-video-card'+(i===pair?' current':''));
  card.append(el('h3','',name),el('p','',i<played.length?'Начислено: '+played[i]+' баллов':i===pair?'Следующее выступление':'Ожидает своего хода'));
  if(host&&i===pair){const link=el('a','primary','Открыть видео №'+(i+1)+' на YouTube');link.href=videoLinks[i];link.target='_blank';link.rel='noopener noreferrer';card.append(link)}
  list.append(card);
 });
 root.append(list);
 if(!host){root.append(el('p','mu-note','Видео включает ведущая на телевизоре.'));return root}
 const actions=el('div','mu-actions');
 if(pair<teamList.length){
  const label=el('label','mu-video-points','Баллы за выступление (0–1000)');const points=el('input');points.type='number';points.inputMode='numeric';points.min='0';points.max='1000';points.step='1';points.required=true;if(videoPointsToken!==room.token){videoPointsToken=room.token;videoPointsDraft=''}points.value=videoPointsDraft;points.oninput=()=>videoPointsDraft=points.value;label.append(points);
  actions.append(label,btn('Засчитать баллы',()=>{if(!points.reportValidity())return;return dispatch('videoAward',{points:Number(points.value)})},'primary'),btn('Не засчитать',()=>dispatch('videoAward',{points:0})));
 }
 if(played.length)actions.append(btn('Отменить последнее видео',()=>dispatch('undoVideo',{})));
 actions.append(btn('Вернуться к песням',()=>dispatch('backToSongs',{})));
 if(pair>=teamList.length)actions.append(btn('Завершить конкурс',()=>dispatch('finish',{}),'primary'));
 root.append(actions);return root;
}
export function musicBoard(room,host,dispatch,redraw) {
  const root=el('section','mu-game');
  const m=room.music,teamList=room.musicTeams||room.pairs.map(name=>({name}));
  if(m.phase==='teamSetup')return setupMusicTeams(root,room,host,dispatch,redraw);
  if(m.phase==='videos')return videoRound(root,room,host,dispatch);
  const isBoard=m.selected===null || m.phase==='board';
  const key=String(room.code || room.id || '')+'/'+m.selected+'/'+m.phase;
  if(!host || isBoard || active?.key!==key) clearActive();
  if(isBoard){
    showScores(root,room);
    const top=el('div','mu-heading');
    top.append(el('b','', 'Выбирает команда «'+teamList[m.turn].name+'»'),el('span','', 'Осталось песен: '+(songs.length-songs.filter(song=>m.played.some(entry=>entry.song===song.id)).length)));
    root.append(top);
    if(!host) {
      root.append(el('p','mu-note','Посмотрите на игровое поле на телевизоре. Команда называет категорию и стоимость вслух.'));
      return root;
    }
    const board=el('div','mu-board');
    categories.forEach((name,c)=>{
      const row=el('div','mu-category');
      row.append(el('span','mu-catname',name));
      songs.map((song,i)=>({song,i})).filter(x=>x.song.category===c).sort((a,b)=>settings[a.i].points-settings[b.i].points).forEach(({song,i})=>{
        const played=m.played.some(entry=>entry.song===song.id);
        const b=btn(String(settings[i].points),()=>dispatch('selectSong',{song:song.id}),'mu-tile');
        b.setAttribute('aria-label',name+', '+settings[i].points+' баллов, задание '+(row.children.length));
        b.disabled=played||!host;
        if(played) {b.classList.add('used');b.textContent='✓';}
        row.append(b);
      });
      board.append(row);
    });
    root.append(board);
    if(host){
      const actions=el('div','mu-actions');
      if(m.played.length)actions.append(btn('Отменить последний ход',()=>dispatch('undoSong',{})));
      actions.append(btn('Видео-раунд',()=>dispatch('openVideoRules',{}),'primary'));
      actions.append(btn('Завершить конкурс',()=>{
        const turns=teamList.map(()=>0);m.played.forEach(entry=>turns[entry.pair]++);
        const message=new Set(turns).size>1?'Команды сыграли разное количество ходов. Завершить конкурс?':'Завершить музыкальный конкурс?';
        if(confirm(message))return dispatch('finish',{});
      }));
      root.append(actions);
    }else root.append(el('p','mu-note','Назовите категорию и стоимость вслух. Карточку откроет ведущая.'));
    return root;
  }
  const trackIndex=songs.findIndex(song=>song.id===m.selected);
  if(trackIndex<0){clearActive();root.append(el('h2','','Карточка заменена в новой подборке'));if(host)root.append(btn('Вернуться к песням',()=>dispatch('skip',{}),'primary'));return root}
  const track=songs[trackIndex],cfg=settings[trackIndex];
  const stage=el('div','mu-stage');
  stage.append(el('p','mu-kicker',categories[track.category]+(host?' · '+cfg.points+' баллов':'')),el('p','mu-pair',teamList[m.turn].name));
  stage.append(el('h2','',m.phase==='check'?track.title:m.phase==='sing'?'А теперь вы!':'Слушаем фрагмент'));
  if(m.phase==='check'||host)stage.append(el('p','mu-lead',m.phase==='check'?track.artist:instructions[pointValues.indexOf(cfg.points)]));
  root.append(stage);
  if(m.phase==='sing') {
    const clock=el('b','mu-count');countdown(clock,m.deadline);stage.append(clock);
  }
  if(!host) {stage.append(el('p','mu-note','Музыка звучит на телевизоре.'));return root;}
  const actions=el('div','mu-actions');stage.append(actions);
  if(m.phase==='intro'||m.phase==='check') {
    if(!active) {
      active={key,song:trackIndex,phase:m.phase,dispatch,audio:new Audio(),message:'Открываем запись…',finished:false};
      prepareClip(active,room);
    }
    active.dispatch=dispatch;
    const ctx=active;
    ctx.label=el('p','mu-note',ctx.message);
    stage.append(ctx.label,volumeControl(ctx.audio));
    actions.append(btn('Воспроизвести фрагмент',()=>playClip(ctx)));
    const search=el('a','secondary mu-external','Найти песню в Яндекс Музыке');search.href='https://music.yandex.ru/search?text='+encodeURIComponent(track.artist+' '+track.title);search.target='_blank';search.rel='noopener noreferrer';actions.append(search);
  }
  if(m.phase==='intro')actions.append(btn('А теперь вы!',()=>dispatch('musicPhase',{phase:'sing'})));
  if(m.phase==='sing')actions.append(btn('Послушать снова',()=>dispatch('musicPhase',{phase:'intro'})),btn('Проверить',()=>dispatch('musicPhase',{phase:'check'}),'primary'));
  if(m.phase==='check') actions.append(btn('Засчитать · +'+cfg.points,()=>dispatch('award',{points:cfg.points}),'primary'),btn('Не засчитать',()=>dispatch('award',{points:0})));
  return root;
}

const normalize = text => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ё/g,'е').replace(/[^a-zа-я0-9]/g,'');
export function matchSong(filename) {
  const stem=filename.replace(/\.[^.]+$/,'');
  const name=normalize(stem);
  const matches=songs.map((song,i)=>name.includes(normalize(song.title))?i:-1).filter(i=>i>=0);
  if(matches.length===1)return matches[0];
  const numbering=/^\s*(\d{1,2})(?:\s*[-.)_]|\s+|$)/.exec(stem);
  const i=numbering?Number(numbering[1])-1:-1;
  return i>=0&&i<songs.length?i:-1;
}
function downloadSettings() {
  const url=URL.createObjectURL(new Blob([JSON.stringify(exportMusic(),null,2)],{type:'application/json'}));
  const a=el('a');a.href=url;a.download='ogonek-2027-music.json';a.click();
  setTimeout(()=>URL.revokeObjectURL(url),2000);
}
function filePicker(text,accept,multiple,handler) {
  const wrap=el('label','mu-picker',text);
  const input=el('input');input.type='file';input.accept=accept;input.multiple=multiple;
  input.onchange=async()=>{
    const files=[...input.files];input.value='';
    if(!files.length)return;
    try {await handler(files);}catch(e){window.alert(e.message);}
  };
  wrap.append(input);return wrap;
}
export function musicSettings(redraw) {
  stopMusic();
  const root=el('section','mu-editor');
  const title=el('h2','','Музыкальная библиотека');
  const summary=el('p','mu-note');
  const chooser=el('select');chooser.setAttribute('aria-label','Песня для редактирования');
  const tools=el('div','mu-actions');
  const panel=el('section','mu-track');
  const report=el('p','mu-note');report.setAttribute('role','status');
  root.append(title,summary,tools,report,chooser,panel);
  let present=new Set(),revision=0,cleanupMedia=null,abandoned=false;
  const dispose=()=>{revision++;if(cleanupMedia){cleanupMedia();cleanupMedia=null;}};
  editorCleanup=()=>{abandoned=true;dispose();};
  const refreshList=()=>{
    const keep=Number(chooser.value)||0;
    chooser.replaceChildren();
    categories.forEach((name,category)=>{
      const group=el('optgroup');group.label=name;
      songs.forEach((song,i)=>{
        if(song.category!==category)return;
        const opt=el('option','',String(i+1).padStart(2,'0')+'. '+song.title+' — '+(present.has(i)?'загружена':'нужна запись'));
        opt.value=i;group.append(opt);
      });
      chooser.append(group);
    });
    chooser.value=String(keep);
    summary.textContent='Загружено '+present.size+' из '+songs.length+'. Записи хранятся в этом браузере на ноутбуке.';
  };
  async function display(useDemo=false){
    dispose();
    const id=revision;
    const i=Number(chooser.value);
    const song=songs[i], cfg=settings[i];
    panel.replaceChildren(el('h3','',song.title),el('p','mu-note',song.artist+' · '+categories[song.category]));
    const bar=el('div','mu-actions');panel.append(bar);
    bar.append(filePicker('Выбрать файл песни','audio/*,.mp3,.m4a,.wav,.ogg',false,async([file])=>{
      await putFile(i,file);present.add(i);refreshList();report.textContent='Запись сохранена: '+file.name;await display();
    }));
    if(!useDemo)bar.append(btn('Послушать демозапись',()=>display(true)));
    else bar.append(btn('Вернуться к своей записи',()=>display()));
    const selectedFile=useDemo?null:await fileAt(i);
    if(abandoned||id!==revision)return;
    const player=el('audio');player.controls=true;player.preload='metadata';player.volume=volume;
    let url=null, timer=0, until=null;
    cleanupMedia=()=>{
      clearInterval(timer);player.pause();player.removeAttribute('src');player.load();
      if(url?.startsWith('blob:'))URL.revokeObjectURL(url);
    };
    if(selectedFile||useDemo){
      url=useDemo?demoUrl(i):URL.createObjectURL(selectedFile);
      panel.append(el('p','mu-note',useDemo?'Репетиционная мелодия':selectedFile.name),player);
      player.src=url;
      player.onerror=()=>{report.textContent='Этот формат не воспроизводится в браузере. Попробуйте MP3 или M4A.';};
      timer=setInterval(()=>{if(until!==null&&player.currentTime>=until){player.pause();until=null;}},40);
      player.onpause=()=>{until=null;};
    }else panel.append(el('p','mu-note','Выберите запись, чтобы прослушивать её и ставить точки.'));
    const form=el('div','mu-markers');panel.append(form);
    const inputs={};
    marks.forEach((key,n)=>{
      const cell=el('div','mu-marker');const label=el('label','',markLabels[n]+' (сек.)');
      const input=el('input');input.type='number';input.inputMode='decimal';input.step='.01';input.min='0';input.value=cfg[key];
      inputs[key]=input;
      label.append(input);cell.append(label);
      const capture=btn('По позиции',()=>{input.value=player.currentTime.toFixed(2);});capture.disabled=!url;
      cell.append(capture);form.append(cell);
    });
    const bottom=el('div','mu-actions');
    const cost=el('label','mu-cost','Стоимость');const price=el('select');
    pointValues.forEach(n=>{const opt=el('option','',n+' баллов');opt.value=n;price.append(opt);});
    price.value=cfg.points;cost.append(price);bottom.append(cost);
    function values() {
      const data={points:Number(price.value)};
      for(const key of marks)data[key]=inputs[key].valueAsNumber;
      if(marks.some(k=>!Number.isFinite(data[k])||data[k]<0)||data.start>=data.stop||data.checkStart>=data.checkEnd)
        throw Error('Для каждого фрагмента укажите начало и конец в секундах. Конец должен быть позже начала.');
      if(Number.isFinite(player.duration)&&marks.some(k=>data[k]>player.duration+.02))
        throw Error('Одна из точек находится за концом записи.');
      return data;
    }
    if(url) {
      async function audition(a,b) {const v=values();until=v[b];player.currentTime=v[a];await player.play();}
      bottom.append(btn('Слушать задание',()=>audition('start','stop')),btn('Слушать проверку',()=>audition('checkStart','checkEnd')));
    }
    bottom.append(btn('Сохранить точки и стоимость',()=>{const updated=values();const other=songs.findIndex((song,j)=>j!==i&&song.category===songs[i].category&&settings[j].points===updated.points);if(other>=0)settings[other].points=settings[i].points;settings[i]=updated;persist();report.textContent='Сохранено: '+song.title+'.';},'primary'));
    panel.append(bottom);
  }
  const safeDisplay=()=>display().catch(e=>{report.textContent='Не удалось открыть хранилище записей: '+e.message;});
  tools.append(filePicker('Загрузить несколько песен','audio/*,.mp3,.m4a,.wav,.ogg',true,async files=>{
    const missed=[], repeated=[];
    let count=0;const batch=new Set();
    const entries=files.map(file=>({file,i:matchSong(file.name)}));
    const overwrite=entries.filter(item=>item.i>=0&&present.has(item.i)).length;
    if(overwrite&&!confirm('Заменить ранее загруженные записи ('+overwrite+')?'))return;
    for (const {file,i} of entries){
      if(i<0){missed.push(file.name);continue;}
      if(batch.has(i)){repeated.push(file.name);continue;}
      await putFile(i,file);present.add(i);batch.add(i);count++;
    }
    refreshList();
    report.textContent='Загружено: '+count+'. '+(missed.length?'Выберите песню и назначьте вручную: '+missed.join(', ')+'. ':'')+(repeated.length?'Повторная запись для одной песни: '+repeated.join(', '):'');
    await display();
  }),btn('Экспорт таймкодов',downloadSettings),filePicker('Импорт таймкодов','.json,application/json',false,async([file])=>{
    const data=JSON.parse(await file.text());
    if(!confirm('Заменить текущие таймкоды и стоимость песен?'))return;
    importMusic(data);await display();report.textContent='Настройки песен восстановлены.';
  }));
  chooser.onchange=safeDisplay;
  refreshList();
  fileKeys().then(keys=>{if(abandoned)return;present=new Set(keys);refreshList();return safeDisplay();}).catch(error=>{report.textContent='Хранилище аудиофайлов недоступно: '+error.message;});
  return root;
}
if(typeof document!=='undefined'&&!document.querySelector('link[data-music-styles]')){
  const stylesheet=el('link');stylesheet.rel='stylesheet';stylesheet.href=new URL('./music.css',import.meta.url).href;stylesheet.dataset.musicStyles='';document.head.append(stylesheet);
}
