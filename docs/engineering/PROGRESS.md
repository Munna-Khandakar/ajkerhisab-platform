# Progress

## Phase 0: Discovery and planning ✅ (2026-12-20)

- Inspected both prototypes (moved unchanged to `design/prototypes/{dashboard,marketing}`).
- Wrote the PRD, functional requirements (38 routes, 18 journeys, 31 dialogs), feature matrix,
  database/security/MCP architecture drafts, and a prioritized backlog with open questions.

## Phase 1: Engineering foundation ✅ (2026-12-20, reviewed)

| ID    | Item                                          | Result                                                                                                                                                                |
| ----- | --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1-01 | pnpm 12.30.1 + Turborepo 2.11, Node 26 pinned | `pnpm install` OK; lockfile committed                                                                                                                                 |
| P1-02 | `@ajkerhisab/config`                          | TS 6 presets (base, library, react-library, nextjs, nestjs); ESLint 10 flat configs                                                                                   |
| P1-03 | Astro marketing                               | :3000, static build + sitemap, React island (savings calculator), theme toggle                                                                                        |
| P1-04 | Next.js web                                   | :3001, standalone output, server-side API status, theme toggle, security headers                                                                                      |
| P1-05 | NestJS API                                    | :4000, Zod env validation, `/health/live`, `/health/ready` (DB), OpenAPI `/docs`, helmet, CORS allow-list, JSON logs in production                                    |
| P1-06 | Shared packages                               | i18n, money, calculators, contracts, db, ui compile to `dist` and resolve in all consumers                                                                            |
| P1-07 | Localdev Compose                              | PostgreSQL 18.7 + Mailpit (default); Redis, Adminer (profiles); 127.0.0.1-bound; MinIO deferred (Q-11)                                                                |
| P1-08 | Drizzle                                       | `0000_feature_catalog` migration; migrate with an advisory lock; idempotent reference seed (13 features)                                                              |
| P1-09 | Root commands                                 | All 15 required commands implemented; `dev:setup` idempotent; `dev:reset` asks for confirmation                                                                       |
| P1-10 | Design tokens                                 | Light green glass + charcoal dark from the prototypes → shadcn variables → Tailwind 4                                                                                 |
| P1-11 | Tests                                         | Vitest unit + integration, Playwright e2e (desktop + mobile Chromium)                                                                                                 |
| P1-12 | Dockerfiles                                   | marketing (Nginx, 91 MB), web (309 MB), api (359 MB); non-root; health checks; verified running                                                                       |
| P1-13 | CI                                            | `.github/workflows/ci.yml`: verify, integration (Postgres service, migration drift check), e2e, security audit, Docker builds. **Not yet run on GitHub** (no remote). |
| P1-14 | Dokploy strategy                              | DEPLOYMENT.md; watch paths generated and checked in CI. **Nothing deployed.**                                                                                         |

### Verification (run locally on 2026-12-20, macOS arm64, Node 26.13.0, Docker 29.1)

| Check                                         | Result                                                               |
| --------------------------------------------- | -------------------------------------------------------------------- |
| `pnpm install`                                | ✅                                                                   |
| `pnpm dev:setup --seed` (first run and rerun) | ✅ infra healthy, migrations applied to dev + test DBs, seed loaded  |
| `pnpm build`                                  | ✅ 9/9 tasks                                                         |
| `pnpm lint` / `pnpm typecheck`                | ✅ / ✅                                                              |
| `pnpm format:check`                           | ✅                                                                   |
| `pnpm test`                                   | ✅ 82 unit tests                                                     |
| `pnpm test:integration`                       | ✅ 9 tests against PostgreSQL 18                                     |
| `pnpm test:e2e`                               | ✅ 14 tests (marketing 8, web 6)                                     |
| `pnpm dev`                                    | ✅ :3000, :3001, :4000 respond; web shows API + DB connected         |
| `docker build` × 3 + run                      | ✅ healthy, non-root, migrate CLI works, graceful stop               |
| `pnpm audit --prod --audit-level high`        | ✅ (3 moderate: `css-what` via Astro's build-time svgo; not shipped) |

### Known issues and follow-ups

- The web container exits with code 143 on SIGTERM (Next.js standalone default). In-flight requests drain per Next.js docs. Revisit with the shutdown drain settings in Phase 7.
- Web fonts are not self-hosted yet (system fallbacks).
- The API image (359 MB) can be slimmed (Phase 7).
- `drizzle-kit` pulls deprecated `@esbuild-kit/*` (dev-only).

## Phase 2: Platform foundation ✅ (2026-12-20, reviewed)

| ID    | Item                           | Result                                                                                                                                                                                                                  |
| ----- | ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P2-01 | Auth ADR                       | Better Auth chosen by the product owner. [ADR-0008](../adr/0008-better-auth-and-bff.md) supersedes 0006: Better Auth inside NestJS, DB sessions, same-origin BFF proxy in Next.js                                       |
| P2-02 | Identity schema                | `users`, `sessions`, `accounts`, `verifications` (UUIDs), migration `0001`                                                                                                                                              |
| P2-03 | Google sign-in                 | Implemented; enabled only when credentials are set. **Not verified end to end** (no OAuth client yet)                                                                                                                   |
| P2-04 | Email sign-in                  | Magic link (single use, 10 min, hashed, rate-limited), bilingual email via SMTP, Mailpit locally                                                                                                                        |
| P2-05 | Sessions                       | `/v1/me/sessions` list (no tokens/IPs), revoke one, revoke others, sign-out. Better Auth's token-exposing endpoints disabled                                                                                            |
| P2-06 | Workspaces, roles, permissions | Personal workspace (one per user, race-safe), owner/admin/member/viewer → permissions in code, `WorkspaceGuard` (404 for non-members), cross-workspace tests on every route                                             |
| P2-07 | Feature availability           | Effective-status rule (pure, tested), `FeatureGuard` + `@RequireFeature`, Explore Features (enable `available`, Notify me for Coming Soon)                                                                              |
| P2-08 | Onboarding                     | 3 steps (you, goals, review), Bangla by default, idempotent and atomic. The accounts/opening-balances step waits for the ledger (P3-15)                                                                                 |
| P2-09 | App shell                      | Prototype navigation (4 groups, nested branches), breadcrumbs, ⌘K search (en + bn labels), language and theme switches, collapsible sidebar, mobile drawer, skip link. Unbuilt pages show an honest "being built" state |
| P2-10 | Themes                         | Light / dark / follow device, saved to the profile, applied before paint                                                                                                                                                |
| P2-11 | Audit                          | Append-only `audit_events` (DB trigger), redaction, activity page with cursor paging                                                                                                                                    |
| P2-12 | RLS ADR                        | [ADR-0009](../adr/0009-row-level-security.md) **proposed**: app-layer isolation for V1 with leakage tests; needs your confirmation                                                                                      |
| P2-13 | Settings                       | Profile, preferences, sessions, sign-in methods, data export, account deletion (fresh session + typed email)                                                                                                            |
| P2-14 | Security baseline              | Origin-based CSRF on all cookie writes, CORS allow-list, request ids, uniform errors, rate limits (Better Auth + `/v1` throttler), COOP + HSTS on web. **CSP pending** (Phase 7)                                        |
| —     | Reference data                 | Fixed a Phase 1 gap: migrations now upsert the feature catalog, so production never starts with an empty catalog                                                                                                        |
| —     | Local setup                    | `dev:setup` appends new env keys to existing files (values untouched) and generates `BETTER_AUTH_SECRET`                                                                                                                |

### Verification (run locally on 2026-12-20, macOS arm64, Node 26.13.0, Docker)

| Check                                      | Result                                                                                                                                           |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `pnpm format:check` / `lint` / `typecheck` | ✅ / ✅ 15 tasks / ✅ 15 tasks                                                                                                                   |
| `pnpm test`                                | ✅ 114 unit tests                                                                                                                                |
| `pnpm build`                               | ✅ 9/9                                                                                                                                           |
| `pnpm test:integration`                    | ✅ 33 (API 28 with Better Auth + PostgreSQL + Mailpit; db 5)                                                                                     |
| `pnpm test:e2e`                            | ✅ web 17 passed + 1 skipped (desktop-only), marketing 8; web suite repeated ×3: 51/51                                                           |
| Docker `api` and `web` images              | ✅ build; API image migrates, serves health in production mode (OpenAPI off), runs as `node`; web sends HSTS/COOP and redirects signed-out users |
| `pnpm audit --prod --audit-level high`     | ✅ (4 moderate: `css-what` via Astro build tooling; `esbuild` dev-server issue via Better Auth → drizzle-kit peer, not used at runtime)          |

### Known issues and follow-ups

- **Google sign-in** needs an OAuth client per environment before it can be verified (Q: who creates it).
- **Production email provider** (Q-12) is needed before staging: sign-in depends on email.
- **CSP** (nonce-based) for the web app is pending (Phase 7).
- Better Auth's rate limiter is in memory: run one API replica until it moves to DB/Redis.
- The API image grew to 380 MB (Better Auth pulls `drizzle-kit` as a peer); slim in Phase 7.
- Full Bangla copy review by a native speaker is still needed (P5-01).
- Phase 1 follow-ups still open: web container exit code 143 on SIGTERM; self-hosted fonts.

## Phase 3: Personal Finance core 🚧 (started 2026-12-20)

Decisions recorded before any ledger code: ledger design approved (DATABASE.md §4), RLS
deferred ([ADR-0009](../adr/0009-row-level-security.md) accepted), edits shown as the latest
version with history in details, splits up to 10 lines.

| ID    | Item                          | Result                                                                                                                                                                                                                                                                                                                                |
| ----- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P3-01 | Ledger design sign-off        | ✅ Approved by the product owner                                                                                                                                                                                                                                                                                                      |
| P3-02 | Ledger schema and triggers    | ✅ Migrations 0003 (accounts, groups, entries, lines, idempotency keys; tenant-scoped composite FKs) and 0004 (deferred balance + single-currency check at commit; immutable lines and entries; no appending lines; no TRUNCATE; erasure only on account deletion)                                                                    |
| P3-03 | `LedgerService` + idempotency | ✅ post / reverse / correct (reverse + linked replacement) / balances / Opening Balance Equity; `IdempotencyService` (same key → replay, different body → 422, concurrent duplicates → one write). No REST endpoints yet: domain modules call it                                                                                      |
| P3-04 | Accounts                      | ✅ API (create with idempotent opening balance against equity, list with KPIs, detail, edit, archive/restore, history with running balance) and groups (defaults created in the user's language, CRUD, assign); web Accounts, account detail and Groups pages; dashboard accounts panel; data export now includes the complete ledger |
| P3-15 | Onboarding accounts step      | ✅ Four-step onboarding: chosen accounts and opening balances are created in the same transaction as the workspace                                                                                                                                                                                                                    |
| P3-05 | Categories, payees, tags      | Next                                                                                                                                                                                                                                                                                                                                  |

**Fixed in increment 1:** the API integration tests had been running against the
_development_ database (`apps/api/.env` had no `TEST_DATABASE_URL`). They now require a
database whose name ends in `_test` and apply migrations themselves.

### Verification (2026-12-20, after P3-04 and P3-15)

| Check                                 | Result                                                                            |
| ------------------------------------- | --------------------------------------------------------------------------------- |
| `format:check` / `lint` / `typecheck` | ✅ / ✅ 15 tasks / ✅ 15 tasks                                                    |
| `pnpm test`                           | ✅ 133 unit tests                                                                 |
| `pnpm build`                          | ✅ 9/9                                                                            |
| `pnpm test:integration`               | ✅ 74 (db 17, API 57), on `ajkerhisab_test`                                       |
| `pnpm test:e2e`                       | ✅ web 21 (+1 desktop-only skip) incl. accounts journey in en and bn; marketing 8 |
