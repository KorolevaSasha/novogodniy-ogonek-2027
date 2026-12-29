import test from 'node:test';
import assert from 'node:assert/strict';
import {act, fresh, view} from '../public/engine.js';
import {content} from '../public/content.js';
import {makeRoom, manage, participant, snapshot} from '../public/authority.js';

test('Полный вечер, раскрытие и максимумы каждого конкурса',()=>{
  const r=fresh({},true), host=(a,p)=>act(r,'host',a,p);
  for(const [game,count] of [[0,15],[1,29],[3,16]]){
    host('start',{game});
    let questions=0, breaks=0;
    while(r.screen==='game'){
      const v=view(r,'host');
      if(v.phase==='ask'){
        questions++;
        assert.equal(v.deadline,0);
        assert.equal(v.answers,null);
        assert.equal(v.question.correct,undefined);
        for(let id=0;id<6;id++){
          if(game===3&&!r.captains.includes(id))continue;
          const value=game===3?(v.index<10?content.history[v.index].correct:[0,5,1,2,3,4][v.index-10]):game===1&&v.index>=23?[' ХВОЯ ','Ёлка','снег']:0;
          act(r,id,'answer',{token:r.token,value});
          assert.deepEqual(view(r,id).mine,value);
          assert.equal(view(r,null).answers,null);
        }
        host('reveal',{token:v.token});
        assert.throws(()=>host('reveal',{token:v.token}));
      }else{
        if(v.phase==='round')breaks++;
        if(game===0&&v.phase==='result'){assert.deepEqual(v.points,[6,0,0,0,0,0]);assert.equal(v.answers,null)}
        if(game===0&&v.phase==='detail')assert.deepEqual(v.answers,[0,0,0,0,0,0]);
        host('next',{token:r.token});
      }
    }
    assert.equal(questions,count);
    assert.equal(breaks,game===1?3:game===3?1:0);
  }
  host('start',{game:2});
  for(let song=0;song<56;song++){
    host('selectSong',{song});host('musicPhase',{phase:'sing'});host('musicPhase',{phase:'check'});
    const token=r.token;host('award',{points:100,token});assert.throws(()=>host('award',{points:100,token}));
  }
  host('undoSong');assert.equal(r.music.turn,1);host('selectSong',{song:55});host('musicPhase',{phase:'check'});host('award',{points:100});
  assert.deepEqual(view(r,'host').tables,{family:Array(3).fill([12,11,18]),music:[1900,1900,1800],history:[16,16]});
  host('finish');host('final');assert.equal(r.screen,'final');
});

test('Правила, ответы без таймера, пауза, ручная поправка и сброс',()=>{
  const r=fresh(), host=(a,p)=>act(r,'host',a,p);
  host('start',{game:1});
  while(view(r,'host').index<23)host('skip');
  assert.equal(view(r,'host').phase,'intro');
  assert.equal(view(r,'host').deadline,0);
  host('next');
  const submit=(id,value)=>act(r,id,'answer',{token:r.token,value,submitted:true});
  submit(0,['  ТЁплый   дом','Цветы','ЦВЕТЫ']);
  r.games[1].log[23].deadline=Date.now()-1;
  submit(1,['цветы',' теплый дом ','']);
  assert.equal(view(r,0).answered[0],true);
  assert.equal(view(r,1).answered[1],true);
  assert.throws(()=>host('extend',{seconds:15}));
  host('pause');assert.throws(()=>submit(0,['Дождь','','']));host('resume');
  assert.equal(view(r,0).deadline,0);
  host('menu');host('start',{game:1});assert.equal(view(r,0).deadline,0);
  host('reveal');assert.deepEqual(view(r,0).points,[2,0,0]);
  host('correct',{team:0,value:3});assert.equal(view(r,0).tables.family[0][2],3);
  host('resetQuestion');assert.deepEqual(view(r,0).tables.family[0],[0,0,0]);
  host('resetGame',{game:1});assert.equal(view(r,0).status[1],'new');
  host('resetAll');assert.equal(r.screen,'lobby');
});

test('Шесть профилей, независимый ноутбук, повторная отправка и смена капитанов',()=>{
  const s=makeRoom({names:['А','Б','В','Г','Д','Е'],captains:[2,5]});
  const ids=Array.from({length:6},(_,i)=>String(i+1).repeat(32));
  for(let i=0;i<6;i++)participant(s,ids[i],{type:'join',n:1,player:i,name:'АБВГДЕ'[i]});
  assert.deepEqual(snapshot(s,ids[0]).pairs,['А и Б','В и Г','Д и Е']);
  assert.deepEqual(snapshot(s,ids[0]).online,Array(6).fill(true));
  assert.throws(()=>participant(s,'a'.repeat(32),{type:'join',n:1,player:0}));
  manage(s,'start',{game:3});const payload={token:s.game.token,value:1};
  assert.equal(snapshot(s,ids[2]).deadline,0);
  // A room saved before the update may still contain an expired timer.
  s.game.games[3].log[0].deadline=Date.now()-1;
  assert.equal(snapshot(s,ids[2]).deadline,0);
  assert.throws(()=>participant(s,ids[0],{type:'answer',n:2,payload}));
  for(const id of [2,5])participant(s,ids[id],{type:'answer',n:2,payload});
  participant(s,ids[2],{type:'answer',n:2,payload:{...payload,value:0}});
  assert.equal(snapshot(s,ids[2]).mine,1);assert.equal(snapshot(s,ids[0]).mine,null);
  assert.throws(()=>act(s.game,2,'reveal'));
  manage(s,'release',{player:2});
  assert.equal(snapshot(s,ids[2]).me,null);
  participant(s,'a'.repeat(32),{type:'join',n:1,player:2,name:'Ж'});
  assert.equal(snapshot(s,'a'.repeat(32)).me,2);
});

test('Три голоса, уникальность и собственные имена',()=>{
 const r=fresh();act(r,'host','start',{game:0});
 assert.deepEqual(r.names,['Саша','Паша','Елена','Юрий','Валентина','Олег']);
 assert.throws(()=>act(r,0,'answer',{token:r.token,value:[0,1,2,3]}));
 assert.throws(()=>act(r,0,'answer',{token:r.token,value:[0,0]}));
 act(r,0,'answer',{token:r.token,value:[0,1,2]});
 act(r,1,'answer',{token:r.token,value:[1,3]});
 act(r,'host','reveal');assert.deepEqual(view(r,'host').points,[1,2,1,1,0,0]);
});
