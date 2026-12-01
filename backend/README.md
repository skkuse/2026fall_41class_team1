# 교과목 DB + 교육과정 수집 도구

담당: 김규성 (백엔드) · 기준: 2026-12-01 · 브랜치 `kyusung/crawler` (main 아님)

KingoZeta 교과 추천에 쓰는 교과목 DB 를 Supabase 에 만들고, 학과 홈페이지(cse.skku.edu) 교육과정에서 학수번호·학점·개설 여부·교과목 개요를 채운다.
로그인이 필요한 교내 시스템(GLS)은 자동·주기 수집하지 않는다. GLS 는 필요할 때 사람이 직접 로그인해서 한 번 읽는 도구(`gls/`)만 둔다.

**팀이 쓸 교과목 파일은 `db/roadmap_2026_with_homepage.csv/.json` 하나다** (로드맵 76과목 + 학수번호·학점·개설 여부·개요, 학수번호 76/76). Supabase 에 넣는 SQL 은 `db/courses_2026_upsert.sql` 이다.

**추천에 쓰는 개설여부는 `courses.offered_status` 다** (2026-2 기준: confirmed 36 / not_offered 40). `homepage_offered` 는 학과 홈페이지 원본 값(학년도 전체 기준)이라 추천 필터로 쓰지 않는다. 자세한 내용은 아래 '개설여부' 절.

학석공통 28과목 중 ESW5067(사회문제해결팀연구프로젝트)·ESW5068(글로벌인턴십프로젝트)은 GLS 에서 석사/박사 과정이라 `note` 에 "GLS상 석사/박사 과정. 학부생은 학석연계과정 신청 시 수강 가능" 이라고 적어 두었다. 추천에서 빼지 않는다 (12/1 팀 결정: 학석연계과정을 신청한 학부생은 수강 가능).

```
backend/
├─ db/
│  ├─ schema_courses.sql                 # 테이블 만들기 (courses, course_prerequisites, course_tags) + RLS + 읽기 권한
│  ├─ courses_2026_upsert.sql            # courses 에 로드맵 76과목 넣기 (학수번호 76, 학점·개요 73과목). 여러 번 실행해도 안전
│  ├─ roadmap_2026_with_homepage.csv/.json  # ★ 로드맵 76과목 + 홈페이지 학수번호·학점·개설 여부·개요 (학수번호 76/76, 홈페이지 값 73)
│  ├─ courses_offered_2026-2.csv/.sql    # 2026-2 학기 개설여부 (과목별 근거) + courses.offered_status 채우기. 여러 번 실행해도 안전
│  ├─ supabase_courses.json              # ★ Supabase courses 76행 사본 (완성본: 학점·2026-2 개설여부·출처 포함). 웹은 이 파일을 쓴다
│  ├─ supabase_course_prerequisites.json # Supabase course_prerequisites 30쌍 사본 (course_id 는 supabase_courses 의 id)
│  ├─ homepage_courses_all.json          # 홈페이지 교육과정 전체 131과목 + 개요 (로드맵에 없는 과목 포함)
│  ├─ course_prerequisites_2026.sql      # course_prerequisites 에 선수과목 30쌍 넣기. 여러 번 실행해도 안전
│  ├─ prereqs_2026_mapping.csv           # 선이수과목 원문 → 과목 연결표 (1·2학기 합침, 43줄: 연결 30 / 제외 13, 줄마다 이유)
│  ├─ prereqs_2026-1_premapping.csv / _report.txt  # 2026-1 수업계획서 선이수과목 원문 (도구 결과 그대로)
│  ├─ prereqs_2026-2_premapping.csv / _report.txt  # 2026-2 수업계획서 선이수과목 원문 (도구 결과 그대로)
│  ├─ activities_undergrad.csv/.json     # 비교과: 학생성공센터 비교과 가이드 학부 대상·진행 중·마감 전 프로그램 (AI팀 입력용)
│  ├─ migrate_courses_field_asxw.sql     # 이미 만든 courses 표의 분야 코드 E→S, C→X (웹 마이그레이션과 같은 내용)
│  ├─ graduation_summary.csv/.sql        # 졸업요건 요약 (웹 graduation_requirements 형식, 24학번 이후 1줄, 과목 수). build_graduation_summary.py 로 만듦
│  ├─ graduation_requirements.csv/.sql   # 학과 졸업평가 요건 (원전공·복수전공, 학번/진입 시기별 11개 규칙) + Supabase 표 만들기·넣기
│  ├─ seed_courses_2026.csv/.sql         # 로드맵 이미지에서 옮긴 76과목 원본 (학수번호 없음)
│  └─ courses_2026_gls.csv/.sql          # 같은 76과목을 GLS 열 형식(영문명·GLS 학년 포함)으로. 11/24 GLS 결과(56)에 홈페이지 학수번호를 채워 73, 나머지 3과목은 GLS 수업계획서 목록에서 직접 확인 (76/76)
└─ crawler/
   ├─ requirements.txt
   ├─ course_names.py          # 과목명 비교 규칙 (띄어쓰기·괄호 무시, 네트웍=네트워크 등)
   ├─ to_sql.py                # courses 형식 CSV → Supabase INSERT/UPSERT 문 (--catalog 로 학점·개요 채움)
   ├─ offered_status.py        # 수업계획서 결과 → 학기별 개설여부 CSV·SQL (courses_offered_<학기>.*)
   ├─ export_supabase.py       # Supabase courses·course_prerequisites → supabase_*.json (anon 키로 읽기만)
   ├─ build_graduation_summary.py  # graduation_summary.csv/.sql 만들기 (24학번 이후 1줄)
   ├─ privacy.py               # 저장 전 개인정보 검사 (이메일·전화번호·학번 모양) — 공용
   ├─ gls/
   │  ├─ gls_curriculum.py     # GLS 교육과정 표 읽기 (사람이 직접 로그인, 결과 파일만 저장)
   │  └─ gls_prereqs.py        # GLS 수업계획서의 선이수과목 칸만 읽기 (사람이 직접 로그인·계획서 열기)
   ├─ homepage/
   │  └─ homepage_curriculum.py  # 학과 홈페이지 교육과정 표 + 교과목 개요 수집 (로그인 없음)
   └─ studentsuccess/
      └─ studentsuccess_activities.py  # 학생성공센터 비교과 가이드에서 비교과 프로그램 수집 (로그인 없음)
```

## 데이터 출처

### 출처별 정리

| 출처 | 로그인 | 가져온 것 | 도구 | 수집일 · 결과 | 다시 모으는 주기 |
|---|---|---|---|---|---|
| 2026 소프트웨어학과 로드맵 이미지 (학과 홈페이지 > 교육 > 학사과정 > 로드맵, 노션 1120 회의록에도 첨부) | 없음 | 과목명, 구분(교양·기초필수·전공코어·전공심화·학석공통 등), 로드맵 학년·학기 | 사람이 옮겨 적음 | 76과목 → `seed_courses_2026.csv` | 로드맵이 바뀔 때 |
| 노션 "교과목 커버리지"·"SW-MBTI" 페이지 (팀 분류) | — | 분야 태그(`field_main`), 공통·이론(`modifier`) | 사람이 옮겨 적음 | 46과목 분야 태그 + 나머지 공통·이론·빈칸 | 팀 분류가 바뀔 때 |
| 학과 홈페이지 교육과정 ([학사](https://cse.skku.edu/cse/dept_curriculum.do) · [대학원](https://cse.skku.edu/cse/grad_curriculum.do)) | 없음 | 학수번호, 과목명, 학점, 영역, 학위, 이수학년, 개설여부, 교과목 개요(2~3줄) | `homepage/homepage_curriculum.py` | 2026-11-28 · 131과목 읽음, 로드맵 76과목 중 73과목 연결 | 학기마다 (**주 출처**) |
| GLS 학사과정·대학원-교육과정 | 직접 로그인 | 학수번호, 교과목명, 배정학점, 영역구분, 이수구분, 이수학년, 과목구분 | `gls/gls_curriculum.py` | 2026-11-29 · 학사 60과목이 홈페이지와 모두 같음, 로드맵 학수번호 65개가 홈페이지 값과 모두 같음 | 교차 확인용, 필요할 때 |
| GLS 수업계획서 | 직접 로그인 + 직접 클릭 | 학년도/학기, 교과목명(학수번호), 선이수과목, ABEEK 영역구분·인증구분 | `gls/gls_prereqs.py` | 2026-11-29 · 2026-1 계획서 54개(40과목) + 2026-2 계획서 60개(45과목), 합쳐서 58과목. 선이수과목이 적힌 과목 17개 | 1년에 한 번 (8월쯤, 1·2학기 계획서) |
| [소프트웨어학과·컴퓨터공학과 학사과정 졸업평가 지침 전문 개정안(25.06.01) PDF](https://cse.skku.edu/_res/cse/etc/cse_com_grad_evaluation_terms_250601.pdf) + [학과 홈페이지 '학사과정-졸업요건'](https://cse.skku.edu/cse/dept_require.do) 학번별 표 | 없음 | 학번·복수전공 진입 시기별 졸업평가 항목(연구논문/작품, 인턴십, 산학협력프로젝트, 1만라인프로젝트, 캡스톤설계프로젝트, 전공코어 기초필수), 세부 기준, 관련 학수번호, 면제 | 사람이 옮겨 적음 | 2026-12-01 · 11개 규칙 → `db/graduation_requirements.*` | 지침이 개정될 때 (부칙에 시행일) |
| [학생성공센터 SKKU 비교과 가이드](https://studentsuccess.oopy.io/17091056-74bf-806d-8ba8-de94fd3d2466) (비교과, 챌린지스퀘어 프로그램 안내) | 없음 | 제목, 운영기간, 수강신청 상태, 참여대상, 핵심역량, 주관부서, 신청 시작일·마감일, 원본페이지 링크, 신청방법, 키워드, 본문(접속 정보·연락처 줄 제외) | `studentsuccess/studentsuccess_activities.py` | 2026-12-01 · 학부 열 63개 중 56개(학부·진행 중/시작 전·마감 전) → `db/activities_undergrad.*` | 주 1회 (1128 회의: 챌린지스퀘어 갱신 주기 약 1주) |

- 교수님 자문은 DB 에 넣지 않는다. 추천 결과를 검증하는 정답 자료로만 쓴다 (1128 전체 회의).
- `course_tags` 테이블은 만들어만 두었고 비어 있다.

### `courses` 칸별 출처

| 칸 | 출처 | 비고 |
|---|---|---|
| `name`, `category`, `roadmap_year`, `roadmap_term` | 로드맵 이미지 | |
| `field_main`, `modifier` | 팀 분류 (노션) | 분야 코드 **A/S/W/X** (A AI·빅데이터, S 시스템, W Web·앱, X 보안). 1128 회의 확정에 따라 12/1 에 E→S, C→X 로 바꿈 |
| `course_code`, `credits` | 학과 홈페이지 | 홈페이지에 없던 3과목은 GLS 2026-2 수업계획서 목록에서 학수번호를 직접 확인 (12/1): 프로그래밍기초와실습(C) DASF004, 공학컴퓨터프로그래밍(C++) DASF003, 컴퓨터공학세미나 CSE3036. 이 3과목의 학점(3·3·1)도 같은 목록에서 확인해 `courses_2026_gls.csv` 에 적었다 (`courses_2026_upsert.sql` 에는 학점이 없다. Supabase 에는 12/1 에 직접 넣음. DB 를 새로 만들면 이 파일 값으로 채울 것) |
| `description` | 학과 홈페이지 교과목 개요 | `description_source` 에 읽은 페이지 주소 |
| `homepage_offered` | 학과 홈페이지 개설여부 (Yes/No) | 원본 값 그대로, 바꾸지 않는다. 2026-1·2026-2 계획서가 있는 58과목이 모두 Yes 였고 No 는 없었다 → '2026학년도 개설' 로 보인다 (확정 아님) |
| `offered_status`, `offered_term`, `offered_source` | GLS 수업계획서 (그 학기) | 기준 학기의 계획서가 있으면 confirmed, 없으면 not_offered. 아래 '개설여부' 절 |
| `input_method`, `source`, `collected_at` | 수집 기록 | 홈페이지 값이 들어간 줄은 `crawl`, 나머지는 `manual`. `source` 에 출처 이름을 이어 적음 |

### 선이수과목 (`course_prerequisites`)

- 출처는 GLS 수업계획서의 선이수과목 칸뿐이다 (교육과정 표·홈페이지에는 없음).
- 양식이 두 가지다: 공학인증 양식 **선이수과목**(36개) / 일반 양식 **선이수과목(권장)**(24개). 어느 칸에서 읽었는지 `prerequisite_label` 에 남긴다.
- 분반마다 다르게 적힌 과목이 있다 (예: 컴퓨터구조개론 "C Programming, System Programming" / "논리회로"). 교수님이 자유롭게 적어서 영어나 분야 이름으로 적힌 경우도 있다.
- 그래서 원문을 사람이 보고 과목에 연결한다. `prereqs_2026-*_premapping.csv` 는 연결 전 원문(도구 결과 그대로)이다.
- `prereqs_2026_mapping.csv` 는 1·2학기 원문을 합친 연결표다 (2026-11-29 확정). 같은 과목·같은 선수과목은 한 줄로 합치고, 어느 학기·분반에 적혔는지(`terms_sections`)와 원문(`original_text`), 연결/제외 결정과 이유(`decision`, `reason`)를 남겼다.
  - **연결 30줄**: 이름이 같거나 원문에 과목명이 있는 23줄 + 원문을 보고 판단한 7줄
  - **제외 13줄**: 과목이 아니라 능력(예: C Programming), 같은 분반 안의 중복, 수학 등 courses 표에 없는 과목, 대학원 과목
- `course_prerequisites_2026.sql` 이 연결 30줄을 `course_prerequisites` 에 넣는다. `source` 칸에 학기·분반과 원문을, `label` 칸에 계획서 칸 이름(선이수과목 / 선이수과목(권장))을 넣는다. 권장을 필수와 같이 볼지는 팀이 정하므로 구분만 남긴다.
- **분반마다 적힌 선수과목이 다르다.** 어느 분반이라도 적었으면 연결하고, `listed_sections`(적은 분반 수)와 `read_sections`(그 과목에서 읽은 분반 수)를 함께 넣는다. 30쌍 중 읽은 분반이 모두 적은 것은 10쌍이고(대부분 분반을 1개만 읽은 과목), 20쌍은 일부 분반만 적었다 (예: 운영체제 ← 시스템프로그램 1/4, 자료구조개론 ← 프로그래밍기초와실습(C) 1/6). `read_sections` 는 실제 전체 분반 수가 아니라 우리가 열어 본 계획서 수다.
- 그래서 **선수과목을 추천 후보에서 빼는 기준으로 쓰지 말고, 추천 이유에 '일부 분반은 ○○ 선이수를 권장' 처럼 안내하는 데 쓰자고 제안한다** (팀 결정 필요). 그대로 필터로 쓰면 대부분 분반에 선수과목이 없는 과목도 추천에서 빠진다.
- 교양 2과목(프로그래밍기초와실습(C) DASF004, 공학컴퓨터프로그래밍(C++) DASF003)은 과목명으로 연결한다. 학수번호는 GLS 2026-2 수업계획서 목록에서 확인했다 (12/1. DASF003 은 그 전에 공학교육혁신센터 안내(2023)에서도 확인).
- 2026년 1·2학기 모두 계획서가 없었던 로드맵 33과목(대부분 학석공통·전공심화)은 선이수과목을 확인하지 못했다.

### 팀 확인이 필요한 것

- 추천 후보 범위: 로드맵 76과목만인지, 교육과정 전체인지
- "선이수과목(권장)" 을 필수 선이수와 같이 볼지 (`course_prerequisites.label` 로 구분해 둠)
- 선수과목을 추천 후보에서 빼는 데 쓸지, 안내로만 쓸지 (분반마다 달라 안내로 쓰는 것을 제안. `listed_sections`/`read_sections` 로 기준을 정할 수 있음)
- 학부생 수강 가능 여부: ESW7001~7008 (GLS 2026 소프트웨어융합대학 교육과정에 없음), ESW5067·5068 (홈페이지 학위가 석사/박사 → 12/1 결정: 빼지 않고 학석연계과정 메모)
- 홈페이지 개설여부의 기준 (2026학년도 개설로 보이지만 확정 아님. 추천에는 `offered_status` 를 쓰므로 급하지 않음)
- ABEEK(공학인증) 구분을 추천에 쓸지 (지금은 저장만)

## Supabase 사본 (`db/supabase_courses.json`, `db/supabase_course_prerequisites.json`)

깃의 다른 파일은 재료(로드맵·홈페이지 수집·GLS·손으로 확인한 값)로 나뉘어 있고, 합쳐진 완성본은 Supabase 에만 있다. 웹은 아직 Supabase 에서 과목을 직접 읽지 않고 빌드할 때 깃 파일을 넣어 쓰므로, **웹은 재료 파일 대신 이 사본을 가져간다.**

- 내용: Supabase `courses` 76행의 모든 칸(학수번호, 학점, 분야, 메모, 개요, `homepage_offered`, 2026-2 `offered_status`·`offered_term`·`offered_source`, 출처)과 `course_prerequisites` 30쌍. 칸 이름은 Supabase 와 같다.
- 파일 맨 위 `exported_at` 이 내보낸 시각이다. 이 시각 뒤에 Supabase 를 고쳤다면 사본이 오래된 것이다.
- **Supabase 를 고친 뒤 다시 만드는 법** (키는 anon 키만, 환경변수로만 넣고 파일·깃에 남기지 않는다):
  ```bash
  cd backend/crawler
  export SUPABASE_URL=https://<project-ref>.supabase.co
  export SUPABASE_ANON_KEY=<anon 키>
  python export_supabase.py ../db
  ```
- 첫 버전(12/1)은 작업 환경에서 Supabase API 에 접속할 수 없어, 깃 원본으로 같은 행을 만든 뒤 Supabase 에서 계산한 지문(md5, 모든 행·모든 칸)과 **완전히 같은지 확인**하고 저장했다. `export_supabase.py` 를 처음 돌리면 `exported_at` 줄만 바뀌어야 정상이다.
- 웹이 Supabase 에서 직접 읽게 바뀌면 이 사본은 필요 없어진다.

## 개설여부 (`courses.offered_status`, `db/courses_offered_2026-2.*`)

12/1 팀 결정: 추천에 쓰는 개설여부는 **현재 학기(지금은 2026-2) 기준**이다. 학과 홈페이지 개설여부(Yes/No)는 1·2학기를 합친 학년도 기준으로 보여서, 1학기에만 열린 과목도 Yes 다.

- 규칙: 그 학기 **GLS 수업계획서가 있으면 `confirmed`**, 학수번호가 있는데 **계획서가 없으면 `not_offered`**, 학수번호가 없으면 `unconfirmed`. 수업계획서는 실제로 열린 분반마다 올라오므로 '계획서 있음 = 개설' 로 본다.
- 2026-2 결과 (로드맵 76과목): **confirmed 36 / not_offered 40 / unconfirmed 0**

| 구분 | 과목 수 | `offered_status` |
|---|---|---|
| 홈페이지 Yes + 2026-2 계획서 있음 | 33 | confirmed |
| 홈페이지에 없음 + GLS 2026-2 계획서 목록에서 직접 확인 (DASF004, DASF003, CSE3036) | 3 | confirmed |
| 홈페이지 Yes + 2026-1 계획서만 있음 | 7 | not_offered |
| 홈페이지 No (2026 계획서 없음) | 33 | not_offered |

- 2026-1 에만 열린 7과목: SWE2020 컴퓨터개론, SWE3023 소프트웨어특강1, SWE2023 JAVA프로그래밍실습, SWE3047 모바일앱프로그래밍실습, SWE3031 네트워크프로젝트, ESW4004 분산컴퓨팅원론, ESW7004 AI및데이터기밀연산특론
- `offered_term` 에 기준 학기(`2026-2`), `offered_source` 에 과목마다 근거를 적었다. `courses_offered_2026-2.csv` 에는 홈페이지 값과 2026-1·2026-2 계획서 유무(`syllabus_2026_1`, `syllabus_2026_2`)도 함께 있다.
- `homepage_offered` 는 원본 기록이라 바꾸지 않았다. 웹·AI 는 개설여부로 `offered_status` 를 읽는다.
- 계획서가 없다고 100% 미개설은 아니다 (계획서를 늦게 올렸거나 다른 학수번호로 열린 경우). 7과목은 같은 학수번호로 2026-1 계획서를 찾았으므로 검색 누락은 아니다.
- **다음 학기에 바꾸는 법**: 그 학기 수업계획서를 `gls/gls_prereqs.py` 로 읽은 뒤
  `cd backend/crawler && python offered_status.py ../db/roadmap_2026_with_homepage.csv --term 2027-1 --syllabus ../db/prereqs_2027-1_premapping.csv --csv ../db/courses_offered_2027-1.csv --sql ../db/courses_offered_2027-1.sql`
  (도구로 읽지 않고 직접 확인한 과목은 `--manual 학수번호 --manual-source "출처"` 로 더한다) → 만들어진 SQL 을 Supabase 에서 실행.

## 졸업요건 데이터 (`db/graduation_requirements.*`, `db/graduation_summary.*`)

- 출처: [학과 졸업평가 지침 전문 개정안(25.06.01) PDF](https://cse.skku.edu/_res/cse/etc/cse_com_grad_evaluation_terms_250601.pdf) (학과 홈페이지 졸업요건 페이지의 초록색 버튼으로 받는 파일)와 [학과 홈페이지 졸업요건 페이지](https://cse.skku.edu/cse/dept_require.do). 줄마다 `source`·`source_url`(페이지)·`source_doc_url`(PDF)·`collected_at` 에 적어 두었다.
- 학과 졸업평가 지침(2025-06-01 시행)의 '졸업평가 대상 및 이수 내용'을 학번(입학년도)·복수전공 진입 시기별로 한 줄씩 옮겼다. 지침에 없는 값은 넣지 않았다.
- 우리 서비스 대상(24학번 이후 원전공)에 해당하는 규칙: `intern_major_2022~`, `industry_major_2022~`, `10k_major_2024~`, `corebasic_major_2024~`.
- `course_codes` 는 `courses.course_code` 와 같은 학수번호라서 과목과 이어 볼 수 있다 (예: 1만라인프로젝트 지정 5과목 중 2과목 이상).
- **학과 확인이 필요한 2가지**: ① 1만라인프로젝트 규정이 '2024학번 이전'(B 이상)·'2024학번 이후'(이수만)로 적혀 2024학번이 겹친다 → 전공코어 기초필수가 '2024학번부터 적용'인 것에 맞춰 2024학번은 '이후'로 넣었다. ② 지침에 산학협력프로젝트 학수번호가 없어 로드맵의 `SWE2028`(1학점)을 넣었는데, 2024-04 학과 안내 PDF에는 다른 번호(SWE2017·SWE2025 등)가 있다.
- 총 이수학점·교양·3품 같은 학교 전체 졸업학점 기준은 들어 있지 않다 (공식 출처를 아직 못 구함).
- 명세서 7장의 15개 표에는 없는 새 표다 → 7장에도 추가해야 한다.

### 요약 표 `graduation_summary` (웹 형식)

웹 마이그레이션 `20261201000400_graduation_requirements.sql` 과 같은 열로 맞춘 요약이다 (12/1 팀 결정에 따라 24학번 이후 1줄). 표 이름만 `graduation_summary` 로 했다 (`graduation_requirements` 는 위 상세 규칙 표 이름이라 겹치지 않게). 세부 조건(지정 과목, 최소 학점, 면제)은 상세 표 `graduation_requirements` 에만 있다.

| entry_year_from | entry_year_to | core_required | foundation_included | advanced_required | internship_required |
|---|---|---|---|---|---|
| 24 | (없음) | 7 | true | 11 | true |

- 학번은 뒤 2자리 (24 = 2024학번). `entry_year_to` 가 비어 있으면 상한 없음.
- `core_required`·`advanced_required` = 전공코어·전공심화 이수 **과목 수**. 팀 결정(코어 7, 심화 11)이고, 2025학년도 학위과정별 학점이수표(요람 229~230쪽, [ibook](https://ibook.skku.edu/Viewer/9Z7PQRUQAWJY))의 전공코어 21·전공심화 33학점을 3학점 과목으로 나눈 값과 같다.
- `foundation_included` = 기초필수 4과목(SWE2015, SWE2001, SWE2016, SWE3005)이 코어 7개에 포함된다 (팀 결정, 확정). 자유 선택 코어 = 7 - 4 = 3.
- `internship_required` = 졸업평가 인턴십이 필요한지 (true/false). 웹 마이그레이션은 글자(text)였지만 백엔드 담당 판단으로 true/false 로 바꿨다. 인턴십 내용은 `notes` 와 상세 표 `intern_major_2022~` 에 있다.
- 참고: GLS 학적/개인영역 > 졸업자가진단 > 졸업요건충족현황조회의 기준학점은 코어 33·심화 21학점으로 학점이수표와 반대다. 학과 확인이 필요하다.
- 만들기: `cd backend/crawler && python build_graduation_summary.py ../db` (상세 표에 근거 규칙이 있는지 확인한 뒤 CSV·SQL 을 쓴다)
- 예전 4줄 형식(학번 구간별, 학점 기준)과 열이 달라서 SQL 은 표를 지우고 다시 만든다.

## 1. Supabase 에 테이블 만들기 (처음 한 번)

팀 프로젝트: 조직 `KingoZeta`, 프로젝트 `kingozeta`, 지역 Seoul (2026-11-29 생성). 'Grant API access to new tables automatically' 는 끄고, 'Enable RLS on new tables automatically' 는 켜고 만들었다.

1. supabase.com → 팀 프로젝트 열기
2. 왼쪽 **SQL Editor** → New query
3. `db/schema_courses.sql` 내용을 붙여 넣고 **Run** → 테이블 3개 + RLS(누구나 읽기) + 읽기 권한(GRANT select)
4. 새 query 에 `db/courses_2026_upsert.sql` 내용을 붙여 넣고 **Run** → `courses` 에 로드맵 76행 (학수번호 76행, 학점·개요 73행)
5. 확인: 새 query 에 `select count(*) from public.courses;` 를 Run 해서 76 이 나오면 정상. 왼쪽 **Table Editor** → `courses` 에서 표로 봐도 된다
6. 새 query 에 `db/course_prerequisites_2026.sql` 내용을 붙여 넣고 **Run** → 마지막 줄 결과가 30 이면 정상 (선수과목 30쌍)
- 이미 표를 만든 DB 라면 먼저 `db/migrate_courses_field_asxw.sql` 을 한 번 실행해 분야 코드 제약을 A/S/W/X 로 바꾼다 (안 하면 4번 upsert 가 S·X 값에서 실패한다).
7. 새 query 에 `db/graduation_requirements.sql` 내용을 붙여 넣고 **Run** → `graduation_requirements` 표 생성 + 11행. 확인: `select count(*) from public.graduation_requirements;` → 11
   이어서 `db/graduation_summary.sql` 을 **Run** → `graduation_summary` 표 생성 + 1행 (마지막 줄 결과 1)
8. 새 query 에 `db/courses_offered_2026-2.sql` 내용을 붙여 넣고 **Run** → 마지막 줄 결과가 confirmed 36 / not_offered 40 이면 정상 (2026-2 개설여부)

- `courses_2026_upsert.sql` 은 `roadmap_2026_with_homepage.csv` 에서 만든다: `cd backend/crawler && python to_sql.py ../db/roadmap_2026_with_homepage.csv --catalog ../db/homepage_courses_all.json > ../db/courses_2026_upsert.sql`
- 여러 번 실행해도 안전하다 (같은 과목은 덮어씀). `seed_courses_2026.sql` 은 학수번호 없는 예전 시드라 따로 넣지 않아도 된다.
- 웹 API(anon/authenticated)는 **읽기만** 가능하다. 데이터 추가·수정은 대시보드 SQL Editor 에서 한다.
- DB 비밀번호와 `service_role` 키는 깃·카톡·노션에 올리지 않는다. 프론트엔드에는 `anon` 키만 `.env` 로 쓴다.

> 무료 프로젝트는 일주일 동안 사용이 거의 없으면 자동으로 일시정지된다. 통합·발표 전에 대시보드에서 켜져 있는지 확인할 것.

## 2. 수집 준비

### 처음 한 번: 가상환경 만들기 (Ubuntu / WSL 기준)

저장소 맨 위 폴더에서:

```bash
sudo apt install -y python3-venv           # 가상환경 기능이 없으면 먼저 설치
python3 -m venv .venv
source .venv/bin/activate                  # 줄 앞에 (.venv) 가 보이면 성공
pip install -r backend/crawler/requirements.txt
python -m playwright install chromium
```

브라우저가 안 뜨고 라이브러리 오류가 나면 `sudo .venv/bin/python -m playwright install-deps` 를 실행한다.

### 다음부터: 가상환경 켜기

```bash
cd ~/2026fall_41class_team1                # 저장소 위치
source .venv/bin/activate
```

`git` 명령은 가상환경을 켜지 않아도 된다. 끌 때는 `deactivate` 또는 터미널을 닫는다.

## 3. 학과 홈페이지에서 수집 (기본)

```bash
cd backend/crawler/homepage
python homepage_curriculum.py
cat out/homepage_report.txt
```

- 로그인 없이 학사과정(`dept_curriculum.do`)과 대학원과정(`grad_curriculum.do`)을 차례로 읽는다. 한 쪽에 30과목씩이라 쪽을 넘기며 읽고, 쪽마다 1초 쉰다.
- 결과: `out/homepage_courses.csv·json` (홈페이지 전체 과목 + 개요), `out/roadmap_with_homepage.csv·json` (로드맵 76과목 줄에 홈페이지 값을 붙인 결과 → `db/roadmap_2026_with_homepage.*` 로 복사), `out/homepage_report.txt`
- 같은 이름이 학사·대학원에 다른 학수번호로 있으면(예: 정보보호개론 SWE3025 / ESW4020) 로드맵 구분이 학석공통이면 대학원 쪽을 쓴다.
- 저장 전에 이메일·전화번호·10자리 숫자 모양을 검사해서 있으면 저장하지 않는다.

## 4. GLS 교육과정 표 읽기 (필요할 때만, 직접 로그인)

```bash
cd backend/crawler/gls
python gls_curriculum.py
```

1. 브라우저가 뜨면 **직접 로그인**하고 수업영역 > 교육과정 > 학사과정-교육과정 에서 '조회'를 누른다.
2. 터미널에서 Enter → 교육과정 표를 읽는다 (아직 저장하지 않음). 스크롤해서 새 과목이 보이면 Enter 를 또 누른다.
3. 다 읽었으면 `q` → 개인정보 검사를 통과하면 그때 한 번만 저장한다.
4. 정보광장에서 **직접 로그아웃**한다.

- 결과: `out/gls_courses.csv`, `out/gls_roadmap_merged.csv`, `out/gls_report.txt`
- 읽는 것: 머리글에 '학수번호'와 '교과목명'이 함께 있는 표의 학수번호·교과목명·배정학점·영역구분·이수구분·이수학년·과목구분 칸만. 다른 표(이름·학번 영역, 다른 탭)는 브라우저 밖으로 꺼내지 않는다.
- 저장하지 않는 것: 비밀번호, 쿠키·로그인 상태, 화면 캡처·HTML, 페이지 주소, 원본 표(raw).
- 자동·주기 실행용이 아니다. 예약 실행(작업 스케줄러, GitHub Actions 등)에 넣지 않는다.

## 5. GLS 수업계획서에서 선이수과목 읽기 (1년에 한 번, 직접 로그인)

```bash
cd backend/crawler/gls
python gls_prereqs.py           # 학기는 계획서 창의 '학년도/학기' 칸에서 읽음
```

1. 브라우저가 뜨면 **직접 로그인** → 수업영역 > 수업계획서 > 수업계획서조회 → 학기 선택 → 조회
2. 과목의 돋보기를 **직접 눌러** 계획서 창을 연다 → 터미널에서 Enter → 창을 닫고 다음 과목 … (과목당 분반 1개면 충분)
3. 다 했으면 `q` → 개인정보 검사를 통과하면 그때 한 번만 저장
4. 정보광장에서 **직접 로그아웃**

- 읽는 칸: 계획서 창의 `학년도/학기`, `교과목명(학수번호)`, `선이수과목`(일반 양식은 `선이수과목(권장)`), 공학인증 양식의 ABEEK `영역구분`·`인증구분` **만** (교과목명(학수번호)는 교과목명·학수번호·분반으로 나눈다). 담당교수·연락처·이메일·핸드폰·강의실·강의 내용 등은 읽지 않는다.
- `prerequisite_label` 칸에 어느 칸에서 읽었는지(선이수과목 / 선이수과목(권장))를 남긴다. 권장을 필수와 같이 볼지는 팀이 정한다. ABEEK 값은 저장만 하고 추천에는 아직 쓰지 않는다.
- 결과: `out/gls_prereqs_<학기>.csv` (선이수과목 한 줄에 하나, 홈페이지 과목 목록에서 학수번호를 찾아 붙임), `out/gls_prereqs_<학기>_report.txt`
- `match` 칸: `exact` 이름이 같음 / `prefix_check` 앞부분만 같음(예: '자료구조' → 자료구조개론, **사람이 확인**) / `none` 못 찾음(교양 과목 등, **사람이 확인**) / `no_prereq` 선이수과목 없음
- 1·2학기에만 열리는 과목이 있으므로, 가장 최근 1학기와 2학기 계획서를 둘 다 본다 (학기를 바꿔 두 번 실행하면 학기별 파일이 따로 생긴다).
- 개인정보 모양이 보이면 그 계획서는 화면에 값을 보여 주지 않고 기록하지 않는다.

## 6. 학생성공센터 비교과 가이드에서 비교과 수집 (주 1회, 로그인 없음)

```bash
cd backend/crawler/studentsuccess
python studentsuccess_activities.py --only <상세 페이지 주소>   # 처음: 한 페이지만 읽어 칸이 잘 읽히는지 확인
python studentsuccess_activities.py --limit 3                # 학부 열에서 3개만 열어 보기
python studentsuccess_activities.py                          # 전체
cat out/activities_report.txt
```

- 챌린지스퀘어는 킹고 로그인이 필요하지만, 학생성공센터가 같은 프로그램을 공개 페이지(노션 기반 oopy 사이트)에 정리해 둔다. 노션 Term project 의 Structure > 비교과에도 이 사이트가 링크돼 있다.
- robots.txt: 전체 허용(`/_private/` 만 제외), 쉬는 시간 지정 없음. sitemap.xml 에는 첫 화면만 있어서 목록 페이지를 직접 연다.
- 목록 페이지의 '신청 중인 비교과 프로그램 리스트' 보드에서 **'학부' 열의 카드만** 읽는다(열 안의 '더보기'를 끝까지 누름). 목록 페이지 전체에는 지난 프로그램·달력 등 링크가 800개 넘게 있어서 열로 거른다. 카드는 링크가 아니라서 카드를 하나씩 눌러 상세 페이지 주소를 확인한다(카드 속성에 페이지 ID가 있으면 누르지 않음). 보고서에 열 머리칸 숫자(예: 학부 63)와 모은 개수를 같이 적는다.
- 상세 페이지는 하나씩 연다(페이지마다 1.5초 쉼). 칸이 없는 안내 페이지는 건너뛴다.
- 본문은 텍스트로 저장하되 회의 ID·암호, 화상회의 링크, 이메일·전화번호, 문의·담당자 줄은 지운다. 이미지는 저장하지 않는다.
- 결과: `out/activities_undergrad.csv·json` (참여대상에 학부가 있고, 상태가 '진행 중'·'시작 전'이고, 마감이 안 지난 것 → AI팀에 넘길 후보), `out/activities_all.json` (대학원·완료 포함 전체, 확인용), `out/activities_report.txt`
- 학교 전체 프로그램이라 소프트웨어와 관계없는 것도 섞여 있다. 학생에게 맞는 활동을 고르는 건 AI(GPT) 단계에서 한다.
- 사이트에서 '진행 중'으로 둔 채 행사 날짜가 지난 글(마감일 칸이 빈 글)이 일부 섞여 있다. 일부러 걸러내지 않았다(팀 결정, 12/1). AI 에 넘길 때 `collected_at`·`apply_end`·`period`·본문 날짜를 보고 지난 활동은 추천하지 않도록 한다.
- 확인한 결과만 `db/activities_undergrad.csv·json` 으로 복사해서 올린다 (`out/` 은 커밋되지 않음).
- 화면 구조가 바뀌어 칸이 비면 `--show` 로 창을 보거나 `--debug-page` 로 `out/debug_page.txt` 를 만들어 확인한다.

## 개인정보·보안 규칙

- 로그인이 필요한 페이지는 자동으로 수집하지 않는다. 주기 수집은 공개된 학과 홈페이지와 학생성공센터 비교과 가이드만 한다.
- GLS 는 사람이 직접 로그인할 때만 읽는다. 비밀번호를 코드·파일·`.env`·GitHub Secrets 어디에도 넣지 않는다.
- 쿠키를 저장하지 않는 새 브라우저를 쓰고, 쪽을 넘길 때마다 1초 쉰다.
- 저장 전에 이메일·전화번호·10자리 숫자(학번) 모양을 검사해서(`privacy.py`) 있으면 아무것도 저장하지 않는다. 교수 연락처 같은 칸은 수집하지 않는다.
- `out*/`, `raw*/` 는 `.gitignore` 에 들어 있어 커밋되지 않는다. 팀에 공유할 결과는 `db/` 로 복사해서 올린다.

> 참고: 11/24 에는 예전 도구(`gls_capture.py` + `normalize.py`)로 GLS 교육과정을 읽었다(로드맵 56과목, 홈페이지 값과 모두 같음). 예전 도구는 화면의 모든 표를 `raw/` 에 저장했기 때문에 `gls_curriculum.py` 하나로 바꿨다. 예전 도구를 쓴 컴퓨터에 `backend/crawler/gls/raw/` 가 남아 있으면 지운다.
