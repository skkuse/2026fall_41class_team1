import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ACTIVITY_BY_ID, COURSES } from '../data/catalog';
import { ACTIVITY_IDS, COURSE_IDS, canSavePreference, matchesPreference, resolvePreferenceId } from './preferenceIds';

// Supabase 클라이언트 흉내: 마지막 호출을 기록한다
const calls: { table?: string; op?: string; args?: unknown[]; filters: [string, unknown][] } = { filters: [] };
let user: { id: string } | null = { id: 'user-1' };
let nextError: { message: string } | null = null;
function builder() {
  const b: Record<string, unknown> = {};
  const chain = (name: string) => (...args: unknown[]) => {
    if (name === 'eq') calls.filters.push([args[0] as string, args[1]]);
    else if (name !== 'order') { calls.op = name; calls.args = args; }
    return b;
  };
  for (const m of ['upsert', 'delete', 'select', 'eq', 'order']) b[m] = chain(m);
  b.then = (ok: (v: unknown) => void) => ok({ data: [], error: nextError });
  return b;
}
vi.mock('./supabase', () => ({
  supabase: {
    auth: { getUser: async () => ({ data: { user }, error: null }) },
    from: (table: string) => { calls.table = table; return builder(); },
  },
}));
const { savePreference, removePreference, listPreferences } = await import('./preferences');

// 운영 DB activity_types 27개 (12/3 기준, AI팀 정경훈 목록 v2)
const DB_ACTIVITY_IDS = ['ACT_HACK', 'ACT_OSS', 'ACT_PROJECT', 'ACT_CTF', 'ACT_STUDY', 'ACT_URP', 'ACT_PAPER', 'ACT_SEMINAR', 'ACT_INTERN',
  'ACT_TEAM', 'ACT_AI_CONTEST', 'ACT_AI_IDEA', 'ACT_MAKER', 'ACT_SERVICE_CONTEST', 'ACT_SERVICE_FIX', 'ACT_SEC_TOOL', 'ACT_ALGO',
  'ACT_PROBLEM_STUDY', 'ACT_USER_RESEARCH', 'ACT_UI_CLONE', 'ACT_LOAD_DEPLOY', 'ACT_STARTUP', 'ACT_INDUSTRY_PROJECT', 'ACT_GLOBAL',
  'ACT_CLUB', 'ACT_MENTOR', 'ACT_PORTFOLIO'];

describe('마음함 ID 변환', () => {
  it('카탈로그 76과목이 모두 서로 다른 DB ID 로 연결된다', () => {
    expect(COURSES).toHaveLength(76);
    for (const c of COURSES) expect(COURSE_IDS[c.id], c.id).toBeTypeOf('number');
    const ids = Object.values(COURSE_IDS);
    expect(new Set(ids).size).toBe(ids.length);
    expect(Object.keys(COURSE_IDS).sort()).toEqual(COURSES.map((c) => c.id).sort());
  });

  it('활동 매핑은 화면에 있는 활동 → DB 에 있는 활동 종류만 가리킨다', () => {
    for (const [web, db] of Object.entries(ACTIVITY_IDS)) {
      expect(ACTIVITY_BY_ID[web], web).toBeDefined();
      expect(DB_ACTIVITY_IDS, db).toContain(db);
    }
  });

  it('웹 ID·DB ID 를 DB ID 로 바꾸고, 모르는 항목은 저장하지 않는다', () => {
    expect(resolvePreferenceId('course', 'os')).toBe('9');
    expect(resolvePreferenceId('course', 9)).toBe('9');
    expect(resolvePreferenceId('activity', 'hackathon')).toBe('ACT_HACK');
    expect(resolvePreferenceId('activity', 'ACT_GLOBAL')).toBe('ACT_GLOBAL');
    expect(() => resolvePreferenceId('course', 'nope')).toThrow();
    expect(() => resolvePreferenceId('course', '09')).toThrow();
    expect(() => resolvePreferenceId('activity', 'sw_contest')).toThrow();
    expect(() => resolvePreferenceId('course', 'toString')).toThrow();
    expect(canSavePreference('activity', 'req_intern')).toBe(false);
    expect(canSavePreference('course', 'db')).toBe(true);
  });

  it('하트 복원: 같은 종류·같은 DB ID 일 때만 일치', () => {
    expect(matchesPreference('course', 'os', { item_type: 'course', item_id: '9' })).toBe(true);
    expect(matchesPreference('course', 'db', { item_type: 'course', item_id: '9' })).toBe(false);
    expect(matchesPreference('activity', 'os', { item_type: 'course', item_id: '9' })).toBe(false);
    expect(matchesPreference('activity', 'sw_contest', { item_type: 'activity', item_id: 'ACT_HACK' })).toBe(false);
  });
});

describe('마음함 저장·삭제·조회', () => {
  beforeEach(() => {
    calls.table = calls.op = undefined;
    calls.args = undefined;
    calls.filters = [];
    user = { id: 'user-1' };
    nextError = null;
  });

  it('저장은 DB ID 로 upsert 한다 (같은 항목은 반응만 바뀜)', async () => {
    await savePreference('course', 'os', 'pass');
    expect(calls.table).toBe('user_preferences');
    expect(calls.op).toBe('upsert');
    expect(calls.args).toEqual([{ user_id: 'user-1', item_type: 'course', item_id: '9', reaction: 'pass' }, { onConflict: 'user_id,item_type,item_id' }]);
  });

  it('삭제는 본인·종류·ID 로 거른다', async () => {
    await removePreference('activity', 'hackathon');
    expect(calls.op).toBe('delete');
    expect(calls.filters).toEqual([['user_id', 'user-1'], ['item_type', 'activity'], ['item_id', 'ACT_HACK']]);
  });

  it('조회 기본값은 좋아요만, includePass 면 별로도', async () => {
    await listPreferences();
    expect(calls.filters).toContainEqual(['reaction', 'like']);
    calls.filters = [];
    await listPreferences({ kind: 'course', includePass: true });
    expect(calls.filters).toEqual([['user_id', 'user-1'], ['item_type', 'course']]);
  });

  it('로그인 안 됨·DB 오류·연결 안 된 항목은 오류를 던진다', async () => {
    user = null;
    await expect(savePreference('course', 'os')).rejects.toThrow('로그인');
    user = { id: 'user-1' };
    nextError = { message: 'permission denied' };
    await expect(savePreference('course', 'os')).rejects.toEqual({ message: 'permission denied' });
    nextError = null;
    calls.op = undefined;
    await expect(savePreference('activity', 'paper_contest')).rejects.toThrow('연결되지 않은');
    expect(calls.op).toBeUndefined();
  });
});
