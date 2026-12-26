// 우아한남매 공부방 — API (D1) + 정적 페이지
const SESSION_DAYS = 30;
const PARENT_IDLE_SEC = 15 * 60;
const MAX_FAIL = 5;          // 연속으로 틀리면
const LOCK_SEC = 60;         // 1분 잠금

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });

async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}
const randomHex = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => b.toString(16).padStart(2, '0')).join('');
const now = () => Math.floor(Date.now() / 1000);
const isPin = p => typeof p === 'string' && /^\d{4}$/.test(p);

async function body(req) {
  try { return await req.json(); } catch { return {}; }
}

async function sessionUser(req, env) {
  const auth = req.headers.get('authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  if (!token) return null;
  const row = await env.DB.prepare(
    'SELECT u.id, u.name, u.nickname, u.role, s.token FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ? AND s.expires_at > ?'
  ).bind(token, now()).first();
  if (row && row.role === 'parent')   // 보호자는 15분 동안 아무것도 안 하면 잠김 (요청할 때마다 연장)
    await env.DB.prepare('UPDATE sessions SET expires_at = ? WHERE token = ?').bind(now() + PARENT_IDLE_SEC, token).run();
  return row || null;
}

async function checkPin(env, user, pin) {
  // 반환: {ok} 또는 {error, status}
  const t = now();
  if (user.locked_until > t) return { error: 'locked', wait: user.locked_until - t, status: 429 };
  const ok = (await sha256(user.pin_salt + pin)) === user.pin_hash;
  if (ok) {
    if (user.fail_count) await env.DB.prepare('UPDATE users SET fail_count = 0, locked_until = 0 WHERE id = ?').bind(user.id).run();
    return { ok: true };
  }
  const fails = user.fail_count + 1;
  const lock = fails >= MAX_FAIL ? t + LOCK_SEC : 0;
  await env.DB.prepare('UPDATE users SET fail_count = ?, locked_until = ? WHERE id = ?')
    .bind(lock ? 0 : fails, lock, user.id).run();
  return lock ? { error: 'locked', wait: LOCK_SEC, status: 429 } : { error: 'wrong_pin', left: MAX_FAIL - fails, status: 401 };
}


// ── 공부하기 ──────────────────────────────────────────
const BOOKS = { kor: 5, math: 5, hangul: 5, creative: 5 };
const BOOK_NAMES = { kor: '국어', math: '수학', hangul: '한글', creative: '창의력' };   // 교재별 단원 수
const kstDay = (t = Date.now()) => new Date(t + 9 * 3600e3).toISOString().slice(0, 10);
const starsFor = (c, t) => { const r = c / t; return r >= 0.9 ? 3 : r >= 0.7 ? 2 : r >= 0.5 ? 1 : 0; };

async function studyApi(req, env, path, u, ctx) {
  if (path === '/api/study/state' && req.method === 'GET') {
    const since = kstDay(Date.now() - 13 * 86400e3);
    const [p, d] = await env.DB.batch([
      env.DB.prepare('SELECT book, unit, stars, best_correct, plays, last_at FROM progress WHERE user_id = ?').bind(u.id),
      env.DB.prepare('SELECT day, seconds FROM study_days WHERE user_id = ? AND day >= ? ORDER BY day').bind(u.id, since),
    ]);
    const today = kstDay();
    const midnight = Math.floor((Date.parse(today + 'T00:00:00Z') - 9 * 3600e3) / 1000);
    const done = await env.DB.prepare('SELECT COUNT(DISTINCT book || unit) AS n FROM attempts WHERE user_id = ? AND created_at >= ? AND correct * 2 >= total')
      .bind(u.id, midnight).first();
    return json({
      units_done_today: done.n,
      today,
      progress: p.results,
      days: d.results,
      today_seconds: (d.results.find(x => x.day === today) || {}).seconds || 0,
      total_stars: p.results.reduce((a, x) => a + x.stars, 0),
    });
  }
  if (path === '/api/study/result' && req.method === 'POST') {
    const b = await body(req);
    const book = String(b.book || ''), unit = Number(b.unit), total = Number(b.total), correct = Number(b.correct);
    const seconds = Math.max(0, Math.min(3600, Math.round(Number(b.seconds) || 0)));
    if (!(book in BOOKS) || !Number.isInteger(unit) || unit < 1 || unit > BOOKS[book]
      || !Number.isInteger(total) || total < 1 || total > 30 || !Number.isInteger(correct) || correct < 0 || correct > total)
      return json({ error: 'bad_request' }, 400);
    // 앞 단원을 마쳐야 열림
    if (unit > 1) {
      const prev = await env.DB.prepare('SELECT stars FROM progress WHERE user_id = ? AND book = ? AND unit = ?').bind(u.id, book, unit - 1).first();
      if (!prev || prev.stars < 1) return json({ error: 'locked' }, 403);
    }
    const stars = starsFor(correct, total);
    const wrong = JSON.stringify(Array.isArray(b.wrong) ? b.wrong.slice(0, 30).map(String) : []).slice(0, 4000);
    await env.DB.batch([
      env.DB.prepare('INSERT INTO attempts (user_id, book, unit, correct, total, seconds, wrong) VALUES (?,?,?,?,?,?,?)')
        .bind(u.id, book, unit, correct, total, seconds, wrong),
      env.DB.prepare(`INSERT INTO progress (user_id, book, unit, stars, best_correct, plays, last_at) VALUES (?,?,?,?,?,1,unixepoch())
        ON CONFLICT(user_id, book, unit) DO UPDATE SET stars = max(stars, excluded.stars), best_correct = max(best_correct, excluded.best_correct),
        plays = plays + 1, last_at = unixepoch()`).bind(u.id, book, unit, stars, correct),
      env.DB.prepare(`INSERT INTO study_days (user_id, day, seconds) VALUES (?,?,?)
        ON CONFLICT(user_id, day) DO UPDATE SET seconds = seconds + excluded.seconds`).bind(u.id, kstDay(), seconds),
    ]);
    const sk = { skill_id: `book.${book}.${unit}`, label: `${BOOK_NAMES[book]} ${unit}단원` };
    skillRecord(env, u.id, ctx, 'book', `${book}.${unit}`, [...Array(correct).fill(0).map(() => ({ ...sk, correct: true })),
      ...Array(total - correct).fill(0).map(() => ({ ...sk, correct: false }))]);
    const row = await env.DB.prepare('SELECT stars FROM progress WHERE user_id = ? AND book = ? AND unit = ?').bind(u.id, book, unit).first();
    const rules0 = await pointRules(env, u.id), fast = TOO_FAST(rules0, seconds, total);
    const cm = !fast ? await courseMark(env, u, 'book', `${book}.${unit}`, stars) : { inCourse: false, free: false };
    const g = fast ? { gained_x2: 0, why: 'fast' } : cm.blocked ? { gained_x2: 0, why: 'course_first' }
      : cm.inCourse && !rules0.course_unit ? { gained_x2: 0, why: cm.course.complete ? 'course_done' : 'course_total' }   // 코스는 다 마친 뒤 보너스로 한 번에
      : stars >= 1 ? await grantStudy(env, u.id, book, unit, `${BOOK_NAMES[book]} ${unit}단원 완료`, cm.free) : { gained_x2: 0, why: 'stars' };
    const [sum, rules] = await Promise.all([pointSummary(env, u.id), pointRules(env, u.id)]);
    return json({ ok: true, stars, best_stars: row.stars, unlocked_next: row.stars >= 1 && unit < BOOKS[book] ? unit + 1 : null,
      fast, course: cm.course || null, course_bonus: cm.bonus || null, challenge: cm.challenge || null, points: { ...g, ...sum, daily_cap_x2: rules.daily_cap_x2 } });
  }
  return null;
}


// ── 공부 엔진 (집 PC, Cloudflare Tunnel + Workers VPC) ──────────────
// env.ENGINE: VPC Service 바인딩. env.ENGINE_URL: 로컬 개발용 주소. env.ENGINE_API_KEY: 보호자 키(비밀 변수).
const ENGINE_PROFILE = { inwoo: 'HYO_PROFILE_001', ain: 'HYO_PROFILE_002' };
const engineConfigured = env => !!((env.ENGINE || env.ENGINE_URL) && env.ENGINE_API_KEY);
async function engineFetch(env, path, init = {}, { timeoutMs = 8000, learnerToken = null } = {}) {
  const url = (env.ENGINE_URL || 'http://localhost:8765') + path;
  const headers = new Headers(init.headers || {});
  if (learnerToken) headers.set('X-Learner-Token', learnerToken);
  else if (env.ENGINE_API_KEY) headers.set('X-API-Key', env.ENGINE_API_KEY);
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const f = env.ENGINE && !env.ENGINE_URL ? env.ENGINE.fetch.bind(env.ENGINE) : fetch;
    return await f(url, { ...init, headers, signal: ctrl.signal });
  } finally { clearTimeout(t); }
}
async function engineStatus(env) {
  if (!engineConfigured(env)) return { configured: false, online: false, binding: !!(env.ENGINE || env.ENGINE_URL), key: !!env.ENGINE_API_KEY };
  try {
    const r = await engineFetch(env, '/health', {}, { timeoutMs: 4000 });
    if (!r.ok) return { configured: true, online: false };
    const h = await r.json().catch(() => ({}));
    let tts = false;
    try { const t = await engineFetch(env, '/api/v1/tts/status', {}, { timeoutMs: 3000 }); tts = t.ok && !!(await t.json()).online; } catch {}
    return { configured: true, online: true, version: h.version || null, tts };
  } catch { return { configured: true, online: false }; }
}
// 아이별 학습 토큰: 처음 한 번 보호자 키로 발급받아 D1에 보관, 무효가 되면 다시 발급
async function learnerToken(env, uid, renew = false) {
  if (!ENGINE_PROFILE[uid]) return null;
  if (!renew) {
    const row = await env.DB.prepare('SELECT token FROM engine_tokens WHERE user_id = ?').bind(uid).first();
    if (row) return row.token;
  }
  const r = await engineFetch(env, '/api/v1/auth/learner-tokens', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ profile_id: ENGINE_PROFILE[uid], label: '공부방 사이트 (wooahmj)' }),
  });
  if (!r.ok) throw new Error('learner token issue failed: ' + r.status);
  const d = await r.json();
  await env.DB.prepare(`INSERT INTO engine_tokens (user_id, profile_id, token, token_id) VALUES (?, ?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET token = excluded.token, token_id = excluded.token_id, created_at = unixepoch()`)
    .bind(uid, ENGINE_PROFILE[uid], d.learner_token, d.token_id).run();
  return d.learner_token;
}
// 아이 권한으로 엔진 호출 (토큰이 거절되면 한 번 새로 발급)
async function engineAsChild(env, uid, path, init, opts = {}) {
  let tok = await learnerToken(env, uid);
  let r = await engineFetch(env, path, init, { ...opts, learnerToken: tok });
  if (r.status === 401) { tok = await learnerToken(env, uid, true); r = await engineFetch(env, path, init, { ...opts, learnerToken: tok }); }
  return r;
}
async function sha256hex(s) { return [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join(''); }
// 음성: 같은 문장은 Cloudflare 캐시에 보관해 PC가 꺼져 있어도 다시 들을 수 있게
async function ttsForChild(req, env, ctx, u) {
  const b = await body(req);
  const text = String(b.text || '').replace(/\s+/g, ' ').trim();
  if (!text || text.length > 400) return json({ error: 'bad_request' }, 400);
  const speed = Math.min(1.3, Math.max(0.6, Number(b.speed) || 0.85)), voice = b.voice === 'en' ? 'en' : 'default';
  const key = new Request('https://tts-cache.wooahmj/' + (await sha256hex(JSON.stringify(voice === 'en' ? [text, speed, 'en-kokoro'] : [text, speed]))));
  const cache = caches.default;
  const hit = await cache.match(key);
  if (hit) return hit;
  if (!engineConfigured(env)) return json({ error: 'engine_off' }, 503);
  let r;
  try {
    r = await engineAsChild(env, u.id, '/api/v1/tts', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, speed, voice }) }, { timeoutMs: 25000 });
  } catch { return json({ error: 'engine_off' }, 503); }
  if (!r.ok) return json({ error: r.status === 503 ? (voice === 'en' ? 'en_off' : 'tts_off') : 'engine_error', status: r.status }, 503);
  const audio = await r.arrayBuffer();
  const res = new Response(audio, { headers: { 'content-type': r.headers.get('content-type') || 'audio/mpeg', 'cache-control': 'public, max-age=2592000' } });
  // 영어는 새 목소리(Kokoro, WAV)만 오래 저장 — 집 컴퓨터가 준비 중일 때 나오는 예전 목소리(MP3)는 저장하지 않음
  if (voice !== 'en' || (r.headers.get('content-type') || '').includes('wav')) ctx.waitUntil(cache.put(key, res.clone()));
  return res;
}


// ── 포인트 통장 (공부방·최씨네 게임장 공용, 0.5점 단위: amount_x2 1 = 0.5점) ─────────
const KST_MIDNIGHT = () => Math.floor((Date.parse(kstDay() + 'T00:00:00Z') - 9 * 3600e3) / 1000);
// 아이별 기준: unit_x10_<아이>(단원 완료, 0.1점 단위) · course_bonus_x2_<아이> · daily_cap_x2_<아이> · big_game_x2_<아이>(새 게임 한 판)
// course_unit_<아이>: 0이면 코스 칸으로 푼 과목에는 단원 점수를 주지 않음(완주 보너스만) · challenge_x2_<아이>: 도전 칸 보너스
// 없으면 공통 기준을 따름. uid를 주면 그 아이 기준으로 바꿔서 돌려줌
const KID_RULE = /^(unit_x10|course_bonus_x2|daily_cap_x2|big_game_x2|challenge_x2|course_unit)_(inwoo|ain)$/;
async function pointRules(env, uid = null) {
  const { results } = await env.DB.prepare('SELECT key, value FROM point_rules').all();
  const r = Object.fromEntries(results.map(x => [x.key, x.value]));
  const extra = {}; for (const k in r) if (KID_RULE.test(k)) extra[k] = r[k];
  const R = { ...extra, game_win_n: r.game_win_n ?? 10, game_win_h: r.game_win_h ?? 4, ...baseRules(r) };
  if (!uid) return R;
  const x10 = R['unit_x10_' + uid] ?? null;
  return { ...R, unit_x10: x10, unit_x2: x10 != null ? x10 / 5 : R.unit_x2, course_bonus_x2: R['course_bonus_x2_' + uid] ?? R.course_bonus_x2, daily_cap_x2: R['daily_cap_x2_' + uid] ?? R.daily_cap_x2,
    challenge_x2: R['challenge_x2_' + uid] ?? R.challenge_x2, course_unit: R['course_unit_' + uid] ?? 1 };
}
function baseRules(r) {
  return { unit_x2: r.unit_x2 ?? 1, daily_cap_x2: r.daily_cap_x2 ?? 20, game_x2: r.game_x2 ?? 2, free_min: r.free_min ?? 10,
    course_on: r.course_on ?? 1, course_slots: r.course_slots ?? 3, course_bonus_x2: r.course_bonus_x2 ?? 4, challenge_x2: r.challenge_x2 ?? 1,
    free_cap_x2: r.free_cap_x2 ?? 6, fast_block: r.fast_block ?? 1, game_lock_inwoo: r.game_lock_inwoo ?? 0, game_lock_ain: r.game_lock_ain ?? 0,
    game_limit_inwoo: r.game_limit_inwoo ?? 0, game_limit_ain: r.game_limit_ain ?? 0, game_wd: r.game_wd ?? 5, game_we: r.game_we ?? 8, game_course_bonus: r.game_course_bonus ?? 2,
    game_study_min: r.game_study_min ?? 15, game_study_max: r.game_study_max ?? 4, game_week_bonus: r.game_week_bonus ?? 3, game_max: r.game_max ?? 14 };
}
async function pointSummary(env, uid) {
  const row = await env.DB.prepare(`SELECT
      (SELECT COALESCE(SUM(amount_x2),0) FROM points_ledger WHERE user_id = ?1) AS balance_x2,
      (SELECT COALESCE(SUM(amount_x2),0) FROM points_ledger WHERE user_id = ?1 AND kind = 'study' AND created_at >= ?2) AS today_x2`)
    .bind(uid, KST_MIDNIGHT()).first();
  return row;
}
// 적립: ref가 같으면 한 번만, 하루 한도까지만. 한 문장으로 처리해 동시에 와도 한도를 넘지 않음.
// fixedX2가 없으면 '단원 완료' 규칙(unit_x2)만큼 적립
// free=true: 코스 밖 '자유 공부' — ref가 free:로 시작하고, 자유 공부 하루 상한(free_cap_x2)도 넘지 않음
async function grantPoints(env, uid, ref, reason, fixedX2 = null, free = false) {
  if (free) ref = 'free:' + ref;
  const R = await pointRules(env, uid);
  if (fixedX2 == null && R.unit_x10 != null) return grantTenths(env, uid, ref, reason, R, free);
  const r = await env.DB.prepare(`INSERT OR IGNORE INTO points_ledger (user_id, amount_x2, kind, source, reason, ref)
      SELECT ?1, MIN(COALESCE(?5, r.unit), r.cap - t.got, CASE WHEN ?6 THEN COALESCE(r.fcap, 6) - t.fgot ELSE 9999 END), 'study', 'wooahmj', ?2, ?3
      FROM (SELECT (SELECT value FROM point_rules WHERE key = 'unit_x2') AS unit, ?7 AS cap,
                   (SELECT value FROM point_rules WHERE key = 'free_cap_x2') AS fcap) r,
           (SELECT COALESCE(SUM(amount_x2),0) AS got, COALESCE(SUM(CASE WHEN ref LIKE 'free:%' THEN amount_x2 END),0) AS fgot
              FROM points_ledger WHERE user_id = ?1 AND kind = 'study' AND created_at >= ?4) t
      WHERE COALESCE(?5, r.unit) > 0 AND r.cap - t.got > 0 AND (NOT ?6 OR COALESCE(r.fcap, 6) - t.fgot > 0)`).bind(uid, reason, ref, KST_MIDNIGHT(), fixedX2, free ? 1 : 0, R.daily_cap_x2).run();
  if (r.meta.changes) {
    const row = await env.DB.prepare('SELECT amount_x2 FROM points_ledger WHERE ref = ?').bind(ref).first();
    return { gained_x2: row.amount_x2, why: null };
  }
  const already = await env.DB.prepare('SELECT 1 FROM points_ledger WHERE ref = ?').bind(ref).first();
  return { gained_x2: 0, why: already ? 'already' : free ? 'free_cap' : 'cap' };
}
// 0.1점 단위 적립(아이별 unit_x10): 통장은 0.5점 단위라, 0.1점씩 모아 두었다가 0.5점이 찰 때마다 통장에 넣음
// 예) 0.2점씩이면 다섯 번에 정확히 1점. 같은 ref는 한 번만 (0점 줄을 먼저 남겨서 중복을 막음)
async function grantTenths(env, uid, ref, reason, R, free) {
  const x10 = R.unit_x10;
  if (!(x10 > 0)) return { gained_x2: 0, why: 'cap' };
  const ins = await env.DB.prepare("INSERT OR IGNORE INTO points_ledger (user_id, amount_x2, kind, source, reason, ref) VALUES (?, 0, 'study', 'wooahmj', ?, ?)").bind(uid, reason, ref).run();
  if (!ins.meta.changes) return { gained_x2: 0, why: 'already' };
  const key = 'carry_x10_' + uid;
  const row = await env.DB.prepare('INSERT INTO point_rules (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = value + excluded.value RETURNING value').bind(key, x10).first();
  const want = Math.floor(row.value / 5);
  const t = await env.DB.prepare("SELECT COALESCE(SUM(amount_x2),0) AS got, COALESCE(SUM(CASE WHEN ref LIKE 'free:%' THEN amount_x2 END),0) AS fgot FROM points_ledger WHERE user_id = ? AND kind = 'study' AND created_at >= ?").bind(uid, KST_MIDNIGHT()).first();
  const room = Math.max(0, Math.min(R.daily_cap_x2 - t.got, free ? R.free_cap_x2 - t.fgot : 9999)), give = Math.min(want, room), carry = row.value - want * 5;
  await env.DB.batch([
    env.DB.prepare('UPDATE point_rules SET value = ? WHERE key = ?').bind(carry, key),
    env.DB.prepare('UPDATE points_ledger SET amount_x2 = ?, reason = ? WHERE ref = ?').bind(give, give || want ? reason : `${reason} (${x10 / 10}P 모으는 중)`, ref),
  ]);
  return { gained_x2: give, why: give ? null : want > room ? (free ? 'free_cap' : 'cap') : 'saving', unit_x10: x10, carry_x10: carry };
}
// 단원 완료: 같은 단원은 하루 한 번
const grantStudy = (env, uid, book, unit, reason, free = false) => grantPoints(env, uid, `study:${uid}:${book}:${unit}:${kstDay()}`, reason, null, free);


// ── 그림 창고 (집 PC 엔진, 보호자 키로만 접근) ─────────────────────────
async function libraryNeeds(env, needs) {
  const list = needs.map((n, i) => n && { i, n }).filter(Boolean);
  if (!list.length || !engineConfigured(env)) return needs.map(() => null);
  try {
    const payload = [];
    for (const { n } of list) {
      const key = n.passage ? 'scene:' + (await sha256hex(n.passage)).slice(0, 16) : undefined;
      const { passage, ...rest } = n;
      payload.push({ ...rest, ...(key ? { key } : {}) });
    }
    const r = await engineFetch(env, '/api/v1/library/needs', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ needs: payload }) }, { timeoutMs: 6000 });
    if (!r.ok) return needs.map(() => null);
    const d = await r.json(), out = needs.map(() => null);
    list.forEach(({ i }, k) => { const x = d.results?.[k]; if (x?.status === 'available') out[i] = '/api/img/' + x.asset.asset_id; });
    return out;
  } catch { return needs.map(() => null); }
}
// 그림 파일: 아이는 승인된 그림만, 한 번 받은 그림은 Cloudflare에 30일 보관 (PC가 꺼져도 보임)
async function imageFile(req, env, ctx, u, id) {
  if (!/^LIB_[0-9a-f]{12}$/.test(id)) return json({ error: 'not_found' }, 404);
  const key = new Request('https://img-cache.wooahmj/' + id), cache = caches.default;
  const hit = await cache.match(key);
  if (hit) return hit;
  if (!engineConfigured(env)) return json({ error: 'engine_off' }, 503);
  let r;
  try { r = await engineFetch(env, `/api/v1/library/assets/${id}/file`, {}, { timeoutMs: 10000 }); } catch { return json({ error: 'engine_off' }, 503); }
  if (!r.ok) return json({ error: 'not_found' }, 404);
  const status = r.headers.get('x-asset-status');
  if (status !== 'approved' && u.role !== 'parent') return json({ error: 'not_found' }, 404);   // 승인 전 그림은 보호자 화면에서 헤더를 붙여 받음
  const res = new Response(await r.arrayBuffer(), { headers: { 'content-type': 'image/png', 'cache-control': status === 'approved' ? 'public, max-age=2592000' : 'private, no-store' } });
  if (status === 'approved') ctx.waitUntil(cache.put(key, res.clone()));
  return res;
}
async function libraryApi(req, env, path, ctx) {
  const m = req.method, sub = path.slice('/api/parent/library'.length);
  if (!engineConfigured(env)) return json({ error: 'engine_off' }, 503);
  const allow = [
    ['GET', /^\/requests$/], ['POST', /^\/requests\/REQ_[0-9a-f]{10}\/dismiss$/], ['POST', /^\/requests\/sheet-prompt$/], ['POST', /^\/requests\/zip-prompt$/], ['POST', /^\/assets\/zip$/],
    ['POST', /^\/need$/], ['GET', /^\/search$/], ['POST', /^\/assets$/], ['POST', /^\/assets\/sheet$/], ['POST', /^\/assets\/LIB_[0-9a-f]{12}\/review$/], ['GET', /^\/checklist$/],
  ];
  if (!allow.some(([mm, re]) => mm === m && re.test(sub))) return json({ error: 'not_found' }, 404);
  const qs = new URL(req.url).search;
  let r;
  try {
    r = await engineFetch(env, '/api/v1/library' + sub + (m === 'GET' ? qs : ''), m === 'GET' ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: await req.text() }, { timeoutMs: sub === '/assets/zip' ? 90000 : 30000 });
  } catch { return json({ error: 'engine_off' }, 503); }
  const text = await r.text();
  if (sub.endsWith('/review') && r.ok) {   // 바뀐 그림은 캐시에서 지움
    const id = sub.split('/')[2]; ctx.waitUntil(caches.default.delete(new Request('https://img-cache.wooahmj/' + id)));
  }
  return new Response(text, { status: r.status >= 500 ? 503 : r.status, headers: { 'content-type': 'application/json; charset=utf-8' } });
}

async function pointsApi(req, env, path, u, ctx) {
  const m = req.method;
  if (path === '/api/points/me' && m === 'GET') {
    if (u.role === 'parent') return json({ error: 'child_only' }, 403);
    const [sum, rules] = await Promise.all([pointSummary(env, u.id), pointRules(env, u.id)]);
    return json({ ...sum, ...rules });
  }
  if (!path.startsWith('/api/parent/')) return null;
  if (u.role !== 'parent') return json({ error: 'parent_only' }, 403);
  if (path.startsWith('/api/parent/library/')) return libraryApi(req, env, path, ctx);

  if (path === '/api/parent/overview' && m === 'GET') {
    const kids = (await env.DB.prepare("SELECT id, name, nickname FROM users WHERE role = 'child' ORDER BY rowid").all()).results;
    for (const k of kids) {
      Object.assign(k, await pointSummary(env, k.id));
      const c = await env.DB.prepare('SELECT slots FROM course_days WHERE user_id = ? AND day = ?').bind(k.id, kstDay()).first();
      if (c) { const sl = JSON.parse(c.slots); k.course = { done: sl.filter(x => x.done).length, total: sl.length }; }
    }
    const log = (await env.DB.prepare(`SELECT l.id, l.user_id, u.name, l.amount_x2, l.kind, l.source, l.reason, l.created_at,
        (SELECT SUM(amount_x2) FROM points_ledger x WHERE x.user_id = l.user_id AND x.id <= l.id) AS after_x2
      FROM points_ledger l JOIN users u ON u.id = l.user_id ORDER BY l.id DESC LIMIT 80`).all()).results;
    const nuri = (await env.DB.prepare(`SELECT n.id, n.user_id, u.name, n.title, n.domain_ko, n.indicators, n.note, n.done_at
      FROM nuri_log n JOIN users u ON u.id = n.user_id ORDER BY n.id DESC LIMIT 30`).all()).results
      .map(r => ({ ...r, indicators: JSON.parse(r.indicators || '[]') }));
    return json({ kids, rules: await pointRules(env), log, nuri, today: kstDay() });
  }
  if (path === '/api/parent/adjust' && m === 'POST') {
    const b = await body(req);
    const uid = String(b.user || ''), amt = Number(b.amount_x2), reason = String(b.reason || '').trim().slice(0, 40);
    if (!Number.isInteger(amt) || amt === 0 || Math.abs(amt) > 200 || !reason) return json({ error: 'bad_request' }, 400);
    const kid = await env.DB.prepare("SELECT id FROM users WHERE id = ? AND role = 'child'").bind(uid).first();
    if (!kid) return json({ error: 'no_user' }, 404);
    await env.DB.prepare("INSERT INTO points_ledger (user_id, amount_x2, kind, source, reason) VALUES (?, ?, 'parent', 'wooahmj', ?)").bind(uid, amt, reason).run();
    return json({ ok: true, ...(await pointSummary(env, uid)) });
  }
  // 학습 리포트 (아이별)
  if (path === '/api/parent/report' && m === 'GET') {
    const uid = new URL(req.url).searchParams.get('user') || 'inwoo';
    const kid = await env.DB.prepare("SELECT id, name FROM users WHERE id = ? AND role = 'child'").bind(uid).first();
    if (!kid) return json({ error: 'no_user' }, 404);
    const today = kstDay(), dow = (new Date(today + 'T00:00:00Z').getUTCDay() + 6) % 7;
    const monday = new Date(Date.parse(today + 'T00:00:00Z') - dow * 86400e3).toISOString().slice(0, 10);
    const monTs = Math.floor((Date.parse(monday + 'T00:00:00Z') - 9 * 3600e3) / 1000);
    const [days, att, pts, recent, kor, nuri, prog] = await env.DB.batch([
      env.DB.prepare('SELECT day, seconds FROM study_days WHERE user_id = ? AND day >= ? ORDER BY day').bind(uid, monday),
      env.DB.prepare('SELECT COALESCE(SUM(total),0) AS total, COALESCE(SUM(correct),0) AS correct, COUNT(*) AS sets FROM attempts WHERE user_id = ? AND created_at >= ?').bind(uid, monTs),
      env.DB.prepare("SELECT COALESCE(SUM(amount_x2),0) AS x2 FROM points_ledger WHERE user_id = ? AND kind = 'study' AND created_at >= ?").bind(uid, monTs),
      env.DB.prepare('SELECT book, unit, correct, total, seconds, created_at FROM attempts WHERE user_id = ? ORDER BY id DESC LIMIT 12').bind(uid),
      env.DB.prepare("SELECT kind, meta, items, results FROM engine_sets WHERE user_id = ? AND kind IN ('kor', 'eng') AND finished_at IS NOT NULL ORDER BY created_at DESC LIMIT 300").bind(uid),
      env.DB.prepare('SELECT id, title, domain_ko, indicators, note, done_at FROM nuri_log WHERE user_id = ? ORDER BY id DESC LIMIT 30').bind(uid),
      env.DB.prepare('SELECT book, unit, stars FROM progress WHERE user_id = ?').bind(uid),
    ]);
    const korMap = {}, engMap = {};
    for (const r of kor.results) {
      const meta = JSON.parse(r.meta), res = JSON.parse(r.results), n = JSON.parse(r.items).length, map = r.kind === 'eng' ? engMap : korMap, id = meta.standard_key || meta.unit;
      const k = map[id] ||= { key: id, title: meta.title, sets: 0, correct: 0, total: 0 };
      k.sets++; k.total += n; k.correct += Object.values(res).filter(v => v === 1).length;
    }
    let math = null;
    if (ENGINE_PROFILE[uid] && uid !== 'ain' && engineConfigured(env)) {
      try {
        const r = await engineFetch(env, '/api/v1/questions/progress/' + ENGINE_PROFILE[uid], {}, { timeoutMs: 8000 });
        if (r.ok) {
          const d = await r.json();
          math = ['addition', 'subtraction', 'multiplication'].filter(t => t !== 'multiplication' || d.topics?.[t]?.current_level || d.topics?.[t]?.next_start_level).map(t => {
            const x = d.topics?.[t] || {};
            return { topic: t, index: lvIdx(t, x.current_level), label: ladderKo(t)[lvIdx(t, x.current_level)] || null, label_ko: x.label_ko || null, ladder: ladderKo(t),
              plateau: !!x.plateau, note: x.parent_note_ko || x.maintenance_check?.parent_note_ko || null, errors: x.frequent_error_patterns || [],
              first_total: x.first_attempts_total || 0, correct_total: x.correct_total || 0 };
          });
        } else math = { off: true };
      } catch { math = { off: true }; }
    }
    const skills = await skillSummary(env, uid, true);
    let dict = null;
    if (uid === 'inwoo' && engineConfigured(env)) {
      try { const r = await engineFetch(env, '/api/v1/dictation/status/' + ENGINE_PROFILE[uid], {}, { timeoutMs: 6000 }); if (r.ok) dict = await r.json(); } catch {}
    }
    let advance = null;
    if (ENGINE_PROFILE[uid] && uid !== 'ain' && math && !math.off) {
      try { const r = await engineFetch(env, '/api/v1/questions/progress/' + ENGINE_PROFILE[uid], {}, { timeoutMs: 6000 }); if (r.ok) advance = (await r.json()).advance_grades ?? 0; } catch {}
    }
    let school = null;   // v3.23.0 학사일정: 지금 학기·방학, 학년 마무리 정리
    if (ENGINE_PROFILE[uid] && engineConfigured(env)) {
      try { const r = await engineFetch(env, '/api/v1/school/' + ENGINE_PROFILE[uid], {}, { timeoutMs: 6000 }); if (r.ok) { const d = await r.json(); if (d.calendar) school = { today: d.today, year_summary: d.year_summary, periods: d.calendar.periods, year_end: d.calendar.year_end }; } } catch {}
      try { const r = await engineFetch(env, '/api/v1/school-units/' + ENGINE_PROFILE[uid] + '/today', {}, { timeoutMs: 6000 }); if (r.ok && school) school.units = await r.json(); } catch {}
    }
    let notices = null;   // v3.24.0 학교 알림장에서 엔진이 뽑은 것 (원문은 보호자 화면에만)
    if (uid === 'inwoo' && engineConfigured(env)) {
      try { const r = await engineFetch(env, '/api/v1/notices/recent?days=7', {}, { timeoutMs: 6000 }); if (r.ok) notices = (await r.json()).notices; } catch {}
    }
    let diag = null, retry = null, speak = null;   // v3.27.0 실력 확인 · 다시 도전 · 영어 말하기
    if (uid === 'inwoo' && engineConfigured(env)) {
      const P = ENGINE_PROFILE[uid];
      const get = async ep => { try { const r = await engineFetch(env, ep, {}, { timeoutMs: 6000 }); return r.ok ? await r.json() : null; } catch { return null; } };
      [diag, retry, speak] = await Promise.all([get('/api/v1/diagnostic/' + P + '/report'), get('/api/v1/retry/' + P + '/report'), get('/api/v1/speech/' + P + '/report')]);
    }
    return json({ user: kid, today, monday, days: days.results, skills: skills ? skills.subjects : null, advance, dict, school, notices, diag, retry, speak, week: { ...att.results[0], points_x2: pts.results[0].x2 },
      recent: recent.results, kor: Object.values(korMap), eng: Object.values(engMap), math, ladder: MATH_LADDER_KO,
      nuri: nuri.results.map(r => ({ ...r, indicators: JSON.parse(r.indicators || '[]') })), books: prog.results });
  }
  // 받아쓰기 급수표 넣기·지우기, 급 바꾸기 (인우)
  if (path === '/api/parent/dictation' && (m === 'PUT' || m === 'DELETE')) {
    const b = await body(req), lv = Number(b.level), pid = ENGINE_PROFILE.inwoo;
    if (!Number.isInteger(lv) || lv < 1 || lv > 30) return json({ error: 'bad_request' }, 400);
    if (!engineConfigured(env)) return json({ error: 'engine_off' }, 503);
    let path2, init;
    if (m === 'DELETE') { path2 = `/api/v1/dictation/lists/${pid}/${lv}`; init = { method: 'DELETE' }; }
    else if (b.set_level) { path2 = `/api/v1/dictation/level/${pid}`; init = { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ level: lv }) }; }
    else {
      const sents = String(b.text || '').split(/\n+/).map(x => x.replace(/^\s*\d+[.)]\s*/, '').trim()).filter(Boolean).slice(0, 20);
      if (!sents.length) return json({ error: 'empty' }, 400);
      path2 = `/api/v1/dictation/lists/${pid}`; init = { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ level: lv, title: `${lv}급`, sentences: sents }) };
    }
    try { const r = await engineFetch(env, path2, init, { timeoutMs: 8000 }); return r.ok ? json({ ok: true, ...(await r.json()) }) : json({ error: 'engine_refused' }, 422); }
    catch { return json({ error: 'engine_off' }, 503); }
  }
  // 학원 영어 교재 진도 (인우): 보기 · 고치기 (몇 회차까지 했는지, 평일마다 자동으로 넘기기)
  if (path === '/api/parent/textbook' && (m === 'GET' || m === 'PUT')) {
    if (!engineConfigured(env)) return json({ error: 'engine_off' }, 503);
    const pid = ENGINE_PROFILE.inwoo;
    let init = {}, p2 = `/api/v1/textbook/status/${pid}`;
    if (m === 'PUT') {
      const b = await body(req), n = Number(b.completed);
      if (!Number.isInteger(n) || n < 0 || n > 200) return json({ error: 'bad_request' }, 400);
      p2 = `/api/v1/textbook/progress/${pid}`;
      init = { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ completed: n, auto_weekday: b.auto_weekday !== false }) };
    }
    try { const r = await engineFetch(env, p2, init, { timeoutMs: 8000 }); return r.ok ? json({ ok: true, ...(await r.json()) }) : json({ error: 'engine_refused' }, 422); }
    catch { return json({ error: 'engine_off' }, 503); }
  }
  // 숨은 목표 (보호자만) — 아이 화면·아이 토큰으로는 목표 이름·날짜를 볼 수 없음
  if (path === '/api/parent/goals' && (m === 'GET' || m === 'POST' || m === 'PUT')) {
    if (!engineConfigured(env)) return json({ error: 'engine_off' }, 503);
    const ej = (p2, init) => engineFetch(env, p2, init, { timeoutMs: 12000 }).then(async r => r.ok ? json({ ok: true, ...(await r.json()) }) : json({ error: 'engine_refused', status: r.status }, r.status === 409 ? 409 : 422));
    try {
      if (m === 'GET') { const uid = new URL(req.url).searchParams.get('user') || 'inwoo'; if (!ENGINE_PROFILE[uid]) return json({ error: 'bad_request' }, 400); return await ej('/api/v1/goals/' + ENGINE_PROFILE[uid]); }
      const b = await body(req), H = { 'content-type': 'application/json' };
      if (m === 'POST') {
        const uid = String(b.user || ''); if (!ENGINE_PROFILE[uid] || !/^\d{4}-\d{2}-\d{2}$/.test(String(b.target_date || ''))) return json({ error: 'bad_request' }, 400);
        return await ej('/api/v1/goals', { method: 'POST', headers: H, body: JSON.stringify({ profile_id: ENGINE_PROFILE[uid], kind: String(b.kind || ''), param: String(b.param || ''), target_date: b.target_date }) });
      }
      const id = String(b.id || ''); if (!/^G_[0-9a-f]{12}$/.test(id)) return json({ error: 'bad_request' }, 400);
      const patch = {}; if (b.target_date) patch.target_date = String(b.target_date); if (b.status) patch.status = String(b.status);
      return await ej('/api/v1/goals/item/' + id, { method: 'PUT', headers: H, body: JSON.stringify(patch) });
    } catch { return json({ error: 'engine_off' }, 503); }
  }
  // 낱말 사전 · 아이에게 맞는 영단어 (보호자만)
  if (path.startsWith('/api/parent/lexicon/')) {
    if (!engineConfigured(env)) return json({ error: 'engine_off' }, 503);
    const sub = path.slice('/api/parent/lexicon'.length);
    const okRoute = (m === 'GET' && /^\/(en|ko)\/[^/]{1,40}$/.test(sub)) || (m === 'POST' && sub === '/en/pick') || (['GET', 'PUT'].includes(m) && /^\/profile\/HYO_PROFILE_00[12]$/.test(sub));
    if (!okRoute) return json({ error: 'not_found' }, 404);
    try {
      const init = m === 'GET' ? {} : { method: m, headers: { 'content-type': 'application/json' }, body: JSON.stringify(await body(req)) };
      const r = await engineFetch(env, '/api/v1/lexicon' + sub, init, { timeoutMs: 15000 });
      const d = await r.json().catch(() => ({}));
      return r.ok ? json({ ok: true, ...d }) : json({ error: 'engine_refused', detail: d.detail }, 422);
    } catch { return json({ error: 'engine_off' }, 503); }
  }
  // 집 컴퓨터 전원 (보호자만): 켜고 끄는 시간, 오늘만 끄지 않기, 지금 끄기, 깨우기 시험
  // v3.27.0 실력 확인 요청 (다음 오늘의 코스 수학 칸이 실력 확인으로)
  if (path === '/api/parent/diag/request' && m === 'POST') {
    if (!engineConfigured(env)) return json({ error: 'engine_off' }, 503);
    try { const r = await engineFetch(env, '/api/v1/diagnostic/' + ENGINE_PROFILE.inwoo + '/request', { method: 'POST' }, { timeoutMs: 8000 });
      return r.ok ? json({ ok: true }) : json({ error: 'engine_refused' }, 422); } catch { return json({ error: 'engine_off' }, 503); }
  }
  // 종이 과제 (엔진 v3.26): 목록·새 과제·과제 보기·사진 올리기. 채점이 끝난 과제는 +2P (과제마다 한 번)
  if (path.startsWith('/api/parent/paper')) {
    if (!engineConfigured(env)) return json({ error: 'engine_off' }, 503);
    const sub = path.slice('/api/parent/paper'.length);
    let ep = null, init = {};
    const pm = sub.match(/^\/(inwoo|ain)(\/new)?$/), tm = sub.match(/^\/task\/(P-\d{4}-[A-Z])(\/photo)?$/);
    if (pm && m === 'GET' && !pm[2]) ep = '/api/v1/paper/' + ENGINE_PROFILE[pm[1]];
    else if (pm && m === 'POST' && pm[2]) { ep = '/api/v1/paper/' + ENGINE_PROFILE[pm[1]] + '/new'; init = { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(await body(req)) }; }
    else if (tm && m === 'GET' && !tm[2]) ep = '/api/v1/paper/task/' + tm[1];
    else if (tm && m === 'POST' && tm[2]) { ep = '/api/v1/paper/task/' + tm[1] + '/photo'; init = { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(await body(req)) }; }
    if (!ep) return json({ error: 'not_found' }, 404);
    try {
      const r = await engineFetch(env, ep, init, { timeoutMs: 30000 });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) return json({ error: 'engine_refused', detail: d.detail }, r.status === 404 ? 404 : 422);
      if (pm && m === 'GET') {
        const uid = pm[1];
        for (const t of d.tasks || []) if (t.status === 'graded')
          await env.DB.prepare("INSERT OR IGNORE INTO points_ledger (user_id, amount_x2, kind, source, reason, ref) VALUES (?, 4, 'parent', 'wooahmj', '종이 과제 완료', ?)").bind(uid, 'paper:' + t.task_id).run();
      }
      return json({ ok: true, ...d });
    } catch { return json({ error: 'engine_off' }, 503); }
  }
  if (path.startsWith('/api/parent/power')) {
    if (!engineConfigured(env)) return json({ error: 'engine_off' }, 503);
    const sub = path.slice('/api/parent/power'.length) || '/status';
    const allow = { 'GET /status': 1, 'PUT /settings': 1, 'POST /skip-tonight': 1, 'POST /off-now': 1, 'POST /test-wake': 1 };
    if (!allow[`${m} ${sub}`]) return json({ error: 'not_found' }, 404);
    try {
      const init = m === 'GET' ? {} : { method: m, headers: { 'content-type': 'application/json' }, body: JSON.stringify(await body(req)) };
      const r = await engineFetch(env, '/api/v1/power' + sub, init, { timeoutMs: 20000 });
      const d = await r.json().catch(() => ({}));
      return r.ok ? json({ ok: true, ...d }) : json({ error: 'engine_refused', detail: d.detail }, 422);
    } catch { return json({ error: 'engine_off' }, 503); }
  }
  // 학습 효과 리포트 (보호자만)
  if (path === '/api/parent/effect' && m === 'GET') {
    const uid = new URL(req.url).searchParams.get('user') || 'inwoo', days = Number(new URL(req.url).searchParams.get('days') || 28);
    if (!ENGINE_PROFILE[uid] || ![0, 7, 28, 90].includes(days)) return json({ error: 'bad_request' }, 400);
    if (!engineConfigured(env)) return json({ error: 'engine_off' }, 503);
    try { const r = await engineFetch(env, `/api/v1/report/effect/${ENGINE_PROFILE[uid]}?days=${days}`, {}, { timeoutMs: 15000 });
      return r.ok ? json({ ok: true, ...(await r.json()) }) : json({ error: 'engine_refused' }, 422); }
    catch { return json({ error: 'engine_off' }, 503); }
  }
  // 선행 허용 (계산 단계, 0~2학년 앞까지) — 엔진에 저장
  if (path === '/api/parent/advance' && m === 'POST') {
    const b = await body(req), uid = String(b.user || ''), n = Number(b.advance);
    if (!ENGINE_PROFILE[uid] || uid === 'ain' || ![0, 1, 2].includes(n)) return json({ error: 'bad_request' }, 400);
    if (!engineConfigured(env)) return json({ error: 'engine_off' }, 503);
    try {
      const r = await engineFetch(env, '/api/v1/questions/advance/' + ENGINE_PROFILE[uid], { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ advance_grades: n }) }, { timeoutMs: 8000 });
      return r.ok ? json({ ok: true, ...(await r.json()) }) : json({ error: 'engine_refused' }, 422);
    } catch { return json({ error: 'engine_off' }, 503); }
  }
  // 놀이 관찰 일지 (선택): 비워 두어도 됨
  if (path === '/api/parent/observe' && m === 'POST') {
    const b = await body(req), id = Number(b.id), note = String(b.note ?? '').trim().slice(0, 500);
    if (!Number.isInteger(id)) return json({ error: 'bad_request' }, 400);
    const r = await env.DB.prepare('UPDATE nuri_log SET note = ? WHERE id = ?').bind(note || null, id).run();
    return r.meta.changes ? json({ ok: true }) : json({ error: 'not_found' }, 404);
  }
  if (path === '/api/parent/rules' && m === 'PUT') {
    const b = await body(req), lim = { unit_x2: 20, daily_cap_x2: 200, game_x2: 20, free_min: 60, course_on: 1, course_slots: 4, course_bonus_x2: 40, challenge_x2: 20, free_cap_x2: 200, fast_block: 1, game_lock_inwoo: 1, game_lock_ain: 1,
      game_limit_inwoo: 1, game_limit_ain: 1, game_wd: 20, game_we: 20, game_course_bonus: 10, game_study_min: 60, game_study_max: 10, game_week_bonus: 10, game_max: 30 }, low = { free_min: 5, course_slots: 2, game_study_min: 5, game_max: 1 }, stmts = [];
    Object.assign(lim, { game_win_n: 50, game_win_h: 24 }); Object.assign(low, { game_win_n: 1, game_win_h: 1 });
    for (const kid of ['inwoo', 'ain']) Object.assign(lim, { ['unit_x10_' + kid]: 100, ['course_bonus_x2_' + kid]: 40, ['daily_cap_x2_' + kid]: 200, ['big_game_x2_' + kid]: 20, ['challenge_x2_' + kid]: 20, ['course_unit_' + kid]: 1 });
    for (const [k, max] of Object.entries(lim)) {
      if (b[k] === undefined) continue;
      if (b[k] === null && KID_RULE.test(k)) { stmts.push(env.DB.prepare('DELETE FROM point_rules WHERE key = ?').bind(k)); continue; }   // 비우면 공통 기준으로
      const v = Number(b[k]);
      if (!Number.isInteger(v) || v < (low[k] ?? 0) || v > max) return json({ error: 'bad_request', field: k }, 400);
      stmts.push(env.DB.prepare('INSERT INTO point_rules (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(k, v));
    }
    if (!stmts.length) return json({ error: 'bad_request' }, 400);
    await env.DB.batch(stmts);
    return json({ ok: true, rules: await pointRules(env) });
  }
  return null;
}


// ── 오늘의 공부 코스 ─────────────────────────────────────────────
// 엔진이 본 약점(도전) · 새로 배우기 · 좋아하는 것을 섞어 하루 코스를 만듦. 코스를 마치면 완주 보너스와 자유 공부.
// 집 컴퓨터가 꺼져 있으면 코스는 쉬고(만들지 않음) 모든 공부가 평소처럼 열림.
const BOOK_ICON = { kor: '📖', math: '🔢', hangul: 'ㄱ', creative: '🎨' };
const BOOK_UNIT_TITLE = { hangul: ['글자 만들기', '글자 나누기', '첫소리 찾기', '같은 글자 찾기', '낱말 완성하기'] };
async function recentPlays(env, uid, days = 14) {
  const rows = (await env.DB.prepare("SELECT kind, meta FROM engine_sets WHERE user_id = ? AND finished_at IS NOT NULL AND created_at >= unixepoch() - ? * 86400")
    .bind(uid, days).all()).results;
  const c = { math: {}, kor: {}, eng: {}, play: {} };
  for (const r of rows) {
    const m = JSON.parse(r.meta || '{}'), k = r.kind === 'math' ? m.topic : r.kind === 'kor' ? m.standard_key : m.unit;
    if (c[r.kind] && k) c[r.kind][k] = (c[r.kind][k] || 0) + 1;
    if (r.kind === 'play') { c['play_' + m.subject] = (c['play_' + m.subject] || 0) + 1; c.play[`${m.subject}.${m.unit}`] = (c.play[`${m.subject}.${m.unit}`] || 0) + 1; }
    if (r.kind === 'dict') c.dict = (c.dict || 0) + 1;
  }
  return c;
}
const most = o => Object.entries(o).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
const korSlot = (key, tag, label) => { const t = KOR_TOPICS.find(x => x[0] === key); return t && { kind: 'kor', key, title: '국어 · ' + t[1], icon: t[2], tag, label, sub: '5문제' }; };
const engSlot = (unit, tag, label) => { const t = ENG_UNITS.find(x => x[0] === unit); return t && { kind: 'eng', key: unit, title: '영어 · ' + t[1], icon: t[2], tag, label, sub: '8문제' }; };
function recOf(sum, subj, want) {
  const s = sum?.subjects?.[subj];
  return (s?.recommended_units || []).find(u => want === 'weak' ? (s.units[u]?.weak || 0) > 0 : !(s.units[u]?.weak || 0)) || null;
}
async function buildCourse(env, u, n) {
  const sum = await skillSummary(env, u.id), plays = await recentPlays(env, u.id), slots = [];
  const korChoice = KOR_TOPICS.filter(t => !KOR_OPEN.has(t[0]));
  if (u.id === 'ain') {
    // 12/14부터 구몬 대신: 한글 읽기 · 수 놀이를 매일 (약한 것 → 복습할 때 → 덜 해 본 것), 영어 매일, 놀이·이야기 번갈아
    const ainSlot = (subj, tagNew) => { const w = recOf(sum, subj, 'weak'), d = recOf(sum, subj, 'due'), list = PLAY_SUBJ[subj][1];
      const pc = x => plays.play?.[`${subj}.${x}`] || 0;   // 교재 순서대로 한 단원을 3번쯤 하고 다음으로 (2주 기록 기준)
      const fresh = list.map(x => x[0]).find(x => pc(x) < 3) || list.map(x => x[0]).sort((a, b) => pc(a) - pc(b))[0];
      const unit = w || d || fresh, t = list.find(x => x[0] === unit);
      return { kind: 'play', key: `${subj}.${unit}`, title: `${PLAY_SUBJ[subj][0]} · ${t[1]}`, icon: t[2], tag: w ? 'ch' : tagNew, label: w ? '다시 해 봐요' : d ? '복습할 때가 됐어요' : '매일 ' + PLAY_SUBJ[subj][0], sub: '6문제' }; };
    slots.push(ainSlot('read', 'nw'));
    // 한글 쓰기: 모음 → 자음 (자모는 이미 배워서 빠르게 확인하고 넘어감)
    const wv = (await env.DB.prepare("SELECT COUNT(*) AS n FROM engine_sets WHERE user_id = ? AND kind = 'write' AND finished_at IS NOT NULL AND meta LIKE '%w_vowel%'").bind(u.id).first())?.n || 0;
    const wu = WRITE_UNITS[wv >= 3 ? 1 : 0];   // 자모는 이미 배움 → 모음 3세트 뒤 자음으로
    slots.push({ kind: 'write', key: wu[0], title: `한글 쓰기 · ${wu[1]}`, icon: wu[2], tag: 'nw', label: '매일 한글 쓰기', sub: '3글자 · 펜으로' });
    slots.push(ainSlot('num', 'nw'));
    // 영어는 매일 (약한 단원 → 복습할 때 → 좋아하는 단원), 이야기 듣기도 매일 (4칸)
    const ew = recOf(sum, 'en', 'weak'), ed = recOf(sum, 'en', 'due'), ef = most(plays.eng), sw = recOf(sum, 'story', 'weak');
    // 넷째 칸: 영어와 이야기 듣기를 하루씩 번갈아 (놀이는 자유 공부로)
    if (sw || kstDay().slice(-1) % 2) slots.push({ kind: 'play', key: 'story.stories', title: '이야기 듣기', icon: '📚', tag: sw ? 'ch' : 'lk', label: sw ? '다시 해 봐요' : '이야기 듣기', sub: '듣고 그림 고르기' });
    else slots.push(ew ? engSlot(ew, 'ch', '다시 해 봐요') : engSlot(ed || AIN_ENG.reduce((a, x) => ((plays.eng || {})[x] || 0) < ((plays.eng || {})[a] || 0) ? x : a), 'lk', ed ? '복습할 때가 됐어요' : '매일 영어'));
  } else {
    // v3.23.0 학사일정: 겨울방학 = 복습·약한 부분 보충, 종업식 전 10 수업일 = 학년 마무리 점검(덜 해 본 주제 고루), 학년말 방학 = 다음 학년 미리 보기
    let phase = 'term';
    try { const { ok, d } = await engineJson(env, u.id, '/api/v1/school/' + ENGINE_PROFILE[u.id] + '/today', undefined, 4000); if (ok && d.known) phase = d.phase; } catch {}
    const vac = phase === 'winter' || phase === 'summer', wrap = phase === 'term_end', pre = phase === 'year_end';
    // 0) 매일 받아쓰기 (5문장)
    slots.push({ kind: 'dict', key: null, title: '받아쓰기 · 5문장', icon: '✏️', tag: 'nw', label: vac ? '방학 받아쓰기' : '매일 받아쓰기', sub: '듣고 공책에 써요' });
    // 1) 도전: 엔진이 본 약점 → 복습할 때 → 아직 안 한 국어 주제
    // 학원 교재가 들어와 있으면 영어 칸이 매일 교재를 따라가므로, 도전 칸에는 교재를 다시 넣지 않음
    let tb = null;
    try { const { ok, d } = await engineJson(env, u.id, '/api/v1/textbook/status/' + ENGINE_PROFILE[u.id], undefined, 5000); if (ok && d.available) tb = d; } catch {}
    const ew0 = recOf(sum, 'en', 'weak'), ew = tb && ew0 === 'gk001' ? null : ew0;
    const kw = recOf(sum, 'ko', 'weak'), lw = recOf(sum, 'life', 'weak'), ww = recOf(sum, 'wise', 'weak');
    const playSlot = (subj, unit, tag, label) => { const t = PLAY_SUBJ[subj][1].find(x => x[0] === unit); return t && { kind: 'play', key: `${subj}.${unit}`, title: `${PLAY_SUBJ[subj][0]} · ${t[1]}`, icon: t[2], tag, label, sub: '6문제' }; };
    // 학년 마무리 점검: 약점보다 '오래 안 해 본 국어 주제'를 먼저 (한 해 배운 것을 고루 확인)
    const korLeast = () => [...korChoice].sort((a, b) => (plays.kor[a[0]] || 0) - (plays.kor[b[0]] || 0))[0];
    // v3.24.0 알림장 숙제·공부 주제 (최근 3일): 도전 칸을 그 주제로
    let nt = null;
    try { const { ok, d } = await engineJson(env, u.id, '/api/v1/notices/focus/' + ENGINE_PROFILE[u.id], undefined, 4000); if (ok) nt = (d.topics || [])[0] || null; } catch {}
    const ntSlot = !nt ? null : nt.kind === 'play' ? playSlot(...nt.key.split('.'), 'ch', '알림장 숙제 연습')
      : nt.kind === 'kor' && KOR_TOPICS.some(t => t[0] === nt.key) ? korSlot(nt.key, 'ch', '알림장 숙제 연습') : null;
    // v3.25.0 학교 단원표: 방학 복습 · 마무리 점검 · 다음 학년 미리 보기 · 학기 중 학교 진도 (알림장 숙제가 먼저)
    let su = null;
    try { const { ok, d } = await engineJson(env, u.id, '/api/v1/school-units/' + ENGINE_PROFILE[u.id] + '/today', undefined, 4000); if (ok && d.today) su = d.today; } catch {}
    const suLabel = su && `${su.label} · ${su.unit_no ? su.unit_no + '단원 ' : ''}${su.unit || su.title}`;
    const suSlot = !su || su.mode === 'school' || su.target.kind === 'math' ? null
      : su.target.kind === 'play' ? playSlot(...su.target.key.split('.'), 'ch', suLabel)
      : su.target.kind === 'kor' && KOR_TOPICS.some(t => t[0] === su.target.key) ? korSlot(su.target.key, 'ch', suLabel) : null;
    let ch = ntSlot ? ntSlot : suSlot ? suSlot : wrap ? korSlot(korLeast()[0], 'ch', '1학년 마무리 점검')
      : kw ? korSlot(kw, 'ch', vac ? '방학 보충 · 어려웠던 주제' : '지난번에 어려웠던 주제') : ew ? engSlot(ew, 'ch', '지난번에 어려웠던 것')
      : lw ? playSlot('life', lw, 'ch', '지난번에 어려웠던 것') : ww ? playSlot('wise', ww, 'ch', '지난번에 어려웠던 것') : null;
    if (!ch) {
      const kd = recOf(sum, 'ko', 'due');
      const fresh = korChoice.find(t => !plays.kor[t[0]]) || korChoice.sort((a, b) => (plays.kor[a[0]] || 0) - (plays.kor[b[0]] || 0))[0];
      ch = korSlot(kd || fresh[0], 'ch', kd ? '복습할 때가 됐어요' : '새 주제에 도전');
    }
    slots.push(ch);
    // 2) 새로 배우기: 최근에 덜 한 계산
    let topics = ['addition', 'subtraction'];
    try { const { d } = await engineJson(env, u.id, '/api/v1/questions/progress/' + ENGINE_PROFILE[u.id], undefined, 5000);
      if (d.topics?.multiplication?.current_level || d.topics?.multiplication?.next_start_level) topics = ['multiplication', ...topics]; } catch {}
    let topic = topics.sort((a, b) => (plays.math[a] || 0) - (plays.math[b] || 0))[0];
    // 숨은 목표가 빠듯하거나 늦으면 계산 칸을 그 주제로 고정 (아이에게는 그냥 '오늘의 계산')
    try { const { ok, d } = await engineJson(env, u.id, '/api/v1/goals/focus/' + ENGINE_PROFILE[u.id], undefined, 5000);
      if (ok && d.course_topic && topics.includes(d.course_topic)) topic = d.course_topic; } catch {}
    // 방학: 엔진이 '도움이 필요'로 본 계산 주제를 먼저 (방학 보충)
    const mw = vac ? recOf(sum, 'math', 'weak') : null;
    if (mw && topics.includes(mw)) topic = mw;
    const ntMath = nt && nt.kind === 'math' && topics.includes(nt.key);
    const suMath = !ntMath && su && su.target.kind === 'math' && topics.includes(su.target.key);
    if (ntMath) topic = nt.key; else if (suMath) topic = su.target.key;
    const mlabel = ntMath ? '알림장 숙제 연습' : suMath ? suLabel : vac ? (mw ? '방학 보충' : '방학 복습') : wrap ? '1학년 마무리 점검' : pre ? '2학년 미리 보기' : '새로 배우기';
    // v3.27.0 실력 확인(진단평가)이 필요한 날: 계산 칸 대신 (방학 시작·학년말·처음·보호자 요청)
    let dg = null;
    try { const { ok, d } = await engineJson(env, u.id, '/api/v1/diagnostic/' + ENGINE_PROFILE[u.id] + '/due', undefined, 4000); if (ok && d.due) dg = d; } catch {}
    if (dg) slots.push({ kind: 'diag', key: 'math', title: '수학 · 실력 확인', icon: '🧭', tag: 'nw', label: '실력 확인', sub: '12문제 · 천천히 해도 돼요' });
    else slots.push({ kind: 'math', key: topic, title: '수학 · ' + MATH_TOPICS[topic], icon: { addition: '+', subtraction: '−', multiplication: '×' }[topic], tag: 'nw', label: mlabel, sub: '10문제' });
    // 3) 매일 영어: 학원 교재가 들어와 있으면 교재 진도(복습 + 다음 시간 미리 보기), 아니면 복습할 단원 (도전 칸과 겹치지 않게)
    const ed = recOf(sum, 'en', 'due'), ef = most(plays.eng);
    const eu = [tb && 'gk001', ed, ef, 'colors', 'animals'].find(x => x && !(ch.kind === 'eng' && ch.key === x));
    if (eu === 'gk001') slots.push({ ...engSlot('gk001', 'lk', tb.next ? `Time ${tb.next.time} 미리 보기` : '교재 복습'), sub: `Time ${tb.completed}까지 복습 · 8문제` });
    else slots.push(engSlot(eu, 'lk', ed && eu === ed ? '복습할 때가 됐어요' : '매일 영어'));
  }
  return slots.filter(Boolean).slice(0, n).map(x => ({ ...x, done: false, stars: null }));
}
// 오늘 코스: 엔진이 켜져 있을 때 처음 열면 만들고, 그날은 그대로 유지
async function courseToday(env, u, { create = true } = {}) {
  const rules = await pointRules(env, u.id), day = kstDay();
  if (!rules.course_on || u.role !== 'child' || !ENGINE_PROFILE[u.id]) return { required: false, reason: 'off', rules };
  let row = await env.DB.prepare('SELECT * FROM course_days WHERE user_id = ? AND day = ?').bind(u.id, day).first();
  if (!row && create) {
    const st = await engineStatus(env);
    if (!st.online) return { required: false, reason: 'engine_off', rules };
    const slots = await buildCourse(env, u, Math.max(2, Math.min(4, rules.course_slots)));
    await env.DB.prepare('INSERT OR IGNORE INTO course_days (user_id, day, slots) VALUES (?, ?, ?)').bind(u.id, day, JSON.stringify(slots)).run();
    row = await env.DB.prepare('SELECT * FROM course_days WHERE user_id = ? AND day = ?').bind(u.id, day).first();
  }
  if (!row) return { required: false, reason: 'none', rules };
  const slots = JSON.parse(row.slots), done = slots.filter(x => x.done).length;
  return { required: true, day, slots, done, total: slots.length, complete: done === slots.length, bonus_granted: !!row.bonus_granted, rules };
}
// 시작 가능?: 코스가 남아 있으면 코스 칸만
async function courseGate(env, u, kind, key) {
  const c = await courseToday(env, u, { create: false });
  if (!c.required || c.complete) return null;
  return c.slots.some(x => !x.done && x.kind === kind && (kind === 'nuri' || kind === 'dict' || x.key === key)) ? null
    : json({ error: 'course_first', message: '오늘의 코스를 먼저 마쳐요', left: c.total - c.done }, 403);
}
// 세트를 마쳤을 때: 코스 칸이면 완료 표시(+도전 보너스, 다 하면 완주 보너스), 아니면 '자유 공부'
async function courseMark(env, u, kind, key, stars) {
  const c = await courseToday(env, u, { create: false });
  if (!c.required) return { inCourse: false, free: false };
  const i = c.slots.findIndex(x => !x.done && x.kind === kind && (kind === 'nuri' || kind === 'dict' || x.key === key));
  if (i < 0) return { inCourse: false, free: true, blocked: !c.complete, course: { done: c.done, total: c.total, complete: c.complete } };
  c.slots[i].done = true; c.slots[i].stars = stars;
  await env.DB.prepare('UPDATE course_days SET slots = ? WHERE user_id = ? AND day = ?').bind(JSON.stringify(c.slots), u.id, c.day).run();
  const done = c.done + 1, out = { inCourse: true, free: false, slot: i, course: { done, total: c.total, complete: done === c.total } };
  if (c.slots[i].tag === 'ch' && c.rules.challenge_x2 > 0)
    out.challenge = await grantPoints(env, u.id, `chal:${u.id}:${c.day}:${i}`, `도전 보너스 · ${c.slots[i].title}`, c.rules.challenge_x2);
  if (done === c.total) {
    const g = await env.DB.prepare('UPDATE course_days SET bonus_granted = 1 WHERE user_id = ? AND day = ? AND bonus_granted = 0').bind(u.id, c.day).run();
    if (g.meta.changes && c.rules.course_bonus_x2 > 0) out.bonus = await grantPoints(env, u.id, `course:${u.id}:${c.day}`, '오늘의 코스 완주 보너스', c.rules.course_bonus_x2);
  }
  return out;
}
const TOO_FAST = (rules, seconds, total) => !!rules.fast_block && seconds < total * 2;

// ── 엔진 맞춤 문제 (인우: 수학 단계·국어 성취기준, 아인: 누리 놀이) ─────────────
// 정답은 서버(engine_sets)에만 두고, 아이에게는 문제와 보기만 보냄
const MATH_LADDER = ['within_10', 'bridge_ten', 'tens_and_ones', 'two_digit_no_regroup', 'two_digit_regroup', 'three_digit'];
const MATH_LADDER_KO = ['10까지', '10 넘기기', '몇십·몇', '두 자리', '받아올림', '세 자리'];
const MULT_LADDER = ['times_2_5', 'times_3_6', 'times_4_8', 'times_7_9', 'times_all'];
const MULT_LADDER_KO = ['2·5단', '3·6단', '4·8단', '7·9단', '전체'];
const ladderOf = t => t === 'multiplication' ? MULT_LADDER : MATH_LADDER;
const ladderKo = t => t === 'multiplication' ? MULT_LADDER_KO : MATH_LADDER_KO;
const lvIdx = (t, lv) => ladderOf(t).indexOf(lv);
const MATH_TOPICS = { addition: '덧셈', subtraction: '뺄셈', mixed: '덧셈·뺄셈 섞어서', multiplication: '곱셈구구' };
// 국어 성취기준 → 아이 화면 이름 (choice: 고르는 문제, open: 말해 보는 문제)
const KOR_TOPICS = [
  ['[2국01-01]', '일어난 일의 순서', '👂'], ['[2국01-02]', '고운 말로 마음 전하기', '💬'], ['[2국01-03]', '말차례 지키기', '🙋'],
  ['[2국02-02]', '알맞게 띄어 읽기', '📖'], ['[2국02-03]', '중심 내용 찾기', '🔎'], ['[2국02-04]', '인물의 마음 짐작하기', '💗'],
  ['[2국03-01]', '낱말 바르게 쓰기', '✏️'], ['[2국04-01]', '한글 자모 이름', 'ㄱ'], ['[2국04-02]', '소리와 다른 글자', '🔤'],
  ['[2국04-03]', '문장 부호', '❓'], ['[2국01-04]', '내 경험 발표하기', '🎤'], ['[2국02-01]', '소리 내어 읽기', '🗣️'],
  ['[2국05-02]', '이야기 듣고 생각 말하기', '📚'], ['[2국03-02]', '생각을 문장으로', '📝'],
];
const KOR_OPEN = new Set(['[2국01-04]', '[2국02-01]', '[2국05-02]', '[2국03-02]']);   // 말로 답하는 주제
const NURI_X2 = 2;
const ENG_UNITS = [['abc1', '알파벳 A~M', '🔤'], ['abc2', '알파벳 N~Z', '🔡'], ['sound', '첫소리 찾기', '👂'], ['animals', '동물', '🐶'], ['colors', '색깔', '🎨'],
  ['numbers', '숫자 1~10', '🔢'], ['food', '과일·음식', '🍎'], ['body', '내 몸', '✋'], ['things', '내 물건', '🎒'], ['hello', '인사말', '👋'],
  ['ph_a', '짧은 a: cat · hat · bag', '🐱'], ['ph_e', '짧은 e: bed · hen · ten', '🛏️'], ['ph_i', '짧은 i: pig · six · lip', '🐷'],
  ['ph_o', '짧은 o: dog · fox · box', '🦊'], ['ph_u', '짧은 u: sun · bus · cup', '☀️'], ['ph_magic', '매직 e: cake · kite · bone', '🪄'],
  ['sight', '사이트 워드: she · my · all', '👀'],
  ['gk001', '교재 영어', '📘']];
// 아인 영어 학원 Level C 진도(단모음 → 매직 e, 사이트 워드)에 맞춘 순서 — 덜 한 단원부터
const AIN_ENG = ['ph_magic', 'sight', 'ph_e', 'ph_o', 'ph_u', 'ph_a', 'ph_i'];   // gk001: 인우 학원 교재(GK001) 진도 따라가기 — 인우만
const TEXTBOOK_KIDS = new Set(['inwoo']);   // 아인이 놀이 1개 = 1P
const LIFE_UNITS = [['clock_hour', '시계: 몇 시', '🕐'], ['clock_half', '시계: 몇 시 30분', '🕜'], ['clock_5', '시계: 5분 단위', '⏰'],
  ['money1', '돈 세기: 10원·100원', '🪙'], ['money2', '돈 세기: 500원·1000원', '💵'], ['length', '길이 비교', '📏'],
  ['pattern_shape', '규칙 찾기: 무늬', '🔁'], ['pattern_num', '규칙 찾기: 수 배열', '🔢'], ['pattern_chart', '규칙 찾기: 수 배열표', '💯']];
const WISE_UNITS = [['school', '학교', '🏫'], ['people', '사람들', '👨‍👩‍👧'], ['country', '우리나라', '🇰🇷'], ['explore', '탐험(계절·자연)', '🔍']];
// 아인 (구몬 대신 12/14부터): 한글 읽기 · 수 놀이
// 한글떼기 교재 순서: 모음 → 패밀리(가~기·나~니 …) → 낱말
const READ_UNITS = [['r_vowel', '모음 글자: 아 야 어 여 …', '🔤'], ['f1', '가~기 · 나~니 패밀리', '🔠'], ['f2', '다~디 · 라~리 패밀리', '🔠'], ['f3', '마~미 · 바~비 패밀리', '🔠'],
  ['f4', '사~시 · 아~이 패밀리', '🔠'], ['f5', '자~지 · 차~치 패밀리', '🔠'], ['f6', '카~키 · 타~티 패밀리', '🔠'], ['f7', '파~피 · 하~히 패밀리', '🔠'], ['r_word', '낱말 읽기', '📖']];
const NUM_UNITS = [['n_count', '세어 보기 (10개씩 묶어)', '🔢'], ['n_order', '수의 순서 (1~100)', '➡️'], ['n_chart', '수 배열표', '💯'], ['n_compare', '더 큰 수', '⚖️'], ['n_split', '모으기·가르기', '🍡'], ['n_add20', '20까지 덧셈: 10과 몇 · 같은 수', '➕']];
const PLAY_SUBJ = { life: ['생활 수학', LIFE_UNITS], wise: ['슬기로운 생활', WISE_UNITS], story: ['이야기 듣기', [['stories', '이야기 듣기', '📚']]],
  read: ['한글 읽기', READ_UNITS], num: ['수 놀이', NUM_UNITS] };
const AIN_PLAY = new Set(['story', 'read', 'num']);
const WRITE_UNITS = [['w_vowel', '모음 쓰기: ㅏ ㅑ ㅓ ㅕ …', '✏️'], ['w_cons', '자음 쓰기: ㄱ ㄴ ㄷ ㄹ …', '🖍️']];
function playUnits(subj, sum) {
  const s = sum?.subjects?.[subj], recs = s?.recommended_units || [];
  return PLAY_SUBJ[subj][1].map(([unit, title, icon]) => ({ unit, title, icon, rec: recs.includes(unit) ? ((s.units[unit]?.weak || 0) ? 'weak' : 'due') : null }));
}
const engineErr = e => json({ error: 'engine_off', detail: String(e?.message || e).slice(0, 120) }, 503);
async function engineJson(env, uid, path, payload, timeoutMs = 20000) {
  const r = await engineAsChild(env, uid, path, payload === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) }, { timeoutMs });
  const d = await r.json().catch(() => ({}));
  if (r.status >= 500 || r.status === 401 || r.status === 403) throw new Error('engine ' + r.status);
  return { status: r.status, ok: r.ok, d };
}
async function loadSet(env, u, id, kind) {
  const row = await env.DB.prepare('SELECT * FROM engine_sets WHERE id = ? AND user_id = ? AND kind = ?').bind(String(id || ''), u.id, kind).first();
  if (!row) return null;
  return { ...row, items: JSON.parse(row.items), meta: JSON.parse(row.meta), results: JSON.parse(row.results) };
}
const saveResults = (env, set) => env.DB.prepare('UPDATE engine_sets SET results = ? WHERE id = ?').bind(JSON.stringify(set.results), set.id);

// 기능별 기록: 처음 답만 엔진에 보냄 (실패해도 아이 화면은 그대로)
function skillRecord(env, uid, ctx, subject, unit, results) {
  const pid = ENGINE_PROFILE[uid];
  if (!pid || !engineConfigured(env) || !results.length) return;
  const p = engineJson(env, uid, '/api/v1/skills/record', { profile_id: pid, subject, unit, results: results.slice(0, 40) }, 8000).catch(() => {});
  ctx?.waitUntil ? ctx.waitUntil(p) : null;
}
// 문제마다 고민 기록 (처음 답까지 시간·시도·다시 듣기·도움) → 엔진. 실패해도 아이 화면은 그대로
function signalRecord(env, uid, ctx, kind, set, keys, sigs) {
  const pid = ENGINE_PROFILE[uid];
  if (!pid || !engineConfigured(env) || kind === 'dict') return;
  const n = v => (v !== null && v !== undefined && Number.isFinite(+v) ? Math.max(0, Math.min(3600000, Math.round(+v))) : null);
  const subject = kind === 'play' ? set.meta.subject : { math: 'math', kor: 'ko', eng: 'en' }[kind];
  const items = set.items.map((it, i) => {
    const g = sigs[i]; if (!g || typeof g !== 'object') return null;
    const skill = kind === 'math' ? `math.${it.topic || set.meta.topic}` : kind === 'kor' ? 'ko.' + set.meta.standard_key : it.skill || null;
    const label = kind === 'math' ? String(it.prompt || '').slice(0, 80) : kind === 'kor' ? String(set.meta.title || '').slice(0, 80) : (it.label || null);
    return { skill_id: skill, label, item_type: String(kind === 'math' ? (it.format || 'math') : (it.type || kind)).slice(0, 30), correct_first: set.results[keys[i]] === 1,
      ms_first: n(g.ms_first), ms_total: n(g.ms_total), tries: Math.min(20, n(g.tries) ?? 1), replays: Math.min(99, n(g.replays) ?? 0),
      teach: !!g.teach, hint: !!g.hint, away_ms: n(g.away_ms) ?? 0 };
  }).filter(Boolean).slice(0, 40);
  if (!items.length || !subject) return;
  const p = engineJson(env, uid, '/api/v1/signals/record', { profile_id: pid, subject, unit: String(set.meta.unit || set.meta.topic || set.meta.standard_key || '').slice(0, 60) || null, items }, 8000).catch(() => {});
  ctx?.waitUntil ? ctx.waitUntil(p) : null;
}
// 엔진이 본 약점·복습 추천 (꺼져 있으면 빈 값)
async function skillSummary(env, uid, asParent = false) {
  const pid = ENGINE_PROFILE[uid];
  if (!pid || !engineConfigured(env)) return null;
  try {
    if (asParent) {
      const r = await engineFetch(env, '/api/v1/skills/summary/' + pid, {}, { timeoutMs: 8000 });
      return r.ok ? await r.json() : null;
    }
    const { ok, d } = await engineJson(env, uid, '/api/v1/skills/summary/' + pid, undefined, 6000);
    return ok ? d : null;
  } catch { return null; }
}
async function engUnits(env, uid, sum) {
  const done = (await env.DB.prepare("SELECT meta FROM engine_sets WHERE user_id = ? AND kind = 'eng' AND finished_at IS NOT NULL ORDER BY created_at DESC LIMIT 100").bind(uid).all()).results
    .map(r => JSON.parse(r.meta).unit);
  const en = sum?.subjects?.en, recs = en?.recommended_units || [];
  return ENG_UNITS.filter(([unit]) => unit !== 'gk001' || TEXTBOOK_KIDS.has(uid)).map(([unit, title, icon]) => ({ unit, title, icon, done: done.filter(x => x === unit).length,
    rec: recs.includes(unit) ? ((en.units[unit]?.weak || 0) ? 'weak' : 'due') : null }));
}
async function engineStudyApi(req, env, path, u, ctx) {
  const m = req.method, pid = ENGINE_PROFILE[u.id];
  if (!pid) return json({ error: 'no_profile' }, 403);
  if (!engineConfigured(env)) return json({ error: 'engine_off' }, 503);
  ctx?.waitUntil(env.DB.prepare('DELETE FROM engine_sets WHERE created_at < unixepoch() - 14 * 86400 AND kind != ?').bind('nuri').run().catch(() => {}));

  // 내 맞춤 공부 현황 (단계 사다리, 국어 주제)
  if (path === '/api/engine/me' && m === 'GET') {
    if (u.id === 'ain') {
      const done = await env.DB.prepare('SELECT COUNT(*) AS n FROM nuri_log WHERE user_id = ? AND done_at >= ?').bind(u.id, KST_MIDNIGHT()).first();
      const sumA = await skillSummary(env, u.id);
      let speak = null;   // v3.27.0 영어 따라 말하기 (아인: 기록 없이 칭찬만)
      try { const { ok, d } = await engineJson(env, u.id, '/api/v1/speech/' + pid + '/words', undefined, 5000); if (ok) speak = { status: d.status }; } catch {}
      return json({ kind: 'nuri', today_done: done.n, nuri_x2: NURI_X2, speak, eng: await engUnits(env, u.id, sumA), story: playUnits('story', sumA), read: playUnits('read', sumA), num: playUnits('num', sumA),
        write: WRITE_UNITS.map(([unit, title, icon]) => ({ unit, title, icon })) });
    }
    let levels = {};
    try {
      const { d } = await engineJson(env, u.id, '/api/v1/questions/progress/' + pid, undefined, 8000);
      for (const t of ['addition', 'subtraction', 'multiplication']) {
        const lv = d.topics?.[t]?.current_level;
        const st = d.topics?.[t]?.next_start_level;
        if (t === 'multiplication' && !lv && !st) continue;   // 선행을 허용하지 않으면 곱셈 칸 없음
        levels[t] = { level: lv, index: lvIdx(t, lv), label_ko: d.topics?.[t]?.label_ko || null, start: lv ? null : lvIdx(t, st), ladder: ladderKo(t) };
      }
    } catch (e) { return engineErr(e); }
    const korDone = (await env.DB.prepare("SELECT meta FROM engine_sets WHERE user_id = ? AND kind = 'kor' AND finished_at IS NOT NULL ORDER BY created_at DESC LIMIT 60").bind(u.id).all()).results
      .map(r => JSON.parse(r.meta).standard_key);
    const sum = await skillSummary(env, u.id), ko = sum?.subjects?.ko, korRec = ko?.recommended_units || [];
    let retry = null, speak = null;   // v3.27.0
    try { const { ok, d } = await engineJson(env, u.id, '/api/v1/retry/' + pid, undefined, 5000); if (ok) retry = { due: (d.items || []).length, pending: d.pending }; } catch {}
    try { const { ok, d } = await engineJson(env, u.id, '/api/v1/speech/' + pid + '/words', undefined, 5000); if (ok) speak = { status: d.status }; } catch {}
    return json({ kind: 'grade', ladder: MATH_LADDER_KO, levels, topics: MATH_TOPICS,
      kor: KOR_TOPICS.map(([key, title, icon]) => ({ key, title, icon, open: KOR_OPEN.has(key), done: korDone.filter(k => k === key).length,
        rec: korRec.includes(key) ? ((ko.units[key]?.weak || 0) ? 'weak' : 'due') : null })),
      eng: await engUnits(env, u.id, sum), life: playUnits('life', sum), wise: playUnits('wise', sum),
      dict: sum?.subjects?.dict ? { weak: sum.subjects.dict.counts.needs_support, checked: sum.subjects.dict.answers } : null, retry, speak });
  }

  // ── 인우 수학 ──
  if (path === '/api/engine/math/start' && m === 'POST') {
    const b = await body(req), topic = String(b.topic || 'addition');
    if (!(topic in MATH_TOPICS)) return json({ error: 'bad_request' }, 400);
    const gate = await courseGate(env, u, 'math', topic); if (gate) return gate;
    let res;
    try { res = await engineJson(env, u.id, '/api/v1/questions/generate', { profile_id: pid, topic, count: 10, word_problems: 'mix' }); }
    catch (e) { return engineErr(e); }
    if (!res.ok) return json({ error: 'engine_refused', message: res.d?.detail?.message || null }, 422);
    const qs = (res.d.questions || []).filter(q => Array.isArray(q.choices) && q.choices.length >= 2);
    if (!qs.length) return json({ error: 'empty' }, 422);
    const id = 'm_' + randomHex(10), lv = res.d.difficulty || {};
    // 지난번 계단에서 막혔던 곳 → 새 숫자로 몸풀기 1~2문제 (점수·단계에는 안 셈)
    let warm = [];
    try { const w = await engineJson(env, u.id, '/api/v1/diagnose/warmup', { profile_id: pid, topic, count: 2 }, 5000); if (w.ok) warm = (w.d.items || []).slice(0, 2); } catch {}
    await env.DB.prepare('INSERT INTO engine_sets (id, user_id, kind, meta, items) VALUES (?, ?, ?, ?, ?)').bind(id, u.id, 'math',
      JSON.stringify({ topic, level: lv.level, label_ko: lv.label_ko, warm: warm.map(x => ({ answer: x.answer, part: x.root_part, label: x.label_ko })) }),
      JSON.stringify(qs.map(q => ({ qid: q.question_id, answer: String(q.answer), prompt: q.prompt, format: q.format, topic: q.topic })))).run();
    return json({ set: id, topic, topic_ko: MATH_TOPICS[topic], level: { level: lv.level, index: lvIdx(topic, lv.level), label_ko: lv.label_ko }, ladder: ladderKo(topic),
      worked_examples: (res.d.worked_examples || []).slice(0, 2).map(w => ({ prompt: w.prompt, answer: w.answer, steps: w.steps, representation: w.representation })),
      questions: qs.map(q => ({ id: q.question_id, prompt: q.prompt, choices: q.choices.map(String), format: q.format })),
      warmups: warm.map(x => ({ prompt: x.prompt, choices: x.choices, why: x.why_ko })) });
  }
  // 몸풀기 답 (지난번 막힌 조각) — 기능 기록만
  if (path === '/api/engine/math/warm' && m === 'POST') {
    const b = await body(req), set = await loadSet(env, u, b.set, 'math'), i = Number(b.i);
    const w = set?.meta?.warm?.[i];
    if (!set || !w) return json({ error: 'bad_request' }, 400);
    const ok = String(b.answer ?? '') === String(w.answer);
    if (!w.done) {
      w.done = 1; await env.DB.prepare('UPDATE engine_sets SET meta = ? WHERE id = ?').bind(JSON.stringify(set.meta), set.id).run();
      skillRecord(env, u.id, ctx, 'math', set.meta.topic, [{ skill_id: `math.part.${set.meta.topic}.${w.part}`, label: w.label, correct: ok }]);
    }
    return json({ is_correct: ok });
  }
  // 한 걸음씩 (계산 계단): 같은 숫자로 쪼갠 쉬운 문제 → 원래 문제. 한 세트에 한 번
  if (path === '/api/engine/math/ladder' && m === 'POST') {
    const b = await body(req), set = await loadSet(env, u, b.set, 'math');
    if (!set || set.finished_at) return json({ error: 'no_set' }, 404);
    const it = set.items.find(x => x.qid === b.id);
    if (!it || it.format === 'word_problem') return json({ error: 'bad_request' }, 400);
    if (set.meta.ladder) return json({ error: 'used' }, 409);
    let res;
    try { res = await engineJson(env, u.id, '/api/v1/diagnose/probes', { profile_id: pid, expression: it.prompt }, 6000); }
    catch (e) { return engineErr(e); }
    const d = res.d;
    if (!res.ok || !d.steps?.length) return json({ error: 'no_ladder' }, 422);
    set.meta.ladder = { qid: it.qid, expr: it.prompt, steps: d.steps.map(x => ({ part: x.part, prompt: x.prompt, answer: String(x.answer) })),
      target: { prompt: d.target.prompt, answer: String(d.target.answer) }, res: [] };
    await env.DB.prepare('UPDATE engine_sets SET meta = ? WHERE id = ?').bind(JSON.stringify(set.meta), set.id).run();
    const pub = x => ({ prompt: x.prompt, choices: x.choices, part: x.part, label: x.label_ko, a: x.a, b: x.b, kind: x.kind });
    return json({ steps: d.steps.map(pub), target: pub(d.target) });
  }
  if (path === '/api/engine/math/ladder/answer' && m === 'POST') {
    const b = await body(req), set = await loadSet(env, u, b.set, 'math'), i = Number(b.i);
    const L = set?.meta?.ladder;
    if (!set || !L || !Number.isInteger(i) || i < 0 || i > L.steps.length) return json({ error: 'bad_request' }, 400);
    const st = i === L.steps.length ? L.target : L.steps[i], ok = String(b.answer ?? '') === st.answer;
    if (L.res[i] === undefined || L.res[i] === null) L.res[i] = ok ? 1 : 0;
    const done = ok && i === L.steps.length;
    if (done && !L.sent) {
      L.sent = 1;
      const p = engineJson(env, u.id, '/api/v1/diagnose/record', { profile_id: pid, expression: L.expr, target_correct: L.res[i] === 1,
        steps: L.steps.map((x, k) => ({ part: x.part, prompt: x.prompt, correct_first: L.res[k] === 1 })) }, 8000).catch(() => {});
      ctx?.waitUntil ? ctx.waitUntil(p) : null;
    }
    await env.DB.prepare('UPDATE engine_sets SET meta = ? WHERE id = ?').bind(JSON.stringify(set.meta), set.id).run();
    return json({ is_correct: ok, done, ...(done ? { answer: st.answer } : {}) });
  }
  if (path === '/api/engine/math/answer' && m === 'POST') {
    const b = await body(req), set = await loadSet(env, u, b.set, 'math');
    if (!set || set.finished_at) return json({ error: 'no_set' }, 404);
    const it = set.items.find(x => x.qid === b.id), ans = String(b.answer ?? '');
    if (!it) return json({ error: 'bad_request' }, 400);
    if (set.results[it.qid] !== undefined) {   // 두 번째부터: 엔진에 '다시 풀기'로 기록만 (단계에는 안 셈)
      ctx?.waitUntil(engineJson(env, u.id, `/api/v1/questions/${encodeURIComponent(it.qid)}/answer`, { profile_id: pid, answer: ans, hint_used: true }).catch(() => {}));
      return json({ is_correct: ans === it.answer, first: false });
    }
    let res;
    try { res = await engineJson(env, u.id, `/api/v1/questions/${encodeURIComponent(it.qid)}/answer`, { profile_id: pid, answer: ans, hint_used: !!b.hint_used }); }
    catch (e) { return engineErr(e); }
    if (!res.ok) return json({ error: 'engine_refused' }, 422);
    const d = res.d;
    set.results[it.qid] = d.is_correct ? 1 : 0;
    await saveResults(env, set).run();
    // 원리를 모를 때 나오는 틀린 모양이면 바로 '한 걸음씩' (실수로 보이는 ±1·±10은 다시 고르기만)
    const MISCON = new Set(['subtracted_smaller_from_larger_digit', 'operation_confusion']);
    return json({ is_correct: !!d.is_correct, first: true, hint_ko: d.hint_ko || null, strategy_hint: d.strategy_hint || null,
      pattern: d.error_pattern || null, ladder_now: !d.is_correct && MISCON.has(d.error_pattern),
      level: d.level ? { decision: d.level.decision, before: lvIdx(it.topic, d.level.before), after: lvIdx(it.topic, d.level.after), label_ko: d.level.label_ko } : null });
  }

  // ── 인우 국어 (성취기준 문항, 승인 없이 바로 제공) ──
  if (path === '/api/engine/kor/start' && m === 'POST') {
    const b = await body(req), t = KOR_TOPICS.find(x => x[0] === b.key);
    if (!t) return json({ error: 'bad_request' }, 400);
    const gate = await courseGate(env, u, 'kor', t[0]); if (gate) return gate;
    let res;
    try { res = await engineJson(env, u.id, '/api/v1/curriculum/content/generate', { profile_id: pid, standard_key: t[0], count: 5 }); }
    catch (e) { return engineErr(e); }
    if (!res.ok) return json({ error: 'engine_refused', message: res.d?.detail?.message || null }, 422);
    const items = (res.d.items || []).map(x => x.content).filter(c => c && c.prompt);
    if (!items.length) return json({ error: 'empty' }, 422);
    // 그림 창고: 지문마다 장면 그림을 찾고, 없으면 출제위원 요청함에 올림 (실패해도 문제는 그대로 냄)
    const imgs = await libraryNeeds(env, items.map(c => c.passage ? {
      label: `${c.title}: ${c.passage.slice(0, 24)}…`, kind: 'scene',
      passage: c.passage, brief: [c.illustration_brief, '지문: ' + c.passage].filter(Boolean).join(' / ').slice(0, 600),
      avoid: c.expected_answer ? String(c.expected_answer).slice(0, 200) : null, context: `국어 · ${t[1]}`,
      preview: { subject: '국어', title: t[1], passage: c.passage, prompt: c.prompt, choices: (c.choices || []).map(String), answer: c.expected_answer ?? null } } : null));
    const id = 'k_' + randomHex(10);
    await env.DB.prepare('INSERT INTO engine_sets (id, user_id, kind, meta, items) VALUES (?, ?, ?, ?, ?)').bind(id, u.id, 'kor',
      JSON.stringify({ standard_key: t[0], title: t[1] }),
      JSON.stringify(items.map(c => ({ answer: c.expected_answer ?? null, open: !(c.choices || []).length, prompt: c.prompt })))).run();
    return json({ set: id, key: t[0], title: t[1], items: items.map((c, i) => ({
      title: c.title, passage: c.passage || '', prompt: c.prompt, follow_up: c.follow_up || null, choices: (c.choices || []).map(String), image: imgs[i] || null,
      open: !(c.choices || []).length, tips: (c.choices || []).length ? [] : (c.rubric || []).slice(0, 3), explanation: c.explanation || null })) });
  }
  if (path === '/api/engine/kor/answer' && m === 'POST') {
    const b = await body(req), set = await loadSet(env, u, b.set, 'kor'), i = Number(b.idx);
    if (!set || set.finished_at) return json({ error: 'no_set' }, 404);
    const it = set.items[i];
    if (!it) return json({ error: 'bad_request' }, 400);
    const ok = it.open ? true : String(b.answer ?? '') === String(it.answer);   // 말해 보기 문항은 "말했어요"로 완료
    if (set.results[i] === undefined) {
      set.results[i] = ok ? 1 : 0; await saveResults(env, set).run();
      if (!it.open) skillRecord(env, u.id, ctx, 'ko', set.meta.standard_key, [{ skill_id: 'ko.' + set.meta.standard_key, label: set.meta.title, correct: ok,
        chosen: String(b.answer ?? '').slice(0, 60), answer: String(it.answer ?? '').slice(0, 60) }]);
    }
    return json({ is_correct: ok, first: set.results[i] !== undefined });
  }

  // ── v3.27.0 실력 확인 (적응형: 한 문제씩 엔진이 다음 문제를 고름 · 정답은 엔진에만) ──
  if (path === '/api/engine/diag/start' && m === 'POST') {
    const gate = await courseGate(env, u, 'diag', 'math'); if (gate) return gate;
    let res;
    try { res = await engineJson(env, u.id, '/api/v1/diagnostic/' + pid + '/start', {}); } catch (e) { return engineErr(e); }
    if (!res.ok) return json({ error: 'engine_refused' }, 422);
    const id = 'g_' + randomHex(10);
    await env.DB.prepare('INSERT INTO engine_sets (id, user_id, kind, meta, items) VALUES (?, ?, ?, ?, ?)').bind(id, u.id, 'diag',
      JSON.stringify({ session: res.d.session, total: res.d.total }), JSON.stringify([{ prompt: res.d.item.prompt }])).run();
    return json({ set: id, total: res.d.total, item: res.d.item });
  }
  if (path === '/api/engine/diag/answer' && m === 'POST') {
    const b = await body(req), set = await loadSet(env, u, b.set, 'diag'), i = Number(b.idx);
    if (!set || set.finished_at) return json({ error: 'no_set' }, 404);
    if (i !== set.items.length - 1 || set.results[i] !== undefined) return json({ error: 'bad_request' }, 400);
    let res;
    try { res = await engineJson(env, u.id, '/api/v1/diagnostic/' + pid + '/answer', { session: set.meta.session, answer: String(b.answer ?? '') }); } catch (e) { return engineErr(e); }
    if (!res.ok) return json({ error: 'engine_refused' }, 422);
    set.results[i] = res.d.is_correct ? 1 : 0;
    if (res.d.item) set.items.push({ prompt: res.d.item.prompt });
    await env.DB.batch([saveResults(env, set), env.DB.prepare('UPDATE engine_sets SET items = ? WHERE id = ?').bind(JSON.stringify(set.items), set.id)]);
    return json({ is_correct: !!res.d.is_correct, first: true, done: !!res.d.done, item: res.d.item || null });
  }
  // ── v3.27.0 다시 도전 (틀렸던 계산의 쌍둥이 문제) ──
  if (path === '/api/engine/retry/start' && m === 'POST') {
    let res;
    try { res = await engineJson(env, u.id, '/api/v1/retry/' + pid, undefined, 8000); } catch (e) { return engineErr(e); }
    const items = res.ok ? res.d.items || [] : [];
    if (!items.length) return json({ error: 'empty', message: '지금은 다시 도전할 문제가 없어요' }, 422);
    const id = 'r_' + randomHex(10);
    await env.DB.prepare('INSERT INTO engine_sets (id, user_id, kind, meta, items) VALUES (?, ?, ?, ?, ?)').bind(id, u.id, 'retry', '{}',
      JSON.stringify(items.map(x => ({ rid: x.rid, prompt: x.prompt, answer: null })))).run();
    return json({ set: id, items: items.map(x => ({ prompt: x.prompt, choices: x.choices })) });
  }
  if (path === '/api/engine/retry/answer' && m === 'POST') {
    const b = await body(req), set = await loadSet(env, u, b.set, 'retry'), i = Number(b.idx), it = set?.items?.[i];
    if (!set || set.finished_at) return json({ error: 'no_set' }, 404);
    if (!it) return json({ error: 'bad_request' }, 400);
    const ans = String(b.answer ?? '');
    if (set.results[i] !== undefined) return json({ is_correct: ans === it.answer, first: false });   // 두 번째부터는 연습
    let res;
    try { res = await engineJson(env, u.id, '/api/v1/retry/' + pid + '/answer', { rid: it.rid, answer: ans }); } catch (e) { return engineErr(e); }
    if (!res.ok) return json({ error: 'engine_refused' }, 422);
    set.results[i] = res.d.is_correct ? 1 : 0; it.answer = res.d.answer;
    await env.DB.batch([saveResults(env, set), env.DB.prepare('UPDATE engine_sets SET items = ? WHERE id = ?').bind(JSON.stringify(set.items), set.id)]);
    return json({ is_correct: !!res.d.is_correct, first: true });
  }
  // ── v3.27.0 영어 말하기 (목소리는 집 컴퓨터에서 확인만 하고 저장하지 않음) ──
  if (path === '/api/engine/speak/start' && m === 'POST') {
    let res;
    try { res = await engineJson(env, u.id, '/api/v1/speech/' + pid + '/words', undefined, 8000); } catch (e) { return engineErr(e); }
    if (!res.ok) return json({ error: 'engine_refused' }, 422);
    if (!['ready', 'not_loaded'].includes(res.d.status)) return json({ error: 'not_ready', message: '말하기 확인을 집 컴퓨터에서 준비하고 있어요. 조금 뒤에 다시 해 봐요' }, 422);
    const id = 's_' + randomHex(10), words = res.d.words || [];
    await env.DB.prepare('INSERT INTO engine_sets (id, user_id, kind, meta, items) VALUES (?, ?, ?, ?, ?)').bind(id, u.id, 'speak', JSON.stringify({ tries: {} }),
      JSON.stringify(words.map(w => ({ prompt: w.word, answer: w.word })))).run();
    return json({ set: id, words });
  }
  if (path === '/api/engine/speak/check' && m === 'POST') {
    const b = await body(req), set = await loadSet(env, u, b.set, 'speak'), i = Number(b.idx), it = set?.items?.[i];
    if (!set || set.finished_at) return json({ error: 'no_set' }, 404);
    if (!it || typeof b.audio !== 'string' || b.audio.length > 2_000_000) return json({ error: 'bad_request' }, 400);
    const kidMode = u.id === 'ain';   // 아인: 기록 없이 칭찬만
    let res;
    try { res = await engineJson(env, u.id, '/api/v1/speech/' + pid + '/check', { word: it.prompt, audio_b64: b.audio, mime: String(b.mime || 'audio/webm').slice(0, 40), record: !kidMode }, 30000); }
    catch (e) { return engineErr(e); }
    if (!res.ok) return json({ error: res.status === 409 ? 'not_ready' : 'engine_refused', message: '소리를 확인하지 못했어요. 한 번 더 말해 볼까요?' }, 422);
    const tries = (set.meta.tries[i] = (set.meta.tries[i] || 0) + 1);
    // 인우: 맞게 들리면 맞음, 3번 해도 안 들리면 다음 낱말 · 아인: 말해 본 것 자체를 칭찬 (2번이면 다음, 늘 '했어요')
    if (set.results[i] === undefined && kidMode && (res.d.ok || tries >= 2)) set.results[i] = 1;
    else if (set.results[i] === undefined && (res.d.ok || tries >= 3)) set.results[i] = res.d.ok ? 1 : 0;
    await env.DB.batch([saveResults(env, set), env.DB.prepare('UPDATE engine_sets SET meta = ? WHERE id = ?').bind(JSON.stringify(set.meta), set.id)]);
    return json({ ok: !!res.d.ok, heard: res.d.heard || '', tries, done: set.results[i] !== undefined });
  }

  // ── 세트 마치기 (수학·국어 공통: 기록, 도장, 포인트) ──
  if (path === '/api/engine/finish' && m === 'POST') {
    const b = await body(req), pre = String(b.set || '').slice(0, 2), kind = { k_: 'kor', e_: 'eng', d_: 'dict', p_: 'play', w_: 'write', g_: 'diag', r_: 'retry', s_: 'speak' }[pre] || 'math';
    const set = await loadSet(env, u, b.set, kind);
    if (!set) return json({ error: 'no_set' }, 404);
    const keys = kind === 'math' ? set.items.map(x => x.qid) : set.items.map((_, i) => String(i));   // 국어·영어·받아쓰기·놀이는 순서 번호
    if (keys.some(k => set.results[k] === undefined)) return json({ error: 'not_done' }, 400);
    // 받아쓰기는 어절 단위로 셈 (문장 통째로 맞히기는 어려우니까)
    const total = kind === 'dict' ? keys.reduce((a, k) => a + set.results[k].n, 0) : set.items.length;
    if (kind === 'diag' && set.items.length < (set.meta.total || 12)) return json({ error: 'not_done' }, 400);
    const correct = kind === 'dict' ? keys.reduce((a, k) => a + set.results[k].c, 0) : keys.filter(k => set.results[k] === 1).length;
    // 실력 확인은 일부러 어려운 문제까지 내므로 끝까지 하면 별 3개 (맞힌 수로 별을 매기지 않음)
    const stars = kind === 'diag' ? 3 : starsFor(correct, total);
    const seconds = Math.max(0, Math.min(3600, Math.round(Number(b.seconds) || 0)));
    const book = kind === 'play' ? 'e-' + set.meta.subject : { math: 'e-math', kor: 'e-kor', eng: 'e-eng', dict: 'e-dict', write: 'e-write', diag: 'e-diag', retry: 'e-retry', speak: 'e-speak' }[kind];
    const title = kind === 'math' ? `맞춤 수학 · ${MATH_TOPICS[set.meta.topic]}` : kind === 'kor' ? `맞춤 국어 · ${set.meta.title}` : kind === 'dict' ? `받아쓰기 · ${set.meta.title}`
      : kind === 'play' ? `${PLAY_SUBJ[set.meta.subject][0]} · ${set.meta.title}` : kind === 'write' ? `한글 쓰기 · ${set.meta.title}`
      : kind === 'diag' ? '수학 · 실력 확인' : kind === 'retry' ? '수학 · 다시 도전' : kind === 'speak' ? '영어 · 소리 내어 말하기' : `영어 놀이 · ${set.meta.title}`;
    const first = !set.finished_at;
    if (first) {
      const wrong = JSON.stringify(kind === 'dict' ? set.items.filter((x, i) => set.results[keys[i]].c < set.results[keys[i]].n).map(x => x.text)
        : set.items.filter((x, i) => set.results[keys[i]] !== 1).map(x => x.prompt + (x.answer ? ' → ' + x.answer : '')).slice(0, 30)).slice(0, 4000);
      await env.DB.batch([
        env.DB.prepare('UPDATE engine_sets SET finished_at = unixepoch() WHERE id = ?').bind(set.id),
        env.DB.prepare('INSERT INTO attempts (user_id, book, unit, correct, total, seconds, wrong) VALUES (?,?,?,?,?,?,?)').bind(u.id, book, 0, correct, total, seconds, wrong),
        env.DB.prepare(`INSERT INTO study_days (user_id, day, seconds) VALUES (?,?,?) ON CONFLICT(user_id, day) DO UPDATE SET seconds = seconds + excluded.seconds`).bind(u.id, kstDay(), seconds),
      ]);
    }
    if (first && Array.isArray(b.signals)) signalRecord(env, u.id, ctx, kind, set, keys, b.signals);
    const key = kind === 'math' ? set.meta.topic : kind === 'kor' ? set.meta.standard_key : kind === 'dict' ? 'dict' : kind === 'play' ? `${set.meta.subject}.${set.meta.unit}`
      : kind === 'diag' ? 'math' : kind === 'retry' ? 'retry' : kind === 'speak' ? 'speak' : set.meta.unit;
    const rules0 = await pointRules(env, u.id), fast = TOO_FAST(rules0, Math.floor(Date.now() / 1000) - set.created_at, total);
    const cm = first && !fast ? await courseMark(env, u, kind, key, stars) : { inCourse: false, free: false };
    // 같은 주제는 하루 한 번만 포인트 · 너무 빨리 끝내면 포인트 없음 · 코스 밖은 자유 공부 상한
    const g = fast ? { gained_x2: 0, why: 'fast' } : cm.blocked ? { gained_x2: 0, why: 'course_first' }
      : cm.inCourse && !rules0.course_unit ? { gained_x2: 0, why: cm.course.complete ? 'course_done' : 'course_total' }   // 코스는 다 마친 뒤 보너스로 한 번에
      : stars >= 1 ? await grantPoints(env, u.id, `study:${u.id}:${kind}:${key}:${kstDay()}`, `${title} 완료`, null, cm.free) : { gained_x2: 0, why: 'stars' };
    const [sum, rules] = await Promise.all([pointSummary(env, u.id), pointRules(env, u.id)]);
    return json({ ok: true, stars, correct, total, title, fast, course: cm.course || null, course_bonus: cm.bonus || null, challenge: cm.challenge || null,
      points: { ...g, ...sum, daily_cap_x2: rules.daily_cap_x2 } });
  }

  // ── 아인 한글 쓰기 (펜으로 쓰고 아이패드에서 바로 판단, 엔진은 기록·보관함) ──
  if (path === '/api/engine/write/start' && m === 'POST') {
    const b = await body(req), unit = String(b.unit || '');
    if (u.id !== 'ain' || !WRITE_UNITS.some(x => x[0] === unit)) return json({ error: 'bad_request' }, 400);
    const gate = await courseGate(env, u, 'write', unit); if (gate) return gate;
    let res;
    try { res = await engineJson(env, u.id, '/api/v1/write/generate', { profile_id: pid, unit, count: 3 }); }
    catch (e) { return engineErr(e); }
    if (!res.ok || !res.d.items?.length) return json({ error: 'engine_refused' }, 422);
    const id = 'w_' + randomHex(10);
    await env.DB.prepare('INSERT INTO engine_sets (id, user_id, kind, meta, items) VALUES (?, ?, ?, ?, ?)').bind(id, u.id, 'write',
      JSON.stringify({ unit, title: res.d.title }), JSON.stringify(res.d.items.map(x => ({ prompt: x.char, answer: x.char })))).run();
    return json({ set: id, unit, title: res.d.title, icon: res.d.icon, items: res.d.items });
  }
  if (path === '/api/engine/write/result' && m === 'POST') {
    const b = await body(req), set = await loadSet(env, u, b.set, 'write'), i = Number(b.i);
    if (!set || set.finished_at || !set.items[i]) return json({ error: 'no_set' }, 404);
    const stage = String(b.stage || ''), errors = (Array.isArray(b.errors) ? b.errors : []).map(String).slice(0, 6);
    const strokes = (Array.isArray(b.strokes) ? b.strokes : []).slice(0, 12).map(st => (Array.isArray(st) ? st : []).slice(0, 60).map(p => [Number(p[0]) || 0, Number(p[1]) || 0]));
    ctx?.waitUntil(engineJson(env, u.id, '/api/v1/write/record', { profile_id: pid, unit: set.meta.unit, ch: set.items[i].answer, stage, ok: !!b.ok,
      errors, peek: !!b.peek, first: !!b.first, strokes }, 8000).catch(() => {}));
    if (b.done && set.results[i] === undefined) { set.results[i] = b.ok && !b.helped ? 1 : 0; await saveResults(env, set).run(); }
    return json({ ok: true });
  }

  // ── 영어 놀이 (두 아이 모두, 정식 교과 전 듣기·그림 놀이) ──
  if (path === '/api/engine/eng/start' && m === 'POST') {
    const b = await body(req), unit = String(b.unit || '');
    if (!ENG_UNITS.some(x => x[0] === unit) || (unit === 'gk001' && !TEXTBOOK_KIDS.has(u.id))) return json({ error: 'bad_request' }, 400);
    const gate = await courseGate(env, u, 'eng', unit); if (gate) return gate;
    let res;
    try { res = await engineJson(env, u.id, '/api/v1/english/generate', { profile_id: pid, unit, count: 8 }); }
    catch (e) { return engineErr(e); }
    if (!res.ok) return json({ error: 'engine_refused' }, 422);
    const items = res.d.items || [];
    if (!items.length) return json({ error: 'empty' }, 422);
    const id = 'e_' + randomHex(10);
    await env.DB.prepare('INSERT INTO engine_sets (id, user_id, kind, meta, items) VALUES (?, ?, ?, ?, ?)').bind(id, u.id, 'eng',
      JSON.stringify({ unit, title: res.d.title }),
      JSON.stringify(items.map(x => ({ answer: x.answer, prompt: x.prompt_ko, meaning: x.meaning_ko || null, after: x.after_speak || null, type: x.type,
        skill: x.skill_id || null, label: x.skill_label || null, unit: x.unit || unit })))).run();
    return json({ set: id, unit, title: res.d.title, icon: res.d.icon, stage: res.d.stage,
      items: items.map(x => ({ type: x.type, prompt: x.prompt_ko, show: x.show, speak: x.speak, choices: x.choices, choice_lang: x.choice_lang, review: !!x.review, preview: !!x.preview,
        support: x.support || 0, teach: x.teach || null, hint: x.hint_ko || null, prereq: x.prereq_of || null })) });
  }
  if (path === '/api/engine/eng/answer' && m === 'POST') {
    const b = await body(req), set = await loadSet(env, u, b.set, 'eng'), i = Number(b.idx);
    if (!set || set.finished_at) return json({ error: 'no_set' }, 404);
    const it = set.items[i];
    if (!it) return json({ error: 'bad_request' }, 400);
    const ok = String(b.answer ?? '') === String(it.answer);
    if (set.results[i] === undefined) {
      set.results[i] = ok ? 1 : 0; await saveResults(env, set).run();
      if (it.skill) skillRecord(env, u.id, ctx, 'en', it.unit || set.meta.unit, [{ skill_id: it.skill, label: it.label, correct: ok,
        chosen: String(b.answer ?? '').slice(0, 60), answer: String(it.answer).slice(0, 60) }]);
    }
    // 낱말 카드 놓기: 틀려도 앞에서부터 맞게 놓은 장수만 알려 줌 → 그만큼은 남기고 나머지만 다시 (전부 지워지지 않게)
    let keep;
    if (!ok && it.type === 'order') { const a = String(it.answer).split(' '), g = String(b.answer ?? '').split(' '); keep = 0; while (keep < a.length && a[keep] === g[keep]) keep++; }
    return json({ is_correct: ok, ...(ok ? { meaning: it.meaning, after: it.after } : {}), ...(keep !== undefined ? { keep } : {}) });   // 뜻은 맞힌 뒤에만 (정답이 드러나지 않게)
  }

  // ── 받아쓰기 (인우): 듣고 공책에 쓰기 → 어절마다 체크 ──
  if (path === '/api/engine/dict/start' && m === 'POST') {
    const gate = await courseGate(env, u, 'dict', null); if (gate) return gate;
    let res;
    try { res = await engineJson(env, u.id, '/api/v1/dictation/generate', { profile_id: pid, count: 5 }); }
    catch (e) { return engineErr(e); }
    if (!res.ok) return json({ error: 'engine_refused' }, 422);
    const d = res.d, id = 'd_' + randomHex(10);
    await env.DB.prepare('INSERT INTO engine_sets (id, user_id, kind, meta, items) VALUES (?, ?, ?, ?, ?)').bind(id, u.id, 'dict',
      JSON.stringify({ level: d.level, title: `${d.level}급 · ${d.level_title}`, source: d.source }),
      JSON.stringify(d.items.map(x => ({ text: x.text, n: x.words.length })))).run();
    return json({ set: id, level: d.level, level_title: d.level_title, source: d.source, rules: d.rules,
      items: d.items.map(x => ({ text: x.text, words: x.words, review: !!x.review, slow: x.speak_slow })) });
  }
  if (path === '/api/engine/dict/mark' && m === 'POST') {
    const b = await body(req), set = await loadSet(env, u, b.set, 'dict'), i = Number(b.idx);
    if (!set || set.finished_at) return json({ error: 'no_set' }, 404);
    const it = set.items[i], marks = Array.isArray(b.marks) ? b.marks.map(Boolean) : [];
    if (!it || marks.length !== it.n) return json({ error: 'bad_request' }, 400);
    if (set.results[i] !== undefined) return json({ error: 'already' }, 409);
    let res;
    try { res = await engineJson(env, u.id, '/api/v1/dictation/mark', { profile_id: pid, level: set.meta.level, sentence: it.text, marks }); }
    catch (e) { return engineErr(e); }
    if (!res.ok) return json({ error: 'engine_refused' }, 422);
    set.results[i] = { c: marks.filter(Boolean).length, n: marks.length };
    await saveResults(env, set).run();
    return json(res.d);
  }

  // ── 생활 수학·슬기로운 생활(인우), 이야기 듣기(아인) ──
  if (path === '/api/engine/play/start' && m === 'POST') {
    const b = await body(req), subj = String(b.subject || ''), unit = String(b.unit || (subj === 'story' ? 'stories' : ''));
    if (!PLAY_SUBJ[subj] || !PLAY_SUBJ[subj][1].some(x => x[0] === unit) || AIN_PLAY.has(subj) !== (u.id === 'ain')) return json({ error: 'bad_request' }, 400);
    const gate = await courseGate(env, u, 'play', `${subj}.${unit}`); if (gate) return gate;
    let res;
    try { res = await engineJson(env, u.id, '/api/v1/play/generate', { profile_id: pid, subject: subj, unit, count: subj === 'story' ? 4 : subj === 'read' || subj === 'num' ? 6 : 6 }); }
    catch (e) { return engineErr(e); }
    if (!res.ok) return json({ error: 'engine_refused' }, 422);
    const items = res.d.items || [];
    if (!items.length) return json({ error: 'empty' }, 422);
    const id = 'p_' + randomHex(10);
    await env.DB.prepare('INSERT INTO engine_sets (id, user_id, kind, meta, items) VALUES (?, ?, ?, ?, ?)').bind(id, u.id, 'play',
      JSON.stringify({ subject: subj, unit, title: res.d.title }),
      JSON.stringify(items.map(x => ({ answer: x.answer, prompt: x.prompt_ko, explain: x.explain_ko || null, skill: x.skill_id, label: x.skill_label })))).run();
    return json({ set: id, subject: subj, unit, title: res.d.title, icon: res.d.icon,
      items: items.map(x => ({ type: x.type, prompt: x.prompt_ko, visual: x.visual, choices: x.choices, speak: x.speak, support: x.support || 0, teach: x.teach || null, no_choice_tts: !!x.no_choice_tts })) });
  }
  if (path === '/api/engine/play/answer' && m === 'POST') {
    const b = await body(req), set = await loadSet(env, u, b.set, 'play'), i = Number(b.idx);
    if (!set || set.finished_at) return json({ error: 'no_set' }, 404);
    const it = set.items[i];
    if (!it) return json({ error: 'bad_request' }, 400);
    const ok = String(b.answer ?? '') === String(it.answer);
    if (set.results[i] === undefined) {
      set.results[i] = ok ? 1 : 0; await saveResults(env, set).run();
      skillRecord(env, u.id, ctx, set.meta.subject, set.meta.unit, [{ skill_id: it.skill, label: it.label, correct: ok, chosen: String(b.answer ?? '').slice(0, 60), answer: String(it.answer).slice(0, 60) }]);
    }
    return json({ is_correct: ok, ...(ok ? { explain: it.explain } : {}) });
  }

  // ── 아인 놀이 ──
  if (path === '/api/engine/nuri/start' && m === 'POST') {
    const b = await body(req);
    const gate = await courseGate(env, u, 'nuri', null); if (gate) return gate;
    let res;
    try { res = await engineJson(env, u.id, '/api/v1/activities/nuri/generate', { profile_id: pid, count: 3, ...(b.domain ? { domain: String(b.domain) } : {}) }); }
    catch (e) { return engineErr(e); }
    if (!res.ok) return json({ error: 'engine_refused' }, 422);
    const acts = (res.d.activities || []).filter(a => a.title && (a.steps || []).length);
    if (!acts.length) return json({ error: 'empty' }, 422);
    const id = 'n_' + randomHex(10);
    await env.DB.prepare('INSERT INTO engine_sets (id, user_id, kind, meta, items) VALUES (?, ?, ?, ?, ?)').bind(id, u.id, 'nuri', '{}',
      JSON.stringify(acts.map(a => ({ title: a.title, domain: a.domain || null, domain_ko: a.domain_ko || null, indicators: a.observation_indicators || [] })))).run();
    return json({ set: id, nuri_x2: NURI_X2, activities: acts.map(a => ({ title: a.title, domain_ko: a.domain_ko || '', materials: a.materials || [], steps: a.child_steps || a.steps })) });
  }
  if (path === '/api/engine/nuri/done' && m === 'POST') {
    const b = await body(req), set = await loadSet(env, u, b.set, 'nuri'), i = Number(b.idx);
    if (!set || !set.items[i]) return json({ error: 'no_set' }, 404);
    const a = set.items[i], seconds = Math.max(0, Math.min(3600, Math.round(Number(b.seconds) || 0)));
    const ins = await env.DB.prepare('INSERT OR IGNORE INTO nuri_log (user_id, set_id, idx, title, domain_ko, indicators) VALUES (?,?,?,?,?,?)')
      .bind(u.id, set.id, i, a.title, a.domain_ko, JSON.stringify(a.indicators)).run();
    if (ins.meta.changes && a.domain) skillRecord(env, u.id, ctx, 'nuri', null, [{ skill_id: 'nuri.' + a.domain, label: a.domain_ko || a.domain, correct: true, answer: a.title.slice(0, 60) }]);
    if (ins.meta.changes) await env.DB.prepare(`INSERT INTO study_days (user_id, day, seconds) VALUES (?,?,?) ON CONFLICT(user_id, day) DO UPDATE SET seconds = seconds + excluded.seconds`).bind(u.id, kstDay(), seconds).run();
    const rules0 = await pointRules(env, u.id), fast = !!rules0.fast_block && seconds < 15;   // 놀이는 15초도 안 돼 끝내면 포인트 없음
    const cm = ins.meta.changes && !fast ? await courseMark(env, u, 'nuri', null, null) : { inCourse: false, free: false };
    const g = fast ? { gained_x2: 0, why: 'fast' } : cm.blocked ? { gained_x2: 0, why: 'course_first' }
      : await grantPoints(env, u.id, `nuri:${u.id}:${set.id}:${i}`, `놀이 완료 · ${a.title}`, rules0.unit_x10 != null ? null : NURI_X2, cm.free);   // 아이별 기준이 있으면 놀이도 그 기준으로
    const [sum, rules] = await Promise.all([pointSummary(env, u.id), pointRules(env, u.id)]);
    return json({ ok: true, fast, course: cm.course || null, course_bonus: cm.bonus || null, challenge: cm.challenge || null,
      points: { ...g, ...sum, daily_cap_x2: rules.daily_cap_x2 } });
  }
  return null;
}

async function api(req, env, path, ctx) {
  const m = req.method;

  if (path === '/api/users' && m === 'GET') {
    const { results } = await env.DB.prepare('SELECT id, name, nickname, role FROM users ORDER BY rowid').all();
    return json({ users: results });
  }

  if (path === '/api/login' && m === 'POST') {
    const { user: id, pin } = await body(req);
    if (!isPin(pin)) return json({ error: 'bad_request' }, 400);
    const user = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(id || '').first();
    if (!user) return json({ error: 'no_user' }, 404);
    const r = await checkPin(env, user, pin);
    if (!r.ok) return json(r, r.status);
    const token = randomHex(32);
    await env.DB.batch([
      env.DB.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(now()),
      env.DB.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)').bind(token, user.id, now() + (user.role === 'parent' ? PARENT_IDLE_SEC : SESSION_DAYS * 86400)),
    ]);
    return json({ token, user: { id: user.id, name: user.name, nickname: user.nickname, role: user.role } });
  }

  if (path === '/api/me' && m === 'GET') {
    const u = await sessionUser(req, env);
    if (!u) return json({ error: 'unauthorized' }, 401);
    return json({ user: { id: u.id, name: u.name, nickname: u.nickname, role: u.role } });
  }

  if (path === '/api/logout' && m === 'POST') {
    const u = await sessionUser(req, env);
    if (u) await env.DB.prepare('DELETE FROM sessions WHERE token = ?').bind(u.token).run();
    return json({ ok: true });
  }

  if (path === '/api/pin' && m === 'POST') {
    const u = await sessionUser(req, env);
    if (!u) return json({ error: 'unauthorized' }, 401);
    const { current, next } = await body(req);
    if (!isPin(current) || !isPin(next)) return json({ error: 'bad_request' }, 400);
    const user = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(u.id).first();
    const r = await checkPin(env, user, current);
    if (!r.ok) return json(r, r.status);
    const salt = randomHex(16);
    await env.DB.batch([
      env.DB.prepare('UPDATE users SET pin_salt = ?, pin_hash = ?, updated_at = ? WHERE id = ?')
        .bind(salt, await sha256(salt + next), now(), u.id),
      // 다른 기기의 로그인은 끊고 지금 기기만 유지
      env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND token != ?').bind(u.id, u.token),
    ]);
    return json({ ok: true });
  }

  if (path === '/api/tts' && m === 'POST') {
    const u = await sessionUser(req, env);
    if (!u) return json({ error: 'unauthorized' }, 401);
    if (u.role === 'parent') return json({ error: 'child_only' }, 403);
    return ttsForChild(req, env, ctx, u);
  }

  if (path.startsWith('/api/img/') && m === 'GET') {   // <img>는 로그인 헤더를 못 보내므로: 승인된 그림은 누구나, 승인 전 그림은 보호자만
    const u = (await sessionUser(req, env)) || { role: 'guest' };
    return imageFile(req, env, ctx, u, path.slice('/api/img/'.length));
  }

  // 홈 화면: 로그인한 아이에 맞춘 진도·오늘 할 일·교재·리포트 (보호자는 두 아이 요약)
  if (path === '/api/home' && m === 'GET') {
    const u = await sessionUser(req, env);
    if (!u) return json({ error: 'unauthorized' }, 401);
    const today = kstDay(), dow = (new Date(today + 'T00:00:00Z').getUTCDay() + 6) % 7;
    const monday = new Date(Date.parse(today + 'T00:00:00Z') - dow * 86400e3).toISOString().slice(0, 10);
    const monTs = Math.floor((Date.parse(monday + 'T00:00:00Z') - 9 * 3600e3) / 1000), mid = KST_MIDNIGHT();
    const kids = (await env.DB.prepare(`SELECT u.id, u.name, u.nickname, (SELECT COUNT(*) FROM study_days d WHERE d.user_id = u.id AND d.day >= ?) AS week_days
      FROM users u WHERE u.role = 'child' ORDER BY u.rowid`).bind(monday).all()).results;
    const out = { today, kids, week_goal: 5, me: null };
    if (u.role === 'child') {
      const [att, nuri, day, prog, week] = await env.DB.batch([
        env.DB.prepare('SELECT book, COUNT(*) AS n, SUM(correct * 2 >= total) AS ok FROM attempts WHERE user_id = ? AND created_at >= ? GROUP BY book').bind(u.id, mid),
        env.DB.prepare('SELECT COUNT(*) AS n FROM nuri_log WHERE user_id = ? AND done_at >= ?').bind(u.id, mid),
        env.DB.prepare('SELECT seconds FROM study_days WHERE user_id = ? AND day = ?').bind(u.id, today),
        env.DB.prepare('SELECT book, COUNT(*) AS done, SUM(stars) AS stars FROM progress WHERE user_id = ? AND stars >= 1 GROUP BY book').bind(u.id),
        env.DB.prepare('SELECT book, SUM(correct) AS c, SUM(total) AS t FROM attempts WHERE user_id = ? AND created_at >= ? GROUP BY book').bind(u.id, monTs),
      ]);
      const A = Object.fromEntries(att.results.map(r => [r.book, r])), mins = Math.floor(((day.results[0] || {}).seconds || 0) / 60);
      const todo = u.id === 'inwoo'
        ? [['맞춤 수학 한 세트 풀기', !!A['e-math']], ['맞춤 국어 한 주제 풀기', !!A['e-kor']], ['10분 이상 공부하기', mins >= 10]]
        : [['오늘의 놀이 하나 하기', nuri.results[0].n > 0], ['연습 교재 한 단원 풀기', ['kor', 'math', 'hangul', 'creative'].some(b => A[b])], ['10분 이상 공부하기', mins >= 10]];
      out.me = { id: u.id, name: u.name, minutes: mins, todo: todo.map(([t, done]) => ({ text: t, done })),
        books: Object.fromEntries(prog.results.map(r => [r.book, { done: r.done, stars: r.stars }])),
        week: Object.fromEntries(week.results.map(r => [r.book, { correct: r.c, total: r.t }])) };
      if (u.id === 'inwoo' && engineConfigured(env)) {
        try {
          const { d } = await engineJson(env, u.id, '/api/v1/questions/progress/' + ENGINE_PROFILE[u.id], undefined, 5000);
          out.me.math = ['addition', 'subtraction', 'multiplication'].filter(t => t !== 'multiplication' || d.topics?.[t]?.current_level).map(t => { const lv = d.topics?.[t]?.current_level; return { topic: t, index: lvIdx(t, lv), label: ladderKo(t)[lvIdx(t, lv)] || null }; });
        } catch { out.me.math = null; }
      }
    }
    return json(out);
  }

  if (path === '/api/course' && m === 'GET') {
    const u = await sessionUser(req, env);
    if (!u) return json({ error: 'unauthorized' }, 401);
    if (u.role !== 'child') return json({ error: 'child_only' }, 403);
    const c = await courseToday(env, u);
    const R = c.rules;
    return json({ required: c.required, reason: c.reason || null, slots: c.slots || [], done: c.done || 0, total: c.total || 0, complete: !!c.complete,
      bonus_granted: !!c.bonus_granted, rules: { course_bonus_x2: R.course_bonus_x2, challenge_x2: R.challenge_x2, free_cap_x2: R.free_cap_x2, unit_x2: R.unit_x2 },
      free_today_x2: (await env.DB.prepare("SELECT COALESCE(SUM(amount_x2),0) AS x FROM points_ledger WHERE user_id = ? AND kind = 'study' AND ref LIKE 'free:%' AND created_at >= ?").bind(u.id, KST_MIDNIGHT()).first()).x });
  }
  if (path === '/api/engine/status' && m === 'GET') {
    if (!(await sessionUser(req, env))) return json({ error: 'unauthorized' }, 401);
    return json(await engineStatus(env));
  }

  if (path.startsWith('/api/engine/')) {
    const u = await sessionUser(req, env);
    if (!u) return json({ error: 'unauthorized' }, 401);
    if (u.role === 'parent') return json({ error: 'child_only' }, 403);
    const r = await engineStudyApi(req, env, path, u, ctx);
    if (r) return r;
  }

  if (path.startsWith('/api/points/') || path.startsWith('/api/parent/')) {
    const u = await sessionUser(req, env);
    if (!u) return json({ error: 'unauthorized' }, 401);
    const r = await pointsApi(req, env, path, u, ctx);
    if (r) return r;
  }

  if (path.startsWith('/api/study/')) {
    const u = await sessionUser(req, env);
    if (!u) return json({ error: 'unauthorized' }, 401);
    if (u.role === 'parent') return json({ error: 'child_only' }, 403);
    const r = await studyApi(req, env, path, u, ctx);
    if (r) return r;
  }

  return json({ error: 'not_found' }, 404);
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (url.pathname.startsWith('/api/')) {
      try { return await api(req, env, url.pathname, ctx); }
      catch (e) { console.error(e); return json({ error: 'server_error' }, 500); }
    }
    return env.ASSETS.fetch(req);
  },
};
