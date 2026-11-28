# 교과목 DB + 교육과정 수집 도구

담당: 김규성 (백엔드). KingoZeta 교과 추천에 쓰는 교과목 DB 를 Supabase 에 만들고, 학과 홈페이지(cse.skku.edu) 교육과정에서 학수번호·개설 여부·교과목 개요를 채운다. 로그인이 필요한 교내 시스템(GLS)은 자동·주기 수집하지 않는다(디자인 명세서 9.4). GLS 교육과정 표는 필요할 때 사람이 직접 로그인해서 한 번 읽는 도구(`gls/`)만 둔다.
`db/schema_courses.sql` 은 팀 검토 전 **초안**이다.

```
backend/
├─ db/
│  ├─ schema_courses.sql       # 테이블 만들기 (courses, course_prerequisites, course_tags)
│  ├─ seed_courses_2026.csv    # 2026 로드맵 76과목 (과목명·구분·학년·학기·분야 태그)
│  ├─ seed_courses_2026.sql    # 위 CSV 를 넣는 INSERT 문
│  ├─ courses_2026_gls.csv/.sql   # 로드맵 76과목 + 11/24 GLS 교육과정 학수번호 (56/76)
│  ├─ roadmap_2026_with_homepage.csv/.json  # 로드맵 76과목 줄에 홈페이지 학수번호·개설 여부·개요를 붙인 것 (73/76)
│  └─ homepage_courses_all.json        # 홈페이지 교육과정 전체 131과목 + 개요 (AI 프롬프트용)
└─ crawler/
   ├─ requirements.txt
   ├─ course_names.py          # 과목명 비교 규칙 (띄어쓰기·괄호 무시, 네트웍=네트워크 등)
   ├─ to_sql.py                # courses 형식 CSV → Supabase INSERT 문
   ├─ privacy.py               # 저장 전 개인정보 검사 (이메일·전화번호·학번 모양) — 공용
   ├─ gls/
   │  ├─ gls_curriculum.py     # GLS 교육과정 표 읽기 (사람이 직접 로그인, 결과 파일만 저장)
   │  └─ gls_prereqs.py        # GLS 수업계획서의 선이수과목 칸만 읽기 (사람이 직접 로그인·계획서 열기)
   └─ homepage/
      └─ homepage_curriculum.py  # 학과 홈페이지 교육과정 표 + 교과목 개요 수집 (로그인 없음)
```

## 데이터 출처

| 항목 | 출처 | 상태 |
|---|---|---|
| 과목명, 구분(기초필수·전공코어·전공심화·실험실습·학석공통 등), 로드맵 학년·학기 | 2026 소프트웨어학과 로드맵 이미지 (노션 1120 회의록) | 시드에 들어 있음 |
| 분야 태그 A/E/W/C, 공통·이론 | 노션 "교과목 커버리지"·"SW-MBTI" 페이지의 팀 분류 | 시드에 들어 있음 (팀 임시 분류) |
| 학수번호, 학점, 이수학년, 개설 여부, 교과목 개요 | 학과 홈페이지 학사과정·대학원과정 교육과정 (cse.skku.edu) | `homepage/` 로 수집. 로드맵 76과목 중 73과목 연결 (못 찾음: 교양 2, 컴퓨터공학세미나) |
| 개설 여부의 기준 학기 | 홈페이지에 설명 없음 | **확인 필요** (`homepage_offered` 는 홈페이지 값 그대로) |
| 학수번호 (교차 확인) | GLS 학사과정-교육과정 (로그인 필요) | `gls/` 로 필요할 때 수동 실행. 11/24: 56과목, 홈페이지 값과 모두 같음 |
| 선이수과목 | GLS 수업계획서의 '선이수과목' 칸 (교육과정 표·홈페이지에는 없음) | `gls/gls_prereqs.py` 로 1년에 한 번 수동 수집 |
| 추천 점수용 태그, 교수님 우선순위 | 교수님 자문 | `course_tags` 테이블만 만들어 둠 |

## 1. Supabase 에 테이블 만들기 (처음 한 번)

팀 프로젝트: 조직 `KingoZeta`, 프로젝트 `kingozeta`, 지역 Seoul (2026-11-29 생성). 'Grant API access to new tables automatically' 는 끄고, 'Enable RLS on new tables automatically' 는 켜고 만들었다.

1. supabase.com → 팀 프로젝트 열기
2. 왼쪽 **SQL Editor** → New query
3. `db/schema_courses.sql` 내용을 붙여 넣고 **Run** → 테이블 3개 + RLS(누구나 읽기) + 읽기 권한(GRANT select)
4. 새 query 에 `db/courses_2026_upsert.sql` 내용을 붙여 넣고 **Run** → `courses` 에 로드맵 76행 (학수번호·학점·개요 73행)
5. 왼쪽 **Table Editor** → `courses` 에서 확인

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

## 개인정보·보안 규칙

- 로그인이 필요한 페이지는 자동으로 수집하지 않는다. 주기 수집은 공개된 학과 홈페이지만 한다.
- GLS 는 사람이 직접 로그인할 때만 읽는다. 비밀번호를 코드·파일·`.env`·GitHub Secrets 어디에도 넣지 않는다.
- 쿠키를 저장하지 않는 새 브라우저를 쓰고, 쪽을 넘길 때마다 1초 쉰다.
- 저장 전에 이메일·전화번호·10자리 숫자(학번) 모양을 검사해서(`privacy.py`) 있으면 아무것도 저장하지 않는다. 교수 연락처 같은 칸은 수집하지 않는다.
- `out*/`, `raw*/` 는 `.gitignore` 에 들어 있어 커밋되지 않는다. 팀에 공유할 결과는 `db/` 로 복사해서 올린다.

> 참고: 11/24 에는 예전 도구(`gls_capture.py` + `normalize.py`)로 GLS 교육과정을 읽었다(로드맵 56과목, 홈페이지 값과 모두 같음). 예전 도구는 화면의 모든 표를 `raw/` 에 저장했기 때문에 `gls_curriculum.py` 하나로 바꿨다. 예전 도구를 쓴 컴퓨터에 `backend/crawler/gls/raw/` 가 남아 있으면 지운다.
