# 대회 덱 탐색과 추천 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task.

**Goal:** 카드 상세에서 채용 근거를 확인하고 유형을 탐색한 뒤 빌더에서 선택 카드를 비교한다.

**Architecture:** 기존 집계에서 검증된 덱마다 카드 번호 인덱스와 순위를 남긴다. 월별 통계와 실제 동시 채용을 공통 함수로 계산하고 효과 조합은 전략 파일에 따로 기록한다. 기존 다크 테마, 민트색 선택 상태, 숫자 정렬과 표를 유지한다.

**Tech Stack:** ES modules, HTML, CSS, Node test, Playwright

- [x] 4차. tests/deck-discovery.test.mjs에서 11월 채용률, 오시와 엘, 동시 채용을 검증한 뒤 deck-analysis.mjs와 deck-discovery.mjs를 구현하고 분석 파일을 재생성한다. 카드 상세의 펼침 영역에 기간과 분포, 주요 유형, 동시 채용을 연결한다.
- [x] 5차. decks.html과 decks.mjs에서 대회 기록을 유지하고 덱 유형 및 카드 채용 통계로 전환하게 한다. 유형마다 1위 기록, 월별 추세, 구성과 채용 매수, 빌더 이동을 검증한다.
- [x] 6차. 추천 경계값, 미채용, 역할별 비교와 효과 조합을 먼저 테스트한다. deck-analysis-view.mjs와 data/deck-strategies.json에서 빌더 편집 및 입상 사례를 연결한다.
- [x] node --test tests/*.test.mjs 및 Python 테스트, 데스크톱·모바일 Playwright로 조회, 탐색, 오류 복구, 저장 전 편집을 검증하고 README.md를 갱신한다.
