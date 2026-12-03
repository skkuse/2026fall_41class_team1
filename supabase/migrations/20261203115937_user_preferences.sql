-- 마음함: 실제 DB 식별자를 저장한다. courses, activity_types가 선행 설치되어야 한다.
create table public.user_preferences (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  item_type text not null check (item_type in ('course', 'activity')),
  item_id text not null,
  reaction text not null check (reaction in ('like', 'pass')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  course_id bigint generated always as (case when item_type = 'course' then item_id::bigint end) stored references public.courses(id),
  activity_id text generated always as (case when item_type = 'activity' then item_id end) stored references public.activity_types(activity_id),
  primary key (user_id, item_type, item_id),
  constraint user_preferences_canonical_id check (
    (item_type = 'course' and item_id = course_id::text)
    or (item_type = 'activity' and length(item_id) > 0)
  )
);
create index user_preferences_course_idx on public.user_preferences(course_id) where course_id is not null;
create index user_preferences_activity_idx on public.user_preferences(activity_id) where activity_id is not null;
create index user_preferences_likes_idx on public.user_preferences(user_id, updated_at desc) where reaction = 'like';

create function public.user_preferences_set_timestamps() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := now();
  else
    new.created_at := old.created_at;
  end if;
  new.updated_at := now();
  return new;
end;
$$;
create trigger user_preferences_timestamps
before insert or update on public.user_preferences
for each row execute function public.user_preferences_set_timestamps();
revoke execute on function public.user_preferences_set_timestamps() from public, anon, authenticated;

alter table public.user_preferences enable row level security;
revoke all on public.user_preferences from public, anon, authenticated;
grant select, insert, update, delete on public.user_preferences to authenticated;
create policy user_preferences_select_own on public.user_preferences
for select to authenticated using ((select auth.uid()) = user_id);
create policy user_preferences_insert_own on public.user_preferences
for insert to authenticated with check ((select auth.uid()) = user_id);
create policy user_preferences_update_own on public.user_preferences
for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy user_preferences_delete_own on public.user_preferences
for delete to authenticated using ((select auth.uid()) = user_id);

comment on table public.user_preferences is '마음함: 사용자별 교과/비교과 좋아요·별로. 마음함에는 like만 표시한다.';
comment on column public.user_preferences.item_id is '교과는 courses.id의 정규 십진 문자열, 비교과는 activity_types.activity_id.';
comment on column public.user_preferences.course_id is '교과 참조 무결성 및 조회 조인용 생성 컬럼.';
comment on column public.user_preferences.activity_id is '비교과 참조 무결성 및 조회 조인용 생성 컬럼.';
