# 홀로카 카드 라이브러리

저장소 루트에서 실행합니다.

```sh
python3 scripts/serve.py
```

브라우저에서 [카드 라이브러리](http://127.0.0.1:8000/)를 엽니다. 별도 빌드나 패키지 설치가 필요 없습니다.

페이지를 열거나 **데이터 새로고침**을 누르면 현재 배포된 자체 카드 DB를 다시 읽습니다. GitHub Pages에서는 건수와 SHA-256 검증이 끝난 후 목록을 교체합니다. 실패하면 필터와 직전 정상 목록을 유지합니다. 첫 접속에 실패하면 새로고침으로 재시도할 수 있습니다.

카드 이름과 효과에는 HOLOCA 자체 번역을 우선 표시하고, 카드 이미지는 일본어 공식 사이트에서 불러옵니다. 동일한 카드 번호의 다른 인쇄판도 개별 결과로 표시합니다.

## 모바일 홈 화면에 설치하기

휴대폰 브라우저에서 [HOLOCA](https://eitu-jerry.github.io/HOLOCA/)를 엽니다.

- **iPhone Safari**에서 **공유 → 홈 화면에 추가**를 누릅니다. **웹 앱으로 열기**가 보이면 켠 뒤 **추가**를 누릅니다.
- **Android Chrome**에서 **⋮ → 설치 및 바로가기 만들기 → 설치**를 누릅니다. 버전에 따라 **홈 화면에 추가** 또는 **앱 설치**로 표시될 수 있습니다.

홈 화면의 HOLOCA 아이콘을 누르면 카드 라이브러리가 독립된 창에서 열립니다. 카드와 대회 정보를 불러오려면 인터넷 연결이 필요합니다. 덱은 기기에 저장되며 브라우저와 설치한 웹 앱에서 저장 공간이 다를 수 있습니다.

## 덱 저장과 기기 연결

### 내 대회와 전적

한국 대회 일정의 **+ 참가 예정**은 개인 일정에만 저장합니다. 공식 신청과 취소는 매장명을 눌러 부시나비에서 진행하세요. 공식 사이트의 대회 상세 HTTPS 주소를 그대로 사용합니다. 앱 자동 실행은 부시나비의 도메인 연결 지원과 기기 설정에 따라 달라집니다.

**내 HOLOCA → 마이페이지 → 내 대회 · 전적**에서 일정을 캘린더 파일로 저장하거나, 사용 덱·상대 오시·라운드별 승패·메모를 입력할 수 있습니다. 일정에 없는 대회는 **직접 기록**으로 추가합니다. 모든 시각은 한국 시간이며 예정 대회는 통계에서 제외합니다. 승률은 승리 수를 무승부 포함 전체 라운드 수로 나눈 값입니다. 덱과 상대 오시는 입력한 이름이 같으면 함께 집계합니다.

비로그인 기록은 브라우저에 저장됩니다. 로그인 후 **기기 기록 복사**를 선택하면 계정에 없는 기록만 복사하고 원본을 유지합니다. 부시나비 신청 및 경기 결과와는 별도로 관리됩니다. 서버 배포 시 D1 마이그레이션 `0005_records.sql`과 Worker를 먼저 반영합니다.

### 컬렉션과 위시리스트

**내 HOLOCA → 컬렉션 · 위시리스트**에서 카드 이름, 번호, 레어리티를 검색하거나 수록 상품과 멤버별로 필터링합니다. 수집률은 검색과 상품·멤버 조건에 맞는 전체 판본 중 1장 이상 가진 판본의 비율입니다. 보유·미보유 탭을 바꿔도 분모는 유지됩니다. 카드 상세에서도 수량을 수정할 수 있습니다.

- **보유**는 일러스트·레어리티별 수량입니다. **목표**는 카드 번호별로 최종 보유하고 싶은 총수량입니다. 4장이 목표이고 판본 두 개를 각각 1장, 2장 보유하면 1장만 부족합니다. 목표를 0으로 바꾸면 목록에서 제거됩니다.
- **위시리스트 → 장보기 목록 저장**은 현재 필터에 맞는 부족분만 텍스트로 내려받습니다. 목표에 도달한 카드는 위시리스트에 남고 장보기 목록에서는 빠집니다.
- **덱 빌더 또는 대회 덱 상세 → 덱 분석 → 보유 카드**에서 오시·메인·엘의 충족 수량과 부족한 카드 목록을 확인합니다. 위시리스트에 추가하면 기존 목표와 해당 덱의 필요 수량 중 큰 값을 적용합니다. 여러 덱에서 같은 카드를 돌려 쓰는 기준입니다.
- 대회 덱 목록에서 바로 구성 가능한 덱, 1~5장 부족한 덱, 보유율순, 내 오시 보유율순을 선택할 수 있습니다. 오시 1장, 메인 50장, 엘 20장을 확인할 수 있는 기록만 대상으로 합니다.
- 비로그인 기록은 브라우저에 남습니다. 로그인 후 **기기 기록 복사**를 선택하면 보유 및 목표 각각 기기와 계정 중 큰 수량을 저장합니다. 동기화 중 같은 수량이 다른 기기에서 변경되면 최신 목록을 다시 확인한 뒤 수정하세요.
- 배포 시 D1 마이그레이션 `0004_collection.sql` 및 Worker를 먼저 반영합니다.

### 내 HOLOCA

모든 화면의 **내 HOLOCA → 마이페이지**에서 오시를 여러 명 선택하고, 선택한 멤버의 카드와 최근 4위 이내 입상 덱을 확인합니다. 카드 목록과 상세 화면의 별표는 카드 번호별로 공유됩니다. 대회 덱은 덱 코드별로 저장됩니다. 마이페이지에서는 즐겨찾기한 카드, 대회 덱, 대회장과 직접 저장한 덱을 다시 열 수 있습니다.

비로그인 선택은 브라우저에 저장됩니다. 로그인하면 계정 목록을 사용합니다. **이 기기의 오시·즐겨찾기 복사**로 오시와 카드·대회 덱 즐겨찾기를 합쳐도 기기 원본은 유지됩니다. 대회장과 개인 덱은 각각 기존 복사 메뉴를 사용합니다. 운영 배포 시 D1 마이그레이션 `0003_selections.sql`과 Worker를 먼저 배포합니다.

한국 대회 일정에서 매장 옆 ☆을 누르면 대회장을 즐겨찾기에 추가합니다. **즐겨찾기만 보기**는 전체 예정 일정을 대상으로 하며 대회 유형과 함께 필터링할 수 있습니다. **내 HOLOCA → 즐겨찾기 대회장**에서 예정된 일정이 없는 매장도 확인하고 해제할 수 있습니다. 일정에 고유 매장 ID가 없어 공백을 정리한 매장명을 기준으로 구분합니다.

비로그인 즐겨찾기는 브라우저에 남습니다. 로그인 후 **이 기기의 즐겨찾기 복사**를 누르면 계정 목록에 합쳐집니다. 동기화 배포 시 Worker의 D1 마이그레이션 0002를 먼저 적용하세요.

덱 빌더는 **저장** 또는 **다른 이름으로 저장**을 눌러야 변경사항을 기록합니다. 새 덱, 붙여넣은 덱, 대회 덱도 같습니다. **변경 취소**로 편집 전 상태로 돌아갈 수 있습니다. 페이지 이동이나 덱 전환 시 저장 여부를 묻습니다. 모바일에서 앱을 강제로 닫으면 경고 없이 편집 내용이 사라질 수 있습니다.

- **기본 모드**에서는 이 브라우저에만 저장합니다. 이전 버전에서 저장한 덱도 그대로 읽습니다.
- 모든 페이지 상단에서 **내 HOLOCA → 새 개인 코드 만들기**를 선택하면 개인 보관함이 생깁니다. 발급 화면에서 16자리 코드를 복사하거나 이미지로 보관하세요. 이 코드를 아는 사람은 모든 덱을 수정하고 삭제할 수 있습니다. 개인 코드와 유효한 연결 기기를 모두 잃으면 복구할 수 없습니다.
- 덱 빌더에서 **내 HOLOCA → 이 기기의 덱 업로드**를 확인하면 로그인 전 저장한 덱을 복사합니다. 원본은 로그아웃한 뒤에도 남습니다. 같은 ID의 덱은 덮어쓰지 않고 건너뜁니다. 다시 가져오려면 기기에서 다른 이름으로 저장해 새 ID를 만들어 주세요.
- **개인 코드 로그인** 또는 연결된 기기의 **다른 기기 연결**에서 표시하는 QR로 새 기기를 연결합니다. QR은 5분간 한 번만 사용할 수 있습니다. 기기 세션은 발급 후 90일간 유효합니다. **개인 코드 재발급**은 현재 세션을 유지하고 이전 코드, 다른 세션, 미사용 QR을 무효화합니다.
- **저장**을 누르면 서버 확인 후 기기에도 사본을 저장합니다. 연결 오류가 발생하면 화면을 닫기 전에 다시 저장해 주세요. 재접속만으로 편집 내용을 전송하지 않습니다. 동시 수정 시 최신 덱 또는 새 사본을 선택할 수 있습니다.
- **연결된 기기**에서 접근 권한을 해제할 수 있습니다. 이미 다른 기기에 내려받은 데이터의 원격 삭제는 보장되지 않습니다. 공용 기기에서는 사용 후 로그아웃하세요.

## Cloudflare 동기화 배포

기존 GitHub Pages와 별도로 Worker 한 개와 D1 한 개를 사용합니다. 아래 설정이 없으면 배포된 사이트는 기기 저장 모드로 동작합니다. GitHub Actions는 계정 등록이나 결제 플랜 변경을 수행하지 않습니다.

1. [Cloudflare 대시보드](https://dash.cloudflare.com/)의 **Workers & Pages**에서 처음 사용하는 계정이라면 `workers.dev` 하위 도메인을 정하세요. 계정 ID를 확인합니다.
2. **D1 SQL Database → Create database**에서 비어 있는 `holoca-sync` 데이터베이스를 만들고 Database ID를 복사합니다. 직접 테이블을 만들 필요가 없습니다.
3. [Cloudflare의 배포 토큰 안내](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/)에 따라 해당 계정으로만 범위를 지정해 API 토큰을 발급합니다. **Edit Cloudflare Workers** 템플릿에서 **Workers Scripts 편집**과 **D1 편집** 권한을 확인하세요. 토큰 원문은 GitHub Secret에만 넣으세요.
4. 이 변경사항을 `main`에 반영한 뒤 [저장소 설정 → Secrets and variables → Actions](https://github.com/eitu-jerry/HOLOCA/settings/secrets/actions)에서 다음 값을 등록합니다.

| 구분 | 이름 | 값 |
|---|---|---|
| Repository secret | `CLOUDFLARE_API_TOKEN` | 3단계에서 발급한 토큰 |
| Repository variable | `CLOUDFLARE_ACCOUNT_ID` | Cloudflare 계정 ID |
| Repository variable | `D1_DATABASE_ID` | holoca-sync의 Database ID |

5. **Actions → Deploy HOLOCA sync → Run workflow**에서 `main`을 실행합니다. 테스트와 [D1 마이그레이션](https://developers.cloudflare.com/d1/reference/migrations/) 후 Worker를 배포합니다. 실행 로그에서 실제 주소를 복사하세요. 예시는 `https://holoca-sync.example.workers.dev`입니다.
6. GitHub Actions의 **Repository variable**에 `SYNC_API_URL`을 추가하고 5단계의 HTTPS 주소만 입력합니다. **Deploy GitHub Pages → Run workflow**를 실행합니다. 이후 Worker 관련 파일을 변경하면 서버도 자동 배포됩니다.
7. 배포된 덱 빌더에서 시험용 코드를 발급하고 덱 하나를 저장한 뒤 시크릿 창에서 같은 코드로 로그인해 확인합니다. 개인 코드를 이슈, 로그, 채팅에 남기지 마세요.

공개 서비스에서는 [Turnstile](https://developers.cloudflare.com/turnstile/) 사용을 권장합니다. 호스트 `eitu-jerry.github.io`로 위젯을 만들고 공개 Site Key는 GitHub의 `TURNSTILE_SITE_KEY` **variable**로 등록해 Pages를 다시 배포합니다. 이후 Cloudflare의 **holoca-sync → Settings → Variables and Secrets**에서 `TURNSTILE_SECRET`을 **Secret**으로 등록하고 적용합니다. 두 키가 일치해야 발급과 로그인이 가능합니다. Worker 기본 설정은 인증 요청을 IP별로 분당 20회까지 허용합니다. 계정당 활성 덱은 최대 100개이며 요청은 64KiB, 덱은 1,000장으로 제한합니다.

Pages 호스트가 바뀌면 `worker/wrangler.jsonc`의 `ALLOWED_ORIGIN`도 사이트의 프로토콜과 호스트로 변경하세요. 경로 `/HOLOCA`는 포함하지 않습니다. 동일한 GitHub Pages 호스트의 다른 프로젝트와 브라우저 저장 공간을 공유하므로 해당 호스트에는 신뢰할 수 있는 코드만 배포하세요. Worker 기본 설정의 0으로 된 DB ID는 로컬용이며 Actions에서 실배포 설정을 별도로 생성합니다.

### 로컬 동기화 검증

Node.js 24에서 아래 명령을 저장소 루트에서 실행합니다. 로컬 D1과 실제 DB는 분리되어 있습니다.

```sh
node --test tests/*.test.mjs
npx --yes wrangler@4.173.1 d1 migrations apply holoca-sync --local --config worker/wrangler.jsonc
npx --yes wrangler@4.173.1 dev --local --config worker/wrangler.jsonc --ip 127.0.0.1 --port 8787 --var ALLOWED_ORIGIN:http://127.0.0.1:8000
```

별도 터미널에서 `python3 scripts/serve.py`를 실행하고 [로컬 덱 빌더](http://127.0.0.1:8000/deck-builder.html)를 엽니다. 로컬 QR 주소는 같은 컴퓨터에서만 열립니다. 선택적으로 Playwright와 Chromium이 설치된 환경에서 `node tests/deck-sync.browser.mjs`를 실행해 기기별 동작을 검증할 수 있습니다. 설치된 Chrome으로 확인하려면 `CHROME_CHANNEL=chrome`을 지정합니다.

## 게임 규칙

[홀로라이브 OCG 공식 규칙 요약](docs/hololive-ocg-rules.md)에서 일본어판 기준 덱 구성, 턴 진행, 승패 판정과 대회 제한을 확인할 수 있습니다.

## 한국어 검색 별칭

`search-aliases.mjs`에서 별칭을 관리합니다. `aliasesByJapaneseNameFragment`에는 일본어 카드명에 포함될 이름이나 단어를, `aliasesByCardNumber`에는 모든 인쇄판에 공통으로 적용할 카드 번호를 넣습니다. 각 키의 값은 검색 별칭 배열입니다. 예를 들어 `星街すいせい`를 등록하면 멤버 카드와 `星街すいせいのマイク`가 모두 한국어 이름으로 검색됩니다. `パソコン`이 들어간 카드도 `컴퓨터`로 찾을 수 있습니다. 검색 시 공백을 무시하며, 화면에 표시되는 이름과 효과는 자체 번역을 우선합니다.

한국어 표기는 [Vutton 홀로라이브 목록](https://www.vutton.net/ko/agency/hololive)과 [RE:CAL 홀로라이브 일정](https://recal.kr/ko/e/vt/org/hololive)을 참고했습니다. 기존에 등록된 컴퓨터 별칭은 [일본 공식 카드 145](https://hololive-official-cardgame.com/cardlist/?id=145)의 번호에 연결됩니다.

멤버명·물건명은 `aliasesByJapaneseNameFragment`, 특정 서포트 카드 검색어는 `aliasesByJapaneseCardName`에 추가합니다. 같은 번호의 다른 인쇄판 이름도 라이브러리에서 검색됩니다.

검색 범위에는 자체 한국어 번역과 일본어 원문의 기본 효과, 오시 스테이지 스킬, 오시 스킬, SP 오시 스킬, 키워드, 아츠와 기타 효과가 포함됩니다. 독립 별칭은 효과 속 이름에도 적용됩니다. 외부 번역에만 있던 영어·한국어 표현은 검색되지 않을 수 있습니다.

## 최신 소식

상단 메뉴의 **최신 소식**에서 [일본어판 공식 공지](https://hololive-official-cardgame.com/news/)의 제목을 일본어 원문으로 볼 수 있습니다. GitHub Actions는 매시 7분, 27분, 47분에 공식 소식과 대회 일정을 갱신합니다. Actions의 **Deploy GitHub Pages**에서 수동으로도 갱신할 수 있습니다. 로컬 서버는 페이지를 열거나 새로고침할 때 공식 공지를 바로 요청합니다.

**최신 소식 → 한국 대회 일정**에서 부시나비에 공개된 일본어판 먼슬리·캐주얼 일정을 볼 수 있습니다. 배포 워크플로는 20분마다 일정을 수집하며, 수동 실행 시 즉시 다시 수집합니다. 갱신에 실패하면 마지막으로 배포한 일정을 사용합니다.

로컬에서 일정을 확인하려면 Playwright를 설치한 환경에서 다음 명령으로 일정 데이터를 생성하세요.

```sh
python -m pip install playwright==1.60.0
python -m playwright install chromium
python scripts/export_events.py data/events.json
```

## 카드 효과와 기본 특성

라이브러리와 덱빌더에서 카드 효과로 검색할 수 있습니다. 카드 상세의 각 능력 아래에서 효과를 선택하면 같은 효과가 있는 카드를 보여 줍니다. 덱 구성 분석에서는 메인 덱의 각 카드를 효과별로 한 번씩 셉니다. 여러 효과가 있는 카드는 각 분류에 포함되므로 비율의 합이 100%를 넘을 수 있습니다.

라이브러리의 **상세 필터 → 기본 특성**과 덱 빌더의 **기본 특성**은 카드 효과와 함께 사용할 수 있습니다. 덱 분석에서도 기본 특성은 따로 집계합니다.

| 기본 특성 | 판별 기준 |
|---|---|
| Buzz 다운 시 라이프 −2 | Buzz 홀로멤인 경우 인쇄판의 문구 생략 여부와 관계없이 적용 |
| Spot 블룸 불가 | 블룸 단계가 Spot인 경우 적용 |
| 매수 제한 없음 | 덱 빌더의 엑스트라 Debut 판정과 동일 |
| 다른 이름으로도 취급 | 엑스트라에서 항상 다른 이름도 갖도록 정한 경우 적용 |

툴이 부여하는 라이프 감소와 능력으로 바뀌는 색상·블룸 단계는 개별 효과로 집계합니다. 다른 카드의 엑스트라 문구를 검색 조건으로 인용해도 해당 특성을 얻지 않습니다.

`card-effects.mjs`는 일본어 능력 문구에서 효과와 근거 문장을 추출합니다. 발동 조건, 비용, 수치, 이동 출발지와 목적지는 인식한 경우에만 기록합니다. 조건부 효과도 검색 대상에 포함됩니다. 실제 발동 가능 여부는 카드 원문과 Q&A를 확인하세요.

`node scripts/export-card-effects.mjs`를 실행하면 정식 카드의 분류를 `outputs/card-effects.json`에 저장합니다. 같은 번호의 인쇄판은 데이터 순서상 마지막 한 건을 사용하며 `printingId`에 해당 인쇄판을 기록합니다. 웹 화면은 JSON을 별도로 생성하지 않아도 현재 카드 데이터에서 직접 분류합니다.

내보낸 카드의 `categories`와 `effects`에는 개별 효과, `traits`와 `traitNames`에는 기본 특성이 들어갑니다. 기본 특성만 있는 카드는 `status`가 `traitsOnly`입니다.

## 대회 덱

상단 메뉴의 **대회 덱**에서 대회 결과를 검색하고 순위로 좁혀 볼 수 있습니다. `data/tournament-decks.json`은 [HOLOCARD META의 공개 Deck Log 데이터](https://github.com/holocardgame-meta/holocardgame-meta.github.io/blob/master/web/data/decklog_decks.json)에서 순위와 덱 코드가 있는 개인전·블록·트리오·예선 기록을 모은 수집본입니다. 각 덱에 원본 링크가 있으며, 최신 우승 기록은 페이지 하단의 홀로카 포털 일람에서도 확인할 수 있습니다.

### 경기 형식과 단계

대회 기록에서 경기 형식과 대회 단계를 순위·카드 검색과 함께 선택할 수 있습니다. 목록과 덱 상세, 우승 동향의 덱 목록에는 같은 분류를 표시합니다.

- 순위 앞의 형식·라운드 표기를 우선하고 대회명으로 보완합니다. 선수명, 팀명, 덱 제목, 블록 문자와 순위만으로 경기 형식이나 본선 여부를 정하지 않습니다. 근거가 부족한 항목은 미표기로 남깁니다.
- 트리오 예선은 트리오와 예선 라운드에 모두 해당합니다. 예선 전체는 예선 라운드, 지역 예선, 매장 예선을 포함합니다. 지역 예선 내에서 결승 라운드를 명시했다면 해당 라운드를 우선합니다.
- 대회명이 확인되는 일반 [블룸 컵](https://hololive-official-cardgame.com/events_detail/bloomcup-shiroganenoel/)과 [셀렉션 컵](https://hololive-official-cardgame.com/events/post/selectioncup-bp08/)은 공식 대회 규정에 따라 개인전·스위스로 분류합니다. [엑스트리머 컵 25-26 지역 예선](https://hololive-official-cardgame.com/events/post/extreamercup2026-area/)은 개인전으로 분류합니다.

### 우승 동향

**대회 덱 → 우승 동향**에서 수집된 최신 대회일을 포함한 최근 7일·14일·30일을 선택합니다. 최신 대회일과 수집일은 다를 수 있습니다. 개인전·트리오·예선의 1위 기록 중 기존 구성 검사를 통과한 덱을 코드별로 한 번씩 셉니다. 유형별 비중은 분석 대상 우승 덱에서 차지하는 비율이며 대회 참가자 전체의 승률을 나타내지 않습니다.

일별 그래프는 기간 내 상위 세 유형과 기타 유형을 나눠 보여 줍니다. 날짜를 누르거나 좌우 방향키로 이동해 각 유형의 기록 수를 확인합니다. 기록이 없는 날은 0개로 표시합니다.

유형을 선택하면 해당 오시와 주력 홀로멤 조합의 서포트 순위와 우승 덱 목록을 볼 수 있습니다. 서포트별 채용 덱 수가 같으면 채용한 덱의 평균 매수가 많은 순서로 표시합니다. 주소의 `view=winners&days=14`처럼 기간을 공유할 수 있으며 선택한 유형도 주소에 반영됩니다.

GitHub Pages 워크플로는 매시 13분·33분·53분에 대회 기록 갱신을 시도합니다. 새 수집본이 배포되면 페이지를 다시 열 때 반영됩니다. 새로운 대회일이 없으면 기준일은 그대로 유지됩니다.

### 대회 덱 분석과 빌더 비교

**대회 덱 → 덱 분석**은 해당 대회 월을 먼저 보여줍니다. **덱 빌더 → 분석 보기**에서는 구성 분석을 먼저 열고, 대회 비교와 채용 카드, 추천 카드는 수집 월보다 앞선 달 중 같은 유형이 10개 이상인 가장 최근 달을 기본값으로 사용합니다. 해당 월이 없으면 전체 기간으로 시작합니다. 기간은 두 화면에서 직접 변경할 수 있습니다.

- **구성 분석**은 인쇄명별 블룸 단계와 서포트 종류, 엘 색상을 표시합니다. Buzz와 LIMITED는 각 단계·종류에도 포함합니다. 메인 50장이 확인되면 멀리건과 검색 전 7장을 비복원 추출하는 확률을 계산합니다.
- **대회 덱 비교**는 오시 카드 번호와 메인 홀로멤 최다 인쇄명 조합을 사용합니다. 동률이면 오시와 동명인 멤버를 우선하고, 그다음 한국어 이름 별칭(없으면 원문)의 역순을 사용합니다. 카드에 적힌 다른 이름 취급 효과는 합산하지 않습니다. 평균은 미채용을 0장으로 포함합니다. 10개 미만인 유형은 별도 표시하고, 편집 중인 메인이 50장이 아니면 평균 차이와 진단을 생략합니다.
- **이 덱의 특징**은 평균에서 0.75장 이상 차이 나거나, 채용률 10% 미만인 카드를 넣었거나, 채용률 50% 이상인 카드를 뺀 경우를 매수 차이가 큰 순서대로 최대 3개 보여줍니다. 공통 채용 카드는 이 덱에 있는 카드 중 유형 내 채용률이 90% 이상인 카드입니다.
- **채용 카드**에서 채용 평균과 최빈 매수는 실제 채용한 덱만 셉니다. 동률은 모두 표시합니다. 해설은 카드 효과에 근거한 해석이며 확인하지 않은 선수 의도를 단정하지 않습니다. 빌더의 **1장 추가**는 편집 중인 덱에만 반영되며, 기존처럼 저장 버튼을 눌러야 저장합니다.

덱 코드는 한 번만 집계하며 오시 1장·메인 50장·엘 20장을 갖추고 카드 구역과 분류를 확인할 수 있는 기록을 사용합니다. 같은 구성도 코드가 다르면 별도로 셉니다. 입상 기록에 기반하므로 채용률은 전체 참가자 점유율이나 승률과 다릅니다. 비교 통계는 브라우저에서 필요할 때 불러오며 사용자 덱을 분석 서버로 보내지 않습니다.

GitHub Pages는 대회 기록을 병합한 뒤 실제 게시할 파일에서 통계를 다시 만듭니다. 저장소의 대회 덱이나 카드 분류를 갱신한 뒤에는 다음 명령으로 로컬 통계도 재생성합니다.

```sh
node scripts/build-deck-analysis.mjs
node --test tests/deck-analysis.test.mjs tests/deck-strategies.test.mjs
```

`data/deck-analysis.json`은 생성 결과입니다. `data/deck-strategies.json`의 `types`는 오시 번호 또는 오시 번호/일본어 주력 인쇄명, `cards`는 카드 번호로 해설을 관리합니다. 전용 해설이 없을 때는 오시 공통 해설 또는 카드 효과를 표시합니다. Playwright와 Chrome 환경에서는 `CHROME_CHANNEL=chrome node tests/deck-analysis.browser.mjs`로 저장 전 편집과 오류 복구까지 검사할 수 있습니다.

### 카드 채용 통계와 유형 탐색

- **카드 상세 → 대회 채용 통계**에서 월별 또는 전체 기간의 채용률, 채용 덱 수, 채용 평균과 최빈 매수, 매수 분포를 확인합니다. 카드 번호가 같은 인쇄판은 합산합니다. 주요 유형은 해당 카드를 넣은 덱이 많은 순서로 최대 3개 표시하며, 분모는 각 유형의 입상 덱 수입니다. 기존 **최근 입상 덱 채용**은 전체 수집본 중 1–4위 최근 사례를 별도로 보여줍니다.
- **대회 덱 → 덱 유형**은 오시 번호와 주력 멤버를 함께 구분합니다. 선택한 월의 입상 및 1위 기록, 구성 평균, 기간별 변화, 최근 1위 덱과 카드별 채용 내역을 확인할 수 있습니다. **이 유형으로 덱 만들기**는 선택한 기간의 최근 1위 덱을 복사합니다. 1위 기록이 없으면 최근 입상 덱을 사용합니다.
- **대회 덱 → 카드 채용 통계**는 오시·메인·엘 전체를 카드 번호 단위로 검색합니다. 분석 기간은 수집 월 이전에 기록이 있는 가장 최근 달이 기본값입니다. 통계 화면의 기간, 검색어, 펼친 유형은 주소에 반영됩니다.
- **덱 빌더 → 분석 보기 → 추천 카드**는 같은 유형에서 사용된 미채용 메인 카드만 표시합니다. 반올림 전 채용률이 90% 이상이면 핵심, 30% 이상 90% 미만이면 선택, 나머지는 특이 채용입니다. 역할과 효과 조합으로 좁혀 볼 수 있고, 같은 역할의 다른 카드와 실제 채용 사례도 확인할 수 있습니다. 메인이 50장이어도 1장 추가가 가능하므로 편집 후 매수를 맞춰 주세요.
- **함께 채용한 카드**는 선택한 카드를 넣은 덱 중 상대 카드도 넣은 비율입니다. 메인 카드 중 동시 채용 수 상위 3개를 표시합니다. **내 덱과의 시너지**는 효과를 검토해 작성한 조합과 현재 덱을 대조하므로 선택 기간에 해당 조합의 입상 사례가 없어도 표시될 수 있습니다. 수집된 기록만으로 승률을 추정하지 않습니다.

생성 파일의 `numbers`는 번호 사전이며 월별 `records`에는 코드, 날짜, 순위와 해당 덱에 들어간 번호의 인덱스를 한 번씩 기록합니다. `cards`는 메인, `extras`는 오시와 엘의 매수 분포입니다. 전략 파일의 `roles`는 검토한 카드의 주 역할, `pairs`는 카드 번호 두 개와 효과 설명을 담습니다. 해설이 없는 카드는 빌더에서 카드 효과나 기본 아츠를 참고할 수 있습니다.

```sh
node --test tests/deck-discovery.test.mjs
CHROME_CHANNEL=chrome node tests/deck-discovery.browser.mjs
```

## 정식 카드 DB 관리

[일본 공식 검색](https://hololive-official-cardgame.com/cardlist/)의 전체 결과와 상품별 결과를 상세 ID 및 이미지 경로로 대조합니다. [최초 검증 기록](docs/official-card-audit.ko.md)과 [필드별 차이](docs/official-card-report.json)를 참고하세요. 원문과 이미지는 © COVER이며 이 사이트는 비공식입니다. 이미지 파일은 수집하지 않습니다.

저장소 루트에서 Python 3.9 이상과 Node 24 이상을 사용합니다. 수집·검증에는 추가 패키지가 필요 없습니다. 이용 조건과 robots.txt 변경을 먼저 확인하세요. 요청은 한 번에 하나씩 0.35초 이상 간격을 두며 25초 타임아웃, 최대 3회 재시도와 Retry-After를 적용합니다. 접근이 제한되면 중단하세요.

```sh
# 최초 수집 또는 정기 전체 재검사
python3 -B scripts/official_fetch.py full
# 이후 일상 갱신은 위 명령 대신 update 사용
python3 -B scripts/official_fetch.py update
# 중단된 full 또는 update를 이어갈 때만 실행
python3 -B scripts/official_fetch.py resume
```

세 명령 중 상황에 맞는 하나를 선택합니다. update는 전체 목록과 각 상품을 다시 탐색하고 새 ID, 30일 이상 된 상세와 매일 순번이 돌아오는 약 1/30을 재조회합니다. 캐시가 없으면 전체를 수집합니다. 실패한 요청은 로그와 `.official/failure.json`을 확인합니다. 구조가 바뀌면 파서와 테스트를 먼저 수정합니다. 손상된 캐시만 별도로 옮긴 후 resume으로 복구합니다.

```sh
python3 -B -m scripts.official_build build
python3 -B -m scripts.official_build verify
node scripts/pending-translations.mjs .official/candidate.json > .official/review.json
shasum -a 256 .official/candidate.json
```

build는 네트워크 없이 캐시로 후보와 보고서를 만듭니다. verify는 재생성한 바이트와 후보를 비교합니다. `.official/report.json`의 errors가 비어 있고 제품·번호·필드 차이와 미확인 번호, 번역 연결, 기존 인쇄판 복원이 설명되는지 검토합니다. 누락된 ID는 missing에 남기며 자동 삭제하지 않습니다. 승인되지 않은 후보, 캐시, 로그는 Pages에 복사하지 않습니다.

`node scripts/pending-translations.mjs`는 현재 DB를 검사합니다. 정확 일치(exact), 공백·개행 대응(whitespace), 고유 표기(literal), 미연결(missing), 충돌(collision), 정정 검토(possibleCorrection)를 구분합니다. entries의 원문·키·필드·공식 URL과 summary의 출현 횟수·고유 문구 수를 확인합니다. 키가 겹치면 원문과 번역이 모두 개행 형식만 다른 경우를 제외하고 자동 연결하지 않습니다. 기계 번역을 포함한 자체 사전은 읽기 전용입니다. 카드 상세에서 번역과 원문을 비교할 수 있습니다.

```sh
# 검토한 SHA-256을 직접 지정
python3 -B -m scripts.official_build approve --sha256 REVIEWED_SHA256
node --test tests/*.test.mjs
python3 -B -m unittest discover -s tests -p 'test_*.py'
shasum -a 256 data/local-ko-translations.json data/official-cards.json
git diff --check
# Google Chrome 설치 환경에서 임시 프로필로 검사
python3 -m venv /tmp/holoca-browser
/tmp/holoca-browser/bin/pip install playwright==1.51.0
/tmp/holoca-browser/bin/python -B tests/browser_official.py
```

approve는 재검증 후 카드 배열, 검증 메타데이터, 무제한 Debut 번호를 갱신합니다. 공식 원문 변경으로 기존 번역 연결이 끊길 때는 정정 근거를 검토하고 검증 규칙과 테스트에 해당 사례를 반영한 뒤 다시 실행합니다. 과거 문구를 유사도만으로 연결하지 않습니다.

**Review official Japanese cards**는 매일 한국 시간 03시 23분 또는 수동으로 실행합니다. UTC 기준 매월 1일 또는 full 선택 시 전체 대조합니다. 결과는 official-review 아티팩트로만 제공됩니다. 아티팩트 검토 후 로컬에서 같은 수집·검증을 실행해 후보 해시를 비교하세요. GitHub Actions에서 운영 파일을 자동 교체하지 않습니다.

검증된 변경을 함께 반영한 뒤 **Deploy GitHub Pages** 성공과 배포 파일 해시를 확인합니다. 브라우저 테스트에서 두 화면 모두 wiki 0이 예상됩니다.

```sh
curl -fsS https://eitu-jerry.github.io/HOLOCA/data/official-cards.json -o /tmp/holoca-published.json
shasum -a 256 /tmp/holoca-published.json data/official-cards.json
# 장애 복구 시 전체본 전환 이후 승인된 커밋을 선택
git restore --source=GOOD_COMMIT -- data/official-cards.json data/official-meta.mjs data/extra-debut-cards.mjs data/deck-card-images.json
node --test tests/*.test.mjs
/tmp/holoca-browser/bin/python -B tests/browser_official.py
```

복구 시 해당 시점의 스키마와 앱 호환성도 확인하고 정상본을 다시 배포합니다. 개인 코드, 저장 덱과 번역셋은 복구 대상에서 제외합니다.

### 덱빌더 선공개 카드 테스트

로컬 서버에서 [덱빌더](http://127.0.0.1:8000/deck-builder.html)를 열고 **선공개 카드 포함**을 선택한 뒤 `Glory Echo` 또는 `hBP10-098`을 검색합니다. 카드를 추가하고 **저장**을 누른 뒤 새로고침하면 덱에 수량과 선택한 인쇄판이 복원됩니다. 선공개 카드가 들어간 덱을 복사하면 연습용 표시가 포함됩니다.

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
