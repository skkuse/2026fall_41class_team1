# SW-MBTI 교과 추천 AI 프로토타입

학생 맥락과 강의 개요로 교과 후보를 고른 뒤, 현직자·대학원생이 독립적으로 학기별 경로를 제안하는 Node.js 모듈이다. 프론트·로그인·DB 저장소에 의존하지 않는다.

**공유 기준일: 2026-12-01. 실험일: 2026-11-29.** 이 디렉토리는 지원의 GPT 프롬프팅 기반 프로토타입과 실험 기록이다. 팀 전체의 파인튜닝·추천 설계가 변경됐다는 합의 문서가 아니다.

## 먼저 볼 문서

- [1차·2차 수정 사항과 실험 인사이트](docs/AI_REPORT.md): 이번 공유의 본문. few-shot ON/OFF, 모델별 시간, 한계와 다음 작업을 포함한다.
- [백엔드 이식·JSON 계약](docs/INTEGRATION.md)
- [실제 함수·검증기 설명](ai/README.md)
- [실험 자료 안내](experiments/README.md)

## 실행

Node.js 20.6 이상. 외부 npm 의존성은 없다. 저장소 루트에서:

```sh
cd ai-prototype
npm test
npm run sample
```

`sample`은 S001의 실제 요청 본문만 출력하며 API를 호출하지 않는다.

실제 추천은 실행 서버의 `OPENAI_API_KEY` 환경변수를 설정한 뒤 명시적으로 실행한다.

```sh
node examples/run-student.mjs --id S001 --live
node examples/run-student.mjs --id S002 --live --no-select-few-shot
```

예제는 `gpt-6.1-terra`, reasoning `medium`을 명시한다. 1차 예시 ON·2차 예시 OFF가 예제의 기본값이다. API 키·계정·세션은 이 공유본에 없다.

## 구성과 설정

```text
ai/                 다른 백엔드로 복사할 운영 모듈
  index.mjs         selectCourses / planPath / explainSemester / chat
  prepare.mjs       설문·프로필·DB를 AI 입력으로 결합
  contracts.mjs     JSON Schema와 반환 후 검증
  prompts/          단계별 지시문
  decision-examples.json  select / plan 배열의 예시
data/               교과·설문 정의·관심 정의·고정 합성 학생 50명
scripts/            실험 실행·분석 도구와 오프라인 검사
examples/           독립 실행 예제
experiments/        검증된 결과, 고정 후보, 시간·사용량 기록
docs/               개발 보고서·연동 계약
```

| 항목 | 현재 코드/예제의 상태 |
| --- | --- |
| 1차 few-shot | 모듈 기본 ON, OFF 비교도 완료 |
| 2차 계획 few-shot | 모듈 기본 OFF, 각 페르소나 예시 2개를 옵션으로 보존 |
| 상세 설명·챗봇 few-shot | OFF |
| 이번 비교의 기준 모델 | terra medium을 명시해 사용 |
| `createProvider()`에 모델/추론을 생략 | 환경변수 우선, 없으면 terra/high; 예제의 medium과 구분 |
| 1차 출력 수 | 4학기 기준 8–18개 범위, 고정 10개 아님 |
| 한 선배의 학기당 교과 | 0–4개 상한, 채우기 의무 없음 |
| 한 선배의 학기당 비교과 | 0–2개 상한, 실제 공고 추천 아님 |
| 4학기 전체 생성 | 1차 1회 + 두 경로 2회 + 상세 4회 = 7회 |

## 실험 재현

키 없이 1차 few-shot OFF 요청을 만들고, 저장된 ON 요청에서 예시만 달라졌는지 점검한다.

```sh
node scripts/benchmark-models.mjs --model gpt-6.1-terra --effort medium --no-select-few-shot --baseline-summary experiments/model-benchmark/baseline-summary.json
```

이 명령에 `--live`를 붙이면 S001/S002 전체 추천을 유료 호출한다. 생성 폴더를 확인한 뒤:

```sh
node scripts/compare-selection-fewshot.mjs experiments/model-benchmark/baseline-summary.json output/model-benchmark/실제_실행폴더
```

2차 예시 통제 비교는 기존 합성 학생을 예시 2명·조정 28명·검증 20명으로 나누며, 1차를 한 번 생성한 뒤 고정하고 반복한다.

```sh
node scripts/evaluate-personas.mjs --cohort validation --repeats 2
```

해당 명령도 `--live` 없이는 API를 호출하지 않는다. 기록된 5명은 이미 관찰했으므로 이후 새 미관찰 검증 사례라고 부르지 않는다.

## 알려진 한계

교수님 추천 정답은 아직 없고, 형식 검증 통과는 추천 적합도 점수가 아니다. sol medium의 일본어 출력과 sol high의 기본 출력 한도 중단을 발견했다. 상세 내용은 개발 보고서와 저장소의 `docs/status-defects/`를 따른다.
