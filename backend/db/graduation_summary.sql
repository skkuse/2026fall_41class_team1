-- 졸업요건 요약 (웹 graduation_requirements 형식), 원전공 학번 구간별 4줄 (~16, 17~21, 22~23, 24~)
-- 원본: backend/db/graduation_summary.csv  (backend/crawler/build_graduation_summary.py 로 만든 것)
-- 웹 마이그레이션 20261201000400_graduation_requirements.sql 과 같은 열. 단 internship_required 는 true/false.
-- 표 이름은 graduation_summary (graduation_requirements 는 백엔드 상세 규칙 표 이름이라 겹치지 않게).
-- 예전 4줄 형식(summary_id, 학점 기준)과 열이 달라서 표를 지우고 다시 만든다. 여러 번 실행해도 결과가 같다.

drop table if exists public.graduation_summary;

create table public.graduation_summary (
  entry_year_from     smallint primary key,          -- 적용 시작 학번 뒤 2자리 (예: 24). 0 = 처음부터
  entry_year_to       smallint,                      -- 적용 끝 학번, null 이면 상한 없음
  core_required       smallint not null,             -- 전공코어 이수 과목 수 (기초필수 포함)
  foundation_included boolean not null default true, -- 기초필수 4개가 core_required 에 포함되는지 (24학번 전은 기초필수가 없어 false)
  -- 자유 선택 코어 수는 계산값이라 열로 두지 않는다: foundation_included 면 core_required - 4 (24학번 이후 7-4=3)
  advanced_required   smallint not null,             -- 전공심화 이수 과목 수
  internship_required boolean,                       -- 졸업평가 인턴십이 필요한지 (내용은 notes)
  source              text not null,
  notes               text
);

alter table public.graduation_summary enable row level security;
create policy "graduation_summary: 읽기" on public.graduation_summary for select using (true);
grant select on public.graduation_summary to anon, authenticated;

insert into public.graduation_summary
  (entry_year_from, entry_year_to, core_required, foundation_included, advanced_required, internship_required, source, notes)
values
  (0, 16, 11, false, 7, false, 'GLS 학적/개인영역 > 졸업자가진단 > 졸업요건충족현황조회 기준학점(전공코어 33·전공심화 21학점, 2026-12-01 확인. 학번과 관계없이 같은 기준학점이라고 백엔드 담당 확인) + 소프트웨어학과·컴퓨터공학과 학사과정 졸업평가 지침 전문 개정안(25.06.01) 제3조 1호 (졸업평가)', 'entry_year_from=0 은 ''처음부터''(2016학번 이전 전부)라는 뜻. 과목 수 기준. 코어 11·심화 7 = GLS 기준학점 코어 33·심화 21학점을 3학점 과목으로 나눈 값(33÷3=11, 21÷3=7), 백엔드 담당 결정(12/2). foundation_included=false: 기초필수 의무 이수는 2024학번부터라 이 학번에는 기초필수가 없다. 자료구조개론·시스템프로그램·알고리즘개론·컴퓨터구조개론도 일반 전공코어로 센다. 졸업평가: 연구논문/작품, 인턴십 규정 없음. 상세 조건은 상세 표 graduation_requirements 의 thesis_major_~2016 참고. 참고: 24학번 이후 줄(2025 학점이수표·팀 결정, 코어 7·심화 11)과 코어·심화의 양이 반대다. 학과 확인이 필요하다.'),
  (17, 21, 11, false, 7, true, 'GLS 학적/개인영역 > 졸업자가진단 > 졸업요건충족현황조회 기준학점(전공코어 33·전공심화 21학점, 2026-12-01 확인. 학번과 관계없이 같은 기준학점이라고 백엔드 담당 확인) + 소프트웨어학과·컴퓨터공학과 학사과정 졸업평가 지침 전문 개정안(25.06.01) 제3조 2호 (졸업평가)', '과목 수 기준. 코어 11·심화 7 = GLS 기준학점 코어 33·심화 21학점을 3학점 과목으로 나눈 값(33÷3=11, 21÷3=7), 백엔드 담당 결정(12/2). foundation_included=false: 기초필수 의무 이수는 2024학번부터라 이 학번에는 기초필수가 없다. 자료구조개론·시스템프로그램·알고리즘개론·컴퓨터구조개론도 일반 전공코어로 센다. 졸업평가: 연구논문/작품 + 인턴십. 상세 조건은 상세 표 graduation_requirements 의 thesis_major_2017-2021, intern_major_2017-2021 참고. 참고: 24학번 이후 줄(2025 학점이수표·팀 결정, 코어 7·심화 11)과 코어·심화의 양이 반대다. 학과 확인이 필요하다.'),
  (22, 23, 11, false, 7, true, 'GLS 학적/개인영역 > 졸업자가진단 > 졸업요건충족현황조회 기준학점(전공코어 33·전공심화 21학점, 2026-12-01 확인. 학번과 관계없이 같은 기준학점이라고 백엔드 담당 확인) + 소프트웨어학과·컴퓨터공학과 학사과정 졸업평가 지침 전문 개정안(25.06.01) 제3조 3호 (졸업평가)', '과목 수 기준. 코어 11·심화 7 = GLS 기준학점 코어 33·심화 21학점을 3학점 과목으로 나눈 값(33÷3=11, 21÷3=7), 백엔드 담당 결정(12/2). foundation_included=false: 기초필수 의무 이수는 2024학번부터라 이 학번에는 기초필수가 없다. 자료구조개론·시스템프로그램·알고리즘개론·컴퓨터구조개론도 일반 전공코어로 센다. 졸업평가: 인턴십 + 산학협력프로젝트 + 1만라인프로젝트. 상세 조건은 상세 표 graduation_requirements 의 intern_major_2022~, industry_major_2022~, 10k_major_2022-2023 참고. 참고: 24학번 이후 줄(2025 학점이수표·팀 결정, 코어 7·심화 11)과 코어·심화의 양이 반대다. 학과 확인이 필요하다.'),
  (24, null, 7, true, 11, true, '팀 결정(2026-12-01 졸업요건 결정: 24학번 이후 전공코어 7개·전공심화 11개, 기초필수 4개는 코어 7개에 포함) + 2025학년도 학위과정별 학점이수표(요람 229~230쪽, 소프트웨어학과 단일전공 전공코어 21·전공심화 33학점) + 소프트웨어학과·컴퓨터공학과 학사과정 졸업평가 지침 전문 개정안(25.06.01) 제3조 3호·6호 (인턴십·기초필수)', '과목 수 기준. 코어 7 = 기초필수 4(SWE2015, SWE2001, SWE2016, SWE3005) + 자유 선택 3. 학점이수표의 학점을 3학점 과목으로 나누면 코어 21÷3=7, 심화 33÷3=11. internship_required=true: 법인 민간기업·연구소·공공기관 전일제 4주 이상 또는 파트타임 160시간 이상, 또는 본교 소프트웨어융합대학 교수 연구실 6개월 이상 (자세한 조건은 상세 표 intern_major_2022~). 졸업평가: 인턴십 + 산학협력프로젝트 + 1만라인프로젝트 + 기초필수 4과목. 상세 조건은 상세 표 graduation_requirements 의 intern_major_2022~, industry_major_2022~, 10k_major_2024~, corebasic_major_2024~ 참고. 참고: GLS 졸업요건충족현황조회 기준학점은 코어 33·심화 21학점으로 학점이수표와 반대라 학과 확인이 필요하다. 24학번 전 줄은 GLS 기준(코어 11·심화 7)이다.');

-- 확인: 4 가 나오면 정상
select count(*) from public.graduation_summary;
