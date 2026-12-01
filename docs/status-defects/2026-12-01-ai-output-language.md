# Defect: 한국어 입력에서 일본어 경로 설명 생성

**Found:** 2026-11-29
**Severity:** medium
**Component:** AI 계획 출력·검증

S001/sol medium 대학원생 goal·intent·note에 일본어가 생성됐다. Strict JSON Schema와 현재 검증기는 string 내용의 언어를 제한하지 않아 통과했다. 프롬프트 및 언어 검토 정책 보완은 아직 하지 않았다. 근거: ai-prototype/experiments/model-benchmark/baseline/S001.gpt-6.1-sol.medium.result.json.

**Status:** open
