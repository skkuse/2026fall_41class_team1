# 백엔드 이식과 JSON 계약

## 필요한 파일

운영 모듈은 `ai/`다. 서버가 `record`, `catalog`, `definition`, `interests`를 JSON으로 공급하면 된다. 제공 `data/`는 프로토타입 DB와 고정 합성 입력이며 실제 사용자·세션 저장소가 아니다. API 키는 호출 서버 환경변수나 `createProvider({apiKey})`로 전달한다.

```js
import {prepareStudent, createProvider} from './ai/index.mjs';

const prepared = prepareStudent({
  record, catalog, definition, interests,
  fewShot: true,
  planFewShot: false,
});
const ai = createProvider({
  apiKey: process.env.OPENAI_API_KEY,
  model: 'gpt-6.1-terra',
  effort: 'medium',
  onUsage: event => recordUsage(event),
});

const pool = await ai.selectCourses(prepared);
// 백엔드는 여기서 pool을 프론트에 먼저 전달한다.
const metadata = pool.courses.map(c =>
  catalog.courses.find(db => db.course_id === c.course_id)
);
const entries = await Promise.all(['industry', 'grad'].map(async persona => [
  persona,
  await ai.planPath({...prepared, pool, metadata, persona}),
]));
const paths = Object.fromEntries(entries);
// 백엔드는 여기서 학기별 과목 배치를 먼저 전달할 수 있다.
const detail = await ai.explainSemester({
  ...prepared, pool, metadata, paths, semester: prepared.semesters[0],
});
```

`recordUsage`는 호출 서버가 정의하는 콜백이다. 실행 가능한 전체 예제는 `examples/run-student.mjs`에 있다. 4학기 상세는 예제처럼 최대 2개씩 병렬 생성하며, 성공한 결과의 저장·재개는 백엔드가 구현한다.

## 출력

| 함수 | 반환 핵심 필드 |
| --- | --- |
| `selectCourses` | `courses[]`: course_id, fit_reason, priority, description_evidence |
| `planPath` | goal, semesters[]: semester, intent, course_ids, note |
| `explainSemester` | summary, difference_summary, course_reasons[], activities.industry/grad |
| `chat` | answer, proposal 또는 null |

`course_reasons[]`는 course_id, persona, why_course, why_you, why_now, evidence_refs다. 선택된 모든 관점·과목 조합을 포함해야 한다. 비교과는 activity_id, priority, purpose, evidence_refs다. 사용자에게 보일 과목명과 활동명은 호출 서버가 DB/활동 카탈로그로 매핑한다.

## few-shot과 예산

- `prepareStudent({fewShot:false, planFewShot:false, ...})`: 양쪽 예시 OFF
- `options.few_shot`: 1차만 제어
- `options.plan_few_shot`: 2차 계획만 제어. 1차 값을 상속하지 않음
- 예시 원본: `ai/decision-examples.json`의 select/plan
- `text.format.type=json_schema`, `strict=true`는 예시 여부와 무관하게 유지

기본 출력 한도는 select 4500, plan 3000, explain 6500, chat 3500이다. 내부 추론도 한도에 포함된다. sol high의 별도 실험과 같은 여유는 다음처럼 명시할 수 있다.

```js
const ai = createProvider({
  model: 'gpt-6.1-sol', effort: 'high',
  budgets: {select: 9000, plan: 6000, explain: 10000},
});
```

한도 확대가 추천 수나 필드 길이 제한을 바꾸지는 않는다. 이 설정도 모든 입력의 완주를 보장하지는 않는다.

## 오류·검증·백엔드 책임

완성된 JSON만 파싱하며 refusal/incomplete, 후보 밖 ID, 중복 교과, 잘못된 학기·발췌·근거 참조를 오류로 처리한다. 오류는 가짜 추천으로 채우지 않는다. 모듈은 자동 유료 재시도를 하지 않는다.

Strict Schema는 객체·필드·타입·허용값을, 코드 검증은 입력 및 필드 간 관계를 검사한다. 한국어 출력과 추천 적합도, 실제 수강 가능성은 별도 검토 대상이다. 상세 검증은 `ai/contracts.mjs`가 기준이다.

백엔드는 사용자 권한·저장·중복 요청 방지·완료 단계 재개·공통/차이 계산·최종 화면용 DTO를 담당한다. 다른 언어 서버는 `node ai/cli.mjs`에 `{operation,input}`을 stdin으로 전달할 수 있다. CLI는 키 파일을 읽지 않는다.
