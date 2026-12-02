# Decision: 백엔드 데이터의 완성본은 Supabase, 깃은 재료·기록·백업

**Date:** 2026-12-02
**Status:** proposed (백엔드 김규성 제안, 팀 확인 필요)

## Context

과목 데이터가 깃 여러 파일(로드맵 입력, 홈페이지·GLS 크롤링 결과, 사람이 입력한 값)에 재료로 흩어져 있고, 합쳐진 값은 Supabase 에만 있었다. 웹·AI 는 과목을 Supabase 에서 읽지 않고 깃 파일을 빌드에 넣어 쓰기 때문에, 어느 쪽이 기준인지 정해 둘 필요가 생겼다. 12/2 에 웹용 Supabase 세팅(사용자 기록 표, AI 함수)이 끝났다.

## Decision

- 과목·선수과목·졸업요건의 **완성본은 Supabase** 다.
- 깃에는 재료(크롤링 결과, 사람이 입력한 값), Supabase 를 다시 만드는 SQL, Supabase 사본(`backend/db/supabase_courses.json`, `supabase_course_prerequisites.json`)을 둔다.
- 크롤링 결과 파일은 손으로 고치지 않는다. 사람이 입력한 값은 따로 파일에 두고 출처를 적는다.
- Supabase 를 바꾸면 깃에도 남긴다 (깃 SQL 을 먼저 고쳐 실행하거나, 바꾼 뒤 사본을 다시 만든다).
- Supabase 는 백엔드 담당 한 명이 바꾼다.
- (임시) 웹·AI 는 과목 데이터를 빌드할 때 Supabase 에서 받아 간다 (12/2 변경, 처음 제안은 깃 사본에서 가져가기였음). 발표(12/11) 전에는 Supabase 를 직접 읽게 바꾸지 않는다 (코드 변경이 크고, 과목 데이터는 학기에 한 번 바뀌는 정도라서). 최종 구조가 아니며, 직접 읽게 바뀌면 사본은 백업 역할만 남는다.
- 예외: 비교과 공고는 팀 결정 전까지 깃에만 둔다. 사용자 기록은 Supabase 에만 두고 깃에 옮기지 않는다.

## Canon updates

- `backend/DATA.md` — 새로 만듦 (팀원용 데이터 안내)
- `backend/README.md` — 기준 파일을 `supabase_courses.json` 으로 고치고, 파일 안내를 DATA.md 로 옮김
- 웹 `scripts/build-catalog.mjs` — 12/2 사이트 저장소(`eunsucho/kingozeta-web` 8999513)에서 Supabase 에서 받아 빌드하도록 바꿈. 팀 저장소 `jiwon/integration` 에도 같은 변경 필요
- 노션 'Crawling' 페이지 (11/29 기준) — "팀이 쓸 파일은 roadmap_2026_with_homepage" 안내가 낡음. 맨 위에 DATA.md 를 가리키는 안내 추가 필요
- 노션 '진행상황' 페이지 (12/1 기준) — "Supabase 아직 앱과 연결 안 됨" 이 낡음 (12/2 연결)
