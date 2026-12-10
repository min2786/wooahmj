// 홈 화면: 디자인은 그대로 두고, 로그인한 사람(인우·아인이·보호자)에 맞춰 내용만 채움
(() => {
  const Auth = window.WooahAuth, $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const BOOKS = ['kor', 'math', 'hangul', 'creative'], BOOKNM = { kor: '국어', math: '수학', hangul: '한글', creative: '창의력' };
  const TOPIC = { addition: '덧셈', subtraction: '뺄셈' };
  const style = document.createElement('style');
  style.textContent = `[hidden]{display:none!important}.homelink{cursor:pointer}.homelink:hover{transform:translateY(-2px)}
    .task a{color:inherit;text-decoration:none}.task .empty+span,.task .check+span{flex:1}
    .homenote{font-size:12px;color:#8b4d37;margin:6px 0 0}`;
  document.head.append(style);

  // 처음 화면 (로그인 전): 가짜 숫자는 지우고 안내만
  const orig = { books: $$('#books .book:not(.add)').map(b => ({ name: b.querySelector('b').textContent, small: b.querySelector('small').textContent })) };
  const tasksBox = $('.today');
  const go = (el, href) => { if (!el) return; el.classList.add('homelink'); el.onclick = () => { location.href = href; }; };

  function teacherSection(show) {
    const sec = $('#parent'); if (!sec) return;
    sec.hidden = !show; sec.style.display = show ? '' : 'none';
    const h = sec.querySelector('h2'); if (h) h.lastChild.textContent = '선생님방';
    const p = sec.querySelector('.label p'); if (p) p.innerHTML = '아이들 공부 기록을 보고,<br>문제와 그림을 준비해요!';
    const steps = [['학습 리포트', '인우·아인이<br>공부 기록 보기'], ['그림 요청함', '문제에 필요한<br>그림 확인하기'], ['그림 올리기', 'ChatGPT로 만들어<br>올리고 승인하기'], ['포인트 관리', '칭찬 포인트와<br>규칙 정하기']];
    sec.querySelectorAll('.step').forEach((st, i) => { if (!steps[i]) return; st.querySelector('b').textContent = steps[i][0]; st.querySelector('small').innerHTML = steps[i][1]; });
    const btn = sec.querySelector('.workright button');
    if (btn) { btn.removeAttribute('onclick'); btn.onclick = () => { location.href = '/teacher'; }; btn.textContent = '선생님방 가기　›'; }
  }

  function setTasks(items, linkAll) {
    const h = tasksBox.querySelector('h2');
    tasksBox.querySelectorAll('.task, .homenote').forEach(x => x.remove());
    items.forEach(t => {
      const d = document.createElement('div'); d.className = 'task';
      d.innerHTML = `<span class="${t.done ? 'check' : 'empty'}">${t.done ? '✓' : ''}</span><span>${esc(t.text)}</span>`;
      if (linkAll) go(d, linkAll);
      tasksBox.append(d);
    });
    h.textContent = '오늘의 학습 체크리스트';
  }

  function setProgress(kids, goal) {
    const rows = $$('.kprogress .childrow');
    ['inwoo', 'ain'].forEach((id, i) => {
      const k = kids?.find(x => x.id === id), r = rows[i]; if (!r) return;
      const pct = k ? Math.min(100, Math.round(k.week_days / goal * 100)) : 0;
      r.querySelector('.meter i').style.width = pct + '%';
      r.querySelector('.percent').textContent = k ? `${k.week_days}/${goal}일` : '-';
      r.title = k ? `이번 주 ${k.week_days}일 공부했어요 (목표 ${goal}일)` : '로그인하면 이번 주 공부한 날이 보여요';
    });
  }

  function setBooks(me, role) {
    const cards = $$('#books .book:not(.add)'), add = $('#books .book.add');
    cards.forEach((c, i) => {
      const b = BOOKS[i], name = c.querySelector('b'), small = c.querySelector('small');
      c.hidden = false; c.onclick = null; c.classList.remove('homelink');
      if (me?.id === 'inwoo') {
        if (b === 'math') { name.textContent = '맞춤 수학'; small.textContent = me.math ? me.math.map(t => `${TOPIC[t.topic]} ${t.index >= 0 ? t.index + 1 + '단계' : '시작 전'}`).join(' · ') : '내 단계에 맞춰 나와요'; go(c, '/study'); }
        else if (b === 'kor') { const w = me.week['e-kor']; name.textContent = '맞춤 국어'; small.textContent = w?.total ? `이번 주 ${w.total}문제` : '주제를 골라 풀어요'; go(c, '/study'); }
        else c.hidden = true;
      } else if (me?.id === 'ain') {
        const p = me.books[b]; name.textContent = orig.books[i].name;
        small.textContent = p ? (p.done >= 5 ? '완료 ★' + p.stars : `${p.done}/5단원 · ★${p.stars}`) : '새 교재';
        go(c, '/study?book=' + b);
      } else {
        name.textContent = orig.books[i].name; small.textContent = role === 'parent' ? '선생님방에서 진도 보기' : '로그인하고 공부해요';
        go(c, role === 'parent' ? '/teacher' : '/study');
      }
    });
    if (add) {
      add.hidden = role !== 'parent';
      add.querySelector('b').textContent = '문제·그림 준비하기'; go(add, '/teacher?tab=author');
    }
  }

  function setReport(me, role) {
    const sec = $('#report'); if (!sec) return;
    const score = sec.querySelector('.score'), ones = sec.querySelectorAll('.bars .one'), bubble = sec.querySelector('.advice .bubble');
    const h3 = sec.querySelector('.bars h3');
    if (!me) {
      score.firstChild.textContent = '-'; score.querySelector('small').textContent = role === 'parent' ? '선생님방에서 보기' : '로그인하면 보여요';
      ones.forEach(o => { o.querySelector('.meter i').style.width = '0%'; o.querySelector('b').textContent = '-'; });
      bubble.innerHTML = role === 'parent' ? '<b>💡 선생님방</b><br>인우·아인이의 자세한 기록은<br>선생님방 학습 리포트에서 봐요!' : '<b>💡 오늘의 학습 조언</b><br>로그인하면 나에게 맞는<br>조언이 나와요!';
      if (role === 'parent') { go(sec.querySelector('.report'), '/teacher?tab=report'); }
      return;
    }
    const subj = me.id === 'inwoo' ? [['e-math', '맞춤 수학'], ['e-kor', '맞춤 국어'], ['all', '전체']] : [['kor', '국어'], ['math', '수학'], ['hangul', '한글']];
    const all = Object.values(me.week).reduce((a, w) => ({ c: a.c + (w.correct || 0), t: a.t + (w.total || 0) }), { c: 0, t: 0 });
    const pc = k => { const w = k === 'all' ? { correct: all.c, total: all.t } : me.week[k]; return w?.total ? Math.round(w.correct / w.total * 100) : null; };
    score.firstChild.textContent = all.t ? Math.round(all.c / all.t * 100) + '%' : '-';
    score.querySelector('small').textContent = '이번 주 맞힌 비율';
    h3.textContent = '이번 주 영역별 결과';
    ones.forEach((o, i) => {
      const [k, nm] = subj[i], v = pc(k);
      const sp = o.querySelector('span'), tn = [...sp.childNodes].reverse().find(n => n.nodeType === 3); if (tn) tn.textContent = ' ' + nm; else sp.append(' ' + nm); o.querySelector('.meter i').style.width = (v ?? 0) + '%'; o.querySelector('b').textContent = v == null ? '-' : v + '%';
    });
    const scored = subj.filter(([k]) => k !== 'all' && pc(k) != null).map(([k, nm]) => [nm, pc(k)]).sort((a, b) => b[1] - a[1]);
    bubble.innerHTML = '<b>💡 오늘의 학습 조언</b><br>' + (!scored.length ? '이번 주 첫 공부를 시작해 볼까요?<br>공부하기에서 골라 봐요!'
      : scored.length === 1 ? `${esc(scored[0][0])}를 잘하고 있어요!<br>다른 것도 하나 풀어 볼까요?`
      : `${esc(scored[0][0])}는 아주 잘하고 있어요!<br>${esc(scored.at(-1)[0])}는 조금 더 연습하면<br>더 멋지게 성장할 수 있어요!`);
    const boy = sec.querySelector('.advice img.boy');   // 조언 그림도 로그인한 아이로
    let girl = sec.querySelector('.advice .homegirl');
    if (boy && me.id === 'ain' && !girl) { girl = document.createElement('span'); girl.className = 'avatar girl-avatar homegirl'; boy.after(girl); }
    if (boy) boy.style.display = me.id === 'ain' ? 'none' : '';
    if (girl) { const r = boy.getBoundingClientRect(), w = Math.round(r.width || 104) || 104; girl.hidden = me.id !== 'ain';
      Object.assign(girl.style, { width: w + 'px', height: w + 'px', flex: `0 0 ${w}px`, backgroundSize: `${Math.round(125 * w / 48)}px ${Math.round(86 * w / 48)}px`, backgroundPosition: `${Math.round(-58 * w / 48)}px ${Math.round(-19 * w / 48)}px` }); }
  }

  async function render() {
    if (!Auth.isReady()) return;
    const role = Auth.isParent() ? 'parent' : Auth.user() ? 'child' : null;
    teacherSection(role === 'parent');
    if (!role) {
      setProgress(null, 5); setBooks(null, null); setReport(null, null);
      setTasks([{ text: '로그인하면 오늘 할 일이 보여요', done: false }]);
      tasksBox.querySelector('.task').onclick = () => Auth.login(); tasksBox.querySelector('.task').classList.add('homelink');
      return;
    }
    const r = await Auth.call('/api/home');
    if (r.status === 401) return;
    if (r.error) return;
    setProgress(r.kids, r.week_goal);
    setBooks(r.me, role);
    setReport(r.me, role);
    if (r.me) setTasks(r.me.todo, '/study');
    else setTasks(r.kids.map(k => ({ text: `${k.name}: 이번 주 ${k.week_days}일 공부`, done: k.week_days >= r.week_goal })), '/teacher?tab=report');
  }
  document.addEventListener('wooah:auth', render);
  render();
})();
