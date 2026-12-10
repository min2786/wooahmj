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
