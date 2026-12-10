// 우아한남매 공부방 — API (D1) + 정적 페이지
const SESSION_DAYS = 30;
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
    'SELECT u.id, u.name, u.nickname, s.token FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ? AND s.expires_at > ?'
  ).bind(token, now()).first();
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
const BOOKS = { kor: 5, math: 5, hangul: 5, creative: 5 };   // 교재별 단원 수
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
    return json({ ok: true, stars, best_stars: row.stars, unlocked_next: row.stars >= 1 && unit < BOOKS[book] ? unit + 1 : null });
  }
  return null;
}


// ── 공부 엔진 (집 PC, Cloudflare Tunnel + Workers VPC) ──────────────
// env.ENGINE: VPC Service 바인딩 (배포용). env.ENGINE_URL: 로컬 개발용 주소.
const engineConfigured = env => !!(env.ENGINE || env.ENGINE_URL);
async function engineFetch(env, path, init = {}, timeoutMs = 4000) {
  const url = (env.ENGINE_URL || 'http://engine') + path;
  const headers = new Headers(init.headers || {});
  if (env.ENGINE_API_KEY) headers.set('X-API-Key', env.ENGINE_API_KEY);
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await (env.ENGINE && !env.ENGINE_URL ? env.ENGINE.fetch(url, { ...init, headers, signal: ctrl.signal }) : fetch(url, { ...init, headers, signal: ctrl.signal }));
  } finally { clearTimeout(t); }
}
async function engineStatus(env) {
  if (!engineConfigured(env)) return { configured: false, online: false };
  try { const r = await engineFetch(env, '/health'); return { configured: true, online: r.ok }; }
  catch { return { configured: true, online: false }; }
}

async function api(req, env, path) {
  const m = req.method;

  if (path === '/api/users' && m === 'GET') {
    const { results } = await env.DB.prepare('SELECT id, name, nickname FROM users ORDER BY rowid').all();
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
      env.DB.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)').bind(token, user.id, now() + SESSION_DAYS * 86400),
    ]);
    return json({ token, user: { id: user.id, name: user.name, nickname: user.nickname } });
  }

  if (path === '/api/me' && m === 'GET') {
    const u = await sessionUser(req, env);
    if (!u) return json({ error: 'unauthorized' }, 401);
    return json({ user: { id: u.id, name: u.name, nickname: u.nickname } });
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

  if (path === '/api/engine/status' && m === 'GET') {
    if (!(await sessionUser(req, env))) return json({ error: 'unauthorized' }, 401);
    return json(await engineStatus(env));
  }

  if (path.startsWith('/api/study/')) {
    const u = await sessionUser(req, env);
    if (!u) return json({ error: 'unauthorized' }, 401);
    const r = await studyApi(req, env, path, u);
    if (r) return r;
  }

  return json({ error: 'not_found' }, 404);
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname.startsWith('/api/')) {
      try { return await api(req, env, url.pathname); }
      catch (e) { console.error(e); return json({ error: 'server_error' }, 500); }
    }
    return env.ASSETS.fetch(req);
  },
};
