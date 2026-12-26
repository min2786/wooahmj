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
  const saveSession = () => { if (q?.mode) return; try { q ? localStorage.setItem(skey(), JSON.stringify({ ...q, elapsed: q.elapsed + (Date.now() - q.t0) / 1000, t0: undefined })) : localStorage.removeItem(skey()); } catch (e) {} };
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
    checkEngine(); loadEngine(); loadCourse();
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
    // 인우는 연습 교재 없이 맞춤 공부만
    const onlyEngine = me === 'inwoo';
    document.querySelectorAll('.practice').forEach(e => e.hidden = onlyEngine);
    $('heroSub').textContent = onlyEngine ? '나에게 꼭 맞는 문제를 골라 풀어 봐요!' : '교재를 고르고 한 단원씩 차근차근 풀어 봐요!';
    $('engineOk').textContent = onlyEngine ? '알겠어요' : '연습 문제로 공부하기';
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

  // ── 휴대폰·태블릿: 문제 푸는 동안 화면 꺼짐 방지, 실수로 뒤로 밀었을 때 확인 ──
  let wake = null;
  async function keepAwake(on) {
    try {
      if (on && !wake && 'wakeLock' in navigator && document.visibilityState === 'visible') { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); }
      if (!on && wake) { await wake.release(); wake = null; }
    } catch (e) { wake = null; }
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && (!$('quiz').hidden || !$('nuri').hidden)) keepAwake(true); });
  function askLeave(text, onLeave) {
    if (document.querySelector('.leavebg')) return;
    const bg = document.createElement('div'); bg.className = 'modalbg open leavebg';
    bg.innerHTML = `<div class="modal leave"><div class="lv-ic">🤔</div><h2>그만할까요?</h2><p>${text}</p><div class="lv-bt"><button class="stay">계속 할래요</button><button class="go">그만할래요</button></div></div>`;
    document.body.append(bg);
    bg.querySelector('.stay').onclick = () => bg.remove();
    bg.querySelector('.go').onclick = () => { bg.remove(); onLeave(); };
  }
  // 맞춤 문제는 중간에 나가면 처음부터라서 확인, 연습 교재는 이어서 풀 수 있어서 바로 나감
  const quizBusy = () => q && q.mode && q.results.some(r => r !== null) && q.results.some(r => r === null);
  const nuriBusy = () => nu && nu.step > 0 && !nu.done.has(nu.sel);

  function openQuiz() {
    keepAwake(true);
    const girl = Auth.user() === 'ain';
    $('helperImg').hidden = girl; $('helperGirl').hidden = !girl;
    $('app').hidden = true; $('quiz').hidden = false; window.scrollTo(0, 0);
    if (history.state?.quiz !== true) history.pushState({ quiz: true }, '');
    $('qBack').textContent = q.mode ? '← 공부하기' : '← 단원 목록';
    if (q.mode) $('qTitle').textContent = q.title;
    else { const B = BOOKS[q.book]; $('qTitle').textContent = `${B.short} · ${q.unit}단원 ${B.units[q.unit - 1].title}`; }
    show();
  }
  function closeQuiz(fromPop) {
    keepAwake(false);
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
    const pic = $('qPic'); pic.hidden = !it.pic && !it.img && !it.picHtml;
    if (it.picHtml) pic.innerHTML = it.picHtml;
    else if (it.img) pic.innerHTML = `<img class="qimg" src="${esc(it.img)}" alt="">${it.pic ? `<span class="qtxt">${esc(it.pic)}</span>` : ''}`; else pic.textContent = it.pic;
    pic.className = 'qpic ' + it.picKind + (it.picKind === 'emoji' && [...it.pic].length > 9 ? ' long' : '') + (it.quiet ? ' quiet' : '');
    pic.style.fontSize = ''; if (!it.picHtml) fitPic(pic);
    $('qChoices').className = 'choices' + (it.choices.length && it.choices.every(c => !/[A-Za-z0-9가-힣ㄱ-ㅎㅏ-ㅣ]/.test(c)) ? ' emo' : '') + (it.choices.some(c => [...String(c)].length > (it.picKind === 'vishtml' ? 4 : 5)) ? ' long' : it.choices.length === 3 ? ' three' : '') + (it.choices.length === 2 ? ' two' : '') + (it.choices.every(c => /^[\u3131-\u318E]$/.test(c)) ? ' jamo' : '');
    // 모든 과목: 보기마다 🔊 (누르면 그 보기만 읽어 주고, 답으로 고르지는 않음)
    $('qChoices').innerHTML = it.choices.map((c, i) => `<button class="choice${EMOJI_ONLY(String(c)) ? ' emo' : ''}" data-i="${i}"><span class="ctx">${esc(c)}</span>${hasWords(c) && !it.noCsay ? `<span class="csay" role="button" tabindex="-1" aria-label="${i + 1}번 보기 듣기">🔊</span>` : ''}</button>`).join('');
    if (it.open) $('qChoices').innerHTML = `<button class="choice said" data-i="-1">🗣️ 소리 내어 말해 봤어요</button>`;
    $('qChoices').querySelectorAll('.choice').forEach(b => b.onclick = e => {
      if (e.target.closest('.csay')) { e.stopPropagation(); sigTap('replays'); const c = it.choices[+b.dataset.i]; it.clang === 'en' ? say(c, 'en') : say(speakChoice(c)); b.classList.remove('talk'); void b.offsetWidth; b.classList.add('talk'); return; }
      answer(b);
    });
    $('qFeed').hidden = true; $('qHelp').innerHTML = it.open && it.tips?.length ? '이렇게 말해 봐요<br>' + it.tips.map(t => '· ' + esc(t)).join('<br>') : it.warm ? `<span class="warmtag">몸풀기</span> ${esc(it.why || '')}` : it.helpText ? esc(it.helpText) : '';
    q.shownAt = performance.now();
    // 도움 단계: 먼저 알아보기 카드 (누르면 들려줌, 자동 재생 없음)
    if (it.teach) {
      $('qHelp').innerHTML = `<span class="teach"><b>먼저 알아봐요</b>${it.teach.show ? `<i class="tshow">${esc(it.teach.show)}</i>` : ''}${esc(it.teach.text_ko)}<button class="tsay" id="tSay">🔊 들어 보기</button></span>`;
      $('tSay').onclick = () => { sigTap('teach'); say(it.teach.speak, 'en'); };
    } else if (it.prereq) $('qHelp').innerHTML = `한 걸음 쉬운 것부터 해 봐요!<br><small>${esc(it.prereq)}를 위한 연습이에요</small>`;
    else if (it.type === 'order') $('qHelp').innerHTML = it.pic && it.pic !== '🔊 눌러서 들어요' ? '위에 <b>붙어 있는 문장</b>을 앞에서부터 읽으며, 낱말 카드를 차례로 눌러요<br>🔊로 들어도 돼요' : '🔊를 눌러 문장을 듣고, 낱말 카드를 차례로 눌러요<br><b>낱말과 낱말 사이는 한 칸 띄어요!</b>';
    if (it.type === 'order') renderOrder(it);
    q.tried = []; sigStart();
    stopVoice(); dots(); score();   // 자동 재생 안 함: 🔊나 문제 칸을 눌러야 읽어 줌
    if (it.lang === 'en') { prefetch([it.say, ...(it.clang === 'en' ? it.choices : []), ...(it.teach ? [it.teach.speak] : [])], 'en'); }
    else prefetch([it.say, ...(it.open || it.noCsay ? [] : it.choices.filter(hasWords).map(speakChoice))].map(t => t && speakText(t)));
  }
  const JAMO = { 'ㄱ': '기역', 'ㄴ': '니은', 'ㄷ': '디귿', 'ㄹ': '리을', 'ㅁ': '미음', 'ㅂ': '비읍', 'ㅅ': '시옷', 'ㅇ': '이응', 'ㅈ': '지읒', 'ㅊ': '치읓', 'ㅋ': '키읔', 'ㅌ': '티읕', 'ㅍ': '피읖', 'ㅎ': '히읗', 'ㄲ': '쌍기역', 'ㄸ': '쌍디귿', 'ㅃ': '쌍비읍', 'ㅆ': '쌍시옷', 'ㅉ': '쌍지읒' };
  const VOW = { 'ㅏ': '아', 'ㅐ': '애', 'ㅑ': '야', 'ㅒ': '얘', 'ㅓ': '어', 'ㅔ': '에', 'ㅕ': '여', 'ㅖ': '예', 'ㅗ': '오', 'ㅘ': '와', 'ㅙ': '왜', 'ㅚ': '외', 'ㅛ': '요', 'ㅜ': '우', 'ㅝ': '워', 'ㅞ': '웨', 'ㅟ': '위', 'ㅠ': '유', 'ㅡ': '으', 'ㅢ': '의', 'ㅣ': '이' };
  // 낱자(ㄱ, ㅏ)는 이름으로 읽기: ㄱ→기역, ㅏ→아, 'ㄱ + ㅏ'→기역 더하기 아
  const speakChoice = c => String(c).replace(/[ㄱ-ㅎㅏ-ㅣ]/g, ch => ' ' + (JAMO[ch] || VOW[ch] || ch) + ' ').replace(/\+/g, ' 더하기 ').replace(/→/g, ', 그다음 ').replace(/[?□]/g, '').replace(/\s+/g, ' ').trim();
  // 글자가 없는 그림(이모지)만 있는 보기에는 🔊를 달지 않음
  const hasWords = c => /[가-힣ㄱ-ㅎㅏ-ㅣA-Za-z0-9]/.test(String(c));
  // 그림이 칸 밖으로 나가면 글자 크기를 줄여서 맞춤
  function fitPic(pic) {
    if (pic.hidden) return;
    requestAnimationFrame(() => {
      let fs = parseFloat(getComputedStyle(pic).fontSize), n = 0;
      while ((pic.scrollWidth > pic.clientWidth + 1 || pic.scrollHeight > pic.clientHeight + 1) && fs > 18 && n++ < 30) { fs -= 4; pic.style.fontSize = fs + 'px'; }
    });
  }
  function dots() {
    $('qCount').textContent = `${q.idx + 1} / ${q.qs.length}`;
    $('qDots').innerHTML = q.results.map((r, i) => `<i class="${r === true ? 'ok' : r === false ? 'no' : i === q.idx ? 'cur' : ''}"></i>`).join('');
  }
  function score() {
    $('sOk').textContent = q.results.filter(r => r === true).length;
    $('sRe').textContent = q.missed.filter(Boolean).length;
    $('sSt').textContent = q.results.filter(r => r === null).length;
  }
  // 문장 만들기: 낱말 카드를 차례로 눌러 줄에 놓기 (누른 카드를 다시 누르면 빼기) → 띄어쓰기 연습
  function renderOrder(it, keep) {
    it.built = keep ? (it.built || []).slice(0, keep) : [];   // 틀렸을 때 앞에서부터 맞은 카드는 그대로 둠
    const box = $('qChoices'); box.className = 'choices order';
    const draw = () => {
      const full = it.built.length === it.choices.length;
      box.innerHTML = `<div class="obuild">${it.built.length ? it.built.map((k, j) => `<button class="ow placed" data-j="${j}">${esc(it.choices[k])}</button>`).join('') : '<span class="oph">여기에 낱말이 차례로 놓여요</span>'}</div>
        <div class="opool">${it.choices.map((c, k) => `<button class="ow" data-k="${k}"${it.built.includes(k) ? ' disabled' : ''}>${esc(c)}</button>`).join('')}</div>
        <div class="oact"><button class="ob2" id="oClear">↺ 처음부터</button><button class="choice ook" id="oOk"${full ? '' : ' disabled'}>다 놓았어요 ✓</button></div>`;
      box.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { if (q.results[q.idx] !== null) return; it.built.push(+b.dataset.k); say(it.choices[+b.dataset.k], 'en'); draw(); });
      box.querySelectorAll('[data-j]').forEach(b => b.onclick = () => { if (q.results[q.idx] !== null) return; it.built.splice(+b.dataset.j, 1); draw(); });
      $('oClear').onclick = () => { if (q.results[q.idx] !== null) return; it.built = []; draw(); };
      $('oOk').onclick = () => answer($('oOk'), it.built.map(k => it.choices[k]).join(' '));
    };
    draw();
  }
  async function answer(btn, val) {
    if (btn.disabled || q.results[q.idx] !== null || q.busy) return;
    // 잘못 누름 막기: 문제가 뜨고 0.5초 안의 터치는 받지 않음 (앞 문제에서 두 번 누른 손가락)
    if (val === undefined && performance.now() - (q.shownAt || 0) < 500) return;
    const it = q.qs[q.idx], pickv = val !== undefined ? val : it.open ? '' : it.choices[+btn.dataset.i];
    const q0 = q, idx0 = q.idx;
    let right, r = {};
    if (q.mode) {
      q.busy = true; btn.classList.add('wait');
      $('qChoices').classList.add('busy');
      r = it.warm ? await Auth.call('/api/engine/math/warm', { method: 'POST', body: { set: q.set, i: it.warmI, answer: pickv } })
        : await Auth.call(`/api/engine/${q.mode}/answer`, { method: 'POST', body: q.mode === 'math' ? { set: q.set, id: it.id, answer: pickv, hint_used: !!q.hinted[q.idx] } : { set: q.set, idx: q.idx, answer: pickv } });
      q0.busy = false; btn.classList.remove('wait'); $('qChoices').classList.remove('busy');
      if (q !== q0 || q.idx !== idx0) return;          // 그사이 다른 문제로 넘어갔거나 나갔으면 이 답은 버림
      if (r.status === 401) return Auth.expired();
      if (r.status === 503) { window.WooahEngineDown(); return; }
      if (r.error) { $('qHelp').textContent = '잠깐 문제가 생겼어요. 다시 눌러 주세요'; return; }
      right = r.is_correct;
      if (right && r.meaning) it.meaning = r.meaning;
      if (right && r.after) it.after = r.after;
      if (right && r.explain) it.explain = r.explain;
      if (r.first && r.level?.decision === 'promote') q.levelUp = r.level;
      if (!right && r.first) it.hint = [r.hint_ko, r.strategy_hint?.hint_ko && `${r.strategy_hint.representation ? '[' + r.strategy_hint.representation + '] ' : ''}${r.strategy_hint.hint_ko}`].filter(Boolean).join('\n') || it.hint;
    } else right = pickv === it.answer;
    const sg = sigNow(); if (sg) { sg.tries++; if (sg.first == null) sg.first = sigMs(sg); if (right && sg.total == null) sg.total = sigMs(sg); }
    // 실력 확인: 첫 답으로 끝 (틀려도 다시 고르지 않고 다음 문제로 · 다음 문제는 엔진이 골라 줌)
    if (q.mode === 'diag') {
      q.results[q.idx] = !!right; if (!right) q.missed[q.idx] = true;
      if (r.item) q.qs[q.idx + 1] = diagItem(r.item);
      btn.classList.add(right ? 'right' : 'nope');
      $('qChoices').querySelectorAll('.choice').forEach(b => b.disabled = true);
      const fb = $('qFeed'); fb.hidden = false; fb.className = 'feedback';
      $('qFeedText').textContent = right ? '🎉 정답이에요!' : '🙂 괜찮아요! 어려운 문제도 섞여 있어요. 다음 문제로 가요';
      $('qNext').textContent = q.idx === q.qs.length - 1 ? '결과 보기　›' : '다음 문제　›';
      say(right ? '정답이에요!' : '괜찮아요, 다음 문제로 가요');
      saveSession(); dots(); score(); $('qNext').focus(); return;
    }
    if (right) {
      q.results[q.idx] = !q.missed[q.idx];
      btn.classList.add('right');
      $('qChoices').querySelectorAll('.choice, .ow, .ob2').forEach(b => b.disabled = true);
      const fb = $('qFeed'); fb.hidden = false; fb.className = 'feedback';
      $('qFeedText').textContent = q.missed[q.idx] ? '👏 맞았어요! 다시 도전해서 해냈어요' : '🎉 정답이에요! 정말 잘했어요';
      if (it.follow) $('qHelp').innerHTML = `🗣️ <b>말해 볼까요?</b><br>${esc(it.follow)}`;
      if (it.meaning) $('qHelp').innerHTML = `🔤 <b>${esc(it.meaning)}</b>`;
      if (it.explain) $('qHelp').innerHTML = `💡 ${esc(it.explain)}`;
      $('qNext').textContent = q.idx === q.qs.length - 1 ? '결과 보기　›' : '다음 문제　›';
      if (it.lang === 'en') say(it.after || it.say, 'en'); else say(q.missed[q.idx] ? '맞았어요!' : '정답이에요!');
      saveSession(); dots(); score(); $('qNext').focus();
    } else {
      q.missed[q.idx] = true;
      btn.classList.add('nope'); btn.disabled = true;
      const fb = $('qFeed'); fb.hidden = false; fb.className = 'feedback retry';
      $('qFeedText').textContent = '🤔 다시 한번 골라 볼까요?'; $('qNext').textContent = '힌트 보기';
      $('qHelp').innerText = it.hint; if (q.mode) q.hinted[q.idx] = true;
      // 실수(±1·±10)로 보이면 다시 고르기만, 두 번 틀리거나 원리를 모를 때 나오는 답이면 '같이 해 볼래요'
      if (q.mode === 'math' && !it.warm && it.format === 'equation' && !q.ladUsed) {
        it.wrongs = (it.wrongs || 0) + 1;
        if (it.wrongs >= 2 || r.ladder_now) offerLadder(it);
      }
      if (it.type === 'order') {
        const k = r.keep || 0;
        $('qFeedText').textContent = k ? `👍 앞의 ${k}장은 맞았어요! 그다음 낱말만 다시 찾아봐요` : '🤔 첫 낱말부터 다시! 대문자로 시작하는 카드가 맨 앞이에요';
        setTimeout(() => { if (q && q.qs[q.idx] === it && q.results[q.idx] === null) renderOrder(it, k); }, 900);
      }
      saveSession(); score();
    }
  }
  $('qNext').onclick = () => {
    if (!q || q.busy) return;                           // 답을 확인하는 중에는 넘어가지 않음 (연타로 멈춤 방지)
    if (q.ladOffer) return startLadder();
    if (q.results[q.idx] === null) { $('qHelp').innerText = q.qs[q.idx].hint; return; }
    if (q.idx === q.qs.length - 1) return q.mode ? engineFinish() : finish();
    q.idx++; saveSession(); show();
  };
  $('qHint').onclick = () => { if (q.mode) { q.hinted[q.idx] = true; sigTap('hint'); } $('qHelp').innerText = q.qs[q.idx].hint; say(q.qs[q.idx].hint); };
  $('qSay').onclick = () => { sigTap('replays'); say(q.qs[q.idx].say); };
  // 문제 그림(색 사각형) 전체를 눌러도 문제를 읽어 줌 · 손·펜으로 짚으며 세는 그림(수 세기·표·길이·돈·수 배열)은 소리 없음
  const sayQ = () => { if (!q || q.qs[q.idx].quiet) return; sigTap('replays'); say(q.qs[q.idx].say, q.qs[q.idx].lang); const p = $('qPic'); p.classList.remove('talk'); void p.offsetWidth; p.classList.add('talk'); };
  $('qPic').onclick = sayQ;
  $('qPic').onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); sayQ(); } };
  $('qBack').onclick = () => quizBusy() ? askLeave('지금 그만하면 이 문제는 처음부터 다시 풀어야 해요.', () => closeQuiz(false)) : closeQuiz(false);
  window.addEventListener('popstate', () => {
    if ($('quiz').hidden) return;
    if (quizBusy() && $('done').hidden) {   // 옆으로 밀어 뒤로 가기를 실수로 했을 수 있음
      history.pushState({ quiz: true }, '');
      askLeave('지금 그만하면 이 문제는 처음부터 다시 풀어야 해요.', () => closeQuiz(false));
      return;
    }
    closeQuiz(true);
  });

  async function finish() {
    if (q.finishing) return; q.finishing = true;
    const correct = q.results.filter(r => r === true).length;
    const seconds = Math.round(q.elapsed + (Date.now() - q.t0) / 1000);
    const wrong = q.qs.filter((_, i) => q.results[i] !== true).map(x => x.prompt + ' → ' + x.answer);
    const unit = q.unit, book = q.book;
    $('dTitle').innerHTML = `${unit}단원 <em>완료!</em>`;
    $('dScore').textContent = `${correct}/${N}`;
    $('dTime').textContent = seconds >= 60 ? `${Math.round(seconds / 60)}분` : `${seconds}초`;
    $('dStars').textContent = '…'; $('dGain').textContent = '…'; $('dMsg').textContent = '기록을 저장하고 있어요'; $('dEarn').hidden = true;
    $('dLevel').hidden = true; $('dRetry').hidden = false; $('dRetry').textContent = '다시 풀기';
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
        : P.why === 'saving' ? `🐷 +${(P.unit_x10 || 0) / 10}P 모았어요! <small>0.5P가 모이면 통장에 들어가요 (지금 ${(P.carry_x10 || 0) / 10}P)</small>`
        : P.why === 'already' ? `🔁 이 단원 포인트는 오늘 이미 받았어요 <small>다른 단원을 마치면 또 받아요</small>`
        : P.why === 'fast' ? '🐢 너무 빨리 풀었어요 <small>천천히 다시 풀면 포인트를 받아요</small>'
        : P.why === 'course_first' ? '🗺️ 오늘의 코스를 먼저 마치면 포인트를 받아요'
        : P.why === 'course_done' ? '🗺️ 오늘의 코스를 모두 마쳤어요!'
      : P.why === 'course_total' ? '🗺️ 코스 한 칸을 마쳤어요! <small>오늘의 코스를 다 마치면 포인트를 한 번에 받아요</small>'
        : P.why === 'free_cap' ? '🌙 오늘 자유 공부 포인트를 다 모았어요 <small>내일 또 받아요</small>'
        : `별 1개 이상 받으면 포인트를 받아요 <small>5문제 이상 맞혀 봐요</small>`;
    } else e.hidden = true;
    courseNews(r);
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


  // ── 오늘의 공부 코스 ──
  let co = null;
  async function loadCourse() {
    const r = await Auth.call('/api/course');
    if (r.status === 401) return;
    co = r.error ? null : r;
    renderCourse();
  }
  const TAGS = { ch: 'ch', nw: 'nw', lk: 'lk' };
  function renderCourse() {
    const c = $('courseCard'), fh = $('freeHead'), on = !!(co && co.required && co.slots.length);
    c.hidden = !on; fh.hidden = !on;
    document.body.classList.toggle('clock', on && !co.complete);
    if (!on) return;
    const f = Auth.fmt, ain = Auth.user() === 'ain', cur = co.slots.findIndex(x => !x.done);
    const path = co.slots.map((x, i) => `<span class="${x.done ? 'on' : i === cur ? 'cur' : ''}">${i + 1}</span><i class="${x.done ? 'on' : ''}"></i>`).join('') + `<span class="gift">${co.complete ? '🎉' : '🎁'}</span>`;
    const slot = (x, i) => `<div class="cslot${x.done ? ' done' : ''}">${x.done ? '<span class="stamp">✓ 완료</span>' : ''}<span class="ctag ${TAGS[x.tag] || 'nw'}">${esc(x.label)}${x.tag === 'ch' && co.rules.challenge_x2 ? ` · +${f(co.rules.challenge_x2)}P` : ''}</span>
      <span class="cic">${esc(x.icon)}</span><b>${esc(x.title)}</b><small>${esc(x.sub || '')}</small>
      <button class="cgo" data-ci="${i}" ${x.done ? 'disabled' : ''}>${x.done ? `다 했어요 ${x.stars ? '⭐'.repeat(x.stars) : ''}` : '시작하기 ›'}</button></div>`;
    c.innerHTML = `<div class="chead"><span class="flag">🗺️</span><div><h3>오늘의 <em>${ain ? '놀이' : '공부'} 코스</em></h3><p>${co.complete ? '다 했어요! 정말 멋져요' : `${co.total}칸을 다 하면 보너스! 순서는 마음대로 골라요`}</p></div><div class="cprog"><b>${co.done} / ${co.total}</b><small>칸 완료</small></div></div>
      <div class="cpath">${path}</div><div class="cslots n${co.slots.length}">${co.slots.map(slot).join('')}</div>
      ${co.complete ? `<div class="cdone">🎉 완주 보너스 ${co.bonus_granted ? `+${f(co.rules.course_bonus_x2)}P 받았어요!` : ''} 이제 자유 공부가 열렸어요</div>`
        : `<div class="cbonus">🎁 코스를 다 마치면 <b>완주 보너스 +${f(co.rules.course_bonus_x2)}P</b> · 그다음 <b>자유 공부</b>가 열려요</div>`}`;
    fh.innerHTML = co.complete ? `<h4 class="open">🔓 자유 공부 <small>오늘 자유 공부 포인트 ${f(co.free_today_x2)}P / ${f(co.rules.free_cap_x2)}P</small></h4>`
      : `<h4>🔒 자유 공부 <small>오늘의 코스를 마치면 열려요 (${co.total - co.done}칸 남음)</small></h4>`;
    c.querySelectorAll('[data-ci]').forEach(b => b.onclick = () => startSlot(co.slots[+b.dataset.ci], b));
  }
  function startSlot(x, btn) {
    if (x.kind === 'math') return startMath(x.key, btn);
    if (x.kind === 'diag') return startDiag(btn);
    if (x.kind === 'kor') return startKor(x.key, btn);
    if (x.kind === 'eng') return startEng(x.key, btn);
    if (x.kind === 'nuri') return startNuri(btn);
    if (x.kind === 'dict') return startDict(btn);
    if (x.kind === 'write') return startWrite(x.key, btn);
    if (x.kind === 'play') { const [sj, un] = x.key.split('.'); return startPlay(sj, un, btn); }
    if (x.kind === 'book') { const [b, u] = x.key.split('.'); sel = b; if (!unlocked(b, +u)) { alert('앞 단원을 먼저 마쳐요'); return; } start(b, +u); }
  }
  // 끝낸 뒤 코스 소식 (도전 보너스·완주 보너스·너무 빨랐을 때)
  function courseNews(r) {
    const f = Auth.fmt, out = [];
    if (r.fast) out.push('🐢 너무 빨리 풀었어요. 천천히 다시 풀면 포인트를 받아요');
    if (r.challenge?.gained_x2) out.push(`💪 도전 보너스 +${f(r.challenge.gained_x2)}P`);
    if (r.course_bonus?.gained_x2) out.push(`🎁 오늘의 코스 완주! +${f(r.course_bonus.gained_x2)}P · 자유 공부가 열렸어요`);
    else if (r.course && !r.course.complete && !r.fast && r.course.done) out.push(`🗺️ 코스 ${r.course.done} / ${r.course.total}칸 완료`);
    const e = $('dEarn');
    if (out.length) { e.hidden = false; e.innerHTML += `<div class="cnews">${out.map(esc).join('<br>')}</div>`; }
    loadCourse();
  }

  // ── 엔진 맞춤 공부 (인우: 수학 단계·국어 주제 / 아인: 오늘의 놀이) ──
  let em = null, emBusy = false;
  async function loadEngine() {
    const r = await Auth.call('/api/engine/me');
    if (r.status === 401) return;
    em = r.status === 200 ? r : { off: r.status === 503, err: r.error };
    renderEngine();
  }
  const offHtml = () => `<div class="engoff"><img src="/img/robot.png" alt=""><div><b>집 컴퓨터가 꺼져 있어서 맞춤 공부를 쉬고 있어요</b><p>엄마·아빠에게 집 컴퓨터를 켜 달라고 말해 주세요.${Auth.user() === 'inwoo' ? ' 켜지면 바로 공부할 수 있어요!' : ' 그동안 아래 교재로 공부할 수 있어요!'}</p></div><button class="eretry" id="engRe">다시 확인</button></div>`;
  function renderEngine() {
    const c = $('engCard'), b = $('engBody');
    if (!em || (!em.kind && !em.off)) { c.hidden = true; return; }
    c.hidden = false; c.classList.toggle('plain', em.kind === 'grade');
    if (em.off) { b.innerHTML = offHtml(); $('engRe').onclick = () => { b.innerHTML = '<p class="eload">확인하는 중…</p>'; loadEngine(); checkEngine(true); }; return; }
    if (em.kind === 'nuri') {
      b.innerHTML = `<div class="nurigo"><img src="/img/creative.png" alt=""><div><b>엄마·아빠랑 하는 오늘의 놀이</b><p>놀이를 하나 끝까지 하면 <em>⭐ ${Auth.fmt(em.nuri_x2)}P</em>를 받아요${em.today_done ? ` · 오늘 ${em.today_done}개 했어요` : ''}</p></div><button class="egbtn" id="nuriGo">🎈 놀이 받기</button></div>`;
      b.insertAdjacentHTML('beforeend', playSection('read', '한글 읽기', '📖', '글자를 듣고 고르기 · 낱말 읽고 그림 고르기 · 6문제', em.read, true)
        + (em.write ? `<section class="subjc newsec insmall"><div class="shead"><span class="engic ps-write">✏️</span><div><h4><em class="p-write">한글 쓰기</em></h4><p>펜으로 3글자 · 따라 → 보고 → 가리고 → 듣고</p></div></div>
          <div class="engunits">${em.write.map(x => `<button class="kt eu" data-wu="${esc(x.unit)}"><i class="e">${esc(x.icon)}</i><span class="kn">${esc(x.title)}</span></button>`).join('')}</div></section>` : '')
        + playSection('num', '수 놀이', '🔢', '세어 보기 · 수의 순서 · 더 큰 수 · 모으기·가르기 · 6문제', em.num, true)
        + engSection(true) + speakSection(true) + playSection('story', '이야기 듣기', '📚', '짧은 이야기를 듣고 그림을 골라요 · 4문제', em.story, true));
      $('nuriGo').onclick = startNuri; bindEng(b); bindPlay(b); if ($('speakGo')) $('speakGo').onclick = () => startSpeak($('speakGo')); b.querySelectorAll('[data-wu]').forEach(x => x.onclick = () => startWrite(x.dataset.wu, x)); return;
    }
    // 인우: 수학(위) · 국어(아래) 두 칸
    const lv = em.levels || {}, N = em.ladder.length;
    const TILE = { addition: ['+', 't-add', '덧셈'], subtraction: ['−', 't-sub', '뺄셈'], mixed: ['±', 't-mix', '섞어서'] };
    if (lv.multiplication) TILE.multiplication = ['×', 't-mul', '곱셈구구'];   // 보호자가 선행을 허용했을 때만
    const tile = t => {
      const [sym, cls, name] = TILE[t], L = lv[t], idx = L?.index ?? -1, LD = L?.ladder || em.ladder;
      const info = t === 'mixed' ? '<span class="lv mixlv">덧셈 + 뺄셈</span>' : idx >= 0
        ? `<span class="lv">${idx + 1}단계 <small>${esc(LD[idx])}</small></span><div class="steps6">${LD.map((_, i) => `<i class="${i < idx ? 'on' : i === idx ? 'cur' : ''}"></i>`).join('')}</div>`
        : `<span class="lv new">${L?.start >= 0 ? `${L.start + 1}단계 · ${esc(LD[L.start])}부터 시작해요` : '처음 시작해요'}</span><div class="steps6">${'<i></i>'.repeat(LD.length)}</div>`;
      return `<button class="mtile ${cls}" data-t="${t}"><span class="top"><span class="sym">${sym}</span><b>${name}</b></span><span class="mid">${info}</span><span class="go2">풀기 ›</span></button>`;
    };
    const GROUPS = [['듣기·말하기', '#ff8266', /^\[2국01/], ['읽기', '#5aa9e6', /^\[2국02/], ['쓰기·한글', '#7ab52b', /^\[2국0[34]/], ['이야기·표현', '#a975d4', /^\[2국0[56]/]];
    // 오늘 추천: 엔진이 본 '다시 해 볼 것'(약점) → '복습할 때' → 아직 안 한 주제 순
    const rec = (em.kor.find(k => k.rec === 'weak') || em.kor.find(k => k.rec === 'due') || em.kor.find(k => !k.done && !k.open)
      || em.kor.reduce((a, k) => k.done < a.done ? k : a, em.kor[0])).key;
    const kt = k => `<button class="kt${k.key === rec ? ' rec' : ''}" data-k="${esc(k.key)}"><i class="e">${esc(k.icon)}</i><span class="kn">${esc(k.title)}</span>${k.key === rec ? '<span class="r">오늘 추천</span>' : k.rec ? `<span class="r2">${k.rec === 'weak' ? '다시 해 봐요' : '복습할 때'}</span>` : k.done ? `<span class="d">✓ ${k.done}번</span>` : k.open ? '<span class="speak">말해 보기</span>' : ''}</button>`;
    b.innerHTML = `<p class="enginfo on">🖥️ 집 컴퓨터 켜짐 · 나에게 맞는 문제가 나와요</p>
      <section class="subjc"><div class="shead"><img src="/img/math.png" alt=""><div><h4><em class="m">수학</em> 계산 연습</h4><p>10문제씩 · 잘하면 다음 단계로 올라가요</p></div></div>
      <div class="mtiles">${Object.keys(TILE).map(tile).join('')}</div></section>
      <section class="subjc"><div class="shead"><img src="/img/kor.png" alt=""><div><h4><em class="k">국어</em> 주제 고르기</h4><p>주제 하나에 5문제 · <span class="speak">말해 보기</span>는 소리 내어 답해요</p></div></div>
      <div class="kcols">${GROUPS.map(([g, c, re]) => `<div class="kgroup"><h5><span style="background:${c}"></span>${g}</h5>${em.kor.filter(k => re.test(k.key)).map(kt).join('')}</div>`).join('')}</div></section>
      ${retrySection()}${engSection(false)}${speakSection()}
      <section class="subjc newsec"><div class="shead"><span class="engic dic">✏️</span><div><h4><em class="d">받아쓰기</em></h4><p>하루 5문장 · 듣고 공책에 쓰고, 정답을 보며 어절마다 체크해요</p></div><button class="dictgo" id="dictGo">✏️ 받아쓰기 시작</button></div></section>
      ${playSection('life', '생활 수학', '🕐', '시계 보기 · 돈 세기 · 길이 비교 · 6문제', em.life)}
      ${playSection('wise', '슬기로운 생활', '🌱', '학교 · 사람들 · 우리나라 · 탐험 · 6문제', em.wise)}`;
    bindEng(b); bindPlay(b); $('dictGo').onclick = () => startDict($('dictGo'));
    if ($('retryGo')) $('retryGo').onclick = () => startRetry($('retryGo'));
    if ($('speakGo')) $('speakGo').onclick = () => startSpeak($('speakGo'));
    b.querySelectorAll('[data-t]').forEach(x => x.onclick = () => startMath(x.dataset.t, x));
    b.querySelectorAll('[data-k]').forEach(x => x.onclick = () => startKor(x.dataset.k, x));
  }
  // ── 새 과목 칸 (생활 수학·슬기로운 생활·이야기 듣기) ──
  function playSection(subj, name, icon, sub, units, small) {
    if (!units) return '';
    return `<section class="subjc newsec${small ? ' insmall' : ''}"><div class="shead"><span class="engic ps-${subj}">${icon}</span><div><h4><em class="p-${subj}">${name}</em></h4><p>${sub}</p></div></div>
      <div class="engunits">${units.map(x => `<button class="kt eu" data-ps="${subj}" data-pu="${esc(x.unit)}"><i class="e">${esc(x.icon)}</i><span class="kn">${esc(x.title)}</span>${x.rec ? `<span class="r2">${x.rec === 'weak' ? '다시 해 봐요' : '복습할 때'}</span>` : ''}</button>`).join('')}</div></section>`;
  }
  function bindPlay(b) { b.querySelectorAll('[data-ps]').forEach(x => x.onclick = () => startPlay(x.dataset.ps, x.dataset.pu, x)); }
  function clockSvg(h, m) {
    const nums = Array.from({ length: 12 }, (_, i) => { const a = (i + 1) * Math.PI / 6; return `<text x="${85 + 62 * Math.sin(a)}" y="${91 - 62 * Math.cos(a)}">${i + 1}</text>`; }).join('');
    const ticks = Array.from({ length: 60 }, (_, i) => { const a = i * Math.PI / 30, r1 = i % 5 ? 74 : 70; return `<line x1="${85 + r1 * Math.sin(a)}" y1="${85 - r1 * Math.cos(a)}" x2="${85 + 78 * Math.sin(a)}" y2="${85 - 78 * Math.cos(a)}" stroke="#d9b9a3" stroke-width="${i % 5 ? 1 : 2.5}"/>`; }).join('');
    const ha = ((h % 12) + m / 60) * Math.PI / 6, ma = m * Math.PI / 30;
    return `<svg class="clock" viewBox="0 0 170 170" aria-label="시계"><circle cx="85" cy="85" r="80" fill="#fff" stroke="#e8c9b4" stroke-width="5"/>${ticks}<g class="cn">${nums}</g>
      <line x1="85" y1="85" x2="${85 + 40 * Math.sin(ha)}" y2="${85 - 40 * Math.cos(ha)}" stroke="#e85e3f" stroke-width="8" stroke-linecap="round"/>
      <line x1="85" y1="85" x2="${85 + 62 * Math.sin(ma)}" y2="${85 - 62 * Math.cos(ma)}" stroke="#3a7bd5" stroke-width="5" stroke-linecap="round"/><circle cx="85" cy="85" r="6" fill="#56280f"/></svg>`;
  }
  function visualHtml(v) {
    if (!v) return '';
    if (v.kind === 'clock') return `<div class="vis">${clockSvg(v.h, v.m)}<small>빨강 = 짧은 바늘(시) · 파랑 = 긴 바늘(분)</small></div>`;
    if (v.kind === 'money') return `<div class="vis coins">${v.items.map(x => x >= 1000 ? `<span class="bill">${x}원</span>` : `<span class="coin${x >= 500 ? '' : ' s'}">${x}</span>`).join('')}</div>`;
    if (v.kind === 'length') return `<div class="vis bars">${v.bars.map(b => `<div class="lbar"><span class="li">${esc(b.icon)} ${esc(b.label)}</span><span class="lt">${'<i></i>'.repeat(b.units)}</span></div>`).join('')}<small>한 칸씩 세어 봐요</small></div>`;
    if (v.kind === 'seq') return `<div class="vis seqv">${v.items.map(x => `<span class="${x === '?' ? 'qm' : /^\d+$/.test(x) ? 'n' : 'e'}">${esc(x)}</span>`).join('')}</div>`;
    if (v.kind === 'chart') { const mk = new Set((v.mark || []).map(([r, c]) => r + ',' + c));
      return `<div class="vis chartv">${v.rows.map((row, r) => row.map((n, c) => `<span class="${mk.has(r + ',' + c) ? 'mk' : ''}${v.hole && v.hole[0] === r && v.hole[1] === c ? ' qm' : ''}">${v.hole && v.hole[0] === r && v.hole[1] === c ? '?' : n}</span>`).join('')).join('')}</div>`; }
    if (v.kind === 'word') return `<div class="vis wordv">${esc(v.text)}</div>`;
    if (v.kind === 'count') { const ten = `<span class="ten">${esc(v.emoji).repeat(10)}</span>`;
      return `<div class="vis countv">${ten.repeat(Math.floor(v.n / 10))}${v.n % 10 ? `<span class="ones">${esc(v.emoji).repeat(v.n % 10)}</span>` : ''}<small>한 줄에 10개씩</small></div>`; }
    if (v.kind === 'split') return `<div class="vis splitv"><span class="tot">${v.total}</span><span class="legs"><i></i><i></i></span><span class="parts"><b>${v.part}</b><b class="qm">?</b></span></div>`;
    if (v.kind === 'scene') return `<div class="vis scene">${esc(v.emoji)}</div>`;
    if (v.kind === 'story') return `<div class="vis story"><span class="se">${esc(v.emoji)}</span><p>${esc(v.text)}</p></div>`;
    return '';
  }
  async function startPlay(subj, unit, btn) {
    const r = await engStart('/api/engine/play/start', { subject: subj, unit }, btn); if (!r) return;
    const name = { life: '생활 수학', wise: '슬기로운 생활', story: '이야기 듣기', read: '한글 읽기', num: '수 놀이' }[subj];
    engQuiz('play', r.set, subj === 'story' ? name : `${name} · ${r.title}`, r.items.map(x => ({ helpText: subj === 'story' ? '그림을 누르면 이야기를 들려줘요 🔊' : null,
      prompt: x.prompt, picHtml: visualHtml(x.visual), picKind: 'vishtml', quiet: QUIET_VIS.has(x.visual?.kind), choices: x.choices, say: x.speak, teach: x.teach, support: x.support, noCsay: !!x.no_choice_tts,
      hint: x.teach?.text_ko || (subj === 'story' ? '🔊를 눌러 이야기를 다시 들어 봐요' : '천천히 다시 보고 골라 봐요') })), { subject: subj, unit });
  }

  // ── 받아쓰기: 듣기 → 공책에 쓰기 → 정답 보고 어절 체크 → 틀린 낱말 다시(보고·가리고·쓰고·확인) ──
  let dq = null;
  async function startDict(btn) {
    const r = await engStart('/api/engine/dict/start', {}, btn); if (!r) return;
    dq = { ...r, idx: 0, phase: 'listen', marks: [], res: [], t0: Date.now(), ccc: null };
    $('app').hidden = true; $('dict').hidden = false; window.scrollTo(0, 0); keepAwake(true);
    if (history.state?.dict !== true) history.pushState({ dict: true }, '');
    renderDict();
  }
  function renderDict() {
    const it = dq.items[dq.idx], n = dq.items.length, R = dq.rules;
    $('dTop').innerHTML = `${dq.level}급${dq.level_title && dq.level_title !== dq.level + '급' ? ' · ' + esc(dq.level_title) : ''}${dq.source === 'school' ? ' <small>학교 급수표</small>' : ''} <span class="dprog">${dq.idx + 1} / ${n}</span>`;
    const box = $('dBox');
    if (dq.phase === 'listen') {
      box.innerHTML = `<span class="step">${dq.idx + 1}번 문장${it.review ? ' · 복습' : ''}</span>
        <div class="dplay"><button class="bigsay" id="dSay" aria-label="문장 듣기">🔊</button><p>눌러서 듣고 <b>공책에</b> 써요 · 몇 번 들어도 괜찮아요</p>
        <div class="dbtns"><button id="dSlow">🐢 천천히 듣기</button><button id="dAgain">🔁 한 번 더</button></div></div>
        <div class="notebook"><i>✏️ 공책에 ${dq.idx + 1}번을 써요</i></div><button class="dgo" id="dShow">다 썼어요 · 정답 보기 ›</button>`;
      $('dSay').onclick = $('dAgain').onclick = () => say(it.text);
      $('dSlow').onclick = () => say(it.words.map(w => w.w.replace(/[.,?!]/g, '')).join(', '));
      $('dShow').onclick = () => { dq.phase = 'check'; dq.marks = it.words.map(() => null); stopVoice(); renderDict(); };
      return;
    }
    if (dq.phase === 'check') {
      box.innerHTML = `<span class="step">${dq.idx + 1}번 · 내가 맞게 쓴 어절에 ⭕, 틀린 어절에 ❌</span><p class="dsent">"${esc(it.text)}"</p>
        <div class="dwords">${it.words.map((w, i) => { const k = w.rules.find(x => x !== 'plain'); return `<div class="dw ${dq.marks[i] === true ? 'ok' : dq.marks[i] === false ? 'no' : ''}"><b>${esc(w.w)}</b>${k ? `<span class="dr">${esc(R[k].name)}</span>` : ''}${w.pron ? `<span class="dp">[${esc(w.pron)}]</span>` : ''}
          <div class="dmk"><button data-i="${i}" data-v="1" aria-label="맞음">⭕</button><button data-i="${i}" data-v="0" aria-label="틀림">❌</button></div></div>`; }).join('')}</div>
        <p class="dnote">[ ] 안은 대략 이렇게 소리 나요 · 보호자와 함께 체크해도 좋아요</p>
        <button class="dgo" id="dCheck" ${dq.marks.every(x => x !== null) ? '' : 'disabled'}>체크 끝 ›</button>`;
      box.querySelectorAll('[data-i]').forEach(b => b.onclick = () => { dq.marks[+b.dataset.i] = b.dataset.v === '1'; renderDict(); });
      $('dCheck').onclick = async () => {
        $('dCheck').disabled = true;
        const r = await Auth.call('/api/engine/dict/mark', { method: 'POST', body: { set: dq.set, idx: dq.idx, marks: dq.marks } });
        if (r.status === 401) return Auth.expired();
        if (r.status === 503) { window.WooahEngineDown(); $('dCheck').disabled = false; return; }
        if (r.error && r.error !== 'already') { alert('저장하지 못했어요. 다시 눌러 주세요'); $('dCheck').disabled = false; return; }
        dq.res[dq.idx] = r; dq.levelUp = r.level_up || dq.levelUp;
        if (r.wrong?.length) { dq.phase = 'fix'; dq.ccc = { list: r.wrong, wi: 0, step: 0, similar: r.similar || {} }; say('틀린 낱말을 한 번 더 연습해 봐요'); }
        else { dq.phase = 'good'; say('모두 맞았어요! 정말 잘했어요!'); }
        renderDict();
      };
      return;
    }
    if (dq.phase === 'good') {
      box.innerHTML = `<div class="dgood">🎉 ${dq.idx + 1}번 모두 맞았어요!</div><button class="dgo" id="dNext2">${dq.idx + 1 < n ? '다음 문장 ›' : '결과 보기 ›'}</button>`;
      $('dNext2').onclick = nextDict; return;
    }
    // fix: 보고 → 가리고 → 쓰고 → 확인
    const c = dq.ccc, w = c.list[c.wi], k = w.rules.find(x => x !== 'plain'), word = w.w.replace(/[.,?!]/g, '');
    const steps = [['① 보고 읽기', word, '소리 내어 읽어요'], ['② 가리기', '', '눈을 감고 떠올려요'], ['③ 공책에 쓰기', '✏️', '3번 써요'], ['④ 맞춰 보기', word, '같으면 끝!']];
    box.innerHTML = `<span class="step">다시 연습 · ${c.wi + 1} / ${c.list.length}</span>
      <div class="ccc">${steps.map((s2, i) => `<div class="${i === c.step ? 'cur' : i < c.step ? 'did' : ''}">${s2[0]}<b class="${i === 1 && c.step >= 1 ? 'cover' : ''}">${i <= c.step || i === 2 ? esc(s2[1] || word) : '?'}</b>${s2[2]}</div>`).join('')}</div>
      ${k ? `<div class="tipbox">💡 <b>${esc(R[k].name)}</b> — ${esc(R[k].tip)}</div>` : ''}
      ${c.similar[w.w]?.length ? `<div class="tipbox sim">비슷한 낱말도 같이 읽어 봐요: <b>${c.similar[w.w].map(esc).join(' · ')}</b></div>` : ''}
      <div class="tipbox blue">🗓️ 이 낱말은 며칠 뒤에 다시 불러 줄게요</div>
      <div class="dbtns"><button id="cSay">🔊 낱말 듣기</button><button class="dgo inl" id="cNext">${c.step < 3 ? '다음 단계 ›' : c.wi + 1 < c.list.length ? '다음 낱말 ›' : dq.idx + 1 < n ? '다음 문장 ›' : '결과 보기 ›'}</button></div>`;
    $('cSay').onclick = () => say(word);
    $('cNext').onclick = () => { if (c.step < 3) { c.step++; renderDict(); } else if (c.wi + 1 < c.list.length) { c.wi++; c.step = 0; renderDict(); } else nextDict(); };
  }
  function nextDict() {
    if (dq.idx + 1 < dq.items.length) { dq.idx++; dq.phase = 'listen'; renderDict(); return; }
    finishDict();
  }
  async function finishDict() {
    const seconds = Math.round((Date.now() - dq.t0) / 1000), done = dq;
    $('dTitle').innerHTML = `받아쓰기 <em>완료!</em>`; $('dStars').textContent = '…'; $('dGain').textContent = '…'; $('dMsg').textContent = '기록을 저장하고 있어요';
    $('dEarn').hidden = true; $('dLevel').hidden = true; $('dTime').textContent = seconds >= 60 ? `${Math.round(seconds / 60)}분` : `${seconds}초`; $('done').hidden = false;
    const r = await Auth.call('/api/engine/finish', { method: 'POST', body: { set: done.set, seconds } });
    if (r.status === 401) { $('done').hidden = true; return Auth.expired(); }
    if (!r.ok) { $('dStars').textContent = '⚠️'; $('dMsg').textContent = '기록을 저장하지 못했어요'; $('dGain').textContent = '-'; return; }
    $('dScore').textContent = `${r.correct}/${r.total} 어절`;
    $('dStars').innerHTML = '★'.repeat(r.stars) + `<span class="off">${'★'.repeat(3 - r.stars)}</span>`; $('dGain').textContent = `★${r.stars}`;
    $('dMsg').textContent = r.correct === r.total ? '모두 맞았어요! 최고예요!' : '틀린 낱말은 며칠 뒤에 다시 연습해요. 잘했어요!';
    if (done.levelUp) { $('dLevel').hidden = false; $('dLevel').innerHTML = `🎉 ${done.levelUp.to}급으로 올라갔어요!<small>${esc(done.levelUp.title)}</small>`; }
    showEarn(r.points, '어절의 절반 이상 맞히면 포인트를 받아요'); courseNews(r);
    $('dNext').hidden = false; $('dNext').textContent = '공부하기로 ›'; $('dNext').onclick = () => closeDict(false);
    $('dRetry').hidden = true;
    say(r.stars >= 1 ? '받아쓰기 끝! 잘했어요!' : '조금씩 늘고 있어요!');
  }
  function closeDict(fromPop) {
    keepAwake(false); stopVoice(); dq = null; $('dict').hidden = true; $('done').hidden = true; $('dRetry').hidden = false; $('app').hidden = false;
    if (!fromPop && history.state?.dict) history.back();
    load();
  }
  $('dBack').onclick = () => dq && dq.res.length < dq.items.length ? askLeave('받아쓰기를 다 하면 포인트를 받아요. 그래도 그만할까요?', () => closeDict(false)) : closeDict(false);
  window.addEventListener('popstate', () => { if (!$('dict').hidden) closeDict(true); });

  // ── 아인 한글 쓰기: 보기 → 따라 1번 → 보고 → 가리고(기억) → 듣고 · 펜 획을 바로 판단 ──
  const WCOL = ['#e8453c', '#2f6fd0', '#3aa35a', '#8e5bd0'], WSTAGE = { trace: ['따라 쓰기', '✏️'], copy: ['보고 쓰기', '👀'], recall: ['가리고 쓰기', '🙈'], listen: ['듣고 쓰기', '👂'] };
  const WTOL = { trace: 13, copy: 17, recall: 19, listen: 19 };
  let wq = null;
  const plen = s => s.reduce((a, p, i) => i ? a + Math.hypot(p[0] - s[i - 1][0], p[1] - s[i - 1][1]) : 0, 0);
  function resample(s, n = 16) {
    const L = plen(s); if (!L) return Array(n).fill(s[0]);
    const out = [s[0]]; let acc = 0, need = L / (n - 1), i = 1, prev = s[0];
    while (out.length < n - 1 && i < s.length) {
      const d = Math.hypot(s[i][0] - prev[0], s[i][1] - prev[1]);
      if (acc + d >= need) { const t = (need - acc) / d, q = [prev[0] + t * (s[i][0] - prev[0]), prev[1] + t * (s[i][1] - prev[1])]; out.push(q); prev = q; acc = 0; }
      else { acc += d; prev = s[i]; i++; }
    }
    while (out.length < n) out.push(s[s.length - 1]);
    return out;
  }
  const mdist = (a, b) => a.reduce((t, p, i) => t + Math.hypot(p[0] - b[i][0], p[1] - b[i][1]), 0) / a.length;
  const bbox = ss => { const xs = ss.flat().map(p => p[0]), ys = ss.flat().map(p => p[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; };
  function fitTo(kid, ref) {   // 보고·가리고·듣고 쓰기는 위치·크기를 견본에 맞춰 모양만 봄
    const [a, b, c, d] = bbox(kid), [A, B, C, D] = bbox(ref), s = Math.max(C - A, D - B) / Math.max(c - a, d - b, 1);
    const kx = (a + c) / 2, ky = (b + d) / 2, rx = (A + C) / 2, ry = (B + D) / 2;
    return kid.map(st => st.map(p => [rx + (p[0] - kx) * s, ry + (p[1] - ky) * s]));
  }
  function wScore(ref, kid0, stage) {
    const kid = kid0.filter(s => plen(s) > 4 || ref.length === 1);
    const n = ref.length, errors = [];
    if (!kid.length) return { ok: false, errors: ['count'], msg: '칸에 글자를 써 봐요' };
    const [a, b, c, d] = bbox(kid), small = Math.max(c - a, d - b) < 34;
    if (kid.length !== n) return { ok: false, errors: ['count'], msg: kid.length < n ? `획이 ${n}개예요. 하나 더 그어 볼까?` : `획이 ${n}개예요. 한 번에 이어서 그어 봐요` };
    const K = (stage === 'trace' ? kid : fitTo(kid, ref)).map(s => resample(s)), R = ref.map(s => resample(s));
    let tot = 0, order = true, dir = true;
    K.forEach((k, i) => {
      const f = mdist(k, R[i]), r = mdist([...k].reverse(), R[i]);
      if (r + 3 < f) dir = false;
      const best = Math.min(f, r); tot += best;
      R.forEach((rr, j) => { if (j !== i && Math.min(mdist(k, rr), mdist([...k].reverse(), rr)) + 5 < best) order = false; });
    });
    const mean = tot / n;
    const M = ref.map(s => resample(s.map(p => [100 - p[0], p[1]]))), Km = (stage === 'trace' ? kid : fitTo(kid, ref.map(s => s.map(p => [100 - p[0], p[1]])))).map(s => resample(s));
    const meanM = Km.reduce((t, k, i) => t + Math.min(mdist(k, M[i]), mdist([...k].reverse(), M[i])), 0) / n;
    const symmetric = mdist(R.flat(), M.flat()) < 6;
    if (!symmetric && meanM + 5 < mean && mean > WTOL[stage] * 0.8) return { ok: false, errors: ['mirror'], msg: '거울처럼 반대로 썼어요! 견본을 다시 볼까?' };
    if (!order) errors.push('order');
    if (!dir) errors.push('dir');
    if (mean > WTOL[stage]) errors.push('shape');
    if (small && stage !== 'trace') errors.push('size');
    const hard = errors.filter(e => e !== 'size');
    const msg = hard.includes('order') ? '쓰는 순서가 달라요. ①번부터 차례대로!' : hard.includes('dir') ? '선을 반대쪽에서 그었어요. 초록 점에서 시작해요'
      : hard.includes('shape') ? '모양이 조금 달라요. 한 번 더 써 볼까?' : small ? '잘 썼어요! 다음엔 칸을 꽉 채워 크게 써요' : '잘 썼어요! ⭐';
    return { ok: !hard.length, errors, msg };
  }
  async function startWrite(unit, btn) {
    const r = await Auth.call('/api/engine/write/start', { method: 'POST', body: { unit } });
    if (r.status === 401) return Auth.expired();
    if (r.status === 503) { window.WooahEngineDown(); return; }
    if (r.error === 'course_first') { alert(`🗺️ 오늘의 코스를 먼저 해요! (${r.left}칸 남았어요)`); return; }
    if (r.error) { alert('쓰기 문제를 만들지 못했어요. 잠시 뒤에 다시 해 봐요'); return; }
    wq = { ...r, i: 0, si: 0, tries: 0, help: false, peek: false, done: [], t0: Date.now(), strokes: [], pen: false };
    $('app').hidden = true; $('write').hidden = false; window.scrollTo(0, 0); keepAwake(true);
    if (history.state?.write !== true) history.pushState({ write: true }, '');
    renderWrite();
  }
  function glyphSvg(strokes, mode, w = 100) {
    const sw = { model: 7, trace: 13, ghost: 13 }[mode];
    let h = strokes.map((s, i) => `<polyline points="${s.map(p => p.join(',')).join(' ')}" fill="none" stroke="${mode === 'model' ? WCOL[i % 4] : '#e6ddd5'}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/>`).join('');
    if (mode !== 'ghost') h += strokes.map((s, i) => `<circle cx="${s[0][0]}" cy="${s[0][1]}" r="${mode === 'model' ? 6.5 : 6}" fill="${mode === 'model' ? WCOL[i % 4] : '#8cc63f'}"/><text x="${s[0][0]}" y="${s[0][1] + 3}" text-anchor="middle" font-size="8" fill="#fff" style="font-family:Jua">${i + 1}</text>`).join('');
    return `<svg viewBox="0 0 100 100" width="${w}" height="${w}">${h}</svg>`;
  }
  function renderWrite() {
    const it = wq.items[wq.i], stage = it.stages[wq.si], n = wq.items.length;
    $('wTop').innerHTML = `${esc(wq.title)} <span class="dprog">${wq.i + 1} / ${n}</span>`;
    const cells = `<div class="wcells"><div class="wc model">${glyphSvg(it.strokes, 'model', 60)}<span>보기</span></div>${it.stages.map((s, k) =>
      `<div class="wc ${k < wq.si ? 'done' : k === wq.si ? 'now' : ''}">${k < wq.si ? '✓' : WSTAGE[s][1]}<span>${WSTAGE[s][0]}</span></div>`).join('')}</div>`;
    const sayTxt = stage === 'trace' ? `<em>${it.char}</em> ${esc(it.name)}, 회색 위에 따라 써 봐요` : stage === 'copy' ? `옆의 <em>${it.char}</em>를 보고 똑같이 써 봐요`
      : stage === 'recall' ? `이번엔 <em>안 보고</em> ${esc(it.name)}를 써 볼까?` : '🔊 잘 듣고 써 봐요';
    const side = stage === 'copy' ? `<div class="wmodel">${glyphSvg(it.strokes, 'model', 130)}</div>`
      : stage === 'recall' ? `<div class="wmodel hid${wq.peek ? ' peeked' : ''}" id="wPeek">${wq.peek ? glyphSvg(it.strokes, 'model', 130) : '🙈<small>견본은 숨었어요</small>'}</div>`
      : stage === 'listen' ? `<button class="wmodel lis" id="wListen">🔊<small>다시 듣기</small></button>` : '';
    $('wBox').innerHTML = `<div class="qsay"><span class="qface avatar girl-avatar"></span><div class="qbub"><h2>${sayTxt}</h2><div class="qbt"><button id="wSay" aria-label="듣기">🔊</button></div></div></div>
      ${cells}
      <div class="wmain">${side}<div class="wpad" id="wPad"><svg class="wguide" viewBox="0 0 100 100"><line x1="50" y1="4" x2="50" y2="96"/><line x1="4" y1="50" x2="96" y2="50"/></svg>
        ${stage === 'trace' || wq.help ? `<div class="wtrace">${glyphSvg(it.strokes, 'trace', '100%')}</div>` : ''}<canvas id="wCv"></canvas><div class="wanim" id="wAnim"></div></div>
        <div class="wbtns"><button class="wb" id="wShow">▶ 쓰는 순서</button>${stage === 'recall' && !wq.peek ? '<button class="wb dash" id="wPeekB">👀 살짝 보기</button>' : ''}<button class="wb" id="wClear">↺ 지우기</button><button class="wb go" id="wDone">다 썼어요 ✓</button></div></div>
      <div class="wfb" id="wFb"></div>`;
    const speak = () => say(stage === 'listen' ? it.say : `${it.name}`);
    $('wSay').onclick = speak; if ($('wListen')) $('wListen').onclick = speak;
    if (stage === 'listen') setTimeout(speak, 300);
    if ($('wPeekB')) $('wPeekB').onclick = () => { wq.peek = true; renderWrite(); };
    $('wShow').onclick = () => animStrokes(it.strokes);
    $('wClear').onclick = () => { wq.strokes = []; drawCv(); $('wFb').textContent = ''; };
    $('wDone').onclick = () => checkWrite();
    setupCanvas();
  }
  function setupCanvas() {
    const cv = $('wCv'), pad = $('wPad'), dpr = window.devicePixelRatio || 1, size = pad.clientWidth;
    cv.width = size * dpr; cv.height = size * dpr; cv.style.width = cv.style.height = size + 'px';
    const toBox = e => { const r = cv.getBoundingClientRect(); return [Math.round((e.clientX - r.left) / r.width * 1000) / 10, Math.round((e.clientY - r.top) / r.height * 1000) / 10]; };
    let cur = null;
    cv.onpointerdown = e => {
      if (e.pointerType === 'pen') wq.pen = true;
      if (wq.pen && e.pointerType === 'touch') return;       // 펜을 쓰는 동안 손바닥은 무시
      e.preventDefault(); cv.setPointerCapture(e.pointerId); cur = [toBox(e)]; wq.strokes.push(cur); drawCv();
    };
    cv.onpointermove = e => { if (!cur || (wq.pen && e.pointerType === 'touch')) return; const p = toBox(e), l = cur[cur.length - 1]; if (Math.hypot(p[0] - l[0], p[1] - l[1]) > 0.8) { cur.push(p); drawCv(); } };
    cv.onpointerup = cv.onpointercancel = () => { cur = null; };
    drawCv();
  }
  function drawCv() {
    const cv = $('wCv'); if (!cv) return; const g = cv.getContext('2d'), k = cv.width / 100;
    g.clearRect(0, 0, cv.width, cv.height); g.lineCap = g.lineJoin = 'round'; g.strokeStyle = '#ff7a52'; g.lineWidth = 5.5 * k;
    for (const s of wq.strokes) { g.beginPath(); s.forEach((p, i) => i ? g.lineTo(p[0] * k, p[1] * k) : g.moveTo(p[0] * k, p[1] * k)); if (s.length === 1) g.lineTo(s[0][0] * k + 0.1, s[0][1] * k); g.stroke(); }
  }
  function animStrokes(strokes) {
    const box = $('wAnim'); if (!box) return;
    box.innerHTML = `<svg viewBox="0 0 100 100">${strokes.map((s, i) => `<polyline points="${s.map(p => p.join(',')).join(' ')}" fill="none" stroke="${WCOL[i % 4]}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round" pathLength="100" style="stroke-dasharray:100;stroke-dashoffset:100;animation:wdraw .9s ${i * 1.05}s forwards"/><circle cx="${s[0][0]}" cy="${s[0][1]}" r="6" fill="${WCOL[i % 4]}" style="opacity:0;animation:wdot .2s ${i * 1.05}s forwards"/><text x="${s[0][0]}" y="${s[0][1] + 3}" text-anchor="middle" font-size="8" fill="#fff" style="font-family:Jua;opacity:0;animation:wdot .2s ${i * 1.05}s forwards">${i + 1}</text>`).join('')}</svg>`;
    clearTimeout(box._t); box._t = setTimeout(() => { box.innerHTML = ''; }, strokes.length * 1050 + 1400);
  }
  async function checkWrite() {
    const it = wq.items[wq.i], stage = it.stages[wq.si], res = wScore(it.strokes, wq.strokes, stage);
    const last = wq.si === it.stages.length - 1;
    $('wFb').className = 'wfb ' + (res.ok ? 'ok' : 'no'); $('wFb').textContent = res.msg; say(res.msg.replace(/[!⭐①]/g, ''));
    const first = wq.tries === 0;
    Auth.call('/api/engine/write/result', { method: 'POST', body: { set: wq.set, i: wq.i, stage, ok: res.ok, errors: res.errors, peek: wq.peek, first, helped: wq.help,
      strokes: wq.strokes.map(s => s.filter((_, k) => k % 2 === 0 || k === s.length - 1)), done: res.ok && last } });
    if (!res.ok) {
      wq.tries++;
      if (wq.tries >= 2 && stage !== 'trace' && !wq.help) { wq.help = true; setTimeout(() => { wq.strokes = []; renderWrite(); $('wFb').className = 'wfb'; $('wFb').textContent = '같이 써 볼까? 회색 위에 써 봐요'; animStrokes(it.strokes); }, 1300); }
      else if (res.errors.includes('order') || res.errors.includes('dir') || res.errors.includes('count') || res.errors.includes('mirror')) animStrokes(it.strokes);
      return;
    }
    wq.done[wq.i] = wq.done[wq.i] || { ok: !wq.help };
    setTimeout(() => {
      wq.strokes = []; wq.tries = 0; wq.peek = false;
      if (!last) { wq.si++; wq.help = false; return renderWrite(); }
      wq.help = false;
      if (wq.i < wq.items.length - 1) { wq.i++; wq.si = 0; return renderWrite(); }
      finishWrite();
    }, 1100);
  }
  async function finishWrite() {
    const seconds = Math.round((Date.now() - wq.t0) / 1000), done = wq;
    $('dTitle').innerHTML = `한글 쓰기 <em>완료!</em>`; $('dStars').textContent = '…'; $('dGain').textContent = '…'; $('dMsg').textContent = '기록을 저장하고 있어요';
    $('dEarn').hidden = true; $('dLevel').hidden = true; $('dTime').textContent = seconds >= 60 ? `${Math.round(seconds / 60)}분` : `${seconds}초`; $('done').hidden = false;
    await new Promise(r => setTimeout(r, 400));
    const r = await Auth.call('/api/engine/finish', { method: 'POST', body: { set: done.set, seconds } });
    if (r.status === 401) { $('done').hidden = true; return Auth.expired(); }
    if (!r.ok) { $('dStars').textContent = '⚠️'; $('dMsg').textContent = '기록을 저장하지 못했어요'; $('dGain').textContent = '-'; return; }
    $('dScore').textContent = `${done.items.map(x => x.char).join(' ')}`;
    $('dStars').innerHTML = '★'.repeat(r.stars) + `<span class="off">${'★'.repeat(3 - r.stars)}</span>`; $('dGain').textContent = `★${r.stars}`;
    $('dMsg').textContent = '오늘 쓴 글자는 글씨 보관함에 모아 둘게요. 잘했어요!';
    showEarn(r.points, '글자를 끝까지 쓰면 포인트를 받아요'); courseNews(r);
    $('dNext').hidden = false; $('dNext').textContent = '공부하기로 ›'; $('dNext').onclick = () => closeWrite(false); $('dRetry').hidden = true;
    say('한글 쓰기 끝! 정말 잘했어요!');
  }
  function closeWrite(fromPop) {
    keepAwake(false); stopVoice(); wq = null; $('write').hidden = true; $('done').hidden = true; $('dRetry').hidden = false; $('app').hidden = false;
    if (!fromPop && history.state?.write) history.back();
    load();
  }
  $('wBack').onclick = () => askLeave('끝까지 쓰면 포인트를 받아요. 그래도 그만할까요?', () => closeWrite(false));
  window.addEventListener('popstate', () => { if (!$('write').hidden) closeWrite(true); });
  window.addEventListener('resize', () => { if (wq && !$('write').hidden) { setupCanvas(); } });

  // 영어 놀이 칸 (두 아이 공통)
  function engSection(small) {
    if (!em.eng) return '';
    return `<section class="subjc engsec${small ? ' insmall' : ''}"><div class="shead"><span class="engic">🔤</span><div><h4><em class="e">영어</em> 놀이</h4><p>듣고 그림·글자를 골라요 · 8문제 · 맞히면 뜻도 알려 줘요</p></div></div>
      <div class="engunits">${em.eng.map(x => `<button class="kt eu" data-eu="${esc(x.unit)}"><i class="e">${esc(x.icon)}</i><span class="kn">${esc(x.title)}</span>${x.rec ? `<span class="r2">${x.rec === 'weak' ? '다시 해 봐요' : '복습할 때'}</span>` : x.done ? `<span class="d">✓ ${x.done}번</span>` : ''}</button>`).join('')}</div></section>`;
  }
  function bindEng(b) { b.querySelectorAll('[data-eu]').forEach(x => x.onclick = () => startEng(x.dataset.eu, x)); }
  const EMOJI_ONLY = s => !/[A-Za-z0-9가-힣]/.test(s);
  async function startEng(unit, btn) {
    const r = await engStart('/api/engine/eng/start', { unit }, btn); if (!r) return;
    engQuiz('eng', r.set, `영어 놀이 · ${r.title}`, r.items.map(x => ({
      prompt: x.prompt, pic: x.show === '🔊' ? '🔊 눌러서 들어요' : x.show, picKind: x.show === '🔊' ? 'listen' : EMOJI_ONLY(x.show) ? 'emoji' : 'big',
      choices: x.choices, say: x.speak, lang: 'en', clang: x.choice_lang, noCsay: x.type === 'hear_spell' || x.type === 'read_pick', teach: x.teach, support: x.support, prereq: x.prereq, type: x.type, preview: x.preview,
      hint: x.hint || (x.speak ? '🔊를 눌러 다시 들어 볼까요?' : '그림을 다시 보고 골라 봐요') })), { unit });
  }
  async function engStart(path, body, btn) {
    if (emBusy) return null; emBusy = true;
    const lab = btn.querySelector?.('.go2, .kn') || btn, old = lab.innerHTML; btn.classList.add('wait'); lab.innerHTML = '문제 만드는 중…';
    const r = await Auth.call(path, { method: 'POST', body });
    emBusy = false; btn.classList.remove('wait'); lab.innerHTML = old;
    if (r.status === 401) { Auth.expired(); return null; }
    if (r.status === 503) { window.WooahEngineDown(); em = { off: true }; renderEngine(); return null; }
    if (r.error === 'course_first') { alert(`🗺️ 오늘의 코스를 먼저 해요! (${r.left}칸 남았어요)`); $('courseCard').scrollIntoView({ behavior: 'smooth', block: 'center' }); return null; }
    if (r.error) { alert(r.message || '문제를 만들지 못했어요. 잠시 뒤에 다시 해 봐요'); return null; }
    return r;
  }
  // v3.28.0 덧셈과 뺄셈의 관계: □ 값 구하기 · 관계 보고 구하기
  const mathItem = x => x.format === 'missing'
    ? { id: x.id, format: x.format, prompt: '□에 알맞은 수를 골라요', pic: x.prompt, picKind: 'big', choices: x.choices, say: x.prompt.replace('□', '네모'), hint: '덧셈식은 뺄셈식으로, 뺄셈식은 덧셈식으로 바꿔 보면 □를 구할 수 있어요' }
    : x.format === 'relation'
    ? { id: x.id, format: x.format, prompt: '앞의 식을 보고 □를 구해요', pic: x.prompt.replace(' 이면 ', ' 이면\n'), picKind: 'story', choices: x.choices, say: x.prompt.replace('□', '네모'), hint: '앞의 식에 같은 세 수가 들어 있어요. 계산하지 않아도 찾을 수 있어요' }
    : x.format === 'word_problem'
    ? { id: x.id, prompt: '문제를 읽고 답을 골라요', pic: x.prompt, picKind: 'story', choices: x.choices, say: x.prompt, hint: '문제에서 수를 찾아 식으로 써 볼까요?' }
    : { id: x.id, format: x.format, expr: x.prompt, prompt: '계산해 보세요', pic: x.prompt.replace(/\s*=\s*\?$/, ' = ?'), picKind: 'big', choices: x.choices, say: x.prompt, hint: '천천히 다시 세어 볼까요?' };
  // ── 문제마다 고민 기록 (엔진·보호자만 봄 · 아이 화면에는 시간을 보여 주지 않음) ──
  const sigNow = () => (q?.mode && q.sig ? q.sig[q.idx] : null);
  const sigMs = x => Math.max(0, Math.round(performance.now() - x.t0 - x.away - (x.hid ? performance.now() - x.hid : 0)));
  function sigStart() {
    if (!q?.mode) return; q.sig = q.sig || [];
    if (!q.sig[q.idx]) q.sig[q.idx] = { t0: performance.now(), away: 0, hid: document.visibilityState === 'hidden' ? performance.now() : 0, first: null, total: null, tries: 0, replays: 0, teach: 0, hint: 0 };
  }
  const sigTap = k => { const x = sigNow(); if (x && x.total == null) x[k] = k === 'replays' ? x.replays + 1 : 1; };
  document.addEventListener('visibilitychange', () => {
    const x = sigNow(); if (!x || x.total != null) return;
    if (document.visibilityState === 'hidden') x.hid = performance.now();
    else if (x.hid) { x.away += performance.now() - x.hid; x.hid = 0; }
  });
  const sigList = () => (q.sig || []).map((x, i) => q.qs[i]?.warm ? undefined : x).filter((x, i) => !q.qs[i]?.warm).map(x => x ? { ms_first: x.first, ms_total: x.total, tries: x.tries, replays: x.replays, teach: !!x.teach, hint: !!x.hint, away_ms: Math.round(x.away) } : null);
  // ── 한 걸음씩 (계산 계단): 같은 숫자로 쪼갠 쉬운 문제 → 원래 문제로 돌아와 끝 ──
  function offerLadder(it) {
    q.ladOffer = true;
    const fb = $('qFeed'); fb.hidden = false; fb.className = 'feedback ladder';
    $('qFeedText').textContent = '앗, 어려웠지? 같이 한 칸씩 해 보자!'; $('qNext').textContent = '같이 해 볼래요 ›';
    $('qHelp').innerHTML = '';
  }
  async function startLadder() {
    const it = q.qs[q.idx]; q.ladOffer = false; q.ladUsed = true;
    $('qNext').disabled = true;
    const r = await Auth.call('/api/engine/math/ladder', { method: 'POST', body: { set: q.set, id: it.id } });
    $('qNext').disabled = false;
    if (r.status === 401) return Auth.expired();
    if (r.error || !r.steps?.length) { $('qFeedText').textContent = '🤔 다시 한번 골라 볼까요?'; $('qNext').textContent = '힌트 보기'; $('qHelp').innerText = it.hint; return; }
    q.lad = { it, steps: [...r.steps, { ...r.target, target: true }], i: 0, phase: 0, res: [] };
    showLad();
  }
  const LAD_SAY = {
    fact: () => '먼저 쉬운 것부터 해 보자!', bridge: s => s.kind === 'sub' ? `${s.a % 10}개에서 ${s.b}개는 못 빼! 막대를 눌러 봐` : `${s.a}에 ${s.b}를 더하면 10을 넘어! 10을 먼저 만들어 봐`,
    tens: s => s.kind === 'sub' ? '십 막대끼리 빼 보자' : '십 막대끼리 더해 보자', two_one: () => '이제 두 자리 수로 해 볼까?',
    down10: s => `${s.a}에서 ${s.b}를 빼면 10이 돼`, from10: () => '10에서 빼면 쉬워!', make10: () => '10을 먼저 만들어 볼까?', ten_plus: () => '10에 더하기는 쉬워!',
    half: s => `${s.a * 2}단이 어려우면 ${s.a}단부터!`, double: () => '두 번 더하면 돼', ten: () => '10단은 쉽지?', back: () => '10단에서 한 묶음을 빼 봐',
    prev: () => '하나 작은 곱부터!', add_one: () => '한 묶음을 더하면 돼', combine: () => '이제 아까 그 문제! 혼자 풀 수 있어',
  };
  function ladStones() {
    const L = q.lad, n = L.steps.length;
    return '<div class="stones">' + L.steps.map((s, k) => `${k ? `<i class="ln${k <= L.i ? ' ok' : ''}"></i>` : ''}<span class="st${k < L.i ? ' ok' : k === L.i ? ' now' : s.target ? ' flag' : ''}">${k < L.i ? '✓' : s.target ? '🚩' : k + 1}</span>`).join('') + '</div>';
  }
  function showLad() {
    const L = q.lad, s = L.steps[L.i], borrow = s.target && s.kind === 'sub' && s.a >= 10 && s.b >= 10 && s.a % 10 < s.b % 10;
    $('qCount').textContent = '한 걸음씩'; $('qDots').innerHTML = ladStones();
    $('qPrompt').textContent = borrow && L.phase === 0 ? `십을 하나 빌려줬어. ${Math.floor(s.a / 10)}는 몇이 될까?` : (LAD_SAY[s.part] || (() => '한 칸 더!'))(s);
    $('qHelp').innerHTML = ''; $('qFeed').hidden = true;
    const pic = $('qPic'); pic.hidden = false; pic.className = 'qpic lad'; pic.style.fontSize = '';
    const eq = `<div class="eq">${esc(s.prompt.replace(/\s*=\s*\?$/, ''))} = <i>?</i></div>`;
    let body = eq, choices = s.choices;
    if (borrow) {
      const t = Math.floor(s.a / 10), o = s.a % 10, bt = Math.floor(s.b / 10), bo = s.b % 10;
      body = `<div class="vsub"><span></span><span class="bx${L.phase ? ' ok' : ''}">${L.phase ? t - 1 : '?'}</span><span class="ten">10</span>
        <span></span><span class="d"><s>${t}</s></span><span class="d">${o}</span><span class="d op">−</span><span class="d">${bt}</span><span class="d">${bo}</span>
        <span class="rule"></span><span></span><span class="d r" style="grid-column:2/4;color:#ff7657">${L.phase ? '?' : ''}</span></div>`;
      if (L.phase === 0) choices = [t - 2, t - 1, t].filter(x => x >= 0).map(String);
    } else if (s.part === 'bridge' && s.kind === 'sub' && s.a < 20) {
      L.broke = L.broke || false; L.x = L.x || [];
      const ones = s.a % 10;
      body = eq + `<div class="blks"><button class="rodb${L.broke ? ' still' : ''}" id="lRod" aria-label="십 막대"${L.broke ? ' hidden' : ''}></button>
        <div class="cubesb">${Array.from({ length: ones + (L.broke ? 10 : 0) }, (_, k) => `<button data-k="${k}" class="${k >= ones ? 'new' : ''}${L.x.includes(k) ? ' x' : ''}"></button>`).join('')}</div></div>`;
    }
    pic.innerHTML = `<div class="ladpic">${body}</div>`;
    const rod = $('lRod'); if (rod) rod.onclick = e => { e.stopPropagation(); L.broke = true; showLad(); say('십 막대 하나는 낱개 열 개예요'); };
    pic.querySelectorAll('.cubesb button').forEach(b => b.onclick = e => { e.stopPropagation(); const k = +b.dataset.k; L.x = L.x.includes(k) ? L.x.filter(v => v !== k) : [...L.x, k]; showLad(); });
    const box = $('qChoices'); box.className = 'choices' + (choices.length === 3 ? ' three' : '');
    box.innerHTML = choices.map(c => `<button class="choice"><span class="ctx">${esc(String(c))}</span></button>`).join('');
    box.querySelectorAll('.choice').forEach((b, k) => b.onclick = () => ladAnswer(b, String(choices[k])));
    q.shownAt = performance.now();
    pic.onclick = () => say(s.prompt);
  }
  async function ladAnswer(btn, v) {
    const L = q.lad, s = L.steps[L.i];
    if (btn.disabled || q.busy || performance.now() - q.shownAt < 500) return;
    let ok, done = false, ans;
    if (s.target && L.phase === 0 && s.kind === 'sub' && s.a >= 10 && s.b >= 10 && s.a % 10 < s.b % 10) ok = v === String(Math.floor(s.a / 10) - 1);
    else {
      q.busy = true; btn.classList.add('wait');
      const r = await Auth.call('/api/engine/math/ladder/answer', { method: 'POST', body: { set: q.set, i: L.i, answer: v } });
      q0.busy = false; btn.classList.remove('wait'); $('qChoices').classList.remove('busy');
      if (q !== q0 || q.idx !== idx0) return;          // 그사이 다른 문제로 넘어갔거나 나갔으면 이 답은 버림
      if (r.status === 401) return Auth.expired();
      if (r.error) { $('qHelp').textContent = '잠깐 문제가 생겼어요. 다시 눌러 주세요'; return; }
      ok = r.is_correct; done = r.done; ans = r.answer;
    }
    if (!ok) { btn.classList.add('nope'); btn.disabled = true; $('qHelp').textContent = s.part === 'bridge' ? '막대를 쪼개서 지워 보고 남은 걸 세어 봐요' : '천천히 다시 세어 볼까요?'; return; }
    btn.classList.add('right'); $('qChoices').querySelectorAll('.choice').forEach(b => b.disabled = true); say('좋아요!');
    setTimeout(() => {
      if (done) return endLadder(ans);
      if (s.target && L.phase === 0) { L.phase = 1; return showLad(); }
      L.i++; L.phase = 0; L.broke = false; L.x = []; showLad();
    }, 650);
  }
  function endLadder(ans) {
    const it = q.lad.it; q.lad = null;
    show();   // 원래 문제로 돌아와서
    const b = [...$('qChoices').querySelectorAll('.choice')].find(x => x.querySelector('.ctx')?.textContent === String(ans));
    if (b) { q.shownAt = 0; answer(b).then(() => { $('qFeedText').textContent = '🎉 아까 그 문제, 혼자 풀었어요!'; }); }
  }
  function engQuiz(mode, set, title, items, extra = {}) {
    stopVoice();
    q = { mode, set, title, qs: items, idx: 0, results: Array(items.length).fill(null), missed: Array(items.length).fill(false), hinted: [], tried: [], elapsed: 0, t0: Date.now(), ...extra };
    openQuiz();
  }
  async function startMath(topic, btn) {
    const r = await engStart('/api/engine/math/start', { topic }, btn); if (!r) return;
    // 풀이 예시 팝업은 미리 띄우지 않음 (아이들이 읽지 않고 넘김) → 막혔을 때 '한 걸음씩'으로
    const warm = (r.warmups || []).map((w, i) => ({ warm: true, warmI: i, why: w.why, prompt: '몸풀기! 계산해 보세요', pic: w.prompt.replace(/\s*=\s*\?$/, ' = ?'),
      picKind: 'big', choices: w.choices, say: w.prompt, hint: '천천히 다시 세어 볼까요?' }));
    engQuiz('math', r.set, `맞춤 수학 · ${r.topic_ko}`, [...warm, ...r.questions.map(mathItem)], { topic, level: r.level });
  }
  async function startKor(key, btn) {
    const r = await engStart('/api/engine/kor/start', { key }, btn); if (!r) return;
    engQuiz('kor', r.set, `맞춤 국어 · ${r.title}`, r.items.map(x => ({
      prompt: x.prompt, pic: x.passage, picKind: 'story', img: x.image, follow: x.follow_up, choices: x.choices, open: x.open, tips: x.tips,
      say: [x.passage, x.prompt].filter(Boolean).join(' '), hint: x.open ? '생각한 것을 소리 내어 말해 봐요' : '글을 다시 천천히 읽어 볼까요? 🔊를 눌러 들어 봐도 좋아요' })));
  }
  // ── v3.27.0 실력 확인 · 다시 도전 ──
  const QUIET_VIS = new Set(['count', 'chart', 'length', 'money', 'seq', 'split', 'clock']);
  const diagItem = x => ({ prompt: '계산해 보세요', pic: x.prompt, picKind: 'big', choices: x.choices, say: x.prompt, hint: '천천히 생각해 봐요. 몰라도 괜찮아요' });
  async function startDiag(btn) {
    const r = await engStart('/api/engine/diag/start', {}, btn); if (!r) return;
    const items = Array.from({ length: r.total }, (_, i) => i ? { prompt: '', pic: '', picKind: 'big', choices: [], say: '', hint: '' } : diagItem(r.item));
    engQuiz('diag', r.set, '수학 · 실력 확인', items);
    $('qHelp').innerHTML = '🧭 <b>지금 실력을 알아보는 문제예요.</b><br>쉬운 문제와 어려운 문제가 섞여 있어요. 모르면 생각나는 답을 골라도 괜찮아요';
  }
  function retrySection() {
    if (!em.retry?.due) return '';
    return `<section class="subjc newsec retrysec"><div class="shead"><span class="engic rtic">🔁</span><div><h4><em class="rt">다시 도전</em></h4><p>지난번에 틀렸던 계산을 숫자만 바꿔서 다시! · ${em.retry.due}문제</p></div><button class="dictgo rtgo" id="retryGo">🔁 다시 도전</button></div></section>`;
  }
  async function startRetry(btn) {
    const r = await engStart('/api/engine/retry/start', {}, btn); if (!r) return;
    engQuiz('retry', r.set, '수학 · 다시 도전', r.items.map(x => ({ prompt: '지난번에 틀렸던 모양이에요. 이번엔 할 수 있어요!', pic: x.prompt, picKind: 'big', choices: x.choices, say: x.prompt, hint: '세로로 써서 일의 자리부터 천천히 해 볼까요?' })));
  }
  // ── v3.27.0 영어 소리 내어 말하기 (목소리는 집 컴퓨터에서 확인만 하고 저장하지 않음) ──
  function speakSection(small) {
    const st = em.speak?.status, ain = Auth.user() === 'ain';
    if (!st || st === 'not_installed' || st === 'unknown') return '';
    const ready = st === 'ready' || st === 'not_loaded';
    return `<section class="subjc newsec spsec${small ? ' insmall' : ''}"><div class="shead"><span class="engic spic">🎤</span><div><h4><em class="sp">영어</em> ${ain ? '따라 말하기' : '소리 내어 말하기'}</h4><p>${ready ? (ain ? '그림을 보고 듣고 따라 말해요 · 5개' : '그림을 보고 영어 낱말을 말해요 · 5개') : '집 컴퓨터가 말하기 준비 중이에요 (처음 한 번만)'}</p></div>${ready ? '<button class="dictgo spgo" id="speakGo">🎤 말하기</button>' : ''}</div></section>`;
  }
  let sk = null;
  async function startSpeak(btn) {
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) { alert('이 기기에서는 녹음을 할 수 없어요'); return; }
    const r = await engStart('/api/engine/speak/start', {}, btn); if (!r) return;
    sk = { set: r.set, words: r.words, idx: 0, state: 'ready', res: [], t0: Date.now(), heard: null, tries: 0 };
    $('app').hidden = true; $('speak').hidden = false; window.scrollTo(0, 0); keepAwake(true);
    if (history.state?.speak !== true) history.pushState({ speak: true }, '');
    renderSpeak();
  }
  function renderSpeak() {
    const w = sk.words[sk.idx], box = $('sBox'), n = sk.words.length, ain = Auth.user() === 'ain';
    $('sTop').innerHTML = `영어 · 소리 내어 말하기 <span class="dprog">${sk.idx + 1} / ${n}</span>`;
    const msg = sk.state === 'rec' ? '🔴 듣고 있어요… 말하고 나서 다시 눌러요' : sk.state === 'wait' ? '👂 집 컴퓨터가 듣고 있어요…'
      : sk.state === 'ok' ? '🎉 잘 들렸어요!' : sk.state === 'again' ? (ain ? '🙂 좋아요! 한 번 더 크게 말해 볼까요?' : `🤔 "${esc(sk.heard || '…')}"처럼 들렸어요. 🔊로 듣고 한 번 더!`)
      : sk.state === 'next' ? '👍 잘했어요! 다음 낱말로 가요' : ain ? '🔊로 듣고, 🎤를 누르고 따라 말해 봐요' : '🔊로 먼저 듣고, 🎤를 눌러 말해 봐요';
    box.innerHTML = `<div class="spcard"><div class="spemo">${esc(w.emoji)}</div><div class="spword">${esc(w.word)}</div><div class="spko">${esc(w.ko)}</div>
      <div class="spbtns"><button class="spsay" id="spSay" aria-label="듣기">🔊</button><button class="spmic${sk.state === 'rec' ? ' on' : ''}" id="spMic" aria-label="말하기" ${sk.state === 'wait' ? 'disabled' : ''}>🎤</button></div>
      <p class="spmsg">${msg}</p>${['ok', 'next'].includes(sk.state) ? `<button class="dgo" id="spNext">${sk.idx === n - 1 ? '다 했어요 ›' : '다음 낱말 ›'}</button>` : ''}</div>
      <p class="dnote">목소리는 집 컴퓨터에서 확인만 하고 저장하지 않아요</p>`;
    $('spSay').onclick = () => say(w.word, 'en');
    $('spMic').onclick = () => { if (Date.now() - (sk.tap || 0) < 700) return; sk.tap = Date.now(); sk.state === 'rec' ? stopRec() : startRec(); };   // 두 번 눌림 막기
    if ($('spNext')) $('spNext').onclick = () => { if (sk.idx === n - 1) return speakFinish(); sk.idx++; sk.state = 'ready'; sk.heard = null; renderSpeak(); };
  }
  async function startRec() {
    stopVoice();
    try { sk.stream = sk.stream || await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch { alert('마이크를 쓸 수 있게 허락해 주세요 (엄마·아빠에게 물어봐요)'); return; }
    const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm'].find(t => MediaRecorder.isTypeSupported?.(t)) || '';
    sk.chunks = []; sk.rec = new MediaRecorder(sk.stream, type ? { mimeType: type } : undefined);
    sk.rec.ondataavailable = e => e.data.size && sk.chunks.push(e.data);
    sk.rec.onstop = sendRec;
    sk.rec.start(); sk.state = 'rec'; renderSpeak();
    clearTimeout(sk.cut); sk.cut = setTimeout(() => sk?.state === 'rec' && stopRec(), 4000);   // 길게 녹음하지 않음 (화면에 시간은 안 보임)
  }
  function stopRec() { clearTimeout(sk.cut); if (sk.rec?.state === 'recording') sk.rec.stop(); sk.state = 'wait'; renderSpeak(); }
  async function sendRec() {
    const blob = new Blob(sk.chunks, { type: sk.rec.mimeType || 'audio/webm' });
    const b64 = await new Promise(res => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1] || ''); fr.readAsDataURL(blob); });
    const r = await Auth.call('/api/engine/speak/check', { method: 'POST', body: { set: sk.set, idx: sk.idx, audio: b64, mime: blob.type } });
    if (!sk) return;
    if (r.status === 401) return Auth.expired();
    if (r.error) { sk.state = 'ready'; renderSpeak(); $('sBox').querySelector('.spmsg').textContent = r.message || '잘 안 들렸어요. 한 번 더 말해 볼까요?'; return; }
    sk.heard = r.heard;
    sk.state = r.ok ? 'ok' : r.done ? 'next' : 'again';
    if (Auth.user() === 'ain' && r.done) sk.state = 'ok';   // 아인: 말해 본 것으로 칭찬
    if (r.ok) say('Great!', 'en');
    renderSpeak();
  }
  async function speakFinish() {
    const seconds = Math.round((Date.now() - sk.t0) / 1000), set = sk.set;
    closeSpeak(false, true);
    q = { mode: 'speak', set, title: '영어 · 말하기', elapsed: seconds, t0: Date.now(), qs: [], results: [] };
    engineFinish();
  }
  function closeSpeak(fromPop, keep) {
    keepAwake(false); stopVoice(); clearTimeout(sk?.cut);
    try { sk?.rec?.state === 'recording' && sk.rec.stop(); sk?.stream?.getTracks().forEach(t => t.stop()); } catch {}
    sk = null; $('speak').hidden = true; $('app').hidden = keep ? true : false;
    if (!fromPop && history.state?.speak) history.back();
    if (!keep) load();
  }
  $('sBack').onclick = () => askLeave('끝까지 말하면 포인트를 받아요. 그래도 그만할까요?', () => closeSpeak(false));
  window.addEventListener('popstate', () => { if (!$('speak').hidden) closeSpeak(true); });
  function showExample(r, then) {
    $('exLv').textContent = `${r.topic_ko} · ${r.level.label_ko}`;
    $('exBody').innerHTML = r.worked_examples.map(w => `<div class="ex"><div class="exq">${esc(w.prompt.replace('= ?', '= ?'))}</div>${w.representation ? `<span class="exrep">${esc(w.representation)}로 생각해요</span>` : ''}<ol>${w.steps.map(t => `<li>${esc(t)}</li>`).join('')}</ol></div>`).join('');
    $('exBg').classList.add('open');
    $('exGo').onclick = () => { $('exBg').classList.remove('open'); stopVoice(); then(); };
  }
  async function engineFinish() {
    if (q.finishing) return; q.finishing = true;        // '결과 보기' 연타 방지
    const seconds = Math.round(q.elapsed + (Date.now() - q.t0) / 1000), done = q;
    $('dTitle').innerHTML = `${esc(done.title.split(' · ')[1] || '')} <em>완료!</em>`;
    $('dStars').textContent = '…'; $('dGain').textContent = '…'; $('dMsg').textContent = '기록을 저장하고 있어요'; $('dEarn').hidden = true; $('dLevel').hidden = true;
    $('dTime').textContent = seconds >= 60 ? `${Math.round(seconds / 60)}분` : `${seconds}초`;
    $('done').hidden = false;
    const r = await Auth.call('/api/engine/finish', { method: 'POST', body: { set: done.set, seconds, signals: sigList() } });
    if (r.status === 401) { $('done').hidden = true; return Auth.expired(); }
    if (!r.ok) { $('dStars').textContent = '⚠️'; $('dMsg').textContent = r.status === 503 ? '집 컴퓨터가 꺼져서 저장하지 못했어요' : '기록을 저장하지 못했어요. 다시 풀어 주세요'; $('dGain').textContent = '-'; return; }
    $('dScore').textContent = `${r.correct}/${r.total}`;
    $('dStars').innerHTML = '★'.repeat(r.stars) + `<span class="off">${'★'.repeat(3 - r.stars)}</span>`;
    $('dGain').textContent = `★${r.stars}`;
    const nm = CALL[Auth.user()] || '';
    $('dMsg').textContent = r.stars === 3 ? `${nm}, 정말 잘했어요!` : r.stars >= 1 ? `${nm}, 잘했어요!` : '조금만 더 연습해 볼까요? 절반 이상 처음에 맞히면 포인트를 받아요';
    if (done.levelUp) { $('dLevel').hidden = false; $('dLevel').innerHTML = `🎉 다음 단계로 올라갔어요!<small>${esc(done.levelUp.label_ko)}</small>`; }
    showEarn(r.points, '처음에 절반 이상 맞히면 포인트를 받아요'); courseNews(r);
    $('dNext').hidden = false; $('dNext').textContent = '한 번 더 풀기 ›';
    $('dNext').onclick = () => { $('done').hidden = true; const fake = document.createElement('button'); done.mode === 'math' ? startMath(done.topic, fake) : startKor(done.set && done.korKey, fake); };
    $('dRetry').textContent = '공부하기로'; $('dRetry').onclick = () => { $('done').hidden = true; $('dRetry').textContent = '다시 풀기'; closeQuiz(false); };
    if (done.mode === 'eng') { $('dNext').onclick = () => { $('done').hidden = true; startEng(done.unit, document.createElement('button')); }; }
    if (done.mode === 'play') { $('dNext').onclick = () => { $('done').hidden = true; startPlay(done.subject, done.unit, document.createElement('button')); }; }
    if (done.mode === 'speak') { $('dNext').textContent = '한 번 더 말하기 ›'; $('dNext').onclick = () => { $('done').hidden = true; startSpeak(document.createElement('button')); }; }
    if (done.mode === 'diag' || done.mode === 'retry') { $('dNext').hidden = true; if (done.mode === 'diag') $('dMsg').textContent = '실력 확인 끝! 정말 잘했어요. 엄마·아빠가 결과를 볼 수 있어요'; }
    if (done.mode === 'kor') { $('dNext').onclick = () => { $('done').hidden = true; $('dRetry').textContent = '다시 풀기'; closeQuiz(false); }; $('dNext').textContent = '다른 주제 고르기 ›'; $('dRetry').hidden = true; }
    q = null; say(r.stars >= 1 ? '다 풀었어요! 잘했어요!' : '다시 도전해 볼까요?');
    loadEngine();
  }
  function showEarn(P, low) {
    const f = Auth.fmt, e = $('dEarn');
    if (!P) { e.hidden = true; return; }
    Auth.setPoints({ balance_x2: P.balance_x2, today_x2: P.today_x2, daily_cap_x2: P.daily_cap_x2 });
    const chip = document.getElementById('ptChip'); if (chip && P.gained_x2) { chip.classList.remove('bump'); void chip.offsetWidth; chip.classList.add('bump'); }
    e.hidden = false; e.className = 'earn' + (P.gained_x2 ? '' : ' off');
    e.innerHTML = P.gained_x2 ? `⭐ +${f(P.gained_x2)}P 받았어요! <small>오늘 ${f(P.today_x2)} / ${f(P.daily_cap_x2)}P</small>`
      : P.why === 'cap' ? `🌙 오늘 받을 포인트를 다 모았어요! <small>내일 또 받을 수 있어요 (${f(P.today_x2)} / ${f(P.daily_cap_x2)}P)</small>`
      : P.why === 'saving' ? `🐷 +${(P.unit_x10 || 0) / 10}P 모았어요! <small>0.5P가 모이면 통장에 들어가요 (지금 ${(P.carry_x10 || 0) / 10}P)</small>`
      : P.why === 'already' ? '🔁 이 주제 포인트는 오늘 이미 받았어요 <small>다른 주제를 하면 또 받아요</small>'
      : P.why === 'fast' ? '🐢 너무 빨리 풀었어요 <small>천천히 다시 풀면 포인트를 받아요</small>'
      : P.why === 'course_first' ? '🗺️ 오늘의 코스를 먼저 마치면 포인트를 받아요'
      : P.why === 'course_done' ? '🗺️ 오늘의 코스를 모두 마쳤어요!'
      : P.why === 'course_total' ? '🗺️ 코스 한 칸을 마쳤어요! <small>오늘의 코스를 다 마치면 포인트를 한 번에 받아요</small>'
      : P.why === 'free_cap' ? '🌙 오늘 자유 공부 포인트를 다 모았어요 <small>내일 또 받아요</small>' : low;
  }

  // ── 아인이 놀이: 단계마다 듣고 "다 했어요" ──
  let nu = null;
  async function startNuri(btn) {
    const r = await engStart('/api/engine/nuri/start', {}, btn?.tagName ? btn : $('nuriGo')); if (!r) return;
    nu = { set: r.set, acts: r.activities, sel: 0, step: 0, done: new Set(), x2: r.nuri_x2, t0: Date.now() };
    $('app').hidden = true; $('nuri').hidden = false; window.scrollTo(0, 0); keepAwake(true);
    if (history.state?.nuri !== true) history.pushState({ nuri: true }, '');
    $('nPrize').textContent = `놀이 1개 = ⭐ ${Auth.fmt(r.nuri_x2)}P`;
    renderNuri(true);
  }
  function renderNuri(read) {
    const a = nu.acts[nu.sel], last = a.steps.length, fin = nu.done.has(nu.sel);
    $('nTabs').innerHTML = nu.acts.map((x, i) => `<button class="ntab${i === nu.sel ? ' sel' : ''}${nu.done.has(i) ? ' fin' : ''}" data-i="${i}">${nu.done.has(i) ? '✅' : '🎈'} ${esc(x.title)}</button>`).join('');
    $('nTabs').querySelectorAll('.ntab').forEach(b => b.onclick = () => { nu.sel = +b.dataset.i; nu.step = nu.done.has(nu.sel) ? last : 0; nu.t0 = Date.now(); renderNuri(true); });
    const sp = t => `<button class="spk" data-say="${esc(t)}" aria-label="듣기">🔊</button>`;
    $('nPlay').innerHTML = `<span class="qn">${esc(a.domain_ko || '놀이')}</span><h2 class="ntitle">${esc(a.title)} ${sp(a.title)}</h2>
      ${a.materials.length ? `<div class="nmat"><b>준비물</b>${a.materials.map(m => `<span>${esc(m)}</span>`).join('')} ${sp('준비물은 ' + a.materials.join(', ') + '이에요')}</div>` : ''}
      <ol class="nsteps">${a.steps.map((t, i) => `<li class="${i < nu.step ? 'ok' : i === nu.step && !fin ? 'cur' : 'wait'}"><span class="no">${i < nu.step ? '✓' : i + 1}</span><p>${esc(t)}</p>${sp(t)}${i === nu.step && !fin ? `<button class="did" id="nDid">${i === last - 1 ? '놀이 끝! 🎉' : '다 했어요 ✓'}</button>` : ''}</li>`).join('')}</ol>
      ${fin ? `<div class="nfin">🎉 다 했어요! ${nu.acts.some((_, i) => !nu.done.has(i)) ? '다른 놀이도 해 볼까요?' : '오늘 놀이를 모두 마쳤어요!'}</div>` : ''}`;
    $('nPlay').querySelectorAll('.spk').forEach(b => b.onclick = () => say(b.dataset.say));
    const did = $('nDid'); if (did) did.onclick = nuriStep;
    prefetch([a.title, ...(a.materials.length ? ['준비물은 ' + a.materials.join(', ') + '이에요'] : []), ...a.steps].map(speakText));
    stopVoice();
  }
  async function nuriStep() {
    const a = nu.acts[nu.sel];
    if (nu.step < a.steps.length - 1) { nu.step++; renderNuri(true); return; }
    $('nDid').disabled = true;
    const r = await Auth.call('/api/engine/nuri/done', { method: 'POST', body: { set: nu.set, idx: nu.sel, seconds: Math.round((Date.now() - nu.t0) / 1000) } });
    if (r.status === 401) return Auth.expired();
    if (!r.ok) { $('nDid').disabled = false; alert('저장하지 못했어요. 다시 눌러 주세요'); return; }
    nu.done.add(nu.sel); nu.step = a.steps.length; renderNuri(false);
    $('dTitle').innerHTML = `놀이 <em>끝!</em>`; $('dStars').textContent = '🎉'; $('dMsg').textContent = `아인아, "${a.title}" 놀이를 끝까지 했어요!`;
    $('dLevel').hidden = true; document.querySelector('#done .sum').hidden = true;
    showEarn(r.points, ''); courseNews(r);
    $('dNext').hidden = false; $('dNext').textContent = nu.done.size < nu.acts.length ? '다른 놀이 하기 ›' : '공부하기로 ›';
    $('dNext').onclick = () => { $('done').hidden = true; document.querySelector('#done .sum').hidden = false; const n = nu.acts.findIndex((_, i) => !nu.done.has(i)); if (n < 0) return closeNuri(false); nu.sel = n; nu.step = 0; nu.t0 = Date.now(); renderNuri(true); };
    $('dRetry').hidden = true;
    $('done').hidden = false; say('놀이 끝! 정말 잘했어요!');
  }
  function closeNuri(fromPop) {
    keepAwake(false); stopVoice(); nu = null; $('nuri').hidden = true; $('done').hidden = true; $('dRetry').hidden = false;
    document.querySelector('#done .sum').hidden = false; $('app').hidden = false;
    if (!fromPop && history.state?.nuri) history.back();
    load();
  }
  $('nBack').onclick = () => nuriBusy() ? askLeave('놀이를 끝까지 하면 포인트를 받아요. 그래도 그만할까요?', () => closeNuri(false)) : closeNuri(false);
  window.addEventListener('popstate', () => {
    if ($('nuri').hidden) return;
    if (nuriBusy() && $('done').hidden) {
      history.pushState({ nuri: true }, '');
      askLeave('놀이를 끝까지 하면 포인트를 받아요. 그래도 그만할까요?', () => closeNuri(false));
      return;
    }
    closeNuri(true);
  });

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

  // ── 음성: 집 PC 엔진 목소리(MeloTTS) → 엔진이 꺼졌을 때만 브라우저 음성 ──
  // 휴대폰·태블릿은 누른 순간이 지나면 소리를 막으므로, 같은 재생기 하나를 처음 누를 때 열어 두고 계속 씀
  let voiceOk = 'speechSynthesis' in window, seq = 0;
  const offUntil = { ko: 0, en: 0 };   // 목소리별로: 영어 목소리가 아직 준비 중이어도 한국어는 엔진으로
  const player = new Audio(); player.preload = 'auto';
  const SILENT = (() => { const n = 800, b = new ArrayBuffer(44 + n * 2), v = new DataView(b), w = (o, t) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
    w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, 16000, true); v.setUint32(28, 32000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
    return URL.createObjectURL(new Blob([b], { type: 'audio/wav' })); })();
  let audioReady = false;
  function unlock() { if (audioReady) return; audioReady = true; try { player.src = SILENT; player.play().catch(e => { if (e?.name !== 'AbortError') audioReady = false; }); } catch (e) { audioReady = false; } }
  ['pointerdown', 'keydown', 'touchstart'].forEach(ev => document.addEventListener(ev, unlock, { capture: true, passive: true }));
  const clips = new Map();   // 문장 → 음성 주소(Promise), 같은 문장은 한 번만 받음
  function stopVoice() { seq++; try { speechSynthesis.cancel(); } catch (e) {} try { player.pause(); } catch (e) {} }
  function browserSay(text, lang = 'ko') {
    if (!voiceOk) return;
    try { const u = new SpeechSynthesisUtterance(text); u.lang = lang === 'en' ? 'en-US' : 'ko-KR'; u.rate = lang === 'en' ? 0.8 : 0.9; speechSynthesis.speak(u); } catch (e) { voiceOk = false; }
  }
  function engineClip(text, lang = 'ko') {
    const ck = lang + '|' + text;
    if (clips.has(ck)) return clips.get(ck);
    const p = (async () => {
      const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), 30000);
      try {
        const r = await Auth.raw('/api/tts', { method: 'POST', body: JSON.stringify(lang === 'en' ? { text, voice: 'en' } : { text }), signal: ctrl.signal });
        if (!r.ok) { if (r.status === 503) offUntil[lang] = Date.now() + 60000; return null; }   // 꺼졌으면 1분 뒤 다시 시도
        return URL.createObjectURL(await r.blob());
      } catch (e) { return null; } finally { clearTimeout(t); }
    })();
    clips.set(ck, p); p.then(u => { if (!u) clips.delete(ck); });
    return p;
  }
  // 문제가 뜨면 문제·보기 음성을 미리 받아 둠 (자동 재생은 안 함)
  let preQ = Promise.resolve();
  function prefetch(texts, lang = 'ko') {
    if (Date.now() < offUntil[lang]) return;
    texts.filter(Boolean).forEach(t => { preQ = preQ.then(() => Date.now() < offUntil[lang] ? null : engineClip(t, lang)); });
  }
  // 숫자를 우리말로 바꿔 읽기: 76 → 칠십육, 5개 → 다섯 개, 76 + 3 = ? → 칠십육 더하기 삼은?
  const SINO = ['', '일', '이', '삼', '사', '오', '육', '칠', '팔', '구'];
  function sino(n) {
    if (n === 0) return '영';
    let out = '';
    [[10000, '만'], [1000, '천'], [100, '백'], [10, '십'], [1, '']].forEach(([u, w]) => {
      const d = Math.floor(n / u) % (u === 10000 ? 10000 : 10); if (!d) return;
      out += (u === 10000 ? sino(Math.floor(n / 10000)) : d === 1 && u > 1 ? '' : SINO[d]) + w;
    });
    return out;
  }
  const NAT1 = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉'], NAT10 = ['', '열', '스물', '서른', '마흔', '쉰', '예순', '일흔', '여든', '아흔'];
  const native = n => n === 20 ? '스무' : NAT10[Math.floor(n / 10)] + NAT1[n % 10];
  const COUNTER = '개|명|마리|장|권|살|송이|그루|자루|대|척|켤레|벌|번째|번|시간|시|가지|조각|봉지|병|잔|판|줄|칸';
  function speakText(t) {
    return String(t)
      .replace(new RegExp(`(\\d{1,2})\\s*(${COUNTER})(?![가-힣])|(\\d{1,2})\\s*(${COUNTER})`, 'g'), (m, a, c, a2, c2) => { const n = +(a ?? a2), w = c ?? c2; return n > 0 && n < 100 ? native(n) + ' ' + w : m; })
      .replace(/(\d+)\s*[+＋]\s*/g, '$1 더하기 ').replace(/(\d+)\s*[-−]\s*/g, '$1 빼기 ').replace(/(\d+)\s*[×x]\s*/g, '$1 곱하기 ')
      .replace(/\s*=\s*[?？□]/g, '〓?').replace(/\s*=\s*/g, '〓 ')
      .replace(/\d+/g, m => sino(+m))
      .replace(/([가-힣])〓/g, (m, ch) => ch + ((ch.charCodeAt(0) - 0xac00) % 28 ? '은' : '는')).replace(/〓/g, '')
      .replace(/\s+/g, ' ').trim();
  }
  async function say(text, lang = 'ko') {
    if (!text) return;
    if (lang !== 'en') text = speakText(text);
    stopVoice(); const my = seq; unlock();
    if (Date.now() >= offUntil[lang]) {
      const url = await engineClip(text, lang);
      if (my !== seq) return;                       // 그 사이 다른 문장을 읽기 시작함
      if (url) { player.src = url; player.play().catch(e => { if (my === seq && e?.name !== 'AbortError') browserSay(text, lang); }); return; }   // 다른 문장으로 넘어가며 멈춘 건 무시
    }
    if (my === seq) browserSay(text, lang);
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
    if (Auth.user()) { $('gate').hidden = true; sel = null; st = null; em = null; load(); }
    else { $('gate').hidden = false; if (!$('quiz').hidden) { q = null; $('quiz').hidden = true; $('app').hidden = false; } if (!$('nuri').hidden) { nu = null; $('nuri').hidden = true; $('app').hidden = false; } $('done').hidden = true; $('engCard').hidden = true; em = null; }
  }
  $('gateBtn').onclick = () => Auth.login();
  $('gateOut').onclick = () => { location.href = '/'; };
  document.addEventListener('wooah:auth', onAuth);
  document.addEventListener('keydown', e => {
    if ($('quiz').hidden || !$('done').hidden || document.querySelector('.modalbg.open')) return;
    const n = parseInt(e.key, 10); const bs = $('qChoices').querySelectorAll('.choice');
    if (n >= 1 && n <= bs.length) bs[n - 1].click();
  });
  onAuth();
})();
