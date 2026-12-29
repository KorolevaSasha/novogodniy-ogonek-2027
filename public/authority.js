import {fresh,act,view} from './engine.js';

export function makeRoom(settings,demo=false){
  return {game:fresh(settings,demo),owners:Array(6).fill(null),seen:Array(6).fill(0),last:{},seq:0};
}
export function snapshot(store,id,host=false){
  const me=store.owners.indexOf(id);
  const state=view(store.game,host?'host':me<0?null:me);
  const ledger=host?[1,3].flatMap(game=>Object.entries(store.game.games[game].log).filter(([,q])=>q.points.length).map(([index,q])=>({game,index:Number(index),points:[...q.points]}))).concat(store.game.music.played.map(p=>({game:2,index:p.song,team:p.pair,points:[p.points]}))):undefined;
  return {...state,ledger,me:host?null:me<0?null:me,
    occupied:store.owners.map(Boolean), online:store.seen.map((v,i)=>!!store.owners[i]&&(store.game.demo||Date.now()-v<16000)), seq:store.seq};
}
export function participant(store,id,msg){
  if(typeof id!=='string'||!/^[-a-f0-9]{32,40}$/i.test(id)) throw Error('Подключитесь снова');
  let i=store.owners.indexOf(id);
  if(i>=0)store.seen[i]=Date.now();
  if(msg.type==='ping')return;
  if(!Number.isSafeInteger(msg.n)||msg.n<=0)throw Error('Повторите действие');
  if((store.last[id]||0)>=msg.n)return;
  if(msg.type==='join'){
    const seat=msg.player;
    if(!Number.isInteger(seat)||seat<0||seat>5||i>=0&&i!==seat||store.owners[seat]&&store.owners[seat]!==id)throw Error('Это место уже занято');
    const name=typeof msg.name==='string'?msg.name.trim():'';
    if(!name||name.length>40)throw Error('Введите имя (до 40 символов)');
    if(store.owners.some((owner,j)=>j!==seat&&owner&&store.game.names[j].toLocaleLowerCase('ru')===name.toLocaleLowerCase('ru')))throw Error('Это имя уже занято');
    store.game.names[seat]=name;store.owners[seat]=id;store.seen[seat]=Date.now();
  }else if(msg.type==='answer'&&i>=0)act(store.game,i,'answer',msg.payload);
  else throw Error('Сначала введите имя');
  store.last[id]=msg.n;store.seq++;
}
export function manage(store,a,p={}){
  if(a==='release'){const i=p.player;if(!Number.isInteger(i)||i<0||i>5)throw Error('Выберите профиль');store.owners[i]=null;store.seen[i]=0}
  else act(store.game,'host',a,p);
  store.seq++;
}
