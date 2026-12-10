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

async function studyApi(req, env, path, u) {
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
    const row = await env.DB.prepare('SELECT stars FROM progress WHERE user_id = ? AND book = ? AND unit = ?').bind(u.id, book, unit).first();
    const g = stars >= 1 ? await grantStudy(env, u.id, book, unit, `${BOOK_NAMES[book]} ${unit}단원 완료`) : { gained_x2: 0, why: 'stars' };
    const [sum, rules] = await Promise.all([pointSummary(env, u.id), pointRules(env)]);
    return json({ ok: true, stars, best_stars: row.stars, unlocked_next: row.stars >= 1 && unit < BOOKS[book] ? unit + 1 : null,
      points: { ...g, ...sum, daily_cap_x2: rules.daily_cap_x2 } });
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
  const speed = Math.min(1.3, Math.max(0.6, Number(b.speed) || 0.85));
  const key = new Request('https://tts-cache.wooahmj/' + (await sha256hex(JSON.stringify([text, speed]))));
  const cache = caches.default;
  const hit = await cache.match(key);
  if (hit) return hit;
  if (!engineConfigured(env)) return json({ error: 'engine_off' }, 503);
  let r;
  try {
    r = await engineAsChild(env, u.id, '/api/v1/tts', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, speed }) }, { timeoutMs: 25000 });
  } catch { return json({ error: 'engine_off' }, 503); }
  if (!r.ok) return json({ error: r.status === 503 ? 'tts_off' : 'engine_error', status: r.status }, 503);
  const audio = await r.arrayBuffer();
  const res = new Response(audio, { headers: { 'content-type': r.headers.get('content-type') || 'audio/mpeg', 'cache-control': 'public, max-age=2592000' } });
  ctx.waitUntil(cache.put(key, res.clone()));
  return res;
}


// ── 포인트 통장 (공부방·최씨네 게임장 공용, 0.5점 단위: amount_x2 1 = 0.5점) ─────────
const KST_MIDNIGHT = () => Math.floor((Date.parse(kstDay() + 'T00:00:00Z') - 9 * 3600e3) / 1000);
async function pointRules(env) {
  const { results } = await env.DB.prepare('SELECT key, value FROM point_rules').all();
  const r = Object.fromEntries(results.map(x => [x.key, x.value]));
  return { unit_x2: r.unit_x2 ?? 1, daily_cap_x2: r.daily_cap_x2 ?? 20, game_x2: r.game_x2 ?? 2 };
}
async function pointSummary(env, uid) {
  const row = await env.DB.prepare(`SELECT
      (SELECT COALESCE(SUM(amount_x2),0) FROM points_ledger WHERE user_id = ?1) AS balance_x2,
      (SELECT COALESCE(SUM(amount_x2),0) FROM points_ledger WHERE user_id = ?1 AND kind = 'study' AND created_at >= ?2) AS today_x2`)
    .bind(uid, KST_MIDNIGHT()).first();
  return row;
}
// 단원 완료 적립: 같은 단원은 하루 한 번, 하루 한도까지만. 한 문장으로 처리해 동시에 와도 한도를 넘지 않음.
async function grantStudy(env, uid, book, unit, reason) {
  const ref = `study:${uid}:${book}:${unit}:${kstDay()}`;
  const r = await env.DB.prepare(`INSERT OR IGNORE INTO points_ledger (user_id, amount_x2, kind, source, reason, ref)
      SELECT ?1, MIN(r.unit, r.cap - t.got), 'study', 'wooahmj', ?2, ?3
      FROM (SELECT (SELECT value FROM point_rules WHERE key = 'unit_x2') AS unit, (SELECT value FROM point_rules WHERE key = 'daily_cap_x2') AS cap) r,
           (SELECT COALESCE(SUM(amount_x2),0) AS got FROM points_ledger WHERE user_id = ?1 AND kind = 'study' AND created_at >= ?4) t
      WHERE r.unit > 0 AND r.cap - t.got > 0`).bind(uid, reason, ref, KST_MIDNIGHT()).run();
  if (r.meta.changes) {
    const row = await env.DB.prepare('SELECT amount_x2 FROM points_ledger WHERE ref = ?').bind(ref).first();
    return { gained_x2: row.amount_x2, why: null };
  }
  const already = await env.DB.prepare('SELECT 1 FROM points_ledger WHERE ref = ?').bind(ref).first();
  return { gained_x2: 0, why: already ? 'already' : 'cap' };
}

async function pointsApi(req, env, path, u) {
  const m = req.method;
  if (path === '/api/points/me' && m === 'GET') {
    if (u.role === 'parent') return json({ error: 'child_only' }, 403);
    const [sum, rules] = await Promise.all([pointSummary(env, u.id), pointRules(env)]);
    return json({ ...sum, ...rules });
  }
  if (!path.startsWith('/api/parent/')) return null;
  if (u.role !== 'parent') return json({ error: 'parent_only' }, 403);

  if (path === '/api/parent/overview' && m === 'GET') {
    const kids = (await env.DB.prepare("SELECT id, name, nickname FROM users WHERE role = 'child' ORDER BY rowid").all()).results;
    for (const k of kids) Object.assign(k, await pointSummary(env, k.id));
    const log = (await env.DB.prepare(`SELECT l.id, l.user_id, u.name, l.amount_x2, l.kind, l.source, l.reason, l.created_at,
        (SELECT SUM(amount_x2) FROM points_ledger x WHERE x.user_id = l.user_id AND x.id <= l.id) AS after_x2
      FROM points_ledger l JOIN users u ON u.id = l.user_id ORDER BY l.id DESC LIMIT 80`).all()).results;
    return json({ kids, rules: await pointRules(env), log, today: kstDay() });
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
  if (path === '/api/parent/rules' && m === 'PUT') {
    const b = await body(req), lim = { unit_x2: 20, daily_cap_x2: 200, game_x2: 20 }, stmts = [];
    for (const [k, max] of Object.entries(lim)) {
      if (b[k] === undefined) continue;
      const v = Number(b[k]);
      if (!Number.isInteger(v) || v < 0 || v > max) return json({ error: 'bad_request', field: k }, 400);
      stmts.push(env.DB.prepare('INSERT INTO point_rules (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(k, v));
    }
    if (!stmts.length) return json({ error: 'bad_request' }, 400);
    await env.DB.batch(stmts);
    return json({ ok: true, rules: await pointRules(env) });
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

  if (path === '/api/engine/status' && m === 'GET') {
    if (!(await sessionUser(req, env))) return json({ error: 'unauthorized' }, 401);
    return json(await engineStatus(env));
  }

  if (path.startsWith('/api/points/') || path.startsWith('/api/parent/')) {
    const u = await sessionUser(req, env);
    if (!u) return json({ error: 'unauthorized' }, 401);
    const r = await pointsApi(req, env, path, u);
    if (r) return r;
  }

  if (path.startsWith('/api/study/')) {
    const u = await sessionUser(req, env);
    if (!u) return json({ error: 'unauthorized' }, 401);
    if (u.role === 'parent') return json({ error: 'child_only' }, 403);
    const r = await studyApi(req, env, path, u);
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
