# DI Lab 웹사이트 운영·인수인계 매뉴얼 (HANDOVER)

이 문서는 DI Lab(부산대 나노에너지공학과 강준희 교수 연구실) 공식 웹사이트(`https://dilab-pnu.github.io/`)와 내부 웹앱(`#calendar`, `#board`, `#admin`, `Your Home Is Here`)을 담당자가 바뀌어도 중단 없이 운영·수정·이전할 수 있도록 정리한 1페이지 운영 가이드입니다.

---

## 1. 계정 및 권한 지도

| 서비스 | 소유 계정 / 리소스 | 권한 구조 | 담당자 조치 사항 |
| :--- | :--- | :--- | :--- |
| **GitHub Organization** | `dilab-pnu` (`dilab-pnu.github.io` 리포지토리, 배포 브랜치 `develop`) | **Org Owner** (교수님 + Lab Head 권장) / **`website-editors`** 팀 (웹 편집·캘린더·게시판) | 교수님 계정을 반드시 Org Owner로 유지. 졸업 시 전임 학생 권한 정리 |
| **GitHub OAuth App** | 로그인 중계용 OAuth App (`GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`) | Callback URL: `<oauthApiOrigin>/callback` | 연구실 공용 Cloudflare 계정 전환 시 `dilab-pnu` Org 소유 OAuth App으로 신규 발급 |
| **Cloudflare** | Workers 2종(`dilab-oauth`, `yhih-multiplayer`), D1(`dilab-calendar-db`), KV(`LIKES_KV`), DO(`WorldRoom`) | `workers/dilab-oauth/wrangler.toml`, `workers/yhih-multiplayer/wrangler.toml` | 공용 이메일 계정 생성 후 `CLOUDFLARE_API_TOKEN`을 GitHub Repo Secret에 등록하면 `workers/**` 푸시 시 자동 배포 |
| **Google Cloud OAuth** | YHIH 방문자 로그인용 `GOOGLE_CLIENT_ID` | `workers/yhih-multiplayer/wrangler.toml` `[vars]` | Google Cloud 프로젝트에 연구실 공용 계정 Owner 추가 |
| **부산대 도메인** | `dilab.pusan.ac.kr` (선택 전환) | PNU AX·정보화혁신본부 `CNAME` → `dilab-pnu.github.io` | 상세 절차: [`tools/domain/README.md`](tools/domain/README.md) (Cloudflare 이전과 동시 진행 금지) |

### 권한 계층 (`workers/shared/auth.js`)
- **`isOwner`** (GitHub Org Admin, 리포지토리 `admin` 권한, 또는 비상용 `ADMIN_LOGINS` 환경변수 정확 일치): YHIH 관리자 기능(방문자 기록 열람, 월드 초기화/Undo, 타인 세션 강제 해제) 전용.
- **`isMaintainer`** (`isOwner` 또는 `website-editors` 팀 `maintainer` / 리포지토리 `maintain`): `#admin` 조직원 편집 승인, 게시판 공지 고정/삭제, 방문자 통계 열람.
- **`isMember`** (`dilab-pnu` 활성 멤버 또는 리포지토리 `push`): `#calendar`, `#board`, `#admin` 편집, YHIH 멤버 입장.
- 180일 장기 세션(`dls_`)의 상승 권한(`isMaintainer`/`isOwner`)은 발급 후 **7일**이 지나면 자동으로 일반 멤버 권한으로 강등됩니다(저장된 GitHub OAuth 토큰이 유효하면 캘린더·게시판 진입 시 `/session/exchange`로 자동 갱신되며, 만료 시 재로그인으로 복구).

---

## 2. 일상 운영 절차 (코드 수정 불필요)

### 논문·멤버·뉴스·사진·소프트웨어·게임 수정
1. `https://dilab-pnu.github.io/#admin` 접속 후 GitHub 로그인.
2. 신규 멤버가 처음 로그인한 경우 **`편집 승인 요청하기`** 클릭 → Maintainer가 `#admin` → **`조직원 편집 승인`**에서 1클릭 승인.
3. 항목을 수정하고 **`사이트에 저장·배포`**를 누르면 변경된 `content/*.json` 도메인 파일과 업로드 이미지만 Git Data API로 **단일 원자 커밋**(최대 3회 자동 리베이스 재시도)되어 `develop` 브랜치에 1~2분 내 반영됩니다.
   - `content/people.json` 변경 시 `yhih-multiplayer` 서버에도 `POST /api/roster-refresh`로 즉시 명단이 동기화됩니다.
   - **`게임`** 탭(`content/games.json`)에서 플레이그라운드 게임별 공개 ON/OFF와 표시 순서를 제어할 수 있습니다.

### 신입생 추가 (3D 아바타 얼굴 UV 포함)
1. 프로필 사진 준비 후 로컬에서 얼굴 UV 및 증명사진 생성:
   ```bash
   python tools/portraits/bake_member_face_uv.py --input path/to/portrait.jpg --id <번호>
   ```
2. `#admin` → **구성원 관리**에서 신입생 정보, 이미지 경로, `faceUv` 파일명, MetaLab 부스 ID(`boothIds`)를 등록하고 저장합니다(`content/people.json`이 홈페이지·캘린더·게시판·MetaLab·YHIH 전체의 단일 명단 원천입니다).
3. 신입생을 GitHub `dilab-pnu` Org에 초대하고 `#admin`에서 `website-editors` 승인.

### 졸업생 전환
1. `#admin` → **구성원 관리**에서 해당 멤버 **`졸업 전환`** 클릭.
2. GitHub `dilab-pnu` Org에서 필요 시 `website-editors` 팀 제외 또는 Org 역할 조정.

---

## 3. 코드 수정 및 배포 절차

정적 프론트엔드는 빌드 도구(Vite/Webpack 등) 없이 GitHub Pages가 그대로 서빙합니다. 퍼블릭 사이트(`src/site/`)와 관리자 스튜디오(`src/admin/`)는 순수 Native ESM 모듈이며, `index.html` 상단 `<script type="importmap">`과 `src/site/state.js`의 `ASSET_VER`를 `tools/stamp.mjs`가 자동 동기화합니다(`src/**/*.js`의 `import` 문에 `?v=`를 직접 적지 않습니다).

1. 코드(JS/CSS/HTML)를 수정하거나 `src/`에 새 모듈을 추가한 뒤 캐시 스탬프·importmap 갱신:
   ```bash
   node tools/stamp.mjs --write
   ```
   *(주의: `content/*.json`과 `assets/`는 해시 대상에서 제외되어 있으므로 `#admin` 웹 편집만 할 때는 실행할 필요가 없습니다.)*
2. 로컬 검증 실행 (Node `>= 22.13` 필요):
   ```bash
   node tools/stamp.mjs --check
   node --test workers/shared/*.test.mjs tools/tests/*.test.mjs
   ```
3. PR 생성 후 GitHub Actions **`CI`** 워크플로 통과 확인 → `develop`에 머지.
4. `workers/**` 변경 시:
   - GitHub Repo Secrets에 `CLOUDFLARE_API_TOKEN` (+ 다중 계정 시 `CLOUDFLARE_ACCOUNT_ID`)이 설정되어 있으면 `.github/workflows/deploy-workers.yml`이 자동 배포합니다.
   - 수동 배포가 필요할 때 (`workers/dilab-oauth/src/` 12모듈·`workers/yhih-multiplayer/src/` 11모듈 및 `workers/shared/`가 자동 번들됨):
     ```bash
     cd workers && npm install
     npx wrangler deploy -c dilab-oauth/wrangler.toml
     npx wrangler deploy -c yhih-multiplayer/wrangler.toml
     ```
     *(처음 `npm install`을 실행하면 생성된 `workers/package-lock.json`을 커밋해 Wrangler 버전을 고정하는 것을 권장합니다.)*

---

## 4. 시크릿 목록 및 회전 절차

시크릿은 저장소에 절대 커밋하지 않으며 Cloudflare Worker Secrets로만 관리합니다.

| Worker | 시크릿 이름 | 용도 | 회전 방법 |
| :--- | :--- | :--- | :--- |
| `dilab-oauth` | `GITHUB_CLIENT_ID` | GitHub OAuth App ID | `npx wrangler secret put GITHUB_CLIENT_ID -c workers/dilab-oauth/wrangler.toml` |
| `dilab-oauth` | `GITHUB_CLIENT_SECRET` | GitHub OAuth App Secret | GitHub OAuth App에서 새 Secret 생성 → `wrangler secret put` → 구 Secret 삭제 |
| `dilab-oauth` | `VAPID_PUBLIC_KEY` | Web Push 공개키 (base64url) | 신규 키 쌍 발급 시 공개키·개인키 동시 교체 (기존 구독자는 재구독 필요) |
| `dilab-oauth` | `VAPID_PRIVATE_JWK` | Web Push P-256 개인키 JWK JSON | `wrangler secret put VAPID_PRIVATE_JWK -c workers/dilab-oauth/wrangler.toml` |
| `yhih-multiplayer` | `MIGRATION_TOKEN` *(1회성)* | 계정 이전 시 `freeze`/`export`/`import` 전용 | 이전 직전 설정, **이전 완료 직후 양쪽 계정에서 즉시 삭제** (`npx wrangler secret delete MIGRATION_TOKEN -c workers/yhih-multiplayer/wrangler.toml`) |
| GitHub Repo | `CLOUDFLARE_API_TOKEN` | GitHub Actions Worker 자동 배포 | Cloudflare Dashboard → API Tokens (Workers Scripts Edit + D1/KV) → Repo Settings → Secrets |

- **비상 관리자 백업 (`ADMIN_LOGINS`)**: GitHub Org 설정 문제로 소유자 판별이 막혔을 때만 `wrangler.toml` `[vars]`의 `ADMIN_LOGINS`에 쉼표로 구분된 GitHub 로그인(소문자 정확 일치)을 임시 입력해 복구할 수 있습니다. 평소에는 빈 문자열(`""`)을 유지합니다. *(참고: `#admin`은 GitHub API의 Org/Repo 권한을 직접 확인하므로 비상 `ADMIN_LOGINS`는 `#calendar`/`#board`/YHIH/MetaLab 경로에서 동작합니다.)*

---

## 5. Cloudflare 연구실 공용 계정 무손실 이관 런북

현재 계정을 연구실 공용 Cloudflare 계정으로 이전할 때는 아래 순서대로 진행하면 **다운타임과 데이터 손실 없이** 전환할 수 있습니다.

1. **신규 공용 계정에 인프라 생성**:
   - D1 데이터베이스 `dilab-calendar-db`, KV 네임스페이스 생성 후 `workers/dilab-oauth/wrangler.toml`의 `database_id`와 `id` 갱신.
   - 중복 Pages 프록시(`dilab-oauth.pages.dev`)를 없애기 위해 `workers/dilab-oauth/wrangler.toml`의 `workers_dev = true`로 변경.
   - D1 10개 테이블·9개 인덱스 생성:
     ```bash
     npx wrangler d1 execute dilab-calendar-db --remote -c workers/dilab-oauth/wrangler.toml --file=workers/dilab-oauth/schema.sql
     ```
2. **신규 `dilab-pnu` Org 소유 GitHub OAuth App 생성**:
   - Callback URL: `https://dilab-oauth.<lab-subdomain>.workers.dev/callback`
   - 신규 `dilab-oauth` Worker에 4개 시크릿(`GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_JWK`) 등록.
   - **중복 푸시 방지**: 4~7단계 동안 구·신 `dilab-oauth`가 동시에 `push_subscriptions`를 보유하므로, 반드시 **21:00 KST(`0 12 * * *`) 및 08:30 KST(`30 23 * * *`) 크론 시각을 피해** 4~7단계를 일괄 완료하거나, 6단계 컷오버 완료 전까지 신규 `wrangler.toml`의 `[triggers]` 크론을 잠시 비워 두고 배포하세요.
3. **양쪽 Worker 배포 및 임시 `MIGRATION_TOKEN` 설정**:
   - 신규 계정에 `dilab-oauth`와 `yhih-multiplayer` 배포.
   - 구·신 `yhih-multiplayer` 양쪽에 1회성 `MIGRATION_TOKEN` 시크릿 설정.
4. **D1 데이터 이관**:
   ```bash
   # 구 계정에서 데이터 덤프
   npx wrangler d1 export dilab-calendar-db --remote -c workers/dilab-oauth/wrangler.toml --no-schema --output=tools/migrate/d1_data.sql
   # 신 계정으로 복원 및 좋아요(3행) 검증
   npx wrangler d1 execute dilab-calendar-db --remote -c workers/dilab-oauth/wrangler.toml --file=tools/migrate/d1_data.sql
   npx wrangler d1 execute dilab-calendar-db --remote -c workers/dilab-oauth/wrangler.toml --command="SELECT id, count FROM playground_likes"
   ```
5. **Durable Object(`WorldRoom`) 데이터 이관**:
   ```bash
   # 1) 드라이런으로 계획 확인
   node tools/migrate/migrate_cloudflare.mjs --dry-run \
     --src-yhih https://<old-yhih>.workers.dev \
     --dst-yhih https://<new-yhih>.workers.dev

   # 2) 실제 동결 → 백업 → 이관 → 행 수 검증 실행
   SRC_MIGRATION_TOKEN=<old_tok> DST_MIGRATION_TOKEN=<new_tok> \
   node tools/migrate/migrate_cloudflare.mjs --execute \
     --src-yhih https://<old-yhih>.workers.dev \
     --dst-yhih https://<new-yhih>.workers.dev
   ```
   *(방문자 이메일 로그 `visitor_logs`까지 이전하려면 `--include-visitor-logs` 플래그 추가.)*
6. **단일 커밋 컷오버**:
   - [`js/config.js`](js/config.js)의 `oauthApiOrigin`, `yhihApiOrigin`, `yhihWsOrigin`만 신규 공용 계정 URL로 수정.
   - `node tools/stamp.mjs --write` 실행 → 테스트 통과 확인 → `develop`에 1커밋 푸시.
7. **마무리 정리**:
   - 구·신 양쪽 `yhih-multiplayer`에서 `MIGRATION_TOKEN` 시크릿 삭제.
   - 구 계정 `dilab-oauth`의 Cron 비활성화(또는 구 Worker 삭제).
   - GitHub Repo Secret `CLOUDFLARE_API_TOKEN`을 신규 공용 계정 토큰으로 갱신.

---

## 6. 장애 복구 런북

| 증상 | 즉시 점검 및 복구 방법 |
| :--- | :--- |
| **웹사이트 화면 깨짐 / JS 오류** | 직전 정상 커밋으로 `git revert <sha>` 후 `develop` 푸시 (GitHub Pages 1~2분 내 복구) |
| **Worker 배포 후 500 오류** | Cloudflare Dashboard → Workers → Deployments에서 이전 버전으로 1클릭 롤백, 또는 이전 커밋에서 `wrangler deploy` |
| **캘린더·게시판 데이터 복원** | 정기 백업된 `d1_data.sql`을 `npx wrangler d1 execute dilab-calendar-db --remote -c workers/dilab-oauth/wrangler.toml --file=...`로 복구 |
| **YHIH 메인 월드 훼손** | 관리자(Org Owner)로 입장 후 `undo_actor` 또는 `restore_snapshot` 실행(최근 3개 초기화 스냅샷 자동 보관) |
| **#admin 저장 충돌** | 다른 도메인 동시 편집은 Git Data API 자동 리베이스(최대 3회)로 병합됨. 동일 `content/<domain>.json` 파일 충돌 안내 시 먼저 **`콘텐츠 백업`**을 저장한 뒤 상단 **`최신 콘텐츠 다시 동기화`**로 최신 JSON을 불러와 다시 저장 *(동기화 시 미저장 편집본·첨부 이미지는 초기화됨)* |
