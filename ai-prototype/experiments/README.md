# 실험 자료

모든 학생은 data/synthetic-students-50.json의 합성 학생이다. 날짜는 2026-11-29다. 교수님 적합도 평가는 수행하지 않았다.

- stage2-fewshot/: 1차 고정 후보, 40개 계획, 통제 입력·분석·미평가 리뷰 양식. 예시/조정/검증 분리를 유지한다.
- model-benchmark/: 기본 모델 비교와 sol high의 별도 확장 실행. 실패를 포함한 모든 시도를 summary.json에 보존한다.
- stage1-fewshot/: terra medium 고정 1차 ON/OFF 비교와 이번 OFF 전체 결과.

API 키·인증 헤더·계정·원시 Excel 응답·API 원문 응답 래퍼는 포함하지 않는다. select 요청 본문과 검증된 모델 JSON은 보존한다. 응답 ID는 메타데이터에서 제외했다. 원문 응답 전체와 고정 코드 스냅샷은 원래 로컬 실험 폴더에 보존되어 있다.

source_directory 등 인덱스 경로는 ai-prototype 루트 기준 상대 경로로 바꿨다. 기록된 select 요청 본문과 검증된 모델 출력은 변경하지 않았다. 데이터·프롬프트 해시는 원래 실험 버전의 식별자이며, 이 공유본에 과거 frozen 트리 전체가 들어 있다는 의미는 아니다. 재실행은 새 실험이며 같은 출력이 보장되지 않는다.
