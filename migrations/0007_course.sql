-- 원격 D1에 적용됨 (2026-12-12).
-- 오늘의 공부 코스: 아이별 하루 코스 (엔진이 약점·새 학습·좋아하는 것을 섞어 고름)
CREATE TABLE IF NOT EXISTS course_days (
  user_id TEXT NOT NULL,
  day TEXT NOT NULL,
  slots TEXT NOT NULL,
  bonus_granted INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (user_id, day)
);
-- 새 포인트 규칙 (보호자가 선생님방에서 조정)
INSERT OR IGNORE INTO point_rules (key, value) VALUES ('course_on', 1);
INSERT OR IGNORE INTO point_rules (key, value) VALUES ('course_slots', 3);
INSERT OR IGNORE INTO point_rules (key, value) VALUES ('course_bonus_x2', 4);
INSERT OR IGNORE INTO point_rules (key, value) VALUES ('challenge_x2', 1);
INSERT OR IGNORE INTO point_rules (key, value) VALUES ('free_cap_x2', 6);
INSERT OR IGNORE INTO point_rules (key, value) VALUES ('fast_block', 1);
