-- 선수과목 (course_prerequisites) — 2026 수업계획서 기준
-- 만든 곳: backend/db/prereqs_2026_mapping.csv 의 decision = '연결' 인 줄 (30줄)
-- 근거: GLS 수업계획서 2026-1·2026-2 의 선이수과목 칸. 원문을 사람이 보고 과목에 연결했다 (2026-11-29).
-- 분반마다 적힌 내용이 달라, 어느 분반이라도 적었으면 넣고 '읽은 분반 중 몇 개가 적었는지'를 함께 넣는다.
-- 일부 분반만 적은 선수과목이 많으므로, 추천 후보에서 빼는 기준으로 쓰기보다 안내로 쓰는 것을 제안한다 (README 참고).
-- 먼저 schema_courses.sql 과 courses_2026_upsert.sql 을 실행해 courses 에 과목이 있어야 한다.
-- 학수번호가 courses 에 없는 교양 과목(프로그래밍기초와실습(C), 공학컴퓨터프로그래밍(C++))은 과목명으로 찾는다.
-- 여러 번 실행해도 안전하다 (같은 짝은 덮어씀).

alter table public.course_prerequisites add column if not exists label text;               -- 계획서 칸 이름: 선이수과목 / 선이수과목(권장)
alter table public.course_prerequisites add column if not exists listed_sections smallint;  -- 이 선수과목을 적은 분반 수
alter table public.course_prerequisites add column if not exists read_sections smallint;    -- 그 과목에서 읽은 계획서(분반) 수 (1·2학기 합계)

-- 컴파일러와언어원론 ← 프로그래밍언어 (1/1 분반)
insert into public.course_prerequisites (course_id, prereq_course_id, source, label, listed_sections, read_sections)
select c.id, p.id, 'GLS 수업계획서 2026-2 41 | 원문: Programming Languages (undergrad)', '선이수과목(권장)', 1, 1
from public.courses c, public.courses p
where c.roadmap_version = '2026' and p.roadmap_version = '2026' and c.course_code = 'ESW4007' and p.course_code = 'SWE3006'
on conflict (course_id, prereq_course_id) do update set source = excluded.source, label = excluded.label, listed_sections = excluded.listed_sections, read_sections = excluded.read_sections;

-- 강화학습개론 ← 심층신경망개론 (1/2 분반)
insert into public.course_prerequisites (course_id, prereq_course_id, source, label, listed_sections, read_sections)
select c.id, p.id, 'GLS 수업계획서 2026-2 41 | 원문: 심층신경망', '선이수과목(권장)', 1, 2
from public.courses c, public.courses p
where c.roadmap_version = '2026' and p.roadmap_version = '2026' and c.course_code = 'ESW4014' and p.course_code = 'SWE3052'
on conflict (course_id, prereq_course_id) do update set source = excluded.source, label = excluded.label, listed_sections = excluded.listed_sections, read_sections = excluded.read_sections;

-- 강화학습개론 ← 알고리즘개론 (1/2 분반)
insert into public.course_prerequisites (course_id, prereq_course_id, source, label, listed_sections, read_sections)
select c.id, p.id, 'GLS 수업계획서 2026-2 41 | 원문: 알고리즘', '선이수과목(권장)', 1, 2
from public.courses c, public.courses p
where c.roadmap_version = '2026' and p.roadmap_version = '2026' and c.course_code = 'ESW4014' and p.course_code = 'SWE2016'
on conflict (course_id, prereq_course_id) do update set source = excluded.source, label = excluded.label, listed_sections = excluded.listed_sections, read_sections = excluded.read_sections;

-- 강화학습개론 ← 자료구조개론 (1/2 분반)
insert into public.course_prerequisites (course_id, prereq_course_id, source, label, listed_sections, read_sections)
select c.id, p.id, 'GLS 수업계획서 2026-2 41 | 원문: 자료구조', '선이수과목(권장)', 1, 2
from public.courses c, public.courses p
where c.roadmap_version = '2026' and p.roadmap_version = '2026' and c.course_code = 'ESW4014' and p.course_code = 'SWE2015'
on conflict (course_id, prereq_course_id) do update set source = excluded.source, label = excluded.label, listed_sections = excluded.listed_sections, read_sections = excluded.read_sections;

-- 강화학습개론 ← 인공지능개론 (1/2 분반)
insert into public.course_prerequisites (course_id, prereq_course_id, source, label, listed_sections, read_sections)
select c.id, p.id, 'GLS 수업계획서 2026-2 41 | 원문: 인공지능', '선이수과목(권장)', 1, 2
from public.courses c, public.courses p
where c.roadmap_version = '2026' and p.roadmap_version = '2026' and c.course_code = 'ESW4014' and p.course_code = 'SWE3011'
on conflict (course_id, prereq_course_id) do update set source = excluded.source, label = excluded.label, listed_sections = excluded.listed_sections, read_sections = excluded.read_sections;

-- 시스템프로그램 ← 자료구조개론 (4/6 분반)
insert into public.course_prerequisites (course_id, prereq_course_id, source, label, listed_sections, read_sections)
select c.id, p.id, 'GLS 수업계획서 2026-2 41 43; 2026-1 41 43 | 원문: 자료구조 / Data Structures / 자료구조', '선이수과목', 4, 6
from public.courses c, public.courses p
where c.roadmap_version = '2026' and p.roadmap_version = '2026' and c.course_code = 'SWE2001' and p.course_code = 'SWE2015'
on conflict (course_id, prereq_course_id) do update set source = excluded.source, label = excluded.label, listed_sections = excluded.listed_sections, read_sections = excluded.read_sections;

-- 시스템프로그램 ← 프로그래밍기초와실습(C) (5/6 분반)
insert into public.course_prerequisites (course_id, prereq_course_id, source, label, listed_sections, read_sections)
select c.id, p.id, 'GLS 수업계획서 2026-2 41 43; 2026-1 41 42 43 | 원문: 프로그래밍기초와실습 / Introduction to Programming / 프로그래밍 기초와 실습', '선이수과목', 5, 6
from public.courses c, public.courses p
where c.roadmap_version = '2026' and p.roadmap_version = '2026' and c.course_code = 'SWE2001' and p.name = '프로그래밍기초와실습(C)'
on conflict (course_id, prereq_course_id) do update set source = excluded.source, label = excluded.label, listed_sections = excluded.listed_sections, read_sections = excluded.read_sections;

-- 시스템프로그램 ← 공학컴퓨터프로그래밍(C++) (1/6 분반)
insert into public.course_prerequisites (course_id, prereq_course_id, source, label, listed_sections, read_sections)
select c.id, p.id, 'GLS 수업계획서 2026-1 41 | 원문: 공학프로그래밍', '선이수과목', 1, 6
from public.courses c, public.courses p
where c.roadmap_version = '2026' and p.roadmap_version = '2026' and c.course_code = 'SWE2001' and p.name = '공학컴퓨터프로그래밍(C++)'
on conflict (course_id, prereq_course_id) do update set source = excluded.source, label = excluded.label, listed_sections = excluded.listed_sections, read_sections = excluded.read_sections;

-- 자료구조개론 ← 프로그래밍기초와실습(C) (1/6 분반)
insert into public.course_prerequisites (course_id, prereq_course_id, source, label, listed_sections, read_sections)
select c.id, p.id, 'GLS 수업계획서 2026-1 42 | 원문: Basic Programming and Practice (프로그래밍기초와실습) (prerequisite)', '선이수과목', 1, 6
from public.courses c, public.courses p
where c.roadmap_version = '2026' and p.roadmap_version = '2026' and c.course_code = 'SWE2015' and p.name = '프로그래밍기초와실습(C)'
on conflict (course_id, prereq_course_id) do update set source = excluded.source, label = excluded.label, listed_sections = excluded.listed_sections, read_sections = excluded.read_sections;

-- JAVA프로그래밍실습 ← 공학컴퓨터프로그래밍(C++) (1/1 분반)
insert into public.course_prerequisites (course_id, prereq_course_id, source, label, listed_sections, read_sections)
select c.id, p.id, 'GLS 수업계획서 2026-1 42 | 원문: 공학컴퓨터프로그래밍(C++)', '선이수과목', 1, 1
from public.courses c, public.courses p
where c.roadmap_version = '2026' and p.roadmap_version = '2026' and c.course_code = 'SWE2023' and p.name = '공학컴퓨터프로그래밍(C++)'
on conflict (course_id, prereq_course_id) do update set source = excluded.source, label = excluded.label, listed_sections = excluded.listed_sections, read_sections = excluded.read_sections;

-- JAVA프로그래밍실습 ← 프로그래밍기초와실습(C) (1/1 분반)
insert into public.course_prerequisites (course_id, prereq_course_id, source, label, listed_sections, read_sections)
select c.id, p.id, 'GLS 수업계획서 2026-1 42 | 원문: 프로그래밍기초와실습(C)', '선이수과목', 1, 1
from public.courses c, public.courses p
where c.roadmap_version = '2026' and p.roadmap_version = '2026' and c.course_code = 'SWE2023' and p.name = '프로그래밍기초와실습(C)'
on conflict (course_id, prereq_course_id) do update set source = excluded.source, label = excluded.label, listed_sections = excluded.listed_sections, read_sections = excluded.read_sections;

-- 시스템프로그래밍실습 ← 공학컴퓨터프로그래밍(C++) (2/2 분반)
insert into public.course_prerequisites (course_id, prereq_course_id, source, label, listed_sections, read_sections)
select c.id, p.id, 'GLS 수업계획서 2026-2 41; 2026-1 41 | 원문: Computer Programming for Engineers (C++)', '선이수과목', 2, 2
from public.courses c, public.courses p
where c.roadmap_version = '2026' and p.roadmap_version = '2026' and c.course_code = 'SWE2024' and p.name = '공학컴퓨터프로그래밍(C++)'
on conflict (course_id, prereq_course_id) do update set source = excluded.source, label = excluded.label, listed_sections = excluded.listed_sections, read_sections = excluded.read_sections;

-- 시스템프로그래밍실습 ← 프로그래밍기초와실습(C) (2/2 분반)
insert into public.course_prerequisites (course_id, prereq_course_id, source, label, listed_sections, read_sections)
select c.id, p.id, 'GLS 수업계획서 2026-2 41; 2026-1 41 | 원문: Basis and Practice in Programming (C)', '선이수과목', 2, 2
from public.courses c, public.courses p
where c.roadmap_version = '2026' and p.roadmap_version = '2026' and c.course_code = 'SWE2024' and p.name = '프로그래밍기초와실습(C)'
on conflict (course_id, prereq_course_id) do update set source = excluded.source, label = excluded.label, listed_sections = excluded.listed_sections, read_sections = excluded.read_sections;

-- 문제해결 ← 프로그래밍기초와실습(C) (2/3 분반)
insert into public.course_prerequisites (course_id, prereq_course_id, source, label, listed_sections, read_sections)
select c.id, p.id, 'GLS 수업계획서 2026-2 41; 2026-1 41 | 원문: 프로그래밍기초와실습', '선이수과목', 2, 3
from public.courses c, public.courses p
where c.roadmap_version = '2026' and p.roadmap_version = '2026' and c.course_code = 'SWE2026' and p.name = '프로그래밍기초와실습(C)'
on conflict (course_id, prereq_course_id) do update set source = excluded.source, label = excluded.label, listed_sections = excluded.listed_sections, read_sections = excluded.read_sections;

-- 데이터베이스개론 ← 자료구조개론 (1/4 분반)
insert into public.course_prerequisites (course_id, prereq_course_id, source, label, listed_sections, read_sections)
select c.id, p.id, 'GLS 수업계획서 2026-1 42 | 원문: 자료구조(권장)', '선이수과목', 1, 4
from public.courses c, public.courses p
where c.roadmap_version = '2026' and p.roadmap_version = '2026' and c.course_code = 'SWE3003' and p.course_code = 'SWE2015'
on conflict (course_id, prereq_course_id) do update set source = excluded.source, label = excluded.label, listed_sections = excluded.listed_sections, read_sections = excluded.read_sections;

-- 운영체제 ← 컴퓨터구조개론 (1/4 분반)
insert into public.course_prerequisites (course_id, prereq_course_id, source, label, listed_sections, read_sections)
select c.id, p.id, 'GLS 수업계획서 2026-2 41 | 원문: Computer Architecture (Prerequisite)', '선이수과목', 1, 4
from public.courses c, public.courses p
where c.roadmap_version = '2026' and p.roadmap_version = '2026' and c.course_code = 'SWE3004' and p.course_code = 'SWE3005'
on conflict (course_id, prereq_course_id) do update set source = excluded.source, label = excluded.label, listed_sections = excluded.listed_sections, read_sections = excluded.read_sections;

-- 운영체제 ← 시스템프로그램 (1/4 분반)
insert into public.course_prerequisites (course_id, prereq_course_id, source, label, listed_sections, read_sections)
select c.id, p.id, 'GLS 수업계획서 2026-2 41 | 원문: System Software', '선이수과목', 1, 4
from public.courses c, public.courses p
where c.roadmap_version = '2026' and p.roadmap_version = '2026' and c.course_code = 'SWE3004' and p.course_code = 'SWE2001'
on conflict (course_id, prereq_course_id) do update set source = excluded.source, label = excluded.label, listed_sections = excluded.listed_sections, read_sections = excluded.read_sections;

-- 컴퓨터구조개론 ← 디지털논리회로 (1/4 분반)
insert into public.course_prerequisites (course_id, prereq_course_id, source, label, listed_sections, read_sections)
select c.id, p.id, 'GLS 수업계획서 2026-2 41 | 원문: 논리회로', '선이수과목', 1, 4
from public.courses c, public.courses p
where c.roadmap_version = '2026' and p.roadmap_version = '2026' and c.course_code = 'SWE3005' and p.course_code = 'SWE2019'
on conflict (course_id, prereq_course_id) do update set source = excluded.source, label = excluded.label, listed_sections = excluded.listed_sections, read_sections = excluded.read_sections;

-- 컴퓨터구조개론 ← 시스템프로그램 (1/4 분반)
insert into public.course_prerequisites (course_id, prereq_course_id, source, label, listed_sections, read_sections)
select c.id, p.id, 'GLS 수업계획서 2026-2 42 | 원문: System Programming', '선이수과목', 1, 4
from public.courses c, public.courses p
where c.roadmap_version = '2026' and p.roadmap_version = '2026' and c.course_code = 'SWE3005' and p.course_code = 'SWE2001'
on conflict (course_id, prereq_course_id) do update set source = excluded.source, label = excluded.label, listed_sections = excluded.listed_sections, read_sections = excluded.read_sections;

-- 프로그래밍언어 ← 알고리즘개론 (2/4 분반)
insert into public.course_prerequisites (course_id, prereq_course_id, source, label, listed_sections, read_sections)
select c.id, p.id, 'GLS 수업계획서 2026-2 41; 2026-1 41 | 원문: 알고리즘', '선이수과목', 2, 4
from public.courses c, public.courses p
where c.roadmap_version = '2026' and p.roadmap_version = '2026' and c.course_code = 'SWE3006' and p.course_code = 'SWE2016'
on conflict (course_id, prereq_course_id) do update set source = excluded.source, label = excluded.label, listed_sections = excluded.listed_sections, read_sections = excluded.read_sections;

-- 프로그래밍언어 ← 오토마타 (2/4 분반)
insert into public.course_prerequisites (course_id, prereq_course_id, source, label, listed_sections, read_sections)
select c.id, p.id, 'GLS 수업계획서 2026-2 41; 2026-1 41 | 원문: 오토마타', '선이수과목', 2, 4
from public.courses c, public.courses p
where c.roadmap_version = '2026' and p.roadmap_version = '2026' and c.course_code = 'SWE3006' and p.course_code = 'SWE2003'
on conflict (course_id, prereq_course_id) do update set source = excluded.source, label = excluded.label, listed_sections = excluded.listed_sections, read_sections = excluded.read_sections;

-- 인공지능개론 ← 자료구조개론 (1/4 분반)
insert into public.course_prerequisites (course_id, prereq_course_id, source, label, listed_sections, read_sections)
select c.id, p.id, 'GLS 수업계획서 2026-2 42 | 원문: 자료구조', '선이수과목', 1, 4
from public.courses c, public.courses p
where c.roadmap_version = '2026' and p.roadmap_version = '2026' and c.course_code = 'SWE3011' and p.course_code = 'SWE2015'
on conflict (course_id, prereq_course_id) do update set source = excluded.source, label = excluded.label, listed_sections = excluded.listed_sections, read_sections = excluded.read_sections;

-- 멀티코어컴퓨팅 ← 운영체제 (1/1 분반)
insert into public.course_prerequisites (course_id, prereq_course_id, source, label, listed_sections, read_sections)
select c.id, p.id, 'GLS 수업계획서 2026-2 41 | 원문: 운영체제', '선이수과목', 1, 1
from public.courses c, public.courses p
where c.roadmap_version = '2026' and p.roadmap_version = '2026' and c.course_code = 'SWE3021' and p.course_code = 'SWE3004'
on conflict (course_id, prereq_course_id) do update set source = excluded.source, label = excluded.label, listed_sections = excluded.listed_sections, read_sections = excluded.read_sections;

-- 멀티코어컴퓨팅 ← 컴퓨터구조개론 (1/1 분반)
insert into public.course_prerequisites (course_id, prereq_course_id, source, label, listed_sections, read_sections)
select c.id, p.id, 'GLS 수업계획서 2026-2 41 | 원문: 컴퓨터구조개론', '선이수과목', 1, 1
from public.courses c, public.courses p
where c.roadmap_version = '2026' and p.roadmap_version = '2026' and c.course_code = 'SWE3021' and p.course_code = 'SWE3005'
on conflict (course_id, prereq_course_id) do update set source = excluded.source, label = excluded.label, listed_sections = excluded.listed_sections, read_sections = excluded.read_sections;

-- 멀티코어컴퓨팅 ← 시스템프로그램 (1/1 분반)
insert into public.course_prerequisites (course_id, prereq_course_id, source, label, listed_sections, read_sections)
select c.id, p.id, 'GLS 수업계획서 2026-2 41 | 원문: 시스템프로그래밍', '선이수과목', 1, 1
from public.courses c, public.courses p
where c.roadmap_version = '2026' and p.roadmap_version = '2026' and c.course_code = 'SWE3021' and p.course_code = 'SWE2001'
on conflict (course_id, prereq_course_id) do update set source = excluded.source, label = excluded.label, listed_sections = excluded.listed_sections, read_sections = excluded.read_sections;

-- 네트워크프로젝트 ← 컴퓨터네트웍개론 (1/1 분반)
insert into public.course_prerequisites (course_id, prereq_course_id, source, label, listed_sections, read_sections)
select c.id, p.id, 'GLS 수업계획서 2026-1 41 | 원문: Computer networks', '선이수과목', 1, 1
from public.courses c, public.courses p
where c.roadmap_version = '2026' and p.roadmap_version = '2026' and c.course_code = 'SWE3031' and p.course_code = 'SWE3022'
on conflict (course_id, prereq_course_id) do update set source = excluded.source, label = excluded.label, listed_sections = excluded.listed_sections, read_sections = excluded.read_sections;

-- 모바일앱프로그래밍실습 ← JAVA프로그래밍실습 (1/1 분반)
insert into public.course_prerequisites (course_id, prereq_course_id, source, label, listed_sections, read_sections)
select c.id, p.id, 'GLS 수업계획서 2026-1 41 | 원문: Java 프로그래밍 실습', '선이수과목', 1, 1
from public.courses c, public.courses p
where c.roadmap_version = '2026' and p.roadmap_version = '2026' and c.course_code = 'SWE3047' and p.course_code = 'SWE2023'
on conflict (course_id, prereq_course_id) do update set source = excluded.source, label = excluded.label, listed_sections = excluded.listed_sections, read_sections = excluded.read_sections;

-- 기계학습원론 ← 알고리즘개론 (2/5 분반)
insert into public.course_prerequisites (course_id, prereq_course_id, source, label, listed_sections, read_sections)
select c.id, p.id, 'GLS 수업계획서 2026-1 41 43 | 원문: 알고리즘', '선이수과목', 2, 5
from public.courses c, public.courses p
where c.roadmap_version = '2026' and p.roadmap_version = '2026' and c.course_code = 'SWE3050' and p.course_code = 'SWE2016'
on conflict (course_id, prereq_course_id) do update set source = excluded.source, label = excluded.label, listed_sections = excluded.listed_sections, read_sections = excluded.read_sections;

-- 기계학습원론 ← 인공지능개론 (2/5 분반)
insert into public.course_prerequisites (course_id, prereq_course_id, source, label, listed_sections, read_sections)
select c.id, p.id, 'GLS 수업계획서 2026-1 41 43 | 원문: 인공지능 / 인공지능개론', '선이수과목', 2, 5
from public.courses c, public.courses p
where c.roadmap_version = '2026' and p.roadmap_version = '2026' and c.course_code = 'SWE3050' and p.course_code = 'SWE3011'
on conflict (course_id, prereq_course_id) do update set source = excluded.source, label = excluded.label, listed_sections = excluded.listed_sections, read_sections = excluded.read_sections;

-- 기계학습원론 ← 자료구조개론 (2/5 분반)
insert into public.course_prerequisites (course_id, prereq_course_id, source, label, listed_sections, read_sections)
select c.id, p.id, 'GLS 수업계획서 2026-1 41 43 | 원문: 자료구조', '선이수과목', 2, 5
from public.courses c, public.courses p
where c.roadmap_version = '2026' and p.roadmap_version = '2026' and c.course_code = 'SWE3050' and p.course_code = 'SWE2015'
on conflict (course_id, prereq_course_id) do update set source = excluded.source, label = excluded.label, listed_sections = excluded.listed_sections, read_sections = excluded.read_sections;

-- 확인: 30 이 나와야 한다
select count(*) from public.course_prerequisites;
