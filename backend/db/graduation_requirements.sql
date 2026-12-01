-- 학과 졸업평가 요건 (소프트웨어학과 원전공·복수전공), 학번/진입 시기별
-- 원본: backend/db/graduation_requirements.csv  (이 파일은 그 CSV 에서 만든 것)
-- 출처: 소프트웨어학과·컴퓨터공학과 학사과정 졸업평가 지침 전문 개정안(25.06.01)
--       https://cse.skku.edu/_res/cse/etc/cse_com_grad_evaluation_terms_250601.pdf
--       + 학과 홈페이지 학번별 표 https://cse.skku.edu/cse/dept_require.do
-- 여러 번 실행해도 안전하다 (create if not exists + upsert).
-- 주의: 총 이수학점·교양 등 학교 전체 졸업학점 기준은 들어 있지 않다(출처 미확보).

create table if not exists public.graduation_requirements (
  rule_id            text primary key,
  student_type       text not null check (student_type in ('원전공', '복수전공')),
  applies_to         text not null,          -- 사람이 읽는 적용 대상 (예: '2022학번부터')
  cohort_from        int,                    -- 입학년도 시작 (null = 처음부터 / 진입 학기 기준 규정)
  cohort_to          int,                    -- 입학년도 끝 (null = 계속)
  requirement        text not null,          -- 연구논문/작품, 인턴십, 산학협력프로젝트, 1만라인프로젝트, 캡스톤설계프로젝트, 전공코어 기초필수
  criteria           text not null,
  course_codes       text,                   -- 관련 학수번호, ';' 로 구분 (courses.course_code 와 같은 값)
  min_courses        int,                    -- 관련 과목 중 최소 이수 과목 수
  min_grade          text,                   -- 최소 학점 (예: 'B'), 없으면 null
  exemptions         text,
  recommended_timing text,
  note               text,
  source             text not null,
  source_url         text,                   -- 출처 페이지 주소 (학과 홈페이지 졸업요건)
  source_doc_url     text,                   -- 출처 문서 주소 (졸업평가 지침 PDF)
  collected_at       date not null
);

alter table public.graduation_requirements add column if not exists source_url text;       -- 예전 버전 표에도 칸 추가
alter table public.graduation_requirements add column if not exists source_doc_url text;
alter table public.graduation_requirements enable row level security;
drop policy if exists "graduation requirements are public" on public.graduation_requirements;
create policy "graduation requirements are public" on public.graduation_requirements for select using (true);
grant select on public.graduation_requirements to anon, authenticated;

insert into public.graduation_requirements
  (rule_id, student_type, applies_to, cohort_from, cohort_to, requirement, criteria, course_codes,
   min_courses, min_grade, exemptions, recommended_timing, note, source, source_url, source_doc_url, collected_at)
values
  ('thesis_major_~2016', '원전공', '2016학번까지(2017년도 전 입학)', null, 2016, '연구논문/작품', '연구논문 또는 연구작품 1년 수행(지도교수 선정 → 7학기 신청서·서약서·제안서 → 8학기 중간·최종보고서, 발표 포스터, GitHub 연구기록). 연구작품은 팀당 1~4인, 연구논문은 개인(지도교수 승인 시 최대 2인). 연구논문은 국내·국제 학회 학술대회에서 제1 또는 제2저자로 발표. 지도교수 심사 100점 만점 60점 이상 합격, 온라인 연구논문·작품 발표회에서 발표해야 함.', null, null, null, null, '4학년 1학기(7학기) 시작 전 지도교수 선정, 7~8학기 수행', null, '소프트웨어학과·컴퓨터공학과 학사과정 졸업평가 지침 전문 개정안(25.06.01) PDF + 학과 홈페이지 ''학사과정-졸업요건'' 학번별 표', 'https://cse.skku.edu/cse/dept_require.do', 'https://cse.skku.edu/_res/cse/etc/cse_com_grad_evaluation_terms_250601.pdf', '2026-12-01'),
  ('thesis_major_2017-2021', '원전공', '2017~2021학번', 2017, 2021, '연구논문/작품', '연구논문 또는 연구작품 1년 수행(지도교수 선정 → 7학기 신청서·서약서·제안서 → 8학기 중간·최종보고서, 발표 포스터, GitHub 연구기록). 연구작품은 팀당 1~4인, 연구논문은 개인(지도교수 승인 시 최대 2인). 연구논문은 국내·국제 학회 학술대회에서 제1 또는 제2저자로 발표. 지도교수 심사 100점 만점 60점 이상 합격, 온라인 연구논문·작품 발표회에서 발표해야 함.', null, null, null, null, '4학년 1학기(7학기) 시작 전 지도교수 선정, 7~8학기 수행', '인턴십과 함께 수행', '소프트웨어학과·컴퓨터공학과 학사과정 졸업평가 지침 전문 개정안(25.06.01) PDF + 학과 홈페이지 ''학사과정-졸업요건'' 학번별 표', 'https://cse.skku.edu/cse/dept_require.do', 'https://cse.skku.edu/_res/cse/etc/cse_com_grad_evaluation_terms_250601.pdf', '2026-12-01'),
  ('intern_major_2017-2021', '원전공', '2017~2021학번', 2017, 2021, '인턴십', '법인 민간기업·연구소·공공기관(대학 내 연구소 제외): 전일제 4주 이상 또는 파트타임 160시간 이상. 본교 소프트웨어융합대학 교수 연구실: 6개월 이상(학기 중 월 80시간 이상, 방학 중 월 160시간 이상). 타 대학 인턴십 불인정, 기타 기관은 수행 전 졸업평가위원회 심의. 수행 기관·연구실 평가 60점 이상, 수행 내용이 IT·SW 교육에 적합해야 함. 동계 졸업예정자는 2학기 종강 후 14일 이내, 하계 졸업예정자는 1학기 종강 후 14일 이내 증명서 제출, 당해 신청 원칙.', null, null, null, null, null, '연구논문/작품과 함께 수행', '소프트웨어학과·컴퓨터공학과 학사과정 졸업평가 지침 전문 개정안(25.06.01) PDF + 학과 홈페이지 ''학사과정-졸업요건'' 학번별 표', 'https://cse.skku.edu/cse/dept_require.do', 'https://cse.skku.edu/_res/cse/etc/cse_com_grad_evaluation_terms_250601.pdf', '2026-12-01'),
  ('intern_major_2022~', '원전공', '2022학번부터', 2022, null, '인턴십', '법인 민간기업·연구소·공공기관(대학 내 연구소 제외): 전일제 4주 이상 또는 파트타임 160시간 이상. 본교 소프트웨어융합대학 교수 연구실: 6개월 이상(학기 중 월 80시간 이상, 방학 중 월 160시간 이상). 타 대학 인턴십 불인정, 기타 기관은 수행 전 졸업평가위원회 심의. 수행 기관·연구실 평가 60점 이상, 수행 내용이 IT·SW 교육에 적합해야 함. 동계 졸업예정자는 2학기 종강 후 14일 이내, 하계 졸업예정자는 1학기 종강 후 14일 이내 증명서 제출, 당해 신청 원칙.', null, null, null, null, null, null, '소프트웨어학과·컴퓨터공학과 학사과정 졸업평가 지침 전문 개정안(25.06.01) PDF + 학과 홈페이지 ''학사과정-졸업요건'' 학번별 표', 'https://cse.skku.edu/cse/dept_require.do', 'https://cse.skku.edu/_res/cse/etc/cse_com_grad_evaluation_terms_250601.pdf', '2026-12-01'),
  ('industry_major_2022~', '원전공', '2022학번부터', 2022, null, '산학협력프로젝트', '학과가 지원자를 평가해 산학협력프로젝트에 배정, 지도교수(산학교수 또는 전임교수)에게 정기 보고. 소프트웨어학과 교육과정의 산학협력프로젝트 교과목(1학점)을 반드시 이수(참여 학생만 직권배정으로 수강).', 'SWE2028', 1, null, '순수 외국인(대한민국 국적이 아닌 학생)은 면제', null, '지침에 학수번호는 없음. course_codes 는 로드맵의 ''산학협력프로젝트(SWE2028, 1학점)''. 2024-04 학과 안내 PDF에는 SWE2017·SWE2025 등 다른 번호가 적혀 있어 학과 확인 필요', '소프트웨어학과·컴퓨터공학과 학사과정 졸업평가 지침 전문 개정안(25.06.01) PDF + 학과 홈페이지 ''학사과정-졸업요건'' 학번별 표', 'https://cse.skku.edu/cse/dept_require.do', 'https://cse.skku.edu/_res/cse/etc/cse_com_grad_evaluation_terms_250601.pdf', '2026-12-01'),
  ('10k_major_2022-2023', '원전공', '2022~2023학번', 2022, 2023, '1만라인프로젝트', '지정 과목(데이터베이스개론, 운영체제, 컴퓨터구조개론, 컴퓨터네트웍개론, 프로그래밍언어) 중 2과목 이상을 B학점(평점평균 3.0) 이상으로 이수. 미달 시 불합격, 재수강 가능. 졸업 학기에 성적증명서 제출, 수료 후에는 (재)수강 불가.', 'SWE3003;SWE3004;SWE3005;SWE3022;SWE3006', 2, 'B', null, '졸업 전까지', '지침 원문은 ''2024학번 이전''(B 이상)과 ''2024학번 이후''(이수만)로 적혀 있어 2024학번이 겹침. 전공코어 기초필수가 ''2024학번부터 적용''인 것에 맞춰 2024학번은 ''이후'' 규정으로 봄(학과 확인 필요)', '소프트웨어학과·컴퓨터공학과 학사과정 졸업평가 지침 전문 개정안(25.06.01) PDF + 학과 홈페이지 ''학사과정-졸업요건'' 학번별 표', 'https://cse.skku.edu/cse/dept_require.do', 'https://cse.skku.edu/_res/cse/etc/cse_com_grad_evaluation_terms_250601.pdf', '2026-12-01'),
  ('10k_major_2024~', '원전공', '2024학번부터', 2024, null, '1만라인프로젝트', '지정 과목(데이터베이스개론, 운영체제, 컴퓨터구조개론, 컴퓨터네트웍개론, 프로그래밍언어) 중 2과목 이상 이수. 졸업 학기에 성적증명서 제출, 수료 후에는 (재)수강 불가.', 'SWE3003;SWE3004;SWE3005;SWE3022;SWE3006', 2, null, null, '졸업 전까지', '학점 기준 없음(2024학번 이후 규정). 2024학번 경계는 10k_major_2022-2023 메모 참고', '소프트웨어학과·컴퓨터공학과 학사과정 졸업평가 지침 전문 개정안(25.06.01) PDF + 학과 홈페이지 ''학사과정-졸업요건'' 학번별 표', 'https://cse.skku.edu/cse/dept_require.do', 'https://cse.skku.edu/_res/cse/etc/cse_com_grad_evaluation_terms_250601.pdf', '2026-12-01'),
  ('corebasic_major_2024~', '원전공', '2024학번부터', 2024, null, '전공코어 기초필수', '전공코어 기초필수 4과목(자료구조개론, 시스템프로그램, 알고리즘개론, 컴퓨터구조개론)을 모두 이수. 졸업 학기에 성적증명서 제출, 수료 후에는 수강 불가.', 'SWE2015;SWE2001;SWE2016;SWE3005', 4, null, null, '졸업 전까지', null, '소프트웨어학과·컴퓨터공학과 학사과정 졸업평가 지침 전문 개정안(25.06.01) PDF + 학과 홈페이지 ''학사과정-졸업요건'' 학번별 표', 'https://cse.skku.edu/cse/dept_require.do', 'https://cse.skku.edu/_res/cse/etc/cse_com_grad_evaluation_terms_250601.pdf', '2026-12-01'),
  ('thesis_double_~2019-1', '복수전공', '2019년 2학기 전에 복수전공 진입', null, null, '연구논문/작품', '연구논문 또는 연구작품 1년 수행(지도교수 선정 → 7학기 신청서·서약서·제안서 → 8학기 중간·최종보고서, 발표 포스터, GitHub 연구기록). 연구작품은 팀당 1~4인, 연구논문은 개인(지도교수 승인 시 최대 2인). 연구논문은 국내·국제 학회 학술대회에서 제1 또는 제2저자로 발표. 지도교수 심사 100점 만점 60점 이상 합격, 온라인 연구논문·작품 발표회에서 발표해야 함.', null, null, null, null, '4학년 1학기(7학기) 시작 전 지도교수 선정, 7~8학기 수행', '기준은 입학년도가 아니라 복수전공 진입 학기', '소프트웨어학과·컴퓨터공학과 학사과정 졸업평가 지침 전문 개정안(25.06.01) PDF + 학과 홈페이지 ''학사과정-졸업요건'' 학번별 표', 'https://cse.skku.edu/cse/dept_require.do', 'https://cse.skku.edu/_res/cse/etc/cse_com_grad_evaluation_terms_250601.pdf', '2026-12-01'),
  ('capstone_double_2019-2~', '복수전공', '2019년 2학기부터 복수전공 진입', null, null, '캡스톤설계프로젝트', '캡스톤설계프로젝트(SWE3028)를 B학점(평점평균 3.0) 이상으로 이수. 미달 시 불합격, 재수강 가능(다른 구제 없음). 졸업평가위원회 사전 승인 시 연구논문/작품으로 대신할 수 있음(원전공생과 같은 심사).', 'SWE3028', 1, 'B', null, '졸업 전까지', '기준은 입학년도가 아니라 복수전공 진입 학기', '소프트웨어학과·컴퓨터공학과 학사과정 졸업평가 지침 전문 개정안(25.06.01) PDF + 학과 홈페이지 ''학사과정-졸업요건'' 학번별 표', 'https://cse.skku.edu/cse/dept_require.do', 'https://cse.skku.edu/_res/cse/etc/cse_com_grad_evaluation_terms_250601.pdf', '2026-12-01'),
  ('corebasic_double_2024~', '복수전공', '2024학번부터 입학해 복수전공 진입', 2024, null, '전공코어 기초필수', '전공코어 기초필수 4과목(자료구조개론, 시스템프로그램, 알고리즘개론, 컴퓨터구조개론)을 모두 이수.', 'SWE2015;SWE2001;SWE2016;SWE3005', 4, null, null, '졸업 전까지', '지침: ''2024년도 이후에 입학한 소프트웨어학과 원전공생 및 복수전공에 진입한 학생''', '소프트웨어학과·컴퓨터공학과 학사과정 졸업평가 지침 전문 개정안(25.06.01) PDF + 학과 홈페이지 ''학사과정-졸업요건'' 학번별 표', 'https://cse.skku.edu/cse/dept_require.do', 'https://cse.skku.edu/_res/cse/etc/cse_com_grad_evaluation_terms_250601.pdf', '2026-12-01')
on conflict (rule_id) do update set
  student_type = excluded.student_type, applies_to = excluded.applies_to,
  cohort_from = excluded.cohort_from, cohort_to = excluded.cohort_to,
  requirement = excluded.requirement, criteria = excluded.criteria, course_codes = excluded.course_codes,
  min_courses = excluded.min_courses, min_grade = excluded.min_grade, exemptions = excluded.exemptions,
  recommended_timing = excluded.recommended_timing, note = excluded.note,
  source = excluded.source, source_url = excluded.source_url, source_doc_url = excluded.source_doc_url, collected_at = excluded.collected_at;
