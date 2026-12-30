import {makeRoom,manage,participant,snapshot} from './authority.js';
import {roomRelay} from './relay.js';
export const read=(k,f=null)=>{try{return JSON.parse(localStorage.getItem('og27:'+k))??f}catch{return f}};
export const save=(k,v)=>localStorage.setItem('og27:'+k,JSON.stringify(v));
const uid=()=>Array.from(crypto.getRandomValues(new Uint8Array(18)),b=>b.toString(16).padStart(2,'0')).join('');
export const params=new URLSearchParams(location.search), code=params.get('room')||'';
export const demo=params.has('demo'),host=demo||params.has('host')&&!!read('key:'+code);
const cloudOrigin='https://ogonek-2027-rooms.courteousalto4.chatgpt.site';
const published=location.hostname.endsWith('.github.io');
let info=null,cloud=false;
if(!published){
  try{const r=await fetch('./api/info',{cache:'no-store'});if(r.ok)info=await r.json()}catch{}
}
async function api(path,body,useCloud=cloud){
  const base=useCloud?cloudOrigin+'/api/':'./api/';
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),10000);
  try{
    const r=await fetch(base+path,{method:'POST',headers:{'Content-Type':useCloud?'text/plain;charset=UTF-8':'application/json'},body:JSON.stringify(body),cache:'no-store',signal:controller.signal});
    const d=await r.json();
    if(!r.ok){const error=Error(d.error||'Нет связи');error.status=r.status;throw error}
    return d;
  }catch(error){if(!error.status)throw Error('Не удалось связаться с сервером игры. Проверьте интернет или воспользуйтесь резервным запуском по Wi-Fi.');throw error}finally{clearTimeout(timeout)}
}
if(published&&code&&!demo&&code.length===6){
  cloud=params.has('cloud')||host&&read('cloud:'+code,false);
  if(!host&&!cloud){
    try{
      const response=await fetch(cloudOrigin+'/api/info?room='+encodeURIComponent(code),{cache:'no-store',signal:AbortSignal.timeout(6000)});
      cloud=response.status!==404;
    }catch{cloud=true}
  }
}
export async function create(settings,demoMode=false){
  if(demoMode){save('demo',makeRoom(settings,true));location.href='?demo';return}
  let c,key,online=false;
  if(info?.local){({code:c,key}=await api('create',{settings},false))}else if(published){
    try{({code:c,key}=await api('create',{settings},true));online=true;save('cloud:'+c,true)}
    catch(error){if(error.status&&error.status<500&&error.status!==403&&error.status!==429)throw error}
  }
  if(!c){
    // Seven digits distinguish internet fallback rooms from cloud rooms, including manual joins.
    c=String(1000000+crypto.getRandomValues(new Uint32Array(1))[0]%9000000);key=uid();save('room:'+c,makeRoom(settings));
  }
  save('key:'+c,key);save('last',c);location.href='?room='+c+'&host'+(online?'&cloud=1':'');
}
let invite=location.hash.slice(1)||read('invite:'+code,'');
export function joinURL(){const u=new URL(location.pathname,location.origin);if(info?.lan&&['localhost','127.0.0.1'].includes(u.hostname))u.hostname=info.lan;u.searchParams.set('room',code);if(cloud)u.searchParams.set('cloud','1');if(invite&&!cloud)u.hash=invite;return u.href}
export function connect(update,status,notice){
  let state,store,relay,peer,link,lastContact=0,lastDirectContact=0,peerContact=0,peerStarted=0,relayReset=Date.now(),pending=read('pending:'+code),dirty=true,transportStarted=false;
  const id=read('id:'+code)||uid();save('id:'+code,id);
  const clients=new Map();const key=read('key:'+code);
  const accept=s=>{if(state&&s.seq<state.seq)return;state=s;update(s)};
  const msgSeq=()=>{const n=read('seq:'+code,0)+1;save('seq:'+code,n);return n};
  const saveStore=()=>save(demo?'demo':'room:'+code,store);
  const localBody=()=>({code,id,...host&&{key}});
  const report=(broadcast=true)=>{if(host)accept({...snapshot(store,'',true),invite});for(const [ch,c] of clients){if(Date.now()-c.time>22000){clients.delete(ch);continue}if(broadcast&&ch.open)ch.send({type:'state',s:snapshot(store,c.id),ack:store.last[c.id]||0})}};
  async function acceptGuest(ch,m){
    if(!m||typeof m.id!=='string'||!/^[-a-f0-9]{32,40}$/i.test(m.id)||clients.has(ch)&&clients.get(ch).id!==m.id)return;
    if(cloud){
      const client=clients.get(ch)||{id:m.id,time:Date.now(),busy:false};
      if(client.busy)return;
      client.busy=true;client.time=Date.now();clients.set(ch,client);
      try{
        const msg=m.msg||{type:'ping'};
        const s=await api('room',{code,id:m.id,msg},true);
        if(ch.open)ch.send({type:'state',s,ack:msg.n||0});
      }catch(e){if(e.status===400&&ch.open)ch.send({type:'error',message:e.message,n:m.msg?.n})}
      finally{client.busy=false}
      return;
    }
    try{const changed=participant(store,m.id,m.msg||{type:'ping'});clients.set(ch,{id:m.id,time:Date.now()});if(changed){saveStore();report()}else ch.send({type:'state',s:snapshot(store,m.id),ack:store.last[m.id]||0})}
    catch(e){ch.send({type:'error',message:e.message,n:m.msg?.n})}
  }
  const forget=()=>{pending=null;save('pending:'+code,null)};
  function receive(m){lastContact=Date.now();status('В комнате');if(m.type==='state'){if(pending&&m.ack>=pending.n)forget();accept(m.s)}else if(m.type==='error'){if(pending?.n===m.n)forget();notice(m.message)}}
  const send=()=>{if(cloud&&Date.now()-lastDirectContact<4000)return;const packet={id,msg:pending||{type:'ping'}};if(link?.open)link.send(packet);if(relay?.open)relay.send(packet);else relay?.discover?.()};
  async function poll(){
    if(!dirty)return;dirty=false;
    const msg=pending;
    try{const s=await api('room',{...localBody(),msg});lastDirectContact=lastContact=Date.now();if(msg&&pending===msg)forget();accept(s);status('В комнате')}
    catch(e){
      if(!e.status||e.status>=500||e.status===403||e.status===429){
        if(cloud&&!host){startTransport();send()}
        if(Date.now()-lastContact>6000)status('Восстанавливаем связь…');
      }else if(e.status===400){if(msg&&pending===msg){forget();notice(e.message)}else if(!msg)notice(e.message)}else if(e.status===404){if(Date.now()-lastContact>6000)status('Комната не найдена')}
    }finally{dirty=true}
  }
  if(demo){
    store=read('demo')||makeRoom({},true);store.owners=store.owners.map((_,i)=>'demo'+i);report();status('Репетиция');
  }else if(info?.local||cloud){
    poll();setInterval(poll,cloud?900:650);window.addEventListener('online',poll);window.addEventListener('pageshow',poll);document.addEventListener('visibilitychange',()=>{if(!document.hidden)poll()});
    if(cloud&&host)startTransport();
    else if(cloud)setTimeout(()=>{if(!lastDirectContact)startTransport()},3500);
  }
  else{
    if(host){store=read('room:'+code);if(!store)throw Error('Сохранение комнаты отсутствует в этом браузере');report()}
    if(invite)save('invite:'+code,invite);
    startTransport();
  }
  function startTransport(){
    if(transportStarted)return;
    transportStarted=true;
    function closeLink(){
      const old=link;link=null;peerContact=0;try{old?.close()}catch{}
    }
    function setupPeer(){
      if(typeof Peer==='undefined')return;
      peerStarted=Date.now();
      closeLink();try{peer?.destroy()}catch{}
      let current;
      try{current=host?new Peer('ogonek27-'+code):new Peer()}catch{return}
      peer=current;
      current.on('connection',ch=>{if(!host||current!==peer){ch.close();return}ch.on('data',m=>acceptGuest(ch,m));ch.on('close',()=>clients.delete(ch));ch.on('error',()=>clients.delete(ch))});
      current.on('error',e=>{if(current!==peer)return;if(host&&!cloud&&e.type==='unavailable-id')notice('Этот код уже открыт. Закройте другую вкладку ведущей.');if(!host&&!link?.open)closeLink()});
      current.on('open',()=>{if(current!==peer)return;if(host&&!cloud)status('Комната открыта');tick()})
    }
    function tick(){
      const now=Date.now();
      if(peer?.destroyed||peer&&!peer.open&&now-peerStarted>12000)setupPeer();
      else if(peer?.disconnected){try{peer.reconnect()}catch{}}
      if(host){if(cloud){for(const [ch,c] of clients)if(now-c.time>45000)clients.delete(ch)}else{report(false);if(!peer?.open&&!relay?.ready)status('Открываем комнату…')}return}
      if(link?.open&&now-peerContact>9000)closeLink();
      if(peer?.open&&!link){
        try{
          const c=peer.connect('ogonek27-'+code,{reliable:true});link=c;
          c.on('data',m=>{if(link!==c)return;peerContact=Date.now();receive(m)});
          c.on('open',()=>{if(link!==c){c.close();return}peerContact=Date.now();send()});
          c.on('close',()=>{if(link===c)closeLink()});c.on('error',()=>{if(link===c)closeLink()});
          setTimeout(()=>{if(link===c&&!c.open)closeLink()},5000);
        }catch{closeLink()}
      }
      send();
      if(navigator.onLine&&relay&&now-lastContact>12000&&now-relayReset>12000){relayReset=now;relay.reconnect(true)}
      if(now-lastContact>6000)status(state?'Восстанавливаем связь…':'Подключаемся к комнате…');
    }
    async function setupRelay(){
      if(typeof mqtt==='undefined')return;
      try{relay=await roomRelay({room:code,host,storeKey:'og27:relay:'+code+(host?'':':guest'),invite,onInvite:k=>{invite=k;if(host&&!cloud)report();else save('invite:'+code,k)},onPacket:host?acceptGuest:(_,m)=>receive(m),onIdle:ch=>clients.delete(ch),onListening:()=>{if(host&&!cloud)status('Комната открыта');else if(!host)send()}})}catch{}
    }
    setupRelay();setupPeer();
    setInterval(tick,1200);
    function wake(){relay?.reconnect?.();if(!host&&link&&Date.now()-peerContact>6000)closeLink();tick()}
    window.addEventListener('online',wake);
    window.addEventListener('pageshow',wake);
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)wake()});
  }
  async function dispatch(a,p={}){
    if(host){
      if(demo||!info?.local&&!cloud){manage(store,a,p);
        if(demo&&['start','next','skip','resetQuestion'].includes(a)&&store.game.screen==='game'){const s=snapshot(store,'',true);if(s.phase==='ask'&&!s.paused&&s.token!==state?.token){try{manage(store,'demoFill',{mode:'bots',token:s.token})}catch{}}}
        saveStore();report()
      }else{const body={...localBody(),command:a,payload:p,actionId:uid(),seq:state?.seq};try{accept(await api('room',body))}catch(e){if(e.status&&e.status<500)throw e;accept(await api('room',body))}}
    }else{
      pending=a==='join'?{type:'join',player:p.player,n:msgSeq()}:{type:'answer',payload:p,n:msgSeq()};save('pending:'+code,pending);
      if(info?.local||cloud){if(cloud&&transportStarted)send();await poll()}else send();
    }
  }
  return dispatch;
}
