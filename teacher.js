// 선생님방: 학습 리포트 / 출제위원 / 포인트 관리
(() => {
  const $ = id => document.getElementById(id);
  const Auth = window.WooahAuth, f = Auth.fmt;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const AV = { inwoo: 'boy-avatar', ain: 'girl-avatar' };
  const REASONS = ['칭찬', '약속 지킴', '심부름', '약속 어김'];
  const SRC = { wooahmj: '공부방', arcade: '게임장' };
  let data = null; const reason = {};      // 아이별 선택한 이유

  function toast(t) { const e = $('pToast'); e.textContent = t; e.classList.add('on'); clearTimeout(toast.h); toast.h = setTimeout(() => e.classList.remove('on'), 2200); }
  const when = ts => {
    const d = new Date((ts + 9 * 3600) * 1000), day = d.toISOString().slice(0, 10), hm = d.toISOString().slice(11, 16);
    const today = data?.today || rep?.today || new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10), y = new Date(Date.parse(today + 'T00:00:00Z') - 86400e3).toISOString().slice(0, 10);
    return (day === today ? '오늘' : day === y ? '어제' : `${+day.slice(5, 7)}/${+day.slice(8)}`) + ' ' + hm;
  };

  async function load() {
    const r = await Auth.call('/api/parent/overview');
    if (r.status === 401) return Auth.expired();
    if (r.status === 403) return gate();
    if (r.error) { toast('불러오지 못했어요. 새로고침해 주세요'); return; }
    data = r; render();
  }

  function render() {
    $('kids').innerHTML = data.kids.map(k => {
      const cap = data.rules.daily_cap_x2, pct = cap ? Math.min(100, k.today_x2 / cap * 100) : 0;
      const sel = reason[k.id] ?? '칭찬', custom = !REASONS.includes(sel);
      return `<section class="card kidcard" data-k="${k.id}"><div class="top"><span class="avatar ${AV[k.id] || ''}"></span><div class="nm">${esc(k.name)}<small>${esc(k.nickname || '')}</small></div>
<div class="bal"><b class="${k.balance_x2 < 0 ? 'neg' : ''}">${f(k.balance_x2)}<i>P</i></b><small>지금 포인트 (공부방·게임장 공통)</small></div></div>
<div class="ktoday">오늘 공부로 받은 포인트 <div class="meter"><i style="width:${pct}%;background:#f4ac32"></i></div><b>${f(k.today_x2)} / ${f(cap)}P</b></div>${k.course ? `<div class="ktoday">🗺️ 오늘의 코스 <div class="meter"><i style="width:${k.course.done / k.course.total * 100}%;background:#7ab52b"></i></div><b>${k.course.done} / ${k.course.total}칸</b></div>` : ''}
<div class="adj"><button class="minus" data-a="-2">−1</button><button class="minus" data-a="-1">−0.5</button><button class="plus" data-a="1">+0.5</button><button class="plus" data-a="2">+1</button></div>
<div class="reasons">${REASONS.map(x => `<button data-r="${x}" aria-pressed="${x === sel}">${x}</button>`).join('')}<input type="text" maxlength="40" placeholder="✏️ 직접 쓰기" value="${custom ? esc(sel) : ''}" aria-label="${esc(k.name)} 포인트 이유 직접 쓰기"></div></section>`;
    }).join('');
    $('kids').querySelectorAll('.kidcard').forEach(card => {
      const k = card.dataset.k, inp = card.querySelector('input');
      card.querySelectorAll('[data-r]').forEach(b => b.onclick = () => { reason[k] = b.dataset.r; inp.value = ''; render(); });
      inp.oninput = () => { reason[k] = inp.value.trim() || '칭찬'; card.querySelectorAll('[data-r]').forEach(b => b.setAttribute('aria-pressed', 'false')); };
      card.querySelectorAll('[data-a]').forEach(b => b.onclick = () => adjust(k, +b.dataset.a, card));
    });
    const R = data.rules;
    $('rUnit').value = R.unit_x2 / 2; $('rCap').value = R.daily_cap_x2 / 2; $('rGame').value = R.game_x2 / 2; $('rFree').value = R.free_min ?? 10;
    $('cOn').checked = !!R.course_on; $('cSlots').value = R.course_slots; $('cBonus').value = R.course_bonus_x2 / 2; $('cChal').value = R.challenge_x2 / 2;
    $('cFree').value = R.free_cap_x2 / 2; $('cFast').checked = !!R.fast_block;
    $('gLockI').checked = !!R.game_lock_inwoo; $('gLockA').checked = !!R.game_lock_ain; syncChk();
    $('logBody').innerHTML = data.log.map(l => {
      const src = l.kind === 'parent' ? 'parent' : l.source, label = l.kind === 'parent' ? '보호자' : SRC[l.source] || l.source;
      return `<tr><td>${when(l.created_at)}</td><td>${esc(l.name)}</td><td>${esc(l.reason || '')}</td><td><span class="src ${src}">${label}</span></td>
<td class="n ${l.amount_x2 > 0 ? 'up' : 'dn'}">${l.amount_x2 > 0 ? '+' : ''}${f(l.amount_x2)}</td><td class="n">${f(l.after_x2)}</td></tr>`;
    }).join('') || '<tr><td colspan="6" style="text-align:center;color:#8b4d37;padding:24px">아직 포인트 기록이 없어요</td></tr>';
  }

  async function adjust(k, amt, card) {
    const why = (reason[k] ?? '칭찬').slice(0, 40), name = data.kids.find(x => x.id === k)?.name || '';
    card.querySelectorAll('[data-a]').forEach(b => b.disabled = true);
    const r = await Auth.call('/api/parent/adjust', { method: 'POST', body: { user: k, amount_x2: amt, reason: why } });
    if (r.status === 401) return Auth.expired();
    if (!r.ok) { toast('저장하지 못했어요'); card.querySelectorAll('[data-a]').forEach(b => b.disabled = false); return; }
    toast(`${name} ${amt > 0 ? '+' : '−'}${f(Math.abs(amt))}P (${why})`);
    load();
  }

  function syncChk() { for (const k of ['cOn', 'cFast', 'gLockI', 'gLockA']) $(k + 'Tx').textContent = $(k).checked ? '켜짐' : '꺼짐'; }
  $('cOn').onchange = $('cFast').onchange = $('gLockI').onchange = $('gLockA').onchange = syncChk;
  $('rSave').onclick = async () => {
    const half = v => Math.round(parseFloat(v) * 2), m = $('rMsg');
    const body = { unit_x2: half($('rUnit').value), daily_cap_x2: half($('rCap').value), game_x2: half($('rGame').value),
      course_bonus_x2: half($('cBonus').value), challenge_x2: half($('cChal').value), free_cap_x2: half($('cFree').value) };
    if (Object.values(body).some(v => !Number.isFinite(v) || v < 0)) { m.className = 'msg'; m.textContent = '0 이상의 숫자를 0.5 단위로 넣어 주세요'; return; }
    const fm = Number($('rFree').value);
    if (!Number.isInteger(fm) || fm < 5 || fm > 60) { m.className = 'msg'; m.textContent = '꾸미기 시간은 5분에서 60분 사이로 넣어 주세요'; return; }
    body.free_min = fm;
    const cs = Number($('cSlots').value);
    if (!Number.isInteger(cs) || cs < 2 || cs > 4) { m.className = 'msg'; m.textContent = '코스 칸 수는 2~4칸으로 넣어 주세요'; return; }
    Object.assign(body, { course_slots: cs, course_on: $('cOn').checked ? 1 : 0, fast_block: $('cFast').checked ? 1 : 0,
      game_lock_inwoo: $('gLockI').checked ? 1 : 0, game_lock_ain: $('gLockA').checked ? 1 : 0 });
    const r = await Auth.call('/api/parent/rules', { method: 'PUT', body });
    if (r.status === 401) return Auth.expired();
    m.className = r.ok ? 'msg ok' : 'msg'; m.textContent = r.ok ? '규칙을 저장했어요. 게임장에도 바로 적용돼요' : '저장하지 못했어요 (범위를 확인해 주세요)';
    if (r.ok) { data.rules = r.rules; render(); }
  };


  // ── 탭 ──
  const qs = new URLSearchParams(location.search);
  let tab = ['report', 'author', 'points'].includes(qs.get('tab')) ? qs.get('tab') : 'report', kid = qs.get('kid') === 'ain' ? 'ain' : 'inwoo';
  function openTab(t, first) {
    tab = t;
    document.querySelectorAll('.ttab').forEach(x => { x.classList.toggle('on', x.dataset.tab === t); x.setAttribute('aria-selected', x.dataset.tab === t); });
    document.querySelectorAll('.kseg button').forEach(b => b.classList.toggle('on', b.dataset.kid === kid));
    ['report', 'author', 'points'].forEach(x => $('tab-' + x).hidden = x !== t);
    history.replaceState(null, '', `/teacher?tab=${t}${t === 'report' ? '&kid=' + kid : ''}`);
    if (t === 'points') load(); else if (t === 'report') loadReport(); else renderAuthor();
  }
  document.querySelectorAll('.ttab').forEach(x => {
    x.onclick = e => { if (e.target.closest('.kseg')) return; openTab(x.dataset.tab); };
    x.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openTab(x.dataset.tab); } };
  });
  document.querySelectorAll('.kseg button').forEach(b => b.onclick = e => { e.stopPropagation(); kid = b.dataset.kid; openTab('report'); });

  // ── 학습 리포트 ──
  const ERR = { counting_off_by_one: '하나 차이로 틀림 (세기 실수)', regrouping_place_value: '받아올림·받아내림 자리 실수', subtracted_smaller_from_larger_digit: '자리마다 큰 수에서 작은 수를 뺌',
    operation_confusion: '더하기·빼기를 바꿔서 계산', skip_count_off_by_one_group: '묶어 세기에서 한 묶음 차이', not_a_number: '숫자가 아닌 답', other: '그 밖의 실수' };
  const BOOKNM = { kor: '국어', math: '수학', hangul: '한글', creative: '창의력', 'e-math': '맞춤 수학', 'e-kor': '맞춤 국어', 'e-eng': '영어 놀이', 'e-dict': '받아쓰기', 'e-life': '생활 수학', 'e-wise': '슬기로운 생활', 'e-story': '이야기 듣기' };
  const TOPIC = { addition: '덧셈', subtraction: '뺄셈', multiplication: '곱셈구구' };
  let rep = null, repSeq = 0;
  async function loadReport() {
    const my = ++repSeq; $('report').innerHTML = '<p class="tload">기록을 불러오는 중…</p>';
    const r = await Auth.call('/api/parent/report?user=' + kid);
    if (my !== repSeq) return;
    if (r.status === 401) return Auth.expired();
    if (r.error) { $('report').innerHTML = '<p class="tload">불러오지 못했어요. 새로고침해 주세요</p>'; return; }
    rep = r; renderReport();
  }
  function renderReport() {
    const R = rep, W = R.week, pct = W.total ? Math.round(W.correct / W.total * 100) : null;
    const dayList = Array.from({ length: 7 }, (_, i) => new Date(Date.parse(R.monday + 'T00:00:00Z') + i * 86400e3).toISOString().slice(0, 10));
    const secs = Object.fromEntries(R.days.map(d => [d.day, d.seconds])), maxS = Math.max(600, ...Object.values(secs));
    const studied = dayList.filter(d => d in secs).length;
    const stats = `<div class="stats"><div class="stat"><small>이번 주 공부한 날</small><b>${studied}<i>일</i></b></div><div class="stat"><small>이번 주 푼 문제</small><b>${W.total}<i>문제</i></b></div>
      <div class="stat"><small>처음에 맞힌 비율</small><b>${pct ?? '-'}<i>${pct == null ? '' : '%'}</i></b></div><div class="stat"><small>이번 주 공부로 받은 포인트</small><b>${f(W.points_x2)}<i>P</i></b></div></div>`;
    const week = `<h4 class="th4">이번 주 공부 시간</h4><div class="week7">${dayList.map((d, i) => { const m = Math.round((secs[d] || 0) / 60); return `<div title="${m}분"><em>${m ? m + '분' : ''}</em><i class="${d === R.today ? 't' : ''}" style="height:${secs[d] ? Math.max(6, secs[d] / maxS * 100) : 0}%"></i>${'월화수목금토일'[i]}</div>`; }).join('')}</div>`;
    const recent = `<h4 class="th4">최근 공부</h4>${R.recent.length ? R.recent.slice(0, 8).map(a => `<div class="err"><span>${esc(BOOKNM[a.book] || a.book)}${a.unit ? ' ' + a.unit + '단원' : ''} <small>${when(a.created_at)}</small></span><b class="${a.correct * 2 >= a.total ? 'okc' : ''}">${a.correct}/${a.total}</b></div>`).join('') : '<p class="tnone">아직 기록이 없어요</p>'}`;
    let left = '', right = '';
    if (kid === 'inwoo') {
      const M = R.math;
      left = `<section class="card"><h3>🧮 수학 단계</h3>${!M ? '<p class="tnone">엔진이 연결되지 않았어요</p>' : M.off ? '<p class="tnone">🖥️ 집 컴퓨터가 꺼져 있어서 단계를 불러오지 못했어요</p>' :
        M.map(t => `<div class="lvrow"><b>${TOPIC[t.topic]}</b><div class="steps6">${(t.ladder || R.ladder).map((_, i) => `<i class="${i < t.index ? 'on' : i === t.index ? 'cur' : ''}"></i>`).join('')}</div><em>${t.index >= 0 ? `${t.index + 1}단계 · ${esc(t.label)}` : '아직 시작 전'}</em></div>`).join('')
        + `<h4 class="th4">자주 틀리는 유형</h4>${(() => { const e = {}; M.forEach(t => t.errors.forEach(x => e[x.pattern] = (e[x.pattern] || 0) + x.count)); const l = Object.entries(e).sort((a, b) => b[1] - a[1]).slice(0, 4);
          return l.length ? l.map(([p, n]) => `<div class="err"><span>${esc(ERR[p] || p)}</span><b>${n}번</b></div>`).join('') : '<p class="tnone">아직 눈에 띄는 실수가 없어요</p>'; })()}`
        + M.filter(t => t.note || t.plateau).map(t => `<div class="note">💡 ${TOPIC[t.topic]}: ${esc(t.note || '같은 단계에 오래 머물러 있어요. 그림이나 구체물로 함께 풀어 보세요.')}</div>`).join('')
        + (R.advance == null ? '' : `<div class="advrow"><b>🚀 선행 허용</b><span>잘하면 저절로 다음 단계로 · 이 한도까지만</span><div class="advbtns">${[0, 1, 2].map(n => `<button data-adv="${n}" aria-pressed="${R.advance === n}">${n ? `+${n}학년` : '안 함'}</button>`).join('')}</div>
          <small>${R.advance ? `지금 ${R.advance}학년 앞까지 · 곱셈구구${M.some(t => t.topic === 'multiplication') ? '도 열렸어요' : '는 2학년 내용이에요'}` : '1학년 범위 안에서만 올라가요 (곱셈구구는 2학년 내용)'}</small></div>`)}</section>`;
      right = `<section class="card"><h3>📖 국어 주제별</h3>${R.kor.length ? R.kor.sort((a, b) => b.sets - a.sets).map(k => { const p = k.total ? Math.round(k.correct / k.total * 100) : 0;
        return `<div class="korrow"><b>${esc(k.title)}</b><span>${k.sets}번</span><div class="bar" title="처음에 맞힌 비율 ${p}%"><i style="width:${p}%"></i></div></div>`; }).join('') : '<p class="tnone">아직 푼 국어 주제가 없어요</p>'}${week}</section>`;
    } else {
      left = `<section class="card"><h3>🎈 놀이 기록 <small class="logsub">관찰 일지는 쓰고 싶을 때만 · 놀이 1개 = 1P</small></h3><div class="nlog" id="nuriLog">${R.nuri.map(n => `<div class="nrow" data-id="${n.id}"><div class="nh"><b>${esc(n.title)}</b><span>${when(n.done_at)}${n.domain_ko ? ' · ' + esc(n.domain_ko) : ''}</span></div>
        ${n.indicators.length ? `<ul class="nind">${n.indicators.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}<div class="nnote"><textarea maxlength="500" rows="2" placeholder="(선택) 놀이하면서 본 모습을 적어 두세요">${esc(n.note || '')}</textarea><button class="savebtn">저장</button></div></div>`).join('')
        || '<p class="tnone">아직 놀이 기록이 없어요. 아인이가 공부하기에서 놀이를 마치면 여기에 쌓여요.</p>'}</div></section>`;
      const B = { kor: '국어', math: '수학', hangul: '한글', creative: '창의력' };
      right = `<section class="card"><h3>📚 연습 교재</h3>${Object.entries(B).map(([b, n]) => { const done = R.books.filter(x => x.book === b && x.stars >= 1).length, st = R.books.filter(x => x.book === b).reduce((a, x) => a + x.stars, 0);
        return `<div class="korrow"><b>${n}</b><span>${done}/5단원</span><div class="bar"><i style="width:${done * 20}%"></i></div></div><div class="bstars">${'★'.repeat(st)}<span>${'★'.repeat(15 - st)}</span></div>`; }).join('')}${week}</section>`;
    }
    const D = R.dict;
    const dictCard = kid !== 'inwoo' ? '' : `<section class="card dictcard" style="margin-top:14px"><h3>✏️ 받아쓰기 <small class="logsub">${D ? `지금 ${D.level}급${D.level_title !== D.level + '급' ? ' · ' + esc(D.level_title) : ''} · 어절 ${D.words_checked}개 체크${D.accuracy != null ? ` · 맞힌 비율 ${Math.round(D.accuracy * 100)}%` : ''}${D.week_accuracy != null ? ` · 이번 주 ${Math.round(D.week_accuracy * 100)}%` : ''}` : '집 컴퓨터가 켜져 있을 때 보여요'}</small></h3>
      ${!D ? '' : `<h4 class="th4">틀리는 이유</h4>${D.rules.length ? `<div class="dbars">${D.rules.filter(r => r.rule !== 'plain' || r.attempts).slice(0, 8).map(r => { const w = Math.round((r.wrong_rate || 0) * 100); return `<div><b>${esc(r.name)}</b><i><u class="${w >= 50 ? 'r' : w >= 25 ? 'y' : 'g'}" style="width:${w}%"></u></i><em>틀림 ${w}% · ${r.attempts}번</em></div>`; }).join('')}</div>` : '<p class="tnone">아직 체크한 받아쓰기가 없어요</p>'}
      ${D.weak_words.length ? `<div class="skl"><em class="r">자주 틀림</em>${D.weak_words.map(w => `<span class="skt">${esc(w.label)}<small>${w.correct}/${w.attempts}</small></span>`).join('')}</div>` : ''}
      <h4 class="th4">학교 급수표 넣기 <small class="logsub">사진은 채팅으로 Claude에게 보내면 대신 넣어 드려요 · 한 줄에 한 문장</small></h4>
      <div class="dlist"><label>급 <input id="dLv" type="number" min="1" max="30" value="${D.level}"></label><textarea id="dTxt" rows="5" placeholder="1. 학교에 갑니다.&#10;2. 친구와 놀아요."></textarea>
      <div class="dlbtns"><button class="savebtn" id="dSave">이 급 문장 저장</button><button class="savebtn alt" id="dSetLv">이 급부터 연습하게 하기</button></div>
      <div class="glv">${D.levels.map(l => `<span class="${l.level < D.level ? 'on' : l.level === D.level ? 'cur' : ''}">${l.level}급${l.source === 'school' ? ' 🏫' : ''}</span>`).join('')}</div><p class="tnone">🏫 = 학교 급수표 · 없으면 엔진이 만든 문장으로 연습해요</p></div>`}</section>`;
    const eng = `<section class="card" style="margin-top:14px"><h3>🔤 영어 놀이 <small class="logsub">정식 교과(3학년) 전 듣기·그림 놀이</small></h3>${(R.eng || []).length ? R.eng.sort((a, b) => b.sets - a.sets).map(k => { const p = k.total ? Math.round(k.correct / k.total * 100) : 0;
      return `<div class="korrow"><b>${esc(k.title)}</b><span>${k.sets}번</span><div class="bar" title="처음에 맞힌 비율 ${p}%"><i style="width:${p}%"></i></div></div>`; }).join('') : '<p class="tnone">아직 영어 놀이 기록이 없어요</p>'}</section>`;
    const SK = R.skills, order = ['dict', 'ko', 'en', 'life', 'wise', 'story', 'book', 'nuri'];
    const chip = (t, n, c) => `<span class="skc ${c}">${t} <b>${n}</b></span>`;
    const pick = l => l.slice(0, 6).map(x => `<span class="skt">${esc(x.label)}<small>${x.recent_correct}/${x.recent_total}</small></span>`).join('');
    const subj = s => s.subject === 'nuri'
      ? `<div class="sksub"><h5>${esc(s.label)} <small>점수 없이 해 본 영역만 세요 · 덜 한 영역을 먼저 골라 줘요</small></h5><div class="skl">${(s.domains || []).map(d => `<span class="skt">${esc(d.label)}<small>${d.count}번</small></span>`).join('')}</div></div>`
      : `<div class="sksub"><h5>${esc(s.label)} <small>처음 답 ${s.answers}번 · ${s.accuracy == null ? '-' : Math.round(s.accuracy * 100) + '%'}</small></h5>
        <div class="skcs">${chip('잘함', s.counts.strong, 'g')}${chip('연습 중', s.counts.practicing, 'y')}${chip('도움 필요', s.counts.needs_support, 'r')}${chip('아직 적음', s.counts.new, 'n')}${s.due ? chip('오늘 복습', s.due, 'b') : ''}</div>
        ${s.weak.length ? `<div class="skl"><em class="r">도움 필요</em>${pick(s.weak)}</div>` : ''}
        ${s.confusions.length ? `<div class="skl"><em class="o">헷갈림</em>${s.confusions.slice(0, 4).map(c => `<span class="skt">${esc(c.answer)} 대신 ${esc(c.chosen)}<small>${c.count}번</small></span>`).join('')}</div>` : ''}
        ${s.strong.length ? `<div class="skl"><em class="g">잘함</em>${pick(s.strong)}</div>` : ''}</div>`;
    const skills = `<section class="card skcard"><h3>🧭 잘하는 것 · 도움이 필요한 것 <small class="logsub">처음 답만 세요 · 약한 것은 엔진이 조금씩(한 번에 35%까지) 다시 내요</small></h3>${
      SK == null ? '<p class="tnone">🖥️ 집 컴퓨터가 꺼져 있어서 불러오지 못했어요</p>'
      : !Object.keys(SK).length ? '<p class="tnone">아직 기록이 쌓이는 중이에요. 영어·국어·교재 문제를 풀면 여기에 나타나요.</p>'
      : order.filter(k => SK[k]).map(k => subj(SK[k])).join('')}</section>`;
    const tbCard = kid !== 'inwoo' ? '' : `<section class="card dictcard" id="tbCard" style="margin-top:14px"><h3>📘 학원 영어 교재 <small class="logsub">불러오는 중…</small></h3></section>`;
    $('report').innerHTML = stats + skills + `<div class="g2">${left}${right}</div>${dictCard}${tbCard}${eng}<section class="card" style="margin-top:14px">${recent}</section>`;
    if (kid === 'inwoo') loadTextbook();
    async function loadTextbook() {
      const box = $('tbCard'); if (!box) return;
      const r = await Auth.call('/api/parent/textbook');
      if (r.status === 401) return Auth.expired();
      if (!r.ok || !r.available) { box.innerHTML = `<h3>📘 학원 영어 교재 <small class="logsub">${r.status === 503 ? '집 컴퓨터가 켜져 있을 때 보여요' : '아직 교재가 없어요 · 교재 사진을 채팅으로 Claude에게 보내면 넣어 드려요'}</small></h3>`; return; }
      const A = r.areas || {}, bar = (n, a, tip) => { if (!a) return `<div><b>${n}</b><i><u class="g" style="width:0"></u></i><em>아직 없음</em></div>`;
        const w = Math.round(a.correct / a.answers * 100); return `<div><b>${n}</b><i><u class="${w < 50 ? 'r' : w < 75 ? 'y' : 'g'}" style="width:${w}%"></u></i><em>맞힘 ${w}% · ${a.answers}번${tip ? ' · ' + tip : ''}</em></div>`; };
      box.innerHTML = `<h3><span class="nw">📘 영어 교재</span> <small class="logsub">GK001 · Time ${r.completed}/${r.total}까지${r.next ? ` · 다음 Time ${r.next.time} '${esc(r.next.sounds)}'${r.next.story ? ' ' + esc(r.next.story) : ''}` : ' · 다 했어요!'}</small></h3>
        <p class="tnone">영어 코스 칸이 이 교재를 따라가요: 이번에 배운 회차를 복습하고, 다음 시간 소리를 1문제 미리 봐요.${r.seen_through > r.completed ? ` 연두색은 예전에 한 번 배운 회차(~Time ${r.seen_through})라 가끔 섞어요.` : ''}</p>
        <div class="glv">${r.units.map(u => `<span class="${u.learned ? 'on' : r.next && u.time === r.next.time ? 'cur' : u.seen ? 'seen' : ''}" title="${esc(u.story || '')}${u.done ? ' · ' + u.done : ''}">${u.time} ${esc(u.sounds)}${u.test ? ' 📝' : ''}</span>`).join('')}</div>
        <h4 class="th4">어디가 약한지 <small class="logsub">최근 처음 답 기준 · 공책 글씨 관찰도 들어 있어요</small></h4>
        <div class="dbars">${bar('낱말 뜻', A.wmean)}${bar('철자', A.spell)}${bar('띄어 쓰기', A.order)}${bar('짧은 모음', A.vowel)}${bar('대문자', A.caps)}</div>
        ${r.weak.length ? `<div class="skl"><em class="r">도움 필요</em>${r.weak.slice(0, 8).map(w => `<span class="skt">${esc(w.label)}</span>`).join('')}</div>` : ''}
        <h4 class="th4">진도 고치기 <small class="logsub">학원에서 쉬거나 더 나갔을 때만 · 📝 = 성취도 평가</small></h4>
        <div class="dlist tbset"><label>Time <input id="tbN" type="number" min="0" max="${r.total}" value="${r.completed}"></label><span>까지 했어요</span>
          <label class="tbauto"><input type="checkbox" id="tbAuto"${r.auto_weekday ? ' checked' : ''}> 평일마다 1회차씩 저절로 넘기기</label>
          <button class="savebtn" id="tbSave">저장</button></div>`;
      $('tbSave').onclick = async () => {
        const n = Number($('tbN').value), q = await Auth.call('/api/parent/textbook', { method: 'PUT', body: { completed: n, auto_weekday: $('tbAuto').checked } });
        if (q.status === 401) return Auth.expired();
        if (!q.ok) { toast(q.status === 503 ? '집 컴퓨터가 꺼져 있어서 저장하지 못했어요' : '저장하지 못했어요'); return; }
        toast(`Time ${n}까지 했어요로 저장했어요`); loadTextbook();
      };
    }
    const dSave = async (extra) => {
      const lv = Number($('dLv').value), r = await Auth.call('/api/parent/dictation', { method: 'PUT', body: { level: lv, text: $('dTxt').value, ...extra } });
      if (r.status === 401) return Auth.expired();
      if (!r.ok) { toast(r.status === 503 ? '집 컴퓨터가 꺼져 있어서 저장하지 못했어요' : r.error === 'empty' ? '문장을 한 줄에 하나씩 넣어 주세요' : '저장하지 못했어요'); return; }
      toast(extra.set_level ? `${lv}급부터 연습해요` : `${lv}급 문장 ${r.sentences?.length || ''}개를 저장했어요`); loadReport();
    };
    if ($('dSave')) { $('dSave').onclick = () => dSave({}); $('dSetLv').onclick = () => dSave({ set_level: true }); }
    $('report').querySelectorAll('[data-adv]').forEach(b => b.onclick = async () => {
      b.disabled = true; const r = await Auth.call('/api/parent/advance', { method: 'POST', body: { user: kid, advance: +b.dataset.adv } }); b.disabled = false;
      if (r.status === 401) return Auth.expired();
      if (!r.ok) { toast(r.status === 503 ? '집 컴퓨터가 꺼져 있어서 바꾸지 못했어요' : '바꾸지 못했어요'); return; }
      toast(+b.dataset.adv ? `선행 +${b.dataset.adv}학년까지 허용했어요` : '선행을 껐어요'); loadReport();
    });
        $('report').querySelectorAll('.nrow').forEach(row => {
      const btn = row.querySelector('button'), ta = row.querySelector('textarea');
      btn.onclick = async () => {
        btn.disabled = true; const r = await Auth.call('/api/parent/observe', { method: 'POST', body: { id: +row.dataset.id, note: ta.value } }); btn.disabled = false;
        if (r.status === 401) return Auth.expired();
        toast(r.ok ? '관찰 일지를 저장했어요' : '저장하지 못했어요');
      };
    });
  }

  // ── 출제위원: 그림 요청함 · 승인 · 그림 창고 ──
  const KIND = { object: ['보기 그림', '#eef7e4', '#3f6e1d'], face: ['표정', '#fff4d6', '#8a5a00'], character: ['캐릭터', '#e3f0ff', '#2f5fa8'], scene: ['장면 삽화', '#efe6fa', '#6a4fa0'] };
  const kindTag = k => `<span class="ktag" style="background:${KIND[k]?.[1]};color:${KIND[k]?.[2]}">${KIND[k]?.[0] || k}</span>`;
  let lib = { reqs: [], pending: [], items: [], counts: {}, checklist: [], q: '' }, picked = new Set();
  const L = (path, opt) => Auth.call('/api/parent/library' + path, opt);
  async function renderAuthor() {
    $('author').innerHTML = '<p class="tload">그림 창고를 불러오는 중…</p>';
    const [rq, pd, it, ck] = await Promise.all([L('/requests'), L('/search?status=pending&limit=100'), L('/search?limit=80&q=' + encodeURIComponent(lib.q)), L('/checklist')]);
    if ([rq, pd, it].some(r => r.status === 401)) return Auth.expired();
    if (rq.status === 503 || rq.error === 'engine_off') { $('author').innerHTML = '<section class="card"><p class="tnone">🖥️ 집 컴퓨터가 꺼져 있어서 그림 창고를 열 수 없어요. 컴퓨터를 켠 뒤 다시 열어 주세요.</p></section>'; return; }
    lib = { ...lib, reqs: rq.items || [], open: rq.open_count || 0, pending: pd.items || [], items: it.items || [], counts: it.counts || {}, checklist: ck.items || [] };
    setBadge(); drawAuthor();
  }
  function setBadge() {
    const t = document.querySelector('.ttab[data-tab=author]');
    t.innerHTML = `✏️ 출제위원${lib.open ? ` <small class="tbadge">그림 요청 ${lib.open}</small>` : ''}`;
  }
  function drawAuthor() {
    const C = lib.counts, objReq = lib.reqs.filter(r => r.kind === 'object' || r.kind === 'face');
    $('author').innerHTML = `<div class="wg">
      <div class="wcard"><span class="ic">🖼️</span><h4>그림 요청함</h4><span class="num on">${lib.open}<small>건 기다리는 중</small></span><p>문제에 필요한데 창고에 없는 그림이에요. 프롬프트를 복사해 ChatGPT로 만들고 올려 주세요.</p></div>
      <div class="wcard"><span class="ic">🗃️</span><h4>그림 창고</h4><span class="num on">${C.approved || 0}<small>장 · 승인 대기 ${C.pending || 0}</small></span><p>한 번 올린 그림은 낱말로 찾아서 계속 다시 써요. 승인한 그림만 문제에 들어가요.</p></div>
      <div class="wcard"><span class="ic">🖨️</span><h4>학습지 만들기</h4><span class="num">준비 중</span><p>엔진 문항으로 A4 학습지를 만들고 인쇄하거나 PDF로 저장해요.</p></div></div>
    <section class="card"><h3>🖼️ 그림 요청함 <small class="logsub">많이 기다리는 순서</small></h3>
      <div class="addreq"><input id="aqLabel" maxlength="40" placeholder="필요한 그림 이름 (예: 손수건, 곰돌이 웃는 얼굴)"><select id="aqKind">${Object.entries(KIND).map(([k, v]) => `<option value="${k}">${v[0]}</option>`).join('')}</select><button class="savebtn" id="aqAdd">요청 추가</button></div>
      ${objReq.length > 1 ? `<div class="sheetbar"><span>보기 그림·표정은 여러 개를 골라 <b>한 장에 같이</b> 만들 수 있어요 (최대 9개)</span><button class="savebtn" id="sheetGo" ${picked.size ? '' : 'disabled'}>선택한 ${picked.size}개 한 장으로 만들기</button></div>` : ''}
      ${lib.reqs.length ? lib.reqs.map(r => `<div class="req" data-id="${r.request_id}">
        ${(r.kind === 'object' || r.kind === 'face') && objReq.length > 1 ? `<input type="checkbox" class="pick" ${picked.has(r.request_id) ? 'checked' : ''} aria-label="한 장에 같이 만들기">` : '<span></span>'}
        <div><b>${esc(r.label)}</b><p>${kindTag(r.kind)} 문제 ${r.need_count}개가 기다려요${r.contexts?.length ? ' · ' + esc(r.contexts.slice(-2).join(', ')) : ''}${r.avoid ? ` · 정답(${esc(r.avoid)})이 드러나지 않게` : ''}${r.waiting_review ? ' · <em>올린 그림 승인 대기</em>' : ''}</p></div>
        <div class="bt"><button data-act="copy">📋 프롬프트 복사</button><label class="up">⬆️ 그림 올리기<input type="file" accept="image/*" data-act="up" hidden></label><button data-act="dismiss" title="이 그림은 만들지 않기">✕</button></div></div>`).join('')
        : '<p class="tnone">기다리는 요청이 없어요. 문제를 풀다가 그림이 필요하면 여기에 자동으로 쌓여요.</p>'}
    </section>
    <section class="card" style="margin-top:14px"><h3>✅ 승인 기다리는 그림 <small class="logsub">${lib.checklist.map(esc).join(' · ')}</small></h3>
      ${lib.pending.length ? `<div class="pgrid2">${lib.pending.map(a => `<div class="pcard" data-id="${a.asset_id}"><div class="pimg"><img data-src="/api/img/${a.asset_id}" alt=""></div>${kindTag(a.kind)}<input class="plabel" value="${esc(a.label)}" maxlength="40" aria-label="그림 이름"><div class="pbt"><button class="ok" data-act="approve">✓ 승인</button><button class="no" data-act="reject">✕ 다시</button></div></div>`).join('')}</div>`
        : '<p class="tnone">승인을 기다리는 그림이 없어요.</p>'}
    </section>
    <section class="card" style="margin-top:14px"><h3>🗃️ 그림 창고 <small class="logsub">승인된 그림 ${C.approved || 0}장</small></h3>
      <div class="addreq"><input id="libQ" value="${esc(lib.q)}" placeholder="낱말로 찾기 (예: 곰, 우산)"><button class="savebtn" id="libGo">찾기</button></div>
      ${lib.items.length ? `<div class="lib">${lib.items.map(a => `<div title="${esc(a.label)} · ${KIND[a.kind]?.[0] || ''} · ${a.use_count}번 사용"><img src="/api/img/${a.asset_id}" alt="${esc(a.label)}" loading="lazy"><small>${esc(a.label)}</small></div>`).join('')}</div>` : '<p class="tnone">아직 승인된 그림이 없어요.</p>'}
    </section>`;
    // 승인 대기 그림은 보호자 로그인으로 받아서 보여 줌
    $('author').querySelectorAll('img[data-src]').forEach(async im => {
      try { const r = await Auth.raw(im.dataset.src); if (r.ok) im.src = URL.createObjectURL(await r.blob()); } catch (e) {}
    });
    $('aqAdd').onclick = async () => {
      const label = $('aqLabel').value.trim(); if (!label) return $('aqLabel').focus();
      const r = await L('/need', { method: 'POST', body: { label, kind: $('aqKind').value, context: '보호자가 추가' } });
      toast(r.status === 'available' ? '이미 창고에 있는 그림이에요' : r.error ? '추가하지 못했어요' : '요청함에 넣었어요'); renderAuthor();
    };
    $('libGo').onclick = () => { lib.q = $('libQ').value.trim(); renderAuthor(); };
    $('libQ').onkeydown = e => { if (e.key === 'Enter') $('libGo').click(); };
    $('author').querySelectorAll('.req').forEach(row => {
      const r = lib.reqs.find(x => x.request_id === row.dataset.id);
      row.querySelector('.pick')?.addEventListener('change', e => { e.target.checked ? picked.size < 9 ? picked.add(r.request_id) : (e.target.checked = false, toast('한 장에는 9개까지예요')) : picked.delete(r.request_id); const b = $('sheetGo'); if (b) { b.disabled = !picked.size; b.textContent = `선택한 ${picked.size}개 한 장으로 만들기`; } });
      row.querySelector('[data-act=copy]').onclick = () => copy(r.prompt);
      row.querySelector('[data-act=dismiss]').onclick = async () => { if (!confirm(`"${r.label}" 요청을 지울까요? 이 그림은 만들지 않아요.`)) return; await L(`/requests/${r.request_id}/dismiss`, { method: 'POST' }); renderAuthor(); };
      row.querySelector('[data-act=up]').onchange = async e => { const f = e.target.files[0]; if (!f) return; await upload('/assets', { request_id: r.request_id }, f); };
    });
    const sg = $('sheetGo'); if (sg) sg.onclick = sheetFlow;
    $('author').querySelectorAll('.pcard').forEach(card => card.querySelectorAll('[data-act]').forEach(b => b.onclick = async () => {
      b.disabled = true;
      const r = await L(`/assets/${card.dataset.id}/review`, { method: 'POST', body: { decision: b.dataset.act, label: card.querySelector('.plabel').value.trim() || undefined } });
      toast(r.asset ? (b.dataset.act === 'approve' ? '승인했어요. 이제 문제에 들어가요' : '다시 만들기로 했어요') : '저장하지 못했어요'); renderAuthor();
    }));
  }
  const fileB64 = f => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(f); });
  async function upload(path, extra, f) {
    if (f.size > 15 * 1024 * 1024) return toast('15MB보다 작은 그림을 올려 주세요');
    toast('올리는 중…');
    const r = await L(path, { method: 'POST', body: { image_base64: await fileB64(f), ...extra } });
    if (r.status === 401) return Auth.expired();
    toast(r.error || r.detail ? `올리지 못했어요 ${typeof r.detail === 'string' ? '· ' + r.detail : ''}` : (r.notice || '올렸어요. 아래에서 승인해 주세요'));
    renderAuthor();
  }
  function copy(t) {
    (navigator.clipboard?.writeText(t) || Promise.reject()).then(() => toast('프롬프트를 복사했어요. ChatGPT에 붙여 넣으세요'),
      () => { const ta = document.createElement('textarea'); ta.value = t; document.body.append(ta); ta.select(); document.execCommand('copy'); ta.remove(); toast('프롬프트를 복사했어요'); });
  }
  async function sheetFlow() {
    const ids = [...picked], r = await L('/requests/sheet-prompt', { method: 'POST', body: { request_ids: ids } });
    if (r.error || !r.prompt) return toast(r.detail || '만들지 못했어요');
    const names = r.order.map(id => lib.reqs.find(x => x.request_id === id)?.label || '');
    const bg = document.createElement('div'); bg.className = 'modalbg open';
    bg.innerHTML = `<div class="modal sheetm"><button class="close" aria-label="닫기">✕</button><h2>한 장에 <em>${ids.length}개</em> 만들기</h2>
      <p class="sub">① 프롬프트를 복사해 ChatGPT에 붙여 넣고 ② 나온 그림을 올리면 칸별로 잘라서 넣어 드려요.</p>
      <div class="sgrid" style="grid-template-columns:repeat(${r.cols},1fr)">${names.map((n, i) => `<span><b>${i + 1}</b>${esc(n)}</span>`).join('')}</div>
      <textarea readonly rows="7">${esc(r.prompt)}</textarea>
      <div class="enbtns"><button class="b1" data-x="copy">📋 프롬프트 복사</button><label class="b2 up">⬆️ 다 만든 그림 올리기<input type="file" accept="image/*" hidden></label></div></div>`;
    document.body.append(bg);
    const close = () => bg.remove();
    bg.querySelector('.close').onclick = close; bg.onclick = e => { if (e.target === bg) close(); };
    bg.querySelector('[data-x=copy]').onclick = () => copy(r.prompt);
    bg.querySelector('input[type=file]').onchange = async e => { const f = e.target.files[0]; if (!f) return; close(); picked.clear(); await upload('/assets/sheet', { rows: r.rows, cols: r.cols, request_ids: r.order }, f); };
  }
  // 탭 배지: 처음 들어올 때 요청 수만 가볍게
  async function loadBadge() { const r = await L('/requests'); if (r.items) { lib.open = r.open_count; setBadge(); } }

  function gate() { $('pApp').hidden = true; $('pGate').hidden = false; }
  $('pGateBtn').onclick = () => Auth.login();
  function onAuth() {
    if (!Auth.isReady()) return;
    if (Auth.isParent()) { $('pGate').hidden = true; $('pApp').hidden = false; openTab(tab, true); if (tab !== 'author') loadBadge(); }
    else if (Auth.user()) { location.replace('/'); }        // 아이로 로그인돼 있으면 보호자 페이지에 들어올 수 없음
    else { gate(); $('pGateBtn').textContent = '보호자 로그인'; }
  }
  document.addEventListener('wooah:auth', onAuth);
  onAuth();
})();
