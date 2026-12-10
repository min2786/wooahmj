-- 원격 D1에 적용됨. 아이별 엔진 학습 토큰 (공부방 서버가 보호자 키로 발급받아 보관)
CREATE TABLE IF NOT EXISTS engine_tokens (
  user_id TEXT PRIMARY KEY REFERENCES users(id),
  profile_id TEXT NOT NULL,
  token TEXT NOT NULL,
  token_id TEXT NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
