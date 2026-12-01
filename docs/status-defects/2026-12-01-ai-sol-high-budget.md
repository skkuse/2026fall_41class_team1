# Defect: sol high 기본 출력 한도에서 JSON 중단

**Found:** 2026-11-29
**Severity:** medium
**Component:** AI 출력 예산

S002/sol high의 1차가 4500토큰 상한에서 incomplete/max_output_tokens로 중단됐다. 내부 추론도 한도에 포함된다. 수동으로 9000/6000/10000 상한을 지정한 두 사례는 완료했지만 기본 상한은 자동 변경하지 않았다. sol high를 선택하는 호출부에서 예산을 명시하고 다른 입력도 검증해야 한다. 근거: ai-prototype/experiments/model-benchmark/summary.json.

**Status:** open
