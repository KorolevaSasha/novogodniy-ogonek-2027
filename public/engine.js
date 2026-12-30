import {content} from './content.js';
import {songs} from './song-bank.js';
const sofaNames=['Александра','Валентина','Елена','Олег','Павел','Юрий'];
const sofaCorrect=[0,5,1,2,3,4];
const votes=a=>Array.isArray(a)?a:a===null||a===undefined?[]:[a];
const musicPoints=v=>Number.isInteger(v)&&v>=0&&v<=700&&v%100===0;
export const catalog=['Кто из нас?','Счастливы вместе','Допой, если сможешь','Девушки против мужчин'];
const count=[15,29,songs.length,16], ids=[0,1,2,3,4,5], teams=[0,1,2];
export const defaultNames=['Саша','Паша','Елена','Юрий','Валентина','Олег'];
const defaults=defaultNames;
const fails=msg=>{throw new Error(msg)};
const check=(condition,msg='Действие уже недоступно')=>{if(!condition) fails(msg)};
const int=(n,max)=>Number.isInteger(n)&&n>=0&&n<max;
const empty=()=>({index:0,log:{},status:'new'});
const emptyMusic=()=>({played:[],selected:null,phase:'teamSetup',turn:0,deadline:0,videos:[],teams:null});
const musicTeams=r=>r.music.teams||teams.map(t=>({name:r.pairs[t]||r.names.slice(2*t,2*t+2).join(' и '),players:[2*t,2*t+1]}));
function settings(r,p){
 for(const [key,n] of [['names',6],['pairs',3]]) if(p[key]){
  check(Array.isArray(p[key])&&p[key].length===n&&p[key].every(x=>typeof x==='string'&&x.length<=80),'Проверьте имена');
  r[key]=p[key].map((x,i)=>x.trim()||(key==='names'?defaults[i]:''));
 }
 if(p.captains){check(p.captains.length===2&&p.captains.every((v,i)=>int(v,6)&&v%2===i),'Проверьте капитанов');r.captains=[...p.captains]}
}
export function fresh(p={},demo=false){
 const r={screen:'lobby',game:0,token:1,paused:false,names:[...defaults],pairs:['','',''],captains:[0,1],demo,games:count.map(empty),music:emptyMusic()};
 settings(r,p);return r;
}
const round=i=>i<12?0:i<23?1:2;
export const normalizeAssociation=s=>s.normalize('NFC').trim().replace(/\s+/g,' ').toLowerCase().replace(/ё/g,'е');
export function matchingAssociations(a,b){
 const set=new Set((a||[]).map(normalizeAssociation).filter(Boolean));
 return [...new Set((b||[]).map(normalizeAssociation))].filter(x=>set.has(x));
}
const matches=(a,b)=>matchingAssociations(a,b).length;
function enter(r,i){
 const g=r.games[r.game];g.index=i;r.token++;
 if(!g.log[i])g.log[i]={phase:(r.game===1&&i===23||g.rulesVersion===2&&(r.game===1&&i===12||r.game===3&&i===10))?'intro':'ask',answers:ids.map(()=>null),submitted:ids.map(()=>false),points:[],deadline:0};
 return g.log[i];
}
function submit(r,id,p){
 const g=r.games[r.game],q=g.log[g.index];
 check(r.screen==='game'&&!r.paused&&r.game!==2&&q.phase==='ask'&&p.token===r.token,'Приём ответов закрыт');
 if(r.game===3) check(r.captains.includes(id),'Отвечает капитан');
 const v=p.value;
 if(r.game===1&&g.index>=23)check(Array.isArray(v)&&v.length===3&&v.every(s=>typeof s==='string'&&s.length<=100)&&(p.submitted===false||v.some(x=>x.trim())),'Введите хотя бы одну ассоциацию');
 else if(r.game===0)check(votes(v).length>=1&&votes(v).length<=3&&new Set(votes(v)).size===votes(v).length&&votes(v).every(x=>int(x,6)),'Выберите от одного до трёх участников');
 else check(int(v,r.game===3&&g.index>=10?6:2),'Выберите вариант');
 q.answers[id]=Array.isArray(v)?[...v]:v;q.submitted[id]=p.submitted!==false;
}
function reveal(r,q,i){
 if(q.phase!=='ask')return;
 q.phase='result';q.deadline=0;
 if(r.game===0)q.points=ids.map(id=>q.answers.filter(a=>votes(a).includes(id)).length);
 if(r.game===1)q.points=teams.map(t=>{const [a,b]=q.answers.slice(t*2,t*2+2);return i>=23?matches(a,b):Number(a!==null&&a===b)});
 if(r.game===3)q.points=r.captains.map(id=>Number(q.answers[id]===(i<10?content.history[i].correct:sofaCorrect[i-10])));
}
function pause(r,on){
 if(r.paused===on)return;
 const g=r.games[r.game],q=r.game===2?r.music:g.log[g.index];
 if(q){if(r.game!==2){q.deadline=0;if(on)q.remaining=0;else delete q.remaining}
 else if(on){q.remaining=q.deadline?Math.max(1,q.deadline-Date.now()):0;q.deadline=0}
 else {q.deadline=q.remaining?Date.now()+q.remaining:0;delete q.remaining}}
 r.paused=on;r.token++;
}
export function act(r,role,a,p={}){
 if(a==='answer'){check(int(role,6));submit(r,role,p);return r}
 check(role==='host','Управление доступно только ведущей');
 const g=r.games[r.game],i=g.index,q=g.log[i],m=r.music;
 if(p.token!==undefined&&p.token!==r.token)fails('Экран уже изменился');
 if(a==='settings'){settings(r,p);return r}
 if(a==='editScore'){
  check([1,2,3].includes(p.game)&&Number.isInteger(p.index)&&Number.isInteger(p.value),'Проверьте выбранное задание');
  if(p.game===2){
   const entry=m.played.find(x=>x.song===p.index);
   check(entry&&musicPoints(p.value),'Выберите сыгранную песню и стоимость');
   entry.points=p.value;
  }else{
   const row=r.games[p.game].log[p.index];
   check(row&&int(p.team,row.points.length)&&int(p.value,p.game===1&&p.index>=23?4:2),'Проверьте баллы за этот вопрос');
   row.points[p.team]=p.value;
  }
  r.token++;return r;
 }
 if(a==='resetAll'){Object.assign(r,fresh(r,r.demo),{token:r.token+1});return r}
 if(a==='resetGame'){check(int(p.game,4));r.games[p.game]=empty();if(p.game===2)r.music=emptyMusic();if(r.game===p.game){r.screen='menu';r.paused=false}r.token++;return r}
 if(a==='menu'){if(r.screen==='game')pause(r,true);r.screen='menu';r.token++;return r}
 if(a==='openRules'){
  check(int(p.game,4)&&r.games[p.game].status==='new','Конкурс уже начат');
  if(r.screen==='game')pause(r,true);
  r.game=p.game;r.games[p.game].rulesVersion=2;r.screen='rules';r.paused=false;r.token++;return r;
 }
 if(a==='start'){
  check(int(p.game,4));if(r.screen==='game'&&r.game!==p.game)pause(r,true);
  r.game=p.game;
  const ng=r.games[r.game], clock=r.game===2?r.music:ng.log[ng.index];
  r.screen=ng.status==='done'?'done':'game';
  r.paused=clock?.remaining!==undefined;
  if(r.paused)pause(r,false);
  if(ng.status!=='done'){ng.status='active';enter(r,ng.index)}return r;
 }
 if(a==='final'){check(r.games.every(x=>x.status==='done'));r.screen='final';return r}
 check(r.screen==='game');
 if(a==='pause'||a==='resume'){pause(r,a==='pause');return r}
 check(!r.paused,'Игра на паузе');
 if(a==='finish'){g.status='done';r.screen='done';r.token++;return r}
 if(a==='demoFill'||a==='demoAnswer'){
  check(r.demo&&r.game!==2);
  if(a==='demoAnswer'){check(int(p.player,6));submit(r,p.player,p);return r}
  for(const id of ids){if(p.mode==='bots'&&id===0||r.game===3&&!r.captains.includes(id))continue;
   const max=r.game===0||r.game===3&&i>=10?6:2;let v=p.mode==='unanimous'?0:p.mode==='tie'?id%2:Math.floor(Math.random()*max);
   if(r.game===1&&i>=23)v=['Снег','Дом',id%2&&p.mode!=='unanimous'?'Лёд':'Уют'];
   submit(r,id,{token:r.token,value:v});
  }return r;
 }
 if(r.game===2){
  if(a==='setMusicTeams'){
   check(m.phase==='teamSetup'&&!m.played.length&&Array.isArray(p.teams)&&[2,3].includes(p.teams.length),'Выберите две или три команды');
   const size=6/p.teams.length;
   check(p.teams.every(t=>typeof t.name==='string'&&t.name.trim()&&t.name.length<=60&&Array.isArray(t.players)&&t.players.length===size&&t.players.every(id=>int(id,6))),'В каждой команде должно быть '+size+' участников');
   check(new Set(p.teams.flatMap(t=>t.players)).size===6,'Каждый участник должен быть в одной команде');
   m.teams=p.teams.map(t=>({name:t.name.trim(),players:[...t.players]}));m.turn=0;m.phase='board';
  }
  else if(a==='openVideoRules'){check(m.phase==='board');m.videos??=[];m.phase=m.videoRulesSeen||m.videos.length?'videos':'videoRules';m.deadline=0}
  else if(a==='startVideos'){check(m.phase==='board');m.videos??=[];m.phase='videos';m.deadline=0}
  else if(a==='beginVideos'){check(m.phase==='videoRules');m.videoRulesSeen=true;m.phase='videos'}
  else if(a==='videoAward'){check(m.phase==='videos'&&Number.isInteger(p.points)&&p.points>=0&&p.points<=1000);m.videos??=[];check(m.videos.length<musicTeams(r).length);m.videos.push(p.points)}
  else if(a==='undoVideo'){check(m.phase==='videos'&&m.videos?.length);m.videos.pop()}
  else if(a==='backToSongs'){check(m.phase==='videos');m.phase='board'}
  else if(a==='selectSong'){check(m.phase==='board'&&songs.some(song=>song.id===p.song)&&!m.played.some(x=>x.song===p.song));m.selected=p.song;m.phase='intro'}
  else if(a==='musicPhase'){check(m.selected!==null&&['intro','sing','check'].includes(p.phase));m.phase=p.phase;m.deadline=p.phase==='sing'?Date.now()+10000:0}
  else if(a==='award'){check(m.phase==='check'&&musicPoints(p.points));m.played.push({song:m.selected,pair:m.turn,points:p.points});Object.assign(m,{selected:null,phase:'board',deadline:0,turn:(m.turn+1)%musicTeams(r).length})}
  else if(a==='undoSong'){check(m.phase==='board'&&m.played.length);m.turn=m.played.pop().pair}
  else if(a==='resetQuestion'||a==='skip'){Object.assign(m,{selected:null,phase:'board',deadline:0})}
  else fails('Недоступная команда');
  r.token++;return r;
 }
 if(a==='next'&&q.phase==='intro'){q.phase='ask';q.deadline=0;r.token++;return r}
 if(a==='reveal'){if(q.phase==='result'&&r.game===0)q.phase='detail';else reveal(r,q,i)}
 else if(a==='correct'){check(r.game!==0&&q.points.length&&int(p.team,q.points.length)&&int(p.value,r.game===1&&i>=23?4:2));q.points[p.team]=p.value}
 else if(a==='extend')fails('Этот конкурс проходит без таймера')
 else if(a==='resetQuestion'){delete g.log[i];enter(r,i)}
 else if(a==='back'){check(i>0||q.phase==='round');if(q.phase==='round')q.phase='result';else enter(r,i-1)}
 else if(a==='skip'||a==='next'){
  check(a==='skip'||q.phase!=='ask','Сначала покажите результаты');
  if(a==='skip'&&q.phase==='ask'){q.phase='result';q.deadline=0}
  if(r.game===0&&q.phase==='result'&&a==='next'){q.phase='detail'}
  else if((r.game===1&&[11,22,28].includes(i)||r.game===3&&i===9)&&q.phase!=='round'){q.phase='round'}
  else if(i+1>=count[r.game]){g.status='done';r.screen='done'}
  else enter(r,i+1);
 }else fails('Неизвестная команда');
 r.token++;return r;
}
function question(r,i,role,shown){
 if(r.game===0)return {text:content.who[i],options:r.names,round:0};
 if(r.game===1){
 const n=round(i);const text=n===2?content.words[i-23]:n===1?'Что выберешь ты?':i<6?'Что выберет жена?':'Что выберет муж?';
 return {round:n,text,roleText:n===0&&int(role,6)?role%2===Number(i>=6)?'Что выберешь ты?':i<6?'Что выберет твоя жена?':'Что выберет твой муж?':text,options:content.choices[i]||[]};
 }
 if(r.game===3&&i>=10){const q={text:'Угадай, какой ты диван!',options:sofaNames,round:1};return shown?{...q,correct:sofaCorrect[i-10],fact:'Название модели: '+sofaNames[sofaCorrect[i-10]]}:q}
 if(r.game===3){const h=content.history[i];return shown?{...h,round:0}:{text:h.text,options:h.options,round:0}}
 return {text:catalog[2],options:[],round:0};
}
export function view(r,role){
 const g=r.games[r.game],i=g.index,q=g.log[i],shown=q&&['result','detail','round'].includes(q.phase);
 const tables={family:teams.map(()=>[0,0,0]),music:musicTeams(r).map((_,t)=>r.music.played.filter(x=>x.pair===t).reduce((sum,x)=>sum+x.points,0)+(r.music.videos?.[t]||0)),history:[0,0]};
 for(const [key,row] of Object.entries(r.games[1].log))row.points.forEach((v,t)=>tables.family[t][round(Number(key))]+=v);
 for(const row of Object.values(r.games[3].log))row.points.forEach((v,t)=>tables.history[t]+=v);
 return {names:[...r.names],pairs:r.pairs.map((n,t)=>n||r.names.slice(2*t,2*t+2).join(' и ')),pairOverrides:[...r.pairs],captains:[...r.captains],demo:r.demo,screen:r.screen,game:r.game,status:r.games.map(x=>x.status),index:i,phase:q?.phase||'ask',paused:r.paused,deadline:0,token:r.token,question:question(r,i,role,shown),mine:int(role,6)?q?.answers[role]??null:null,answered:q?.submitted||ids.map(()=>false),answers:shown&&(r.game!==0||q.phase==='detail')?q.answers:null,points:shown?q.points:[],tables,musicTeams:musicTeams(r).map(t=>({...t,players:[...t.players]})),music:structuredClone(r.music)};
}
