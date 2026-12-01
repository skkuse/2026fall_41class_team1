import { describe, expect, it } from 'vitest';
import { createProvider } from './ai/index.mjs';
import { makeFakeFetch, type FakeOpts } from './fake-openai.ts';
import { handleStage, parseInput } from './handler.ts';
import { nextStep, prepareRun, runStage, startRun, type Deps } from './pipeline.ts';
import { MemoryStore } from './store.ts';
import { BY_SLUG, slugToAi } from './catalog.ts';
import { PERSONAS, type Persona } from './types.ts';
import { sampleInput } from './testkit.ts';

let n = 0;
function setup(opts: FakeOpts = {}, store = new MemoryStore()) {
  const fetchImpl = makeFakeFetch(opts);
  const deps: Deps = {
    store,
    makeProvider: (onUsage) => createProvider({ apiKey: 'test-key-not-real', model: 'gpt-6.1-terra', effort: 'medium', fetchImpl, onUsage }),
    now: () => Date.now(),
    newId: () => `run-${++n}`,
    config: { model: 'gpt-6.1-terra', effort: 'medium' },
  };
  return { deps, fetchImpl, store };
}
async function runAll(deps: Deps, input = sampleInput()) {
  const run = await startRun(deps, 'u1', input);
  const terms = prepareRun(input).terms;
  const results = [await runStage(deps, run, { kind: 'select' })];
  for (const p of PERSONAS) results.push(await runStage(deps, run, { kind: 'plan', persona: p }));
  results.push(await runStage(deps, run, { kind: 'activities' }));
  for (const t of terms) results.push(await runStage(deps, run, { kind: 'explain', term: t }));
  return { run, terms, results };
}
const meta = (input: any, id: string) => input.course_metadata.find((c: any) => c.course_id === id);

describe('정상 흐름 (가짜 OpenAI, 지원 님 검증 코드 그대로)', () => {
  it('select → plan×2 → activities → explain×4 가 모두 ok 이고 view 는 웹 slug 를 쓴다', async () => {
    const { deps, store, fetchImpl } = setup();
    const { run, terms, results } = await runAll(deps);
    expect(results.every((r) => r.ok)).toBe(true);
    expect(terms).toEqual(['3-1', '3-2', '4-1', '4-2']);
    expect(fetchImpl.calls.map((c) => c.stage)).toEqual(['select', 'plan', 'plan', 'activities', 'explain', 'explain', 'explain', 'explain']);
    const sel = (results[0] as any).view;
    for (const c of sel.courses) expect(BY_SLUG[c.id]).toBeTruthy();
    const plan = (results[1] as any).view;
    for (const s of plan.semesters) for (const id of s.courses) expect(BY_SLUG[id]).toBeTruthy();
    expect((await store.getSteps(run.id)).map((s) => s.stage).sort()).toEqual(['activities', 'explain:3-1', 'explain:3-2', 'explain:4-1', 'explain:4-2', 'plan:grad', 'plan:industry', 'select']);
    // 요청에 우리 규칙·졸업요건·개설 정보가 실제로 실렸는지
    const selReq = fetchImpl.calls[0];
    expect(selReq.request.model).toBe('gpt-6.1-terra');
    expect(selReq.request.reasoning.effort).toBe('medium');
    expect(selReq.input.student_context.constraints.placement_rules.length).toBeGreaterThan(3);
    expect(selReq.input.student_context.constraints.graduation.source).toBe('temp-constant');
    expect(selReq.input.candidates.every((c: any) => c.offered_terms && Array.isArray(c.prerequisites))).toBe(true);
    // 이수 과목·석박사 전용은 후보에 없다
    const ids = selReq.input.candidates.map((c: any) => c.course_id);
    expect(ids).not.toContain(slugToAi('ds'));
    for (const c of Object.values(BY_SLUG).filter((x) => x.excludeFromRec)) expect(ids).not.toContain(slugToAi(c.id));
    // 프롬프트가 번들 문자열에서 읽혔다 (readFile 없음)
    expect(selReq.request.input[0].content.length).toBeGreaterThan(200);
  });
  it('이미 ok 인 단계는 모델을 다시 부르지 않는다 (재호출 시 cached)', async () => {
    const { deps, fetchImpl } = setup();
    const { run } = await runAll(deps);
    const before = fetchImpl.calls.length;
    const again = await runStage(deps, run, { kind: 'select' });
    expect(again.ok && again.cached).toBe(true);
    expect(fetchImpl.calls.length).toBe(before);
  });
});

describe('계약 위반은 실패로 기록하고 가짜 결과로 채우지 않는다', () => {
  async function selectWith(mutate: (out: any, input: any) => any) {
    const { deps, store } = setup({ mutate: { select: mutate } });
    const run = await startRun(deps, 'u1', sampleInput());
    const r = await runStage(deps, run, { kind: 'select' });
    const steps = await store.getSteps(run.id);
    return { r, steps };
  }
  const expectFailed = ({ r, steps }: any) => {
    expect(r.ok).toBe(false);
    expect(r.error.code).toBe('AI_CONTRACT_ERROR');
    expect(steps).toHaveLength(1);
    expect(steps[0]).toMatchObject({ status: 'failed', output: null });
  };
  it('후보 밖 ID', async () => expectFailed(await selectWith((o) => ({ courses: [...o.courses.slice(1), { ...o.courses[0], course_id: 'SWE9999' }] }))));
  it('이수 과목을 고르면', async () =>
    expectFailed(await selectWith((o) => ({ courses: [...o.courses.slice(1), { ...o.courses[0], course_id: slugToAi('ds') }] }))));
  it('중복', async () => expectFailed(await selectWith((o) => ({ courses: [...o.courses.slice(1), o.courses[1]] }))));
  it('개수 초과', async () =>
    expectFailed(await selectWith((o, input) => ({ courses: input.candidates.slice(0, input.candidate_count.maximum + 1).map((c: any, i: number) => ({ ...o.courses[0], course_id: c.course_id, description_evidence: (o.courses[i] ?? o.courses[0]).description_evidence })) }))));
  it('근거 인용이 개요 원문과 다르면', async () =>
    expectFailed(await selectWith((o) => ({ courses: o.courses.map((c: any) => ({ ...c, description_evidence: ['개요에 없는 문장입니다 확인'] })) }))));

  async function planWith(mutate: (out: any, input: any) => any) {
    const { deps, store } = setup({ mutate: { plan: mutate } });
    const run = await startRun(deps, 'u1', sampleInput());
    await runStage(deps, run, { kind: 'select' });
    const r = await runStage(deps, run, { kind: 'plan', persona: 'industry' });
    return { r, store, run };
  }
  it('잘못된 학기', async () => {
    const { r } = await planWith((o) => ({ ...o, semesters: o.semesters.map((s: any) => ({ ...s, semester: '1-1' })) }));
    expect(r.ok).toBe(false);
    expect((r as any).error.code).toBe('AI_CONTRACT_ERROR');
  });
  it('후보(풀) 밖 과목·같은 경로 중복', async () => {
    expect((await planWith((o) => ({ ...o, semesters: o.semesters.map((s: any, i: number) => (i ? s : { ...s, course_ids: ['SWE9999'] })) }))).r.ok).toBe(false);
    expect((await planWith((o) => ({ ...o, semesters: o.semesters.map((s: any) => ({ ...s, course_ids: [o.semesters[0].course_ids[0]] })) }))).r.ok).toBe(false);
  });
  it('한 학기 5개 이상', async () => {
    const { r } = await planWith((o, input) => ({ ...o, semesters: o.semesters.map((s: any, i: number) => (i ? s : { ...s, course_ids: input.pool.courses.slice(0, 5).map((c: any) => c.course_id) })) }));
    expect(r.ok).toBe(false);
  });
  it('네트워크 오류·API 오류·미완료 응답도 실패 단계로 남는다', async () => {
    for (const [status, code] of [['throw', 'AI_NETWORK_ERROR'], [429, 'AI_API_ERROR'], ['incomplete', 'AI_CONTRACT_ERROR']] as const) {
      const { deps, store } = setup({ status: { select: status } });
      const run = await startRun(deps, 'u1', sampleInput());
      const r = await runStage(deps, run, { kind: 'select' });
      expect(r.ok).toBe(false);
      expect((r as any).error.code).toBe(code);
      expect((await store.getSteps(run.id))[0].status).toBe('failed');
    }
  });
});

describe('우리 학기 규칙 강제 (모델이 어겨도 코드가 걸러 낸다)', () => {
  /** 풀에 미개설·늦은 권장 학기 과목이 들어가도록 select 를 조작하고, plan 에서 일부러 규칙을 어긴다 */
  async function rulesRun(planMutate?: (o: any, input: any) => any) {
    let notConf = '', notConf2 = '', late = '', late2 = '', early: string[] = [];
    const { deps, store } = setup({
      mutate: {
        select: (_o, input) => {
          const cs = input.candidates as any[];
          const ncs = cs.filter((c) => c.offered_terms.status !== 'confirmed' && c.offered_terms.recommended_term && c.offered_terms.recommended_term <= '3-1');
          notConf = ncs[0].course_id;
          notConf2 = ncs[1].course_id;
          const lates = cs.filter((c) => c.offered_terms.recommended_term === '4-2' && c.offered_terms.status === 'confirmed');
          late = lates[0].course_id;
          late2 = lates[1].course_id;
          early = cs.filter((c) => c.offered_terms.status === 'confirmed' && c.offered_terms.recommended_term && c.offered_terms.recommended_term <= '3-1').map((c) => c.course_id);
          const pick = [notConf, notConf2, late, late2, ...early.slice(0, 6)];
          return { courses: pick.map((id) => { const c = cs.find((x) => x.course_id === id); const flat = (c.description ?? '').replace(/\s+/g, ''); return { course_id: id, fit_reason: `${c.course_name} 이유가 충분합니다`, priority: 'core', description_evidence: flat.length >= 8 ? [flat.slice(0, 14)] : [] }; }) };
        },
        plan: (o, input) =>
          planMutate
            ? planMutate(o, input)
            : { ...o, semesters: o.semesters.map((s: any, i: number) => ({ ...s, course_ids: i === 0 ? [notConf, late, early[0], early[1]] : i === 1 ? [notConf2, early[2]] : i === 2 ? [late2] : [] })) },
      },
    });
    const run = await startRun(deps, 'u1', sampleInput());
    await runStage(deps, run, { kind: 'select' });
    const r = await runStage(deps, run, { kind: 'plan', persona: 'industry' });
    return { r: r as any, notConf, notConf2, late, early, store, run };
  }
  it('첫 학기 미개설·권장 학기보다 이른 배치·개수 초과를 제거하고 기록한다. 다음 학기 미개설은 허용', async () => {
    const { r, notConf2, early } = await rulesRun();
    expect(r.ok).toBe(true);
    const sems = r.step.output.path.semesters;
    expect(sems[0].course_ids).toEqual([early[0], early[1]]); // notConf(미개설)·late(이른 배치) 제거
    expect(sems[1].course_ids).toEqual([notConf2, early[2]]); // 규칙3: 다음 학기는 미개설 허용
    expect(sems[2].course_ids).toEqual([]); // late 는 4-2 권장 → 4-1 에는 불가
    const reasons = r.step.output.dropped.map((d: any) => `${d.semester}:${d.reason}`);
    expect(reasons).toContain('3-1:not_confirmed_now');
    expect(reasons).toContain('3-1:too_early');
    expect(reasons).toContain('4-1:too_early');
    expect(r.view.dropped.length).toBe(r.step.output.dropped.length);
    expect(BY_SLUG[r.view.dropped[0].id]).toBeTruthy();
  });
  it('규칙을 적용하니 하나도 안 남으면 실패로 기록한다(빈 계획을 성공으로 내지 않는다)', async () => {
    const { r, store, run } = await rulesRun((o) => o);
    // 기본 fake 출력(풀 앞쪽)이 규칙을 통과하지 못하도록 모두 미개설·이른 배치로 만든다
    expect(r.ok === true || r.error.code === 'RULES_EMPTY').toBe(true);
    const bad = await rulesRun((o, input) => ({ ...o, semesters: o.semesters.map((s: any, i: number) => ({ ...s, course_ids: i === 0 ? [input.pool.courses.find((c: any) => meta(input, c.course_id).offered_terms.status !== 'confirmed').course_id] : [] })) }));
    expect(bad.r.ok).toBe(false);
    expect(bad.r.error.code).toBe('RULES_EMPTY');
    expect((await bad.store.getSteps(bad.run.id)).find((s) => s.stage === 'plan:industry')).toMatchObject({ status: 'failed', output: null });
    void store; void run;
  });
  it('explain 은 보정된 경로만 설명한다 (expectedPairs 일치)', async () => {
    const { deps, store } = setup();
    const { run, terms } = await runAll(deps);
    const steps = await store.getSteps(run.id);
    const ind = (steps.find((s) => s.stage === 'plan:industry')!.output as any).path;
    const ex = steps.find((s) => s.stage === `explain:${terms[0]}`)!.output as any;
    const ids = ex.course_reasons.filter((r: any) => r.persona === 'industry').map((r: any) => r.course_id).sort();
    expect(ids).toEqual([...ind.semesters[0].course_ids].sort());
  });
});

describe('단계 저장·재개', () => {
  it('실패한 단계만 다시 하고 앞 단계는 재호출하지 않는다 (attempt 증가)', async () => {
    const store = new MemoryStore();
    const bad = setup({ status: { plan: 'throw' } }, store);
    const input = sampleInput();
    const run = await startRun(bad.deps, 'u1', input);
    const terms = prepareRun(input).terms;
    expect((await runStage(bad.deps, run, { kind: 'select' })).ok).toBe(true);
    expect((await runStage(bad.deps, run, { kind: 'plan', persona: 'industry' })).ok).toBe(false);
    expect(nextStep(await store.getSteps(run.id), terms)).toEqual({ kind: 'plan', persona: 'industry' });

    const good = setup({}, store); // 같은 저장소, 정상 provider
    const run2 = await startRun(good.deps, 'u1', input);
    expect(run2.id).toBe(run.id); // 같은 입력이면 같은 실행을 이어 간다
    expect((await runStage(good.deps, run2, { kind: 'select' })).ok).toBe(true);
    expect(good.fetchImpl.calls).toHaveLength(0); // select 는 저장된 결과 사용
    expect((await runStage(good.deps, run2, { kind: 'plan', persona: 'industry' })).ok).toBe(true);
    expect((await store.getSteps(run.id)).find((s) => s.stage === 'plan:industry')!.attempt).toBe(2);
    expect(nextStep(await store.getSteps(run.id), terms)).toEqual({ kind: 'plan', persona: 'grad' });
  });
  it('모든 단계가 끝나면 nextStep 은 null', async () => {
    const { deps, store } = setup();
    const { run, terms } = await runAll(deps);
    expect(nextStep(await store.getSteps(run.id), terms)).toBeNull();
  });
  it('이전 단계 없이 다음 단계를 부르면 실패로 막는다', async () => {
    const { deps } = setup();
    const run = await startRun(deps, 'u1', sampleInput());
    const r = await runStage(deps, run, { kind: 'plan', persona: 'grad' });
    expect(r.ok).toBe(false);
    expect((r as any).error.code).toBe('PREVIOUS_STAGE_MISSING');
  });
  it('입력이 바뀌면 새 실행, fresh 면 같은 입력도 새 실행', async () => {
    const { deps } = setup();
    const a = await startRun(deps, 'u1', sampleInput());
    expect((await startRun(deps, 'u1', sampleInput({ taken: ['ds'] }))).id).not.toBe(a.id);
    expect((await startRun(deps, 'u1', sampleInput(), true)).id).not.toBe(a.id);
    expect((await startRun(deps, 'u2', sampleInput())).id).not.toBe(a.id);
  });
});

describe('handler (HTTP 경계)', () => {
  const body = (extra = {}) => ({ input: sampleInput(), ...extra });
  it('select → plan → explain 요청과 상태 조회, 참가자 코드가 run·step 에 남는다', async () => {
    const { deps, store } = setup();
    const s = await handleStage(deps, 'u1', 'select', body());
    expect(s.status).toBe(200);
    const runId = (s.json as any).run_id;
    const st = await handleStage(deps, 'u1', 'select', body({ action: 'status' }));
    expect((st.json as any).next).toEqual({ kind: 'plan', persona: 'industry' });
    for (const persona of ['industry', 'grad'] as Persona[]) expect((await handleStage(deps, 'u1', 'plan', { run_id: runId, persona })).status).toBe(200);
    const st2 = await handleStage(deps, 'u1', 'select', body({ action: 'status' }));
    expect((st2.json as any).next).toEqual({ kind: 'activities' });
    const a = await handleStage(deps, 'u1', 'activities', { run_id: runId });
    expect(a.status).toBe(200);
    expect((a.json as any).view.terms.length).toBe(4);
    const e = await handleStage(deps, 'u1', 'explain', { run_id: runId, term: '3-1' });
    expect(e.status).toBe(200);
    expect((e.json as any).view.term).toBe('3-1');
    // 비교과 전용 단계가 끝났으므로 설명 view 의 활동은 그 결과다 (학기마다 선배별 1개)
    expect((e.json as any).view.activities.industry.length).toBe(1);
    expect((e.json as any).view.activities.grad.length).toBe(1);
    expect((await store.getRun(runId))!.participant_code).toBe('P01');
    expect((await store.getSteps(runId)).every((x) => x.participant_code === 'P01' && x.latency_ms >= 0)).toBe(true);
  });
  it('다른 사용자의 run 은 읽을 수 없다', async () => {
    const { deps } = setup();
    const runId = ((await handleStage(deps, 'u1', 'select', body())).json as any).run_id;
    const r = await handleStage(deps, 'u2', 'plan', { run_id: runId, persona: 'grad' });
    expect(r.status).toBe(404);
  });
  it('실패 응답은 오류 코드·재시도 가능 여부를 담는다', async () => {
    const { deps } = setup({ status: { select: 429 } });
    const r = await handleStage(deps, 'u1', 'select', body());
    expect(r.status).toBe(502);
    expect((r.json as any).error).toMatchObject({ code: 'AI_API_ERROR', retryable: true });
  });
  it('잘못된 입력은 400, 계획 학기가 아닌 term 도 거절', async () => {
    const { deps } = setup();
    expect((await handleStage(deps, 'u1', 'select', { input: { profile: {} } })).status).toBe(400);
    const runId = ((await handleStage(deps, 'u1', 'select', body())).json as any).run_id;
    expect((await handleStage(deps, 'u1', 'explain', { run_id: runId, term: '1-1' })).status).toBe(400);
    expect(() => parseInput({ ...body().input, scenes: [] })).toThrow();
  });
});

describe('비교과 전용 단계 (activities)', () => {
  it('설명 호출에는 활동 목록을 보내지 않고, 활동은 전용 단계 결과를 쓴다', async () => {
    const { deps, fetchImpl } = setup();
    const { results } = await runAll(deps);
    const exp = fetchImpl.calls.filter((c) => c.stage === 'explain');
    expect(exp.length).toBe(4);
    for (const c of exp) {
      expect(c.input.activities).toBeUndefined();
      expect(c.request.text.format.schema.properties.activities.properties.industry.maxItems).toBe(0);
    }
    const act = fetchImpl.calls.find((c) => c.stage === 'activities')!;
    expect(act.input.activities.length).toBeGreaterThanOrEqual(27);
    expect(act.input.planning_semesters).toEqual(['3-1', '3-2', '4-1', '4-2']);
    // 입력에 두 선배의 학기별 경로(과목 이름 포함)가 실렸다
    const firstCourse = act.input.paths.industry.semesters.flatMap((x: any) => x.courses)[0];
    expect(firstCourse.course_name).toBeTruthy();
    const view = (results.find((r) => r.ok && r.step.stage === 'activities') as any).view;
    for (const t of view.terms) {
      expect(t.industry.length).toBe(1);
      expect(t.grad.length).toBe(1);
      expect(t.industry[0].name).toBeTruthy();
    }
  });
  it('이전 단계(두 선배 경로) 없이 부르면 막는다', async () => {
    const { deps } = setup();
    const run = await startRun(deps, 'u1', sampleInput());
    const r = await runStage(deps, run, { kind: 'activities' });
    expect(r.ok).toBe(false);
    expect((r as any).error.code).toBe('PREVIOUS_STAGE_MISSING');
  });
  it('목록 밖 활동·개수 위반은 실패로 기록한다 (가짜 결과로 채우지 않는다)', async () => {
    const { deps, store } = setup({ mutate: { activities: (out) => ({ semesters: out.semesters.map((s: any) => ({ ...s, industry: [...s.industry, ...s.grad] })) }) } });
    const run = await startRun(deps, 'u1', sampleInput());
    await runStage(deps, run, { kind: 'select' });
    for (const p of PERSONAS) await runStage(deps, run, { kind: 'plan', persona: p });
    const r = await runStage(deps, run, { kind: 'activities' });
    expect(r.ok).toBe(false);
    expect((await store.getSteps(run.id)).find((x) => x.stage === 'activities')!.status).toBe('failed');
  });
  it('전용 단계가 끝나기 전에 만든 설명 view 도 다시 불러오면 전용 단계 결과로 합쳐진다 (cached)', async () => {
    const { deps } = setup();
    const { run } = await runAll(deps);
    const again = await runStage(deps, run, { kind: 'explain', term: '3-1' });
    expect(again.ok && again.cached).toBe(true);
    expect((again as any).view.activities.industry.length).toBe(1);
  });
});
