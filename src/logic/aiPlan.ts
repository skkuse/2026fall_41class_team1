// AI 추천(Edge 단계 결과) -> 웹 SeniorPlan 변환. 순수 함수.
// Edge 는 웹 slug 로 된 view 만 돌려준다. 여기서 두 선배의 경로를 하나의 학기 카드(공통/선배별/상대 선배 대안)로 합치고,
// AI 출력에 없는 값(제목·개설 안내·선수과목 안내)은 코드로 계산한다.
import { ACTIVITY_BY_ID, COURSE_BY_ID } from '../data/catalog';
import type { Persona } from '../data/profiles';
import { prereqNoticeText, semesterTitle, termLabel, type PlanItem, type Ref, type SemesterPlan, type SeniorPlan } from './plan';
import type { Result } from './scoring';

export interface SelectView {
  courses: { id: string; fit_reason: string; priority: string }[];
}
export interface PlanView {
  persona: Persona;
  goal: string;
  semesters: { term: string; intent: string; note: string; courses: string[] }[];
  dropped: { term: string; id: string; reason: string }[];
}
export interface ActView {
  id: string;
  name: string;
  priority: string;
  purpose: string;
}
export interface ExplainView {
  term: string;
  summary: string;
  difference: string;
  courses: { persona: Persona; id: string; why_course: string; why_you: string; why_now: string }[];
  activities: Record<Persona, ActView[]>;
}
export interface AiStageViews {
  select: SelectView;
  paths: Record<Persona, PlanView>;
  details: Record<string, ExplainView | undefined>;
}

/** AI 비교과 id -> 웹 비교과 slug. 대응이 없는 것(STUDY, SEMINAR, INTERN, TEAM 등)은 AI 이름·설명을 그대로 쓴다. */
export const ACT_TO_WEB: Record<string, string> = {
  ACT_HACK: 'hackathon',
  ACT_OSS: 'oss_contrib',
  ACT_PROJECT: 'toy',
  ACT_CTF: 'ctf',
  ACT_URP: 'intern_lab',
  ACT_PAPER: 'paper_repro',
  // 활동 목록 v2(27개)에서 웹 예시 활동과 뜻이 같은 것
  ACT_AI_CONTEST: 'ai_comp',
  ACT_ALGO: 'icpc',
  ACT_SERVICE_CONTEST: 'sw_contest',
  ACT_MAKER: 'maker',
  ACT_STARTUP: 'startup',
  ACT_INDUSTRY_PROJECT: 'sanhak_co',
};

const trimEnd = (s: string) => s.replace(/\s+$/, '');

export function buildAiSeniorPlan(r: Result, taken: string[], views: AiStageViews): SeniorPlan {
  const main: Persona = r.car === 'J' ? 'industry' : 'grad';
  const other: Persona = main === 'industry' ? 'grad' : 'industry';
  const terms = views.paths[main].semesters.map((s) => s.term);
  const fit = new Map(views.select.courses.map((c) => [c.id, c.fit_reason]));
  const done: Record<Persona, Set<string>> = { industry: new Set(taken), grad: new Set(taken) };

  const why = (p: Persona, id: string, term: string) => {
    const x = views.details[term]?.courses.find((c) => c.persona === p && c.id === id);
    if (x) return [x.why_course, x.why_you, x.why_now].map(trimEnd).join(' ');
    return fit.get(id) ?? COURSE_BY_ID[id]?.why ?? '';
  };
  const courseRef = (p: Persona, id: string, term: string): Ref => {
    const c = COURSE_BY_ID[id];
    const miss = (c?.pre ?? []).filter((x) => !done[p].has(x)).map((x) => COURSE_BY_ID[x]?.name ?? x);
    return { kind: 'course', id, name: c?.name ?? id, why: why(p, id, term), ...(miss.length ? { prereqNotice: prereqNoticeText(miss) } : {}) };
  };
  const actRef = (a: ActView): Ref => {
    const webId = ACT_TO_WEB[a.id] ?? a.id;
    return { kind: 'activity', id: webId, name: ACTIVITY_BY_ID[webId]?.name ?? a.name, why: a.purpose };
  };

  const semesters: SemesterPlan[] = terms.map((term, ti) => {
    const mainIds = views.paths[main].semesters[ti].courses;
    const otherIds = views.paths[other].semesters[ti].courses;
    const otherOnlyIds = otherIds.filter((id) => !mainIds.includes(id));
    const items: PlanItem[] = [];
    const leftovers: Ref[] = [];

    // 선수과목 안내는 이 학기 과목을 done 에 넣기 전에 계산한다 (같은 학기 과목은 선수과목으로 치지 않음)
    const pending = [...otherOnlyIds];
    for (const id of mainIds) {
      const shared = otherIds.includes(id);
      const item: PlanItem = { ...courseRef(main, id, term), key: `${term}:${id}`, tag: '교과', shared };
      if (!shared && pending.length) item.alt = courseRef(other, pending.shift()!, term);
      items.push(item);
    }
    for (const id of pending) leftovers.push(courseRef(other, id, term));

    // 비교과: 두 선배가 같은 활동이면 공통, 다르면 순서대로 짝지어 상대 선배 대안으로
    const det = views.details[term];
    if (det) {
      const mainActs = det.activities[main].map(actRef);
      const otherActs = det.activities[other].map(actRef);
      const left = otherActs.filter((a) => !mainActs.some((m) => m.id === a.id));
      for (const m of mainActs) {
        const shared = otherActs.some((o) => o.id === m.id);
        const item: PlanItem = { ...m, key: `${term}:${m.id}`, tag: '비교과', shared };
        if (!shared && left.length) item.alt = left.shift();
        items.push(item);
      }
      leftovers.push(...left);
    }

    mainIds.forEach((id) => done[main].add(id));
    otherIds.forEach((id) => done[other].add(id));

    const every = [...mainIds, ...otherIds];
    const offerNotice = ti > 0 && every.some((id) => COURSE_BY_ID[id] && COURSE_BY_ID[id].offered !== 'confirmed');
    return {
      term,
      label: termLabel(term),
      title: semesterTitle(main, ti, terms.length, r.field),
      items,
      ...(offerNotice ? { offerNotice: true } : {}),
      summary: det?.summary ?? views.paths[main].semesters[ti].intent,
      ...(det?.difference ? { difference: det.difference } : {}),
      ...(leftovers.length ? { otherOnly: leftovers } : {}),
    };
  });
  return { source: 'ai', main, semesters };
}

/** 이미 채팅으로 바뀐 학기는 건드리지 않고, 나머지 학기만 새 플랜 값으로 바꾼다 (상세 설명이 뒤늦게 도착해 합칠 때 쓴다) */
export function mergeAiPlan(current: SeniorPlan, next: SeniorPlan, changedTerms: Set<string>): SeniorPlan {
  return { ...next, semesters: next.semesters.map((s) => (changedTerms.has(s.term) ? (current.semesters.find((c) => c.term === s.term) ?? s) : s)) };
}
