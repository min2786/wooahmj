-- 이미 원격 D1(wooahmj-db)에 적용됨. 새 환경을 만들 때 참고용.
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  nickname TEXT,
  pin_salt TEXT NOT NULL,
  pin_hash TEXT NOT NULL,           -- SHA-256(salt + pin)
  fail_count INTEGER NOT NULL DEFAULT 0,
  locked_until INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
-- 초기 계정(비밀번호 0000)은 원격 DB에 직접 넣었음. salt는 계정마다 다름.
