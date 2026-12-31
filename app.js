'use strict';
const $=s=>document.querySelector(s);
const make=(tag,value,cls)=>{const n=document.createElement(tag);if(value!==undefined)n.textContent=value;if(cls)n.className=cls;return n};
function button(text,fn,c='full'){const b=make('button',text,c);b.type='button';b.onclick=fn;return b}
const sheet=$('#sheet'),content=$('#content'),q=$('#q');
let db,rows=[],demo=false,installPrompt,timer,list=[],broken=false,busy=false;
function notice(s){clearTimeout(timer);$('#toast').textContent=s;timer=setTimeout(()=>$('#toast').textContent='',3000)}
function panel(title,...nodes){
 $('#title').textContent=title;content.replaceChildren(...nodes);
 if(!sheet.open)sheet.showModal();sheet.scrollTop=0;
}
function closePanel(){sheet.close();content.replaceChildren();$('#title').textContent=''}
$('#close').onclick=closePanel;
sheet.oncancel=e=>{e.preventDefault();closePanel()};
sheet.onclick=e=>{if(e.target===sheet){const r=sheet.getBoundingClientRect();if(e.clientY<r.top||e.clientY>r.bottom||e.clientX<r.left||e.clientX>r.right)closePanel()}};
document.addEventListener('visibilitychange',()=>{if(document.hidden&&sheet.open)closePanel()});
window.addEventListener('pagehide',closePanel);
function op(r){return new Promise((ok,no)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)})}
async function init(){
 const request=indexedDB.open('findpass-local-v1',1);
 request.onupgradeneeded=()=>request.result.createObjectStore('data');
 db=await op(request);db.onversionchange=()=>db.close();
 const item=await op(db.transaction('data').objectStore('data').get('book'));
 if(item){const clear=await crypto.subtle.decrypt({name:'AES-GCM',iv:item.iv},item.key,item.cipher);
 rows=JSON.parse(new TextDecoder().decode(clear));}
}
async function save(next){
 if(demo||broken||busy)return;
 busy=true;
 try{
 const raw=new TextEncoder().encode(JSON.stringify(next));
 const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,raw);
 const tx=db.transaction('data','readwrite');
 if(next.length)tx.objectStore('data').put({key,iv,cipher},'book');else tx.objectStore('data').delete('book');
 await new Promise((ok,no)=>{tx.oncomplete=ok;tx.onabort=no;tx.onerror=no});
 rows=next;q.value='';closePanel();draw();notice('저장했어요.');
 if(navigator.storage&&navigator.storage.persist)navigator.storage.persist().catch(()=>{});
 }catch{panel('저장하지 못했어요',make('p','기기의 여유 공간과 크롬의 사이트 데이터 설정을 확인하세요. 기존 기록은 그대로예요.'))}
 finally{busy=false}
}
function warn(){broken=true;$('#warn').hidden=false;$('#warn').textContent='이 기기의 저장소를 열 수 없어요. 시크릿 모드가 아닌 일반 크롬으로 다시 열어 주세요. 기존 기록은 지우지 마세요.'}
function normalize(x){return x.toLowerCase().replace(/[^a-z0-9가-힣ㄱ-ㅎ]/g,'')}
function match(x,v){let text=normalize(x);return text.includes(v)||text.replace(/[가-힣]/g,c=>'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'[Math.floor((c.charCodeAt(0)-44032)/588)]).includes(v)}
function filter(){
 const v=normalize(q.value);
 list=rows.filter(r=>match(r.name,v)||match(r.alias||'',v)).sort((a,b)=>a.name.localeCompare(b.name,'ko'));
 $('#count').textContent=(v?'검색 결과 ':'전체 ')+list.length+'개';
 const root=$('#list');root.replaceChildren();
 if(!list.length)root.append(make('p','일치하는 항목이 없어요. 이름을 짧게 입력해 보세요.'));
 for(const r of list){const b=button('',()=>show(r),'');const badge=make('span',r.name[0],'badge');badge.setAttribute('aria-hidden','true');b.append(badge,make('span',r.name));root.append(b)}
}
function draw(){
 $('#book').hidden=!rows.length;$('#empty').hidden=!!rows.length;$('#sample').hidden=!demo;
 $('#more').hidden=$('#add').hidden=demo;
 filter();window.scrollTo(0,0)
}
q.oninput=filter;q.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing&&list.length===1){e.preventDefault();show(list[0])}};
function show(r){
 q.blur();const fields=r.fields.map(([label,value])=>{let f=make('div',undefined,'val');f.append(make('span',label),make('strong',value));return f});
 if(r.note)fields.push(make('p',r.note,'note'));
 fields.push(button('목록으로',closePanel));
 if(!demo)fields.push(button('수정하기',()=>edit(r),'full pale'));
 panel(r.name,...fields)
}
function edit(r){
 const fields=make('div');
 function input(key,value='',type='input'){const label=make('label',key),entry=make(type);entry.value=value;entry.autocomplete='off';entry.spellcheck=false;entry.autocapitalize='none';label.append(entry);fields.append(label);return entry}
 const name=input('이름',r?.name);
 const pairs=(r?r.fields:[['아이디',''],['비밀번호','']]).map(([k,v])=>[k,input(k,v)]);
 const note=input('메모 (선택)',r?.note,'textarea');
 const msg=make('p','입력한 정보는 이 기기에서만 볼 수 있어요.');
 const actions=[fields,msg,button('저장',()=>{
 const item={name:name.value.trim(),fields:pairs.map(([k,n])=>[k,n.value]),note:note.value.trim(),alias:r?.alias||''};
 if(!item.name||!item.fields.some(a=>a[1].trim())){msg.textContent='이름과 계정 정보를 입력하세요.';return}
 save(r?rows.map(a=>a===r?item:a):rows.concat(item))
 })];
 if(r)actions.push(button('이 항목 삭제',()=>panel('삭제할까요?',make('p',r.name+' 항목을 지우면 복구할 수 없어요.'),button('삭제',()=>save(rows.filter(x=>x!==r)),'full danger'),button('취소',()=>show(r),'full pale')),'full flat'));
 panel(r?'정보 수정':'계정 추가',...actions)
}
// Parse inert markup only. Never attach nodes from an imported document to the live page.
function parse(text){
 const box=document.createElement('template');box.innerHTML=text;
 const entries=[...box.content.querySelectorAll('details.entry')];
 if(!entries.length||entries.length>500)throw Error();
 return entries.map(e=>{
 const name=e.querySelector('summary .nm').textContent.trim();
 const fields=[...e.querySelectorAll('.field')].map(f=>[f.querySelector('.fieldname').textContent.trim(),f.querySelector('strong.val').textContent]);
 const note=[...e.querySelectorAll('p.note')].map(p=>p.textContent.trim()).join('\n');
 if(!name||name.length>160||!fields.length||fields.length>40||fields.some(a=>!a[0]||!a[1]))throw Error();
 return {name,fields,note,alias:[e.dataset.alias,e.dataset.cat].filter(Boolean).join(' ')}
 })
}
const picker=$('#file');
picker.onchange=async()=>{
 const f=picker.files[0];picker.value='';if(!f)return;
 try{
 if(f.size>2e6)throw Error();const imported=parse(await f.text());
 const conflict=imported.filter(x=>rows.some(y=>normalize(y.name)===normalize(x.name))).length;
 const fresh=rows.filter(y=>!imported.some(x=>normalize(y.name)===normalize(x.name)));
 const options=[make('p','파일의 계정 정보를 읽었어요. 이 기기에 저장할까요?'),make('p','이 앱에는 별도 잠금이 없어요. 본인 휴대폰에서만 저장하세요.','warning')];
 if(conflict){
 options.push(make('p','이름이 같은 항목이 '+conflict+'개 있어요. 변경한 내용이 있다면 기존 항목을 유지하세요.'));
 options.push(button('기존 항목 유지',()=>save(rows.concat(imported.filter(x=>!rows.some(y=>normalize(y.name)===normalize(x.name)))))));
 options.push(button('같은 이름은 파일 내용으로 교체',()=>save(fresh.concat(imported)),'full outline'));
 }else options.push(button('이 기기에 저장',()=>save(rows.concat(imported))));
 panel(imported.length+'개 항목 확인',...options)
 }catch{panel('파일을 읽지 못했어요',make('p','이전에 받은 열쇠수첩 원본 HTML을 선택하세요. 사진, APK, PDF에서는 불러올 수 없어요.'),button('다시 선택',()=>{closePanel();picker.click()}))}
};
document.querySelectorAll('[data-act=import]').forEach(b=>b.onclick=()=>picker.click());
document.querySelectorAll('[data-act=add]').forEach(b=>b.onclick=()=>edit());
$('[data-act=demo]').onclick=()=>{
 demo=true;rows=['가상 도서관','연습 메일','동네 체육관'].map((name,i)=>({name,fields:[['아이디','sample'+(i+1)],['비밀번호','예시 비밀번호']],note:'연습용 항목이에요.'}));q.value='';draw();
};
$('#quit').onclick=()=>{demo=false;rows=[];q.value='';draw()};
const install=$('#install');
const standalone=()=>matchMedia('(display-mode: standalone)').matches;
install.hidden=standalone();
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;install.hidden=false});
window.addEventListener('appinstalled',()=>{install.hidden=true;installPrompt=null;closePanel()});
install.onclick=async()=>{if(installPrompt){const p=installPrompt;installPrompt=null;await p.prompt();return}
 panel('홈 화면에 설치',make('p','갤럭시 크롬에서 오른쪽 위 ⋮ 메뉴를 열어 홈 화면에 추가 또는 설치 및 바로가기 만들기를 누른 뒤 설치를 선택하세요.'),make('p','카카오톡에서 열었다면 먼저 크롬으로 열어 주세요.'))};
if(window.top!==window.self){document.body.replaceChildren(make('p','크롬에서 직접 열어 주세요.'))}
else{
 init().then(draw).catch(warn);
 if('serviceWorker' in navigator){
 navigator.serviceWorker.register('./sw.js').then(()=>navigator.serviceWorker.ready).then(()=>$('#offline').textContent='오프라인 사용 가능').catch(()=>$('#offline').textContent='연결 상태를 확인하세요');
 }else $('#offline').textContent='크롬에서 열어 주세요';
}
