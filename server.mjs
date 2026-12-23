import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {randomBytes,randomInt} from 'node:crypto';
import {makeRoom,snapshot,participant,manage} from './public/authority.js';
const root=path.dirname(fileURLToPath(import.meta.url)),site=path.join(root,'public'),data=path.join(root,'.rooms');
fs.mkdirSync(data,{recursive:true});
const rooms=new Map();
const types={html:'text/html',js:'text/javascript',mjs:'text/javascript',css:'text/css',json:'application/json',svg:'image/svg+xml',webp:'image/webp',jpg:'image/jpeg',png:'image/png',wav:'audio/wav'};
const port=Number(process.env.PORT||8277);
const interfaces=Object.entries(os.networkInterfaces()).filter(([name])=>!/tun_|vpn|virtual|hyper-v|vmware|docker/i.test(name)).flatMap(([,items])=>items);
const lan=interfaces.find(x=>x.family==='IPv4'&&!x.internal&&/^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(x.address))?.address;
function persist(code,item){const f=path.join(data,code+'.json');fs.writeFileSync(f+'.tmp',JSON.stringify(item));fs.renameSync(f+'.tmp',f)}
http.createServer(async(req,res)=>{
  try{
    const url=new URL(req.url,'http://localhost'), api=url.pathname.startsWith('/api/');
    res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
    function json(v){res.setHeader('Content-Type','application/json; charset=utf-8');res.end(JSON.stringify(v))}
    if(!api){
      const f=path.resolve(site,'.'+decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname));
      if(!f.startsWith(site+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile()){res.writeHead(404).end();return}
      res.setHeader('Content-Type',(types[path.extname(f).slice(1)]||'application/octet-stream'));fs.createReadStream(f).pipe(res);return;
    }
    if(url.pathname==='/api/info'){json({local:true,lan});return}
    if(req.method!=='POST'||req.headers.origin&&new URL(req.headers.origin).host!==req.headers.host)throw Error('Запрос отклонён');
    let body='';for await(const chunk of req){body+=chunk;if(body.length>32000)throw Error('Слишком много данных')}
    const p=JSON.parse(body);
    if(url.pathname==='/api/create'){
      let code;do{code=String(randomInt(100000,1000000))}while(fs.existsSync(path.join(data,code+'.json')));
      const key=randomBytes(24).toString('hex'),item={key,store:makeRoom(p.settings)};
      persist(code,item);rooms.set(code,item);json({code,key});return;
    }
    const code=p.code;
    if(!/^\d{6}$/.test(code)||!fs.existsSync(path.join(data,code+'.json')))throw Error('Комната не найдена');
    const item=rooms.get(code)||JSON.parse(fs.readFileSync(path.join(data,code+'.json')));rooms.set(code,item);
    const host=p.key===item.key;
    if(p.command){if(!host)throw Error('Управление доступно на ноутбуке ведущей');
      if(p.seq!==item.store.seq&&p.actionId===item.lastHost){json(snapshot(item.store,'',true));return}
      manage(item.store,p.command,p.payload);item.lastHost=p.actionId;persist(code,item)
    }else if(!host){participant(item.store,p.id,p.msg||{type:'ping'});if(p.msg&&p.msg.type!=='ping')persist(code,item)}
    json(snapshot(item.store,p.id,host));
  }catch(e){res.writeHead(400,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify({error:e.message}))}
}).listen(port,'0.0.0.0',()=>console.log('http://localhost:'+port+(lan?' · http://'+lan+':'+port:'')));
