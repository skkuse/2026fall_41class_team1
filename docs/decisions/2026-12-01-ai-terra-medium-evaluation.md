# Decision: 후속 비교의 terra medium 기준

**Date:** 2026-12-01
**Status:** accepted

## Context

두 합성 학생의 모델 비교에서 terra medium이 가장 빨랐고, 추천 내용도 개발 기준으로 사용할 수 있다고 판단했다. 전문가 정답은 아직 없다.

## Decision

후속 비교는 사용자가 지정한 terra medium으로 고정한다. 운영 기본 모델을 바꾸거나 품질 우열을 확정하지 않는다. 1차 ON/OFF 실험을 구분하고, 교수님 기준을 확보한 뒤 전문가 예시와 미관찰 학생을 분리해 평가한다.

## Canon updates

- ai-prototype/docs/AI_REPORT.md
- ai-prototype/experiments/stage1-fewshot/comparison.ko.md
