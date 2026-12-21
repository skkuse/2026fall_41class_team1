<a href="https://skkuse.github.io/2026fall_41class_team1/"><img src="docs/images/cover.webp" alt="KingoZeta, 두 선배와 함께 짜는 학기 계획" width="100%"></a>

# KingoZeta

[서비스 열기](https://skkuse.github.io/2026fall_41class_team1/)

과목 정보, 졸업요건, 비교과 공고는 여러 곳에 흩어져 있다. 무엇을 언제 왜 들을지는 학생이 혼자 맞춰 봐야 한다.

KingoZeta는 성균관대학교 소프트웨어학과 학생을 위한 모바일 웹 서비스이다. 성향 검사와 이수 과목을 바탕으로 들을 과목과 해 볼 활동을 추천하고, 현직자 선배와 대학원생 선배가 짠 학기 계획을 비교해 보여 준다.

## 화면

<table>
  <tr>
    <td width="33%"><img src="docs/images/01-keyword.webp" alt="관심 키워드를 고르는 검사 화면"></td>
    <td width="33%"><img src="docs/images/02-result.webp" alt="메이커 유형이 나온 검사 결과 화면"></td>
    <td width="33%"><img src="docs/images/03-courses.webp" alt="학과 로드맵 위에 추천 과목을 표시한 화면"></td>
  </tr>
  <tr>
    <td valign="top"><b>1. SW-MBTI 검사</b><br>성향, 관심 키워드, 선호 역할을 묻는다.</td>
    <td valign="top"><b>2. 유형 결과</b><br>네 유형 중 하나와 관심 분야를 보여 준다.</td>
    <td valign="top"><b>3. 교과 추천</b><br>학과 로드맵 위에 추천 과목을 표시한다.</td>
  </tr>
  <tr>
    <td width="33%"><img src="docs/images/04-activities.webp" alt="비교과 활동을 한 장씩 보여 주는 화면"></td>
    <td width="33%"><img src="docs/images/05-plan.webp" alt="선배가 추천하는 학기 계획과 이유 화면"></td>
    <td width="33%"><img src="docs/images/06-chat.webp" alt="현직자 선배와 대화하는 채팅 화면"></td>
  </tr>
  <tr>
    <td valign="top"><b>4. 비교과 추천</b><br>유형에 맞는 활동에 좋아요나 별로를 남긴다.</td>
    <td valign="top"><b>5. 두 선배의 계획</b><br>학기별 과목, 활동과 고른 이유를 비교한다.</td>
    <td valign="top"><b>6. 선배에게 묻기</b><br>계획을 놓고 대화하고, 교체 제안을 직접 적용한다.</td>
  </tr>
</table>

화면은 데모 모드에서 예시 데이터로 찍었다.

## 등장인물

검사를 마치면 문제를 다루는 방식과 진로에 따라 네 유형 중 하나가 나온다.

<table>
  <tr>
    <td width="25%" align="center"><img src="public/img/JM.webp" height="150" alt="메이커 캐릭터"><br><b>메이커</b><br>취업, 문제 정의</td>
    <td width="25%" align="center"><img src="public/img/JS.webp" height="150" alt="해결사 캐릭터"><br><b>해결사</b><br>취업, 문제 해결</td>
    <td width="25%" align="center"><img src="public/img/GM.webp" height="150" alt="탐험가 캐릭터"><br><b>탐험가</b><br>대학원, 문제 정의</td>
    <td width="25%" align="center"><img src="public/img/GS.webp" height="150" alt="탐구자 캐릭터"><br><b>탐구자</b><br>대학원, 문제 해결</td>
  </tr>
</table>

두 선배는 같은 학생을 놓고 서로 다른 관점에서 계획을 짠다.

<table>
  <tr>
    <td width="50%" align="center"><img src="public/img/story/J-sit.webp" height="200" alt="노트북을 함께 보는 새싹과 현직자 선배"><br><b>현직자 선배</b><br>현업에서 쓰이는 과목과 활동</td>
    <td width="50%" align="center"><img src="public/img/story/G-sit.webp" height="200" alt="노트북을 함께 보는 새싹과 대학원생 선배"><br><b>대학원생 선배</b><br>연구와 진학에 필요한 과목과 활동</td>
  </tr>
</table>

## 시스템 구조

<img src="docs/images/architecture.webp" alt="웹의 규칙 코드와 화면이 Supabase 서버 함수, 데이터베이스와 연결되고 서버 함수가 OpenAI API를 부르는 구조" width="100%">

| 영역 | 기술 |
| --- | --- |
| 화면 | React 18, TypeScript, Vite, React Router |
| 서버 | Supabase Auth, Postgres, Edge Functions |
| AI | OpenAI API, 강의계획서 벡터 검색 |
| 검증 | Vitest, 로그인과 저장 흐름 테스트 |
| 배포 | GitHub Pages |

OpenAI API 키는 서버에서만 관리한다.

## AI와 코드의 역할

AI는 정해진 후보 안에서 고르고 설명한다. 학사 규칙은 코드가 확인한다.

| 하는 일 | 담당 | 위치 |
| --- | --- | --- |
| 유형, 관심 분야, 역할 판정 | 코드 | [`scoring.ts`](src/logic/scoring.ts) |
| 과목 선별, 두 선배의 학기 경로, 추천 이유 | AI | [`ai-select`](supabase/functions/ai-select), [`ai-plan`](supabase/functions/ai-plan), [`ai-explain`](supabase/functions/ai-explain) |
| 기초필수 보충, 좋아요와 넘기기 반영, 선이수 순서 조정 | 코드 | [`aiPlan.ts`](src/logic/aiPlan.ts) |
| 졸업요건, 선이수, 2026년 2학기 개설 자료 정리 | 코드 | [`seniorFacts.ts`](src/lib/seniorFacts.ts) |
| 선배 채팅 답변과 교체 제안 | AI | [`senior-chat`](supabase/functions/senior-chat) |

## 실행 방법

Node.js 20.6 이상이 필요하다.

```bash
git clone https://github.com/skkuse/2026fall_41class_team1.git
cd 2026fall_41class_team1
npm install
npm run dev
```

환경 변수 없이 실행하면 **데모 모드**로 열린다. 데이터는 브라우저에만 저장되고, 선배 답변은 예시로 나온다.

서버에 연결하려면 [`.env.example`](.env.example)을 `.env`로 복사해 아래 값을 채운다. 서비스 역할 키나 비밀 키는 넣지 않는다.

| 변수 | 값 |
| --- | --- |
| `VITE_SUPABASE_URL` | Supabase 프로젝트 주소 |
| `VITE_SUPABASE_ANON_KEY` | 공개용 키 |

### 자주 쓰는 명령

| 명령 | 하는 일 |
| --- | --- |
| `npm run check` | 테스트, 서버 타입 검사, 빌드, 로그인 흐름을 한 번에 확인 |
| `npm test` | 단위 테스트와 회귀 테스트 |
| `npm run preview:ai-inputs` | 모의 응답으로 AI 요청 형태 확인 |
| `npm run data:refresh` | 학사 데이터를 새로 받아 생성 파일 갱신 |

## 폴더 구조

```text
2026fall_41class_team1/
├─ src/
│  ├─ screens/       화면
│  ├─ components/    공통 UI
│  ├─ abtest/        교과 추천 화면 5개 버전
│  ├─ logic/         유형 판정, 추천 규칙, 계획 보정
│  ├─ lib/           Supabase 연결, AI 호출, 채팅
│  ├─ data/          문항, 과목, 활동 데이터
│  └─ state/         앱 상태와 저장
├─ supabase/
│  ├─ functions/     Edge Function 4개와 공통 코드
│  └─ migrations/    DB 변경 이력
├─ scripts/          데이터 생성과 검증
├─ eval/             비교과 AI 평가 코드와 결과
└─ docs/             배포, 프롬프트, API 문서
```

## 문서

| 문서 | 내용 |
| --- | --- |
| [프론트엔드 구조](src/README.md) | 파일별 역할과 설계 근거 |
| [데이터베이스](supabase/README.md) | 테이블, 권한, 마이그레이션 |
| [DB 스키마 관리](docs/database.md) | 현재 테이블 구성과 스키마 갱신 절차 |
| [서버 공통 모듈](supabase/functions/_shared/README.md) | Edge Function 공통 코드 구조와 설계 근거 |
| [데이터 생성](scripts/README.md) | 생성 스크립트와 [데이터 출처](scripts/data/README.md) |
| [강의계획서 DB](docs/강의계획서_DB.md) | 강의계획서 구조와 검색 |
| [이수 선호 API](docs/taken-preference-api.md) | 이수 과목 선호 입력 규격 |
| [프롬프트 개발](docs/prompt-development.md) | 프롬프트 변경 이력과 검증 |
| [비교과 AI 평가](eval/activity-ai/README.md) | 개선 전후 비교와 [전문가 자문](eval/activity-ai/ADVISORY.md) |
| [배포](docs/deployment.md) | 서버 함수와 웹 배포 절차 |
| [로그인과 저장](docs/auth-sync.md) | 동기화 장애의 원인과 수정 기록 |

## 데이터 안내

- 교과목은 76개이며, 개설 정보는 2026년 2학기 기준이다.
- 비교과 활동 17개는 실제 과거 공고를 정리한 것이다. 현재 모집 중인 공고가 아니다.
- 추천은 참고 자료이다. 졸업요건과 개설 여부는 학과 공지에서 다시 확인해야 한다.

## 만든 사람

성균관대학교 소프트웨어공학개론 1조

<table>
  <tr>
    <td align="center"><a href="https://github.com/eunsucho"><img src="https://github.com/eunsucho.png?size=160" width="80" alt=""><br>eunsucho</a><br>조은수<br><sub>SW-MBTI 설계</sub></td>
    <td align="center"><a href="https://github.com/iamasuperrat"><img src="https://github.com/iamasuperrat.png?size=160" width="80" alt=""><br>iamasuperrat</a><br>최수진<br><sub>비교과 카탈로그, 서버</sub></td>
    <td align="center"><a href="https://github.com/badim1235"><img src="https://github.com/badim1235.png?size=160" width="80" alt=""><br>badim1235</a><br>김지원<br><sub>교과 추천 프롬프트</sub></td>
    <td align="center"><a href="https://github.com/kunghun-jeong"><img src="https://github.com/kunghun-jeong.png?size=160" width="80" alt=""><br>kunghun-jeong</a><br>정경훈<br><sub>비교과 AI 평가</sub></td>
    <td align="center"><a href="https://github.com/terabrain316"><img src="https://github.com/terabrain316.png?size=160" width="80" alt=""><br>terabrain316</a><br>김규성<br><sub>DB, 교과 데이터</sub></td>
  </tr>
</table>
