-- 졸업요건 요약 (웹 getGraduationRequirement 형식), 소프트웨어학과 원전공 학번 구간별
-- 원본: backend/db/graduation_summary.csv  (이 파일은 그 CSV 에서 만든 것)
-- 값은 graduation_requirements(졸업평가 지침 상세 규칙)에서 가져왔다. rule_ids 로 상세 규칙과 이어 볼 수 있다.
-- core_required·advanced_required 는 출처가 서로 달라(요람 vs GLS) 학과 확인 전까지 비워 둔다.
-- 여러 번 실행해도 안전하다 (create if not exists + upsert).

create table if not exists public.graduation_summary (
  summary_id          text primary key,
  student_type        text not null check (student_type in ('원전공', '복수전공')),
  entry_year_from     int,               -- 적용 학번(입학년도) 시작, null = 처음부터
  entry_year_to       int,               -- 적용 학번 끝, null = 계속
  core_required       int,               -- 전공코어 최소 이수 (기초필수 포함). 학점인지 과목 수인지 웹과 확인 필요. 학과 확인 전까지 null
  advanced_required   int,               -- 전공심화 최소 이수. 학과 확인 전까지 null
  foundation_included boolean,           -- 전공코어 기초필수 4과목 이수 요건이 있는지 (지침 제3조 6호, 2024학번부터)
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
  ('major_~2016', '원전공', null, 2016, null, null, false, false, 'thesis_major_~2016', '소프트웨어학과·컴퓨터공학과 학사과정 졸업평가 지침 전문 개정안(25.06.01) 제3조 1호', '졸업평가: 연구논문/작품. 인턴십·전공코어 기초필수 규정 없음. core_required·advanced_required 는 비워 둠: 2025학년도 학위과정별 학점이수표(요람 229~230쪽)는 단일전공 전공코어 21·전공심화 33학점, GLS 학점이수표 화면은 전공코어 33·전공심화 21학점으로 서로 달라 학과 확인 중 (전공 합계 56학점은 같음).', 'https://cse.skku.edu/cse/dept_require.do', 'https://cse.skku.edu/_res/cse/etc/cse_com_grad_evaluation_terms_250601.pdf', '2026-12-01'),
  ('major_2017-2021', '원전공', 2017, 2021, null, null, false, true, 'thesis_major_2017-2021;intern_major_2017-2021', '소프트웨어학과·컴퓨터공학과 학사과정 졸업평가 지침 전문 개정안(25.06.01) 제3조 2호', '졸업평가: 연구논문/작품 + 인턴십. core_required·advanced_required 는 비워 둠: 2025학년도 학위과정별 학점이수표(요람 229~230쪽)는 단일전공 전공코어 21·전공심화 33학점, GLS 학점이수표 화면은 전공코어 33·전공심화 21학점으로 서로 달라 학과 확인 중 (전공 합계 56학점은 같음).', 'https://cse.skku.edu/cse/dept_require.do', 'https://cse.skku.edu/_res/cse/etc/cse_com_grad_evaluation_terms_250601.pdf', '2026-12-01'),
  ('major_2022-2023', '원전공', 2022, 2023, null, null, false, true, 'intern_major_2022~;industry_major_2022~;10k_major_2022-2023', '소프트웨어학과·컴퓨터공학과 학사과정 졸업평가 지침 전문 개정안(25.06.01) 제3조 3호', '졸업평가: 인턴십 + 산학협력프로젝트(순수 외국인 면제) + 1만라인프로젝트(지정 5과목 중 2과목 B 이상). core_required·advanced_required 는 비워 둠: 2025학년도 학위과정별 학점이수표(요람 229~230쪽)는 단일전공 전공코어 21·전공심화 33학점, GLS 학점이수표 화면은 전공코어 33·전공심화 21학점으로 서로 달라 학과 확인 중 (전공 합계 56학점은 같음).', 'https://cse.skku.edu/cse/dept_require.do', 'https://cse.skku.edu/_res/cse/etc/cse_com_grad_evaluation_terms_250601.pdf', '2026-12-01'),
  ('major_2024~', '원전공', 2024, null, null, null, true, true, 'intern_major_2022~;industry_major_2022~;10k_major_2024~;corebasic_major_2024~', '소프트웨어학과·컴퓨터공학과 학사과정 졸업평가 지침 전문 개정안(25.06.01) 제3조 3호·6호', '졸업평가: 인턴십 + 산학협력프로젝트(순수 외국인 면제) + 1만라인프로젝트(지정 5과목 중 2과목 이수) + 전공코어 기초필수 4과목(SWE2015, SWE2001, SWE2016, SWE3005) 모두 이수. 2024학번의 1만라인 기준 해석은 상세 표 10k_major_2022-2023 메모 참고. core_required·advanced_required 는 비워 둠: 2025학년도 학위과정별 학점이수표(요람 229~230쪽)는 단일전공 전공코어 21·전공심화 33학점, GLS 학점이수표 화면은 전공코어 33·전공심화 21학점으로 서로 달라 학과 확인 중 (전공 합계 56학점은 같음).', 'https://cse.skku.edu/cse/dept_require.do', 'https://cse.skku.edu/_res/cse/etc/cse_com_grad_evaluation_terms_250601.pdf', '2026-12-01')
on conflict (summary_id) do update set
  student_type = excluded.student_type, entry_year_from = excluded.entry_year_from, entry_year_to = excluded.entry_year_to,
  core_required = excluded.core_required, advanced_required = excluded.advanced_required,
  foundation_included = excluded.foundation_included, internship_required = excluded.internship_required,
  rule_ids = excluded.rule_ids, source = excluded.source, notes = excluded.notes,
  source_url = excluded.source_url, source_doc_url = excluded.source_doc_url, collected_at = excluded.collected_at;

-- 확인: 4 가 나오면 정상
select count(*) from public.graduation_summary;
