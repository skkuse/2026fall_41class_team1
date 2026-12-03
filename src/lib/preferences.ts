// 마음함: 사용자별 교과·비교과 좋아요(like)·별로(pass)를 Supabase user_preferences 에 저장한다.
// RLS 로 본인 행만 읽고 쓴다. 익명 로그인 세션도 authenticated 라서 저장할 수 있다. 데모 모드(Supabase 없음)는 저장하지 않는다.
// 표 정의: supabase/migrations/20261203115937_user_preferences.sql (운영 DB 에 적용됨). 사용법: docs/maeumham.md
import { supabase } from './supabase';
import { resolvePreferenceId, type PreferenceKind, type Reaction } from './preferenceIds';

export { canSavePreference, matchesPreference, resolvePreferenceId } from './preferenceIds';
export type { PreferenceKind, Reaction } from './preferenceIds';

export interface Preference {
  item_type: PreferenceKind;
  item_id: string;
  reaction: Reaction;
  created_at: string;
  updated_at: string;
  course: { id: number; name: string; course_code: string | null } | null;
  activity: { activity_id: string; name: string } | null;
}

async function context() {
  if (!supabase) throw new Error('Supabase 연결이 필요합니다.');
  const { data, error } = await supabase.auth.getUser();
  if (error) throw error;
  if (!data.user) throw new Error('로그인이 필요합니다.');
  return { client: supabase, userId: data.user.id };
}

/** 좋아요·별로 저장. 화면의 웹 ID 와 DB ID 를 모두 받고, DB 에는 DB ID 만 저장한다. 같은 항목이면 반응만 바꾼다 */
export async function savePreference(kind: PreferenceKind, id: string | number, reaction: Reaction = 'like'): Promise<void> {
  const item_id = resolvePreferenceId(kind, id);
  const { client, userId } = await context();
  const { error } = await client
    .from('user_preferences')
    .upsert({ user_id: userId, item_type: kind, item_id, reaction }, { onConflict: 'user_id,item_type,item_id' });
  if (error) throw error;
}

/** 반응 취소 (행 삭제) */
export async function removePreference(kind: PreferenceKind, id: string | number): Promise<void> {
  const item_id = resolvePreferenceId(kind, id);
  const { client, userId } = await context();
  const { error } = await client.from('user_preferences').delete().eq('user_id', userId).eq('item_type', kind).eq('item_id', item_id);
  if (error) throw error;
}

/** 목록 조회. 기본값은 마음함(좋아요만). 화면의 하트·별로 표시를 복원할 때는 includePass: true */
export async function listPreferences(options: { kind?: PreferenceKind; includePass?: boolean } = {}): Promise<Preference[]> {
  const { client, userId } = await context();
  let query = client
    .from('user_preferences')
    .select('item_type,item_id,reaction,created_at,updated_at,course:courses(id,name,course_code),activity:activity_types(activity_id,name)')
    .eq('user_id', userId);
  if (options.kind) query = query.eq('item_type', options.kind);
  if (!options.includePass) query = query.eq('reaction', 'like');
  const { data, error } = await query.order('updated_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as unknown as Preference[];
}
