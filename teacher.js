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
    $('gLockI').checked = !!R.game_lock_inwoo; $('gLockA').checked = !!R.game_lock_ain;
    $('gLimI').checked = !!R.game_limit_inwoo; $('gLimA').checked = !!R.game_limit_ain; $('gWinH').value = R.game_win_h ?? 4; $('gWinN').value = R.game_win_n ?? 10;
    for (const k of ['inwoo', 'ain']) for (const [id, key, div] of KIDF) { const v = R[key + '_' + k]; $(id + '_' + k).value = v == null ? '' : v / div; }
    syncChk();
    $('logBody').innerHTML = data.log.map(l => {
      const src = l.kind === 'parent' ? 'parent' : l.source, label = l.kind === 'parent' ? '보호자' : SRC[l.source] || l.source;
      return `<tr><td>${when(l.created_at)}</td><td>${esc(l.name)}</td><td>${esc(l.reason || '')}</td><td><span class="src ${src}">${label}</span></td>
<td class="n ${l.amount_x2 > 0 ? 'up' : 'dn'}">${l.amount_x2 > 0 ? '+' : ''}${f(l.amount_x2)}</td><td class="n">${f(l.after_x2)}</td></tr>`;
    }).join('') || '<tr><td colspan="6" style="text-align:center;color:#8b4d37;padding:24px">아직 포인트 기록이 없어요</td></tr>';
  }

  const KIDF = [['kUnit', 'unit_x10', 10], ['kBonus', 'course_bonus_x2', 2], ['kCap', 'daily_cap_x2', 2], ['kBig', 'big_game_x2', 2]];   // 아이별 기준 칸
  async function adjust(k, amt, card) {
    const why = (reason[k] ?? '칭찬').slice(0, 40), name = data.kids.find(x => x.id === k)?.name || '';
    card.querySelectorAll('[data-a]').forEach(b => b.disabled = true);
    const r = await Auth.call('/api/parent/adjust', { method: 'POST', body: { user: k, amount_x2: amt, reason: why } });
    if (r.status === 401) return Auth.expired();
    if (!r.ok) { toast('저장하지 못했어요'); card.querySelectorAll('[data-a]').forEach(b => b.disabled = false); return; }
    toast(`${name} ${amt > 0 ? '+' : '−'}${f(Math.abs(amt))}P (${why})`);
    load();
  }

  function syncChk() { for (const k of ['cOn', 'cFast', 'gLockI', 'gLockA', 'gLimI', 'gLimA']) $(k + 'Tx').textContent = $(k).checked ? '켜짐' : '꺼짐'; }
  $('cOn').onchange = $('cFast').onchange = $('gLockI').onchange = $('gLockA').onchange = $('gLimI').onchange = $('gLimA').onchange = syncChk;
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
      game_lock_inwoo: $('gLockI').checked ? 1 : 0, game_lock_ain: $('gLockA').checked ? 1 : 0,
      game_limit_inwoo: $('gLimI').checked ? 1 : 0, game_limit_ain: $('gLimA').checked ? 1 : 0 });
    const gi = { game_win_h: 'gWinH', game_win_n: 'gWinN' };
    for (const k of ['inwoo', 'ain']) for (const [id, key, mul] of KIDF) { const raw = $(id + '_' + k).value.trim(); if (raw === '') { body[key + '_' + k] = null; continue; } const v = Math.round(parseFloat(raw) * mul); if (!Number.isFinite(v) || v < 0) { m.className = 'msg'; m.textContent = '아이별 기준은 0 이상의 숫자로 넣어 주세요'; return; } body[key + '_' + k] = v; }
    for (const [k, id] of Object.entries(gi)) { const v = Number($(id).value); if (!Number.isInteger(v)) { m.className = 'msg'; m.textContent = '게임 판수는 정수로 넣어 주세요'; return; } body[k] = v; }
    const r = await Auth.call('/api/parent/rules', { method: 'PUT', body });
    if (r.status === 401) return Auth.expired();
    m.className = r.ok ? 'msg ok' : 'msg'; m.textContent = r.ok ? '규칙을 저장했어요. 게임장에도 바로 적용돼요' : '저장하지 못했어요 (범위를 확인해 주세요)';
    if (r.ok) { data.rules = r.rules; render(); }
  };


  // ── 탭 ──
  // ── 🖥️ 집 컴퓨터 전원 ──
  let pw = null, pwEdit = null;
  const DK = '월화수목금토일';
  const hm = iso => iso ? new Date(iso).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false }) : '-';
  async function loadPower() {
    $('pc').innerHTML = '<p class="tload">집 컴퓨터 상태를 불러오는 중…</p>';
    const r = await Auth.call('/api/parent/power/status');
    if (r.status === 401) return Auth.expired();
    if (r.error) { $('pc').innerHTML = `<section class="card"><h3>🖥️ 집 컴퓨터</h3><p class="tnone">${r.error === 'engine_off' ? '집 컴퓨터가 꺼져 있거나 엔진이 연결되지 않았어요. 켜져 있을 때 설정할 수 있어요.' : '불러오지 못했어요'}</p></section>`; return; }
    pw = r; pwEdit = JSON.parse(JSON.stringify(r.settings)); renderPower();
  }
  async function pwPost(sub, b, method = 'POST') {
    const r = await Auth.call('/api/parent/power/' + sub, { method, body: b });
    if (r.status === 401) return Auth.expired();
    if (r.error) { toast(r.detail ? (typeof r.detail === 'string' ? r.detail : '입력값을 확인해 주세요') : '집 컴퓨터에 전하지 못했어요'); return null; }
    pw = r; return r;
  }
  function renderPower() {
    const S = pwEdit, live = pw.settings, dirty = JSON.stringify(S) !== JSON.stringify(live);
    const nextLine = live.enabled ? `<div class="pwnext"><div><small>다음에 꺼짐</small><b>${pw.skip_tonight ? '오늘 밤은 안 꺼요' : hm(pw.next_off)}</b></div><div><small>다음에 켜짐</small><b>${hm(pw.next_on)}</b></div><div><small>지금</small><b>${pw.studying ? '📚 아이가 공부 중' : '조용해요'}</b></div></div>` : '<p class="tnone">자동으로 켜고 끄기가 꺼져 있어요. 아래에서 시간을 정하고 켜 주세요.</p>';
    const rows = S.days.map((d, i) => `<tr class="${i >= 5 ? 'we' : ''}"><th>${DK[i]}</th>
      <td><label class="pwchk"><input type="checkbox" data-d="${i}" data-k="use_on" ${d.use_on ? 'checked' : ''} aria-label="${DK[i]}요일 켜기"><i>켜기</i></label><input type="time" data-d="${i}" data-k="on" value="${d.on}" ${d.use_on ? '' : 'disabled'}></td>
      <td><label class="pwchk"><input type="checkbox" data-d="${i}" data-k="use_off" ${d.use_off ? 'checked' : ''} aria-label="${DK[i]}요일 끄기"><i>끄기</i></label><input type="time" data-d="${i}" data-k="off" value="${d.off}" ${d.use_off ? '' : 'disabled'}></td></tr>`).join('')
      + (S.vacation ? (v => `<tr class="vac ${S.use_vacation ? '' : 'off'}"><th>방학<br>공휴일</th>
      <td><label class="pwchk"><input type="checkbox" data-d="v" data-k="use_on" ${v.use_on ? 'checked' : ''} ${S.use_vacation ? '' : 'disabled'} aria-label="방학·공휴일 켜기"><i>켜기</i></label><input type="time" data-d="v" data-k="on" value="${v.on}" ${v.use_on && S.use_vacation ? '' : 'disabled'}></td>
      <td><label class="pwchk"><input type="checkbox" data-d="v" data-k="use_off" ${v.use_off ? 'checked' : ''} ${S.use_vacation ? '' : 'disabled'} aria-label="방학·공휴일 끄기"><i>끄기</i></label><input type="time" data-d="v" data-k="off" value="${v.off}" ${v.use_off && S.use_vacation ? '' : 'disabled'}></td></tr>`)(S.vacation) : '');
    const homeDays = (pw.home_days || []).map(d => { const t = new Date(d + 'T00:00:00+09:00'); return `${t.getMonth() + 1}/${t.getDate()}`; });
    const LOGI = { on: '🟢', off: '⚫', warn: '⏰', wait: '📚', skip: '🌙', setup: '⚙️', test: '🧪' };
    $('pc').innerHTML = `<div class="pwgrid">
      <section class="card"><h3>🖥️ 집 컴퓨터 지금</h3>${nextLine}
        <div class="pwbtns">${live.enabled ? `<button class="savebtn alt" id="pcSkip">${pw.skip_tonight ? '↺ 오늘 밤 다시 끄기' : '🌙 오늘만 끄지 않기'}</button>` : ''}
          <button class="savebtn alt" id="pcOff" ${pw.off_pending ? 'disabled' : ''}>${pw.off_pending ? '1분 뒤 꺼져요…' : '⏻ 지금 끄기'}</button></div>
        <h4 class="th4">최근 기록</h4>${pw.log.length ? pw.log.map(l => `<div class="err"><span>${LOGI[l.kind] || '•'} ${esc(l.text)}</span><small>${hm(l.created_at)}</small></div>`).join('') : '<p class="tnone">아직 기록이 없어요</p>'}
      </section>
      <section class="card"><h3>⏰ 켜고 끄는 시간</h3>
        <label class="pwsw"><input type="checkbox" id="pcOn" ${S.enabled ? 'checked' : ''}><span>자동으로 켜고 끄기</span></label>
        <table class="pwtab"><thead><tr><th></th><th>켜는 시간</th><th>끄는 시간</th></tr></thead><tbody>${rows}</tbody></table>
        <div class="pwcopy"><button class="savebtn alt sm" data-copy="wd">월요일 시간을 평일에 모두</button><button class="savebtn alt sm" data-copy="we">토요일 시간을 일요일에도</button></div>
        ${S.vacation ? `<label class="pwchk vacsw"><input type="checkbox" id="pcVac" ${S.use_vacation ? 'checked' : ''}>학사일정의 방학·공휴일인 평일은 '방학·공휴일' 시간으로</label>
        <p class="pwhint">${pw.home_today ? '오늘은 방학·공휴일 시간이에요. ' : ''}${homeDays.length ? `앞으로 2주 중 방학·공휴일 평일: ${homeDays.join(', ')}` : '앞으로 2주 안에는 방학·공휴일 평일이 없어요.'}</p>` : ''}
        <h4 class="th4">세부 옵션</h4>
        <div class="pwopt"><span>끄는 방식</span><div class="vseg sm"><button data-mode="hibernate" aria-pressed="${S.mode === 'hibernate'}">최대 절전 (켜기 가능)</button><button data-mode="shutdown" aria-pressed="${S.mode === 'shutdown'}">완전 종료</button></div></div>
        <p class="pwhint">${S.mode === 'hibernate' ? '최대 절전은 꺼진 것과 거의 같고, 정한 시간에 프로그램이 컴퓨터를 켤 수 있어요. 직접 끌 때는 시작 메뉴 \'시스템 종료\' 대신 <b>전원 버튼</b>이나 바탕화면 <b>컴퓨터 끄기</b>를 써 주세요 (시스템 종료로 끄면 안 켜져요). 처음 한 번 아래 <b>깨우기 시험</b>으로 확인해 주세요.' : '⚠️ 완전 종료로 끄면 정한 시간에 <b>켜지지 않아요</b>. 자동으로 켜지게 하려면 <b>최대 절전</b>을 골라 주세요. (직접 끌 때도 시작 메뉴 \'시스템 종료\' 대신 전원 버튼이나 바탕화면 \'컴퓨터 끄기\'를 쓰면 다시 켜져요)'}</p>
        <div class="pwopt"><span>끄기 전 알림</span><select id="pcWarn">${[0, 5, 10, 15, 30].map(n => `<option value="${n}" ${S.warn_min === n ? 'selected' : ''}>${n ? n + '분 전' : '알림 없음'}</option>`).join('')}</select></div>
        <div class="pwopt"><span>공부 중이면</span><label class="pwchk"><input type="checkbox" id="pcProt" ${S.protect_study ? 'checked' : ''}>끝날 때까지 미루기</label>
          <select id="pcMax" ${S.protect_study ? '' : 'disabled'}>${[30, 60, 90, 120].map(n => `<option value="${n}" ${S.postpone_max === n ? 'selected' : ''}>최대 ${n}분</option>`).join('')}</select></div>
        <div class="pwsave"><button class="savebtn" id="pcSave" ${dirty ? '' : 'disabled'}>${dirty ? '저장하기' : '저장됨'}</button>${dirty ? '<button class="savebtn alt" id="pcUndo">되돌리기</button>' : ''}</div>
      </section>
      <section class="card"><h3>🧪 깨우기 시험</h3><p class="pwhint">누르면 <b>1분 뒤 최대 절전</b>에 들어가고, 그로부터 <b>3분 뒤</b> 컴퓨터가 스스로 켜져야 해요. 켜진 뒤 이 화면 '최근 기록'에 🟢 깨어났어요가 보이면 성공이에요. 컴퓨터를 쓰는 사람이 없을 때 해 주세요.</p>
        <button class="savebtn alt" id="pcTest" ${pw.test_pending ? 'disabled' : ''}>${pw.test_pending ? '시험 중… (1분 뒤 절전)' : '깨우기 시험하기'}</button>
        <p class="pwhint">바탕화면의 <b>'오늘은 컴퓨터 끄지 않기'</b>를 눌러도 그날 밤은 꺼지지 않아요.</p></section></div>`;
    $('pc').querySelectorAll('[data-d]').forEach(x => x.onchange = () => { const d = x.dataset.d === 'v' ? S.vacation : S.days[x.dataset.d]; d[x.dataset.k] = x.type === 'checkbox' ? x.checked : x.value; renderPower(); });
    $('pc').querySelectorAll('[data-copy]').forEach(x => x.onclick = () => { if (x.dataset.copy === 'wd') for (let i = 1; i < 5; i++) S.days[i] = { ...S.days[0] }; else S.days[6] = { ...S.days[5] }; renderPower(); });
    $('pc').querySelectorAll('[data-mode]').forEach(x => x.onclick = () => { S.mode = x.dataset.mode; renderPower(); });
    $('pcOn').onchange = e => { S.enabled = e.target.checked; renderPower(); };
    if ($('pcVac')) $('pcVac').onchange = e => { S.use_vacation = e.target.checked; renderPower(); };
    $('pcWarn').onchange = e => { S.warn_min = +e.target.value; renderPower(); };
    $('pcProt').onchange = e => { S.protect_study = e.target.checked; renderPower(); };
    $('pcMax').onchange = e => { S.postpone_max = +e.target.value; renderPower(); };
    if ($('pcUndo')) $('pcUndo').onclick = () => { pwEdit = JSON.parse(JSON.stringify(pw.settings)); renderPower(); };
    $('pcSave').onclick = async () => { $('pcSave').disabled = true; if (await pwPost('settings', S, 'PUT')) { pwEdit = JSON.parse(JSON.stringify(pw.settings)); toast('집 컴퓨터에 저장했어요'); } renderPower(); };
    if ($('pcSkip')) $('pcSkip').onclick = async () => { if (await pwPost('skip-tonight', { skip: !pw.skip_tonight })) toast(pw.skip_tonight ? '오늘 밤은 끄지 않아요' : '오늘 밤에도 정한 시간에 꺼요'); renderPower(); };
    $('pcOff').onclick = async () => { if (!confirm('1분 뒤 집 컴퓨터를 끌까요?' + (pw.studying ? '\n지금 아이가 공부 중이에요!' : ''))) return; if (await pwPost('off-now', { confirm: true })) toast('1분 뒤 꺼져요'); renderPower(); };
    $('pcTest').onclick = async () => { if (!confirm('1분 뒤 최대 절전에 들어가고, 3분 뒤 스스로 켜지는지 시험해요. 진행할까요?')) return; if (await pwPost('test-wake', {})) toast('1분 뒤 절전에 들어가요. 4~5분 뒤 다시 열어 보세요'); renderPower(); };
  }
  // ── 📖 낱말 사전 · 아이에게 맞는 영단어 ──
  const LX = { q: '', res: null, kid: 'ain', purpose: 'listen', pick: null, prof: null, busy: false };
  const KIDPID = { inwoo: 'HYO_PROFILE_001', ain: 'HYO_PROFILE_002' }, KIDKO = { inwoo: '인우', ain: '아인' };
  async function loadLex() {
    $('lex').innerHTML = '<p class="tload">낱말 사전을 여는 중…</p>';
    const [pf, pk] = await Promise.all([Auth.call('/api/parent/lexicon/profile/' + KIDPID[LX.kid]),
      Auth.call('/api/parent/lexicon/en/pick', { method: 'POST', body: { profile_id: KIDPID[LX.kid], purpose: LX.purpose, count: 16 } })]);
    if ([pf, pk].some(r => r.status === 401)) return Auth.expired();
    if (pf.error) { $('lex').innerHTML = `<section class="card"><p class="tnone">${pf.error === 'engine_off' ? '🖥️ 집 컴퓨터가 꺼져 있어서 낱말 사전을 열 수 없어요.' : '불러오지 못했어요'}</p></section>`; return; }
    LX.prof = pf; LX.pick = pk.error ? null : pk; drawLex();
  }
  function drawLex() {
    const R = LX.res, P = LX.prof, pats = P.patterns, prof = P.profile;
    const card = !R ? '<p class="tnone">영어나 한글 낱말을 찾아보세요. 예: cake, 나비</p>' : R.lang === 'en' ? (() => {
      const f = R.fit || {}, fitRow = k => f[k] ? `<div class="lxfit"><b>${KIDKO[k]}</b><span>듣기 ${Math.round(f[k].listen.score * 100)}점</span><span>읽기 ${Math.round(f[k].read.score * 100)}점</span><small>${esc((f[k].read.why || []).concat(f[k].listen.why || []).filter((x, i, a) => a.indexOf(x) === i).slice(0, 4).join(' · '))}</small></div>` : '';
      return `<div class="lxhead"><b class="lxw">${esc(R.word)}</b>${R.found ? `<span class="chip">${esc(R.pattern || '')}</span>${R.aoa ? `<span class="chip">영어권 ${R.aoa}세쯤 배움</span>` : ''}${R.sight ? '<span class="chip">사이트 워드</span>' : ''}` : '<span class="chip">엔진 낱말 표에 없음</span>'}</div>
        ${(R.ko || []).map(k => `<div class="lxsense"><b>${esc(k.w)}</b> ${esc((k.senses || [])[0] || '')}</div>`).join('')}
        ${R.mw ? Object.entries(R.mw).map(([n, v]) => `<div class="lxsense"><small>${n === 'elementary' ? 'Merriam-Webster 초등' : 'Merriam-Webster 학습자'}</small> ${esc((v.defs || []).join(' / '))}${v.audio ? ` <button class="savebtn alt sm" data-aud="${esc(v.audio)}">🔊</button>` : ''}</div>`).join('') : `<p class="lxnote">${R.mw_ready ? '이 낱말은 Merriam-Webster에 없어요.' : 'Merriam-Webster 키를 넣으면 초등용 영영 뜻과 원어민 발음이 함께 나와요.'}</p>`}
        ${R.found ? `<div class="lxfits">${fitRow('ain')}${fitRow('inwoo')}</div>` : ''}
        <div class="lxlinks"><a href="${esc(R.links.naver)}" target="_blank" rel="noopener">네이버 사전에서 보기 ↗</a><a href="${esc(R.links.cambridge)}" target="_blank" rel="noopener">케임브리지에서 보기 ↗</a></div>`;
    })() : `<div class="lxhead"><b class="lxw">${esc(R.word)}</b>${R.found ? '' : '<span class="chip">한국어기초사전 초급·중급에 없음</span>'}</div>
        ${(R.senses || []).map(s => `<div class="lxsense"><span class="chip">${esc(s.level)}</span><small>${esc(s.pos)}</small> ${esc(s.ko)}<br><small>영어: ${esc(s.en)}${s.example ? ` · 예: ${esc(s.example)}` : ''}</small></div>`).join('')}
        <div class="lxlinks"><a href="${esc(R.links.naver)}" target="_blank" rel="noopener">네이버 국어사전 ↗</a><a href="${esc(R.links.stdict)}" target="_blank" rel="noopener">표준국어대사전 ↗</a></div>`;
    const words = LX.pick ? LX.pick.words.map(w => `<button class="lxword st-${esc(w.status)}" data-w="${esc(w.word)}" title="${esc(w.why.join(' · '))}"><b>${esc(w.word)}</b><small>${esc((w.ko || [])[0] || '')}</small><i>${w.status === 'new' ? '새 낱말' : w.status === 'strong' ? '잘함' : '연습 중'}</i></button>`).join('') : '<p class="tnone">추천을 불러오지 못했어요</p>';
    $('lex').innerHTML = `<div class="pwgrid lxgrid">
      <section class="card"><h3>📖 낱말 찾기</h3><form class="lxsearch" id="lxForm"><input id="lxQ" placeholder="cake, 나비 …" value="${esc(LX.q)}" autocomplete="off"><button class="savebtn" ${LX.busy ? 'disabled' : ''}>찾기</button></form>${card}
        <p class="lxnote">한국어: 국립국어원 한국어기초사전 · 영어: 습득 연령(Kuperman 2012), 구체성(Brysbaert 2014), 철자 패턴</p></section>
      <section class="card"><h3>🎯 ${KIDKO[LX.kid]}에게 맞는 영단어</h3>
        <div class="vseg sm"><button data-k="ain" aria-pressed="${LX.kid === 'ain'}">아인</button><button data-k="inwoo" aria-pressed="${LX.kid === 'inwoo'}">인우</button></div>
        <div class="vseg sm" style="margin-top:8px"><button data-p="listen" aria-pressed="${LX.purpose === 'listen'}">듣기용 (그림 고르기)</button><button data-p="read" aria-pressed="${LX.purpose === 'read'}">읽기용</button></div>
        <p class="pwhint">나이 ${prof.age}세 기준, ${LX.purpose === 'read' ? '배운 철자로 읽을 수 있는 낱말만' : '그림으로 분명하고 한국어로 아는 낱말 위주로'} 골랐어요. 아는 낱말과 새 낱말을 섞어요(새 낱말 ${Math.round(prof.new_share * 100)}%). 낱말을 누르면 '낱말 찾기' 칸에 자세히 나와요.</p>
        <div class="lxwords">${words}</div>
        <h4 class="th4">읽기에 쓰는 철자 (배운 것만 체크)</h4>
        <div class="lxpats">${Object.entries(pats).map(([k, v]) => `<label class="pwchk"><input type="checkbox" data-pat="${k}" ${prof.read_patterns.includes(k) ? 'checked' : ''}>${esc(v)}</label>`).join('')}</div>
        <div class="pwopt"><span>나이</span><input type="number" id="lxAge" min="3" max="13" step="0.5" value="${prof.age}" class="lxage"><span>새 낱말</span><select id="lxNew">${[0.15, 0.25, 0.35].map(v => `<option value="${v}" ${Math.abs(prof.new_share - v) < 0.01 ? 'selected' : ''}>${Math.round(v * 100)}%</option>`).join('')}</select><button class="savebtn alt sm" id="lxSave">저장</button></div>
      </section></div>`;
    $('lxForm').onsubmit = e => { e.preventDefault(); lxFind($('lxQ').value); };
    $('lex').querySelectorAll('[data-w]').forEach(b => b.onclick = () => lxFind(b.dataset.w).then(() => $('lxForm')?.scrollIntoView({ behavior: 'smooth', block: 'start' })));
    $('lex').querySelectorAll('[data-k]').forEach(b => b.onclick = () => { LX.kid = b.dataset.k; loadLex(); });
    $('lex').querySelectorAll('[data-p]').forEach(b => b.onclick = () => { LX.purpose = b.dataset.p; loadLex(); });
    $('lex').querySelectorAll('[data-aud]').forEach(b => b.onclick = () => { try { new Audio(b.dataset.aud).play(); } catch { /* */ } });
    $('lxSave').onclick = async () => {
      const body = { age: Number($('lxAge').value), new_share: Number($('lxNew').value), read_patterns: [...$('lex').querySelectorAll('[data-pat]:checked')].map(x => x.dataset.pat) };
      const r = await Auth.call('/api/parent/lexicon/profile/' + KIDPID[LX.kid], { method: 'PUT', body });
      if (r.status === 401) return Auth.expired();
      toast(r.error ? '저장하지 못했어요' : `${KIDKO[LX.kid]} 기준을 저장했어요`); loadLex();
    };
  }
  async function lxFind(q) {
    q = String(q || '').trim(); if (!q) return; LX.q = q; LX.busy = true;
    const lang = /[가-힣]/.test(q) ? 'ko' : 'en';
    const r = await Auth.call(`/api/parent/lexicon/${lang}/${encodeURIComponent(q.slice(0, 40))}`);
    LX.busy = false;
    if (r.status === 401) return Auth.expired();
    LX.res = r.error ? null : { ...r, lang }; if (r.error) toast('찾지 못했어요'); drawLex();
  }
  const qs = new URLSearchParams(location.search);
  let tab = ['report', 'author', 'points', 'pc', 'lex'].includes(qs.get('tab')) ? qs.get('tab') : 'report', kid = qs.get('kid') === 'ain' ? 'ain' : 'inwoo';
  function openTab(t, first) {
    tab = t;
    document.querySelectorAll('.ttab').forEach(x => { x.classList.toggle('on', x.dataset.tab === t); x.setAttribute('aria-selected', x.dataset.tab === t); });
    document.querySelectorAll('.kseg button').forEach(b => b.classList.toggle('on', b.dataset.kid === kid));
    ['report', 'author', 'points', 'pc', 'lex'].forEach(x => $('tab-' + x).hidden = x !== t);
    history.replaceState(null, '', `/teacher?tab=${t}${t === 'report' ? '&kid=' + kid : ''}`);
    if (t === 'points') load(); else if (t === 'report') loadReport(); else if (t === 'pc') loadPower(); else if (t === 'lex') loadLex(); else renderAuthor();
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
  // ── 📝 종이 과제 (엔진이 필요할 때 내는 A4 한 장) ──
  const PST = { new: ['새 과제', 'new'], submitted: ['채점 기다리는 중', 'wait'], graded: ['채점 완료 +2P', 'done'] };
  async function loadPaper(who) {
    const box = $('paperBox'); if (!box) return;
    const r = await Auth.call('/api/parent/paper/' + who);
    if (r.status === 401) return Auth.expired();
    if (r.error) { box.innerHTML = ''; return; }
    const T = r.tasks || [], cur = T.find(t => t.status !== 'graded');
    const pct = v => v == null ? '–' : Math.round(v * 100) + '%';
    box.innerHTML = `<section class="card ysum ppr" style="margin-top:14px"><h3>📝 종이 과제 <small class="logsub">손으로 쓴 걸 확인해야 할 때만 · 한 주 최대 1장</small></h3>
      ${cur ? `<div class="pcur"><div class="pt"><b>${esc(cur.title)}</b> <span class="pchip ${PST[cur.status][1]}">${PST[cur.status][0]}</span> <small>${esc(cur.task_id)}</small></div>
        <p class="pwhy"><b>왜 내나요?</b> ${esc(cur.reason)}</p>
        <div class="pbtns"><a class="savebtn" href="/paper?id=${encodeURIComponent(cur.task_id)}" target="_blank" rel="noopener">🖨️ 인쇄 / PDF</a>
        <label class="savebtn alt pup" id="pUpBtn">📷 사진 올리기<input type="file" id="pFile" accept="image/*" multiple hidden></label></div>
        <div class="pdrop" id="pDrop">${cur.photos ? `✅ 사진 ${cur.photos}장 올렸어요. 채팅에서 Claude에게 <b>"과제 확인"</b>이라고 말하면 채점해서 넣어요.` : '사진을 여기에 끌어다 놓아도 돼요 · 종이만 찍어 주세요 (얼굴 X)'}</div></div>`
      : `<p class="tnone">지금 낼 종이 과제가 없어요. 엔진이 필요하다고 볼 때 여기에 떠요.</p>`}
      <div class="pnew"><select id="pKind">${Object.entries(r.kinds || {}).filter(([k]) => who === 'ain' ? k === 'hwrite' : k !== 'hwrite').map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}</select><button class="savebtn alt sm" id="pNew">직접 과제 내기</button></div>
      ${T.filter(t => t.status === 'graded').slice(0, 4).map(t => `<div class="ysub"><b>${esc(t.title)}</b> <small>${esc(t.task_id)}</small>
        <div class="chips"><span class="chip">화면 ${pct(t.result?.screen_accuracy)}</span><span class="chip w">종이 ${pct(t.result?.paper_accuracy)}</span>${(t.result?.items || []).filter(x => !x.correct && x.note).map(x => `<span class="chip w">${x.n}번 ${esc(x.note)}</span>`).join('')}</div>${t.result?.summary ? `<p class="tnone">${esc(t.result.summary)}</p>` : ''}</div>`).join('')}</section>`;
    const up = async files => {
      const id = cur && cur.task_id; if (!id) return;
      for (const f of [...files].slice(0, 6)) {
        $('pDrop').textContent = '올리는 중…';
        const url = await shrink(f);
        const x = await Auth.call('/api/parent/paper/task/' + id + '/photo', { method: 'POST', body: { data_url: url } });
        if (x.error) { toast('사진을 올리지 못했어요 ' + (x.detail || '')); break; }
      }
      loadPaper(who);
    };
    if (cur) {
      $('pFile').onchange = e => up(e.target.files);
      const d = $('pDrop');
      d.ondragover = e => { e.preventDefault(); d.classList.add('on'); }; d.ondragleave = () => d.classList.remove('on');
      d.ondrop = e => { e.preventDefault(); d.classList.remove('on'); up(e.dataTransfer.files); };
    }
    $('pNew').onclick = async () => { const x = await Auth.call('/api/parent/paper/' + who + '/new', { method: 'POST', body: { kind: $('pKind').value } }); if (x.error) toast('만들지 못했어요'); loadPaper(who); };
  }
  function shrink(file) {   // 큰 사진은 긴 쪽 2000px JPEG로 줄여서 올림
    return new Promise((res, rej) => { const img = new Image(), u = URL.createObjectURL(file);
      img.onload = () => { const k = Math.min(1, 2000 / Math.max(img.width, img.height)), c = document.createElement('canvas');
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(u); res(c.toDataURL('image/jpeg', 0.85)); };
      img.onerror = rej; img.src = u; });
  }
  async function loadReport() {
    const my = ++repSeq; if (view === 'fx') return loadEffect(my);
    $('report').innerHTML = viewBar() + '<p class="tload">기록을 불러오는 중…</p>'; bindView();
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
    const SK = R.skills, order = ['dict', 'ko', 'en', 'life', 'wise', 'story', 'read', 'num', 'book', 'nuri'];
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
    const SC = R.school, Y = SC && SC.year_summary, PH = { term: '학기 중', term_end: '학년 마무리 점검 기간', winter: '겨울방학', summer: '여름방학', year_end: '학년말 방학', vacation: '방학' };
    const schoolCard = !SC ? '' : `<section class="card ysum" style="margin-top:14px"><h3>🏫 학사일정 <small class="logsub">${PH[SC.today.phase] || ''}${SC.today.name ? ' · ' + esc(SC.today.name) : ''}${SC.today.school_days_left != null ? ` · 종업식까지 수업 ${SC.today.school_days_left}일` : ''}${SC.today.next_vacation ? ` · 다음 방학 ${esc(SC.today.next_vacation.name)} ${SC.today.next_vacation.start.slice(5).replace('-', '/')}` : ''}</small></h3>
      <p class="pwhint">${{ term: '평소 코스로 공부해요.', term_end: '오늘의 코스가 한 해 배운 주제를 고루 돌며 마무리 점검을 해요. 아래 정리가 2학년 시작점이 돼요.', winter: '방학 동안 코스가 복습과 약한 부분 보충 위주예요.', summer: '방학 동안 코스가 복습과 약한 부분 보충 위주예요.', year_end: '다음 학년 계산 단계까지 열려 있어요 (잘하면 저절로 올라가요). 3월에 새 학사일정을 넣어 주세요.' }[SC.today.phase] || ''}</p>
      ${SC.units && SC.units.known ? `<div class="chips" style="margin:6px 0 4px">${SC.units.current ? `<span class="chip">📘 학교 수학 진도: ${SC.units.current.grade}-${SC.units.current.sem} ${SC.units.current.unit_no ? SC.units.current.unit_no + '단원 ' : ''}${esc(SC.units.current.unit || '')} <small>(${SC.units.current.by === 'notice' ? '알림장으로 확인' : '날짜로 추정'})</small></span>` : ''}${SC.units.today ? `<span class="chip">🗺️ 오늘 코스: ${esc(SC.units.today.label)} · ${esc(SC.units.today.title)}</span>` : ''}</div>` : ''}
      ${Y ? `<h4 class="th4">학년 마무리 정리</h4>${Y.subjects.filter(s => s.strong.length || s.weak.length).map(s => `<div class="ysub"><b>${esc(s.subject_ko)}</b> <small>기능 ${s.skills}개</small><div class="chips">${s.strong.map(x => `<span class="chip">${esc(x)}</span>`).join('')}${s.weak.map(x => `<span class="chip w">${esc(x)}</span>`).join('')}</div></div>`).join('') || '<p class="tnone">아직 정리할 기록이 적어요</p>'}<p class="tnone">초록 = 잘함 · 빨강 = 아직 도움이 필요</p>` : ''}</section>`;
    const NT = R.notices, md = d => { const t = new Date(d + 'T00:00:00+09:00'); return `${t.getMonth() + 1}/${t.getDate()}(${'일월화수목금토'[t.getDay()]})`; };
    const noticeCard = !NT ? '' : `<section class="card ysum" style="margin-top:14px"><h3>📒 학교 알림장 <small class="logsub">최근 7일 · 엔진이 읽고 반영한 것</small></h3>${NT.length ? NT.map(n => `<div class="ysub"><b>${md(n.date)}</b>
      <div class="chips">${n.early_dismissal.map(e => `<span class="chip">🏠 ${md(e.date)} ${e.time} 하교</span>`).join('')}${n.topics.map(t => `<span class="chip">📝 ${esc(t.label)} → 코스 도전 칸</span>`).join('')}${n.dict_level ? `<span class="chip">✏️ 받아쓰기 ${n.dict_level}급</span>` : ''}${!n.early_dismissal.length && !n.topics.length && !n.dict_level ? '<span class="chip w">반영할 것 없음</span>' : ''}</div>
      <details class="nraw"><summary>원문 보기</summary><pre>${esc(n.text)}</pre></details></div>`).join('') : '<p class="tnone">최근 7일 알림장이 없어요</p>'}</section>`;
    // v3.27.0 실력 확인(진단평가) · 다시 도전 · 영어 말하기
    const DG = R.diag, RT = R.retry, SP = R.speak;
    const diagCard = !DG ? '' : `<section class="card ysum" style="margin-top:14px"><h3>🧭 실력 확인 <small class="logsub">${DG.due?.due ? '다음 코스 수학 칸이 실력 확인으로 나와요 · ' + esc(DG.due.reason) : esc(DG.due?.reason || '')}</small></h3>
      ${DG.now.map(v => `<div class="ysub"><b>${esc(v.topic_ko)}</b> ${esc(v.text.split(': ').slice(1).join(': '))} <small>${v.answers ? `근거 ${v.answers}문제${v.confident ? '' : ' · 아직 근거가 적어 대략적이에요'}` : '아직 근거가 없어요'}</small>
        <div class="dglv">${v.levels.map(l => `<span title="${esc(l.label_ko)}" class="${l.p >= .75 ? 'ok' : l.p >= .5 ? 'mid' : 'lo'}">${esc(l.label_ko.replace(/\s*\(.+\)/, ''))}</span>`).join('')}</div></div>`).join('')}
      ${DG.compare.length ? `<p class="pwhint">지금 계단 단계와 비교: ${DG.compare.map(c => `${esc(c.topic_ko)} — ${esc(c.note)}`).join(' · ')} <small>(2~3주 비교한 뒤 문제 고르기에 쓸지 정해요)</small></p>` : ''}
      ${DG.sessions.length ? `<details class="nraw"><summary>지난 실력 확인 ${DG.sessions.length}번</summary>${DG.sessions.map(x => `<p><b>${new Date(x.at).toLocaleDateString('ko-KR')}</b> ${x.correct}/${x.total} · ${x.text.map(esc).join(' ')}</p>`).join('')}</details>` : ''}
      ${DG.due?.due ? '' : '<button class="savebtn alt sm" id="diagReq">다음 코스에 실력 확인 넣기</button>'}</section>`;
    const retryCard = !RT && !SP ? '' : `<section class="card ysum" style="margin-top:14px"><h3>🔁 다시 도전 · 🎤 영어 말하기 <small class="logsub">최근 30일</small></h3>
      ${RT ? `<div class="ysub"><b>다시 도전</b> 해결 ${RT.cleared} · 기다리는 중 ${RT.pending} · 세 번 해도 어려움 ${RT.stuck}${RT.stuck_items.length ? `<div class="chips">${RT.stuck_items.map(x => `<span class="chip w">${esc(x.expr)} <small>(처음 답 ${esc(x.wrong)})</small></span>`).join('')}</div><small>이 문제들은 옆에서 같이 풀어 봐 주세요</small>` : ''}</div>` : ''}
      ${SP ? `<div class="ysub"><b>영어 말하기</b> ${{ ready: '준비됨', not_loaded: '준비됨', installing: '집 컴퓨터가 음성 인식을 설치하는 중', loading: '모델 불러오는 중', error: '설치 실패 — 다음 재시작 때 다시 시도해요', not_installed: '아직 설치 전' }[SP.status] || esc(SP.status)} · 말해 본 낱말 ${SP.words}개
        ${SP.good.length ? `<div class="chips">${SP.good.map(w => `<span class="chip">${esc(w)}</span>`).join('')}</div>` : ''}${SP.hard.length ? `<div class="chips">${SP.hard.map(w => `<span class="chip w">${esc(w)}</span>`).join('')}</div><small>잘 안 들린 낱말 — 아이 발음을 컴퓨터가 잘못 들은 것일 수도 있어요</small>` : ''}</div>` : ''}</section>`;
    $('report').innerHTML = viewBar() + stats + skills + `<div class="g2">${left}${right}</div>${schoolCard}${noticeCard}${diagCard}${retryCard}<div id="paperBox"></div>${dictCard}${tbCard}${eng}<section class="card" style="margin-top:14px">${recent}</section>`;
    bindView(); if (kid === 'inwoo') loadTextbook(); loadPaper(kid);
    if ($('diagReq')) $('diagReq').onclick = async () => { const x = await Auth.call('/api/parent/diag/request', { method: 'POST' }); toast(x.error ? '요청하지 못했어요 (집 컴퓨터 확인)' : '내일 코스 수학 칸이 실력 확인으로 나와요'); };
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

  // ── 학습 효과 · 숨은 목표 (보호자만) ──
  let view = 'rec', fxDays = 28, fxMore = false;
  const viewBar = () => `<div class="vseg"><button data-view="rec" aria-pressed="${view === 'rec'}">📋 이번 주 기록</button><button data-view="fx" aria-pressed="${view === 'fx'}">📈 학습 효과 · 🎯 숨은 목표</button></div>`;
  const bindView = () => $('report').querySelectorAll('[data-view]').forEach(b => b.onclick = () => { if (view === b.dataset.view) return; view = b.dataset.view; loadReport(); });
  const md = d => d ? `${+d.slice(5, 7)}/${+d.slice(8, 10)}` : '';
  const NS = 'http://www.w3.org/2000/svg';
  const svgEl = (svg, tag, a, txt) => { const e = document.createElementNS(NS, tag); for (const k in a) e.setAttribute(k, a[k]); if (txt != null) e.textContent = txt; svg.appendChild(e); return e; };
  const SUBJ_C = { dict: '#ff7657', en: '#3e8ed0', math: '#7ab52b', ko: '#a06bd6', life: '#f2a93b', wise: '#2fa79a', story: '#d36aa6', nuri: '#8a6d5a', book: '#b38b6d' };
  async function loadEffect(my) {
    $('report').innerHTML = viewBar() + '<p class="tload">학습 효과를 계산하는 중… (집 컴퓨터에서 계산해요)</p>'; bindView();
    const r = await Auth.call(`/api/parent/effect?user=${kid}&days=${fxDays}`);
    if (my !== repSeq) return;
    if (r.status === 401) return Auth.expired();
    if (!r.ok) { $('report').innerHTML = viewBar() + `<p class="tload">${r.status === 503 ? '🖥️ 집 컴퓨터가 꺼져 있어서 계산하지 못했어요. 켜지면 다시 열어 주세요.' : '불러오지 못했어요. 잠시 뒤 다시 열어 주세요.'}</p>`; bindView(); return; }
    renderEffect(r);
  }
  function goalCard(g) {
    const pc = g.progress, cls = { done: 'g', on_track: 'g', tight: 'y', behind: 'r' }[g.state] || 'n';
    return `<div class="goal ${cls}" data-gid="${g.id}"><div class="gh"><b>${esc(g.title)}</b><span class="gst ${cls}">${esc(g.state_ko)}</span></div>
      <div class="gbar"><i style="width:${pc}%"></i><span>${pc}%</span></div>
      <div class="gdates"><span>목표 <b>${md(g.target_date)}</b>${g.status === 'active' ? ` · ${g.days_left >= 0 ? g.days_left + '일 남음' : -g.days_left + '일 지남'}` : ''}</span>
        <span>${g.state === 'done' ? `달성 <b>${md((g.achieved_at || '').slice(0, 10))}</b>` : g.eta ? `예상 <b>${md(g.eta)}</b>` : '예상일은 기록이 더 쌓이면'}${g.per_day ? ` · 하루 +${g.per_day}%` : ''}</span></div>
      <ul class="gcrit">${g.criteria.map(c => `<li class="${c.met ? 'ok' : ''}">${c.met ? '✓' : '○'} ${esc(c.label)} <small>${esc(c.value)}</small></li>`).join('')}</ul>
      <p class="gplan">🤖 ${esc(g.plan.text)}</p>
      ${g.status === 'active' ? `<div class="gact"><input type="date" value="${g.plan.suggest_date || g.target_date}"><button class="savebtn alt" data-gdate>목표일 바꾸기</button>${g.plan.suggest_date ? `<button class="savebtn" data-gsug="${g.plan.suggest_date}">${md(g.plan.suggest_date)}로 미루기</button>` : ''}<button class="gdrop" data-gdrop>그만두기</button></div>` : ''}</div>`;
  }
  function renderEffect(R) {
    const K = R.kpi, dlt = K.acc_first != null && K.acc_last != null ? K.acc_last - K.acc_first : null, name = kid === 'inwoo' ? '인우' : '아인이';
    const per = `<div class="fxtabs">${[[7, '1주'], [28, '4주'], [90, '3개월'], [0, '전체']].map(([d, t]) => `<button data-days="${d}" aria-pressed="${fxDays === d}">${t}</button>`).join('')}<span>${md(R.from)} ~ ${md(R.to)} · 처음 답만 세요</span></div>`;
    const sum = `<div class="fxsum"><h5>🤖 한눈에 보기</h5>${R.summary.map(s => `<p>${esc(s)}</p>`).join('')}</div>`;
    const kinds = kid === 'inwoo' ? [['mul_table', '곱셈구구', '단', 2, 9], ['dict_level', '받아쓰기 급수표', '급', 1, 30]] : [];
    const today = R.to, plus = n => new Date(Date.parse(today) + n * 864e5).toISOString().slice(0, 10);
    const goals = `<section class="card fxgoal"><h3>🎯 숨은 목표 <small class="logsub">아이 화면에는 절대 안 나와요 · 엔진이 이 목표에 맞춰 문제 비중을 조정해요</small></h3>
      ${R.goals.length ? `<div class="goals">${R.goals.map(goalCard).join('')}</div>` : '<p class="tnone">아직 목표가 없어요. 아래 추천에서 고르거나 직접 정해 주세요.</p>'}
      ${R.recommended.length ? `<h4 class="th4">엔진이 추천하는 다음 목표 <small class="logsub">지금까지의 기록과 속도로 계산했어요</small></h4><div class="grec">${R.recommended.map((x, i) => `<div class="rec" data-ri="${i}"><b>${esc(x.title)}</b><small>${esc(x.why)}</small><div><input type="date" value="${x.suggest_date}"><button class="savebtn">목표로 정하기</button></div></div>`).join('')}</div>` : ''}
      ${kinds.length ? `<details class="gman"><summary>직접 정하기</summary><div class="dlist"><select id="gKind">${kinds.map(k => `<option value="${k[0]}">${k[1]}</option>`).join('')}</select><input id="gNum" type="number" min="1" max="30" value="5"><span id="gUnit">단</span><input id="gDate" type="date" value="${plus(21)}"><button class="savebtn" id="gAdd">목표 추가</button></div></details>` : ''}
      <p class="tnone">마스터 기준: 서로 다른 날 3번 90% 이상 · 최근 20문제 90% 이상 · 처음 잘한 날부터 7일 뒤에도 기억. 하루 반짝 잘한 것으로는 달성이 안 돼요.</p></section>`;
    const kpis = `<div class="kpis"><div class="card kpi"><div class="l">처음에 맞힌 비율</div><div class="v">${K.acc_last ?? '-'}${K.acc_last != null ? '%' : ''}${dlt != null && K.answers >= 15 ? `<small class="${dlt < 0 ? 'dn' : ''}">${dlt >= 0 ? '▲' : '▼'} ${Math.abs(dlt)}%p</small>` : ''}</div><div class="d">기간 처음 ${K.acc_first ?? '-'}% → 최근</div></div>
      <div class="card kpi"><div class="l">넘어선 것</div><div class="v">${K.wins}<small style="color:#9a7a66">개</small></div><div class="d">여러 번 틀리다 다시 맞힌 기능</div></div>
      <div class="card kpi"><div class="l">엔진이 판단·조정한 횟수</div><div class="v">${K.engine_changes}<small style="color:#9a7a66">번</small></div><div class="d">도움 단계 · 단계 이동 · 쪼개 보기 · 목표</div></div>
      <div class="card kpi"><div class="l">푼 문제 / 공부한 날 <small>(받아쓰기는 어절)</small></div><div class="v">${K.answers}<small style="color:#9a7a66">/ ${K.active_days}일</small></div><div class="d">지금 도와주는 중 ${K.weak_now}개</div></div></div>`;
    const wins = R.wins.length ? `<div class="hero"><h2>🏆 ${name}가 <em>넘어선 것</em></h2><span>틀리던 문제를 엔진이 바꿔 다시 냈을 때 맞힌 기능</span></div><div class="wins">${R.wins.slice(0, 8).map(w => `<div class="win ${w.status === 'strong' ? '' : 'prog'}"><span class="badge">${w.status === 'strong' ? '넘어섰어요 🎉' : '거의 다 왔어요'}</span>
      <h4>${esc(w.label)}</h4><small class="wsub">${esc(w.subject_ko)}</small><div class="ba"><s>✗ ${w.wrong_before}번</s><i>→</i><em>✓ ${w.right_after}/${w.after_total}</em></div>
      <ol>${w.story.map(s => `<li>${esc(s)}</li>`).join('')}</ol><div class="ok">${w.status === 'strong' ? '✓ 지금 상태: 잘함' : '◐ 아직 연습 중 · 엔진이 계속 조금씩 내요'} · ${w.days}일 걸림</div></div>`).join('')}</div>`
      : `<section class="card" style="margin-bottom:14px"><h3>🏆 넘어선 것</h3><p class="tnone">아직 이 기간에 '여러 번 틀리다 다시 맞힌' 기능이 없어요. 기록이 쌓이면 여기에 이야기로 나와요.</p></section>`;
    const weak = R.weak_now.length ? `<section class="card"><h3>🩹 지금 도와주는 중 <small class="logsub">엔진이 이렇게 내고 있어요</small></h3>${R.weak_now.map(w => `<div class="err"><span>${esc(w.label)} <small>${esc(w.subject_ko)} · 맞힘 ${w.acc ?? '-'}%</small><br><small class="wdo">→ ${esc(w.doing)}</small></span></div>`).join('')}</section>` : '';
    const SG = R.signals, sig = `<section class="card"><h3>⏱️ 고민한 모습 <small class="logsub">처음 누를 때까지 · 아이에게는 안 보여요</small></h3>${!SG.available ? '<p class="tnone">아직 기록이 없어요. 새 화면에서 문제를 풀면 쌓여요.</p>'
      : `<div class="stats"><div class="stat"><small>도움 없이 푼 비율</small><b>${SG.help_free_pct ?? '-'}<i>%</i></b></div><div class="stat"><small>손 실수 (바로 고침)</small><b>${SG.slips}<i>번</i></b></div><div class="stat"><small>진짜 틀림</small><b>${SG.real_wrong}<i>번</i></b></div></div><svg viewBox="0 0 560 150" id="fxSig"></svg>`}</section>`;
    const journal = `<section class="card"><h3>📝 엔진의 판단 일지 <small class="logsub">무엇을 보고 어떻게 바꿨는지 · 최신순</small></h3>${R.journal.length ? `<div class="tl">${R.journal.slice(0, fxMore ? 60 : 12).map(j => `<div class="ev ${{ level: 'adj', adjust: 'adj', judge: 'ai', diagnose: 'ai', goal: 'goal' }[j.kind] || 'ai'}"><div class="h"><b>${{ level: '단계 이동', adjust: '도움 조정', judge: '엔진 판단', diagnose: '쪼개 보기', goal: '목표' }[j.kind] || '기록'}</b>${md(j.day)}${j.subject_ko ? ' · ' + esc(j.subject_ko) : ''}</div><p>${esc(j.text)}</p></div>`).join('')}</div>${!fxMore && R.journal.length > 12 ? '<button class="savebtn alt" id="fxMore">더 보기</button>' : ''}` : '<p class="tnone">아직 판단 기록이 없어요. 이번 업데이트부터 한 줄씩 쌓여요.</p>'}</section>`;
    const charts = `<div class="g2"><section class="card"><h3>📊 과목별 처음 답 정답률 <small class="logsub">주별</small></h3><div class="legend">${R.weekly.series.map(s => `<span><i style="background:${SUBJ_C[s.subject] || '#999'}"></i>${esc(s.subject_ko)}</span>`).join('')}</div><svg viewBox="0 0 560 230" id="fxWeek"></svg></section>
      <section class="card"><h3>🧭 지금 기능 상태 <small class="logsub">과목별 · 낱말 하나하나는 빼고</small></h3><div class="legend"><span><i style="background:#7ab52b"></i>잘함</span><span><i style="background:#f2c14e"></i>연습 중</span><span><i style="background:#ff7657"></i>도움 필요</span><span><i style="background:#e7ddd4"></i>아직 적음</span></div><svg viewBox="0 0 560 230" id="fxStack"></svg></section></div>
      <div class="g2"><section class="card"><h3>🧠 며칠 뒤 다시 풀었을 때 <small class="logsub">같은 기능을 다시 만났을 때 맞힌 비율</small></h3><svg viewBox="0 0 560 190" id="fxRet"></svg></section>
      <section class="card"><h3>📅 날마다 푼 문제 <small class="logsub">빈 날 = 쉬었거나 집 컴퓨터가 꺼진 날</small></h3><svg viewBox="0 0 560 190" id="fxDays"></svg></section></div>
      ${R.dict_rules.length ? `<section class="card" style="margin-top:14px"><h3>✏️ 받아쓰기 규칙별 <small class="logsub">이 기간 앞 절반 → 뒤 절반 맞힌 비율</small></h3><div class="legend"><span><i style="background:#ffc9ba"></i>앞 절반</span><span><i style="background:#7ab52b"></i>뒤 절반</span></div><svg viewBox="0 0 560 ${20 + R.dict_rules.length * 30}" id="fxRules"></svg></section>` : ''}`;
    $('report').innerHTML = viewBar() + per + sum + goals + kpis + wins + `<div class="g2">${journal}<div>${weak}${sig}</div></div>` + charts
      + `<p class="tnone" style="margin-top:12px">※ 엔진 문제에서 처음에 맞힌 비율로 본 집 공부 기록이에요. 오른 것이 꼭 엔진 덕분이라고 단정할 수는 없어요 (학교·학원 수업도 함께 영향을 줘요).</p>`;
    bindView(); drawFx(R);
    $('report').querySelectorAll('[data-days]').forEach(b => b.onclick = () => { fxDays = +b.dataset.days; loadReport(); });
    if ($('fxMore')) $('fxMore').onclick = () => { fxMore = true; renderEffect(R); };
    const act = async (opt, ok) => { const r = await Auth.call('/api/parent/goals', opt); if (r.status === 401) return Auth.expired();
      if (!r.ok) { toast(r.status === 503 ? '집 컴퓨터가 꺼져 있어서 저장하지 못했어요' : r.status === 409 ? '이미 같은 목표가 있어요' : '저장하지 못했어요'); return; } toast(ok); loadReport(); };
    $('report').querySelectorAll('.goal').forEach(el => { const id = el.dataset.gid, inp = el.querySelector('input[type=date]');
      el.querySelector('[data-gdate]')?.addEventListener('click', () => act({ method: 'PUT', body: { id, target_date: inp.value } }, `목표일을 ${md(inp.value)}로 바꿨어요`));
      el.querySelector('[data-gsug]')?.addEventListener('click', e => act({ method: 'PUT', body: { id, target_date: e.target.dataset.gsug } }, `목표일을 ${md(e.target.dataset.gsug)}로 미뤘어요`));
      el.querySelector('[data-gdrop]')?.addEventListener('click', () => { if (confirm('이 목표를 그만둘까요? (기록은 남아요)')) act({ method: 'PUT', body: { id, status: 'dropped' } }, '목표를 내려놓았어요'); }); });
    $('report').querySelectorAll('.rec').forEach(el => el.querySelector('button').onclick = () => { const x = R.recommended[+el.dataset.ri];
      act({ method: 'POST', body: { user: kid, kind: x.kind, param: x.param, target_date: el.querySelector('input').value } }, `'${x.title}' 목표를 정했어요`); });
    if ($('gAdd')) { $('gKind').onchange = () => { $('gUnit').textContent = $('gKind').value === 'mul_table' ? '단' : '급'; };
      $('gAdd').onclick = () => act({ method: 'POST', body: { user: kid, kind: $('gKind').value, param: String($('gNum').value), target_date: $('gDate').value } }, '목표를 추가했어요'); }
  }
  function drawFx(R) {
    const W = 560;
    const wk = $('fxWeek'); if (wk) { const H = 230, L = 40, B = 24, T = 10, xs = R.weekly.weeks, n = Math.max(2, xs.length), X = i => xs.length === 1 ? (L + W - 20) / 2 : L + (W - L - 20) * i / (n - 1), Y = v => T + (H - T - B) * (1 - v / 100);
      [0, 25, 50, 75, 100].forEach(v => { svgEl(wk, 'line', { x1: L, x2: W - 8, y1: Y(v), y2: Y(v), stroke: '#f1dfd2', 'stroke-dasharray': '3 4' }); svgEl(wk, 'text', { x: L - 6, y: Y(v) + 4, 'text-anchor': 'end', 'font-size': 11 }, v + '%'); });
      xs.forEach((w, i) => svgEl(wk, 'text', { x: X(i), y: H - 6, 'text-anchor': 'middle', 'font-size': 12 }, md(w) + '주'));
      R.weekly.series.forEach(s => { const c = SUBJ_C[s.subject] || '#999', p = s.values.map((v, i) => v == null ? null : [X(i), Y(v)]);
        svgEl(wk, 'path', { d: p.filter(Boolean).map((q, i) => (i ? 'L' : 'M') + q[0] + ' ' + q[1]).join(' '), fill: 'none', stroke: c, 'stroke-width': 3, 'stroke-linecap': 'round' });
        p.forEach((q, i) => q && (svgEl(wk, 'circle', { cx: q[0], cy: q[1], r: 4.2, fill: '#fff', stroke: c, 'stroke-width': 2.5 }), svgEl(wk, 'title', {}, `${s.subject_ko} ${s.values[i]}%`))); });
      if (!xs.length) svgEl(wk, 'text', { x: W / 2, y: 120, 'text-anchor': 'middle', 'font-size': 13 }, '이 기간 기록이 없어요'); }
    const st = $('fxStack'); if (st) { const rows = R.status_stack.filter(s => s.strong + s.practicing + s.needs_support + s.new > 0);
      rows.forEach((s, i) => { const y = 12 + i * 34, L = 96, w = W - L - 50, tot = s.strong + s.practicing + s.needs_support + s.new; let x = L;
        svgEl(st, 'text', { x: L - 8, y: y + 16, 'text-anchor': 'end', 'font-size': 13, style: 'fill:#47291d' }, s.subject_ko);
        [['#7ab52b', s.strong], ['#f2c14e', s.practicing], ['#ff7657', s.needs_support], ['#e7ddd4', s.new]].forEach(([c, v]) => { if (!v) return; const ww = w * v / tot;
          svgEl(st, 'rect', { x, y, width: ww, height: 22, fill: c, rx: 3 }); if (ww > 18) svgEl(st, 'text', { x: x + ww / 2, y: y + 15, 'text-anchor': 'middle', 'font-size': 12, style: 'fill:#fff;font-family:Jua' }, v); x += ww; });
        svgEl(st, 'text', { x: W - 4, y: y + 16, 'text-anchor': 'end', 'font-size': 12 }, tot + '개'); });
      st.setAttribute('viewBox', `0 0 560 ${Math.max(60, 20 + rows.length * 34)}`); if (!rows.length) svgEl(st, 'text', { x: W / 2, y: 36, 'text-anchor': 'middle', 'font-size': 13 }, '아직 기록이 없어요'); }
    const rt = $('fxRet'); if (rt) R.retention.forEach((b, i) => { const x = 70 + i * 160, h = b.pct == null ? 0 : 130 * b.pct / 100;
      if (b.pct != null) { svgEl(rt, 'rect', { x, y: 150 - h, width: 90, height: h, rx: 6, fill: '#7ab52b', opacity: .4 + i * .25 }); svgEl(rt, 'text', { x: x + 45, y: 142 - h, 'text-anchor': 'middle', 'font-size': 15, style: 'font-family:Jua;fill:#47291d' }, b.pct + '%'); }
      else { svgEl(rt, 'rect', { x, y: 60, width: 90, height: 90, rx: 6, fill: 'none', stroke: '#e6cbb9', 'stroke-dasharray': '4 4' }); svgEl(rt, 'text', { x: x + 45, y: 110, 'text-anchor': 'middle', 'font-size': 12 }, '아직'); }
      svgEl(rt, 'text', { x: x + 45, y: 172, 'text-anchor': 'middle', 'font-size': 13 }, b.gap + ' 뒤' + (b.n ? ` (${b.n})` : '')); });
    const dy = $('fxDays'); if (dy) { const d = R.daily, n = d.length, bw = (W - 30) / n, mx = Math.max(10, ...d.map(x => x.n));
      d.forEach((x, i) => { const h = 140 * x.n / mx; if (x.n) { svgEl(dy, 'rect', { x: 15 + i * bw, y: 150 - h, width: Math.max(2, bw - 3), height: h, rx: 2, fill: x.n >= mx * .6 ? '#ff9b80' : '#ffd2c4' }); svgEl(dy, 'title', {}, `${md(x.day)} ${x.n}문제`); } });
      svgEl(dy, 'text', { x: 15, y: 172, 'font-size': 12 }, md(d[0]?.day)); svgEl(dy, 'text', { x: W - 15, y: 172, 'text-anchor': 'end', 'font-size': 12 }, md(d[n - 1]?.day)); svgEl(dy, 'text', { x: W - 15, y: 14, 'text-anchor': 'end', 'font-size': 11 }, `가장 많이 ${mx}문제`); }
    const ru = $('fxRules'); if (ru) R.dict_rules.forEach((r, i) => { const y = 8 + i * 30, L = 118, w = 360;
      svgEl(ru, 'text', { x: L - 10, y: y + 14, 'text-anchor': 'end', 'font-size': 13, style: 'fill:#47291d' }, r.label);
      svgEl(ru, 'rect', { x: L, y, width: w * (r.before || 0) / 100, height: 10, rx: 4, fill: '#ffc9ba' }); svgEl(ru, 'rect', { x: L, y: y + 12, width: w * (r.after || 0) / 100, height: 10, rx: 4, fill: '#7ab52b' });
      svgEl(ru, 'text', { x: L + w * (r.before || 0) / 100 + 6, y: y + 9, 'font-size': 11 }, r.before + '%'); svgEl(ru, 'text', { x: L + w * (r.after || 0) / 100 + 6, y: y + 21, 'font-size': 11, style: 'fill:#4f7a1f' }, r.after + '%');
      const dd = (r.after || 0) - (r.before || 0); svgEl(ru, 'text', { x: 556, y: y + 17, 'text-anchor': 'end', 'font-size': 13, style: 'font-family:Jua;fill:' + (dd >= 10 ? '#5f9a1d' : dd <= -10 ? '#c2401f' : '#b38b6d') }, dd >= 10 ? '▲' + dd + '%p' : dd <= -10 ? '▼' + (-dd) + '%p' : '비슷'); });
    const sg = $('fxSig'); if (sg && R.signals.weekly_median_sec?.length) { const ws = R.signals.weekly_median_sec, mx = Math.max(5, ...ws.map(w => w.sec)), bw = Math.min(90, (W - 60) / ws.length);
      ws.forEach((w, i) => { const h = 100 * w.sec / mx, x = 40 + i * (bw + 10); svgEl(sg, 'rect', { x, y: 120 - h, width: bw, height: h, rx: 5, fill: '#a06bd6', opacity: .55 }); svgEl(sg, 'text', { x: x + bw / 2, y: 114 - h, 'text-anchor': 'middle', 'font-size': 12 }, w.sec + '초'); svgEl(sg, 'text', { x: x + bw / 2, y: 140, 'text-anchor': 'middle', 'font-size': 11 }, md(w.week) + '주'); });
      svgEl(sg, 'text', { x: 0, y: 12, 'font-size': 11 }, '주별 처음 누르기까지 걸린 시간 (가운데 값)'); }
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
      ${lib.reqs.length ? reqGroups().map(([g, rs]) => { const todo = rs.filter(r => !r.waiting_review).length; return `<div class="rgroup" data-g="${esc(g)}"><div class="rgh"><b>${esc(g)}</b><span>${todo ? `만들 것 ${todo}개` : ''}${rs.length - todo ? `${todo ? ' · ' : ''}<em class="upn">✅ 올린 것 ${rs.length - todo}개</em>` : ''}</span>${todo > 1 ? `<button class="savebtn zipgo" data-g="${esc(g)}">📦 ${todo}개 한 번에 (ZIP)</button>` : ''}</div>${todo > 1 ? '<div class="zdrop">📦 받은 ZIP을 이 칸에 끌어다 놓으면 바로 올라가요</div>' : ''}${rs.map(r => `<div class="req${r.waiting_review ? ' uploaded' : ''}${lib.justUp?.has(r.request_id) ? ' flash' : ''}" data-id="${r.request_id}">
        ${(r.kind === 'object' || r.kind === 'face') && objReq.length > 1 ? `<input type="checkbox" class="pick" ${picked.has(r.request_id) ? 'checked' : ''} aria-label="한 장에 같이 만들기">` : '<span></span>'}
        <div>${r.preview ? `<a href="#" class="qlink" data-act="prev" title="이 그림이 들어갈 문제 미리 보기">🔍 ${esc(r.label)}</a>` : `<b>${esc(r.label)}</b>`}<p>${kindTag(r.kind)} 문제 ${r.need_count}개가 기다려요${r.contexts?.length ? ' · ' + esc(r.contexts.slice(-2).join(', ')) : ''}${r.avoid ? ` · 정답(${esc(r.avoid)})이 드러나지 않게` : ''}</p>${r.waiting_review ? `<div class="upst">${lib.pending.filter(a => a.request_id === r.request_id).slice(0, 3).map(a => `<img data-src="/api/img/${a.asset_id}" alt="">`).join('')}<span>✅ 올렸어요 · 아래 <b>승인 기다리는 그림</b>에서 확인</span></div>` : ''}</div>
        <div class="bt"><button data-act="copy">📋 프롬프트 복사</button><button data-act="paste" class="pastebtn" title="ChatGPT에서 '이미지 복사'한 그림을 바로 붙여 넣어요">📥 붙여넣기</button><label class="up">${r.waiting_review ? '↺ 다시 올리기' : '⬆️ 파일'}<input type="file" accept="image/*" data-act="up" hidden></label><button data-act="dismiss" title="이 그림은 만들지 않기">✕</button></div></div>`).join('')}</div>`; }).join('')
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
      row.querySelector('[data-act=copy]').onclick = () => { pasteTo = r; copy(r.prompt); markPaste(); };
      row.querySelector('[data-act=paste]').onclick = () => { pasteTo = r; markPaste(); pasteFromClipboard(r); };
      row.querySelector('[data-act=prev]')?.addEventListener('click', e => { e.preventDefault(); previewQ(r); });
      row.ondragover = e => { e.preventDefault(); row.classList.add('drop'); }; row.ondragleave = () => row.classList.remove('drop');
      row.ondrop = e => { const f = [...(e.dataTransfer?.files || [])].find(x => x.type.startsWith('image/')); row.classList.remove('drop'); if (!f) return; e.preventDefault(); e.stopPropagation(); upload('/assets', { request_id: r.request_id }, f); };
      row.querySelector('[data-act=dismiss]').onclick = async () => { if (!confirm(`"${r.label}" 요청을 지울까요? 이 그림은 만들지 않아요.`)) return; await L(`/requests/${r.request_id}/dismiss`, { method: 'POST' }); renderAuthor(); };
      row.querySelector('[data-act=up]').onchange = async e => { const f = e.target.files[0]; if (!f) return; await upload('/assets', { request_id: r.request_id }, f); };
    });
    const sg = $('sheetGo'); if (sg) sg.onclick = sheetFlow;
    $('author').querySelectorAll('.zipgo').forEach(b => b.onclick = () => zipFlow(reqGroups().find(([g]) => g === b.dataset.g)?.[1] || [], b.dataset.g));
    // 묶음 칸에 ZIP을 바로 끌어다 놓기 (그림 한 장은 해당 요청 줄에 놓기)
    $('author').querySelectorAll('.rgroup').forEach(gr => {
      const g = gr.dataset.g;
      gr.addEventListener('dragover', e => { if ([...(e.dataTransfer?.items || [])].some(i => i.kind === 'file')) { e.preventDefault(); gr.classList.add('zon'); } });
      gr.addEventListener('dragleave', e => { if (!gr.contains(e.relatedTarget)) gr.classList.remove('zon'); });
      gr.addEventListener('drop', e => {
        gr.classList.remove('zon'); const f = e.dataTransfer?.files?.[0];
        if (!f || !(/\.zip$/i.test(f.name) || /zip/.test(f.type))) return;   // 그림 파일은 줄(req)의 drop이 처리
        e.preventDefault(); e.stopPropagation();
        const rs = (reqGroups().find(([x]) => x === g)?.[1] || []).filter(r => !r.waiting_review);
        const order = zipOrder(g) || rs.map(r => r.request_id);
        if (!order.length) return toast('이 묶음에는 새로 만들 그림이 없어요. 다시 올리려면 줄마다 ↺ 다시 올리기를 써 주세요');
        zipUpload(f, order);
      });
    });
    if (lib.justUp?.size) { setTimeout(() => $('author').querySelector('.req.flash')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 200); setTimeout(() => { lib.justUp = null; }, 4000); }
    $('author').querySelectorAll('.pcard').forEach(card => card.querySelectorAll('[data-act]').forEach(b => b.onclick = async () => {
      b.disabled = true;
      const r = await L(`/assets/${card.dataset.id}/review`, { method: 'POST', body: { decision: b.dataset.act, label: card.querySelector('.plabel').value.trim() || undefined } });
      toast(r.asset ? (b.dataset.act === 'approve' ? '승인했어요. 이제 문제에 들어가요' : '다시 만들기로 했어요') : '저장하지 못했어요'); renderAuthor();
    }));
  }
  // 같은 묶음(문제 주제 · 그림 종류)끼리 모아 한 번에 요청 — 화풍·색감을 맞추기 쉬움
  function reqGroups() {
    const m = new Map();
    for (const r of lib.reqs) { const g = `${r.contexts?.[r.contexts.length - 1] || '기타'} · ${KIND[r.kind]?.[0] || r.kind}`; if (!m.has(g)) m.set(g, []); m.get(g).push(r); }
    for (const rs of m.values()) rs.sort((a, b) => (!!a.waiting_review - !!b.waiting_review) || (a.request_id < b.request_id ? -1 : 1));
    return [...m.entries()].sort((a, b) => b[1].length - a[1].length);
  }
  const zipOrder = g => { try { return JSON.parse(sessionStorage.getItem('zip:' + g) || 'null'); } catch { return null; } };
  async function zipUpload(f, order) {
    if (!/\.zip$/i.test(f.name) && !/zip/.test(f.type)) return toast('ZIP 파일만 놓아 주세요');
    if (f.size > 60 * 1024 * 1024) return toast('60MB보다 작은 ZIP을 올려 주세요');
    toast('ZIP을 올리는 중… (그림이 많으면 조금 걸려요)');
    const r = await L('/assets/zip', { method: 'POST', body: { zip_base64: await fileB64(f), request_ids: order } });
    if (r.status === 401) return Auth.expired();
    if (r.assets) lib.justUp = new Set(r.assets.map(a => a.request_id).filter(Boolean));
    toast(r.assets ? `✅ ${r.notice}` : `올리지 못했어요${typeof r.detail === 'string' ? ' · ' + r.detail : ''}`); renderAuthor();
  }
  async function zipFlow(rs, g) {
    rs = rs.filter(r => !r.waiting_review).slice(0, 30);
    const p = await L('/requests/zip-prompt', { method: 'POST', body: { request_ids: rs.map(r => r.request_id) } });
    if (p.status === 401) return Auth.expired();
    if (!p.prompt) return toast(p.status === 503 ? '집 컴퓨터가 꺼져 있어요' : '프롬프트를 만들지 못했어요');
    try { sessionStorage.setItem('zip:' + g, JSON.stringify(p.order)); } catch {}
    const bg = document.createElement('div'); bg.className = 'modalbg open';
    bg.innerHTML = `<div class="modal sheetm"><button class="close" aria-label="닫기">✕</button><h2>📦 <em>${rs.length}개</em> 한 번에 만들기</h2>
      <p class="sub">① 프롬프트를 ChatGPT에 붙여 넣고 ② 받은 <b>ZIP을 그대로</b> 올리면 파일 번호(01, 02…)대로 요청에 넣어 드려요. 번호가 없으면 파일 이름 → 순서로 짝지어요.</p>
      <div class="zfiles">${p.files.map(f => `<span><b>${f.file}</b>${esc(f.label)}</span>`).join('')}</div>
      <textarea readonly rows="7">${esc(p.prompt)}</textarea>
      <div class="enbtns"><button class="b1" data-x="copy">📋 프롬프트 복사</button><label class="b2 up">⬆️ ZIP 고르기<input type="file" accept=".zip,application/zip,application/x-zip-compressed" hidden></label></div>
      <div class="zdrop big">📦 받은 ZIP을 여기에 끌어다 놓아도 돼요</div></div>`;
    document.body.append(bg);
    const close = () => bg.remove();
    bg.querySelector('.close').onclick = close; bg.onclick = e => { if (e.target === bg) close(); };
    bg.querySelector('[data-x=copy]').onclick = () => copy(p.prompt);
    bg.querySelector('input[type=file]').onchange = e => { const f = e.target.files[0]; if (f) { close(); zipUpload(f, p.order); } };
    const z = bg.querySelector('.zdrop');
    z.ondragover = e => { e.preventDefault(); z.classList.add('on'); }; z.ondragleave = () => z.classList.remove('on');
    z.ondrop = e => { e.preventDefault(); const f = e.dataTransfer?.files?.[0]; if (f) { close(); zipUpload(f, p.order); } };
  }
  // ── 그림 붙여넣기: 프롬프트를 복사한 요청(또는 📥를 누른 요청)에 Ctrl+V / ⌘V 로 바로 올림 ──
  let pasteTo = null;
  const markPaste = () => $('author')?.querySelectorAll('.req').forEach(x => x.classList.toggle('pasteon', !!pasteTo && x.dataset.id === pasteTo.request_id));
  const asFile = (blob, r) => new File([blob], `${r.label.slice(0, 20)}.${(blob.type.split('/')[1] || 'png').replace('jpeg', 'jpg')}`, { type: blob.type || 'image/png' });
  async function pasteFromClipboard(r) {
    try {
      for (const it of await navigator.clipboard.read()) {
        const t = it.types.find(x => x.startsWith('image/'));
        if (t) return upload('/assets', { request_id: r.request_id }, asFile(await it.getType(t), r));
      }
      toast('복사된 그림이 없어요. ChatGPT 그림에서 "이미지 복사"를 먼저 눌러 주세요');
    } catch { pasteBox(r); }   // 아이패드 사파리 등: 붙여넣기 칸을 띄움
  }
  function pasteBox(r) {
    const bg = document.createElement('div'); bg.className = 'modalbg open';
    bg.innerHTML = `<div class="modal pastem"><button class="close" aria-label="닫기">✕</button><h2>📥 <em>${esc(r.label)}</em> 그림 붙여넣기</h2>
      <p class="sub">아래 칸을 길게 누르고 <b>붙여넣기</b>를 고르세요 (컴퓨터는 Ctrl+V · ⌘V)</p><div class="pastezone" contenteditable="true" aria-label="여기에 붙여넣기"></div></div>`;
    document.body.append(bg);
    const close = () => bg.remove(), z = bg.querySelector('.pastezone');
    bg.querySelector('.close').onclick = close; bg.onclick = e => { if (e.target === bg) close(); };
    z.focus();
    z.addEventListener('paste', e => { const f = [...(e.clipboardData?.items || [])].find(x => x.type.startsWith('image/'))?.getAsFile();
      e.preventDefault(); if (!f) return toast('복사된 그림이 없어요'); close(); upload('/assets', { request_id: r.request_id }, asFile(f, r)); });
  }
  // 요청 칸 밖에 파일을 떨어뜨려도 브라우저가 파일을 열어 버리지 않게
  document.addEventListener('dragover', e => { if (!$('tab-author')?.hidden && [...(e.dataTransfer?.items || [])].some(i => i.kind === 'file')) e.preventDefault(); });
  document.addEventListener('drop', e => { if ($('tab-author')?.hidden || e.defaultPrevented) return; if (e.dataTransfer?.files?.length) { e.preventDefault(); toast('그림 한 장은 요청 줄 위에, ZIP은 묶음 칸 위에 놓아 주세요'); } });
  document.addEventListener('paste', e => {
    if (!pasteTo || $('tab-author')?.hidden || document.querySelector('.pastem') || /INPUT|TEXTAREA/.test(document.activeElement?.tagName || '')) return;
    const f = [...(e.clipboardData?.items || [])].find(x => x.type.startsWith('image/'))?.getAsFile();
    if (!f) return; e.preventDefault(); upload('/assets', { request_id: pasteTo.request_id }, asFile(f, pasteTo));
  });
  // 장면 삽화: 이 그림이 들어갈 문제를 아이 화면처럼 미리 보기
  function previewQ(r) {
    const p = r.preview, bg = document.createElement('div'); bg.className = 'modalbg open';
    bg.innerHTML = `<div class="modal qprev"><button class="close" aria-label="닫기">✕</button><h2>🔍 <em>${esc(p.subject || '')}</em> ${esc(p.title || '')}</h2>
      <p class="sub">이 그림이 들어갈 문제예요 · 그림은 지문 위에 들어가요${r.avoid ? ` · 정답(${esc(r.avoid)})이 그림에 드러나면 안 돼요` : ''}</p>
      <div class="qpic">🖼️ 여기에 그림</div>${p.passage ? `<div class="qpass">${esc(p.passage)}</div>` : ''}<h3>${esc(p.prompt || '')}</h3>
      ${(p.choices || []).length ? `<div class="qch">${p.choices.map(c => `<span class="${p.answer != null && String(c) === String(p.answer) ? 'ans' : ''}">${esc(c)}</span>`).join('')}</div>` : '<p class="sub">말해 보는 문제예요</p>'}
      <div class="enbtns"><button class="b1" data-x="copy">📋 프롬프트 복사</button><button class="b2" data-x="paste">📥 그림 붙여넣기</button></div></div>`;
    document.body.append(bg);
    const close = () => bg.remove();
    bg.querySelector('.close').onclick = close; bg.onclick = e => { if (e.target === bg) close(); };
    bg.querySelector('[data-x=copy]').onclick = () => { pasteTo = r; copy(r.prompt); markPaste(); };
    bg.querySelector('[data-x=paste]').onclick = () => { close(); pasteTo = r; markPaste(); pasteFromClipboard(r); };
  }
  const fileB64 = f => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(f); });
  async function upload(path, extra, f) {
    if (f.size > 15 * 1024 * 1024) return toast('15MB보다 작은 그림을 올려 주세요');
    toast('올리는 중…');
    const r = await L(path, { method: 'POST', body: { image_base64: await fileB64(f), ...extra } });
    if (r.status === 401) return Auth.expired();
    if (!(r.error || r.detail)) { pasteTo = null; if (extra?.request_id) lib.justUp = new Set([extra.request_id]); else if (extra?.request_ids) lib.justUp = new Set(extra.request_ids.filter(Boolean)); }
    toast(r.error || r.detail ? `올리지 못했어요 ${typeof r.detail === 'string' ? '· ' + r.detail : ''}` : '✅ 올렸어요! 요청 줄에 초록 표시가 생겨요 · 승인하면 문제에 들어가요');
    renderAuthor();
  }
  function copy(t) {
    (navigator.clipboard?.writeText(t) || Promise.reject()).then(() => toast('프롬프트를 복사했어요. ChatGPT 그림에서 "이미지 복사" 후 여기서 Ctrl+V(⌘V) 하면 바로 올라가요'),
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
  $('pGateOut').onclick = () => { location.href = '/'; };
  function onAuth() {
    if (!Auth.isReady()) return;
    if (Auth.isParent()) { $('pGate').hidden = true; $('pApp').hidden = false; openTab(tab, true); if (tab !== 'author') loadBadge(); }
    else if (Auth.user()) { location.replace('/'); }        // 아이로 로그인돼 있으면 보호자 페이지에 들어올 수 없음
    else { gate(); $('pGateBtn').textContent = '보호자 로그인'; }
  }
  document.addEventListener('wooah:auth', onAuth);
  onAuth();
})();
