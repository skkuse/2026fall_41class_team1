# 백엔드 데이터 안내 (팀원용)

담당: 김규성 (백엔드) · 기준: 2026-12-02 · 브랜치 `kyusung/crawler`

이 문서는 백엔드가 관리하는 데이터가 **어디에 있고, 무엇이고, 누가 쓰는지**를 설명한다. 수집 도구를 돌리는 방법은 [`README.md`](./README.md) 에 있다.

## 1. 한 줄 요약

**완성본은 Supabase, 깃은 그 재료·기록·백업이다.**

```
크롤링 결과 ─┐                                        ┌─> 웹·AI 빌드 (빌드할 때 받기, 4절)
             ├─> 깃 CSV ─> 깃 SQL ─> Supabase (완성본) ┤
사람이 입력 ─┘                                        └─> Supabase 사본 (깃 JSON, 기록·백업)
```

- 과목·선수과목·졸업요건의 최종 값은 Supabase 에 있다.
- 깃에는 그 값을 만든 재료(크롤링 결과, 사람이 입력한 값), Supabase 를 다시 만드는 SQL, Supabase 를 베낀 사본이 있다.
- **Supabase 를 바꾸면 깃에도 반드시 남긴다.** 그래야 왜 그 값인지 알 수 있고, Supabase 가 사라져도 되살릴 수 있다.
- 비교과 공고(56개)는 아직 **깃에만** 있다. 사용자 기록은 **Supabase 에만** 있다 (개인정보라 깃에 올리지 않는다).

## 2. Supabase 표

### 2-1. 백엔드가 만든 데이터 표

| 표 | 무엇 | 줄 수 | 깃의 원본 |
|---|---|---|---|
| `courses` | 2026 로드맵 76과목 (학수번호, 학점, 분류, 분야 A/S/W/X, 2026-2 개설여부, 개요, 출처) | 76 | `db/courses_2026_upsert.sql` 등 → 사본 `db/supabase_courses.json` |
| `course_prerequisites` | 선수과목 짝 | 30 | `db/course_prerequisites_2026.sql` → 사본 `db/supabase_course_prerequisites.json` |
| `course_tags` | 과목 태그 (만들어만 둠) | 0 | `db/schema_courses.sql` |
| `graduation_requirements` | 학과 졸업평가 지침의 상세 규칙 (원전공 8 · 복수전공 3) | 11 | `db/graduation_requirements.csv/.sql` |
| `graduation_summary` | 졸업요건 요약, 웹 형식. 원전공 학번 구간별 (~16 / 17~21 / 22~23: 코어 11·심화 7 · 24~: 코어 7·심화 11) | 4 | `db/graduation_summary.csv/.sql` |

- 모두 누구나 **읽기만** 할 수 있다 (RLS). 고치는 건 대시보드 SQL Editor 나 백엔드 담당이 한다.
- `courses` 의 `lean`, `ten_k`, `subs`, `why`, `short_text` 다섯 칸은 웹팀이 만든 값이다 (`jiwon/integration` 의 `supabase/migrations/20261201000200`·`…0300`, 12/2 적용). 62과목에 채워져 있다.

### 2-2. 웹이 쓰는 사용자 기록 표 (12/2 연결)

| 표 | 무엇 | 누가 쓰나 |
|---|---|---|
| `user_state` | 검사 답·결과·플랜 초안 (기기를 바꿔도 이어 하기) | 웹 (로그인한 본인) |
| `plans` | 사용자가 저장한 최종 플랜 | 웹 (로그인한 본인) |
| `chat_logs` | 선배 채팅 질문·답, UT 정보(참여자 코드·응답 시간 등) | AI 함수 `senior-chat` |
| `recommendation_runs` / `recommendation_steps` | AI 추천 실행 기록과 단계별 결과 | AI 함수 `ai-select`·`ai-plan`·`ai-explain` |

- 모두 **자기 기록만** 볼 수 있다 (RLS). 표 구조의 원본은 `jiwon/integration` 의 `supabase/migrations/` 다.
- 이메일로 가입하면 이름·이메일이 Supabase 계정에 저장된다. 이 표들과 계정 정보는 **깃·노션·카톡에 옮기지 않는다.**

## 3. 깃 파일 (`backend/db/`, 역할별)

파일은 역할에 따라 다섯 가지다. **크롤링 결과 파일은 손으로 고치지 않는다.** 사람이 입력한 값은 따로 파일에 두고 출처를 적는다.

### ① Supabase 사본 — Supabase 를 그대로 베낀 것

| 파일 | 내용 |
|---|---|
| ⭐ `db/supabase_courses.json` | Supabase `courses` 76행. 백엔드 기록·백업용 (웹은 같은 형식으로 Supabase 에서 직접 받는다, 4절) |
| ⭐ `db/supabase_course_prerequisites.json` | Supabase `course_prerequisites` 30쌍 (`course_id` 는 위 파일의 `id`) |

- 12/1 22:36 에 만든 사본이라 2-1 의 웹 전용 칸 다섯 개는 없다. 다시 만드는 법은 README 'Supabase 사본' 절.
- 사본이 왜 필요한지는 4절.

### ② 크롤링 결과 — 도구가 만든 것 (손으로 고치지 않음)

| 파일 | 출처 · 도구 |
|---|---|
| `db/homepage_courses_all.json` | 학과 홈페이지 교육과정 전체 131과목 + 개요 · `homepage/homepage_curriculum.py` |
| `db/roadmap_2026_with_homepage.csv/.json` | 사람이 입력한 로드맵 76과목(`seed_courses_2026.csv`)에 홈페이지 학수번호·학점·개요를 도구가 붙인 것 · `homepage/homepage_curriculum.py` |
| `db/prereqs_2026-1_premapping.csv` / `_report.txt` | GLS 2026-1 수업계획서 선이수과목 원문 · `gls/gls_prereqs.py` |
| `db/prereqs_2026-2_premapping.csv` / `_report.txt` | GLS 2026-2 수업계획서 선이수과목 원문 · `gls/gls_prereqs.py` |
| `db/courses_offered_2026-2.csv` | 2026-2 개설여부 · `offered_status.py` (73과목은 수업계획서 수집 결과, 3과목은 GLS 목록을 직접 조회했고 `offered_source` 칸에 그렇게 적음) |
| `db/activities_undergrad.csv/.json` | 학생성공센터 비교과 가이드의 학부 대상 비교과 56개 · `studentsuccess/studentsuccess_activities.py` (**Supabase 에는 없음**) |

### ③ 사람이 입력한 값 — 도구로 못 가져와서 사람이 보고 입력한 것

| 파일 | 무엇을 입력했나 |
|---|---|
| `db/seed_courses_2026.csv` | 로드맵 이미지를 보고 옮긴 76과목 (과목명·구분·학년·학기·분야) |
| `db/prereqs_2026_mapping.csv` | 선이수과목 원문 → 과목 연결 (연결 30 / 제외 13, 줄마다 이유) |
| `db/courses_2026_gls.csv` | 76과목 GLS 열 형식. 11/24 GLS 결과(56)에 홈페이지 학수번호를 붙였고(73), 크롤링으로 못 찾은 3과목(프로그래밍기초와실습, 공학컴퓨터프로그래밍, 컴퓨터공학세미나)의 학수번호·학점은 GLS 수업계획서 목록에서 직접 확인해 입력 (`source` 칸에 표시) |
| `db/graduation_requirements.csv` | 학과 졸업평가 지침 PDF 를 학번별 규칙 11줄로 옮김 |
| `db/graduation_summary.csv` | 졸업요건 요약 4줄 (학번 구간별). 값은 `crawler/build_graduation_summary.py` 안에 적혀 있다. 24학번 이후는 팀 결정, 24학번 전은 GLS 기준학점으로 백엔드 담당이 정함 |

### ④ Supabase 에 넣는 SQL — 위 CSV 에서 만든 실행용 파일

| 파일 | 하는 일 |
|---|---|
| `db/schema_courses.sql` | `courses`, `course_prerequisites`, `course_tags` 표 만들기 + RLS + 읽기 권한 |
| `db/courses_2026_upsert.sql` | `courses` 에 76과목 넣기 (`roadmap_2026_with_homepage.csv` 에서 만듦). 여러 번 실행해도 안전 |
| `db/course_prerequisites_2026.sql` | 선수과목 30쌍 넣기 |
| `db/courses_offered_2026-2.sql` | 2026-2 개설여부 넣기 |
| `db/graduation_requirements.sql` | 졸업평가 상세 11줄 표 만들기·넣기 |
| `db/graduation_summary.sql` | 졸업요건 요약 4줄 표 만들기·넣기 |
| `db/courses_2026_gls.sql` | `courses_2026_gls.csv` 를 넣는 SQL |
| `db/migrate_courses_field_asxw.sql` | 분야 코드 E→S, C→X (Supabase 에는 이미 적용됨) |

### ⑤ 옛날 파일 — 참고용

| 파일 | 설명 |
|---|---|
| `db/seed_courses_2026.sql` | 학수번호 없는 예전 시드 SQL. 지금은 넣지 않아도 된다 (원본 `seed_courses_2026.csv` 는 ③에서 계속 씀) |

## 4. 웹·AI 는 어떤 데이터를 쓰나 (12/2 15시 이후)

12/2 부터 웹·AI 는 과목·선수과목·개설여부·졸업요건을 **빌드할 때 Supabase 에서 받아서** 쓴다 (실시간으로 읽지는 않는다).

| 데이터 | 어디서 | 방식 |
|---|---|---|
| 로그인, 검사 결과·플랜 저장 | Supabase `user_state`, `plans` | 웹이 실시간으로 읽고 쓴다 |
| 채팅·AI 추천 기록 | Supabase `chat_logs`, `recommendation_*` | AI 함수가 실시간으로 쓴다 |
| 과목·선수과목·개설여부 | Supabase `courses`, `course_prerequisites` | **빌드할 때 받는다.** 웹 `scripts/pull-supabase-data.mjs` 가 받아 `scripts/data/supabase_*.json` 으로 저장 → `build-catalog.mjs` 가 웹 목록(`catalog.generated.json`), `build-ai-data.mjs` 가 AI 데이터(`ai-data.generated.ts`)를 만든다 |
| 졸업요건 | Supabase `graduation_summary` | **빌드할 때 받는다.** `build-catalog.mjs` 가 웹 `src/data/graduation.ts` 의 생성 구역을 채우고, AI 는 그 복사본(`graduation.generated.ts`)을 쓴다. 서비스 대상은 24학번 이후 그대로(학번 선택지 24~26) |
| 비교과 | Supabase 안 씀 | AI 코드 안의 활동 종류 목록과 웹 코드의 예시 활동 (실제 공고 아님) |
| 웹 전용 문구 (추천 이유 등) | 웹 `scripts/data/web-extra.json` | Supabase `courses` 의 웹 전용 칸 5개와 같은 내용이지만 빌드는 아직 이 파일을 쓴다 |

**반영된 곳:** 은수 님 사이트 저장소 `eunsucho/kingozeta-web` main 8999513 (사이트 배포 12/2 15:17), AI 함수 4개 버전 3 (12/2 15:23 배포, 같은 코드). 팀 저장소 `jiwon/integration` 에는 아직 없다.

**Supabase 데이터를 바꾼 뒤 사이트·AI 에 반영하는 순서**

1. 사이트 저장소에서 `npm run data:refresh` (Supabase 에서 받기 → 웹 데이터 → AI 데이터, `.env` 의 주소·anon 키 사용)
2. `npm test` → 빌드 → `gh-pages` 배포 (사이트 저장소 담당)
3. 같은 코드로 AI 함수 다시 배포: `npx supabase functions deploy --project-ref hpyjjdsvccxwgefklizj --no-verify-jwt` (Supabase 담당)

> **아직 임시인 점:** 실시간으로 읽는 게 아니라서 Supabase 를 고친 뒤 위 순서를 사람이 해야 반영된다. 웹·AI 가 Supabase 에서 직접 읽는 구조는 발표(12/11) 뒤 개선 과제로 둔다 (과목 데이터는 학기에 한 번 바뀌는 정도라 빌드할 때 받는 것으로 충분하다).

**백엔드 깃의 ① Supabase 사본**(`backend/db/supabase_*.json`)은 같은 형식의 파일이다. 웹은 이 사본을 직접 가져가지 않고 Supabase 에서 직접 받는다. 백엔드 쪽 기록·백업용이다.

## 5. 규칙

1. **크롤링 결과 파일은 손으로 고치지 않는다.** 틀린 값은 ③ 사람이 입력한 값 파일에 출처와 함께 적는다.
2. **Supabase 를 바꾸면 깃에도 남긴다.** 깃 CSV·SQL 을 먼저 고치고 같은 SQL 을 Supabase 에 실행하거나, 바꾼 뒤 사본을 다시 만든다.
3. **Supabase 는 백엔드 담당 한 명이 바꾼다.** 바꿀 게 있으면 백엔드 담당에게 말한다. 여러 사람이 고치면 누가 무엇을 바꿨는지 알 수 없다.
4. **비밀값은 깃에 올리지 않는다.** DB 비밀번호·`service_role` 키·OpenAI 키는 깃·노션·카톡 어디에도 두지 않는다. 웹에는 공개용 anon 키만 `.env` 로 넣는다.
5. **개인정보는 저장하지 않는다.** 수집 도구는 저장 전에 이메일·전화번호·학번 모양을 검사한다. GLS 는 사람이 직접 로그인할 때만 읽고, 자동·주기 수집은 하지 않는다.

## 6. 자주 묻는 질문

- **과목 데이터는 어디서 가져오나요?** Supabase 에서 받는다 (웹은 `npm run pull:data`). 깃에서 보려면 `db/supabase_courses.json` 과 `db/supabase_course_prerequisites.json`.
- **개설여부는 어떤 칸인가요?** `offered_status` (2026-2 기준, 근거는 `offered_source`). `homepage_offered` 는 홈페이지 원본 값이라 추천에 쓰지 않는다.
- **졸업요건 표가 두 개인 이유는요?** `graduation_requirements` 는 학과 지침을 그대로 옮긴 상세 규칙(인턴십 조건, 지정 과목 등)이고, `graduation_summary` 는 웹이 쓰는 형식으로 줄인 요약이다.
- **비교과 실제 공고는 어디 있나요?** `db/activities_undergrad.csv/.json` (깃에만 있음). 추천에 실제 공고를 쓸지, 활동 종류만 쓸지는 팀 결정 대기.
- **사본이 오래된 것 같아요.** 파일 맨 위 `exported_at` 을 보고, 그 뒤에 Supabase 가 바뀌었으면 백엔드 담당에게 다시 만들어 달라고 한다.

## 7. 아직 남은 것

- [x] 웹·AI 가 과목·선수과목·개설여부·졸업요건을 Supabase 에서 받아 빌드 (12/2, 사이트·AI 함수 반영)
- [ ] 같은 변경을 팀 저장소 `jiwon/integration` 에도 반영 (사이트 저장소와 맞추기)
- [ ] 23학번 이전도 서비스할지 결정 → 하면 학번 선택지와 `SERVICE_FROM_YEAR` 바꾸기 (팀·웹팀)
- [ ] 24학번 전후로 코어·심화 양이 반대인 것 학과 확인 (팀)
- [ ] 비교과 방향 결정 (활동 종류 / 실제 공고 / 둘 다) → 정해지면 Supabase 표 만들기 (백엔드)
- [ ] Supabase 사본 다시 만들기 (웹 전용 칸 5개 포함) (백엔드)
- [ ] `courses_2026_upsert.sql` 에 3과목 학점이 없다 → DB 를 새로 만들면 `courses_2026_gls.csv` 값으로 채워야 함 (백엔드)
