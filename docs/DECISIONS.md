# Architecture Decision Records (DECISIONS)

이 문서는 DI Lab 웹사이트의 장기 유지보수·인수인계 아키텍처 합의 사항을 기록합니다. (기존 작업 로그는 아카이브로 동결하고, 핵심 설계 결정만 이곳에서 관리합니다.)

---

## ADR-01: 무빌드 정적 서빙 유지 + `tools/stamp.mjs` 도입
- **결정**: Vite/Webpack 등 번들러를 도입하지 않고 GitHub Pages 무빌드 정적 서빙을 유지하며, Node 내장 모듈만 사용하는 `tools/stamp.mjs`로 모든 `?v=` 캐시 스탬프를 단일화한다.
- **근거**: `#admin` 웹 편집은 브라우저에서 `develop` 브랜치로 직접 커밋하므로, 번들러와 `npm ci`에 의존하면 2~3년 뒤 패키지 부식으로 논문·멤버 수정 같은 일상 운영까지 마비된다. `stamp.mjs`는 코드/스타일 파일만 LF 정규화 SHA-256으로 해싱하고 `js/data.js` *(Phase 2에서 `content/*.json`으로 대체 — ADR-07 참조)* 와 `assets/`를 제외해 `#admin` 웹 편집이 CI 스탬프 검사를 깨뜨리지 않도록 분리한다.

## ADR-02: `js/config.js` 단일 설정 SSOT 및 편집 가능 Relay URL 폐지
- **결정**: 모든 Worker URL, GitHub Org/Repo, `publishBranch`를 `Object.freeze(window.DILAB_CONFIG)`로 집약하고, `js/data.js` *(Phase 2에서 `content/*.json`으로 대체 — ADR-07 참조)* 및 `#admin` UI의 `adminConfig.oauthRelayUrl` 편집 경로를 제거한다.
- **근거**: 8개 파일에 분산된 URL 하드코딩을 1파일로 수렴시켜 추후 Cloudflare 계정 전환을 단일 커밋 컷오버로 축소한다. 또한 GitHub OAuth `repo admin:org` 토큰을 중계하는 Relay URL을 콘텐츠 편집자가 임의 수정할 수 있게 두면 토큰 탈취 표면이 열리므로 코드 리뷰 대상인 `js/config.js`로 고정한다.

## ADR-03: `workers/shared/auth.js` 권한 통합 및 3대 보안 보정
- **결정**: 양쪽 Cloudflare Worker가 순수 ESM 모듈 `workers/shared/auth.js`의 `resolveRole()`을 공유하며, `isOwner` / `isMaintainer` / `isMember` 3계층을 엄격히 분리한다.
- **보정 사항**:
  1. **Exact lowercase 비교**: `ADMIN_LOGINS` 판별 시 `-`/`_`를 제거하던 `normKey` 대신 정확한 소문자 문자열 일치를 사용해 유사 아이디(`polar-2251`) 우회를 차단한다.
  2. **YHIH `isAdmin === isOwner` 고정**: 방문자 이메일(`visitor_logs`), 월드 초기화, Undo 권한은 GitHub Org Owner 전용으로 제한해 `website-editors` 팀 관리자 권한 승격을 방지한다.
  3. **7일 역할 재검증 (`role_checked_at`) & Fail-Closed 503**: 180일 `lab_sessions`의 상승 권한(`isMaintainer`/`isOwner`)은 7일 경과 시 일반 멤버로 강등하며, GitHub 5xx/429/네트워크 오류 시 권한을 조용히 강등·캐싱하지 않고 `503`을 반환한다.

## ADR-04: D1 완전 스키마(`schema.sql`) 및 Durable Object NDJSON 이관·Pages 프록시 폐지 경로
- **결정**: 라이브 D1(`CALENDAR_DB`) 실측 기반 10개 테이블·9개 인덱스 전체를 `workers/dilab-oauth/schema.sql`과 `ensureCoreTablesSchema()`에 반영한다. `WorldRoom` DO에는 임시 `MIGRATION_TOKEN` 전용 `freeze`/`export`/`import` NDJSON 엔드포인트와 `tools/migrate/migrate_cloudflare.mjs`를 제공한다.
- **근거**: 기존 저장소에는 4개 핵심 D1 테이블(`calendar_events`, `board_posts`, `board_comments`, `race_results`)의 DDL이 누락되어 있었고, DO 스냅샷은 `meta`·`member_links`·`metalab_booths`·`personal_worlds`를 포함하지 않았다. 추후 연구실 공용 Cloudflare 계정으로 이전할 때는 중복 계층인 `dilab-oauth.pages.dev` Pages 프록시를 폐지하고 `workers_dev = true` 직결로 단순화한다.

## ADR-05: `your-home-is-here/` 경로 및 `sw.js` 루트·무가로채기 불변식
- **결정**: `your-home-is-here/` 폴더 경로는 변경하지 않으며, 루트 `sw.js`는 `fetch` 이벤트 리스너를 절대 등록하지 않는다.
- **근거**: `your-home-is-here/manifest.webmanifest`의 `start_url: "./"`로 이미 설치된 모바일 PWA가 경로 이동 시 GitHub Pages에서 404를 겪는다. `sw.js`가 `fetch`를 가로채면 정적 에셋 캐시 고착 장애를 유발한다. 두 불변식은 `tools/tests/identity_gate.test.mjs`로 CI에서 상시 검증한다.

## ADR-06: 후속 단계 로드맵 (Phase 2 & Phase 3)
- **Phase 2 (콘텐츠·운영 고도화 — 완료, ADR-07 참조)**:
  1. `#admin` 저장 경로를 순차 파일 커밋에서 Git Data API 단일 원자 커밋(Blobs→Tree→Commit→Ref PATCH + dirty 파일 충돌 복구)으로 교체.
  2. `js/data.js`를 Core 5개 + Lazy 3개 `content/*.json`으로 2-Tier 분리(`js/content-loader.js`로 `window.LAB_DATA` 하위 호환 유지).
  3. 6곳에 중복된 연구실 명단을 `content/people.json` 단일 원천으로 통합(Worker는 권한 필드 제외 화이트리스트 프로젝션 + `POST /api/roster-refresh` 즉시 동기화).
  4. `css/styles.css` 5분할(`tokens`/`site`/`hub`/`admin`/`playground`) 및 `content/games.json` 게임 ON/OFF 레지스트리 도입.
- **Phase 3 (대형 모듈 경계 분할 — 완료, ADR-08 참조)**:
  - `workers/*/src/` 라우트·액션 분할 → `src/admin/` 탭 경계 분할 → `src/site/` 라우트 분할(무빌드 Native ESM + `index.html` `importmap`) → `your-home-is-here/js/game.js`의 `world-layout`/`net`/`auth-ui` 3경계 선별 추출(물리·청크 메싱 유지) → `tools/tests/` 도메인별 분할.

## ADR-07: Phase 2 구현 확정 — 원자 커밋 · 2-Tier JSON · 단일 명단 SSOT · 5분할 CSS
- **결정**:
  1. **Git Data API 단일 원자 커밋 (`js/admin.js` `window.DILabAdminGit`)**: dirty 도메인 JSON 및 업로드 이미지를 `POST /git/blobs` → `POST /git/trees` → `POST /git/commits` → `PATCH /git/refs/heads/<branch>`(`force: false`) 1커밋으로 반영하며, non-fast-forward 시 dirty 파일 blob SHA 충돌이 없으면 최대 3회 자동 리베이스 재시도한다(진행 중 사용자의 추가 편집·업로드 상태 보존, branch protection `422` 등 HEAD 미변동 오류는 즉시 중단).
  2. **2-Tier 순수 JSON + `js/content-loader.js`**: `js/data.js`를 폐기하고 `content/{site,people,publications,news,research}.json`(Core 5, `<head>` 프리페치 + all-or-nothing `localStorage` 폴백)과 `content/{photos,software,games}.json`(Lazy 3)으로 분리한다. `window.LAB_DATA` 참조를 제자리(in-place) 유지하며, `content/games.json` + `#admin` `게임` 탭으로 플레이그라운드 게임의 공개 ON/OFF와 순서를 제어한다.
  3. **`content/people.json` 단일 명단 SSOT (`workers/shared/roster.js`)**: `WorldRoom`은 생성자 `blockConcurrencyWhile` 안에서 외부 `fetch`를 호출하지 않고 첫 요청 시 lazy single-flight로 `people.json`을 읽어 6키 화이트리스트(`active`, `boothIds`, `faceUv`, `id`, `nameEn`, `nameKo`)만 프로젝션·검증(`>50%` 급감 차단) 후 DO SQLite `meta['roster_cache_v1']`에 캐시한다. `#admin`에서 `people` 저장 직후 `POST /api/roster-refresh`로 GitHub 최신 `people.json`을 즉시 반영하며, 프론트엔드 전 파일에서 개인 GitHub 로그인(`polar2251`) 하드코딩을 제거했다.
  4. **5분할 라우트 스코프 CSS (`css/{tokens,site,hub,admin,playground}.css`)**: 기존 13,070줄 `css/styles.css`를 `@import` 체인 없이 캐스케이드 순서를 100% 보존해 분리하고, `index.html`은 `tokens.css` + `site.css`만 선로딩(초기 CSS ~241 KB → ~118 KB)하며 `hub`/`admin`/`playground`는 `src/site/index.js` *(Phase 2 당시 `js/app.js`)* 의 `loadStyleOnce()`로 라우트 진입 시 지연 로드한다.

## ADR-08: Phase 3 구현 확정 — 무빌드 Native ESM + `importmap` · Worker/Admin/Site/YHIH/Test 경계 분할
- **결정**:
  1. **Cloudflare Workers 모듈 분할 (`workers/dilab-oauth/src/` 12모듈, `workers/yhih-multiplayer/src/` 11모듈, `workers/shared/world-layout.js`)**: `dilab-oauth`를 `lib/{http,auth}`, `push/webpush`, `routes/*`(8종)로 분리하고 모든 D1 스키마 초기화 캐시를 `db` 키 `WeakMap`으로 격리한다. `yhih-multiplayer`를 `world-room.js`, `migration.js`, `lib/{constants,auth}`, `routes/http`, `actions/*`(5종)로 분리하고 311동 레이아웃 상수·기하 함수를 `workers/shared/world-layout.js`로 단일화한다.
  2. **무빌드 Native ESM + `index.html` `<script type="importmap">` (`src/admin/` 13모듈, `src/site/` 16모듈)**: `js/admin.js`(4,582줄)와 `js/app.js`(6,866줄)를 폐기하고 순수 Native ESM으로 전환한다. ESM `import` 문 내부에는 `?v=` 쿼리를 절대 하드코딩하지 않으며, `tools/stamp.mjs`가 `src/**/*.js`를 자동 탐색해 `index.html` 최상단 `<script type="importmap">`과 `src/site/state.js` `ASSET_VER`를 결정론적으로 동기화한다(`identity_gate.test.mjs`가 상대 import URL 해석 및 importmap 선행 배치를 상시 검증).
  3. **YHIH 3경계 클래식 스크립트 추출 (`your-home-is-here/js/{world-layout,net,auth-ui}.js`)**: `your-home-is-here/`의 경로와 클래식 스크립트 구조(3D 렌더·물리·청크 메싱)를 보존하면서 `YHIHWorldLayout`(Worker `world-layout.js`와 자동 패리티 테스트 검증), `YHIHNet`(WS `reqId` 멀티플렉싱·HTTP 폴백·티켓/세션 API), `YHIHAuthUI`(메뉴/멤버 연동/얼굴 선택/방문자 로그 UI)만 선별 추출한다.
  4. **테스트 현대화 (`tools/tests/`)**: Node 22 `module.register` 기반 `tools/tests/helpers/cf_workers_runtime.mjs`로 `cloudflare:workers`를 네이티브 스텁해 `vm` 문자열 스플라이싱을 제거하고, 4,900줄 단일 `audit_smoke.test.mjs`를 `workers_oauth`, `workers_yhih`, `site_routes`, `yhih_client` 4개 도메인 스위트(+ `helpers/{repo_sources,yhih_fixtures}.mjs`)로 분할하며 `.github/workflows/ci.yml`에 `src` 문법 검사를 추가한다.

## ADR-09: 3D 게임 3종 Native ESM 완전 통일 · 듀얼 `importmap` · 고정 틱 분리 · 레거시 모놀리스 제거
- **결정**:
  1. **듀얼 `importmap` 무빌드 Native ESM (`tools/stamp.mjs`, `identity_gate.test.mjs`)**: `index.html`은 `src/**/*.js`(사이트·어드민·`src/games/metalab/` 8모듈·`src/games/race/` 13모듈 = 50엔트리)를, `your-home-is-here/index.html`은 독립 PWA 실행(`start_url: "./"`)을 유지하면서 `your-home-is-here/src/**/*.js`(22모듈 = 22엔트리)를 최상단 `<script type="importmap">`으로 자동 스탬핑한다.
  2. **규칙(`core`)/데이터(`data`)/렌더(`render`)/입력(`input`)/네트워크(`net`)/UI(`ui`) 분리 및 고정 틱**: 3개 게임 모두 Three.js·DOM 무의존 순수 `core`와 60Hz 고정 틱(`FIXED_DT = 1/60`, `frameDt <= 0.1`, 최대 6 서브스텝) + 보간 렌더러, `dispose()` 완전 해제(공유 GPU 자원 리스너 정리 포함), `document.hidden` 비가시 탭 정지를 적용하고 95개의 결정론적 단위 테스트(`game_metalab`, `game_race`, `game_yhih_core`)를 CI에 편입한다.
  3. **레거시 모놀리스 6개 제거**: `js/playground3d.js`, `js/race.js`, `your-home-is-here/js/{game,world-layout,net,auth-ui}.js`(총 ~2.0만 줄)를 제거하고, `#research` 3D 궤도 시각화용 `js/orbit3d.js`와 3개 게임·테스트 픽스처가 공유하는 `your-home-is-here/js/engine/*`·`props.js`는 유지한다.
