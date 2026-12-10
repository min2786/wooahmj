-- 포인트 통장 (공부방·최씨네 게임장 공용). 금액은 0.5점 단위 정수(amount_x2: 1 = 0.5점).
ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'child';
INSERT OR IGNORE INTO users (id, name, nickname, pin_salt, pin_hash, role)
  VALUES ('parent', '보호자', '포인트·설정 관리', '6f2284bcfa812c1042910f42c96aafde', '452a53022f88b373bda8424204954e6ab625b71772d49cab94ea3ea39162b6e6', 'parent');
CREATE TABLE IF NOT EXISTS points_ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id),
  amount_x2 INTEGER NOT NULL,
  kind TEXT NOT NULL,            -- study | game | parent | migrate
  source TEXT NOT NULL,          -- wooahmj | arcade
  reason TEXT NOT NULL DEFAULT '',
  ref TEXT UNIQUE,               -- 중복 방지 키
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_points_user ON points_ledger(user_id, created_at);
CREATE TABLE IF NOT EXISTS point_rules (key TEXT PRIMARY KEY, value INTEGER NOT NULL);
INSERT OR IGNORE INTO point_rules (key, value) VALUES ('unit_x2', 1), ('daily_cap_x2', 20), ('game_x2', 2);
-- 게임장 프로필 ↔ 공부방 아이 연결
CREATE TABLE IF NOT EXISTS point_links (
  arcade_family_id TEXT NOT NULL,
  arcade_profile_id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id),
  PRIMARY KEY (arcade_family_id, arcade_profile_id)
);
