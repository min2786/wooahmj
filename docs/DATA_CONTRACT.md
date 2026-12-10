# 데이터 계약 초안

엔진과 공부방 웹사이트 사이의 파일 교환 형식입니다. 실제 v3.3/v3.4 데이터베이스 스키마와 연결할 때 버전을 확정하고 마이그레이션을 작성합니다.

## 학습 리포트 예시

~~~json
{
  "schema_version": "1.0",
  "engine_version": "3.3",
  "profile_id": "HYO_PROFILE_002",
  "learner_alias": "learner_b",
  "current_context": {
    "pathway": "nuri_play",
    "subject": "communication",
    "chapter_id": "KOR-NURI-001"
  },
  "metrics": {
    "completed_items": 0,
    "answered_items": 0,
    "accuracy": null,
    "sample_sufficiency": "insufficient"
  },
  "strengths": [],
  "support_needs": [],
  "observations": [],
  "next_learning_candidates": [],
  "limitations": []
}
~~~

기록이 없으면 0 또는 null과 함께 표본 부족 상태를 표시하고, 데모 데이터와 실제 기록을 섞지 않습니다.

## 답안 CSV 필드
profile_id, workbook_id, question_id, attempt_no, answer_value, is_correct, started_at, submitted_at, duration_seconds, hint_used, status

## 교재 패키지 manifest 예시

~~~json
{
  "schema_version": "1.0",
  "package_type": "wooah_next_chapter",
  "profile_id": "HYO_PROFILE_002",
  "workbook_id": "WB-KOR-002",
  "title": "새로운 이야기",
  "pathway": "nuri_play",
  "engine_min_version": "3.4",
  "files": {
    "chapter": "content/chapter.json",
    "questions": "content/questions.json",
    "answer_key": "content/answer_key.json",
    "pages": "layout/pages.json"
  },
  "assets": [],
  "provenance": {
    "created_with": "ChatGPT-assisted",
    "human_review_required": true
  }
}
~~~

## 보안
- UI 표시명과 내부 profile_id를 분리합니다.
- 외부 분석 파일에 실명과 연락처를 기본 포함하지 않습니다.
- 배포 전 서버 측 인증/인가를 적용합니다.
- API 키와 비밀번호는 저장소나 프론트엔드 코드에 커밋하지 않습니다.
