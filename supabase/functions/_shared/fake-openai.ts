// 테스트 전용: OpenAI Responses API 흉내. 요청의 JSON 스키마·입력을 읽어 계약을 통과하는 응답을 만든다.
// createProvider({fetchImpl}) 에 넣으면 지원 님 invoke·검증 코드가 그대로 돈다 (실제 호출 없음).
export interface FakeOpts {
  /** 단계별 출력을 바꿔치기해 오류 상황을 만든다. 기본 출력을 받아 새 출력을 돌려준다 */
  mutate?: Partial<Record<'select' | 'plan' | 'explain' | 'activities' | 'chat', (out: any, input: any, request: any) => any>>;
  status?: Partial<Record<'select' | 'plan' | 'explain' | 'activities' | 'chat', number | 'incomplete' | 'throw'>>;
}
export function makeFakeFetch(opts: FakeOpts = {}) {
  const calls: { stage: string; request: any; input: any }[] = [];
  const fn = async (_url: string, init: any) => {
    const request = JSON.parse(init.body);
    const stage = request.text.format.name.replace('senior_v3_', '') as 'select' | 'plan' | 'explain' | 'activities' | 'chat';
    const input = JSON.parse(request.input[request.input.length - 1].content);
    calls.push({ stage, request, input });
    const st = opts.status?.[stage];
    if (st === 'throw') throw new Error('network down');
    if (typeof st === 'number') return { ok: false, status: st, json: async () => ({ error: { code: 'rate_limit' } }) };
    let out = baseOutput(stage, request, input);
    if (opts.mutate?.[stage]) out = opts.mutate[stage]!(out, input, request);
    const body = { id: `resp_${calls.length}`, model: request.model, status: st === 'incomplete' ? 'incomplete' : 'completed', usage: { input_tokens: 1, output_tokens: 1 }, output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(out) }] }] };
    return { ok: true, status: 200, json: async () => body };
  };
  return Object.assign(fn, { calls });
}

const evidence = (c: any) => {
  const d = (c.description as string | null) ?? '';
  const flat = d.replace(/\s+/g, '');
  return flat.length >= 8 ? [flat.slice(0, 14)] : [];
};

function baseOutput(stage: string, request: any, input: any) {
  const schema = request.text.format.schema;
  if (stage === 'select') {
    const n = input.candidate_count.minimum;
    return {
      courses: input.candidates.slice(0, n).map((c: any) => ({ course_id: c.course_id, fit_reason: `${c.course_name} 과목은 학생의 관심과 이어져요`, priority: 'core', description_evidence: evidence(c) })),
    };
  }
  if (stage === 'plan') {
    const pool: string[] = input.pool.courses.map((c: any) => c.course_id);
    let k = 0;
    return {
      goal: `${input.persona} 목표`,
      semesters: input.planning_semesters.map((s: string) => ({ semester: s, intent: `${s} 학기 방향`, course_ids: [pool[k++ % pool.length], pool[k++ % pool.length]].filter((x, i, a) => a.indexOf(x) === i), note: '' })),
    };
  }
  if (stage === 'explain') {
    const refs = input.student_context.evidence.map((e: any) => e.id);
    const reasons = (['industry', 'grad'] as const).flatMap((p) =>
      (input.neighborhood[p].current?.course_ids ?? []).map((id: string) => ({ course_id: id, persona: p, why_course: `${id} 설명입니다`, why_you: `${id} 학생 연결입니다`, why_now: `${id} 이 학기 이유입니다`, evidence_refs: [refs[0]] })),
    );
    const actSchema = schema.properties.activities.properties.industry;
    const act = actSchema.items.properties.activity_id.enum[0];
    // 활동 최대 개수가 0 이면(비교과 전용 단계를 쓰는 설명 호출) 비운다
    const industry = actSchema.maxItems === 0 ? [] : [{ activity_id: act, priority: 'primary', purpose: '활동 목적 설명입니다', evidence_refs: [refs[0]] }];
    return {
      summary: `${input.semester} 요약`,
      difference_summary: '두 선배의 차이 요약입니다',
      course_reasons: reasons,
      activities: { industry, grad: [] },
    };
  }
  if (stage === 'activities') {
    const refs = input.student_context.evidence.map((e: any) => e.id);
    const ids: string[] = input.activities.map((a: any) => a.activity_id);
    const { min } = input.per_persona_per_semester;
    let k = 0;
    return {
      semesters: input.planning_semesters.map((t: string) => ({
        semester: t,
        industry: Array.from({ length: min }, () => ({ activity_id: ids[k++ % ids.length], priority: 'primary', purpose: `${t} 활동 목적 설명입니다`, evidence_refs: [refs[0]] })),
        grad: Array.from({ length: min }, () => ({ activity_id: ids[k++ % ids.length], priority: 'primary', purpose: `${t} 활동 목적 설명입니다`, evidence_refs: [refs[0]] })),
      })),
    };
  }
  return { answer: '답변입니다 충분히 깁니다', proposal: null };
}
