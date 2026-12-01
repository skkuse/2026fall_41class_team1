// 앱 전체 상태. 브라우저(localStorage)에 저장하고, Supabase가 연결돼 있으면 계정에도 저장한다.
import { useSyncExternalStore } from 'react';
import type { Persona } from '../data/profiles';
import type { Field } from '../data/survey';
import type { PlanItem, Profile, Ref, SeniorPlan } from '../logic/plan';
import type { ActView, ExplainView, PlanView, SelectView } from '../logic/aiPlan';
import { emptyAnswers, type Answers, type Result } from '../logic/scoring';

export interface Proposal {
  id: string;
  term: string;
  fromKey: string;
  from: Ref;
  to: Ref;
}
export interface Change extends Proposal {
  at: string;
  /** 되돌리기용 원래 항목 */
  fromItem: PlanItem;
}
export interface ChatMsg {
  id: string;
  role: 'user' | 'senior' | 'system';
  text: string;
  ref?: { key: string; name: string };
  proposal?: Proposal;
  proposalState?: 'open' | 'applied' | 'dismissed';
  changeId?: string;
}

/** AI 추천 진행 상태 (새로고침해도 이어서 하도록 저장한다. 단계 결과의 원본은 서버 DB) */
export interface AiRunState {
  /** 입력이 같은지 비교하는 키. 달라지면 새로 시작한다 */
  key: string;
  runId: string | null;
  terms: string[];
  select?: SelectView;
  paths: Partial<Record<Persona, PlanView>>;
  details: Record<string, ExplainView>;
  /** 비교과 전용 단계 결과 (학기별). 설명 단계 결과와 합쳐서 쓴다 */
  acts?: Record<string, Record<Persona, ActView[]>>;
  error: { stage: string; message: string; retryable: boolean } | null;
  /** 단계별 걸린 시간(ms, 브라우저에서 잰 값) — 리허설용 */
  timings: Record<string, number>;
}

export interface AppState {
  profile: Profile | null;
  taken: string[];
  answers: Answers;
  result: Result | null;
  plan: SeniorPlan | null;
  changes: Change[];
  chats: Record<Persona, ChatMsg[]>;
  saved: { at: string; persona: Persona; plan: SeniorPlan; changes: number } | null;
  checks: Record<string, boolean>;
  user: { id: string; email?: string; name?: string; demo?: boolean } | null;
  loginAsked: boolean;
  /** UT 참가자 코드 (선택 입력, 예: P01). 채팅·추천 로그에 같이 남긴다 */
  participantCode: string;
  ai: AiRunState | null;
}

const KEY = 'sw-mbti:v5';

export const initialState = (): AppState => ({
  profile: null,
  taken: [],
  answers: emptyAnswers(),
  result: null,
  plan: null,
  changes: [],
  chats: { industry: [], grad: [] },
  saved: null,
  checks: {},
  user: null,
  loginAsked: false,
  participantCode: '',
  ai: null,
});

const LEGACY_FIELD: Record<string, string> = { E: 'S', C: 'X' };

/** 예전 분야 코드(E·C)로 저장된 상태를 새 코드(S·X)로 바꾼다. 분야 값(field·fieldPick)과 결과 코드(JM-EK 등)만 건드린다. */
export function migrateLegacyFields<T>(v: T): T {
  if (Array.isArray(v)) return v.map(migrateLegacyFields) as unknown as T;
  if (v && typeof v === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      if ((k === 'field' || k === 'fieldPick') && typeof x === 'string' && x in LEGACY_FIELD) out[k] = LEGACY_FIELD[x];
      else if (k === 'code' && typeof x === 'string') out[k] = x.replace(/^([JG][MS]-)([EC])([PUK])$/, (_m, a, f, r) => a + LEGACY_FIELD[f] + r);
      else out[k] = migrateLegacyFields(x);
    }
    return out as T;
  }
  return v;
}

function load(): AppState {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...initialState(), ...migrateLegacyFields(JSON.parse(raw)) };
  } catch {
    /* 저장소를 못 쓰면 새로 시작 */
  }
  return initialState();
}

let state: AppState = load();
const listeners = new Set<() => void>();
const persistHooks = new Set<(s: AppState) => void>();

export function getState() {
  return state;
}

export function setState(patch: Partial<AppState> | ((s: AppState) => Partial<AppState>)) {
  const p = typeof patch === 'function' ? patch(state) : patch;
  state = { ...state, ...p };
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* 사생활 보호 모드 등 */
  }
  listeners.forEach((l) => l());
  persistHooks.forEach((h) => h(state));
}

export function onPersist(h: (s: AppState) => void) {
  persistHooks.add(h);
  return () => persistHooks.delete(h);
}

export function useApp<T>(sel: (s: AppState) => T): T {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => sel(state),
  );
}

// ── 자주 쓰는 갱신 ──
export const setBip = (id: string, v: number) => setState((s) => ({ answers: { ...s.answers, bip: { ...s.answers.bip, [id]: v } } }));
export const setScenes = (scenes: string[]) => setState((s) => ({ answers: { ...s.answers, scenes, fieldPick: undefined } }));
export const setFieldPick = (f: Field) => setState((s) => ({ answers: { ...s.answers, fieldPick: f } }));
export const setRole = (id: 'Q12' | 'Q13', i: number) => setState((s) => ({ answers: { ...s.answers, roles: { ...s.answers.roles, [id]: i } } }));

export function resetSurvey() {
  setState({ answers: emptyAnswers(), result: null, plan: null, ai: null, changes: [], chats: { industry: [], grad: [] }, loginAsked: false });
}

export function resetAll() {
  const user = state.user;
  const participantCode = state.participantCode;
  state = initialState();
  setState({ user, participantCode });
}

/** 화면에서 부르는 이름: 가입 이름 → 이메일 앞부분 → '회원' */
export const displayName = (u: AppState['user']) => u?.name?.trim() || u?.email?.split('@')[0] || '회원';

export const uid = () => Math.random().toString(36).slice(2, 10);
