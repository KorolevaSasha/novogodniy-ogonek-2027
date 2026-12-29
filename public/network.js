import {makeRoom,manage,participant,snapshot} from './authority.js';
import {roomRelay} from './relay.js';
export const read=(k,f=null)=>{try{return JSON.parse(localStorage.getItem('og27:'+k))??f}catch{return f}};
export const save=(k,v)=>localStorage.setItem('og27:'+k,JSON.stringify(v));
const uid=()=>Array.from(crypto.getRandomValues(new Uint8Array(18)),b=>b.toString(16).padStart(2,'0')).join('');
export const params=new URLSearchParams(location.search), code=params.get('room')||'';
export const demo=params.has('demo'),host=demo||params.has('host')&&!!read('key:'+code);
let info=null;
if(!location.hostname.endsWith('.github.io')){
  try{const r=await fetch('./api/info',{cache:'no-store'});if(r.ok)info=await r.json()}catch{}
}
async function api(path,body){const r=await fetch('./api/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store'});const d=await r.json();if(!r.ok)throw Error(d.error||'Нет связи');return d}
export async function create(settings,demoMode=false){
  if(demoMode){save('demo',makeRoom(settings,true));location.href='?demo';return}
  let c,key;
  if(info?.local){({code:c,key}=await api('create',{settings}))}else{
    c=String(100000+crypto.getRandomValues(new Uint32Array(1))[0]%900000);key=uid();save('room:'+c,makeRoom(settings));
  }
  save('key:'+c,key);save('last',c);location.href='?room='+c+'&host';
}
let invite=location.hash.slice(1)||read('invite:'+code,'');
export function joinURL(){const u=new URL(location.pathname,location.origin);if(info?.lan&&['localhost','127.0.0.1'].includes(u.hostname))u.hostname=info.lan;u.searchParams.set('room',code);if(invite)u.hash=invite;return u.href}
export function connect(update,status,notice){
  let state,store,relay,peer,link,lastContact=0,pending=read('pending:'+code),dirty=true;
  const id=read('id:'+code)||uid();save('id:'+code,id);
  const clients=new Map();const key=read('key:'+code);
  const accept=s=>{state=s;update(s)};
  const msgSeq=()=>{const n=read('seq:'+code,0)+1;save('seq:'+code,n);return n};
  const saveStore=()=>save(demo?'demo':'room:'+code,store);
  const localBody=()=>({code,id,...host&&{key}});
  const report=()=>{if(host)accept({...snapshot(store,'',true),invite});for(const [ch,c] of clients){if(Date.now()-c.time>22000){clients.delete(ch);continue}if(ch.open)ch.send({type:'state',s:snapshot(store,c.id),ack:store.last[c.id]||0})}};
  function acceptGuest(ch,m){
    if(!m||typeof m.id!=='string'||clients.has(ch)&&clients.get(ch).id!==m.id)return;
    try{participant(store,m.id,m.msg||{type:'ping'});clients.set(ch,{id:m.id,time:Date.now()});if(m.msg&&m.msg.type!=='ping'){saveStore();report()}else ch.send({type:'state',s:snapshot(store,m.id),ack:store.last[m.id]||0})}
    catch(e){ch.send({type:'error',message:e.message,n:m.msg?.n})}
  }
  const forget=()=>{pending=null;save('pending:'+code,null)};
  function receive(m){lastContact=Date.now();status('В комнате');if(m.type==='state'){if(pending&&m.ack>=pending.n)forget();accept(m.s)}else if(m.type==='error'){if(pending?.n===m.n)forget();notice(m.message)}}
  const send=()=>{const packet={id,msg:pending||{type:'ping'}};if(link?.open)link.send(packet);if(relay?.open)relay.send(packet);else relay?.discover?.()};
  async function poll(){
    if(!dirty)return;dirty=false;
    try{const msg=pending,s=await api('room',{...localBody(),msg});if(msg&&pending===msg)forget();accept(s);status('В комнате')}
    catch(e){if(e.message==='Failed to fetch')status('Восстанавливаем связь…');else{if(pending)forget();notice(e.message)}}finally{dirty=true}
  }
  if(demo){
    store=read('demo')||makeRoom({},true);store.owners=store.owners.map((_,i)=>'demo'+i);report();status('Репетиция');
  }else if(info?.local){poll();setInterval(poll,650)}
  else{
    if(host){store=read('room:'+code);if(!store)throw Error('Сохранение комнаты отсутствует в этом браузере');report()}
    if(invite)save('invite:'+code,invite);
    function setupPeer(){
      peer=host?new Peer('ogonek27-'+code):new Peer();
      peer.on('connection',ch=>{if(!host){ch.close();return}ch.on('data',m=>acceptGuest(ch,m));ch.on('close',()=>clients.delete(ch))});
      peer.on('error',e=>{if(host&&e.type==='unavailable-id')notice('Этот код уже открыт. Закройте другую вкладку ведущей или создайте новую комнату.');if(!host&&!link?.open)link=null});
      peer.on('open',()=>{if(host)status('Комната открыта');tick()})
    }
    function tick(){
      if(host){report();return}if(peer?.open&&!link){const c=peer.connect('ogonek27-'+code,{reliable:true});link=c;c.on('data',receive);c.on('open',send);c.on('close',()=>{if(link===c)link=null});c.on('error',()=>{if(link===c)link=null});setTimeout(()=>{if(link===c&&!c.open){link=null;c.close()}},6500)}
      send();if(Date.now()-lastContact>9500)status('Подключаемся к комнате…');
    }
    setupPeer();async function setupRelay(){try{relay=await roomRelay({room:code,host,storeKey:'og27:relay:'+code,invite,onInvite:k=>{invite=k;if(host)report();else save('invite:'+code,k)},onPacket:host?acceptGuest:(_,m)=>receive(m),onIdle:ch=>clients.delete(ch),onListening:()=>{if(host)status('Комната открыта');else send()}})}catch{}}
    setupRelay();setInterval(()=>{if(peer.destroyed)setupPeer();else if(peer.disconnected){try{peer.reconnect()}catch{}}tick()},1800);
  }
  async function dispatch(a,p={}){
    if(host){
      if(demo||!info?.local){manage(store,a,p);
        if(demo&&['start','next','skip','resetQuestion'].includes(a)&&store.game.screen==='game'){const s=snapshot(store,'',true);if(s.phase==='ask'&&!s.paused&&s.token!==state?.token){try{manage(store,'demoFill',{mode:'bots',token:s.token})}catch{}}}
        saveStore();report()
      }else accept(await api('room',{...localBody(),command:a,payload:p,actionId:uid(),seq:state.seq}));
    }else{
      pending=a==='join'?{type:'join',player:p.player,name:p.name,n:msgSeq()}:{type:'answer',payload:p,n:msgSeq()};save('pending:'+code,pending);
      if(info?.local)await poll();else send();
    }
  }
  return dispatch;
}
