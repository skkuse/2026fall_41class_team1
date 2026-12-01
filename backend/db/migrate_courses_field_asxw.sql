-- 이미 만들어진 Supabase courses 표의 분야 코드를 A/E/W/C → A/S/W/X 로 바꾸는 마이그레이션 (한 번 실행, 여러 번 실행해도 안전)
-- 웹 쪽 마이그레이션 파일(20261201000100_courses_field_asxw.sql)을 그대로 가져왔다. 새로 만드는 표는 schema_courses.sql 에 이미 A/S/W/X 로 들어 있다.

-- 백엔드 교과목 테이블(public.courses)의 분야 코드를 A/S/W/X 로 통일한다.
-- 백엔드 schema_courses.sql 은 field_main/field_sub 를 ('A','E','W','C') 로 제한했다. E -> S(시스템), C -> X(보안).
-- 제약 이름은 데이터베이스에서 찾아 지우고 새로 만든다. 여러 번 실행해도 결과가 같다.
-- courses 테이블이 아직 없으면 아무 것도 하지 않는다.
do $$
declare r record;
begin
  if to_regclass('public.courses') is null then
    return;
  end if;

  -- 1) field_main / field_sub 에 걸린 기존 check 제약 삭제 (이름이 달라도 정의에 열 이름이 있으면 찾는다)
  for r in
    select con.conname
    from pg_constraint con
    where con.conrelid = 'public.courses'::regclass
      and con.contype = 'c'
      and exists (
        select 1 from unnest(con.conkey) k
        join pg_attribute a on a.attrelid = con.conrelid and a.attnum = k
        where a.attname in ('field_main', 'field_sub'))
  loop
    execute format('alter table public.courses drop constraint %I', r.conname);
  end loop;

  -- 2) 저장된 값 변환
  update public.courses set field_main = 'S' where field_main = 'E';
  update public.courses set field_main = 'X' where field_main = 'C';
  update public.courses set field_sub  = 'S' where field_sub  = 'E';
  update public.courses set field_sub  = 'X' where field_sub  = 'C';

  -- 3) 새 제약
  alter table public.courses
    add constraint courses_field_main_check check (field_main in ('A', 'S', 'W', 'X')),
    add constraint courses_field_sub_check  check (field_sub  in ('A', 'S', 'W', 'X'));
end $$;
