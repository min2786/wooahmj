// 공부하기 샘플 문제 (6~7세 수준). 공부 엔진을 붙이면 이 파일 대신 엔진이 문제를 만들어요.
// 문제 형식: { prompt, pic, picKind: 'emoji'|'text'|'big', choices[4], answer, hint, say }
(() => {
  const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const rint = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
  const choices = (answer, pool, filler = []) => { const d = [...new Set(pool.filter(x => x !== answer))]; for (const f of shuffle(filler)) if (d.length < 3 && f !== answer && !d.includes(f)) d.push(f); return shuffle([answer, ...shuffle(d).slice(0, 3)]); };
  const take = (items, n, make) => { const out = []; let bag = []; while (out.length < n) { if (!bag.length) bag = shuffle(items); out.push(make(bag.pop())); } return out; };
  const numPool = (ans, lo, hi) => { const s = new Set(); for (const d of [1, -1, 2, -2, 3, -3]) { const v = ans + d; if (v >= lo && v <= hi) s.add(v); } return [...s]; };
  // 6개부터는 5개씩 줄을 나눠서 세기 쉽게 (5개 묶음)
  const rep = (e, n) => Array.from({ length: Math.ceil(n / 5) }, (_, r) => Array(Math.min(5, n - r * 5)).fill(e).join('')).join('\n');

  // ── 국어 ──
  const VOWELS = ['ㅏ', 'ㅑ', 'ㅓ', 'ㅕ', 'ㅗ', 'ㅛ', 'ㅜ', 'ㅠ', 'ㅡ', 'ㅣ'];
  const CONS = ['ㄱ', 'ㄴ', 'ㄷ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅅ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
  const CONS_NAME = { 'ㄱ': '기역', 'ㄴ': '니은', 'ㄷ': '디귿', 'ㄹ': '리을', 'ㅁ': '미음', 'ㅂ': '비읍', 'ㅅ': '시옷', 'ㅇ': '이응', 'ㅈ': '지읒', 'ㅊ': '치읓', 'ㅋ': '키읔', 'ㅌ': '티읕', 'ㅍ': '피읖', 'ㅎ': '히읗' };
  const VOWEL_NAME = { 'ㅏ': '아', 'ㅑ': '야', 'ㅓ': '어', 'ㅕ': '여', 'ㅗ': '오', 'ㅛ': '요', 'ㅜ': '우', 'ㅠ': '유', 'ㅡ': '으', 'ㅣ': '이' };
  // [낱말, 그림, 헷갈리는 보기]
  const WORDS_OPEN = [
    ['토끼', '🐰', ['도끼', '토기', '토키']], ['나비', '🦋', ['나피', '라비', '나미']], ['오리', '🦆', ['오이', '요리', '우리']],
    ['사자', '🦁', ['사과', '자사', '사차']], ['포도', '🍇', ['보도', '포토', '포두']], ['바나나', '🍌', ['바나라', '파나나', '바다나']],
    ['기차', '🚂', ['기자', '키차', '기타']], ['모자', '🧢', ['모기', '보자', '모차']], ['우유', '🥛', ['우우', '오유', '유우']],
    ['하마', '🦛', ['하나', '아마', '하파']], ['피자', '🍕', ['비자', '피차', '피사']], ['시계', '⌚', ['시게', '시개', '지계']],
  ];
  const WORDS_BATCHIM = [
    ['사과', '🍎', ['사가', '삭과', '사관']], ['수박', '🍉', ['수바', '숩박', '수방']], ['딸기', '🍓', ['따기', '달기', '딸리']],
    ['곰', '🐻', ['고', '곤', '공']], ['별', '⭐', ['벼', '변', '벌']], ['꽃', '🌸', ['꼬', '꽁', '곶']],
    ['달', '🌙', ['다', '닭', '단']], ['집', '🏠', ['지', '짐', '집게']], ['책', '📚', ['채', '챙', '첵']],
    ['공', '⚽', ['고', '곰', '콩']], ['손', '✋', ['소', '솜', '송']], ['문', '🚪', ['무', '물', '뭄']],
  ];
  const SENTENCES = [
    ['토끼가 깡충 뛰어요', '🐰', ['🐶', '🐱', '🐻']], ['비가 내려요', '🌧️', ['☀️', '⛄', '🌈']],
    ['배가 바다에 떠 있어요', '⛵', ['🚗', '✈️', '🚲']], ['꽃이 활짝 피었어요', '🌸', ['🍂', '🌵', '🍄']],
    ['아기가 잠을 자요', '😴', ['😋', '😭', '😠']], ['사과가 빨개요', '🍎', ['🍌', '🍇', '🥕']],
    ['고양이가 야옹 울어요', '🐱', ['🐶', '🐮', '🐷']], ['해가 떴어요', '☀️', ['🌙', '⭐', '☁️']],
    ['자동차가 달려요', '🚗', ['🚂', '✈️', '⛵']], ['눈사람을 만들어요', '⛄', ['🏖️', '🎂', '🌻']],
  ];

  // ── 한글 ──
  const BASE = 0xAC00, VOWEL_IDX = { 'ㅏ': 0, 'ㅑ': 2, 'ㅓ': 4, 'ㅕ': 6, 'ㅗ': 8, 'ㅛ': 12, 'ㅜ': 13, 'ㅠ': 17, 'ㅡ': 18, 'ㅣ': 20 };
  const CHO_IDX = { 'ㄱ': 0, 'ㄴ': 2, 'ㄷ': 3, 'ㄹ': 5, 'ㅁ': 6, 'ㅂ': 7, 'ㅅ': 9, 'ㅇ': 11, 'ㅈ': 12, 'ㅊ': 14, 'ㅋ': 15, 'ㅌ': 16, 'ㅍ': 17, 'ㅎ': 18 };
  const syl = (c, v) => String.fromCharCode(BASE + (CHO_IDX[c] * 21 + VOWEL_IDX[v]) * 28);
  const EASY_C = ['ㄱ', 'ㄴ', 'ㄷ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅅ', 'ㅇ', 'ㅈ', 'ㅎ'], EASY_V = ['ㅏ', 'ㅓ', 'ㅗ', 'ㅜ', 'ㅣ'];
  const FIRST_SOUND = [['강아지', '🐶', 'ㄱ'], ['나무', '🌳', 'ㄴ'], ['다람쥐', '🐿️', 'ㄷ'], ['라면', '🍜', 'ㄹ'], ['모자', '🧢', 'ㅁ'],
    ['바나나', '🍌', 'ㅂ'], ['사자', '🦁', 'ㅅ'], ['오리', '🦆', 'ㅇ'], ['자동차', '🚗', 'ㅈ'], ['하마', '🦛', 'ㅎ'], ['토끼', '🐰', 'ㅌ'], ['피자', '🍕', 'ㅍ']];
  const FILL = [['토', '끼', '🐰', ['기', '키', '까']], ['나', '비', '🦋', ['미', '피', '디']], ['기', '차', '🚂', ['자', '카', '타']],
    ['사', '자', '🦁', ['차', '가', '다']], ['포', '도', '🍇', ['로', '모', '보']], ['오', '리', '🦆', ['이', '니', '디']],
    ['모', '자', '🧢', ['차', '사', '라']], ['하', '마', '🦛', ['나', '바', '파']], ['우', '유', '🥛', ['우', '요', '야']], ['피', '자', '🍕', ['사', '차', '타']]];

  // ── 창의력 ──
  const PATTERN_SETS = [['🔴', '🔵'], ['⭐', '🌙'], ['🍎', '🍌'], ['🐶', '🐱'], ['🟨', '🟩'], ['🌸', '🍀']];
  const ODD = [[['🍎', '🍌', '🍇'], ['🚗', '🐶', '✏️', '⚽']], [['🐶', '🐱', '🐰'], ['🍎', '🚗', '🌙', '📚']],
    [['🚗', '🚌', '🚂'], ['🐻', '🍉', '🌸', '🎈']], [['🌸', '🌻', '🌷'], ['🐟', '🚲', '🍪', '⏰']], [['⚽', '🏀', '⚾'], ['🍓', '🐧', '🌳', '✂️']],
    [['✏️', '🖍️', '🖊️'], ['🐸', '🍞', '🚀', '🌈']]];
  const BIGGER = [['🐘', '🐭'], ['🦒', '🐰'], ['🐋', '🐟'], ['🌳', '🌱'], ['🏠', '⚽'], ['🚌', '🚲'], ['🐻', '🐝'], ['🍉', '🍒']];
  const SHAPES = [['세모', '🔺', ['🔵', '🟦', '⭐']], ['동그라미', '🔵', ['🔺', '🟦', '⭐']], ['네모', '🟦', ['🔵', '🔺', '⭐']], ['별', '⭐', ['🔵', '🔺', '🟦']], ['하트', '❤️', ['🔵', '🔺', '🟦']]];
  const GROUPS = [['과일', '🍎', ['🍌', '🍇', '🍓', '🍑'], ['🚗', '🐶', '✏️', '⚽', '🏠']], ['동물', '🐶', ['🐱', '🐰', '🐻', '🐷'], ['🍎', '🚗', '🌙', '📚', '🎈']],
    ['탈것', '🚗', ['🚌', '🚂', '✈️', '⛵'], ['🍌', '🐻', '🌸', '✂️', '🧢']], ['꽃', '🌸', ['🌻', '🌷', '🌹'], ['🐟', '🍪', '⏰', '🚲', '🍉']]];

  const U = (title, sub, gen) => ({ title, sub, gen });
  const BOOKS = {
    kor: { title: '국어 워크북', short: '국어', img: '/img/kor.png', color: '#ff8266', units: [
      U('모음 알기', 'ㅏ ㅑ ㅓ ㅕ 읽고 찾기', n => take(VOWELS, n, v => ({ prompt: `모음 '${v}'를 찾아요`, pic: VOWEL_NAME[v], picKind: 'big', answer: v,
        choices: choices(v, VOWELS), hint: `'${VOWEL_NAME[v]}' 하고 소리 내 보세요`, say: `${VOWEL_NAME[v]}. 모음 ${VOWEL_NAME[v]}를 찾아요` }))),
      U('자음 알기', 'ㄱ ㄴ ㄷ ㄹ 읽고 찾기', n => take(CONS, n, c => ({ prompt: `'${CONS_NAME[c]}'을 찾아요`, pic: CONS_NAME[c], picKind: 'big', answer: c,
        choices: choices(c, CONS), hint: `${CONS_NAME[c]}은 '${syl(c, 'ㅏ')}'의 첫소리예요`, say: `자음 ${CONS_NAME[c]}을 찾아요` }))),
      U('받침 없는 낱말', '그림 보고 낱말 고르기', n => take(WORDS_OPEN, n, ([w, e, d]) => ({ prompt: '그림을 보고 알맞은 낱말을 골라요', pic: e, picKind: 'emoji', answer: w,
        choices: choices(w, d), hint: `첫 글자는 '${w[0]}'예요`, say: '그림을 보고 알맞은 낱말을 골라요' }))),
      U('받침 있는 낱말', '받침 소리 듣고 고르기', n => take(WORDS_BATCHIM, n, ([w, e, d]) => ({ prompt: '그림을 보고 알맞은 낱말을 골라요', pic: e, picKind: 'emoji', answer: w,
        choices: choices(w, d), hint: '글자 아래 받침을 잘 살펴보세요', say: '그림을 보고 알맞은 낱말을 골라요' }))),
      U('짧은 문장 읽기', '문장 읽고 그림 고르기', n => take(SENTENCES, n, ([s, e, d]) => ({ prompt: '문장을 읽고 알맞은 그림을 골라요', pic: s, picKind: 'text', answer: e,
        choices: choices(e, d), hint: '문장 첫 낱말을 다시 읽어 보세요', say: s }))),
    ] },
    math: { title: '수학 워크북', short: '수학', img: '/img/math.png', color: '#f4ac32', units: [
      U('수 세기', '1부터 10까지 세기', n => take([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], n, k => { const e = pick(['🍎', '⭐', '🐟', '🌸', '🍪', '🎈']);
        return { prompt: '모두 몇 개일까요?', pic: rep(e, k), picKind: 'emoji', answer: String(k), choices: choices(String(k), numPool(k, 1, 10).map(String)), hint: '손가락으로 하나씩 짚으며 세어 보세요', say: '모두 몇 개일까요?' }; })),
      U('수의 순서', '앞의 수, 뒤의 수', n => take([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18], n, k => { const after = Math.random() < .5 || k === 1;
        const a = after ? k + 1 : k - 1; return { prompt: after ? `${k} 바로 다음 수는?` : `${k} 바로 앞의 수는?`, pic: after ? `${k} → ?` : `? → ${k}`, picKind: 'big', answer: String(a),
          choices: choices(String(a), numPool(a, 0, 20).map(String).concat(String(k))), hint: after ? '하나 더 큰 수예요' : '하나 더 작은 수예요', say: after ? `${k} 바로 다음 수는?` : `${k} 바로 앞의 수는?` }; })),
      U('더하기 (5까지)', '그림 보고 더하기', n => take([[1, 1], [1, 2], [2, 1], [2, 2], [1, 3], [3, 1], [2, 3], [3, 2], [1, 4], [4, 1]], n, ([a, b]) => { const e = pick(['🍎', '🐥', '🍓', '⚽']), s = a + b;
        return { prompt: `${a} + ${b} = ?`, pic: `${rep(e, a)} ➕ ${rep(e, b)}`, picKind: 'emoji', answer: String(s), choices: choices(String(s), numPool(s, 0, 10).map(String)), hint: '두 묶음을 모두 세어 보세요', say: `${a} 더하기 ${b}는?` }; })),
      U('더하기 (10까지)', '모으기와 더하기', n => take(Array.from({ length: 30 }, () => { const a = rint(1, 8); return [a, rint(1, 10 - a)]; }), n, ([a, b]) => { const s = a + b;
        return { prompt: `${a} + ${b} = ?`, pic: `${a} + ${b}`, picKind: 'big', answer: String(s), choices: choices(String(s), numPool(s, 0, 12).map(String)), hint: `${a}에서 ${b}만큼 이어서 세어 보세요`, say: `${a} 더하기 ${b}는?` }; })),
      U('빼기 (10까지)', '가르기와 빼기', n => take(Array.from({ length: 30 }, () => { const a = rint(2, 10); return [a, rint(1, a - 1)]; }), n, ([a, b]) => { const d = a - b;
        return { prompt: `${a} - ${b} = ?`, pic: `${a} − ${b}`, picKind: 'big', answer: String(d), choices: choices(String(d), numPool(d, 0, 10).map(String)), hint: `${a}에서 ${b}만큼 거꾸로 세어 보세요`, say: `${a} 빼기 ${b}는?` }; })),
    ] },
    hangul: { title: '한글 워크북', short: '한글', img: '/img/hangul.png', color: '#7ab52b', units: [
      U('글자 만들기', '자음 + 모음 = 글자', n => take(EASY_C.flatMap(c => EASY_V.map(v => [c, v])), n, ([c, v]) => { const a = syl(c, v);
        return { prompt: `${c} + ${v} = ?`, pic: `${c} + ${v}`, picKind: 'big', answer: a, choices: choices(a, [syl(c, pick(EASY_V.filter(x => x !== v))), syl(pick(EASY_C.filter(x => x !== c)), v), syl(pick(EASY_C.filter(x => x !== c)), pick(EASY_V)), syl(c, pick(EASY_V))], EASY_C.map(x => syl(x, v)).concat(EASY_V.map(x => syl(c, x)))),
          hint: `${CONS_NAME[c]} 소리에 '${VOWEL_NAME[v]}'를 붙여요`, say: `${CONS_NAME[c]}와 ${VOWEL_NAME[v]}를 합치면?` }; })),
      U('글자 나누기', '글자 속 자음과 모음', n => take(EASY_C.flatMap(c => EASY_V.map(v => [c, v])), n, ([c, v]) => { const a = `${c} + ${v}`;
        return { prompt: `'${syl(c, v)}'는 무엇과 무엇을 합친 글자일까요?`, pic: syl(c, v), picKind: 'big', answer: a,
          choices: choices(a, [`${c} + ${pick(EASY_V.filter(x => x !== v))}`, `${pick(EASY_C.filter(x => x !== c))} + ${v}`, `${pick(EASY_C.filter(x => x !== c))} + ${pick(EASY_V.filter(x => x !== v))}`, `${c} + ${pick(EASY_V.filter(x => x !== v))}`], EASY_V.map(x => `${c} + ${x}`).concat(EASY_C.map(x => `${x} + ${v}`))),
          hint: '앞은 자음, 뒤는 모음이에요', say: `${syl(c, v)}는 무엇과 무엇을 합친 글자일까요?` }; })),
      U('첫소리 찾기', '낱말의 첫소리 듣기', n => take(FIRST_SOUND, n, ([w, e, c]) => ({ prompt: `'${w}'는 어떤 소리로 시작할까요?`, pic: e, picKind: 'emoji', answer: c,
        choices: choices(c, CONS), hint: `'${w[0]}'의 첫소리예요`, say: `${w}는 어떤 소리로 시작할까요?` }))),
      U('같은 글자 찾기', '모양이 같은 글자 찾기', n => take(EASY_C.flatMap(c => EASY_V.map(v => [c, v])), n, ([c, v]) => { const a = syl(c, v);
        return { prompt: `'${a}'와 똑같은 글자를 찾아요`, pic: a, picKind: 'big', answer: a, choices: choices(a, [syl(c, pick(EASY_V.filter(x => x !== v))), syl(pick(EASY_C.filter(x => x !== c)), v), syl(pick(EASY_C.filter(x => x !== c)), v), syl(c, pick(EASY_V.filter(x => x !== v)))], EASY_C.map(x => syl(x, v)).concat(EASY_V.map(x => syl(c, x)))),
          hint: '자음과 모음을 하나씩 비교해 보세요', say: `${a}와 똑같은 글자를 찾아요` }; })),
      U('낱말 완성하기', '빈칸에 글자 넣기', n => take(FILL, n, ([a, b, e, d]) => ({ prompt: '빈칸에 알맞은 글자를 골라요', pic: `${e}  ${a} □`, picKind: 'emoji', answer: b,
        choices: choices(b, d), hint: `'${a}' 다음 글자를 소리 내 보세요`, say: '빈칸에 알맞은 글자를 골라요' }))),
    ] },
    creative: { title: '창의력 워크북', short: '창의력', img: '/img/creative.png', color: '#a975d4', units: [
      U('다음에 올 것', '규칙 찾기', n => take(PATTERN_SETS, n, ([x, y]) => { const len = rint(3, 5), seq = Array.from({ length: len }, (_, i) => i % 2 ? y : x), a = len % 2 ? y : x;
        return { prompt: '다음에 올 것은 무엇일까요?', pic: seq.join(' ') + ' ❓', picKind: 'emoji', answer: a, choices: choices(a, [x === a ? y : x, ...PATTERN_SETS.flat()]), hint: '두 개가 번갈아 나와요', say: '다음에 올 것은 무엇일까요?' }; })),
      U('다른 하나 찾기', '같은 무리 생각하기', n => take(ODD, n, ([same, others]) => { const odd = pick(others);
        return { prompt: '나머지와 다른 하나를 골라요', pic: '🤔', picKind: 'emoji', answer: odd, choices: shuffle([odd, ...same]), hint: '세 개는 같은 무리예요', say: '나머지와 다른 하나를 골라요' }; })),
      U('더 큰 것 찾기', '크기 비교하기', n => take(BIGGER, n, ([big, small]) => ({ prompt: '둘 중 더 큰 것은?', pic: `${small}  ${big}`, picKind: 'emoji', answer: big,
        choices: shuffle([big, small]), hint: '실제 크기를 떠올려 보세요', say: '둘 중 더 큰 것은?' }))),
      U('모양 찾기', '세모·네모·동그라미', n => take(SHAPES, n, ([name, e, d]) => ({ prompt: `${name} 모양을 찾아요`, pic: name, picKind: 'big', answer: e,
        choices: shuffle([e, ...d]), hint: '뾰족한 곳이 몇 개인지 세어 보세요', say: `${name} 모양을 찾아요` }))),
      U('같은 무리 찾기', '무리 지어 생각하기', n => take(GROUPS.flatMap(([g, e, same, others]) => same.map(s => [g, e, s, others])), n, ([g, e, s, others]) => ({ prompt: `${e}와 같은 무리(${g})를 골라요`, pic: e, picKind: 'emoji', answer: s,
        choices: shuffle([s, ...shuffle(others).slice(0, 3)]), hint: `${g}를 떠올려 보세요`, say: `${g} 무리를 골라요` }))),
    ] },
  };
  window.STUDY_BOOKS = BOOKS;
  window.STUDY_ORDER = ['kor', 'math', 'hangul', 'creative'];
})();
