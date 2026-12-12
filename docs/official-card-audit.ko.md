# 일본 공식 카드 DB 점검

2026-12-12 시작 시 main 브랜치의 추적 파일 변경은 없었다. 미추적 .agents와 docs/prompts는 보존한다. Node 63개, Python 8개가 통과했다. 기존 공식 배열 622개와 자체 번역 4,499개를 기준으로 삼았다. 번역 SHA-256은 `dd6e59a2747f478b69281e907e9de00dc8cd7630a9434fa015c0908733308e16`이다.

|소비 경로|필드와 역할|
|---|---|
|card-data → app → card-tags|id로 상세 선택, cardNumber로 관련 이름과 채용 집계, cardSets·cardTypeCode·bloomLevelCode로 필터링, tags와 일본어 효과의 #표기로 보유·참조 구분|
|card-dialog|imageUrl, rarityCode, translations.ja의 name·abilityText·스킬·keyword·arts·extra·qa_items와 비용·특수 대상·대미지를 결합|
|deck-builder-catalog → deck-builder-model|cardTypeCode로 구역 및 분석 분류, colorCodes로 색상 검색, cardNumber별 상한과 무제한 Debut 예외 적용|
|card-previews → deck-builder → deck-storage|printings[구역][번호][키]로 인쇄판별 수량 저장. preview.id, printingVariantKey, 파일명 순. Worker는 1~160자의 제한된 키와 카드 수량 이하의 양의 정수를 허용|
|deck-detail → card-printing|대회 기록의 번호와 deck-card-images 이미지로 인쇄판 조회. 대회 이름·이미지는 기록 표시용이며 정식 카드 근거에서 제외|
|번역과 검색|local-ko-translations 원문 키, search-aliases의 독립 별칭, korean-card-terms의 용어 정리. 원문·기계 번역 안내와 토글 유지|

공식 검색 폼의 expansion_name과 기본 선택 parallel[]=all, 검색 결과의 건수·max_page·exload 주소, 각 이미지의 상세 링크를 사용한다. robots.txt는 wp-admin을 제외하고 공개 카드 경로에 제한을 명시하지 않았다. 확인한 목록에는 별도 수집 속도나 이용약관 링크가 표시되지 않았다. 이는 재배포 허가를 의미하지 않는다. 이미지는 내려받지 않고 공식 URL만 기록한다.

## 최초 수집과 검증

2026-12-12 01:04:56 KST에 상세 수집을 마쳤다. [공식 검색 폼](https://hololive-official-cardgame.com/cardlist/)에서 상품 42개를 읽었다. [전체 결과](https://hololive-official-cardgame.com/cardlist/cardsearch/) 213페이지의 3,191건은 상세 ID 단위이며, 상품별 250페이지의 3,364건과 비교하면 62개 ID가 복수 상품에 수록된다. 상품 합집합과 전체 결과의 ID·이미지 경로 차이는 0건이다. 연속 ID 추정은 사용하지 않았다.

|검사|결과|
|---|---|
|전체본|번호 1,523종, 고유 상세 ID 및 이미지 경로 각각 3,191개, Q&A 출현 2,468회|
|기존 공식 파일|327종 622개에서 번호 1,196종과 인쇄판 2,569개 추가. 누락·식별자 변경·중복·상세 실패 0개|
|필드 비교|출처·분류 원문·상품 코드를 622개 모두에 기록. 아츠 470개, 색 405개, 키워드 392개, 바톤 터치 258개, HP 256개, 태그 213개, LIFE 37개, 블룸 12개, 상품 6개에서 필드가 달라졌다. 구조화와 Q&A 보완 등으로 일본어 객체 616개가 달라졌다.|
|대회 자료|924개 번호 전부 확인. 이미지 173개를 외부 주소에서 공식 주소로 변경했다. 번호와 폴더·파일명을 우선 비교하고 경로가 다를 때는 해당 번호에서 파일명이 유일한 경우만 연결했다.|
|번역|정확 일치 13,793회, 공백·개행 대응 1,473회, 고유 표기 651회. 미연결 929회 410문구와 정정 검토 11회 2문구. 미해결 키 충돌과 기존 부분본의 연결 손실 0건|
|복원|기존 공식 키 622개 및 선공개 ID 95개 보존. 경로 키를 쓰는 재록 16개와 대응 기본판 16개는 서로 다른 선택지로 유지했다.|

이전 라이브러리 참고값 3,067개와의 차이는 124개다. 이번 공식 목록에서 ID 3079 이하가 3,067개이고 그 뒤에 발견된 항목은 hBP10 111개와 hPR 13개다. hBP10 상품 검색 112건에는 기존 수록 항목도 포함된다. 과거 전체 ID 목록이 없어 124개 전부가 과거 라이브러리에 없었다고 단정할 수 없다. 기존 622개는 항목별로 비교했다. [ID별 필드 및 상품 분포](official-card-report.json)에서 added, changed, productNames, additionsByProduct를 확인할 수 있다.

[2718](https://hololive-official-cardgame.com/cardlist/?id=2718)은 hBP09-001 OSR, 흰색 LIFE 5, 스테이지 스킬 秩序を守る署長, 오시 스킬 大空警察出動！ 비용 2와 Q&A 4건이다. 라이브 스태프 [C 1877](https://hololive-official-cardgame.com/cardlist/?id=1877)과 [S 2003](https://hololive-official-cardgame.com/cardlist/?id=2003)은 모두 サポート・スタッフ이며 메인 덱 서포트로 집계한다. 다른 분류에는 이 규칙을 적용하지 않는다.

무제한 Debut는 공식 エクストラ 원문에서 72종을 재생성했다. 기존 목록에 hSD20-002, hSD20-008, hSD21-002, hBP10-072가 추가됐다. 기존 오시 비용과 충돌은 없었다. 과거 아츠명 보정 6건은 마지막 대미지 경계를 읽어 해결했다. 카드 색의 ◇는 무색, 비용의 ◇는 색 지정 없음으로 구분한다.

[번역 검토 목록](official-translation-review.json)은 원문별로 번호, ID, 필드와 공식 URL을 묶었다. 공식 Q&A의 정정 고지가 있는 9개 제목은 보고서 qaNotices에 기록했다. [Q515](https://hololive-official-cardgame.com/cardlist/?id=1497)를 포함해 상세에 표시된 정정문을 보존했다. 기존 사전의 미사용 키도 유지한다. 별칭·자체 번역·일본어에 없는 외부 영어·한국어 문구는 검색 대상에서 빠진다.

선공개 90개는 공식 이미지와 대조됐다. hBP10-045 UR, 050 R, 060 C, 071 UR, 078 UR은 별도로 남겼다. 050은 후보 이미지의 번호가 069로 달라 보류했고 나머지도 이미지 근거가 필요하다. 기한이 지나도 자동 병합하지 않는다. 원본 사용자 저장소와 동기화 서버를 열지 않고 임시 프로필에서 기존 형식의 덱으로 검증했다.

## 실행 기록

|명령|종료 코드와 관찰 결과|
|---|---|
|python3 -B -m scripts.official_build build / verify / approve --sha256 (검토 해시)|각 0, 같은 캐시로 생성한 후보와 승인본 바이트 일치|
|node --test tests/*.test.mjs|0, 통과 72 실패 0 미실행 0|
|python3 -B -m unittest discover -s tests -p 'test_*.py'|0, 통과 20 실패 0 미실행 0|
|node scripts/pending-translations.mjs|0, 고유 미연결 410 및 정정 검토 2|
|shasum -a 256 data/local-ko-translations.json|0, 시작과 종료의 4,499항목 및 해시 동일|
|git diff --check|0, 공백 오류 없음|
|python -B tests/browser_official.py|0, Chrome 1440×900 및 390×900 통과, 실패·미실행 0|

전환 전 차단 테스트에서 화면별 요청 시도 1건을 포착했다. 전환 후 각각 0건이다. 임시 Chrome에서 모든 외부 요청을 전송 전 차단하고 로컬 파일을 제공했다. 이미지·폰트를 불러올 수 없는 조건에서 검색, 원문 전환, 태그·상품·블룸·색상 필터, Q&A, 인쇄판 비교, 대회 덱 복사, 저장 전 불변성, 저장 후 인쇄판 복원, 잘못된 응답과 재시도를 검사했다. 실제 기기, 원격 Actions 및 운영 Pages에는 변경을 적용하지 않았다.

최종 카드 SHA-256은 `a06511bcfbe571f02d5379f3fde643c284c4448f79a7a153a2349ff6cd25eb4c`이다. [갱신과 복구 절차](../README.md#정식-카드-db-관리)를 따른다.
