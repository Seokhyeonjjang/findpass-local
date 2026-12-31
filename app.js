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
let item=null,sessionKey=null,viewStamp=0,idle,failures=0,delayUntil=0;
const enc=new TextEncoder(),dec=new TextDecoder('utf-8',{fatal:true});
const channel=typeof BroadcastChannel==='function'?new BroadcastChannel('findpass-book-change'):null;
if(channel)channel.onmessage=()=>{lock();location.reload()};
const pane=$('#locked'),unlockCode=$('#unlockCode'),lockButton=$('#lockButton');
function touch(){
 clearTimeout(idle);
 if(sessionKey&&item?.salt)idle=setTimeout(lock,60000)
}
for(const name of ['input','pointerdown','keydown','scroll'])document.addEventListener(name,touch,{passive:true,capture:true});
function lock(){
 viewStamp++;clearTimeout(idle);closePanel();unlockCode.value='';
 if(!item?.salt)return;
 sessionKey=null;demo=false;rows=[];list=[];q.value='';$('#list').replaceChildren();$('#count').textContent='';
 $('#empty').hidden=$('#book').hidden=lockButton.hidden=true;pane.hidden=false;
 $('#unlockMsg').textContent='입력한 잠금번호로 수첩을 열어 주세요.';
}
document.addEventListener('visibilitychange',()=>{if(document.hidden){if(!item?.salt&&sheet.open&&$('#title').textContent==='수첩 불러오기'){content.querySelector('input').value='';return}lock()}});
window.addEventListener('pagehide',lock);
function op(r){return new Promise((ok,no)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)})}
async function derive(number,salt){
 const base=await crypto.subtle.importKey('raw',enc.encode(number),'PBKDF2',false,['deriveKey']);
 return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',iterations:600000,salt},base,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])
}
async function readBook(key,v){return JSON.parse(dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:v.iv},key,v.cipher)))}
async function init(){
 const request=indexedDB.open('findpass-local-v1',2);
 request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains('data'))request.result.createObjectStore('data')};
 request.onblocked=()=>{$('#warn').hidden=false;$('#warn').textContent='다른 수첩 창을 닫고 다시 열어 주세요.'};
 db=await op(request);db.onversionchange=()=>{lock();db.close()};
 item=await op(db.transaction('data').objectStore('data').get('book'));
 if(item?.salt){lock();return}
 if(item)rows=await readBook(item.key,item);
 draw()
}
$('#unlockForm').onsubmit=async e=>{
 e.preventDefault();if(busy||!item?.salt)return;
 const tip=$('#unlockMsg'),stamp=viewStamp;
 if(Date.now()<delayUntil){tip.textContent='잠시 후 다시 시도하세요. 남은 시간 '+Math.ceil((delayUntil-Date.now())/1000)+'초';return}
 const n=unlockCode.value;unlockCode.value='';
 if(!/^[0-9]{6,12}$/.test(n)){tip.textContent='숫자 6~12자리를 입력하세요.';return}
 busy=true;tip.textContent='확인 중…';
 try{
 const key=await derive(n,item.salt),data=await readBook(key,item);
 if(stamp!==viewStamp||document.hidden)return;
 failures=0;sessionKey=key;rows=data;draw();touch();resumeFile()
 }catch{
 failures++;tip.textContent='번호를 확인하고 다시 입력하세요.';
 if(failures>=5){delayUntil=Date.now()+30000;failures=0;tip.textContent='30초 뒤 다시 시도하세요.'}
 }finally{busy=false}
};
function pinInput(placeholder){const i=make('input');i.type='password';i.inputMode='numeric';i.autocomplete='off';i.maxLength=12;i.placeholder=placeholder;i.setAttribute('aria-label',placeholder);return i}
function setup(next){
 const a=pinInput('새 잠금번호'),b=pinInput('한 번 더 입력'),tip=make('p','숫자 6~12자리로 정하세요. 금융 비밀번호와 다른 번호를 사용하세요.');
 const saveBtn=button('잠금 설정하고 저장',()=>{
 if(!/^[0-9]{6,12}$/.test(a.value)){tip.textContent='숫자 6~12자리를 입력하세요.';return}
 if(a.value!==b.value){tip.textContent='두 번호가 달라요. 다시 확인하세요.';return}
 const n=a.value;a.value=b.value='';saveBtn.disabled=true;saveBtn.textContent='저장 중…';save(next,n)
 });
 panel('잠금번호 설정',tip,a,b,make('p','잊어버리면 복구할 수 없어요. 앱을 나가거나 1분간 사용하지 않으면 잠겨요.','warning'),saveBtn)
}
lockButton.onclick=()=>item?.salt?lock():setup(rows);
async function save(next,pin){
 if(demo||broken||busy||item?.salt&&!sessionKey)return;
 busy=true;const stamp=viewStamp;
 try{
 const salt=pin?crypto.getRandomValues(new Uint8Array(16)):item?.salt;
 const key=pin?await derive(pin,salt):salt?sessionKey:await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,enc.encode(JSON.stringify(next)));
 if(stamp!==viewStamp||document.hidden)return;
 const record={iv,cipher,rev:crypto.randomUUID(),...(salt?{salt}:{key})};
 const tx=db.transaction('data','readwrite'),store=tx.objectStore('data');
 const last=store.get('book');
 last.onsuccess=()=>{
 if(last.result?.rev!==item?.rev){tx.abort();return}
 if(next.length||salt)store.put(record,'book');else store.delete('book')
 };
 await new Promise((ok,no)=>{tx.oncomplete=ok;tx.onabort=no;tx.onerror=no});
 item=(next.length||salt)?record:null;channel?.postMessage('updated');
 if(stamp!==viewStamp||document.hidden){location.reload();return}
 sessionKey=salt?key:null;
 rows=next;q.value='';closePanel();draw();touch();notice(pin?'잠금번호를 설정했어요.':'저장했어요.');
 if(navigator.storage?.persist)navigator.storage.persist().catch(()=>{})
 }catch{if(stamp===viewStamp)panel('저장하지 못했어요',make('p','다른 수첩 창을 닫고 다시 열어 주세요. 기존 기록은 그대로예요.'))}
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
 pane.hidden=true;
 lockButton.hidden=demo||(!item?.salt&&!rows.length);
 lockButton.textContent=item?.salt?'지금 잠그기':'잠금 설정';
 $('#lockInfo').textContent=item?.salt?'잠금 사용 중 · 1분 뒤 자동 잠금':'잠금을 설정하지 않으면 누구나 볼 수 있어요.';
 
 $('#book').hidden=!rows.length;$('#empty').hidden=!!rows.length;$('#sample').hidden=!demo;
 $('#pasteMore').hidden=$('#more').hidden=$('#add').hidden=demo;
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
function pixelPayload(ctx,w,h){
 const d=ctx.getImageData(0,0,w,h).data;
 const seq=(n,step)=>{
 let best=0,start=0,finish=0;
 for(let i=0;i<n;i++){if(step[i]>best)best=step[i]}
 if(best<180)throw Error();
 while(start<n&&step[start]<best*.7)start++;
 finish=n-1;while(finish>0&&step[finish]<best*.7)finish--;
 return [start,finish+1]
 };
 const xx=new Uint32Array(w),yy=new Uint32Array(h);
 for(let y=0,k=0;y<h;y++)for(let x=0;x<w;x++,k+=4){
 if(d[k+1]-d[k]>70&&d[k+2]-d[k]>48&&d[k+1]>95&&d[k+1]<218){xx[x]++;yy[y]++}
 }
 const [x,x1]=seq(w,xx),[y,y1]=seq(h,yy),dx=(x1-x)/136,dy=(y1-y)/136;
 if(Math.abs(dx/dy-1)>.03||dx<1.8)throw Error();
 const data=new Uint8Array(2048);
 for(let i=0;i<16384;i++){
 const col=Math.floor(x+dx*(4.5+(i%128))),row=Math.floor(y+dy*(4.5+(i>>7)));
 if(d[4*(row*w+col)+1]<128)data[i>>3]|=128>>(i%8)
 }
 const size=(data[4]<<8)+data[5];
 if(dec.decode(data.slice(0,4))!=='FPK1'||size>2042||size<46)throw Error();
 return {salt:data.slice(6,22),iv:data.slice(22,34),cipher:data.slice(34,size+6)}
}
async function readImage(file){
 const bitmap=await createImageBitmap(file),w=bitmap.width,h=bitmap.height;
 if(w*h>16000000){bitmap.close();throw Error()}
 const can=make('canvas');can.width=w;can.height=h;
 const ctx=can.getContext('2d');ctx.drawImage(bitmap,0,0);bitmap.close();
 return pixelPayload(ctx,w,h)
}
// Reassemble the encrypted envelope from numbered, checksummed lines.
// Any 36 of the 42 lines suffice. Coordinates and symbols are mod 997.
async function fromText(raw){
 if(raw.length>24000)throw Error('too long');
 const text=raw.replace(/[^0-9]/g,'');
 const parts=new Map();
 const hashLine=async s=>{
  const hash=await crypto.subtle.digest('SHA-256',enc.encode(s));
  return new DataView(hash).getUint32(0)%1000000;
 };
 let attempts=0;
 for(let pos=0;pos+138<=text.length;pos++){
  const id=Number(text.slice(pos,pos+3));
  if(id<101||id>142||parts.has(id))continue;
  if(++attempts>1200)break;
  const prefix=text.slice(pos,pos+132);
  if(await hashLine(prefix)!==Number(text.slice(pos+132,pos+138)))continue;
  const symbols=prefix.slice(3).match(/.../g).map(Number);
  if(symbols.some(v=>v>=997))continue;
  parts.set(id,symbols);pos+=137;
 }
 if(parts.size<36)throw Error('incomplete');
 const ids=Array.from(parts.keys()).slice(0,36);
 function inverse(v){
  for(let n=1;n<997;n++)if((v+997)*n%997===1)return n;
  throw Error('invalid');
 }
 for(let x=101;x<=136;x++){
  if(parts.has(x))continue;
  const a=Array(43).fill(0);
  for(const j of ids){
   let w=1;
   for(const k of ids)if(k!==j)w=w*(x+997-k)*inverse(j-k)%997;
   const r=parts.get(j);
   for(let i=0;i<43;i++)a[i]=(a[i]+w*r[i])%997;
  }
  parts.set(x,a);
 }
 let n=0n;
 for(let x=136;x>=101;x--)for(let i=42;i>=0;i--)n=n*997n+BigInt(parts.get(x)[i]);
 let hex=n.toString(16);
 if(hex.length%2)hex='0'+hex;
 const data=Uint8Array.from(hex.match(/../g)||[],a=>parseInt(a,16));
 if(data.length<52||dec.decode(data.slice(0,4))!=='FPK1'||data.length!==6+data[4]*256+data[5])throw Error('invalid');
 return {salt:data.slice(6,22),iv:data.slice(22,34),cipher:data.slice(34)};
}
function pasteBook(){
 const text=make('textarea');text.rows=4;text.autocomplete='off';text.spellcheck=false;
 text.setAttribute('aria-label','긴 수첩 코드');text.placeholder='여기를 길게 눌러 붙여넣기';
 const tip=make('p','여러 줄의 긴 숫자를 한 번에 붙여넣으세요. 20자리 번호는 다음 화면에서 입력해요.');
 const next=button('다음',async()=>{
  if(next.disabled)return;
  if(text.value.trim().length<=32){tip.textContent='먼저 긴 수첩 코드를 붙여넣어 주세요.';return}
  next.disabled=true;
  try{const payload=await fromText(text.value);if(next.isConnected){text.value='';openPicture(payload)}}
  catch{tip.textContent='코드가 잘렸어요. 코드 상자의 복사 버튼으로 전체를 다시 복사하세요.'}
  finally{next.disabled=false}
 });
 panel('수첩 코드 붙여넣기',tip,text,next);
 text.focus();
}
document.querySelectorAll('[data-act=paste]').forEach(b=>b.onclick=pasteBook);
function openPicture(payload){
 const number=pinInput('불러오기 번호 20자리');number.maxLength=32;
 const tip=make('p','이전에 받은 20자리 불러오기 번호를 입력하세요. 앱 잠금번호는 다음 단계에서 따로 정해요.');
 const confirm=button('수첩 열기',async()=>{
 const code=number.value.replace(/[-\s]/g,'');
 if(!/^\d{20}$/.test(code)){tip.textContent='숫자 20자리를 확인하세요.';return}
 const stamp=viewStamp;confirm.disabled=true;confirm.textContent='확인 중…';
 try{
 const key=await derive(code,payload.salt);
 const zipped=await crypto.subtle.decrypt({name:'AES-GCM',iv:payload.iv},key,payload.cipher);
 const stream=new Blob([zipped]).stream().pipeThrough(new DecompressionStream('gzip'));
 const data=await new Response(stream).json();
 if(!Array.isArray(data)||!data.length||!data.every(r=>typeof r.name==='string'&&Array.isArray(r.fields)))throw Error();
 if(stamp===viewStamp&&confirm.isConnected){number.value='';confirmBook(data)}
 }catch{tip.textContent='수첩을 열지 못했어요. 20자리 번호와 수첩이 맞는지 확인하세요.'}
 finally{confirm.disabled=false;confirm.textContent='수첩 열기'}
 });
 panel('수첩 불러오기',tip,number,confirm)
}
function confirmBook(imported){
 const conflict=imported.filter(x=>rows.some(y=>normalize(y.name)===normalize(x.name))).length;
 const fresh=rows.filter(y=>!imported.some(x=>normalize(y.name)===normalize(x.name)));
 const options=[make('p','가져온 정보는 기기에만 저장돼요.')];
 const merge=()=>rows.concat(imported.filter(x=>!rows.some(y=>normalize(y.name)===normalize(x.name))));
 const next=conflict?merge():rows.concat(imported);
 if(conflict)options.push(make('p','이름이 같은 항목 '+conflict+'개는 기존 내용을 유지합니다.'));
 if(!item?.salt)options.push(button('잠금번호 설정 후 저장',()=>setup(next)));
 options.push(button(item?.salt?'이 기기에 저장':'잠금 없이 저장',()=>save(next),item?.salt?'full':'full outline'));
 if(conflict)options.push(button('같은 이름은 파일 내용으로 교체',()=>item?.salt?save(fresh.concat(imported)):setup(fresh.concat(imported)),'full outline'));
 panel(imported.length+'개 항목 확인',...options)
}
let pendingFile;
async function readFile(f){
 const stamp=viewStamp;
 try{
 if(f.size>12e6)throw Error();
 const img=f.type.startsWith('image/')||/\.(png|webp|jpg|jpeg)$/i.test(f.name);
 const result=img?await readImage(f):parse(await f.text());
 if(stamp===viewStamp&&!document.hidden){if(img)openPicture(result);else confirmBook(result)}
 }catch{if(stamp===viewStamp)panel('파일을 읽지 못했어요',make('p','초록 테두리의 수첩 이미지 전체나 원본 HTML을 선택하세요. 종이 수첩을 찍은 사진은 읽을 수 없어요.'),button('다시 선택',()=>{closePanel();picker.click()}))}
}
function resumeFile(){
 if(!document.hidden&&pendingFile&&(!item?.salt||sessionKey)){
 const f=pendingFile;pendingFile=null;readFile(f)
 }
}
document.addEventListener('visibilitychange',resumeFile);
picker.onchange=()=>{
 pendingFile=picker.files[0];picker.value='';resumeFile()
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
 init().catch(warn);
 if('serviceWorker' in navigator){
 navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).then(()=>navigator.serviceWorker.ready).then(()=>$('#offline').textContent='오프라인 사용 가능').catch(()=>$('#offline').textContent='연결 상태를 확인하세요');
 }else $('#offline').textContent='크롬에서 열어 주세요';
}
