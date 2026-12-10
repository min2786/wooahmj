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
<div class="ktoday">오늘 공부로 받은 포인트 <div class="meter"><i style="width:${pct}%;background:#f4ac32"></i></div><b>${f(k.today_x2)} / ${f(cap)}P</b></div>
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
    $('rUnit').value = R.unit_x2 / 2; $('rCap').value = R.daily_cap_x2 / 2; $('rGame').value = R.game_x2 / 2;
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

  $('rSave').onclick = async () => {
    const half = v => Math.round(parseFloat(v) * 2), m = $('rMsg');
    const body = { unit_x2: half($('rUnit').value), daily_cap_x2: half($('rCap').value), game_x2: half($('rGame').value) };
    if (Object.values(body).some(v => !Number.isFinite(v) || v < 0)) { m.className = 'msg'; m.textContent = '0 이상의 숫자를 0.5 단위로 넣어 주세요'; return; }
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
  const BOOKNM = { kor: '국어', math: '수학', hangul: '한글', creative: '창의력', 'e-math': '맞춤 수학', 'e-kor': '맞춤 국어' };
  const TOPIC = { addition: '덧셈', subtraction: '뺄셈' };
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
        M.map(t => `<div class="lvrow"><b>${TOPIC[t.topic]}</b><div class="steps6">${R.ladder.map((_, i) => `<i class="${i < t.index ? 'on' : i === t.index ? 'cur' : ''}"></i>`).join('')}</div><em>${t.index >= 0 ? `${t.index + 1}단계 · ${esc(t.label)}` : '아직 시작 전'}</em></div>`).join('')
        + `<h4 class="th4">자주 틀리는 유형</h4>${(() => { const e = {}; M.forEach(t => t.errors.forEach(x => e[x.pattern] = (e[x.pattern] || 0) + x.count)); const l = Object.entries(e).sort((a, b) => b[1] - a[1]).slice(0, 4);
          return l.length ? l.map(([p, n]) => `<div class="err"><span>${esc(ERR[p] || p)}</span><b>${n}번</b></div>`).join('') : '<p class="tnone">아직 눈에 띄는 실수가 없어요</p>'; })()}`
        + M.filter(t => t.note || t.plateau).map(t => `<div class="note">💡 ${TOPIC[t.topic]}: ${esc(t.note || '같은 단계에 오래 머물러 있어요. 그림이나 구체물로 함께 풀어 보세요.')}</div>`).join('')}</section>`;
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
    $('report').innerHTML = stats + `<div class="g2">${left}${right}</div><section class="card" style="margin-top:14px">${recent}</section>`;
    $('report').querySelectorAll('.nrow').forEach(row => {
      const btn = row.querySelector('button'), ta = row.querySelector('textarea');
      btn.onclick = async () => {
        btn.disabled = true; const r = await Auth.call('/api/parent/observe', { method: 'POST', body: { id: +row.dataset.id, note: ta.value } }); btn.disabled = false;
        if (r.status === 401) return Auth.expired();
        toast(r.ok ? '관찰 일지를 저장했어요' : '저장하지 못했어요');
      };
    });
  }

  // ── 출제위원 (그림 창고·요청함·학습지는 엔진 작업 뒤 연결) ──
  function renderAuthor() {
    $('author').innerHTML = `<div class="wg"><div class="wcard"><span class="ic">🖼️</span><h4>그림 요청함</h4><span class="num">준비 중</span><p>문제에 필요한데 창고에 없는 그림이 여기에 쌓여요. 프롬프트를 복사해 ChatGPT로 만들고 올리면 돼요.</p></div>
      <div class="wcard"><span class="ic">🗃️</span><h4>그림 창고</h4><span class="num">준비 중</span><p>한 번 올린 그림은 낱말로 찾아서 계속 다시 써요. 승인한 그림만 문제에 들어가요.</p></div>
      <div class="wcard"><span class="ic">🖨️</span><h4>학습지 만들기</h4><span class="num">준비 중</span><p>엔진 문항으로 A4 학습지를 만들고 인쇄하거나 PDF로 저장해요.</p></div></div>
      <p class="tnone">출제위원 기능은 엔진의 그림 창고 작업과 함께 이어서 만들어요.</p>`;
  }

  function gate() { $('pApp').hidden = true; $('pGate').hidden = false; }
  $('pGateBtn').onclick = () => Auth.login();
  function onAuth() {
    if (!Auth.isReady()) return;
    if (Auth.isParent()) { $('pGate').hidden = true; $('pApp').hidden = false; openTab(tab, true); }
    else if (Auth.user()) { location.replace('/'); }        // 아이로 로그인돼 있으면 보호자 페이지에 들어올 수 없음
    else { gate(); $('pGateBtn').textContent = '보호자 로그인'; }
  }
  document.addEventListener('wooah:auth', onAuth);
  onAuth();
})();
