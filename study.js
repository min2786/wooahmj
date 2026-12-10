// 공부하기 페이지
(() => {
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const BOOKS = window.STUDY_BOOKS, ORDER = window.STUDY_ORDER, N = 10, GOAL = 2;
  const CALL = { inwoo: '인우야', ain: '아인아' };
  const Auth = window.WooahAuth;

  let st = null;            // 서버 상태
  let sel = null;           // 선택한 교재
  let q = null;             // 진행 중인 문제 풀이
  let loading = false;

  // ── 저장(진행 중 풀이는 기기에 임시 저장) ──
  const skey = () => 'wooah_session_' + Auth.user();
  const loadSession = () => { try { const s = JSON.parse(localStorage.getItem(skey())); return s && BOOKS[s.book] && s.qs?.length === N ? s : null; } catch (e) { return null; } };
  const saveSession = () => { try { q ? localStorage.setItem(skey(), JSON.stringify({ ...q, elapsed: q.elapsed + (Date.now() - q.t0) / 1000, t0: undefined })) : localStorage.removeItem(skey()); } catch (e) {} };
  const clearSession = () => { try { localStorage.removeItem(skey()); } catch (e) {} };

  // ── 진도 계산 ──
  const prog = (b, u) => st?.progress.find(p => p.book === b && p.unit === u);
  const doneUnits = b => BOOKS[b].units.filter((_, i) => (prog(b, i + 1)?.stars || 0) >= 1).length;
  const nextUnit = b => { const n = BOOKS[b].units.length; for (let u = 1; u <= n; u++) if (!((prog(b, u)?.stars || 0) >= 1)) return u; return null; };
  const unlocked = (b, u) => u === 1 || (prog(b, u - 1)?.stars || 0) >= 1;
  const starStr = n => '★'.repeat(n) + '☆'.repeat(3 - n);

  async function load() {
    if (loading) return; loading = true;
    const r = await Auth.call('/api/study/state'); loading = false;
    if (r.status === 401) return Auth.expired();
    if (r.error) { $('cont').innerHTML = '<p class="cont">기록을 불러오지 못했어요. 새로고침해 주세요.</p>'; return; }
    st = r;
    checkEngine();
    if (!sel) {
      const params = new URLSearchParams(location.search).get('book');
      const last = [...st.progress].sort((a, b) => b.last_at - a.last_at)[0];
      sel = BOOKS[params] ? params : (loadSession()?.book || last?.book || 'kor');
    }
    render();
  }

  function render() {
    const me = Auth.user();
    $('hello').innerHTML = `${esc(CALL[me] || '')}, 오늘은 <em>뭘 공부할까?</em>`;
    $('goal').textContent = `${Math.min(st.units_done_today, GOAL)}/${GOAL}단원`;
    $('mins').textContent = `${Math.floor(st.today_seconds / 60)}분`;
    $('stars').textContent = `${st.total_stars}개`;
    renderWeek(); renderCont(); renderSubjects(); renderUnits();
  }

  function renderWeek() {
    const today = new Date(st.today + 'T00:00:00Z'), dow = (today.getUTCDay() + 6) % 7;   // 월=0
    const studied = new Set(st.days.map(d => d.day));
    const day = i => new Date(today.getTime() + (i - dow) * 86400e3).toISOString().slice(0, 10);
    $('days').innerHTML = '월화수목금토일'.split('').map((n, i) => {
      const d = day(i), on = studied.has(d);
      const cls = i === dow ? `nowday${on ? ' on' : ''}` : on ? '' : 'off';
      return `<div><span>${n}</span><b class="${cls}">${on ? '✓' : i === dow ? n : '·'}</b></div>`;
    }).join('');
    let streak = 0; for (let k = studied.has(st.today) ? 0 : 1; studied.has(day(dow - k)); k++) streak++;
    $('streak').innerHTML = streak >= 2 ? `<i>★</i> ${streak}일 연속 공부 중!` : studied.has(st.today) ? '<i>★</i> 오늘 도장 쾅!' : '오늘도 같이 공부해요!';
  }

  function renderCont() {
    const s = loadSession();
    let b, u, line, pct, label;
    if (s) { b = s.book; u = s.unit; const n = s.results.filter(x => x !== null).length; line = `${N}문제 중 ${n}문제 풀었어요`; pct = n / N * 100; label = '이어서 공부하기'; }
    else {
      b = ORDER.find(x => x === sel && nextUnit(x)) || ORDER.find(x => nextUnit(x)) || sel; u = nextUnit(b) || 1;
      const done = doneUnits(b); line = nextUnit(b) ? (done ? `${BOOKS[b].units.length}단원 중 ${done}단원 마쳤어요` : '새로 시작하는 단원이에요') : '모든 단원을 마쳤어요! 복습해 볼까요?';
      pct = done / BOOKS[b].units.length * 100; label = nextUnit(b) ? (done ? '다음 단원 공부하기' : '공부 시작하기') : '복습하기';
    }
    const B = BOOKS[b];
    $('cont').innerHTML = `<div class="cont"><img src="${B.img}" alt="${esc(B.title)} 표지"><div style="flex:1"><small>${esc(B.title)}</small><b>${u}단원 · ${esc(B.units[u - 1].title)}</b><p>${line}</p><div class="meter"><i style="width:${pct}%;background:${B.color}"></i></div></div></div><button class="go" id="contGo">${label}　›</button>`;
    $('contGo').onclick = () => s ? resume(s) : start(b, u);
  }

  function renderSubjects() {
    $('subjects').innerHTML = ORDER.map(b => {
      const B = BOOKS[b], done = doneUnits(b), total = B.units.length, played = st.progress.some(p => p.book === b);
      const pct = Math.round(done / total * 100);
      return `<button class="subj${b === sel ? ' sel' : ''}" data-b="${b}" aria-pressed="${b === sel}"><img src="${B.img}" alt="${esc(B.title)}"><div class="meta">${played ? pct + '%' : '새 교재'}<div class="meter"><i style="width:${pct}%;background:${B.color}"></i></div></div></button>`;
    }).join('');
    $('subjects').querySelectorAll('.subj').forEach(x => x.onclick = () => { sel = x.dataset.b; renderSubjects(); renderUnits(); });
  }

  function renderUnits() {
    const B = BOOKS[sel], s = loadSession(), nu = nextUnit(sel);
    $('unitTitle').textContent = `${B.title} 단원`;
    $('units').innerHTML = B.units.map((u, i) => {
      const n = i + 1, p = prog(sel, n), stars = p?.stars || 0, open = unlocked(sel, n);
      const playing = s && s.book === sel && s.unit === n;
      let cls = 'unit', status, tag = '';
      if (playing) { cls += ' u-now'; tag = '<span class="tag">공부 중</span>'; status = `<span class="go-s">${s.results.filter(x => x !== null).length} / ${N}</span>`; }
      else if (stars >= 1) { cls += ' u-done'; status = '<span class="ok">완료</span>'; }
      else if (open) { cls += n === nu ? ' u-now' : ''; status = '<span class="go-s">시작하기</span>'; }
      else { cls += ' u-lock'; status = '<span>🔒</span>'; }
      const sub = open ? esc(u.sub) : `${n - 1}단원을 마치면 열려요`;
      return `<button class="${cls}" data-u="${n}" ${open ? '' : 'disabled aria-disabled="true"'}>${tag}<span class="num">${n}</span><b>${esc(u.title)}</b><small>${sub}</small><div class="st">${status}<span class="s">${starStr(stars)}</span></div></button>`;
    }).join('');
    $('units').querySelectorAll('.unit:not([disabled])').forEach(x => x.onclick = () => {
      const n = +x.dataset.u, s2 = loadSession();
      if (s2 && s2.book === sel && s2.unit === n) resume(s2); else start(sel, n);
    });
  }

  // ── 문제 풀기 ──
  function start(b, u) {
    if (!unlocked(b, u)) return;
    const qs = BOOKS[b].units[u - 1].gen(N);
    q = { book: b, unit: u, qs, idx: 0, results: Array(N).fill(null), missed: Array(N).fill(false), tried: [], elapsed: 0, t0: Date.now() };
    saveSession(); openQuiz();
  }
  function resume(s) { q = { ...s, t0: Date.now() }; q.idx = q.results.findIndex(x => x === null); if (q.idx < 0) q.idx = N - 1; q.tried = []; openQuiz(); }

  function openQuiz() {
    const girl = Auth.user() === 'ain';
    $('helperImg').hidden = girl; $('helperGirl').hidden = !girl;
    $('app').hidden = true; $('quiz').hidden = false; window.scrollTo(0, 0);
    if (history.state?.quiz !== true) history.pushState({ quiz: true }, '');
    const B = BOOKS[q.book];
    $('qTitle').textContent = `${B.short} · ${q.unit}단원 ${B.units[q.unit - 1].title}`;
    show();
  }
  function closeQuiz(fromPop) {
    if (q) { saveSession(); q = null; }
    stopVoice();
    $('quiz').hidden = true; $('done').hidden = true; $('app').hidden = false;
    if (!fromPop && history.state?.quiz) history.back();
    load();
  }

  function show() {
    const it = q.qs[q.idx];
    $('qNum').textContent = `문제 ${q.idx + 1}`;
    $('qPrompt').textContent = it.prompt;
    const pic = $('qPic'); pic.textContent = it.pic;
    pic.className = 'qpic ' + it.picKind + (it.picKind === 'emoji' && [...it.pic].length > 9 ? ' long' : '');
    $('qChoices').className = 'choices' + (it.choices.length === 2 ? ' two' : '') + (it.choices.every(c => /^[\u3131-\u318E]$/.test(c)) ? ' jamo' : '');
    $('qChoices').innerHTML = it.choices.map((c, i) => `<button class="choice" data-i="${i}">${esc(c)}</button>`).join('');
    $('qChoices').querySelectorAll('.choice').forEach(b => b.onclick = () => answer(b));
    $('qFeed').hidden = true; $('qHelp').textContent = '천천히 읽고 골라 보세요!';
    q.tried = [];
    dots(); score(); say(it.say);
  }
  function dots() {
    $('qCount').textContent = `${q.idx + 1} / ${N}`;
    $('qDots').innerHTML = q.results.map((r, i) => `<i class="${r === true ? 'ok' : r === false ? 'no' : i === q.idx ? 'cur' : ''}"></i>`).join('');
  }
  function score() {
    $('sOk').textContent = q.results.filter(r => r === true).length;
    $('sRe').textContent = q.missed.filter(Boolean).length;
    $('sSt').textContent = q.results.filter(r => r === null).length;
  }
  function answer(btn) {
    if (btn.disabled || q.results[q.idx] !== null) return;
    const it = q.qs[q.idx], pickv = it.choices[+btn.dataset.i];
    if (pickv === it.answer) {
      q.results[q.idx] = !q.missed[q.idx];
      btn.classList.add('right');
      $('qChoices').querySelectorAll('.choice').forEach(b => b.disabled = true);
      const fb = $('qFeed'); fb.hidden = false; fb.className = 'feedback';
      $('qFeedText').textContent = q.missed[q.idx] ? '👏 맞았어요! 다시 도전해서 해냈어요' : '🎉 정답이에요! 정말 잘했어요';
      $('qNext').textContent = q.idx === N - 1 ? '결과 보기　›' : '다음 문제　›';
      say(q.missed[q.idx] ? '맞았어요!' : '정답이에요!');
      saveSession(); dots(); score(); $('qNext').focus();
    } else {
      q.missed[q.idx] = true;
      btn.classList.add('nope'); btn.disabled = true;
      const fb = $('qFeed'); fb.hidden = false; fb.className = 'feedback retry';
      $('qFeedText').textContent = '🤔 다시 한번 골라 볼까요?'; $('qNext').textContent = '힌트 보기';
      $('qHelp').textContent = it.hint;
      saveSession(); score();
    }
  }
  $('qNext').onclick = () => {
    if (q.results[q.idx] === null) { $('qHelp').textContent = q.qs[q.idx].hint; return; }
    if (q.idx === N - 1) return finish();
    q.idx++; saveSession(); show();
  };
  $('qHint').onclick = () => { $('qHelp').textContent = q.qs[q.idx].hint; say(q.qs[q.idx].hint); };
  $('qSay').onclick = () => say(q.qs[q.idx].say);
  // 문제 그림(색 사각형) 전체를 눌러도 문제를 읽어 줌
  const sayQ = () => { if (!q) return; say(q.qs[q.idx].say); const p = $('qPic'); p.classList.remove('talk'); void p.offsetWidth; p.classList.add('talk'); };
  $('qPic').onclick = sayQ;
  $('qPic').onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); sayQ(); } };
  $('qBack').onclick = () => closeQuiz(false);
  window.addEventListener('popstate', () => { if (!$('quiz').hidden) closeQuiz(true); });

  async function finish() {
    const correct = q.results.filter(r => r === true).length;
    const seconds = Math.round(q.elapsed + (Date.now() - q.t0) / 1000);
    const wrong = q.qs.filter((_, i) => q.results[i] !== true).map(x => x.prompt + ' → ' + x.answer);
    const unit = q.unit, book = q.book;
    $('dTitle').innerHTML = `${unit}단원 <em>완료!</em>`;
    $('dScore').textContent = `${correct}/${N}`;
    $('dTime').textContent = seconds >= 60 ? `${Math.round(seconds / 60)}분` : `${seconds}초`;
    $('dStars').textContent = '…'; $('dGain').textContent = '…'; $('dMsg').textContent = '기록을 저장하고 있어요'; $('dEarn').hidden = true;
    $('done').hidden = false;
    const r = await Auth.call('/api/study/result', { method: 'POST', body: { book, unit, correct, total: N, seconds, wrong } });
    if (r.status === 401) { $('done').hidden = true; return Auth.expired(); }
    if (!r.ok) { $('dStars').textContent = '⚠️'; $('dMsg').textContent = '기록을 저장하지 못했어요. 인터넷을 확인하고 다시 풀어 주세요.'; $('dGain').textContent = '-'; $('dNext').hidden = true; return; }
    clearSession();
    $('dStars').innerHTML = '★'.repeat(r.stars) + `<span class="off">${'★'.repeat(3 - r.stars)}</span>`;
    $('dGain').textContent = `★${r.stars}`;
    const nm = CALL[Auth.user()] || '';
    $('dMsg').textContent = r.stars === 3 ? `${nm}, 정말 잘했어요!` : r.stars >= 1 ? `${nm}, 잘했어요! 틀린 문제를 다시 풀면 별을 더 받을 수 있어요` : '조금만 더 연습해 볼까요? 5문제 이상 맞히면 다음 단원이 열려요';
    $('dTitle').innerHTML = r.stars >= 1 ? `${unit}단원 <em>완료!</em>` : `${unit}단원 <em>다시 도전!</em>`;
    const P = r.points, f = Auth.fmt, e = $('dEarn');
    if (P) {
      Auth.setPoints({ balance_x2: P.balance_x2, today_x2: P.today_x2, daily_cap_x2: P.daily_cap_x2 });
      const chip = document.getElementById('ptChip'); if (chip && P.gained_x2) { chip.classList.remove('bump'); void chip.offsetWidth; chip.classList.add('bump'); }
      e.hidden = false; e.className = 'earn' + (P.gained_x2 ? '' : ' off');
      e.innerHTML = P.gained_x2 ? `⭐ +${f(P.gained_x2)}P 받았어요! <small>오늘 ${f(P.today_x2)} / ${f(P.daily_cap_x2)}P</small>`
        : P.why === 'cap' ? `🌙 오늘 받을 포인트를 다 모았어요! <small>내일 또 받을 수 있어요 (${f(P.today_x2)} / ${f(P.daily_cap_x2)}P)</small>`
        : P.why === 'already' ? `🔁 이 단원 포인트는 오늘 이미 받았어요 <small>다른 단원을 마치면 또 받아요</small>`
        : `별 1개 이상 받으면 포인트를 받아요 <small>5문제 이상 맞혀 봐요</small>`;
    } else e.hidden = true;
    const next = r.unlocked_next;
    $('dNext').hidden = false;
    $('dNext').textContent = next ? `${next}단원 시작 ›` : '단원 목록 ›';
    $('dNext').onclick = () => { $('done').hidden = true; if (next) { sel = book; start(book, next); } else closeQuiz(false); };
    $('dRetry').onclick = () => { $('done').hidden = true; start(book, unit); };
    q = null; say(r.stars >= 1 ? `${unit}단원 완료! 잘했어요!` : '다시 도전해 볼까요?');
    // 다음 단원 잠금 해제를 바로 반영
    const local = st?.progress.find(p => p.book === book && p.unit === unit);
    if (st) { if (local) local.stars = r.best_stars; else st.progress.push({ book, unit, stars: r.best_stars, last_at: Date.now() / 1000 }); }
  }

  // ── 공부 엔진 연결 확인 (집 PC가 꺼져 있으면 안내 팝업) ──
  let engineChecked = false;
  async function checkEngine(force) {
    if (engineChecked && !force) return; engineChecked = true;
    const r = await Auth.call('/api/engine/status');
    const down = r.configured && !r.online;
    $('engChip').classList.toggle('on', !!down);
    if (force) { $('engineMsg').className = 'msg' + (down ? '' : ' ok'); $('engineMsg').textContent = down ? '아직 꺼져 있어요. 켠 뒤 1~2분 기다렸다가 다시 눌러 주세요' : '컴퓨터가 켜졌어요! 이제 맞춤 문제를 받을 수 있어요'; if (!down) setTimeout(engineClose, 1200); return; }
    if (down) engineOpen();
  }
  function engineOpen() { $('engineMsg').textContent = ''; $('engineBg').classList.add('open'); }
  function engineClose() { $('engineBg').classList.remove('open'); }
  window.WooahEngineDown = engineOpen;   // 엔진 호출이 실패할 때도 같은 팝업
  $('engineRetry').onclick = () => checkEngine(true);
  $('engineOk').onclick = engineClose; $('engineClose').onclick = engineClose;
  $('engineBg').onclick = e => { if (e.target === $('engineBg')) engineClose(); };
  $('engChip').onclick = engineOpen;

  // ── 음성: 집 PC 엔진 목소리(MeloTTS) → 안 되면 브라우저 음성 ──
  let voiceOk = 'speechSynthesis' in window, engineVoice = true, seq = 0, curAudio = null;
  const clips = new Map();
  function stopVoice() { seq++; try { speechSynthesis.cancel(); } catch (e) {} if (curAudio) { curAudio.pause(); curAudio = null; } }
  function browserSay(text) {
    if (!voiceOk) return;
    try { const u = new SpeechSynthesisUtterance(text); u.lang = 'ko-KR'; u.rate = 0.9; speechSynthesis.speak(u); } catch (e) { voiceOk = false; }
  }
  async function engineClip(text) {
    if (clips.has(text)) return clips.get(text);
    const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), 9000);
    try {
      const r = await Auth.raw('/api/tts', { method: 'POST', body: JSON.stringify({ text }), signal: ctrl.signal });
      if (!r.ok) { if (r.status === 503) engineVoice = false; return null; }
      const url = URL.createObjectURL(await r.blob()); clips.set(text, url); return url;
    } catch (e) { return null; } finally { clearTimeout(t); }
  }
  async function say(text) {
    if (!text) return;
    stopVoice(); const my = seq;
    if (engineVoice) {
      const url = await engineClip(text);
      if (my !== seq) return;                       // 그 사이 다른 문장을 읽기 시작함
      if (url) { curAudio = new Audio(url); curAudio.play().catch(() => browserSay(text)); return; }
    }
    browserSay(text);
  }

  // ── 로그인 연동 ──
  function onAuth() {
    if (!Auth.isReady()) return;
    if (Auth.isParent()) {
      $('gate').hidden = false; $('gateTitle').textContent = '보호자로 들어와 있어요';
      $('gateText').textContent = '공부는 아이 이름으로 들어와서 해요'; $('gateBtn').textContent = '아이로 바꾸기';
      $('gateBtn').onclick = async () => { await Auth.call('/api/logout', { method: 'POST' }); Auth.expired(); };
      return;
    }
    $('gateTitle').textContent = '로그인하고 공부해요!'; $('gateText').textContent = '내 이름을 고르면 공부한 기록이 저장돼요';
    $('gateBtn').textContent = '로그인하기'; $('gateBtn').onclick = () => Auth.login();
    if (Auth.user()) { $('gate').hidden = true; sel = null; st = null; load(); }
    else { $('gate').hidden = false; if (!$('quiz').hidden) { q = null; $('quiz').hidden = true; $('app').hidden = false; } $('done').hidden = true; }
  }
  $('gateBtn').onclick = () => Auth.login();
  document.addEventListener('wooah:auth', onAuth);
  document.addEventListener('keydown', e => {
    if ($('quiz').hidden || !$('done').hidden || document.querySelector('.modalbg.open')) return;
    const n = parseInt(e.key, 10); const bs = $('qChoices').querySelectorAll('.choice');
    if (n >= 1 && n <= bs.length) bs[n - 1].click();
  });
  onAuth();
})();
