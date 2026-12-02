// AI 추천 실행기. 브라우저가 Edge Function 단계(ai-select → ai-plan×2 → ai-explain×학기)를 순서대로 부르고, 결과를 상태에 쌓는다.
//  - Supabase 가 설정된 라이브 모드에서만 쓴다. 데모 모드(LIVE=false)는 기존 규칙 엔진(SeniorLoading)을 그대로 쓴다.
//  - 실패해도 규칙 엔진 결과로 조용히 바꾸지 않는다. 오류를 상태(ai.error)에 남기고 사용자가 다시 시도한다.
//  - 단계 결과는 서버 DB 에도 있으므로 재시도하면 끝난 단계는 다시 계산하지 않는다.
import { SCENES } from '../data/survey';
import { TYPES, type Persona } from '../data/profiles';
import { buildAiSeniorPlan, mergeAiPlan, type AiStageViews, type ExplainView, type PlanView, type SelectView } from '../logic/aiPlan';
import type { Profile } from '../logic/plan';
import { isComplete } from '../logic/scoring';
import { getState, setState, type AiRunState, type AppState } from '../state/store';
import { flushUserState, requireAccessToken, FUNCTIONS_URL, LIVE } from './supabase';

export const AI_ENABLED = LIVE;
const PERSONAS: Persona[] = ['industry', 'grad'];
const DEFAULT_PROFILE: Profile = { entryYear: 24, grade: 3, semester: 1 };

export function buildAiInput(s: Pick<AppState, 'profile' | 'result' | 'answers' | 'taken' | 'participantCode'>) {
  const r = s.result;
  if (!r) return null;
  const t = TYPES[r.type];
  return {
    profile: s.profile ?? DEFAULT_PROFILE,
    result: { appSum: r.appSum, carSum: r.carSum, app: r.app, car: r.car, appLevel: r.appLevel, carLevel: r.carLevel, type: r.type, field: r.field, tags: r.tags, role1: r.role1, role2: r.role2, code: r.code },
    scenes: s.answers.scenes.map((id) => ({ id, text: SCENES.find((x) => x.id === id)?.text ?? id })),
    taken: s.taken,
    typeInfo: { name: t.name, axis: t.axis, description: t.description, strength: t.strength, activities: t.activities, tip: t.tip },
    participant_code: s.participantCode || null,
  };
}
/** 입력이 같은지 비교하는 키 (참가자 코드는 제외) */
const keyOf = (input: NonNullable<ReturnType<typeof buildAiInput>>) => JSON.stringify({ p: input.profile, r: input.result, s: input.scenes.map((x) => x.id), t: [...input.taken].sort() });

export class AiStageError extends Error {
  constructor(public stage: string, message: string, public retryable: boolean) {
    super(message);
  }
}

function assertRun(owner: string, key: string, stage: string) {
  const s = getState();
  const input = buildAiInput(s);
  if (s.user?.id !== owner || !input || keyOf(input) !== key || s.ai?.key !== key) {
    throw new AiStageError(stage, '계정 또는 추천 입력이 변경됐어요. 다시 시도해 주세요.', true);
  }
}

async function call(fn: 'ai-select' | 'ai-plan' | 'ai-explain', stage: string, body: unknown, owner: string, key: string) {
  assertRun(owner, key, stage);
  const token = await requireAccessToken().catch((e: Error) => { throw new AiStageError(stage, e.message, true); });
  assertRun(owner, key, stage);
  const t0 = performance.now();
  setStage(stage);
  let res: Response;
  try {
    res = await fetch(`${FUNCTIONS_URL}/${fn}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, apikey: import.meta.env.VITE_SUPABASE_ANON_KEY },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(150000),
    });
  } catch (e) {
    if ((e as Error)?.name === 'TimeoutError') throw new AiStageError(stage, `서버 응답이 2분 넘게 없어요 (${stage}). 다시 시도해 주세요.`, true);
    throw new AiStageError(stage, '서버에 연결하지 못했어요. 네트워크를 확인하고 다시 시도해 주세요.', true);
  }
  const ms = Math.round(performance.now() - t0);
  const json = await res.json().catch(() => null);
  console.info(`[ai] ${stage} ${res.status} ${ms}ms`);
  if (!res.ok || !json || json.error) throw new AiStageError(stage, json?.error?.message ?? `서버 오류 (${res.status})`, json?.error?.retryable ?? res.status >= 500);
  assertRun(owner, key, stage);
  return { json, ms };
}

const patchAi = (fn: (a: AiRunState) => Partial<AiRunState>) => setState((s) => ({ ai: s.ai ? { ...s.ai, ...fn(s.ai) } : s.ai }));
const setStage = (stage: string) => patchAi(() => ({ stage, stageAt: Date.now() }));
const views = (a: AiRunState): AiStageViews | null =>
  a.select && a.paths.industry && a.paths.grad ? { select: a.select, paths: { industry: a.paths.industry, grad: a.paths.grad }, details: a.details } : null;

function refreshPlan(first: boolean) {
  const s = getState();
  const v = s.ai && views(s.ai);
  if (!v || !s.result) return;
  const next = buildAiSeniorPlan(s.result, s.taken, v);
  if (first || !s.plan || s.plan.source !== 'ai') setState({ plan: next, changes: [] });
  else setState({ plan: mergeAiPlan(s.plan, next, new Set(s.changes.map((c) => c.term))) });
}

export type AiPhase = 'select' | 'paths' | 'ready';
let running: Promise<void> | null = null;

/** 이미 이 입력의 AI 플랜이 화면에 있는지 */
export function hasAiPlan(): boolean {
  const s = getState();
  const input = buildAiInput(s);
  return !!(s.plan?.source === 'ai' && s.ai && input && s.ai.key === keyOf(input) && views(s.ai));
}

/**
 * AI 추천을 이어서 실행한다. 두 선배 경로가 준비되면 plan 을 만들어 onReady 를 부르고(화면 이동), 상세 설명은 뒤에서 계속 채운다.
 * 실패하면 ai.error 에 남기고 reject 한다. 같은 호출이 이미 돌고 있으면 그 Promise 를 돌려준다.
 */
export function runAiPlan(opts: { onPhase?: (p: AiPhase) => void; fresh?: boolean } = {}): Promise<void> {
  if (running) return running;
  running = (async () => {
    const s0 = getState();
    const input = buildAiInput(s0);
    if (!input) throw new AiStageError('input', '검사 결과가 없어요.', false);
    const key = keyOf(input);
    const owner = s0.user?.id ?? '';
    if (opts.fresh || !s0.ai || s0.ai.key !== key) setState({ ai: { key, runId: null, terms: [], paths: {}, details: {}, error: null, timings: {} } });
    patchAi(() => ({ error: null }));
    const wasReady = !opts.fresh && hasAiPlan();
    const fail = (e: unknown) => {
      const err = e instanceof AiStageError ? e : new AiStageError('unknown', (e as Error).message, true);
      if (getState().user?.id === owner && getState().ai?.key === key) patchAi(() => ({ error: { stage: err.stage, message: err.message, retryable: err.retryable } }));
      throw err;
    };
    const time = (stage: string, ms: number) => patchAi((a) => ({ timings: { ...a.timings, [stage]: ms } }));
    try {
      // AI 실행 직전 인증, 입력 완전성, 실제 DB 저장 성공을 확인한다.
      setStage('save');
      if (!owner || s0.user?.demo) throw new AiStageError('auth', '로그인한 뒤 추천을 받아 주세요.', true);
      if (!s0.profile || !isComplete(s0.answers)) throw new AiStageError('input', '학적 정보와 설문 응답을 모두 완료해 주세요.', false);
      await requireAccessToken().catch((e: Error) => { throw new AiStageError('auth', e.message, true); });
      await flushUserState().catch((e: Error) => { throw new AiStageError('save', e.message, true); });
      assertRun(owner, key, 'input');
      // 1차 후보
      if (!getState().ai!.select || !getState().ai!.runId) {
        opts.onPhase?.('select');
        const { json, ms } = await call('ai-select', 'select', { input, fresh: opts.fresh === true }, owner, key);
        patchAi(() => ({ runId: json.run_id, terms: json.terms, select: json.view as SelectView }));
        time('select', ms);
      }
      // 두 선배 경로 (병렬)
      const need = PERSONAS.filter((p) => !getState().ai!.paths[p]);
      if (need.length) {
        opts.onPhase?.('paths');
        const out = await Promise.allSettled(
          need.map(async (persona) => {
            const { json, ms } = await call('ai-plan', `plan:${persona}`, { run_id: getState().ai!.runId, persona }, owner, key);
            patchAi((a) => ({ paths: { ...a.paths, [persona]: json.view as PlanView } }));
            time(`plan:${persona}`, ms);
          }),
        );
        const bad = out.find((o) => o.status === 'rejected') as PromiseRejectedResult | undefined;
        if (bad) throw bad.reason;
      }
      assertRun(owner, key, 'paths');
      refreshPlan(!wasReady);
      opts.onPhase?.('ready');
      // 학기별 상세 설명 (2개씩 병렬). 한 학기가 실패해도 나머지는 계속하고, 마지막에 오류로 알린다.
      const terms = getState().ai!.terms;
      let next = 0;
      let firstErr: unknown = null;
      await Promise.all(
        Array.from({ length: Math.min(2, terms.length) }, async () => {
          while (next < terms.length) {
            const term = terms[next++];
            assertRun(owner, key, `explain:${term}`);
            if (getState().ai!.details[term]) continue;
            try {
              const { json, ms } = await call('ai-explain', `explain:${term}`, { run_id: getState().ai!.runId, term }, owner, key);
              patchAi((a) => ({ details: { ...a.details, [term]: json.view as ExplainView } }));
              time(`explain:${term}`, ms);
              refreshPlan(false);
            } catch (e) {
              firstErr ??= e;
            }
          }
        }),
      );
      if (firstErr) throw firstErr;
    } catch (e) {
      fail(e);
    }
  })().finally(() => {
    running = null;
  });
  return running;
}

/** 상세 설명이 아직 덜 끝났는지 (개요 화면의 안내용) */
export const missingDetails = (a: AiRunState | null) => (a ? a.terms.filter((t) => !a.details[t]) : []);
