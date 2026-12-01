# AI v3 이식 계약

독립적인 on/off 비교에는 `scripts/evaluate-personas.mjs`를 사용한다. `data/evaluation-split.json`은 예시 2명·조정 28명·검증 20명을 고정하며, 실행 시 예시/검증 중복을 거부한다. 1차 후보를 고정한 뒤 두 조건을 반복 호출하고 실제 요청 차이가 예시 메시지뿐인지 검사한다. 코드·프롬프트·데이터는 실행 폴더에 복사해 고정한다. 자세한 절차와 한계는 상위 개선사항 문서의 ‘독립 사례의 통제 비교’를 참고한다.

최신 기본값: 1차 few-shot 켜짐(예시 1개), 2차 계획 few-shot 꺼짐. AI 실행기는 `--no-select-few-shot`으로 1차 예시를 끄고 `--plan-few-shot`으로 2차 예시를 다시 켠다. API 호출에서는 `options.plan_few_shot`이 2차 전용 설정이며 1차의 `few_shot`을 상속하지 않는다. 아래 과거 설정 예제보다 이 항목이 우선한다.

1차 예시를 끈 terra medium 비교 실행은 `scripts/benchmark-models.mjs --live --model gpt-6.1-terra --effort medium --no-select-few-shot --baseline-summary 이전_통합결과.json`으로 수행한다. 기존 S001/S002만 사용하며, 이전 ON 요청과 비교해 예시 메시지 외의 모델·추론·문맥·후보·스키마·출력 한도가 같아야 실행한다. `scripts/compare-selection-fewshot.mjs 이전_통합결과.json OFF_실행폴더`는 시간·후보 추가/제외·학기 배치·추천 이유·토큰·언어 검토 항목을 비교한다. ON/OFF의 캐시·실행 시각 차이와 반복 변동은 별도로 고려한다. 실험용 플래그이며 모듈 기본값은 자동 변경하지 않는다.

2026-11-29 추가 확정: 주 관심 우선, 1차 중립 근거 공유, 현직자/대학원생 프롬프트 분리·병렬 호출, 합의/차이 결정 예시, 고정 후보 비교를 적용했다. 개요 정규화는 보류한다. 최신 세부 규칙과 검증 기록은 상위 개선사항 문서의 추가 결정이 기준이다.

2026-11-29 확정사항은 상위 [개선사항.md](../docs/AI_REPORT.md)가 기준이다. 강의 개요·축 정의·유형 설명을 함께 넘기고, AI 개발은 기존 합성 학생 50명으로만 진행한다. `axes` 축약 입력은 확정 요건에서 제외하며 기본은 `rich`다. 프로토타입의 과거 실험 설정은 별도로 보존한다.

`prepareStudent({record,catalog,definition,interests,fewShot:false})`는 JSON만 받는 순수 어댑터다. rich 문맥·이수 제외 후보·계획 학기·개수 범위를 반환한다. `buildSelectionRequest(prepared)`는 실제 API 호출과 같은 요청 본문을 키 없이 생성한다. 두 함수는 `ai/index.mjs`에서 export한다. `record`는 `{profile,survey}`이고 `catalog`는 정규화된 교과 객체 또는 교과 배열이다.

```js
import {prepareStudent,createProvider} from './ai/index.mjs';
const prepared=prepareStudent({record,catalog,definition,interests});
const ai=createProvider({apiKey:process.env.OPENAI_API_KEY});
const pool=await ai.selectCourses(prepared);
// 이 시점에 호출 백엔드는 pool을 프론트에 먼저 전달할 수 있다.
const metadata=pool.courses.map(c=>catalog.courses.find(d=>d.course_id===c.course_id));
const industry=await ai.planPath({...prepared,pool,metadata,persona:'industry'});
// grad 계획과 학기별 explainSemester도 별도 호출한다.
```

교과의 `description`은 제공된 개요 원문 또는 null, `description_source`는 파일·행·출처 URL이다. 후보 선별에는 개요 원문을 전달한다. 2차 계획에는 개요 원문 대신 공통 pool의 `fit_reason`과 `description_evidence`를 전달한다. 개요의 권장 선수 지식은 공식 선수조건으로 승격하지 않는다. 이식할 때는 `ai/` 전체와 호출에 필요한 JSON 데이터만 있으면 되며 `server/`, `public/`, 계정 저장소는 필요하지 않다. `scripts/ai-lab.mjs`는 별도의 개발용 실행기다.

`ai/` 전체를 복사하면 Node.js 20 이상에서 동작한다. DB·로그인·파일 저장소·화면에 의존하지 않는다. 모듈은 확정된 JSON을 받아 검증된 JSON을 반환한다. API 키는 호출 서버의 환경변수나 `createProvider({apiKey})`로 전달한다.

## 함수

```js
import {createProvider} from './ai/index.mjs';
const ai=createProvider({
  apiKey:process.env.OPENAI_API_KEY,
  model:'gpt-6.1-terra',
  effort:'high',
  onUsage:event=>recordUsage(event),
});

const pool=await ai.selectCourses({context,candidates,count:18,options:{few_shot:true}});
const [industry,grad]=await Promise.all(['industry','grad'].map(persona=>
  ai.planPath({context,pool,metadata,semesters,persona,options:{plan_few_shot:false}})
));
const paths={industry,grad};
const detail=await ai.explainSemester({context,paths,pool,semester:'3-1',metadata});
const reply=await ai.chat({context,plan:{paths,planning_semesters:semesters},persona:'industry',selectedCourse:null,messages,metadata,scope:'persona'});
```

`metadata`는 선별한 교과의 실제 DB 객체 목록이다. `candidates`에는 이수 교과와 중복 학습 이름을 백엔드에서 제외한다. 점수와 라벨은 재계산하지 않는다. 모듈 안의 `gate.mjs`는 단일 프로세스의 HTTP 모델 호출을 최대 2개로 제한한다. 여러 프로세스 운영에서는 백엔드 공통 작업 큐가 추가로 필요하다.

모델별 출력 여유는 `createProvider({budgets:{select:9000,plan:6000,explain:10000}})`처럼 별도로 지정할 수 있다. 기본값은 각각 4500/3000/6500이며 변경하지 않았다. 이 상한은 추론 토큰도 포함한다. 출력 필드의 길이나 추천 개수 제한을 늘리는 설정은 아니다. `buildSelectionRequest(input,{budget})`와 `buildPlanRequest(input,{budget})`도 같은 상한의 요청을 생성하며 사용량 로그에는 실제 요청 상한을 남긴다. `scripts/benchmark-models.mjs --live --model gpt-6.1-sol --effort high --expanded-budgets`는 이 별도 한도로 두 합성 학생을 재실행한다. 기본 한도에서의 실패를 지우거나 자동 재시도하지 않는다.

## 학생 문맥

`buildStudentContext()`는 순수 JSON 어댑터이며 인자로 `survey/profile/catalog/definition/interests`를 받는다. 자체 DB 조회는 하지 않는다. 백엔드가 직접 같은 JSON을 만들어 전달해도 된다.

| 필드 | 내용 |
| --- | --- |
| `student` | 확정된 접근·진로 점수/라벨/선명도, 분야, 세부 태그, 순위가 있는 직무, 학기, 이수 ID |
| `axes` | 축의 의미, 양·음 방향, 범위, 경계와 일관성 해석 |
| `primary_field`, `roles` | 코드와 한국어 이름·설명 |
| `type` | 이름·설명·강점·활동·주의점, 주의점을 실제 약점으로 단정하지 않는 정책 |
| `selected_scenes` | 실제 선택 문장, 분야, 태그, 정교화한 키워드와 적용/연구 방향 |
| `secondary_fields` | 추가로 고른 관심 분야와 설명 |
| `completed_courses` | 이수 ID·과목명·공식 번호 |
| `goals` | 관점별 기준점과 `student`/`derived` 출처 |
| `constraints` | 계획 범위, 복수전공, 선택적 추천 학점 상한·활동 선호 |
| `evidence` | 입력 사실의 ID와 표시할 문장. 추천 이유의 근거 참조에 사용 |
| `raw_questionnaire` | 선택적 실험 모드에서만 전송할 문항·응답 |

`contextForMode(context,'rich')`가 기본이다. `axes`는 정의·점수·목표 중심, `raw`는 rich와 문항·응답을 함께 제공한다. 원문 전달 없이도 새 질문 문구와 AI 코드를 분리할 수 있다. 점수 범위·의미가 바뀌면 결과 계약과 버전도 바꿔야 한다.

## 출력

후보 선별:

```json
{"courses":[{"course_id":"SWE3004","fit_reason":"학생의 관심과 이 교과의 연결","priority":"core"}]}
```

`priority`는 `core/support/explore`다. 신규 출력의 각 교과에는 `description_evidence` 배열도 있다. 개요가 있으면 실제 연속 원문 발췌 1~2개, 없으면 빈 배열이다. 원문 일치를 검증하고 과거 저장 pool에 없는 인용은 만들지 않는다.

`count`는 상한이며 선택적인 `minimum`과 함께 배열 크기의 범위를 지정한다. 후보 ID·중복과 이 범위를 검사한다. 관련성이 약한 후보로 상한을 채우지 않도록 한다.

관점별 짧은 계획:

```json
{"goal":"이번 관점의 학습 기준점","semesters":[{"semester":"3-1","intent":"학습 흐름에서 이 학기의 역할","course_ids":["SWE3004"],"note":"배치 이유나 미확인 조건"}]}
```

경로 하나 안에서는 교과 ID와 동명을 중복하지 않는다. 다른 경로와 같은 교과를 같은 학기에 추천하거나 다른 학기에 배치하는 것은 유효하다. `course_ids` 0–4개는 기술적 출력 상한이며 쿼터가 아니다. 확정된 선수조건·개설 데이터가 없으므로 실제 수강 가능성은 별도 학사 검증이 필요하다.

한 학기 설명:

```json
{
  "summary":"학기의 역할과 흐름",
  "difference_summary":"실제로 같은 부분과 달라진 이유",
  "course_reasons":[{
    "course_id":"SWE3004","persona":"industry",
    "why_course":"구별되는 교과 개념",
    "why_you":"학생의 실제 관심·이수·선호와의 연결",
    "why_now":"앞뒤 학기와 현재 위치에서의 연결",
    "evidence_refs":["scene.SC12","role.K"]
  }],
  "activities":{
    "industry":[{"activity_id":"ACT_PROJECT","priority":"primary","purpose":"이 학기와 학생에 맞는 활동 목적","evidence_refs":["scene.SC07"]}],
    "grad":[]
  }
}
```

위는 구조 설명이다. 실제 응답에는 요청한 모든 `(관점, 교과)`의 설명이 필요하다. 같은 교과를 양쪽이 골랐다면 두 설명을 받는다. 근거 ID는 실제 입력에 있어야 한다. 비교과 0–2개는 출력 상한이며 없는 추천을 억지로 채우지 않는다. `primary/optional`은 추천 우선순위이며 학사 필수 여부가 아니다.

챗봇:

```json
{"answer":"문맥에 맞는 답변","proposal":null}
```

명시적 교체 요청일 때만 `proposal`을 반환한다.

```json
{"from_id":"현재 과목","to_id":"교체 후보","semester":"3-1","scope":"persona","reasons":[{"persona":"industry","why_course":"…","why_you":"…","why_now":"…","evidence_refs":["role.K"]}]}
```

`scope:both`는 해당 학기의 공통 과목에만 가능하며 두 관점의 이유가 필요하다. 모듈은 계획을 수정하지 않는다. 제안 ID·revision·권한·적용·거절·되돌리기·설명 갱신은 백엔드 책임이다. 상대 경로에만 있는 교과를 현재 경로에 제안해 공통 추천으로 바꾸는 것도 가능하다.

## 프롬프트와 결정 예시

사용자 화면에서의 적용 지점은 다음과 같다.

| AI 출력 | 사용하는 화면 |
| --- | --- |
| select: `courses[].course_id / priority / fit_reason` | 추천 후보 과목 목록·적합 이유, 후속 계획의 선택 범위 |
| planPath: `goal / semesters[].course_ids / intent / note` | 두 선배의 추천 기준, 학기별 교과 목록, 상세 화면의 학기 역할·배치 참고 |
| explainSemester: `summary / difference_summary` | 해당 학기 요약·추천 근거 비교 |
| explainSemester: `course_reasons[].why_course / why_you / why_now / evidence_refs` | 과목 상세·공통 과목의 관점별 이유·근거 펼치기 |
| explainSemester: `activities` | 학기별 비교과 추천, 비교 화면, 홈의 활동 체크 항목 |
| chat: `answer / proposal` | 선배 대화의 답변·교체 제안 카드. 적용 버튼을 누르면 백엔드가 경로 수정 |

설문 채점·유형 이름/설명·분야 판정은 설문 정의와 계산 규칙을 사용한다. 학수번호·학점·과목명은 DB 값이며, 두 경로의 공통/차이 분류와 진행 체크는 백엔드·사용자 입력으로 계산한다.

`public/presentation.mjs`는 원본 AI JSON을 수정하지 않고 반복적인 모델 안내·일반론만 표시에서 제외한다. 비어 있는 이유를 정형 문구나 다른 필드로 채우지 않는다. 새 프롬프트 v3.1은 이런 반복 안내를 생성하지 않도록 지시하며, 실제 사실을 확인할 수 없는 직접 질문에는 모른다고 답할 수 있다.

`prompts/select.txt`, `plan-industry.txt`, `plan-grad.txt`, `explain.txt`, `chat.txt`를 사용한다. `plan.txt`는 이전 버전 보관용이다. 결정 예시는 select 1개와 plan 4개(합의/차이 × 두 관점)이며, 2차 예시를 켠 호출에만 해당 관점의 2개를 넣는다. `prepareStudent()`와 AI 실행기는 `few_shot:true`, `plan_few_shot:false`가 기본이다. explain/chat에는 문장 예시를 넣지 않는다. 일반 함수 호출은 명시한 옵션을 우선한다.

`request.mjs`의 `buildRequest()`는 API 키 없이 최종 요청 본문을 만들 수 있다. `npm run prompts:export`는 현재 합성 50명의 동일 요청 생성 경로를 사용해 `output/ai-lab/`에 요청 JSON을 내보낸다. 과거 `output/requests/`는 보관 자료다. 이는 새 AI 호출이 아니다.

## 실패·재개·대체 모듈

strict JSON Schema와 추가 검증을 적용한다. 불완전 응답, 후보 밖 ID, 경로 내 중복, 잘못된 근거는 오류다. 가짜 과목이나 이유로 보충하지 않는다. 자동 유료 재시도는 하지 않는다.

`server/pipeline.mjs`는 선별→두 짧은 계획→학기별 설명을 관리하고 체크포인트를 저장한다. 실패한 단계는 호출자가 수동으로 재개한다. 이 로직은 DB 대신 `onUpdate(patch)` 콜백을 사용하므로 다른 서버에서도 같은 단계 구조를 구현할 수 있다.

새 모듈은 `createProvider(options)`에서 `name/model/configured/selectCourses/planPath/explainSemester/chat`를 반환하면 된다. `AI_PROVIDER_MODULE` 환경변수로 주입할 수 있으며 서버도 교과·경로·설명·교체를 재검증한다.

다른 언어 서버에서는 `node ai/cli.mjs`의 stdin에 `{operation,input}` JSON을 넣는다. stdout은 결과 JSON이며 실패는 nonzero exit다. CLI는 서버용 `.env`를 자동 로드하지 않으므로 실행 프로세스에 키를 전달해야 한다. 생성 응답과 사용자·세션 저장은 이 모듈에 포함하지 않는다.


## 고정 후보의 두 관점 비교

`buildPlanRequest({context,pool,metadata,semesters,persona,options})`는 API 키 없이 각 최종 요청을 만든다. `scripts/ai-lab.mjs --stage plan --pool-dir ... --ids S001`은 저장한 1차 결과를 읽어 두 요청을 생성하며 공통 입력 해시가 같은지 확인한다. `--live`를 붙일 때만 두 계획을 병렬 호출한다. `--no-plan-few-shot`은 2차 예시만 끄므로 1차 후보를 유지한 비교가 가능하다. 결과의 공통·차이 목록은 관찰 자료이며 차이가 많을수록 좋은 추천이라는 지표가 아니다.
