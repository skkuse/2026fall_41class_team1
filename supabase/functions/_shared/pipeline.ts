// AI 추천 단계 실행: select -> plan(두 선배) -> explain(학기별). 단계마다 결과를 저장하고, 실패는 실패로 기록한다(가짜 결과로 채우지 않는다).
// 런타임 중립 모듈이다 (AI provider·저장소·시계는 deps 로 주입).
import { ACTIVITIES, prepareStudent, type AiProvider } from './ai/index.mjs';
import { AI_DEFINITION, AI_INTERESTS } from './data/ai-data.generated.ts';
import { toAiRecord } from './adapter.ts';
import { AI_BY_ID, CATALOG, aiToSlug } from './catalog.ts';
import { enforcePath, filterCandidates, graduationContext, MAX_COURSES_PER_SEMESTER, placementRules } from './rules.ts';
import type { RunRecord, RunStore, StepRecord } from './store.ts';
import { PERSONAS, StageError, type AiInput, type DroppedItem, type PathOut, type Persona } from './types.ts';

export const ADAPTER_VERSION = 'ai-int-1';

export interface Deps {
  store: RunStore;
  makeProvider(onUsage: (u: unknown) => void): AiProvider;
  now(): number;
  newId(): string;
  config: { model: string; effort: string };
}
export type StageSpec = { kind: 'select' } | { kind: 'plan'; persona: Persona } | { kind: 'activities' } | { kind: 'explain'; term: string };
export const stageKey = (s: StageSpec) => (s.kind === 'select' ? 'select' : s.kind === 'plan' ? `plan:${s.persona}` : s.kind === 'activities' ? 'activities' : `explain:${s.term}`);

async function sha256Hex(text: string) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
export async function inputHash(input: AiInput) {
  const { profile, result, scenes, taken } = input;
  return sha256Hex(JSON.stringify({ v: ADAPTER_VERSION, profile, result, scenes: scenes.map((s) => s.id), taken: [...taken].sort() }));
}

/** 같은 입력(해시)의 가장 최근 실행을 다시 쓴다. fresh 면 새로 만든다. */
export async function startRun(deps: Deps, userId: string, input: AiInput, fresh = false): Promise<RunRecord> {
  const hash = await inputHash(input);
  if (!fresh) {
    const found = await deps.store.findRun(userId, hash);
    if (found) return found;
  }
  const run: RunRecord = {
    id: deps.newId(), user_id: userId, participant_code: input.participant_code ?? null, input_hash: hash, input,
    model: deps.config.model, effort: deps.config.effort, created_at: new Date(deps.now()).toISOString(),
  };
  await deps.store.createRun(run);
  return run;
}

/** 입력 -> 모델 입력. 학기 규칙으로 후보를 거르고, 규칙·졸업요건을 맥락에 넣는다. 결정적이라 단계마다 다시 계산해도 같다. */
export function prepareRun(input: AiInput) {
  let base;
  try {
    const { record } = toAiRecord(input);
    base = prepareStudent({ record, catalog: CATALOG, definition: AI_DEFINITION, interests: AI_INTERESTS, fewShot: true, planFewShot: false });
  } catch (e) {
    throw new StageError('BAD_INPUT', `입력을 AI 형식으로 바꾸지 못했습니다: ${(e as Error).message}`, 422, false);
  }
  const terms: string[] = base.semesters;
  const candidates = filterCandidates(base.candidates, terms);
  if (!candidates.length) throw new StageError('NO_CANDIDATES', '배치할 수 있는 후보 과목이 없습니다.', 422, false);
  const h = terms.length;
  const count = Math.min(candidates.length, Math.max(10, Math.min(24, h * 4 + 2)));
  const minimum = Math.min(count, Math.max(1, h * 2));
  const context = {
    ...base.context,
    constraints: {
      ...base.context.constraints,
      placement_rules: placementRules(terms),
      max_courses_per_semester: MAX_COURSES_PER_SEMESTER,
      graduation: graduationContext(input.profile.entryYear, input.taken),
    },
  };
  return { ...base, context, candidates, count, minimum, terms, takenAiIds: new Set<string>(base.context.student.completed_courses) };
}

// ───────── 단계 결과 -> 웹으로 보내는 view (웹 slug 사용) ─────────
const slugOf = (id: string) => aiToSlug(id) ?? id;
export function selectView(out: any) {
  return { courses: out.courses.map((c: any) => ({ id: slugOf(c.course_id), fit_reason: c.fit_reason, priority: c.priority })) };
}
export function planView(persona: Persona, out: { path: PathOut; dropped: DroppedItem[] }) {
  return {
    persona,
    goal: out.path.goal,
    semesters: out.path.semesters.map((s) => ({ term: s.semester, intent: s.intent, note: s.note, courses: s.course_ids.map(slugOf) })),
    dropped: out.dropped.map((d) => ({ term: d.semester, id: slugOf(d.course_id), reason: d.reason })),
  };
}
const actView = (a: any) => ({ id: a.activity_id, name: ACTIVITIES.find((x) => x.activity_id === a.activity_id)?.name ?? a.activity_id, kind: ACTIVITIES.find((x) => x.activity_id === a.activity_id)?.kind ?? '', priority: a.priority, purpose: a.purpose });
/** 비교과 단계 결과 -> 학기별 활동. 설명 단계 view 가 이 값을 합쳐서 쓴다. */
export function activitiesView(out: any) {
  return { terms: out.semesters.map((s: any) => ({ term: s.semester, industry: s.industry.map(actView), grad: s.grad.map(actView) })) };
}
export function explainView(term: string, out: any, acts?: any) {
  const own = { industry: (out.activities?.industry ?? []).map(actView), grad: (out.activities?.grad ?? []).map(actView) };
  // 비교과 전용 단계가 끝났으면 그 결과를 쓰고, 없으면(예전 실행) 설명 단계가 만든 활동을 쓴다.
  const fromStage = acts?.terms?.find((t: any) => t.term === term);
  return {
    term,
    summary: out.summary,
    difference: out.difference_summary,
    courses: out.course_reasons.map((r: any) => ({ persona: r.persona, id: slugOf(r.course_id), why_course: r.why_course, why_you: r.why_you, why_now: r.why_now })),
    activities: fromStage ? { industry: fromStage.industry, grad: fromStage.grad } : own,
  };
}
export function viewOf(stage: string, output: any, acts?: any) {
  if (stage === 'select') return selectView(output);
  if (stage.startsWith('plan:')) return planView(stage.slice(5) as Persona, output);
  if (stage === 'activities') return activitiesView(output);
  return explainView(stage.slice(8), output, acts ? activitiesView(acts) : undefined);
}

// ───────── 진행 상태·재개 ─────────
export type Progress = { select: string; plan: Record<Persona, string>; activities: string; explain: Record<string, string> };
const stat = (steps: StepRecord[], k: string) => steps.find((s) => s.stage === k)?.status ?? 'pending';
export function progressOf(steps: StepRecord[], terms: string[]): Progress {
  return {
    select: stat(steps, 'select'),
    plan: { industry: stat(steps, 'plan:industry'), grad: stat(steps, 'plan:grad') },
    activities: stat(steps, 'activities'),
    explain: Object.fromEntries(terms.map((t) => [t, stat(steps, `explain:${t}`)])),
  };
}
/** 아직 ok 가 아닌 첫 단계 (다음에 호출할 것). 모두 끝났으면 null. 프론트도 같은 순서로 이어 간다. */
export function nextStep(steps: StepRecord[], terms: string[]): StageSpec | null {
  if (stat(steps, 'select') !== 'ok') return { kind: 'select' };
  for (const p of PERSONAS) if (stat(steps, `plan:${p}`) !== 'ok') return { kind: 'plan', persona: p };
  if (stat(steps, 'activities') !== 'ok') return { kind: 'activities' };
  for (const t of terms) if (stat(steps, `explain:${t}`) !== 'ok') return { kind: 'explain', term: t };
  return null;
}

export type StageResult =
  | { ok: true; cached: boolean; step: StepRecord; view: unknown; progress: Progress }
  | { ok: false; step: StepRecord; error: { code: string; message: string; retryable: boolean; status: number }; progress: Progress };

const needOk = (steps: StepRecord[], key: string) => {
  const s = steps.find((x) => x.stage === key);
  if (!s || s.status !== 'ok') throw new StageError('PREVIOUS_STAGE_MISSING', `먼저 ${key} 단계가 끝나야 합니다.`, 409, false);
  return s.output as any;
};

export async function runStage(deps: Deps, run: RunRecord, spec: StageSpec): Promise<StageResult> {
  const key = stageKey(spec);
  const prepared = (() => {
    try { return prepareRun(run.input); } catch (e) { return e as StageError; }
  })();
  const terms: string[] = prepared instanceof Error ? [] : prepared.terms;
  const steps = await deps.store.getSteps(run.id);
  const existing = steps.find((s) => s.stage === key);
  const actsOut = () => steps.find((x) => x.stage === 'activities' && x.status === 'ok')?.output;
  if (existing?.status === 'ok') return { ok: true, cached: true, step: existing, view: viewOf(key, existing.output, actsOut()), progress: progressOf(steps, terms) };

  const started = deps.now();
  const usage: unknown[] = [];
  const base = { run_id: run.id, user_id: run.user_id, participant_code: run.participant_code, stage: key, usage, model: deps.config.model, effort: deps.config.effort };
  try {
    if (prepared instanceof Error) throw prepared;
    if (spec.kind === 'explain' && !terms.includes(spec.term)) throw new StageError('BAD_REQUEST', '계획 학기가 아닙니다.', 400, false);
    const provider = deps.makeProvider((u) => usage.push(u));
    let output: unknown;
    if (spec.kind === 'select') {
      output = await provider.selectCourses(prepared);
    } else {
      const pool = needOk(steps, 'select');
      const metadata = pool.courses.map((c: any) => AI_BY_ID[c.course_id]);
      if (spec.kind === 'plan') {
        const raw = await provider.planPath({ ...prepared, pool, metadata, persona: spec.persona });
        const fixed = enforcePath(raw, terms, prepared.takenAiIds);
        if (!fixed.path.semesters.some((s) => s.course_ids.length)) throw new StageError('RULES_EMPTY', '학기 규칙을 적용하니 남는 과목이 없습니다. 다시 시도해 주세요.');
        output = fixed;
      } else if (spec.kind === 'activities') {
        const paths = { industry: needOk(steps, 'plan:industry').path, grad: needOk(steps, 'plan:grad').path };
        output = await provider.planActivities({ ...prepared, pool, metadata, paths, semesters: terms });
      } else {
        const paths = { industry: needOk(steps, 'plan:industry').path, grad: needOk(steps, 'plan:grad').path };
        // 비교과는 전용 단계가 만들므로 설명 호출에는 활동 목록을 보내지 않는다.
        output = await provider.explainSemester({ ...prepared, pool, metadata, paths, semester: spec.term, withActivities: false });
      }
    }
    const step = await deps.store.saveStep({ ...base, status: 'ok', output, error: null, latency_ms: deps.now() - started, updated_at: new Date(deps.now()).toISOString() });
    const all = await deps.store.getSteps(run.id);
    return { ok: true, cached: false, step, view: viewOf(key, output, all.find((x) => x.stage === 'activities' && x.status === 'ok')?.output), progress: progressOf(all, terms) };
  } catch (e) {
    const err = e as StageError & { code?: string; status?: number };
    const error = { code: err.code ?? 'INTERNAL', message: err.message || '알 수 없는 오류', retryable: (err as StageError).retryable ?? true, status: err.status ?? 502 };
    const step = await deps.store.saveStep({ ...base, status: 'failed', output: null, error: { code: error.code, message: error.message }, latency_ms: deps.now() - started, updated_at: new Date(deps.now()).toISOString() });
    return { ok: false, step, error, progress: progressOf(await deps.store.getSteps(run.id), terms) };
  }
}
