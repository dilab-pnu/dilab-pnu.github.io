# AGENTS.md — Maintainer & Coding-Agent Contract

This repository serves the official website and internal web apps of **DI Lab @ PNU** (`https://dilab-pnu.github.io/`) directly from GitHub Pages (zero build step) backed by two Cloudflare Workers under `workers/`.

Follow the invariants below strictly before editing code, config, or workflows.

---

## Non-Negotiable Invariants

1. **Zero-build static serving**: Do not introduce Vite, Webpack, or build steps that require `npm run build` on content updates. `#admin` edits pure JSON files under `content/*.json` directly from the browser via the GitHub Git Data API (single atomic commit).
2. **Do NOT enable PR-required branch protection on `develop`**: `#admin` commits directly to `develop` (`window.DILAB_CONFIG.publishBranch`). Requiring PRs on `develop` immediately breaks web editing of papers, members, and news.
3. **Keep `sw.js` at repo root with NO `fetch` handler**: `sw.js` exists solely for Web Push (`push` / `notificationclick`). Intercepting `fetch()` risks trapping GitHub Pages users on stale caches. Enforced by `tools/tests/identity_gate.test.mjs`.
4. **NEVER move `your-home-is-here/`**: `your-home-is-here/manifest.webmanifest` uses `start_url: "./"`. Moving this directory breaks every installed mobile PWA with 404 (GitHub Pages cannot emit HTTP redirects). Enforced by `tools/tests/identity_gate.test.mjs`.
5. **Centralize all service origins in `js/config.js`**:
   - Never hardcode Cloudflare Worker / Pages URLs outside `js/config.js`.
   - Never re-add editable `oauthRelayUrl` settings to `content/*.json` or `#admin` UI (prevents OAuth token exfiltration).
   - Never hardcode personal GitHub usernames (e.g., `polar2251`) for admin/owner privileges. Use `workers/shared/auth.js` (`resolveRole`) + GitHub Org roles (`isOwner` / `isMaintainer` / `isMember`). Enforced by `tools/tests/identity_gate.test.mjs`.
6. **Never combine Cloudflare account migration with PNU custom domain cutover**: Changing site origin (`dilab-pnu.github.io` -> `dilab.pusan.ac.kr`) resets `localStorage`, 180-day sessions, push subscriptions, and PWAs. Complete and verify one migration before starting the other.
7. **Never commit from CI**: `.github/workflows/ci.yml` is strictly read-only (`contents: read`). Auto-committing from CI causes SHA conflicts with `#admin`.

---

## Repository Map

| Path | Responsibility |
| :--- | :--- |
| `js/config.js` | Single frozen runtime config (`window.DILAB_CONFIG`: org, repo, `publishBranch`, Worker origins) |
| `content/*.json` + `js/content-loader.js` | 2-Tier pure JSON content (`site`, `people`, `publications`, `news`, `research` Core + `photos`, `software`, `games` Lazy; `content/people.json` is single roster SSOT; excluded from `stamp.mjs` hash inputs) |
| `css/{tokens,site,hub,admin,playground}.css` | 5 cascade-exact route-scoped stylesheets (`tokens` + `site` eager in `index.html`; `hub`/`admin`/`playground` lazy-loaded on demand in `js/app.js`; zero `@import`) |
| `js/app.js` | Main public site router, lazy CSS/content loader, i18n, shared `window.DILabAuth` / `window.DILabUtil`, `ASSET_VER` |
| `js/admin.js`, `js/calendar.js`, `js/board.js` | Lab Members Hub & Web Admin Studio (`#admin` uses Git Data API atomic commits + Games ON/OFF tab + `POST /api/roster-refresh` trigger) |
| `js/playground3d.js`, `js/race.js`, `your-home-is-here/` | 3D MetaLab, 311 Grand Prix, and Your Home Is Here (128x128 Building 311 digital twin) |
| `workers/shared/auth.js`, `workers/shared/roster.js` | Pure-ESM GitHub Org role resolver (`resolveRole`, `parseAdminLogins`, `constantTimeEqual`) and `content/people.json` roster projection / booth-auth helpers — zero `cloudflare:*` imports so Node tests import them directly |
| `workers/dilab-oauth/` | OAuth relay, D1 calendar/board/likes/race/visits, Web Push + 2 crons, complete 10-table `schema.sql`, `wrangler.toml` |
| `workers/yhih-multiplayer/` | `WorldRoom` Durable Object (SQLite) multiplayer server + dynamic `people.json` roster cache (`POST /api/roster-refresh`) + `MIGRATION_TOKEN`-gated `freeze`/`export`/`import`, `wrangler.toml` |
| `tools/stamp.mjs` | Zero-dependency deterministic LF-normalized cache stamp tool (`--write` / `--check` / `--print`) |
| `tools/migrate/migrate_cloudflare.mjs` | Zero-dependency D1/DO account migration orchestrator (`--dry-run` / `--execute`) |
| `tools/tests/` | `admin_commit.test.mjs`, `content_schema.test.mjs`, `audit_smoke.test.mjs` (regression & SQLite behavioral suite), and `identity_gate.test.mjs` (hardcode & invariant gates) |

---

## Auth & Role Rules

- **Strict separation**:
  - `isOwner` = GitHub Org `admin` OR repo `permissions.admin` OR exact lowercase match in `env.ADMIN_LOGINS` (never `normKey` stripping hyphens/underscores).
  - `isMaintainer` = `isOwner` OR `website-editors` team `maintainer` OR repo `permissions.maintain`.
  - `isMember` = active `dilab-pnu` Org member OR `isMaintainer` OR repo `permissions.push`.
- **YHIH `isAdmin` MUST map strictly to `isOwner` only** (protects visitor email logs, world reset, undo, and unlink).
- **Transient GitHub failures (5xx/429/rate-limit/network)** MUST fail closed with `503` (never silently downgrade roles or trigger 401/403 client logout).
- **180-day `lab_sessions` (`dls_`)** downgrade `isMaintainer`/`isOwner` to `false` once `role_checked_at` exceeds 7 days, while keeping `isMember` valid.

---

## Required Verification Before Merging

Run all three commands locally (Node `>= 22.13` required for `node:sqlite`):

```bash
# 1. If any code/CSS/HTML changed, refresh the deterministic cache stamp
node tools/stamp.mjs --write

# 2. Verify stamp consistency
node tools/stamp.mjs --check

# 3. Run the full test suite (shared auth/roster + atomic commit + regressions + identity/invariant gates)
node --test workers/shared/*.test.mjs tools/tests/*.test.mjs
```

For architectural rationale and the Phase 2/3 modularization roadmap, see [`docs/DECISIONS.md`](docs/DECISIONS.md) and [`HANDOVER.md`](HANDOVER.md).
