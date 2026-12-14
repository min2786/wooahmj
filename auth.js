// ── 태블릿·휴대폰: 두 손가락 확대 막기(아이패드 사파리는 viewport 설정을 무시함) · 눌림 효과가 아이패드에서도 보이게 ──
(() => {
  const stop = e => e.preventDefault();
  ['gesturestart', 'gesturechange', 'gestureend'].forEach(t => document.addEventListener(t, stop, { passive: false }));
  document.addEventListener('touchmove', e => { if (e.touches && e.touches.length > 1) e.preventDefault(); }, { passive: false });
  document.addEventListener('touchstart', () => {}, { passive: true });   // iOS 에서 :active 가 동작하도록
})();
// 로그인·비밀번호 설정·포인트 표시 (홈·공부하기·보호자 페이지 공용)
(() => {
  const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5-4.8-4.6 6.6-.9z" fill="#ff9f1c" stroke="#c96a00" stroke-width="1.4" stroke-linejoin="round"/></svg>';
  document.body.insertAdjacentHTML('beforeend', `
<div class="usermenu" id="userMenu"><button id="menuParent" hidden>🏫 선생님방</button><button id="menuSettings">⚙ 비밀번호 설정</button><button id="menuLogout">↩ 로그아웃</button></div>
<div class="modalbg" id="loginBg"><div class="modal" id="loginModal">
 <button class="close" data-close aria-label="닫기">✕</button>
 <div id="stepPick"><h2>누가 들어올까요<em>?</em></h2><p class="sub">내 이름을 눌러 주세요</p>
  <div class="pick three"><button class="kid" data-kid="inwoo"><span class="avatar boy-avatar"></span><b>인우</b><small>우아한인우</small></button>
  <button class="kid" data-kid="ain"><span class="avatar girl-avatar"></span><b>아인이</b><small>우아한아인</small></button>
  <button class="kid parentkid" data-kid="parent"><span class="avatar parent-avatar">🔒</span><b>보호자</b><small>선생님방·포인트 관리</small></button></div></div>
 <div id="stepPin" hidden><div class="pinhead"><span class="avatar" id="pinAvatar"></span><h2 id="pinName"></h2></div><p class="sub">비밀번호 4자리를 눌러 주세요</p>
  <div class="dots" id="dots"><i></i><i></i><i></i><i></i></div>
  <div class="pad" id="pad"></div><div class="msg" id="pinMsg"></div></div>
</div></div>
<div class="modalbg" id="setBg"><div class="modal" id="setModal">
 <button class="close" data-close aria-label="닫기">✕</button><h2>설정</h2><p class="sub">비밀번호를 바꿀 수 있어요</p>
 <div class="setuser"><span class="avatar" id="setAvatar"></span><div><b id="setName"></b><small>로그인 중</small></div></div>
 <div class="field"><label for="pwOld">지금 비밀번호</label><input id="pwOld" type="password" inputmode="numeric" maxlength="4"></div>
 <div class="field"><label for="pwNew">새 비밀번호 (숫자 4자리)</label><input id="pwNew" type="password" inputmode="numeric" maxlength="4"></div>
 <div class="field"><label for="pwNew2">새 비밀번호 한 번 더</label><input id="pwNew2" type="password" inputmode="numeric" maxlength="4"></div>
 <button class="savebtn" id="pwSave">비밀번호 바꾸기</button><div class="msg" id="setMsg"></div>
</div></div>`);

  const KIDS = { inwoo: { name: '인우', cls: 'boy-avatar' }, ain: { name: '아인이', cls: 'girl-avatar' }, parent: { name: '보호자', cls: 'parent-avatar', icon: '🔒' } };
  const TK = 'wooah_token';
  const tok = { get() { try { return localStorage.getItem(TK); } catch (e) { return null; } }, set(v) { try { v ? localStorage.setItem(TK, v) : localStorage.removeItem(TK); } catch (e) {} } };
  async function call(path, opt = {}) {
    const h = { 'content-type': 'application/json' }; const t = tok.get(); if (t) h.authorization = 'Bearer ' + t;
    // 응답이 오래 안 오면(집 컴퓨터가 바쁨) 20초 뒤 포기 → 화면이 멈추지 않고 '다시 눌러 주세요'
    const ctrl = new AbortController(), tm = setTimeout(() => ctrl.abort(), opt.timeout || 20000);
    try {
      const r = await fetch(path, { method: opt.method || 'GET', headers: h, body: opt.body ? JSON.stringify(opt.body) : undefined, signal: ctrl.signal });
      let d = {}; try { d = await r.json(); } catch (e) {}
      return Object.assign({ status: r.status }, d);
    } catch (e) { return { status: 0, error: 'network' }; } finally { clearTimeout(tm); }
  }
  let user = null, pick = null, buf = '', busy = false, ready = false, points = null;
  const $ = id => document.getElementById(id);
  const isParent = () => user === 'parent';
  const fmt = x2 => { const v = x2 / 2; return Number.isInteger(v) ? String(v) : v.toFixed(1); };
  const avatarHtml = k => `<span class="avatar ${KIDS[k].cls}">${KIDS[k].icon || ''}</span>`;

  // ── 포인트 칩 (아이 로그인일 때 로그인 버튼 왼쪽) ──
  function drawChip() {
    let c = $('ptChip');
    if (!user || isParent() || !points) { if (c) c.remove(); return; }
    if (!c) { $('loginBtn').insertAdjacentHTML('beforebegin', '<span class="ptchip" id="ptChip" role="status" aria-live="polite"></span>'); c = $('ptChip'); }
    c.innerHTML = `${STAR}<b>${fmt(points.balance_x2)}</b><small>P</small>`;
    c.title = `오늘 공부로 ${fmt(points.today_x2)} / ${fmt(points.daily_cap_x2)}P 받았어요`;
  }
  async function refreshPoints() {
    if (!user || isParent()) { points = null; drawChip(); return null; }
    const r = await call('/api/points/me');
    if (r.status === 200) { points = r; drawChip(); document.dispatchEvent(new CustomEvent('wooah:points', { detail: r })); }
    return points;
  }

  function render() {
    if (ready) document.dispatchEvent(new CustomEvent('wooah:auth', { detail: { user, name: user ? KIDS[user].name : null } }));
    const b = $('loginBtn');
    if (user) b.innerHTML = `${avatarHtml(user)}<span>${KIDS[user].name}</span>`;
    else b.innerHTML = '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg><span>로그인</span>';
    $('menuParent').hidden = !isParent();
    document.querySelectorAll('[data-teacher]').forEach(a => a.hidden = !!user && !isParent());   // 아이로 로그인하면 선생님방 메뉴 숨김
    if (!user) { points = null; drawChip(); } else if (ready) refreshPoints();
  }
  function open(id) { $(id).classList.add('open'); }
  function close() { document.querySelectorAll('.modalbg').forEach(m => { if (m.dataset.sticky !== '1') m.classList.remove('open'); }); }
  function showPick() { $('stepPick').hidden = false; $('stepPin').hidden = true; open('loginBg'); }
  function showPin(k) {
    pick = k; buf = '';
    const a = $('pinAvatar'); a.className = 'avatar ' + KIDS[k].cls; a.textContent = KIDS[k].icon || '';
    $('pinName').textContent = KIDS[k].name; $('stepPick').hidden = true; $('stepPin').hidden = false; $('pinMsg').textContent = ''; dots();
  }
  function dots() { [...$('dots').children].forEach((d, i) => d.classList.toggle('on', i < buf.length)); }
  function shake(id) { const m = $(id); m.classList.remove('shake'); void m.offsetWidth; m.classList.add('shake'); }
  function errText(r) {
    if (r.error === 'wrong_pin') return r.left > 0 ? '비밀번호가 달라요. 다시 눌러 볼까요?' : '비밀번호가 달라요.';
    if (r.error === 'locked') return '여러 번 틀려서 ' + r.wait + '초 뒤에 다시 할 수 있어요';
    if (r.error === 'network') return '인터넷 연결을 확인해 주세요';
    return '잠깐 문제가 생겼어요. 다시 해 볼까요?';
  }
  async function submitPin() {
    busy = true; const r = await call('/api/login', { method: 'POST', body: { user: pick, pin: buf } }); busy = false;
    if (r.token) { tok.set(r.token); user = r.user.id; render(); close(); if (isParent() && !location.pathname.startsWith('/teacher')) location.href = '/teacher'; }
    else { $('pinMsg').textContent = errText(r); shake('loginModal'); buf = ''; dots(); }
  }
  function press(v) {
    if (busy) return;
    if (v === 'back') { showPick(); return; }
    if (v === 'del') { buf = buf.slice(0, -1); dots(); return; }
    if (buf.length >= 4) return;
    buf += v; dots(); if (buf.length === 4) setTimeout(submitPin, 120);
  }
  $('pad').innerHTML = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => '<button data-v="' + n + '">' + n + '</button>').join('') + '<button class="fn" data-v="back">← 처음</button><button data-v="0">0</button><button class="fn" data-v="del">지우기</button>';
  $('pad').onclick = e => { const v = e.target.closest('button')?.dataset.v; if (v) press(v); };
  document.addEventListener('keydown', e => {
    if ($('loginBg').classList.contains('open') && !$('stepPin').hidden) { if (/^\d$/.test(e.key)) press(e.key); else if (e.key === 'Backspace') press('del'); }
    if (e.key === 'Escape') close();
  });
  document.querySelectorAll('#stepPick .kid').forEach(k => k.onclick = () => showPin(k.dataset.kid));
  document.querySelectorAll('[data-close]').forEach(c => c.onclick = close);
  document.querySelectorAll('.modalbg').forEach(m => m.onclick = e => { if (e.target === m) close(); });
  function openSettings() {
    if (!user) { showPick(); return; }
    const a = $('setAvatar'); a.className = 'avatar ' + KIDS[user].cls; a.textContent = KIDS[user].icon || '';
    $('setName').textContent = KIDS[user].name;
    ['pwOld', 'pwNew', 'pwNew2'].forEach(i => $(i).value = ''); $('setMsg').textContent = ''; $('setMsg').className = 'msg'; open('setBg');
  }
  $('loginBtn').onclick = e => { e.stopPropagation(); if (user) $('userMenu').classList.toggle('open'); else showPick(); };
  document.addEventListener('click', () => $('userMenu').classList.remove('open'));
  $('menuParent').onclick = () => { location.href = '/teacher'; };
  $('menuSettings').onclick = openSettings;
  $('menuLogout').onclick = async () => {
    const wasParent = isParent();
    await call('/api/logout', { method: 'POST' }); tok.set(null); user = null;
    if (wasParent && location.pathname !== '/') { location.href = '/'; return; }   // 보호자 로그아웃 → 메인 페이지
    render();
  };
  $('pwSave').onclick = async () => {
    const o = $('pwOld').value, n = $('pwNew').value, n2 = $('pwNew2').value, m = $('setMsg'); m.className = 'msg';
    if (!/^\d{4}$/.test(o)) { m.textContent = '지금 비밀번호 4자리를 넣어 주세요'; return; }
    if (!/^\d{4}$/.test(n)) { m.textContent = '새 비밀번호는 숫자 4자리로 해 주세요'; return; }
    if (n !== n2) { m.textContent = '새 비밀번호가 서로 달라요'; return; }
    $('pwSave').disabled = true; const r = await call('/api/pin', { method: 'POST', body: { current: o, next: n } }); $('pwSave').disabled = false;
    if (r.ok) { m.className = 'msg ok'; m.textContent = '비밀번호를 바꿨어요!'; ['pwOld', 'pwNew', 'pwNew2'].forEach(i => $(i).value = ''); }
    else if (r.status === 401 && r.error === 'unauthorized') { tok.set(null); user = null; render(); close(); showPick(); }
    else { m.textContent = r.error === 'wrong_pin' ? '지금 비밀번호가 맞지 않아요' : errText(r); shake('setModal'); }
  };
  window.WooahAuth = {
    call, user: () => user, isParent, name: () => user ? KIDS[user].name : null, cls: () => user ? KIDS[user].cls : null,
    login: showPick, isReady: () => ready, refreshPoints, points: () => points, fmt,
    raw(path, opt = {}) { const h = Object.assign({ 'content-type': 'application/json' }, opt.headers || {}); const t = tok.get(); if (t) h.authorization = 'Bearer ' + t; return fetch(path, Object.assign({}, opt, { headers: h })); },
    setPoints(p) { points = Object.assign({}, points || {}, p); drawChip(); },
    expired() { tok.set(null); user = null; render(); showPick(); },
  };
  render();
  const fin = () => { ready = true; render(); };
  if (tok.get()) call('/api/me').then(r => { if (r.user && KIDS[r.user.id]) user = r.user.id; else if (r.status === 401) tok.set(null); fin(); });
  else fin();

  // ── 휴대폰·태블릿: 약한 와이파이 대비(저장해 둔 화면), 인터넷이 끊기면 안내 ──
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('/sw.js').catch(() => {});
  const netBar = document.createElement('div');
  netBar.className = 'netbar'; netBar.hidden = true; netBar.textContent = '📶 인터넷이 끊겼어요. 와이파이를 확인해 주세요. 다시 연결되면 이어서 할 수 있어요.';
  document.body.append(netBar);
  const net = () => { netBar.hidden = navigator.onLine !== false; };
  addEventListener('online', net); addEventListener('offline', net); net();
})();
