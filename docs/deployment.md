# 배포

`main`은 소스, `gh-pages`는 웹 빌드 결과입니다. PR 병합만으로 Supabase 함수나 웹이 배포되지는 않습니다.

채팅에는 `seniorFacts.ts`의 학사 자료와 `GUIDE`, 서버의 `chat-core.ts` 및 공통 상담 정책이 함께 쓰입니다. 프런트 자료를 바꾸면 웹을, 서버 정책·RAG를 바꾸면 `senior-chat` 함수를 배포합니다. 팀 프로젝트에 배포된 함수가 다른 웹에서도 사용되는지 함께 확인합니다.

## 서버

팀 프로젝트의 Edge Function 배포 권한으로 CLI에 로그인한 뒤, 검증한 최신 `main`에서 실행합니다. 아래 명령은 Supabase CLI 3.5.0 기준입니다.

```powershell
npx --yes supabase@3.5.0 login
npx --yes supabase@3.5.0 functions list --remote=hpyjjdsvccxwgefklizj
npx --yes supabase@3.5.0 functions deploy ai-select ai-plan ai-explain senior-chat --remote=hpyjjdsvccxwgefklizj --use-api --no-verify-jwt --yes
```

네 함수는 모두 함수 내부에서 `auth.getUser`로 로그인 사용자를 검증합니다. 기존 서비스와 동일하게 게이트웨이의 `verify_jwt=false` 설정을 유지하며, 인증을 제거하지 않습니다. 기존 시크릿·DB·다른 함수는 변경하지 않습니다. 배포 전 소스는 별도 폴더에서 `functions download --use-api`로 백업할 수 있습니다.

## 웹

같은 소스 커밋에서 `.env.production.local`에 팀 프로젝트의 `VITE_SUPABASE_URL`, 공개용 `VITE_SUPABASE_ANON_KEY`를 설정합니다. 공개 publishable key도 이 변수에 사용할 수 있습니다. 서비스 역할 키나 비밀 키를 넣으면 안 됩니다. 이 파일은 Git에서 제외됩니다.

```powershell
$env:VITE_BASE='/2026fall_41class_team1/'
npm run build
npx --yes gh-pages@6.3.0 -d dist --nojekyll
```

macOS, Linux, Git Bash에서는 아래처럼 실행합니다. Windows Git Bash에서는 앞에 `MSYS_NO_PATHCONV=1`을 붙입니다.

```bash
VITE_BASE=/2026fall_41class_team1/ npm run build
npx --yes gh-pages@6.3.0 -d dist --nojekyll
```

빌드가 성공한 뒤에만 게시합니다. 설정이 없으면 데모 모드로 빌드되므로 배포 전에 연결 설정을 확인합니다.

## 검증

- `npm test`, `npm run check:edge`, `node scripts/test-auth-sync.cjs`를 통과해야 합니다.
- `npm run preview:ai-inputs`로 선호 입력 전후 Stage 1·두 선배의 Stage 2·설명 생성의 실제 요청 형태를 점검합니다. 이 명령은 합성 데이터와 모의 응답을 사용하며 실제 모델 응답 품질 평가는 아닙니다.
- 현재 학기를 2-2로 입력하면 계획은 3-1부터 시작해야 합니다. 서버가 현재 학기를 반환하면 브라우저는 그 결과를 잘못된 계획으로 표시하지 않고 버전 불일치를 알립니다.
- 배포 후 함수 버전·인증 거절·CORS 응답 및 웹의 실제 번들 파일을 확인합니다. 운영 계정의 전체 추천 생성은 로그인한 사용자 세션으로 별도 확인합니다.

## UT 참가자 구분

테스트 참가자가 `?p=P01`을 붙인 주소로 들어오면 채팅과 추천 기록에 참가자 코드가 남습니다.
