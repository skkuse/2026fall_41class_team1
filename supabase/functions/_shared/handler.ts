// ai-select / ai-plan / ai-explain 가 공유하는 요청 처리 (인증·HTTP 는 serve.ts 가 맡고, 여기는 순수하게 JSON 만 다룬다).
import { nextStep, progressOf, prepareRun, runStage, startRun, type Deps } from './pipeline.ts';
import { PERSONAS, StageError, type AiInput, type Persona } from './types.ts';

const bad = (m: string) => new StageError('BAD_REQUEST', m, 400, false);
const isStr = (v: unknown, max = 2000): v is string => typeof v === 'string' && v.length <= max;
const isInt = (v: unknown, a: number, b: number): v is number => Number.isInteger(v) && (v as number) >= a && (v as number) <= b;

export function parseInput(raw: any): AiInput {
  if (!raw || typeof raw !== 'object') throw bad('input 이 없습니다.');
  const { profile: p, result: r, scenes, taken, typeInfo: t } = raw;
  if (!p || !isInt(p.entryYear, 20, 40) || !isInt(p.grade, 1, 8) || ![1, 2].includes(p.semester)) throw bad('profile 이 올바르지 않습니다.');
  if (!r || !['M', 'S'].includes(r.app) || !['J', 'G'].includes(r.car) || !['JM', 'JS', 'GM', 'GS'].includes(r.type) || !['A', 'S', 'W', 'X'].includes(r.field)) throw bad('result 가 올바르지 않습니다.');
  if (![r.appLevel, r.carLevel].every((x) => isInt(x, 1, 3)) || !isInt(r.appSum, -10, 10) || !isInt(r.carSum, -10, 10)) throw bad('result 점수가 올바르지 않습니다.');
  if (!['P', 'U', 'K'].includes(r.role1) || (r.role2 !== null && !['P', 'U', 'K'].includes(r.role2)) || !isStr(r.code, 20) || !Array.isArray(r.tags)) throw bad('result 역할이 올바르지 않습니다.');
  if (!Array.isArray(scenes) || scenes.length < 1 || scenes.length > 3 || scenes.some((s: any) => !isStr(s?.id, 10) || !isStr(s?.text, 200))) throw bad('scenes 가 올바르지 않습니다.');
  if (!Array.isArray(taken) || taken.length > 200 || taken.some((x: unknown) => !isStr(x, 40))) throw bad('taken 이 올바르지 않습니다.');
  if (!t || !['name', 'axis', 'description', 'strength', 'activities', 'tip'].every((k) => isStr(t[k], 1500))) throw bad('typeInfo 가 올바르지 않습니다.');
  const code = typeof raw.participant_code === 'string' ? raw.participant_code.trim().slice(0, 40) : '';
  return {
    profile: { entryYear: p.entryYear, grade: p.grade, semester: p.semester },
    result: { appSum: r.appSum, carSum: r.carSum, app: r.app, car: r.car, appLevel: r.appLevel, carLevel: r.carLevel, type: r.type, field: r.field, tags: r.tags.filter((x: unknown) => typeof x === 'string').slice(0, 10), role1: r.role1, role2: r.role2, code: r.code },
    scenes: scenes.map((s: any) => ({ id: s.id, text: s.text })),
    taken: [...new Set<string>(taken)],
    typeInfo: { name: t.name, axis: t.axis, description: t.description, strength: t.strength, activities: t.activities, tip: t.tip },
    participant_code: code || null,
  };
}

export interface HttpOut {
  status: number;
  json: unknown;
}

/** stage: 'select' | 'plan' | 'activities' | 'explain'. userId 는 JWT 검증을 마친 값이어야 한다. */
export async function handleStage(deps: Deps, userId: string, stage: 'select' | 'plan' | 'activities' | 'explain', body: any): Promise<HttpOut> {
  try {
    let run;
    if (stage === 'select') {
      run = await startRun(deps, userId, parseInput(body?.input), body?.fresh === true);
      if (body?.action === 'status') {
        const steps = await deps.store.getSteps(run.id);
        const terms = prepareRun(run.input).terms;
        return { status: 200, json: { run_id: run.id, progress: progressOf(steps, terms), next: nextStep(steps, terms), terms } };
      }
    } else {
      if (!isStr(body?.run_id, 64)) throw bad('run_id 가 필요합니다.');
      run = await deps.store.getRun(body.run_id);
      // 서비스 키로 읽으므로 RLS 가 막아 주지 않는다. 본인 실행인지 코드로 확인한다.
      if (!run || run.user_id !== userId) throw new StageError('RUN_NOT_FOUND', '실행 기록을 찾을 수 없습니다.', 404, false);
    }
    const spec =
      stage === 'select'
        ? ({ kind: 'select' } as const)
        : stage === 'plan'
          ? PERSONAS.includes(body.persona) ? ({ kind: 'plan', persona: body.persona as Persona } as const) : (() => { throw bad('persona 가 올바르지 않습니다.'); })()
          : stage === 'activities'
            ? ({ kind: 'activities' } as const)
            : isStr(body.term, 5) ? ({ kind: 'explain', term: body.term } as const) : (() => { throw bad('term 이 필요합니다.'); })();
    const r = await runStage(deps, run, spec);
    const terms = prepareRun(run.input).terms;
    if (r.ok) return { status: 200, json: { run_id: run.id, stage: r.step.stage, cached: r.cached, latency_ms: r.step.latency_ms, view: r.view, progress: r.progress, terms } };
    return { status: r.error.status, json: { run_id: run.id, stage: r.step.stage, error: { code: r.error.code, message: r.error.message, retryable: r.error.retryable }, progress: r.progress, terms } };
  } catch (e) {
    const err = e as StageError;
    return { status: err.status ?? 500, json: { error: { code: err.code ?? 'INTERNAL', message: err.message, retryable: err.retryable ?? false } } };
  }
}
