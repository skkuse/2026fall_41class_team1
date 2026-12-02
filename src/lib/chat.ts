// 선배 채팅. 라이브 모드는 Supabase Edge Function(senior-chat)이 LLM을 부르고 SSE로 흘려준다.
// 데모 모드는 같은 이벤트 모양으로 예시 답변을 흉내 낸다.
import { ACTIVITY_BY_ID, COURSE_BY_ID } from '../data/catalog';
import { FIELDS, TYPES, type Persona } from '../data/profiles';
import { swapCandidates, type PlanItem, type Ref, type SeniorPlan } from '../logic/plan';
import type { Result } from '../logic/scoring';
import type { ChatMsg, Proposal } from '../state/store';
import { getState } from '../state/store';
import { requireAccessToken, FUNCTIONS_URL, LIVE } from './supabase';

export interface ChatInput {
  persona: Persona;
  text: string;
  ref?: { key: string; name: string };
  plan: SeniorPlan;
  result: Result;
  history: ChatMsg[];
}

export interface ChatHandlers {
  onThinking: (label: string) => void;
  onDelta: (text: string) => void;
  onProposal: (p: Proposal) => void;
  onDone: () => void;
  onError: (msg: string) => void;
}

export function findItem(plan: SeniorPlan, key: string): { item: PlanItem; term: string } | null {
  for (const s of plan.semesters) {
    const item = s.items.find((i) => i.key === key);
    if (item) return { item, term: s.term };
  }
  return null;
}

/** LLM에 줄 후보 목록: 플랜의 각 항목마다 바꿀 수 있는 것 */
function candidates(input: ChatInput) {
  const out: Record<string, Ref[]> = {};
  for (const s of input.plan.semesters)
    for (const it of s.items) out[it.key] = [...(it.alt ? [it.alt] : []), ...swapCandidates(input.result, input.plan, s.term, it.kind).slice(0, 6)];
  return out;
}

export async function sendChat(input: ChatInput, h: ChatHandlers, signal?: AbortSignal) {
  if (!LIVE) return mockChat(input, h, signal);
  try {
    const token = await requireAccessToken();
    const res = await fetch(`${FUNCTIONS_URL}/senior-chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        apikey: import.meta.env.VITE_SUPABASE_ANON_KEY,
      },
      body: JSON.stringify({
        persona: input.persona,
        participant_code: getState().participantCode || null,
        taken: getState().taken.map((id) => COURSE_BY_ID[id]?.name).filter(Boolean),
        term: getState().plan?.semesters[0]?.term,
        text: input.text,
        ref: input.ref,
        result: { code: input.result.code, type: TYPES[input.result.type].name, field: FIELDS[input.result.field].name, tags: input.result.tags, levels: { app: input.result.appLevel, car: input.result.carLevel } },
        plan: input.plan,
        candidates: candidates(input),
        history: input.history.filter((m) => m.role !== 'system').slice(-12).map((m) => ({ role: m.role === 'user' ? 'user' : 'assistant', text: m.text })),
      }),
      signal,
    });
    if (!res.ok || !res.body) throw new Error(`선배와 연결이 안 됐어요 (${res.status})`);
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i: number;
      while ((i = buf.indexOf('\n\n')) >= 0) {
        const block = buf.slice(0, i);
        buf = buf.slice(i + 2);
        const ev = /^event: (.*)$/m.exec(block)?.[1];
        const data = /^data: (.*)$/m.exec(block)?.[1];
        if (!ev || !data) continue;
        const d = JSON.parse(data);
        if (ev === 'thinking') h.onThinking(d.label);
        else if (ev === 'delta') h.onDelta(d.text);
        else if (ev === 'proposal') h.onProposal(d as Proposal);
        else if (ev === 'error') h.onError(d.message);
      }
    }
    h.onDone();
  } catch (e) {
    if ((e as Error).name === 'AbortError') return;
    h.onError((e as Error).message);
  }
}

// ───────────── 데모 모드 ─────────────
const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((res, rej) => {
    const t = setTimeout(res, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(t);
      rej(Object.assign(new Error('aborted'), { name: 'AbortError' }));
    });
  });

function mockAnswer(input: ChatInput): { text: string; proposal?: Proposal } {
  const want = /부담|대신|바꾸|바꿔|다른|빼|싫/.test(input.text);
  const ref = input.ref ? findItem(input.plan, input.ref.key) : null;
  if (ref) {
    const { item, term } = ref;
    const sem = input.plan.semesters.find((s) => s.term === term)!;
    if (want) {
      const to = item.alt ?? swapCandidates(input.result, input.plan, term, item.kind)[0];
      if (to) {
        return {
          text: `그럼 ${to.name}${josa(to.name, '이', '가')} 좋아요. ${to.why}`,
          proposal: { id: `p_${Date.now()}`, term, fromKey: item.key, from: { kind: item.kind, id: item.id, name: item.name, why: item.why }, to },
        };
      }
    }
    const extra =
      item.kind === 'course'
        ? COURSE_BY_ID[item.id]?.pre?.length
          ? ` 선수과목인 ${COURSE_BY_ID[item.id].pre!.map((p) => COURSE_BY_ID[p]?.name).join(', ')}부터 챙겨 두면 덜 헤매요.`
          : ` ${sem.label}${josa(sem.label, '은', '는')} "${sem.title}"라서 이 과목이 그 중심이에요.`
        : ` ${ACTIVITY_BY_ID[item.id]?.when ?? ''}에 하면 수업이랑 같이 하기 편해요.`;
    const voice = input.persona === 'industry' ? ' 실제로 면접에서도 이런 경험을 많이 물어봐요.' : ' 연구실에서도 이 기초가 있으면 처음 몇 달이 훨씬 수월해요.';
    return { text: `${item.why}${extra}${voice}` };
  }
  const first = input.plan.semesters[0];
  if (want) return { text: '어떤 항목이 부담되는지 위에서 그 항목을 꾹 눌러 골라 주면, 대신 할 만한 걸 바로 찾아 줄게요.' };
  return {
    text:
      input.persona === 'industry'
        ? `${first.label}${josa(first.label, '은', '는')} ${first.title.replace(/ 학기$/, '')} 시기예요. 저는 만들어 보면서 배우는 쪽을 추천해요. 위에서 궁금한 항목을 꾹 눌러서 물어봐도 돼요.`
        : `${first.label}${josa(first.label, '은', '는')} ${first.title.replace(/ 학기$/, '')} 시기예요. 저는 원리를 먼저 잡아 두는 쪽을 추천해요. 위에서 궁금한 항목을 꾹 눌러서 물어봐도 돼요.`,
  };
}

function josa(word: string, a: string, b: string) {
  const ch = word.charCodeAt(word.length - 1);
  if (ch < 0xac00 || ch > 0xd7a3) return b;
  return (ch - 0xac00) % 28 ? a : b;
}

async function mockChat(input: ChatInput, h: ChatHandlers, signal?: AbortSignal) {
  try {
    h.onThinking('선배가 고민 중이에요');
    await sleep(900, signal);
    h.onThinking('선배가 답장을 쓰고 있어요');
    await sleep(500, signal);
    const { text, proposal } = mockAnswer(input);
    for (const chunk of text.match(/.{1,6}/gsu) ?? []) {
      h.onDelta(chunk);
      await sleep(28, signal);
    }
    if (proposal) h.onProposal(proposal);
    h.onDone();
  } catch (e) {
    if ((e as Error).name !== 'AbortError') h.onError((e as Error).message);
  }
}
