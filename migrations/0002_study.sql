-- 이미 원격 D1(wooahmj-db)에 적용됨.
CREATE TABLE IF NOT EXISTS progress (
  user_id TEXT NOT NULL REFERENCES users(id),
  book TEXT NOT NULL,
  unit INTEGER NOT NULL,
  stars INTEGER NOT NULL DEFAULT 0,        -- 최고 별 개수(0~3)
  best_correct INTEGER NOT NULL DEFAULT 0,
  plays INTEGER NOT NULL DEFAULT 0,
  last_at INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (user_id, book, unit)
);
CREATE TABLE IF NOT EXISTS attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id),
  book TEXT NOT NULL,
  unit INTEGER NOT NULL,
  correct INTEGER NOT NULL,
  total INTEGER NOT NULL,
  seconds INTEGER NOT NULL,
  wrong TEXT,                              -- 틀린 문제 JSON
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_attempts_user ON attempts(user_id, created_at);
CREATE TABLE IF NOT EXISTS study_days (
  user_id TEXT NOT NULL REFERENCES users(id),
  day TEXT NOT NULL,                       -- 한국 날짜 YYYY-MM-DD
  seconds INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, day)
);
