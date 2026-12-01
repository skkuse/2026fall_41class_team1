# Decision: 두 선배 계획 분리와 가변 추천

**Date:** 2026-12-01
**Status:** accepted

## Context

고정 공통/차이 슬롯은 자연스러운 합의에도 서로 다른 과목을 요구했다. 전체 상세를 한 호출에 생성하면 출력이 길어졌다.

## Decision

프로토타입에서 현직자·대학원생 계획을 독립·병렬로 호출하고 공통·차이는 결과로 계산한다. 상세 이유와 비교과는 학기 단위로 분리한다. 2차 계획 예시는 사용자 요청으로 기본 OFF다.

## Canon updates

- ai-prototype/README.md
- ai-prototype/docs/AI_REPORT.md
- ai-prototype/ai/contracts.mjs
