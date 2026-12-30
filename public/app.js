import {catalog,fresh,view,defaultNames,normalizeAssociation,matchingAssociations} from './engine.js';
import {read,save,params,code,host,demo,create,joinURL,connect} from './network.js';
import {musicBoard,musicSettings,stopMusic,exportMusic,importMusic,songs} from './music.js';
import {songById} from './song-bank.js';
const $=q=>document.querySelector(q),app=$('#app');
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const btn=(a,t,attrs='',cls='secondary')=>'<button type="button" class="'+cls+'" data-act="'+a+'" '+attrs+'>'+esc(t)+'</button>';
const primary=(a,t,attrs='')=>btn(a,t,attrs,'primary');
const head=(k,h)=>'<p class="eyebrow">'+esc(k)+'</p><h1>'+esc(h)+'</h1>';
const teams=['Девушки','Мужчины'],rounds=['Я тебя знаю','На одной волне','Семейная телепатия'];
let s,dispatch,panel='',signature='',lastScene='',busy=false,settingsTab='',draft=[],draftKey='',assocPending=false,noticeTimer,clockId;
function notice(t){$('#notice').textContent=t;clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>$('#notice').textContent='',5800)}
const status=t=>{$('#status').textContent=!host&&s?.me!=null?s.names[s.me]+' · '+t:t};
const home=!code&&!demo;
const selectedVotes=v=>Array.isArray(v)?v:v==null?[]:[v];
const storedPreferences=read('preferences',{});
if(storedPreferences.nameVersion!==2){save('preferences',{...storedPreferences,names:[...defaultNames],pairs:['','',''],captains:[0,1],nameVersion:2});}
function welcome(){return '<section class="hero"><div>'+head('Семейный праздничный эфир','Новогодний огонёк')+'<p class="year">2027</p><div class="hero-actions">'+primary('create','Начать игру')+btn('continue','Продолжить игру',read('last')?'':'disabled')+btn('goSettings','Настройки')+'</div><div class="subactions">'+btn('manual','Войти по коду')+btn('demo','Репетиция')+'</div></div></section>'}
function qr(){const url=joinURL(),q=qrcode(0,'M');q.addData(url);q.make();return '<div class="invite"><img class="qr" src="'+q.createDataURL(6,24)+'" alt="QR-код для входа в комнату"><p>Код комнаты <strong>'+esc(code)+'</strong></p><a href="'+esc(url)+'" target="_blank" rel="noopener">Ссылка для телефона</a></div>'}
function lobby(){return head(demo?'Репетиция':'Подключение','Собираемся за столом')+'<div class="lobby">'+(demo?'<div class="panel"><h2>Пробный эфир</h2><p>Пять виртуальных участников играют вместе с Сашей. Ответы можно менять на пульте репетиции.</p></div>':qr())+'<div class="panel"><p class="count">В комнате '+s.online.filter(Boolean).length+' / 6</p>'+s.names.map((n,i)=>'<div class="profile"><b>'+esc(n)+'</b><span>'+ (s.online[i]?'На связи':s.occupied[i]?'Переподключение':'Ожидаем')+'</span></div>').join('')+'</div></div><div class="toolbar">'+primary('menu','Начать эфир')+btn('goSettings','Настройки')+'</div>'}
function menu(){return head('Программа вечера','Выберите конкурс')+'<div class="cards">'+catalog.map((n,i)=>'<button data-act="start" data-game="'+i+'" class="game-card"><img src="assets/menu-'+i+'.webp" alt=""><span>'+esc(n)+'</span>'+(i===3?'<small>Что было раньше? · Угадай, какой ты диван</small>':'')+'<small>'+({new:'Не начат',active:'В процессе',done:'Завершён'}[s.status[i]])+'</small></button>').join('')+'</div><div class="toolbar">'+btn('goSettings','Настройки')+(s.status.every(v=>v==='done')?primary('final','Завершить вечер'):'')+'</div>'}
function scores(){const vals=s.game===1?s.tables.family.map(r=>r.reduce((a,b)=>a+b,0)):s.game===2?s.tables.music:s.tables.history;
return '<div class="grid results">'+vals.map((v,i)=>'<article class="panel score"><p>'+esc(s.game===3?teams[i]:s.game===2?s.musicTeams[i].name:s.pairs[i])+'</p><strong>'+v+(s.game===1?' / 41':'')+'</strong><p>'+ (1+vals.filter(x=>x>v).length)+' место</p>'+(s.game===1?'<small>'+s.tables.family[i].map((x,j)=>esc(rounds[j])+' · '+x).join('<br>')+'</small>':'')+'</article>').join('')+'</div>'}
function done(){let title='Конкурс завершён';if(s.game===1)title='Самая синхронная пара вечера';if(s.game===3){const [a,b]=s.tables.history;title=a===b?'Победила дружба!':'Сегодня побеждают '+(a>b?'девушки!':'мужчины!')}
return head(catalog[s.game],title)+(s.game?scores():'<p>Все голоса раскрыты. Спасибо за признания!</p>')+(host?primary('menu','Вернуться в меню'):'')}
function options(){const q=s.question,chosen=selectedVotes(s.mine);return (s.game===0?'<p>Выберите до трёх участников · '+chosen.length+'/3</p>':'')+ '<div class="options">'+q.options.map((o,i)=>btn('answer',o,'data-value="'+i+'" aria-pressed="'+(chosen.includes(i))+'"',chosen.includes(i)?'primary':'secondary')).join('')+'</div>'}
function historical(){
 if(s.index>=10){
  const index=s.index-10,base='assets/sofas/',image='<img src="'+base+index+'.webp" alt="Диван для угадывания">';
  if(s.question.correct===undefined)return '<figure class="sofa">'+image+'</figure>';
  const name=esc(s.question.options[s.question.correct]),answerImage=base+'answer-'+index+'.png';
  return '<figure class="sofa sofa-reveal"><figcaption>Диван «'+name+'»</figcaption><div class="sofa-reveal-images">'+image+'<a href="'+answerImage+'" target="_blank" rel="noopener" aria-label="Увеличить карточку товара"><img src="'+answerImage+'" alt="Карточка товара на сайте: диван '+name+'"></a></div></figure>';
 }
 return '<div class="compare">'+s.question.options.map((o,i)=>'<figure class="'+(s.question.correct===i?'winner':'')+'"><img src="assets/history/'+(s.index+1)+'-'+i+'.webp" alt=""><figcaption><small>'+['А','Б'][i]+'</small> '+esc(o)+(s.question.dates?'<b>'+esc(s.question.dates[i])+'</b>':'')+'</figcaption></figure>').join('')+'</div>';
}
function results(){const q=s.question,ans=s.answers||[];
if(s.game===0){const max=Math.max(...s.points),win=s.points.indexOf(6);return (win>=0?'<h2 class="unanimous">ЕДИНОГЛАСНО! <small>Даже '+(win%2?'сам признался':'сама призналась')+'!</small></h2>':'')+'<div class="votes">'+s.names.map((n,i)=>'<div class="vote '+(max>0&&s.points[i]===max?'winner':'')+'"><span>'+esc(n)+'</span><i style="width:'+100*(s.points[i]||0)/6+'%"></i><b>'+(s.points[i]||0)+'</b></div>').join('')+'</div>'+(s.phase==='detail'?'<div class="ballots">'+ans.map((a,i)=>'<span>'+esc(s.names[i])+' → '+esc(selectedVotes(a).map(i=>s.names[i]).join(', ')||'Пропуск')+'</span>').join('')+'</div>':'')}
if(s.game===3)return '<p>'+esc(q.fact||'')+'</p><div class="ballots">'+s.captains.map((id,i)=>'<span>'+teams[i]+' · '+esc(q.options[ans[id]]||'Пропуск')+' · +'+s.points[i]+'</span>').join('')+'</div>';
const norm=normalizeAssociation;
return '<div class="grid results">'+s.pairs.map((n,i)=>'<div class="panel"><h3>'+esc(n)+' · +'+s.points[i]+'</h3>'+[2*i,2*i+1].map(id=>'<p><b>'+esc(s.names[id])+'</b><br>'+ (Array.isArray(ans[id])?ans[id].filter(Boolean).map(w=>'<span class="'+((ans[id^1]||[]).some(v=>norm(v)===norm(w))?'matched':'')+'">'+esc(w)+'</span>').join(' · '):esc(q.options[ans[id]]||'Пропуск'))+'</p>').join('')+(q.round===2?'<p class="association-matches">Совпадения: '+esc(matchingAssociations(ans[2*i],ans[2*i+1]).join(', ')||'нет')+'</p>':'')+'</div>').join('')+'</div>'}
function controls(){const normal=s.game!==2,ask=s.phase==='ask';return '<div class="toolbar">'+(normal?(ask?primary('reveal','Показать результаты'):primary('next',s.game===0&&s.phase==='result'?'Кто за кого?':'Далее')):'')+btn('pause','Пауза')+btn('menu','В меню')+'<details><summary>Управление</summary><div>'+ (normal?btn('back','Назад',s.index===0?'disabled':'')+btn('skip','Пропустить')+btn('resetQuestion','Сбросить вопрос'):'')+(s.deadline?btn('extend','Добавить 15 секунд'):'')+(normal&&s.game!==0&&s.phase==='result'?btn('adjust','Исправить баллы'):'')+(demo&&normal&&ask?btn('bots','Ответы игроков'):'')+btn('finish','Завершить конкурс')+'</div></details></div>'}
const rulesContent={
  0:{title:'Кто из нас?',sub:'15 вопросов · Все участвуют',items:[
    'На телевизоре появится вопрос. Каждый выбирает на своём телефоне от одного до трёх участников. Можно голосовать и за себя.',
    'Ответы можно менять до раскрытия. Ведущая ждёт, пока все проголосуют.',
    'Сначала увидим распределение голосов, затем — кто кого выбрал. Если все шестеро выбрали одного человека, загорается «Единогласно!».',
    'Баллы в этом конкурсе не начисляются. Играем для смеха и хорошего настроения.'
  ]},
  1:{title:'Счастливы вместе',sub:'Три раунда · Три семейные пары',items:[
    'Раунд «Я тебя знаю»: один супруг выбирает за себя, второй угадывает его выбор. Затем меняемся ролями.',
    'Раунд «На одной волне»: каждый выбирает на телефоне свой вариант. За совпавший ответ пара получает 1 балл.',
    'Раунд «Семейная телепатия»: каждый пишет три ассоциации. За каждое совпадение пара получает 1 балл.',
    'Все отвечают независимо, без таймера. Максимум за три раунда — 41 балл на пару.'
  ]},
  2:{title:'Допой, если сможешь',sub:'Музыкальное поле и видео-раунд',items:[
    'Сначала распределяем шесть участников на две или три команды и придумываем названия.',
    'Команды ходят по очереди: называют категорию и стоимость от 100 до 700 баллов из 49 песен.',
    'Ведущая включает фрагмент, останавливает песню и даёт 10 секунд, чтобы продолжить её вслух. После проверки начисляет стоимость карточки за правильный ответ.',
    'Во второй части каждой команде достаётся одно видео. Ведущая оценивает выступление от 0 до 1000 баллов.'
  ]},
  3:{title:'Девушки против мужчин',sub:'Две команды · Два конкурса',items:[
    'В первом конкурсе «Что было раньше?» сравним два события, предмета или даты и выберем более ранний вариант.',
    'Во втором конкурсе «Угадай, какой ты диван» увидим фотографии шести диванов и угадаем название модели.',
    'Команды обсуждают ответ вместе, а один капитан от каждой команды выбирает вариант со своего телефона. Время не ограничено.',
    'За правильный ответ — 1 балл. Всего 10 вопросов и 6 диванов, максимум 16 баллов на команду.'
  ]},
  wave:{title:'На одной волне',sub:'Раунд 2 · 11 вопросов',items:[
    'Каждый супруг отвечает за себя и выбирает один из двух вариантов на своём телефоне.',
    'Не подсказывайте друг другу. Ведущая открывает ответы, когда все готовы.',
    'За совпадение супругов — 1 балл. Максимум за раунд — 11 баллов на пару.'
  ]},
  telepathy:{title:'Семейная телепатия',sub:'Раунд 3 · 6 слов',items:[
    'На экране появится слово. Каждый супруг независимо запишет три первые ассоциации и нажмёт «Отправить».',
    'Дождитесь сообщения «Ответ принят ✓». Время не ограничено.',
    'За каждое одинаковое слово пара получает 1 балл. Порядок слов и регистр букв не имеют значения.',
    'За вопрос можно получить до 3 баллов, за весь раунд — до 18.'
  ]},
  sofa:{title:'Угадай, какой ты диван',sub:'Второй конкурс · 6 фотографий',items:[
    'На телевизоре появится фотография дивана. Обсудите, как называется его модель.',
    'Капитан каждой команды выбирает один из шести вариантов на телефоне.',
    'За правильный ответ — 1 балл. Время не ограничено. Баллы прибавляются к результатам «Что было раньше?».'
  ]},
  video:{title:'Видео-раунд',sub:'Музыкальный бонус',items:[
    'Каждая команда по очереди получает одну видеозапись. Ведущая открывает её на телевизоре.',
    'Участники поют вместе с видео. Ведущая оценивает выступление.',
    'За полностью правильное исполнение можно заработать 1000 баллов. За частично правильное — любую оценку от 0 до 1000.',
    'Эти баллы складываются с результатами музыкального поля.'
  ]}
};
function rulesScreen(key,action,label){
 const rules=rulesContent[key];
 return '<section class="panel contest-rules">'+head(rules.sub,rules.title)+'<ol>'+rules.items.map(item=>'<li>'+esc(item)+'</li>').join('')+'</ol>'+(host?primary(action,label,action==='start'?'data-game="'+s.game+'"':'')+btn('menu','В меню'):'<p class="muted">Ожидаем, когда ведущая начнёт.</p>')+'</section>';
}
function question(){if(s.paused)return head(catalog[s.game],'Пауза')+(host?primary('resume','Продолжить'):'<p>Эфир скоро продолжится.</p>');
if(s.game===2&&s.music.phase==='videoRules')return rulesScreen('video','beginVideos','Начать видео-раунд');
if(s.game===2)return '<div id="music"></div>'+(host?controls():'');
if(s.phase==='intro')return rulesScreen(s.game===3?'sofa':s.index===12?'wave':'telepathy','next','Начать раунд');
if(s.phase==='round')return head(s.game===3?'Что было раньше?':rounds[s.question.round],s.game===3?'Следующий конкурс — Угадай, какой ты диван':'Итоги раунда')+scores()+(host?controls():'');
const q=s.question,ask=s.phase==='ask',eligible=s.game!==3||s.captains.includes(s.me),assoc=s.game===1&&q.round===2;
let html=head((s.game===1?rounds[q.round]:s.game===3?(s.index<10?'Что было раньше?':'Угадай, какой ты диван'):catalog[s.game])+' · '+(s.game===1&&assoc?s.index-22:s.game===3&&s.index>=10?s.index-9:s.index+1)+' / '+(s.game===1&&assoc?6:s.game===3&&s.index>=10?6:[15,29,songs.length,10][s.game]),host?q.text:q.roleText||q.text);
if(s.game===3&&(host||!ask||s.index>=10))html+=historical();
if(ask){
if(s.deadline)html+='<p class="timer" data-deadline="'+s.deadline+'"></p>';
if(host){if(s.game===3&&s.index>=10)html+='<p class="sofa-options">'+q.options.map(esc).join(' · ')+'</p>';if(s.game===1&&!assoc)html+='<div class="options">'+q.options.map(o=>'<div class="panel">'+esc(o)+'</div>').join('')+'</div>';html+='<p class="count">Ответили '+(s.game===3?s.captains.filter(id=>s.answered[id]).length:s.answered.filter(Boolean).length)+' из '+(s.game===3?2:6)+'</p>';if(assoc)html+='<div class="team-voting">'+s.names.map((n,i)=>'<span>'+esc(n)+' · '+(s.answered[i]?'Ответ принят':'Ожидаем')+'</span>').join('')+'</div>';if(s.game===3)html+='<div class="team-voting">'+s.captains.map((id,i)=>'<span>'+teams[i]+' · '+esc(s.names[id])+' · '+(s.answered[id]?'Ответ принят':'Обсуждают')+'</span>').join('')+'</div>'}
else if(!eligible)html+='<p>Совещайтесь с командой. Отвечает '+esc(s.names[s.captains[s.me%2]])+'.</p><p>'+ (s.answered[s.captains[s.me%2]]?'Команда ответила':'Ожидаем ответ капитана')+'</p>';
else{if(s.game===3)html+='<p>Вы капитан команды «'+teams[s.me%2]+'». Обсудите вопрос и отправьте общий ответ.</p>';if(assoc){if(draftKey!==s.token){draftKey=s.token;draft=read('assoc:'+code+':'+s.token,Array.isArray(s.mine)?[...s.mine]:['','','']);assocPending=false}html+='<form id="assoc">'+draft.map((v,i)=>'<label>Ассоциация '+(i+1)+'<input maxlength="100" data-field="'+i+'" value="'+esc(v)+'"></label>').join('')+primary('submitAssoc','Отправить')+'</form><p id="assocStatus" role="status">'+associationStatus()+'</p>'}else{html+=options();html+='<p role="status">'+(s.answered[s.me]?'Ответ принят. Можно изменить до раскрытия.':'Выберите ответ.')+'</p>'}}
}else html+=results();
return '<section class="question">'+html+'</section>'+(host?controls():'')}
function player(){if(s.me===null)return head('Комната '+code,'Выберите своё имя')+'<div class="options">'+s.names.map((n,i)=>btn('join',n,'data-player="'+i+'" '+(s.occupied[i]?'disabled':''))).join('')+'</div>';
if(s.screen==='rules')return rulesScreen(s.game,'start','Начать конкурс');if(s.screen==='game')return question();if(s.screen==='done')return done();return head(s.names[s.me],s.screen==='lobby'?'Вы в комнате':'Ждём следующий конкурс')+'<p>Когда ведущая начнёт конкурс, вопрос появится здесь.</p>'}
function finale(){return '<section class="finale">'+head('Новогодний огонёк','С Новым 2027 годом!')+'<p>Пусть в новом году будет ещё больше поводов собираться вместе!</p>'+Array.from({length:36},(_,i)=>'<i style="--i:'+i+'"></i>').join('')+(host?btn('menu','В меню'):'')+'</section>'}
function render(){
 stopIfLeaving();clearInterval(clockId);document.body.classList.toggle('phone',!home&&!host);
 const scene=JSON.stringify([panel,home,s?.screen,s?.game,s?.index,s?.phase,s?.music?.phase,s?.paused]);
 const changed=scene!==lastScene;lastScene=scene;
 app.className=(panel?'settings':home?'home':s?.screen||'')+(changed?'':' scene-transition');
 if(changed){void app.offsetWidth;app.classList.add('scene-transition')}
 if(panel==='settings'){drawSettings();return}
 if(panel==='manual'){app.innerHTML=head('Подключение','Код комнаты')+'<form id="manual"><label>Код с экрана (6 или 7 цифр)<input name="code" inputmode="numeric" pattern="[0-9]{6,7}" maxlength="7" required autofocus></label><button class="primary">Подключиться</button></form>'+btn('close','Назад');return}
 if(panel==='adjust'||panel==='bots'||panel==='ledger'){aux();return}
 app.innerHTML=home?welcome():!s?head('Подключение','Ищем комнату…')+'<p>Проверьте, что у ведущей открыта эта комната.</p>'+btn('reconnect','Повторить подключение'):s.screen==='final'?finale():!host?player():s.screen==='lobby'?lobby():s.screen==='menu'?menu():s.screen==='done'?done():s.screen==='rules'?rulesScreen(s.game,'start','Начать конкурс'):question();
 if($('#music'))$('#music').append(musicBoard(s,host,run,render));
 const timer=$('[data-deadline]');if(timer){const draw=()=>{const left=Math.max(0,Math.ceil((s.deadline-Date.now())/1000));timer.textContent=left?left+' сек.':'Время вышло';app.querySelectorAll('[data-act=answer],#assoc input,[data-act=submitAssoc]').forEach(x=>x.disabled=!left)};draw();clockId=setInterval(draw,200)}
}
function stopIfLeaving(){if(panel||!s||s.game!==2||s.screen!=='game'||s.paused)stopMusic()}
function update(next){const sig=JSON.stringify(next);if(s&&next.seq<s.seq)return;s=next;if(signature===sig)return;signature=sig;if(!panel){if($('#assoc')&&s.phase==='ask'&&!s.paused&&draftKey===s.token){updateAssociationStatus();return}render()}}
async function run(a,p={}){await dispatch(a,{...p,token:s?.token})}
function aux(){
 if(panel==='ledger'){
  const rows=s.ledger.flatMap(row=>row.points.map((value,i)=>({...row,value,team:row.team??i})));
  app.innerHTML=head('Пульт ведущей','Корректировка баллов')+(rows.length?'<label>Сыгранное задание<select id="ledgerRow">'+rows.map((r,i)=>'<option value="'+i+'">'+esc(catalog[r.game]+' · '+(r.game===2?(songById(r.index)?.title||'Песня'):'Вопрос '+(r.index+1))+' · '+(r.game===3?teams[r.team]:r.game===2?s.musicTeams[r.team].name:s.pairs[r.team])+' · '+r.value)+'</option>').join('')+'</select></label><label>Новый балл<input type="number" min="0" id="ledgerValue" required></label>'+primary('saveLedger','Сохранить'):'<p>Пока нет сыгранных заданий.</p>')+btn('goSettings','Настройки');
  if(rows.length){const picker=$('#ledgerRow');picker.onchange=()=>{$('#ledgerValue').value=rows[picker.value].value};picker.onchange();picker.rowsData=rows}
  return
 }
 if(panel==='adjust'){app.innerHTML=head('Результаты вопроса','Исправить баллы')+s.points.map((v,i)=>'<label>'+esc((s.game===3?teams:s.pairs)[i])+'<input type="number" min="0" max="'+(s.game===1&&s.question.round===2?3:1)+'" value="'+v+'" data-team="'+i+'"></label>').join('')+primary('savePoints','Сохранить')+btn('close','Назад');return}
 app.innerHTML=head('Репетиция','Ответы игроков')+['random','unanimous','tie'].map((m,i)=>btn('fill',['Случайные ответы','Единогласно','Ничья'][i],'data-mode="'+m+'"')).join('')+'<label>Игрок<select id="bot">'+s.names.map((n,i)=>'<option value="'+i+'">'+esc(n)+'</option>').join('')+'</select></label>'+(s.question.options.length?'<label>Ответ<select id="botValue">'+s.question.options.map((v,i)=>'<option value="'+i+'">'+esc(v)+'</option>').join('')+'</select></label>':'<label>Три ассоциации через запятую<input id="botWords"></label>')+primary('botAnswer','Отправить ответ')+btn('close','Назад');
}
function settings(){return s||view(fresh(read('preferences',{})),'host')}
function drawSettings(){const r=settings();app.innerHTML=head('Пульт ведущей','Настройки')+'<div class="toolbar">'+btn('generalTab','Участники')+btn('musicTab','Музыка')+btn('close','Вернуться')+'</div><div id="config"></div>';
 app.insertAdjacentHTML('beforeend','<div class="toolbar">'+(s?btn('ledger','Корректировка баллов'):'')+'<a href="./credits.html" target="_blank" rel="noopener">Изображения и источники</a></div>');
 if(settingsTab==='music'){$('#config').append(musicSettings(()=>{}));return}
 $('#config').innerHTML='<div class="grid">'+r.pairs.map((n,i)=>'<div class="panel">'+[i*2,i*2+1].map(j=>'<label>Игрок '+(j+1)+'<input data-name="'+j+'" value="'+esc(r.names[j])+'" maxlength="40"></label>'+(s?.occupied[j]?btn('release','Освободить профиль','data-player="'+j+'"'):'')).join('')+'<label>Название пары<input data-pair="'+i+'" maxlength="60" placeholder="'+esc(n)+'" value="'+esc(r.pairOverrides[i])+'"></label></div>').join('')+'</div><div class="toolbar">'+teams.map((n,t)=>'<label>Капитан · '+n+'<select data-cap="'+t+'">'+r.names.map((v,i)=>i%2===t?'<option value="'+i+'" '+(r.captains[t]===i?'selected':'')+'>'+esc(v)+'</option>':'').join('')+'</select></label>').join('')+primary('saveSettings','Сохранить')+'</div><div class="toolbar">'+btn('export','Экспорт настроек')+btn('import','Импорт настроек')+'<input type="file" id="importfile" accept=".json" hidden>'+btn('demo','Репетиция')+btn('create','Новая комната')+'</div>'+(s?'<details><summary>Сброс результатов</summary>'+catalog.map((n,i)=>btn('resetGame',n,'data-game="'+i+'"')).join('')+btn('resetAll','Сбросить всю игру')+'</details>':'');
}
function pref(){return {names:[...app.querySelectorAll('[data-name]')].map(e=>e.value.trim()),pairs:[...app.querySelectorAll('[data-pair]')].map(e=>e.value.trim()),captains:[...app.querySelectorAll('[data-cap]')].map(e=>+e.value)}}
async function setPref(p){fresh(p);if(s)await run('settings',p);save('preferences',{...p,nameVersion:2})}
function associationStatus(){
 const accepted=s?.answered?.[s.me]&&Array.isArray(s.mine)&&JSON.stringify(s.mine)===JSON.stringify(draft);
 if(accepted){assocPending=false;return 'Ответ принят ✓'}
 return assocPending?'Отправляем ответ… Дождитесь подтверждения.':'Заполните ассоциации и нажмите «Отправить».';
}
function updateAssociationStatus(){const text=$('#assocStatus');if(text)text.textContent=associationStatus()}
function saveAssociationDraft(){save('assoc:'+code+':'+s.token,[...draft])}
async function submitAssociation(){
 const fields=[...app.querySelectorAll('#assoc [data-field]')];
 if(fields.length!==3)return;
 draft=fields.map(input=>input.value.trim());saveAssociationDraft();
 if(!draft.some(Boolean)){notice('Введите хотя бы одну ассоциацию');return}
 assocPending=true;updateAssociationStatus();
 try{await run('answer',{value:[...draft],submitted:true});updateAssociationStatus()}
 catch(err){assocPending=false;updateAssociationStatus();notice(err.message)}
}
app.addEventListener('submit',async e=>{e.preventDefault();if(e.target.id==='manual'){location.href='?room='+encodeURIComponent(e.target.elements.code.value)}else if(e.target.id==='assoc')await submitAssociation()});
app.addEventListener('input',e=>{if(e.target.matches('[data-field]')){draft[+e.target.dataset.field]=e.target.value;assocPending=false;saveAssociationDraft();updateAssociationStatus()}});
app.addEventListener('change',async e=>{if(e.target.id==='importfile')try{const d=JSON.parse(await e.target.files[0].text());if(d.format!==1)throw Error('Неверный формат');fresh(d.settings);if(confirm('Заменить настройки из файла?')){importMusic(d.music);await setPref(d.settings);render()}}catch(err){notice(err.message)}});
app.addEventListener('click',async e=>{
 const b=e.target.closest('[data-act]');if(!b||busy)return;busy=true;const a=b.dataset.act,p=b.dataset;
 try{
 if(a==='start'&&s.screen==='menu'&&s.status[+p.game]==='new'){await run('openRules',{game:+p.game});return}
 if(a==='submitAssoc'){await submitAssociation();return}
 if(a==='reveal'&&s.game===1&&s.question.round===2&&s.phase==='ask'&&!s.answered.every(Boolean)&&!confirm('Не все участники отправили ответы. Раскрыть результаты с пропусками?'))return;
 if(a==='reconnect'){location.reload();return}
 if(a==='create'||a==='demo'){await create(read('preferences',{}),a==='demo');return}
 if(a==='continue'){location.href='?room='+read('last')+'&host'+(read('cloud:'+read('last'),false)?'&cloud=1':'');return}
 if(a==='goSettings'||a==='manual'||a==='adjust'||a==='bots'){panel=a==='goSettings'?'settings':a;settingsTab='';render();return}
 if(a==='close'){panel='';render();return}
 if(a==='musicTab'||a==='generalTab'){stopMusic();settingsTab=a==='musicTab'?'music':'';render();return}
 if(a==='saveSettings'){await setPref(pref());panel='';render();notice('Настройки сохранены');return}
 if(a==='ledger'){panel='ledger';render();return}
 if(a==='saveLedger'){const picker=$('#ledgerRow'),input=$('#ledgerValue');if(!input.reportValidity())return;await run('editScore',{...picker.rowsData[picker.value],value:+input.value});render();notice('Баллы сохранены');return}
 if(a==='export'){const blob=new Blob([JSON.stringify({format:1,settings:pref(),music:exportMusic()},null,2)],{type:'application/json'});const x=document.createElement('a');x.href=URL.createObjectURL(blob);x.download='ogonёk-2027.json';x.click();setTimeout(()=>URL.revokeObjectURL(x.href),1000);return}
 if(a==='import'){$('#importfile').click();return}
 if(['finish','resetGame','resetAll','resetQuestion','release'].includes(a)&&!confirm(({finish:'Завершить конкурс сейчас?',resetGame:'Сбросить все ответы и баллы этого конкурса?',resetAll:'Сбросить весь вечер?',resetQuestion:'Очистить ответы и баллы этого вопроса?',release:'Освободить выбранный профиль?'})[a]))return;
 if(a==='savePoints'){for(const input of app.querySelectorAll('[data-team]'))await run('correct',{team:+input.dataset.team,value:+input.value});panel='';render();return}
 if(a==='botAnswer'||a==='fill'){await run(a==='fill'?'demoFill':'demoAnswer',a==='fill'?{mode:p.mode}:{player:+$('#bot').value,value:$('#botValue')?+$('#botValue').value:$('#botWords').value.split(',').concat('','','').slice(0,3)});panel='';render();return}
 
 if(a==='answer'&&s.game===0){const chosen=selectedVotes(s.mine),id=+p.value;const next=chosen.includes(id)?chosen.filter(x=>x!==id):[...chosen,id];if(next.length>3){notice('Можно выбрать максимум троих');return}if(!next.length){notice('Выберите хотя бы одного участника');return}await run('answer',{value:next});return}
 const payload=a==='start' ||a==='resetGame'?{game:+p.game}:a==='join'||a==='release'?{player:+p.player}:a==='answer'?{value:+p.value}:a==='submitAssoc'?{value:[...draft],submitted:true}:a==='extend'?{seconds:15}:{};
 await run(a==='submitAssoc'?'answer':a,payload);
 if(panel){if(a.startsWith('reset'))panel='';render()}
 }catch(err){notice(err.message)}finally{busy=false}
});
render();if(!home)dispatch=connect(update,status,notice);

