# 홀로카 카드 라이브러리

저장소 루트에서 실행합니다.

```sh
python3 scripts/serve.py
```

브라우저에서 [카드 라이브러리](http://127.0.0.1:8000/)를 엽니다. 별도 빌드나 패키지 설치가 필요 없습니다.

페이지를 열거나 **데이터 새로고침** 버튼을 누르면 Hololive OCG Wiki의 공개 JSON을 다시 요청합니다. 새 카드와 번역은 위키 데이터 갱신 이후에 표시됩니다. GitHub CDN 캐시에 따라 반영에 수 분이 걸릴 수 있습니다.

카드 이름과 효과에는 HOLOCA 자체 번역을 우선 표시하고, 카드 이미지는 일본어 공식 사이트에서 불러옵니다. 동일한 카드 번호의 다른 인쇄판도 개별 결과로 표시합니다.

## 모바일 홈 화면에 설치하기

휴대폰 브라우저에서 [HOLOCA](https://eitu-jerry.github.io/HOLOCA/)를 엽니다.

- **iPhone Safari**에서 **공유 → 홈 화면에 추가**를 누릅니다. **웹 앱으로 열기**가 보이면 켠 뒤 **추가**를 누릅니다.
- **Android Chrome**에서 **⋮ → 설치 및 바로가기 만들기 → 설치**를 누릅니다. 버전에 따라 **홈 화면에 추가** 또는 **앱 설치**로 표시될 수 있습니다.

홈 화면의 HOLOCA 아이콘을 누르면 카드 라이브러리가 독립된 창에서 열립니다. 카드와 대회 정보를 불러오려면 인터넷 연결이 필요합니다. 덱은 기기에 저장되며 브라우저와 설치한 웹 앱에서 저장 공간이 다를 수 있습니다.

## 게임 규칙

[홀로라이브 OCG 공식 규칙 요약](docs/hololive-ocg-rules.md)에서 일본어판 기준 덱 구성, 턴 진행, 승패 판정과 대회 제한을 확인할 수 있습니다.

## 한국어 검색 별칭

`search-aliases.mjs`에서 별칭을 관리합니다. `aliasesByJapaneseNameFragment`에는 일본어 카드명에 포함될 이름이나 단어를, `aliasesByCardNumber`에는 모든 인쇄판에 공통으로 적용할 카드 번호를 넣습니다. 각 키의 값은 검색 별칭 배열입니다. 예를 들어 `星街すいせい`를 등록하면 멤버 카드와 `星街すいせいのマイク`가 모두 한국어 이름으로 검색됩니다. `パソコン`이 들어간 카드도 `컴퓨터`로 찾을 수 있습니다. 검색 시 공백을 무시하며, 화면에 표시되는 이름과 효과는 자체 번역을 우선합니다.

한국어 표기는 [Vutton 홀로라이브 목록](https://www.vutton.net/ko/agency/hololive)과 [RE:CAL 홀로라이브 일정](https://recal.kr/ko/e/vt/org/hololive)을 참고했습니다. `hBP01-104`의 카드 번호는 [공식 카드 목록](https://en.hololive-official-cardgame.com/cardlist/?faq=&id=18)에서 확인했고, 위키 번역 두 가지와 [팬 위키의 ‘보통 컴퓨터’ 표기](https://d.namu.moe/w/%EB%B8%94%EB%A3%A8%EB%B0%8D%20%EB%A0%88%EB%94%94%EC%96%B8%EC%8A%A4/%EC%B9%B4%EB%93%9C)를 함께 등록했습니다.

전체 위키 일람을 기준으로 멤버명·물건명처럼 다른 카드에서도 검색할 표현은 `aliasesByJapaneseNameFragment`에, 특정 지원 카드의 검색용 번역과 음역은 `aliasesByJapaneseCardName`에 추가합니다. 같은 카드 번호에 위키 한국어 이름이 여러 개 있으면 그 이름들을 모든 인쇄판에서 검색할 수 있습니다.

검색 범위에는 한국어·일본어·영어의 기본 효과, 오시 스킬, SP 오시 스킬, 키워드, 아츠와 기타 효과가 포함됩니다. 멤버명·물건명 별칭은 효과 안에 해당 원문 표현이 등장할 때도 적용됩니다.

## 최신 소식

상단 메뉴의 **최신 소식**에서 [일본어판 공식 공지](https://hololive-official-cardgame.com/news/)의 제목을 일본어 원문으로 볼 수 있습니다. GitHub Actions는 매시 7분, 27분, 47분에 공식 소식과 대회 일정을 갱신합니다. Actions의 **Deploy GitHub Pages**에서 수동으로도 갱신할 수 있습니다. 로컬 서버는 페이지를 열거나 새로고침할 때 공식 공지를 바로 요청합니다.

**최신 소식 → 한국 대회 일정**에서 부시나비에 공개된 일본어판 먼슬리·캐주얼 일정을 볼 수 있습니다. 배포 워크플로는 20분마다 일정을 수집하며, 수동 실행 시 즉시 다시 수집합니다. 갱신에 실패하면 마지막으로 배포한 일정을 사용합니다.

로컬에서 일정을 확인하려면 Playwright를 설치한 환경에서 다음 명령으로 일정 데이터를 생성하세요.

```sh
python -m pip install playwright==1.60.0
python -m playwright install chromium
python scripts/export_events.py data/events.json
```

## 대회 덱

상단 메뉴의 **대회 덱**에서 대회 결과를 검색하고 순위로 좁혀 볼 수 있습니다. `data/tournament-decks.json`은 [HOLOCARD META의 공개 Deck Log 데이터](https://github.com/holocardgame-meta/holocardgame-meta.github.io/blob/master/web/data/decklog_decks.json)에서 순위와 덱 코드가 있는 개인전·블록·트리오·예선 기록을 모은 수집본입니다. 각 덱에 원본 링크가 있으며, 최신 우승 기록은 페이지 하단의 홀로카 포털 일람에서도 확인할 수 있습니다.

카드 라이브러리는 팬 위키에서 한국어 번역을 불러옵니다. 위키에 없는 인쇄판은 [공식 일본어 카드 목록](https://hololive-official-cardgame.com/cardlist/)에서 수집한 `data/official-cards.json`으로 보완하며, 상세 화면에 일본어 원문임을 표시합니다. 위키에 같은 인쇄판이 있으면 위키 데이터를 우선합니다.

카드명과 효과는 `data/local-ko-translations.json`에 저장된 HOLOCA 자체 번역을 우선 표시합니다. 자체 번역이 없는 경우 팬 위키 번역과 원문으로 차례로 보완합니다. 자체 번역에는 기계 번역이 포함되며, 카드 상세의 **일본어 원문 보기**에서 번역과 원문을 비교할 수 있습니다. 브라우저는 저장된 번역 파일을 읽습니다.

### 새 카드와 원문 변경 확인

자체 번역 파일은 일본어 문구를 키로 사용합니다. 최신 위키 JSON을 받은 뒤 다음 명령으로 자체 번역에 아직 없는 원문과 관련 카드 번호를 뽑을 수 있습니다.

```sh
node scripts/pending-translations.mjs /path/to/wiki-cards.json
```

신규 카드뿐 아니라 기존 카드에서 수정된 문구도 출력됩니다. 이 결과를 추후 정기 확인 작업의 입력으로 사용하고, 새 번역은 확정 용어와 카드 규칙을 대조한 뒤 번역 파일에 추가합니다.

### 덱빌더 선공개 카드 테스트

로컬 서버에서 [덱빌더](http://127.0.0.1:8000/deck-builder.html)를 열고 **선공개 카드 포함**을 선택한 뒤 `Glory Echo` 또는 `hBP10-098`을 검색합니다. 카드를 추가하고 새로고침하면 덱에 수량과 선택한 인쇄판이 복원됩니다. 선공개 카드가 들어간 덱을 복사하면 연습용 표시가 포함됩니다.

`data/card-previews.json`에는 2026년 12월 18일 발매 예정인 [グローリー・エコー](https://hololive-official-cardgame.com/products_detail/glory-echo/)의 공개분을 담았습니다. 일본어 효과와 이미지는 [선공개 카드 목록](https://hocg-preview.com/products/hbp10)에서 가져왔으며, 각 항목에 공식 공개 링크를 기록했습니다. 이미지를 보려면 인터넷 연결이 필요합니다.

덱에 사용된 선공개 인쇄판 ID는 데이터 갱신 시 유지합니다. 공식 목록의 같은 세트·카드 번호·레어리티의 이미지 경로가 일치하면 해당 인쇄판을 연결합니다. 경로가 다르고 동일 인쇄판임이 별도로 확인되면 `preview.officialImageKey`에 공식 이미지 파일명을 기록할 수 있습니다. 확인 전에는 발매일 이후 **발매 · 공식 목록 대조 대기**를 표시합니다. 전환 테스트는 `node --test tests/*.test.mjs`로 실행합니다.

### 선공개 카드 후보 수집

`Collect card preview review candidates` 작업은 매일 한국 시간 09:17과 21:17에 선공개 목록의 카드와 수록 상품 링크를 자동으로 발견하고 공식 상품·공지를 함께 확인합니다. Actions에서 수동으로도 실행할 수 있습니다. 로컬에서는 다음 명령으로 같은 검토 파일을 생성합니다.

```sh
python3 scripts/collect_card_previews.py /tmp/holoca-preview-review
```

- `preview-candidates.json`에는 신규·변경 인쇄판의 전체 카드 데이터가 들어갑니다. 공식 공개 링크에서 카드 번호, 인쇄판, 효과를 확인한 뒤 해당 `preview.id`로 `data/card-previews.json`에 추가하거나 갱신합니다.
- `pending-translations.json`에는 사전에 없는 카드명과 효과 원문이 들어갑니다. 확인한 한국어 번역을 원문 키로 `data/local-ko-translations.json`에 추가합니다.

- `official-release-leads.json`에는 공식 부스터 상품과 PR·배포 관련 공지가 들어갑니다. 공개 카드 상세가 없으면 공지만 남깁니다. 배포일과 발매일은 공식 근거가 확인된 카드에 기록합니다.

예약 작업은 위 파일을 Actions의 `card-preview-review` 아티팩트로 올립니다. 검수한 데이터 변경이 기본 브랜치에 반영되면 기존 Pages 작업이 배포합니다. 수집 중 오류가 발생하거나 현재 목록에 있는 상품에서 기존 승인 인쇄판이 누락되면 작업을 실패 처리합니다. 승인 데이터는 저장소 파일에서 읽으며, 수집 결과는 지정한 출력 디렉터리에 기록합니다. 새 상품도 정보 출처에 링크가 추가되면 수집됩니다. 공식 공지에 이미지나 영상만 있는 카드는 공지에서 원본을 확인해 등록합니다.
