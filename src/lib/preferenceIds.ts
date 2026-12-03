// 마음함 ID 변환. 화면은 아직 카탈로그 사본의 웹 ID(예: 'os', 'hackathon')를 쓰고,
// DB(user_preferences)에는 실제 DB ID(courses.id, activity_types.activity_id)만 저장한다.
// 2026-12-03: 카탈로그 76과목을 운영 DB courses 와 이름·분류로 대조해 만든 임시 호환 맵 (76/76 일치 확인).
// DB 를 다시 만들어 PK 가 바뀌면 다시 대조해야 한다. 화면이 DB ID 를 직접 쓰게 되면 지워도 된다.

export type PreferenceKind = 'course' | 'activity';
export type Reaction = 'like' | 'pass';

/** 웹 과목 ID → courses.id */
export const COURSE_IDS: Readonly<Record<string, number>> = Object.freeze({
  cprog: 1, cppprog: 2, ds: 3, sysprog: 4, algo: 5, arch: 6, pl: 7, db: 8, os: 9, se: 10,
  ai_intro: 11, net: 12, ml: 13, intro: 14, logic: 15, ps: 16, automata: 17, swe3018: 18,
  cs_seminar: 19, prob: 20, infosec: 21, rts: 22, swe3023: 23, graphics: 24, emb: 25,
  bigdata: 26, hci: 27, dnn: 28, swe3058: 29, swe3024: 30, sim: 31, cv: 32, multicore: 33,
  ai_capstone: 34, netsec: 35, capstone: 36, oss: 37, java: 38, sysprog_lab: 39, mobile: 40,
  web: 41, net_proj: 42, ai_proj: 43, emb_proj: 44, db_proj: 45, vr: 46, dist: 47, vis: 48,
  compiler: 49, syssec: 50, aisec: 51, offsec: 52, rl: 53, healthsec: 54, esw4020: 55,
  mlsec: 56, swanal: 57, hacking: 58, recsys: 59, ai_ethics: 60, oop: 61, genai: 62,
  finml: 63, esw7001: 64, netsecdata: 65, proganal: 66, privcomp: 67, parallel: 68,
  quantum: 69, mlsys: 70, hyper: 71, esw5067: 72, esw5068: 73, swe2028: 74, swe3056: 75, swe3057: 76,
});

/** 웹 예시 활동 ID → activity_types.activity_id. 활동 '종류' 단위의 의미 매핑 제안이며 팀 확인이 필요하다 (개별 공고 ID 아님).
 *  매핑하지 않은 것: sw_contest, ai_intro_comp, paper_contest (대응이 불명확), req_intern, req_sanhak (졸업요건 카드, 마음함 대상 미정) */
export const ACTIVITY_IDS: Readonly<Record<string, string>> = Object.freeze({
  intern_co: 'ACT_INTERN',
  intern_lab: 'ACT_URP',
  sanhak_free: 'ACT_INDUSTRY_PROJECT',
  sanhak_co: 'ACT_INDUSTRY_PROJECT',
  hackathon: 'ACT_HACK',
  startup: 'ACT_STARTUP',
  toy: 'ACT_PROJECT',
  oss_contrib: 'ACT_OSS',
  ai_comp: 'ACT_AI_CONTEST',
  ctf: 'ACT_CTF',
  icpc: 'ACT_ALGO',
  research_club: 'ACT_CLUB',
  paper_repro: 'ACT_PAPER',
  maker: 'ACT_MAKER',
});

const own = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);

/** 웹 ID 또는 DB ID 를 받아 DB 에 저장할 ID 로 바꾼다. 연결되지 않은 항목은 오류 (임의 ID 를 저장하지 않는다) */
export function resolvePreferenceId(kind: PreferenceKind, id: string | number): string {
  const value = String(id);
  if (kind === 'course') {
    if (/^[1-9]\d*$/.test(value)) return value;
    if (own(COURSE_IDS, value)) return String(COURSE_IDS[value]);
  } else if (kind === 'activity') {
    if (/^ACT_[A-Z0-9_]+$/.test(value)) return value;
    if (own(ACTIVITY_IDS, value)) return ACTIVITY_IDS[value];
  }
  throw new Error(`마음함에 연결되지 않은 항목: ${kind}/${value}`);
}

/** 화면에 하트를 표시할 수 있는 항목인지 (연결되지 않은 활동에는 하트를 숨긴다) */
export function canSavePreference(kind: PreferenceKind, id: string | number): boolean {
  try {
    resolvePreferenceId(kind, id);
    return true;
  } catch {
    return false;
  }
}

/** 화면 카드(웹 ID)의 하트 표시를 DB 행으로 복원할 때 쓴다 */
export function matchesPreference(kind: PreferenceKind, legacyOrDbId: string | number, row: { item_type: PreferenceKind; item_id: string }): boolean {
  if (kind !== row.item_type) return false;
  try {
    return resolvePreferenceId(kind, legacyOrDbId) === row.item_id;
  } catch {
    return false;
  }
}
