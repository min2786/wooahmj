-- 원격 D1에 적용됨.
-- 엔진 맞춤 문제 세트(정답은 서버에만 보관)와 아인이 놀이 기록(보호자 관찰 일지는 선택)
CREATE TABLE IF NOT EXISTS engine_sets (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL,                 -- math | kor | nuri
  meta TEXT NOT NULL DEFAULT '{}',    -- 주제·단계 등
  items TEXT NOT NULL,                -- 문항(정답 포함, 아이에게 그대로 보내지 않음)
  results TEXT NOT NULL DEFAULT '{}', -- 문항별 첫 답 결과
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  finished_at INTEGER
);
CREATE INDEX IF NOT EXISTS engine_sets_user ON engine_sets(user_id, created_at);
CREATE TABLE IF NOT EXISTS nuri_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id),
  set_id TEXT NOT NULL,
  idx INTEGER NOT NULL,
  title TEXT NOT NULL,
  domain_ko TEXT,
  indicators TEXT NOT NULL DEFAULT '[]',
  note TEXT,
  done_at INTEGER NOT NULL DEFAULT (unixepoch()),
  UNIQUE(set_id, idx)
);
