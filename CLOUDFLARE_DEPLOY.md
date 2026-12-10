# Cloudflare Pages 배포

이 프로젝트는 정적 HTML 시안이므로 빌드 도구 없이 Cloudflare Pages에 배포할 수 있습니다.

## 권장 설정
- Framework preset: None
- Production branch: main
- Build command: (비움)
- Build output directory: /
- Root directory: /

## Git 연동 배포
1. Cloudflare 대시보드에서 Workers & Pages → Create → Pages → Connect to Git 선택
2. GitHub의 min2786/wooahmj 저장소 선택
3. 위 설정으로 저장하고 배포
4. 이후 main 브랜치 커밋은 자동으로 재배포

## 주의
현재 사이트는 정적 UI 프로토타입입니다. 로그인, 실제 학습 기록 저장, 교재 풀이, 파일 업로드/다운로드, 엔진 API 연결은 구현 전입니다. 개인 학습 데이터가 공개 정적 파일에 노출되지 않도록 실제 데이터 기능은 인증된 서버/API와 비공개 저장소를 사용해야 합니다.
