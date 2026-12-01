-- 졸업요건 요약 (웹 getGraduationRequirement 형식), 소프트웨어학과 원전공 학번 구간별
-- 원본: backend/db/graduation_summary.csv  (이 파일은 그 CSV 에서 만든 것)
-- 값은 graduation_requirements(졸업평가 지침 상세 규칙)에서 가져왔다. rule_ids 로 상세 규칙과 이어 볼 수 있다.
-- core_required·advanced_required(학점)는 GLS 졸업요건충족현황조회 기준학점 (학번과 관계없이 같음).
-- 여러 번 실행해도 안전하다 (create if not exists + upsert).

create table if not exists public.graduation_summary (
  summary_id          text primary key,
  student_type        text not null check (student_type in ('원전공', '복수전공')),
  entry_year_from     int,               -- 적용 학번(입학년도) 시작, null = 처음부터
  entry_year_to       int,               -- 적용 학번 끝, null = 계속
  core_required       int,               -- 전공코어 최소 이수학점 (기초필수 포함)
  advanced_required   int,               -- 전공심화 최소 이수학점
  foundation_included boolean,           -- core_required 에 전공코어 기초필수 4과목 학점이 포함돼 있는지
  internship_required boolean,           -- 졸업평가 인턴십이 필요한지 (지침 제3조 2·3호, 2017학번부터)
  rule_ids            text,              -- 근거가 된 graduation_requirements.rule_id, ';' 로 구분
  source              text not null,
  notes               text,
  source_url          text,              -- 학과 홈페이지 졸업요건 페이지
  source_doc_url      text,              -- 졸업평가 지침 PDF
  collected_at        date not null
);

alter table public.graduation_summary enable row level security;
drop policy if exists "graduation summary is public" on public.graduation_summary;
create policy "graduation summary is public" on public.graduation_summary for select using (true);
grant select on public.graduation_summary to anon, authenticated;

insert into public.graduation_summary
  (summary_id, student_type, entry_year_from, entry_year_to, core_required, advanced_required,
   foundation_included, internship_required, rule_ids, source, notes, source_url, source_doc_url, collected_at)
values
  ('major_~2016', '원전공', null, 2016, 33, 21, true, false, 'thesis_major_~2016', '소프트웨어학과·컴퓨터공학과 학사과정 졸업평가 지침 전문 개정안(25.06.01) 제3조 1호 + GLS 학적/개인영역 > 졸업자가진단 > 졸업요건충족현황조회 기준학점 (2022학번 화면으로 2026-12-01 확인, 학번과 관계없이 같은 기준학점이라고 백엔드 담당 확인)', '졸업평가: 연구논문/작품(인턴십 규정 없음). 전공코어 33·전공심화 21학점(실험실습 2, 전공 합계 56, 졸업 130)은 GLS 졸업요건충족현황조회 기준학점. foundation_included=true: GLS 는 코어 33학점만 보여 주는데, 기초필수 4과목(12학점)+전공코어 7과목(21학점)=33 이라 기초필수가 포함된 값으로 봄(2026 로드맵 과목 학점으로 계산). 참고: 2025학년도 학위과정별 학점이수표(요람 229~230쪽)는 코어 21·심화 33으로 반대로 적혀 있음(팀은 요람 오기로 봄, 학과 미확인).', 'https://cse.skku.edu/cse/dept_require.do', 'https://cse.skku.edu/_res/cse/etc/cse_com_grad_evaluation_terms_250601.pdf', '2026-12-01'),
  ('major_2017-2021', '원전공', 2017, 2021, 33, 21, true, true, 'thesis_major_2017-2021;intern_major_2017-2021', '소프트웨어학과·컴퓨터공학과 학사과정 졸업평가 지침 전문 개정안(25.06.01) 제3조 2호 + GLS 학적/개인영역 > 졸업자가진단 > 졸업요건충족현황조회 기준학점 (2022학번 화면으로 2026-12-01 확인, 학번과 관계없이 같은 기준학점이라고 백엔드 담당 확인)', '졸업평가: 연구논문/작품 + 인턴십. 전공코어 33·전공심화 21학점(실험실습 2, 전공 합계 56, 졸업 130)은 GLS 졸업요건충족현황조회 기준학점. foundation_included=true: GLS 는 코어 33학점만 보여 주는데, 기초필수 4과목(12학점)+전공코어 7과목(21학점)=33 이라 기초필수가 포함된 값으로 봄(2026 로드맵 과목 학점으로 계산). 참고: 2025학년도 학위과정별 학점이수표(요람 229~230쪽)는 코어 21·심화 33으로 반대로 적혀 있음(팀은 요람 오기로 봄, 학과 미확인).', 'https://cse.skku.edu/cse/dept_require.do', 'https://cse.skku.edu/_res/cse/etc/cse_com_grad_evaluation_terms_250601.pdf', '2026-12-01'),
  ('major_2022-2023', '원전공', 2022, 2023, 33, 21, true, true, 'intern_major_2022~;industry_major_2022~;10k_major_2022-2023', '소프트웨어학과·컴퓨터공학과 학사과정 졸업평가 지침 전문 개정안(25.06.01) 제3조 3호 + GLS 학적/개인영역 > 졸업자가진단 > 졸업요건충족현황조회 기준학점 (2022학번 화면으로 2026-12-01 확인, 학번과 관계없이 같은 기준학점이라고 백엔드 담당 확인)', '졸업평가: 인턴십 + 산학협력프로젝트(순수 외국인 면제) + 1만라인프로젝트(지정 5과목 중 2과목 B 이상). 전공코어 33·전공심화 21학점(실험실습 2, 전공 합계 56, 졸업 130)은 GLS 졸업요건충족현황조회 기준학점. foundation_included=true: GLS 는 코어 33학점만 보여 주는데, 기초필수 4과목(12학점)+전공코어 7과목(21학점)=33 이라 기초필수가 포함된 값으로 봄(2026 로드맵 과목 학점으로 계산). 참고: 2025학년도 학위과정별 학점이수표(요람 229~230쪽)는 코어 21·심화 33으로 반대로 적혀 있음(팀은 요람 오기로 봄, 학과 미확인).', 'https://cse.skku.edu/cse/dept_require.do', 'https://cse.skku.edu/_res/cse/etc/cse_com_grad_evaluation_terms_250601.pdf', '2026-12-01'),
  ('major_2024~', '원전공', 2024, null, 33, 21, true, true, 'intern_major_2022~;industry_major_2022~;10k_major_2024~;corebasic_major_2024~', '소프트웨어학과·컴퓨터공학과 학사과정 졸업평가 지침 전문 개정안(25.06.01) 제3조 3호·6호 + GLS 학적/개인영역 > 졸업자가진단 > 졸업요건충족현황조회 기준학점 (2022학번 화면으로 2026-12-01 확인, 학번과 관계없이 같은 기준학점이라고 백엔드 담당 확인)', '졸업평가: 인턴십 + 산학협력프로젝트(순수 외국인 면제) + 1만라인프로젝트(지정 5과목 중 2과목 이수) + 전공코어 기초필수 4과목(SWE2015, SWE2001, SWE2016, SWE3005) 모두 이수. 2024학번의 1만라인 기준 해석은 상세 표 10k_major_2022-2023 메모 참고. 전공코어 33·전공심화 21학점(실험실습 2, 전공 합계 56, 졸업 130)은 GLS 졸업요건충족현황조회 기준학점. foundation_included=true: GLS 는 코어 33학점만 보여 주는데, 기초필수 4과목(12학점)+전공코어 7과목(21학점)=33 이라 기초필수가 포함된 값으로 봄(2026 로드맵 과목 학점으로 계산). 참고: 2025학년도 학위과정별 학점이수표(요람 229~230쪽)는 코어 21·심화 33으로 반대로 적혀 있음(팀은 요람 오기로 봄, 학과 미확인).', 'https://cse.skku.edu/cse/dept_require.do', 'https://cse.skku.edu/_res/cse/etc/cse_com_grad_evaluation_terms_250601.pdf', '2026-12-01')
on conflict (summary_id) do update set
  student_type = excluded.student_type, entry_year_from = excluded.entry_year_from, entry_year_to = excluded.entry_year_to,
  core_required = excluded.core_required, advanced_required = excluded.advanced_required,
  foundation_included = excluded.foundation_included, internship_required = excluded.internship_required,
  rule_ids = excluded.rule_ids, source = excluded.source, notes = excluded.notes,
  source_url = excluded.source_url, source_doc_url = excluded.source_doc_url, collected_at = excluded.collected_at;

-- 잠깐 쓰였던 2022·2023 분리 줄 정리 (Supabase 에만 있었음)
delete from public.graduation_summary where summary_id in ('major_2022', 'major_2023');

-- 확인: 4 가 나오면 정상
select count(*) from public.graduation_summary;
