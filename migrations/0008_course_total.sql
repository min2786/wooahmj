-- 인우: 오늘의 코스는 다 마치면 2점만 (칸마다 주던 단원 0.2점과 도전 0.5점은 없음). 아인이 규칙은 그대로.
INSERT INTO point_rules (key, value) VALUES ('course_unit_inwoo', 0) ON CONFLICT(key) DO UPDATE SET value = excluded.value;
INSERT INTO point_rules (key, value) VALUES ('challenge_x2_inwoo', 0) ON CONFLICT(key) DO UPDATE SET value = excluded.value;
INSERT INTO point_rules (key, value) VALUES ('course_bonus_x2_inwoo', 4) ON CONFLICT(key) DO UPDATE SET value = excluded.value;
