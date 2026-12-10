// 보호자 포인트 관리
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
    const y = new Date(Date.parse(data.today + 'T00:00:00Z') - 86400e3).toISOString().slice(0, 10);
    return (day === data.today ? '오늘' : day === y ? '어제' : `${+day.slice(5, 7)}/${+day.slice(8)}`) + ' ' + hm;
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
    $('nuriLog').innerHTML = (data.nuri || []).map(n => `<div class="nrow" data-id="${n.id}"><div class="nh"><b>${esc(n.title)}</b><span>${esc(n.name)} · ${when(n.done_at)}${n.domain_ko ? ' · ' + esc(n.domain_ko) : ''}</span></div>
${n.indicators.length ? `<ul class="nind">${n.indicators.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
<div class="nnote"><textarea maxlength="500" rows="2" placeholder="(선택) 놀이하면서 본 모습을 적어 두세요">${esc(n.note || '')}</textarea><button class="savebtn">저장</button></div></div>`).join('')
      || '<p class="lockn" style="margin:4px 0">아직 놀이 기록이 없어요. 아인이가 공부하기에서 놀이를 마치면 여기에 쌓여요.</p>';
    $('nuriLog').querySelectorAll('.nrow').forEach(row => {
      const btn = row.querySelector('button'), ta = row.querySelector('textarea');
      btn.onclick = async () => {
        btn.disabled = true; const r = await Auth.call('/api/parent/observe', { method: 'POST', body: { id: +row.dataset.id, note: ta.value } }); btn.disabled = false;
        if (r.status === 401) return Auth.expired();
        toast(r.ok ? '관찰 일지를 저장했어요' : '저장하지 못했어요');
      };
    });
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

  function gate() { $('pApp').hidden = true; $('pGate').hidden = false; }
  $('pGateBtn').onclick = () => Auth.login();
  function onAuth() {
    if (!Auth.isReady()) return;
    if (Auth.isParent()) { $('pGate').hidden = true; $('pApp').hidden = false; load(); }
    else if (Auth.user()) { location.replace('/'); }        // 아이로 로그인돼 있으면 보호자 페이지에 들어올 수 없음
    else { gate(); $('pGateBtn').textContent = '보호자 로그인'; }
  }
  document.addEventListener('wooah:auth', onAuth);
  onAuth();
})();
