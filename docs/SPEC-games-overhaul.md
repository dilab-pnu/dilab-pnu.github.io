# SPEC: DI Lab 3D Games Architecture Overhaul & Polish

## Objective
DI Lab 웹사이트(`Labwebsite`)의 3개 3D 게임(`superliminal`, `proctor_race`, `your_home_is_here`)을 Phase 3 본체 개편(`DECISIONS.md` ADR-01~08)과 동일한 **무빌드 Native ESM + `importmap` 아키텍처**로 통일하고, **규칙(`core`)·데이터(`data`)·렌더(`render`)·입력(`input`)·UI(`ui`)·네트워크(`net`)** 경계를 분리한다. 동시에 120Hz/저사양 프레임 독립 물리(60Hz 고정 틱 + 보간), WebGL `dispose()` 메모리 누수 차단, 비가시 탭 렌더 정지, 잔버그·모바일 발열·조작감 개선을 병행한다.

## Constraints & Invariants

### 1. 저장소·운영 불변식 (`DECISIONS.md` ADR-01~08)
- **무빌드 Native ESM + `importmap`**: 번들러(Vite/Webpack) 도입 금지. ESM `import`/`export` 문 안에 `?v=` 쿼리를 절대 하드코딩하지 않는다(`tools/stamp.mjs`가 `index.html`과 `your-home-is-here/index.html`의 `<script type="importmap">`을 자동 관리).
- **단일 SSOT & 보안**:
  - Worker/Relay URL은 `js/config.js` 1곳만 참조(개인 Cloudflare/Pages URL 하드코딩 금지).
  - 연구실 명단은 `content/people.json` SSOT 유지, 개인 로그인(`polar2251`) 하드코딩 금지.
  - `your-home-is-here/` 디렉터리 경로·`manifest.webmanifest`(`start_url: "./"`)·루트 `sw.js`(무가로채기) 절대 보존.
- **공유 엔진 보호 경계**: `your-home-is-here/js/engine/{yhih_registry,yhih_core,yhih_avatar,yhih_lab_objects}.js` 및 `your-home-is-here/js/props.js`는 3개 게임과 기존 테스트(`yhih_fixtures.mjs`)가 공유하므로 병렬 작업 중 수정 금지.

### 2. 3D 웹 게임 아키텍처 불변식
- **레이어 분리**: `data/`(정적 스펙·테이블) · `core/`(Three.js·DOM 무의존 순수 상태/물리/규칙 + `dispatch(action)`) · `render/`(Three.js 씬·메시 동기화·보간) · `input/`(키보드·마우스·터치) · `ui/`(HUD·모달) · `net/`(WebSocket/HTTP).
- **시간 모델**: 물리/이동 시뮬레이션은 고정 틱(`FIXED_DT = 1/60`, `frameDt` 상한 클램프 `<= 0.1s`, 최대 서브스텝 제한)으로 실행하고, 렌더러는 `prev`/`curr` 상태 보간(`alpha = acc / FIXED_DT`) 또는 보간된 스냅샷을 반영한다.
- **상태-씬 그래프 분리**: `core` 상태는 순수 숫자·문자열·Plain Object만 보유하며 Three.js `Object3D`/`Mesh`를 직접 참조하지 않는다.
- **GPU·메모리·배터리 예산**:
  - 종료/언마운트(`dispose()`) 시 모든 지오메트리·머티리얼·텍스처·리스너·타이머·`requestAnimationFrame`·AudioContext를 빠짐없이 해제한다.
  - `document.hidden` 비가시 탭에서는 시뮬레이션/렌더 루프를 정지하고 복귀 시 `dt` 스파이크를 0으로 리셋한다.
  - 모바일 발열 완화를 위해 DPR 상한·그림자/품질 프리셋·불필요한 매프레임 전체 씬 레이캐스트 금지 원칙을 지킨다.

### 3. 병렬 워커 파일 소유권 계약 (충돌 0% 규칙)
| 워커 | 전담 브랜치 / 디렉터리 | 수정 허용 파일 | 수정 금지 (코디네이터 통합 전용) |
| :--- | :--- | :--- | :--- |
| **Worker 1 (`metalab`)** | `refactor/game-metalab` | `src/games/metalab/**`, `tools/tests/game_metalab.test.mjs` | `index.html`, `tools/stamp.mjs`, `src/site/**`, `css/**`, `workers/**`, `your-home-is-here/**` |
| **Worker 2 (`race`)** | `refactor/game-race` | `src/games/race/**`, `tools/tests/game_race.test.mjs` | `index.html`, `tools/stamp.mjs`, `src/site/**`, `css/**`, `workers/**`, `your-home-is-here/**` |
| **Worker 3 (`yhih`)** | `refactor/game-yhih` | `your-home-is-here/src/**`, `tools/tests/game_yhih_core.test.mjs` | `index.html`, `your-home-is-here/index.html`, `your-home-is-here/js/engine/**`, `your-home-is-here/js/props.js`, `tools/stamp.mjs`, `workers/**` |

*(참고: Worker 1·2는 기존 `js/playground3d.js`, `js/race.js`를 읽고 새 `src/games/<name>/`을 구축하며, Worker 3은 기존 `your-home-is-here/js/{game,world-layout,net,auth-ui}.js`를 읽고 새 `your-home-is-here/src/`를 구축한다. 기존 레거시 파일 삭제·HTML/importmap 배선·`tools/stamp.mjs` 확장·기존 회귀 테스트 경로 갱신은 Phase 3 코디네이터가 일괄 통합한다.)*

### 4. 품질 검증 게이트 (Quality Bar)
| 항목 | 검증 기준 | 실행 명령 |
| :--- | :--- | :--- |
| 문법 검사 | 전 `.js`/`.mjs` 구문 오류 0건 | `node --check <files>` |
| 캐시 스탬프 & Importmap | 양쪽 HTML(`index.html`, `your-home-is-here/index.html`) importmap + `?v=` 100% 일치 | `node tools/stamp.mjs --check` |
| 기존 회귀 + 신규 `core` 테스트 | 기존 103개 + 게임 3종 `core` 단위 테스트 100% 통과 | `node --test workers/shared/*.test.mjs tools/tests/*.test.mjs` |
| 실브라우저 검증 | 데스크톱·모바일 3개 게임 진입·조작·언마운트 콘솔 에러 0건 | Antigravity `browser` 서브에이전트 |

## Slices

### Phase 1: 3-Way 병렬 진단 및 청사진 (Claude × 3 `read-only`)
- 각 게임 코드 전수를 분석해 모듈 분할안, 버그/VRAM 누수/120Hz/GPU 병목 목록, `core` 단위 테스트 목록 작성.

### Phase 2: 3-Way 병렬 슬라이스 구현 (Claude × 3 `write`, 독립 worktree)
- **Slice 1 (`data` + `core` + 단위 테스트)**:
  - `metalab`: 7개 연구 부스/스탬프/상호작용 데이터 테이블 + 고정 틱 이동/충돌/스탬프 순수 `core` + `game_metalab.test.mjs`.
  - `race`: 트랙/카트/AI/아이템/드리프트 파라미터 `data` + 60Hz 고정 틱 물리/드리프트/부스트/랩 판정/dead-reckoning 순수 `core` + `game_race.test.mjs`.
  - `yhih`: 블록/권한/방/이코노미/물리 상수 `data` + 60Hz 고정 틱 플레이어 이동·충돌·중력·낙사·방 권한(`isRoomMember`/`canEditAt` 등)·상태 `dispatch` 순수 `core` + `game_yhih_core.test.mjs`.
- **Slice 2 (`render` + `input` + `ui` + `net` + 진입점 `index.js`)**:
  - Three.js 씬·렌더 보간·`dispose()` 완전 해제·`visibilitychange` 정지·입력/HUD/네트워크 모듈화 및 기존 호스트 시그니처(`initDILabPlayground3D`, `initDILabProctorRace`/`disposeDILabProctorRace`, YHIH 부트스트랩) 100% 호환 엔트리 완성.
- **Slice 3 (체감 개선 & 잔버그 픽스)**:
  - Phase 1 진단에서 도출된 실제 버그·모바일 발열/성능 병목·조작감/UX 거친 부분 수정 및 중복 코드 정리.

### Phase 3: 코디네이터 통합 · `importmap` 배선 · 교차 감사 · 실브라우저 검증
- 3개 브랜치 머지 → `tools/stamp.mjs` 듀얼 importmap 지원(`index.html` + `your-home-is-here/index.html`) → `src/site/routes/playground.js`·`src/site/index.js`·`your-home-is-here/index.html`·`content/games.json`·기존 테스트 경로 배선 → 레거시 모놀리스 제거 → Claude 교차 감사(Tier 2 read-only) → CI 전체 + 실브라우저 검증.

## Decisions
- **ADR-G1 (듀얼 Importmap Native ESM)**: `index.html`은 `src/**/*.js`(사이트+어드민+`src/games/metalab`+`src/games/race`)를 매핑하고, `your-home-is-here/index.html`은 자체 PWA 독립 실행(`start_url: "./"`)을 위해 `your-home-is-here/src/**/*.js`를 매핑하는 별도 `<script type="importmap">`을 최상단에 배치한다.
- **ADR-G2 (공유 엔진 안정성 보존)**: `your-home-is-here/js/engine/*`와 `props.js`는 3개 게임 및 테스트 픽스처의 공통 기반이므로 이번 병렬 개편에서는 읽기 전용으로 유지하고 각 게임 ESM 모듈이 `window.THREE`/`window.YHIHCore` 등을 얇은 어댑터로 소비한다.

## Changes & Out of Scope
- **In Scope**: 3개 게임의 Native ESM 모듈 분할, 고정 틱·보간, `dispose()`·비가시 탭 정지, 단위 테스트 구축, 진단된 잔버그·성능·조작감 개선, 듀얼 `importmap` 및 테스트/CI 정합성 통합.
- **Out of Scope**: Cloudflare Worker API 프로토콜 파괴적 변경, 신규 4번째 게임(2D 도트 섬) 구현, `content/*.json` 연구실 콘텐츠 변경, `your-home-is-here/js/engine/*` 대규모 재작성.
