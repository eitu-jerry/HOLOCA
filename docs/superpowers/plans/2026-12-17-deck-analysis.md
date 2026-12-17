# Tournament Deck Analysis Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax for tracking.

**Goal:** 대회 입상 덱과 편집 중인 덱에 동일한 구성 분석, 유형 비교, 매수 분포를 제공한다.

**Architecture:** 브라우저와 정적 사이트 생성기가 같은 분석 함수를 사용한다. 대회 원본을 배포용으로 병합한 뒤 월별 통계를 만들고 전략 해설은 별도 데이터로 유지한다. 사용자 덱은 기존 편집기를 통해서만 변경한다.

**Tech Stack:** ES modules, Node.js, HTML dialog, CSS, Playwright

### 1. 공통 계산과 자동 집계
- [x] `tests/deck-analysis.test.mjs`에 실제 덱 S02DS의 분류와 첫 패 확률, 누락·동률·미채용·소표본 검사를 추가한다. `node --test tests/deck-analysis.test.mjs`로 실패부터 확인한다.
- [x] `deck-analysis.mjs`에서 `analyzeMainDeck`을 재사용하고 `scripts/build-deck-analysis.mjs`로 원본별 통계를 만든다. `node scripts/build-deck-analysis.mjs`와 같은 테스트를 실행해 5,333건과 무나 256건을 대조한다.
- [x] `.github/workflows/pages.yml`에서 실제 게시되는 원본을 사용해 통계를 재생성한다. `data/deck-strategies.json`에 전략과 개별 카드 해설을 분리하고 `tests/deck-strategies.test.mjs`로 카드 번호를 검증한다.

### 2. 공통 분석 창
- [x] `tests/deck-analysis.browser.mjs`에 대회 상세에서 빌더로 이동하는 사용자 흐름과 좁은 화면, 불러오기 실패 검사를 작성한다.
- [x] `deck-analysis-view.mjs`와 `styles.css`에 구성·비교·채용 카드 화면을 구현한다. `deck.html`, `deck-detail.mjs`, `deck-builder.html`, `deck-builder.mjs`에 연결한다.
- [x] 메인 50장 미달/초과 시 완성 덱 기준의 확률과 진단을 숨기고, 통계가 없을 때에도 구성 분석과 편집을 유지한다.

### 3. 검증
- [x] `node --test tests/*.test.mjs`, `python3 -m unittest discover -s tests`와 데스크톱·모바일 브라우저 검사를 실행한다. 편집 중 자동 저장이 생기지 않는지, 기존 데이터와 통계 파일이 일치하는지 확인한다. `README.md`에 재생성과 지표 기준을 설명한다.
