-- 원격 DB에 적용됨: 게임장 프로필 연결(곰 아바타 인우, 아인)과 기존 포인트 이전
INSERT OR IGNORE INTO point_links VALUES ('f_61eaaabceaf1a604edf2','p_mxeho1z5g4f8','inwoo'),('f_61eaaabceaf1a604edf2','p_mxbeexymd3o3','ain');
INSERT OR IGNORE INTO points_ledger (user_id, amount_x2, kind, source, reason, ref) VALUES ('inwoo', 2, 'migrate', 'arcade', '게임장 포인트 옮겨옴', 'migrate:inwoo');
