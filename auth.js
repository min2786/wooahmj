// 로그인·비밀번호 설정 (홈·공부하기 공용)
(()=>{document.body.insertAdjacentHTML('beforeend',"<div class=\"usermenu\" id=\"userMenu\"><button id=\"menuSettings\">⚙ 비밀번호 설정</button><button id=\"menuLogout\">↩ 로그아웃</button></div>\n<div class=\"modalbg\" id=\"loginBg\"><div class=\"modal\" id=\"loginModal\">\n <button class=\"close\" data-close>✕</button>\n <div id=\"stepPick\"><h2>누가 공부할까요<em>?</em></h2><p class=\"sub\">내 이름을 눌러 주세요</p>\n  <div class=\"pick\"><button class=\"kid\" data-kid=\"inwoo\"><span class=\"avatar boy-avatar\"></span><b>인우</b><small>우아한인우</small></button>\n  <button class=\"kid\" data-kid=\"ain\"><span class=\"avatar girl-avatar\"></span><b>아인이</b><small>우아한아인</small></button></div></div>\n <div id=\"stepPin\" hidden><div class=\"pinhead\"><span class=\"avatar\" id=\"pinAvatar\"></span><h2 id=\"pinName\"></h2></div><p class=\"sub\">비밀번호 4자리를 눌러 주세요</p>\n  <div class=\"dots\" id=\"dots\"><i></i><i></i><i></i><i></i></div>\n  <div class=\"pad\" id=\"pad\"></div><div class=\"msg\" id=\"pinMsg\"></div></div>\n</div></div>\n<div class=\"modalbg\" id=\"setBg\"><div class=\"modal\" id=\"setModal\">\n <button class=\"close\" data-close>✕</button><h2>설정</h2><p class=\"sub\">비밀번호를 바꿀 수 있어요</p>\n <div class=\"setuser\"><span class=\"avatar\" id=\"setAvatar\"></span><div><b id=\"setName\"></b><small>로그인 중</small></div></div>\n <div class=\"field\"><label>지금 비밀번호</label><input id=\"pwOld\" type=\"password\" inputmode=\"numeric\" maxlength=\"4\"></div>\n <div class=\"field\"><label>새 비밀번호 (숫자 4자리)</label><input id=\"pwNew\" type=\"password\" inputmode=\"numeric\" maxlength=\"4\"></div>\n <div class=\"field\"><label>새 비밀번호 한 번 더</label><input id=\"pwNew2\" type=\"password\" inputmode=\"numeric\" maxlength=\"4\"></div>\n <button class=\"savebtn\" id=\"pwSave\">비밀번호 바꾸기</button><div class=\"msg\" id=\"setMsg\"></div>\n</div></div>");const KIDS={inwoo:{name:'인우',cls:'boy-avatar'},ain:{name:'아인이',cls:'girl-avatar'}};
const TK='wooah_token';const tok={get(){try{return localStorage.getItem(TK)}catch(e){return null}},set(v){try{v?localStorage.setItem(TK,v):localStorage.removeItem(TK)}catch(e){}}};
async function call(path,opt={}){const h={'content-type':'application/json'};const t=tok.get();if(t)h.authorization='Bearer '+t;
 try{const r=await fetch(path,{method:opt.method||'GET',headers:h,body:opt.body?JSON.stringify(opt.body):undefined});let d={};try{d=await r.json()}catch(e){}return Object.assign({status:r.status},d)}catch(e){return{status:0,error:'network'}}}
let user=null,pick=null,buf='',busy=false;
const $=id=>document.getElementById(id);
let ready=false;function render(){if(ready)document.dispatchEvent(new CustomEvent('wooah:auth',{detail:{user,name:user?KIDS[user].name:null}}));const b=$('loginBtn');if(user){b.innerHTML='<span class="avatar '+KIDS[user].cls+'"></span><span>'+KIDS[user].name+'</span>'}else{b.innerHTML='<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg><span>로그인</span>'}}
function open(id){$(id).classList.add('open')}function close(){document.querySelectorAll('.modalbg').forEach(m=>m.classList.remove('open'))}
function showPick(){$('stepPick').hidden=false;$('stepPin').hidden=true;open('loginBg')}
function showPin(k){pick=k;buf='';$('pinAvatar').className='avatar '+KIDS[k].cls;$('pinName').textContent=KIDS[k].name;$('stepPick').hidden=true;$('stepPin').hidden=false;$('pinMsg').textContent='';dots()}
function dots(){[...$('dots').children].forEach((d,i)=>d.classList.toggle('on',i<buf.length))}
function shake(id){const m=$(id);m.classList.remove('shake');void m.offsetWidth;m.classList.add('shake')}
function errText(r){if(r.error==='wrong_pin')return r.left>0?'비밀번호가 달라요. 다시 눌러 볼까요?':'비밀번호가 달라요.';if(r.error==='locked')return '여러 번 틀려서 '+r.wait+'초 뒤에 다시 할 수 있어요';if(r.error==='network')return '인터넷 연결을 확인해 주세요';return '잠깐 문제가 생겼어요. 다시 해 볼까요?'}
async function submitPin(){busy=true;const r=await call('/api/login',{method:'POST',body:{user:pick,pin:buf}});busy=false;
 if(r.token){tok.set(r.token);user=r.user.id;render();close()}else{$('pinMsg').textContent=errText(r);shake('loginModal');buf='';dots()}}
function press(v){if(busy)return;if(v==='back'){showPick();return}if(v==='del'){buf=buf.slice(0,-1);dots();return}if(buf.length>=4)return;buf+=v;dots();if(buf.length===4)setTimeout(submitPin,120)}
$('pad').innerHTML=[1,2,3,4,5,6,7,8,9].map(n=>'<button data-v="'+n+'">'+n+'</button>').join('')+'<button class="fn" data-v="back">← 처음</button><button data-v="0">0</button><button class="fn" data-v="del">지우기</button>';
$('pad').onclick=e=>{const v=e.target.closest('button')?.dataset.v;if(v)press(v)};
document.addEventListener('keydown',e=>{if($('loginBg').classList.contains('open')&&!$('stepPin').hidden){if(/^\d$/.test(e.key))press(e.key);else if(e.key==='Backspace')press('del')}if(e.key==='Escape')close()});
document.querySelectorAll('.kid').forEach(k=>k.onclick=()=>showPin(k.dataset.kid));
document.querySelectorAll('[data-close]').forEach(c=>c.onclick=close);
document.querySelectorAll('.modalbg').forEach(m=>m.onclick=e=>{if(e.target===m)close()});
function openSettings(){if(!user){showPick();return}$('setAvatar').className='avatar '+KIDS[user].cls;$('setName').textContent=KIDS[user].name;['pwOld','pwNew','pwNew2'].forEach(i=>$(i).value='');$('setMsg').textContent='';$('setMsg').className='msg';open('setBg')}
$('loginBtn').onclick=e=>{e.stopPropagation();if(user)$('userMenu').classList.toggle('open');else showPick()};
document.addEventListener('click',()=>$('userMenu').classList.remove('open'));
$('menuSettings').onclick=openSettings;
$('menuLogout').onclick=async()=>{await call('/api/logout',{method:'POST'});tok.set(null);user=null;render()};
$('pwSave').onclick=async()=>{const o=$('pwOld').value,n=$('pwNew').value,n2=$('pwNew2').value,m=$('setMsg');m.className='msg';
 if(!/^\d{4}$/.test(o)){m.textContent='지금 비밀번호 4자리를 넣어 주세요';return}if(!/^\d{4}$/.test(n)){m.textContent='새 비밀번호는 숫자 4자리로 해 주세요';return}if(n!==n2){m.textContent='새 비밀번호가 서로 달라요';return}
 $('pwSave').disabled=true;const r=await call('/api/pin',{method:'POST',body:{current:o,next:n}});$('pwSave').disabled=false;
 if(r.ok){m.className='msg ok';m.textContent='비밀번호를 바꿨어요!';['pwOld','pwNew','pwNew2'].forEach(i=>$(i).value='')}
 else if(r.status===401&&r.error==='unauthorized'){tok.set(null);user=null;render();close();showPick()}
 else{m.textContent=r.error==='wrong_pin'?'지금 비밀번호가 맞지 않아요':errText(r);shake('setModal')}};
window.WooahAuth={call,user:()=>user,name:()=>user?KIDS[user].name:null,cls:()=>user?KIDS[user].cls:null,login:showPick,isReady:()=>ready,
 expired(){tok.set(null);user=null;render();showPick()}};
render();const fin=()=>{ready=true;render()};if(tok.get())call('/api/me').then(r=>{if(r.user){user=r.user.id}else if(r.status===401){tok.set(null)}fin()});else fin();})();
