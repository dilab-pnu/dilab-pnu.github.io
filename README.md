# <img src="assets/logos/logo_w4_bauhaus_di.svg" width="32" height="32" align="top" alt="DI Lab"> Data Intelligence Lab (Kang Research Group @ PNU)

Official website of **Data Intelligence Lab**, Department of Nanoenergy Engineering, Pusan National University.

- **Live Website:** https://dilab-pnu.github.io/
- **Lab Members Hub — Calendar & Suggestion Board (DI Lab Members Only):** https://dilab-pnu.github.io/#calendar · https://dilab-pnu.github.io/#board
- **Web Admin Studio (Authorized Editors):** https://dilab-pnu.github.io/#admin

## Editing Content, Calendar & Managing Permissions

1. **1-Click GitHub OAuth & Organization Approval (`#admin`):**
   - Lab members sign in with 1-click GitHub OAuth via the `dilab-pnu` GitHub Organization.
   - New org members click **`편집 승인 요청하기`**, and the Maintainer approves them in 1 click under **`#admin` → `조직원 편집 승인`** (`website-editors` team).
2. **Updating Papers, News, Members, Photos, Software, Games, or Site Info:**
   - Approved editors modify structured entries in `content/*.json` (`site`, `people`, `publications`, `news`, `research`, `photos`, `software`, `games`) directly through `#admin` and click **`사이트에 저장·배포`** to publish changed domains and uploaded images in a single atomic Git Data API commit (`people` updates also refresh the YHIH roster immediately via `POST /api/roster-refresh`).
3. **Lab-Members-Only Calendar (`#calendar`):**
   - Accessible exclusively to verified `dilab-pnu` Organization members (lab meetings, conferences, lectures, deadlines) via `js/calendar.js`.
4. **Lab-Members-Only Real-Name Suggestion Board (`#board`):**
   - Accessible exclusively to verified `dilab-pnu` Organization members (`js/board.js`), backed by shared Cloudflare D1 (`board_posts`, `board_comments`) with enforced real-name (`name` + `@login`) authorship.

## Asset Generators, Workers & Handover Documentation

- **Operations & Handover Manual:** [`HANDOVER.md`](HANDOVER.md) covers account ownership, secret rotation, Cloudflare lab-account migration, and incident recovery.
- **Maintainer & AI Agent Contract:** [`AGENTS.md`](AGENTS.md) documents non-negotiable operational invariants (`sw.js`, `your-home-is-here/`, `js/config.js`, `develop` branch rules) and [`docs/DECISIONS.md`](docs/DECISIONS.md) records architecture decisions.
- **Cloudflare Workers & CI:** Modular ESM Worker IaC lives under `workers/dilab-oauth/` (including full D1 `schema.sql`), `workers/yhih-multiplayer/`, and shared pure-ESM modules in `workers/shared/` (`auth.js`, `roster.js`, `world-layout.js`). Frontend & 3D game modules live under `src/site/`, `src/admin/`, `src/games/{metalab,race}/`, and `your-home-is-here/src/` (zero-build Native ESM with auto-stamped dual `importmap`s). Run `node tools/stamp.mjs --check` and `node --test workers/shared/*.test.mjs tools/tests/*.test.mjs` before merging.
- **3D MetaLab Object Library:** [`your-home-is-here/js/engine/yhih_lab_objects.js`](your-home-is-here/js/engine/yhih_lab_objects.js) consolidates the 3D lab room architecture, sliding atrium doors, HPC cluster racks, Research Zone rigs, and Alumni Hall of Fame builders (shared with `src/games/metalab/` and `your-home-is-here/js/props.js`).
- **Figure, Portrait & Icon Scripts:** [`tools/README.md`](tools/README.md) indexes all Blender Cycles renders, Matplotlib composite scripts, portrait/3D face UV bakers, photo gallery sync scripts, and PWA icon generators.
