# Progress

## ChatGPT scan resource (2026-12-25)

- Reproduced the missing-resource 401 locally. Added the [ChatGPT authorization default](../adr/0012-chatgpt-cimd.md#default-resource-for-chatgpt) and tested MCP access before and after refresh, expiry and rejection of foreign targets. Production reconnect and scan pending.

## MCP scan diagnostics (2026-12-25)

- Added sanitized token exchange and MCP rejection details to [McpDiagnostics](CHATGPT-PLUGIN-SUBMISSION.md#diagnosing-a-portal-connection-failure). Locally verified expiry and refresh for both ChatGPT authentication methods. The hosted scan failure still needs production logs.

## ChatGPT client authentication (2026-12-25)

- Reproduced the portal authentication mismatch with a local test client. Added request-specific PKCE and signed exchange support under [ADR-0012](../adr/0012-chatgpt-cimd.md). Existing diagnostics stay enabled pending hosted validation. No migration or new environment variable.
- Local verification passed lint, type checking, formatting, build, plugin packaging, 503 unit tests, 314 integration tests and 206 browser tests (four skipped). An unrelated tax isolation test timed out during the first run and passed on the full rerun.

## OAuth and MCP diagnostics (2026-12-25)

- Added API response timing and sanitized outcomes for authorization, token exchange and MCP. See the [connection troubleshooting guide](CHATGPT-PLUGIN-SUBMISSION.md#diagnosing-a-portal-connection-failure). Production logs confirmed a missing client assertion during the token exchange.

## OpenAI domain verification (2026-12-25)

- Added a public API route for the OpenAI challenge. It serves a configured plain-text proof without caching. Missing or empty configuration returns 404. The owner confirmed domain verification.

## Marketing policies (2026-12-24)

- Finalized owner-approved English and Bangla privacy and terms pages with the December 24, 2026 effective date. Production builds allow indexing. Live publication and plugin URL verification remain pending.

## Automatic reviewer setup (2026-12-24)

- API startup supports opt-in reviewer creation and atomic seeding. An owner-approved runtime password change rotates only the marked reviewer credential and revokes its sessions and grants. Matching restarts preserve access. Production setup and login verification are pending.

## Restricted reviewer login and seed (2026-12-24)

- Owner approved password sign-in only for **demo@ajkerhisab.com**, using Better Auth behind
  `REVIEWER_LOGIN_ENABLED=false` by default. Added the API capability flag and localized web
  form with OAuth resume, loading/error states and same-origin proxy calls. Other identities
  are refused server-side; password sign-up/reset/change stays closed, and login JSON omits
  the session token. Native rate limit: five password attempts per five minutes per client.
- Added a separate guarded provisioning CLI with a securely supplied password, synthetic
  personal workspace, two accounts, four posted transactions, a budget, one savings goal,
  three bills, and AI Connect enabled. Financial writes use normal domain services,
  bigint poisha, idempotency keys, balanced journal entries and transactional audits.
- Provisioning is atomic and serialized; retries preserve history, and an existing unrelated
  identity is refused. Explicit password rotation revokes sessions and AI grants while
  preserving financial records. Local/CI remote databases are refused; production execution
  requires a deliberate invocation inside the deployed container. No migration/dependency
  changes. [ADR-0011](../adr/0011-reviewer-account.md), [operator runbook](REVIEWER-ACCOUNT.md).
- Verification: lint, typecheck, 491 unit tests and build passed; full integration passed
  307 tests (API 281, database 26). Authenticated-app browser suite passed 99 with one
  existing skip, including reviewer password and Bangla/dark/narrow layout checks on desktop
  and mobile. The public-site browser suite passed 107 with three existing skips: 206 total
  browser checks passed with four skips. An existing payee test assumed
  database row order; its audit query now orders by event time/id.
- No deployment or production provisioning performed. Owner now reports publisher identity verification is complete;
  policies, a real ChatGPT demo and submission portal checks remain separate work.

## ChatGPT plugin submission preparation (2026-12-24)

- Added a portable package for the existing production MCP endpoint: OAuth/CIMD configuration,
  listing draft, five positive and three negative review cases, release notes and existing
  branding. The owner supplied publisher **Munna Khondoker**, public support
  **munnashisad@gmail.com** and all-country availability; these are saved in the manifest.
  Owner now reports OpenAI identity verification is complete (2026-12-24); portal status has not been independently inspected. Missing published policy/support URLs and
  recording facts stay absent.
- Reviewed source behavior for account deletion, CSV-preview cleanup, auth/AI expiry and audit logging in the submission guide. Validity windows and runbook suggestions are explicitly distinguished from verified production retention settings.
- Owner confirmed the application and its database run on the same Contabo VPS. The
  datacenter country, backup destinations and retention periods remain unconfirmed; no
  processing location or retention commitment has been invented for the privacy policy.
- Prepared bilingual support pages, added footer links, and added the confirmed operator and
  contact to the legal drafts. Provider/retention and policy approval gaps remain; no draft
  label was removed. The support pages need an approved deployment and live verification
  before the package can advertise a support URL.
- Added an allowlisted ZIP builder and [submission preparation guide](CHATGPT-PLUGIN-SUBMISSION.md)
  with sample-data setup, a real-demo walkthrough, reviewer-access requirements and portal steps.
- Clarified MCP instructions and the recording tool description: bookkeeping records never
  move funds or execute payments. No financial logic, scopes or authentication behavior changed.
- Publication remains incomplete: live privacy/terms are review drafts; reviewer access,
  ChatGPT review runs and recording, publisher verification and portal setup remain pending.
  No deployment, cloud plugin creation, submission or publication performed in this increment.
- Verification: lint/typecheck/test/build passed (unchanged packages reused from Turbo cache;
  487 unit tests). Draft ZIP inventory and contents checked; submission mode refuses missing
  metadata. `plugin.json` passed the public schema; the public MCP schema rejects OpenAI's
  documented auth extension, so transport and extension checks are recorded separately in
  the guide. The support pages passed eight locale/theme/viewport checks; 20 targeted marketing
  browser checks passed across five browser projects after updating sitemap expectations for
  the two new support URLs. Live ChatGPT cases and portal validation remain unverified.
  Integration suites were not rerun: no persistence, auth or ledger behavior changed.

## Marketing completion increment (2026-12-21)

- Added locally generated Bangla/English 1200 × 630 sharing images and complete Open Graph /
  Twitter metadata. Canonical and language alternates now support localized document paths;
  generated robots.txt follows the configured site host. Draft legal pages stay out of sitemap.
- Added bilingual Privacy and Terms review drafts with footer links, explicit not-effective
  labels and noindex metadata. Business identity/contact, providers, retention and owner
  approval remain pending; no operational policy was invented.
- Added keyboard-accessible tabs for public savings, fixed-rate loan EMI and manual ordinary
  income-tax estimates. All accept Bangla/English digits, validate normalized shared contracts,
  clear stale results, avoid native form submission before hydration and keep inputs in memory.
  Printing/PDF and explicit local JSON download create user-requested copies only.
- Added pure bigint loan amortization with an adjusted final payment and reconciled schedule
  totals. Added versioned Finance Act 2026 tax rules after visual inspection of the official
  gazette, with supported-year/category validation, minimums, band breakdown and user-verified
  rebate/surcharge/paid credits. Full gross-income tax preparation remains outside this subset.
- Expanded marketing Playwright coverage to desktop Chromium/Firefox/WebKit and mobile
  Chromium/WebKit; CI installs all three engines. Updated deployment watch paths for the
  shared contracts dependency. Fixed light-theme AI caption contrast and explicit result text
  colours, and refined checkbox sizing for the new tax form.

### Verification

Repository lint and typecheck: 15 tasks each passed. Unit coverage: 210 tests, including 45
shared calculator tests, 29 contracts tests and 36 marketing tests. Repository build: 9 tasks
passed. Full marketing browser suite: 107 passed, 3 desktop skips of the mobile-menu check.
Final targeted browser/accessibility checks are recorded in [the launch review](MARKETING-LAUNCH.md).

Local cold mobile Chromium measurements (390px, 4× CPU slowdown, 150ms latency, 4Mbps,
reduced motion): Bangla LCP 1.38s, English LCP 0.96s; CLS 0 for both. These are local samples,
not production field metrics. No DB/authenticated endpoint changes; integration suites were
not rerun. Nothing deployed. Legal publication and deployment approval remain separate.

See [MARKETING-LAUNCH.md](MARKETING-LAUNCH.md) for calculation assumptions, official tax
sources, legal decisions and reproducible verification commands.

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
| P2-12 | RLS ADR                        | [ADR-0009](../adr/0009-row-level-security.md) **accepted** (2026-12-20): app-layer isolation for V1 with leakage tests                                                                                                  |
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

## Phase 3: Personal Finance core ✅ (2026-12-20 – 2026-12-21, reviewed 2026-12-23)

Decisions recorded before any ledger code: ledger design approved (DATABASE.md §4), RLS
deferred ([ADR-0009](../adr/0009-row-level-security.md) accepted), edits shown as the latest
version with history in details, splits up to 10 lines.

| ID    | Item                          | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ----- | ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P3-01 | Ledger design sign-off        | ✅ Approved by the product owner                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| P3-02 | Ledger schema and triggers    | ✅ Migrations 0003 (accounts, groups, entries, lines, idempotency keys; tenant-scoped composite FKs) and 0004 (deferred balance + single-currency check at commit; immutable lines and entries; no appending lines; no TRUNCATE; erasure only on account deletion)                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| P3-03 | `LedgerService` + idempotency | ✅ post / reverse / correct (reverse + linked replacement) / balances / Opening Balance Equity; `IdempotencyService` (same key → replay, different body → 422, concurrent duplicates → one write). No REST endpoints yet: domain modules call it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| P3-04 | Accounts                      | ✅ API (create with idempotent opening balance against equity, list with KPIs, detail, edit, archive/restore, history with running balance) and groups (defaults created in the user's language, CRUD, assign); web Accounts, account detail and Groups pages; dashboard accounts panel; data export now includes the complete ledger                                                                                                                                                                                                                                                                                                                                                                                                  |
| P3-15 | Onboarding accounts step      | ✅ Four-step onboarding: chosen accounts and opening balances are created in the same transaction as the workspace                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| P3-05 | Categories, payees, tags      | ✅ Migrations 0006 (tables) and 0007 (category integrity trigger). Each category owns an income/expense ledger account, archived with it so archived categories refuse new postings. Kind fixed at creation; one level of subcategories; archiving a main category archives its subcategories. 17 default categories and 5 default tags seeded once in the user's language (onboarding, or first use for older workspaces). API + web Categories, Payees and Tags pages; data export includes them                                                                                                                                                                                                                                     |
| P3-06 | Income and expense            | ✅ Migration 0008 (`journal_entries.payee_id`, `entry_tags`). Create, list (by month and kind, keyset paging), details with version history, edit. Changing type, amount, date, account or category = reversal + linked replacement (shown as Edited); description, note, payee and tags change in place. Dates today or earlier (Asia/Dhaka). Edits may keep archived references already in use, never switch to new archived ones. Global Add transaction dialog; dashboard checklist step is live                                                                                                                                                                                                                                   |
| P3-07 | Transfers and card payments   | ✅ Same `/transactions` resource (kinds `transfer`, `card_payment`), no migration. Transfer: two different asset accounts (cash, bank, wallets, savings, other assets). Card payment: asset account → credit card, at most what the card owes (card row locked; an edited payment's own amount still counts). No category or payee; never income or expense; fees are separate expenses. Edits stay within income ↔ expense or transfer ↔ card payment. Web: kind toggle with From/To accounts, Transfers and Account transfers pages, Transfer button on Accounts                                                                                                                                                                     |
| P3-08 | Splits                        | ✅ No migration: a split expense is one entry with one debit per expense category (2–10, each category once) and a single account credit; the lines must add up exactly to the total (checked in the contract, the service and the form). Expenses only. `splits` on create/edit replaces `categoryId`; editing the breakdown is a correction; a new amount needs a new breakdown. Web: Split expense button, breakdown editor with a live "left to assign" check, split lines in details and history                                                                                                                                                                                                                                  |
| P3-09 | Refunds and reversals         | ✅ No migration. `POST /transactions/:id/refunds` (unsplit expenses; into the expense's account and category; total ≤ the expense, locked against concurrent refunds; dated on or after the expense) and `POST /transactions/:id/reverse` (mirror entry on the original date). Reversed transactions stay listed with `status: reversed`. Decisions (2026-12-21): refund to the original account; an expense with refunds can't change its amount, date, account or category, or be reversed, until its refunds are reversed; refunds allow text edits only; reversed rows struck through with a badge. Web: Record refund and Reverse (with confirmation) in details, refunds listed with expenses, locked edit form, activity labels |
| P3-10 | Search, filters, paging       | ✅ No migration. `GET /transactions` adds `q` (case-insensitive text in description, note, payee, category or its main category, account names; LIKE wildcards escaped), `from`/`to` (inclusive range, not with `month`), `accountId` (either side of a movement), `categoryId` (a main category includes its subcategories; splits match on any line), `payeeId`, `tagId`; filters combine and keep keyset paging. Web: search box (sent after typing pauses or on Enter), account/category/payee/tag pickers (archived items included; category and payee hidden on transfer lists), Custom range next to the month picker, "No transactions match" state with Clear filters                                                         |
| P3-11 | Financial summaries           | ✅ No migration. `GET /summary?month=` sums journal lines: income, expenses (net of refunds), net cash flow (change in liquid accounts, opening balances excluded, as in the prototype) and balances as of the month's end (or today). Reconciliation test: a hand-checked July/August with every transaction kind, a correction, a reversal, a date move across months and a next-month refund, matched against the transaction list, the accounts summary and the raw journal. Web: dashboard KPI row (liquid balance, income, expenses, net cash flow) with a month picker; guided empty state when there are no accounts. Shared `MonthNav` and `KpiGrid` components                                                               |
| P3-12 | CSV export                    | ✅ No migration. `GET /transactions/export` with the list's filters (shared `filtersFor`): names instead of ids, split breakdown, payee, tags, note, source, status, ids and refund links; English headers; UTF-8 BOM for Excel; formula injection neutralized (leading `'`); capped at 20,000 rows (measured: a full 20,000-row export takes about 1.7 s, 3.1 MB); audited by row count only. Web: Export CSV button on the transaction lists, downloading exactly the filtered view, with an inline message if the export is refused                                                                                                                                                                                                 |
| P3-13 | CSV import                    | ✅ Migration `0009_csv_imports` (adds `import_batches`, `import_rows`). `POST /imports` previews a `text/csv` body (1 MiB, 1,000 rows): per-row errors, duplicates of posted transactions and of earlier rows (date + type + amount + normalized description), file-hash notice. `POST /imports/:id/commit` re-checks rows and posts ready rows plus kept duplicates atomically (`source: import`, idempotent, audited by counts). Amounts use the shared `@ajkerhisab/money` parser (new API dependency; ADR-0003 and Dokploy watch paths updated). Measured: 1,000 rows preview in 0.1 s, commit in 3.3 s. Web: Import CSV dialog (account, file, template), review with filters and "Import anyway" for duplicates                  |
| P3-16 | Dev seed scenarios            | ✅ No migration. `pnpm db:seed` adds `new.user@example.test` (onboarded in Bangla, no accounts) and `salaried@example.test` (6 accounts, ~170 transactions over six months up to today: salary, rent, bills, transfers, card payments paid from the bank, a split, a refund, a reversal, tags, payees). Seeded through the API's services (`apps/api/src/cli/seed.ts`, `src/dev/scenarios.ts`), deterministic, skips existing users, refuses production and non-local databases. The placeholder scenario list in `@ajkerhisab/db` is removed                                                                                                                                                                                          |
| P3-14 | Account reconcile             | ✅ Migration `0010_account_reconciliations` (adds the table). `POST /accounts/:id/reconciliations/compare` compares a statement (date ≤ today, balance in the account's sign, may be negative) with the journal balance at the end of that date; `POST /accounts/:id/reconciliations` (Idempotency-Key) records a checkpoint only when it matches (409 `balance_mismatch`), audited with the date only; `GET` lists checkpoints with `stillMatches` recomputed on read. Never posts to the ledger. Web: Reconcile on account cards and the detail page (viewers can compare), difference with guidance, "Mark as reconciled", last reconciled date and a checkpoints table                                                             |

**Fixed in increment 1:** the API integration tests had been running against the
_development_ database (`apps/api/.env` had no `TEST_DATABASE_URL`). They now require a
database whose name ends in `_test` and apply migrations themselves.

### Review (2026-12-23)

Three parallel reviews (financial integrity; security and tenant isolation; requirements, done
criteria and docs), each finding checked against the code. Nothing critical: no floating-point
money, no unbalanced or mixed-currency path, no in-place change to posted amounts, no
cross-workspace access. Fixes are on the `mcp-integration` branch with Phase 6 (decided by the
product owner).

| Finding                                                                                                                                                                  | Severity  | Fix                                                                                                                                                                                                                                                                                              |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A failed query logged its SQL and parameters (descriptions, notes, amounts, search text); a forged cursor (month 13, an id of dashes) triggered it on demand as a 500    | Important | Unexpected errors log only the error class, PostgreSQL code, constraint, table, column and stack frames (`common/safe-error.ts`), in the error filter, audit, MCP gate and consent logs; cursors need a real calendar date and a UUID, else 400                                                  |
| Editing only the description, note, payee or tags of a card payment failed with `exceeds_card_balance` (the payment was checked against what the card owes after itself) | Important | Descriptive edits skip the owed check; financial edits are still checked                                                                                                                                                                                                                         |
| Abandoned import previews (with the file's cells) were deleted only when the same workspace uploaded again, and could pile up                                            | Minor     | Hourly sweep across workspaces; at most 5 open previews per workspace                                                                                                                                                                                                                            |
| Leakage and role tests missing for some cases (no exploit: guards and composite keys already block them)                                                                 | Minor     | Added: outsider creating an account group, B's lists exclude A's accounts and groups, A's tags on B's edits and refunds, viewer edits of groups, payees and tags, Personal Finance kill switch over every Phase 3 REST route                                                                     |
| Groups page hid a failed move; a hard-coded colour; `aria-labelledby` on plain `div`s                                                                                    | Minor     | Error shown on the row; `DEFAULT_CATEGORY_COLOR`; cards labelled as regions                                                                                                                                                                                                                      |
| _Other liability_ accounts could only change through income or expense (loan principal counted as income or spending)                                                    | Important | No longer offered: refused at create with a pointer to Debt & lending (form, API); existing accounts keep working                                                                                                                                                                                |
| Docs drift                                                                                                                                                               | Minor     | PENDING verification rows, TESTING.md counts and suites, DATABASE.md §4.2 `journal_entries`, ADR-0009 status, FR-TX-006 (descriptive edits in place), FR-TX-009 (import audited per batch), FR-ORG-002/003 (no delete), FR-ACC-004 matrix note, built routes, matrix date, a malformed table row |

Also fixed: the P6-07 tampered-signature test changed the last base64url character, which
carries only 2 bits, so about 1 run in 256 the signature was unchanged and the test failed.

### Known issues and follow-ups (Phase 3)

- ~~An _Other liability_ account could only change through income or expense~~: resolved
  2026-12-23 (product owner chose to stop offering the type). New ones are refused with a
  pointer to Debt & lending; existing ones still list, edit and archive. The database value
  stays (backward-compatible).
- Archiving an account or category at the moment a transaction posts to it can let that
  posting through (no row lock in the archived check); the ledger stays balanced.
- The card-payment limit uses today's card balance, whatever the payment's date; a card can
  end up in credit after a purchase is refunded or reversed.
- A few rules are enforced by the app, not the database: refunds total at most the original,
  a reversal mirrors the original, `reversed` status needs a reversal entry.
- Earlier values of descriptive fields (description, note, payee, tags) are not kept.
- Group reordering exists in the API (`sortOrder`) but not in the UI.
- One unexplained failure of the organize payees test in a full integration run on
  2026-12-23; not reproduced in two more full runs and three runs of the file.

### Verification (2026-12-23, Phase 3 review fixes)

| Check                                 | Result                                                                                                                                                                    |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `format:check` / `lint` / `typecheck` | ✅ / ✅ 15 tasks / ✅ 15 tasks                                                                                                                                            |
| `pnpm test`                           | ✅ 464 unit tests (API 174, 10 new: safe error logging, error filter, cursors)                                                                                            |
| `pnpm test:integration`               | ✅ 295 (db 26, API 269; 4 new, 6 extended, including Other liability refused while existing ones keep working). One earlier full run had 1 unexplained failure, see above |
| `pnpm build`                          | ✅ 9/9                                                                                                                                                                    |
| `pnpm test:e2e` (web)                 | ✅ 95 (+1 skip), desktop and mobile. Marketing unchanged, not re-run                                                                                                      |

### Verification (2026-12-21, after P3-14)

| Check                                 | Result                                                                                            |
| ------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `format:check` / `lint` / `typecheck` | ✅ / ✅ 15 tasks / ✅ 15 tasks                                                                    |
| `pnpm test`                           | Not recorded at the time; passed at the next recorded run (after P4-01) and in the Phase 3 review |
| `pnpm test:integration`               | Not recorded at the time; passed at the next recorded run (after P4-01) and in the Phase 3 review |

### Verification (2026-12-21, after P3-16)

| Check                                 | Result                                                                                                                                                            |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `format:check` / `lint` / `typecheck` | Not recorded at the time; passed at the next recorded run (after P4-01) and in the Phase 3 review                                                                 |
| `pnpm test`                           | Not recorded at the time; passed at the next recorded run (after P4-01) and in the Phase 3 review                                                                 |
| `pnpm test:integration`               | Not recorded at the time; passed at the next recorded run (after P4-01) and in the Phase 3 review                                                                 |
| Seed command                          | ✅ Against the test database: both scenarios created (167 transactions, ~3 s), a second run skips them; refuses `NODE_ENV=production` and a remote `DATABASE_URL` |

### Verification (2026-12-21, after P3-13)

| Check                                 | Result                                                                                                                                                    |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `format:check` / `lint` / `typecheck` | ✅ / ✅ 15 tasks / ✅ 15 tasks                                                                                                                            |
| `pnpm test`                           | ✅ 328 unit tests (API 104 incl. 9 new CSV reader and 41 new row-check tests; contracts 75 incl. 4 new)                                                   |
| `pnpm build`                          | ✅ web (Next) built locally; the full build and Docker images run in CI                                                                                   |
| `pnpm test:integration`               | ✅ 149 (db 17, API 132 incl. 8 new import tests: preview, file errors, commit, re-check at commit, expiry, access and cross-workspace, workspace erasure) |
| `pnpm test:e2e` (web)                 | Not run locally (dev servers were running); 1 new import test runs in CI                                                                                  |

### Verification (2026-12-21, after P3-12)

| Check                                 | Result                                                                                                                       |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `format:check` / `lint` / `typecheck` | ✅ / ✅ 15 tasks / ✅ 15 tasks                                                                                               |
| `pnpm test`                           | ✅ 274 unit tests (API 54 incl. 15 new CSV writer tests; contracts 71 incl. 2 new)                                           |
| `pnpm build`                          | Not run locally (dev servers were running); runs in CI                                                                       |
| `pnpm test:integration`               | ✅ 141 (db 17, API 124 incl. 5 new export tests: content, formulas and Bangla, audit, viewer and cross-workspace, row limit) |
| `pnpm test:e2e` (web)                 | Not run locally (dev servers were running); 1 new export test runs in CI                                                     |

### Verification (2026-12-21, after P3-11)

| Check                                 | Result                                                                                                                                                     |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `format:check` / `lint` / `typecheck` | ✅ / ✅ 15 tasks / ✅ 15 tasks                                                                                                                             |
| `pnpm test`                           | ✅ 257 unit tests (contracts 69 incl. 2 new summary tests; API 39 incl. 6 new date tests)                                                                  |
| `pnpm build`                          | ✅ 9/9                                                                                                                                                     |
| `pnpm test:integration`               | ✅ 136 (db 17, API 119 incl. 3 new summary tests: reconciliation, validation, viewer and cross-workspace)                                                  |
| `pnpm test:e2e` (web)                 | ✅ 37 + 1 desktop-only skip, passing 3× in a row (`--repeat-each=3`); dashboard checked visually (light, dark, mobile, Bangla, earlier month, no accounts) |

### Verification (2026-12-21, after P3-10)

| Check                                 | Result                                                                               |
| ------------------------------------- | ------------------------------------------------------------------------------------ |
| `format:check` / `lint` / `typecheck` | ✅ / ✅ 15 tasks / ✅ 15 tasks                                                       |
| `pnpm test`                           | ✅ 249 unit tests (contracts 67 incl. 3 new list-query tests)                        |
| `pnpm build`                          | ✅ 9/9                                                                               |
| `pnpm test:integration`               | ✅ 133 (db 17, API 116 incl. 5 new search/filter tests with cross-workspace leakage) |
| `pnpm test:e2e` (web)                 | ✅ 35 + 1 desktop-only skip, passing 3× in a row (`--repeat-each=3`)                 |

### Verification (2026-12-21, after P3-09)

| Check                                 | Result                                                                                     |
| ------------------------------------- | ------------------------------------------------------------------------------------------ |
| `format:check` / `lint` / `typecheck` | ✅ / ✅ 15 tasks / ✅ 15 tasks                                                             |
| `pnpm test`                           | ✅ 246 unit tests (contracts 64 incl. 3 new refund tests)                                  |
| `pnpm build`                          | ✅ 9/9                                                                                     |
| `pnpm test:integration`               | ✅ 128 (db 17, API 111 incl. 9 new refund/reversal tests, concurrency and cross-workspace) |
| `pnpm test:e2e` (web)                 | ✅ 33 + 1 desktop-only skip, passing 3× in a row (`--repeat-each=3`)                       |

### Verification (2026-12-21, after P3-08)

| Check                                 | Result                                                                       |
| ------------------------------------- | ---------------------------------------------------------------------------- |
| `format:check` / `lint` / `typecheck` | ✅ / ✅ 15 tasks / ✅ 15 tasks                                               |
| `pnpm test`                           | ✅ 243 unit tests (contracts 61 incl. 5 new split tests)                     |
| `pnpm build`                          | ✅ 9/9                                                                       |
| `pnpm test:integration`               | ✅ 119 (db 17, API 102 incl. 6 new split tests with cross-workspace leakage) |
| `pnpm test:e2e` (web)                 | ✅ 31 + 1 desktop-only skip, passing 3× in a row (`--repeat-each=3`)         |

### Verification (2026-12-21, after P3-07)

| Check                                 | Result                                                                                          |
| ------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `format:check` / `lint` / `typecheck` | ✅ / ✅ 15 tasks / ✅ 15 tasks                                                                  |
| `pnpm test`                           | ✅ 238 unit tests (contracts 56)                                                                |
| `pnpm build`                          | ✅ 9/9                                                                                          |
| `pnpm test:integration`               | ✅ 113 (db 17, API 96 incl. 7 new transfer and card payment tests with cross-workspace leakage) |
| `pnpm test:e2e` (web)                 | ✅ 29 + 1 desktop-only skip, passing 3× in a row (`--repeat-each=3`)                            |

### Verification (2026-12-21, after P3-06)

| Check                                 | Result                                                                                            |
| ------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `format:check` / `lint` / `typecheck` | ✅ / ✅ 15 tasks / ✅ 15 tasks                                                                    |
| `pnpm test`                           | ✅ 236 unit tests (contracts 54 incl. 13 new transaction tests; web 15)                           |
| `pnpm build`                          | ✅ 9/9                                                                                            |
| `pnpm test:integration`               | ✅ 106 (db 17, API 89 incl. 16 transaction tests with reconciliation and cross-workspace leakage) |
| `pnpm test:e2e` (web)                 | ✅ 27 + 1 desktop-only skip, passing 3× in a row (`--repeat-each=3`)                              |

### Verification (2026-12-21, after P3-05)

| Check                   | Result                                                                                 |
| ----------------------- | -------------------------------------------------------------------------------------- |
| `lint` / `typecheck`    | ✅ 15 tasks / ✅ 15 tasks                                                              |
| `pnpm test`             | ✅ 222 unit tests (contracts 41, incl. 12 new organize tests)                          |
| `pnpm build`            | ✅ 9/9                                                                                 |
| `pnpm test:integration` | ✅ 90 (db 17, API 73 incl. 16 organize tests with cross-workspace leakage), on `_test` |
| `pnpm test:e2e` (web)   | ✅ 23 + 1 desktop-only skip, passing 3× in a row (`--repeat-each=3`)                   |

One existing web e2e race was fixed in the test (not the app): the Bangla accounts test now
waits for the language save before navigating.

### Verification (2026-12-20, after P3-04 and P3-15)

| Check                                 | Result                                                                            |
| ------------------------------------- | --------------------------------------------------------------------------------- |
| `format:check` / `lint` / `typecheck` | ✅ / ✅ 15 tasks / ✅ 15 tasks                                                    |
| `pnpm test`                           | ✅ 133 unit tests                                                                 |
| `pnpm build`                          | ✅ 9/9                                                                            |
| `pnpm test:integration`               | ✅ 74 (db 17, API 57), on `ajkerhisab_test`                                       |
| `pnpm test:e2e`                       | ✅ web 21 (+1 desktop-only skip) incl. accounts journey in en and bn; marketing 8 |

## Phase 7: Launch readiness 🚧 (started 2026-12-23)

| ID    | Item                           | Status                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ----- | ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P7-10 | Staging deployment via Dokploy | 🚧 Decisions (2026-12-23): staging first, the owner clicks through Dokploy following [STAGING-RUNBOOK.md](STAGING-RUNBOOK.md); hostnames `staging.`, `app-staging.`, `api-staging.ajkerhisab.com`; sign-in emails to a password-protected Mailpit inbox on staging (Resend before production, from `no-reply@ajkerhisab.com` since 2026-12-24); email sign-in only. Deployed 2026-12-23: API ready, web ↔ API proxy, marketing staging build (noindex) all verified from outside; Cloudflare's proxy still on (known issue, accepted for staging). Demo users on staging: `node dist/cli/seed.js --staging` with `DEMO_SEED_ALLOWED=true` (staging only; refused without the flag, the variable or a staging `WEB_ORIGIN`; 3 new unit tests; checked in the API image against a throwaway database, including the refusals). Code changes: the API image now migrates as it starts (`dist/cli/start.js`, advisory lock, start-first updates; Dokploy has no pre-deploy step) with a 60 s health start period; marketing gained the `PUBLIC_NOINDEX` build arg so staging stays out of search engines. Checked locally: the API image against a fresh PostgreSQL 18 applied all 23 migrations and reported ready, skipped them on restart and stopped cleanly on SIGTERM; the staging marketing build serves `noindex` pages and a disallow-all robots.txt (production build unchanged); the web image serves `/healthz` and sign-in. Waiting on the owner's deployment and smoke test. |
| P7-11 | Production launch checklist    | 📝 [PRODUCTION-RUNBOOK.md](PRODUCTION-RUNBOOK.md) written 2026-12-23: go/no-go list (Resend tested on staging, backups with a restore drill into a throwaway database, final privacy policy and terms, Cloudflare DNS only, minimum monitoring, branch rulesets, release on `main`, VPS headroom), then Dokploy steps for `ajkerhisab.com`, `app.` and `api.` from `main`, smoke test and release routine. Not deployed; the owner deploys when the list is done.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |

### Branches (2026-12-23)

Owner's decision: `develop` (new, from `main`) feeds staging and takes pull requests only; `main`
feeds production and takes pull requests from `develop` only, enforced by the new
`branch-policy.yml` check. CI now also runs on pushes to `develop`. Rulesets are set by hand in
GitHub (steps in [DEPLOYMENT.md](DEPLOYMENT.md#branches-and-protection)); the Dokploy staging
apps move from `main` to `develop`.

### Blue brand and new logo (2026-12-23)

The owner supplied a new logo (brand sheet image) and asked for the mark redrawn as SVG and a
blue theme.

- **Mark:** redrawn as geometry fitted to the sheet (open ring with a dot, stylised taka "t"),
  not traced; files and notes in [`design/brand/`](../../design/brand/README.md). Used by
  `Brandmark`/`Brand` (new `tone="inverse"` for deep panels), the web icon and marketing
  favicon (both switch colours in dark mode), and the regenerated social images. Replace with
  the designer's vectors if they become available.
- **Theme:** brand tokens moved from green to blue and were renamed by role (`forest` →
  `brand-deep`, `emerald` → `brand-accent`, `green` → `brand`, `lime` → `brand-bright`), plus
  `--ah-logo-*` tokens. Semantic colours (success, danger, warning) and the income/expense chart
  pair are unchanged. The dark canvas stays charcoal. The prototypes stay green as references
  (see DESIGN-SYSTEM.md). Badges gained an `accent` tone for neutral labels (region, sign-in
  method, "new"), leaving `success` for real successes.
- **Checks:** every text pair was contrast-checked in both themes (lowest: subtle text 4.72:1,
  success badge on the canvas 4.58:1); screenshots of sign-in, dashboard, reports, tools and the
  landing page reviewed in light and dark.
- **Not changed:** the wordmark is set in the site font (Manrope), not the designer's font; the
  sheet's English tagline is not used, the Bangla slogan stays.

## Phase 6: AI Connect ✅ (2026-12-23, merged to `main` in PR #2; live connector tests wait for staging)

Decisions (2026-12-23): Claude is the required launch client and ChatGPT is best effort (custom
MCP servers are only on ChatGPT Business and Enterprise/Edu); Better Auth's `mcp()` plugins are
the authorization server; `@nestjs/mcp` serves `/mcp`; live tests from claude.ai and ChatGPT
wait for staging. See [ADR-0010](../adr/0010-ai-connect-mcp-stack.md) and
[MCP-COMPATIBILITY.md](../architecture/MCP-COMPATIBILITY.md).

| ID     | Item                                       | Status                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ------ | ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P6-01  | Compatibility and authorization spike      | ✅ (pending PR review) No migration, no product code. Desk research against the MCP 2026-07-28 spec and Claude, OpenAI and Better Auth docs; compatibility table; ADR-0010 (proposed). A runnable local proof (`apps/api/spikes/p6-01`, `pnpm exec vitest run -c spikes/vitest.config.ts`, 7 steps pass): 401 challenge, both metadata documents, sign-in, CIMD client with PKCE and narrowed consent, audience-bound JWT, tool call and step-up 403, wrong-audience refusal, refresh rotation. Live client tests pending staging. New pinned API dependencies: `@nestjs/mcp`, `@modelcontextprotocol/server`/`client`, `@better-auth/mcp`/`oauth-provider`/`cimd`.                                                                                                                                                                                                                                                                                                                                                     |
| P6-02  | OAuth authorization server, consent screen | ✅ (pending PR review) Migration 0020 (8 Better Auth OAuth tables and `ai_grants`, additive). Better Auth `jwt` + `mcp` + `cimd`: 15-minute access tokens bound to `${API_PUBLIC_URL}/mcp`, rotating 90-day refresh tokens, PKCE S256, no `client_credentials`, no DCR; consent and client-management endpoints closed to browsers. Grants checked on every call; ending one deletes remembered consent and revokes refresh tokens. AI access survives sign-out; idle grants expire after 90 days; turning AI Connect off disconnects every application. Consent at `/connect/consent` (en/bn, light/dark, narrowable scopes, unverified client, feature-off and no-workspace states); sign-in resumes the authorization; RFC 8414 metadata on the web origin. Decisions in ADR-0010.                                                                                                                                                                                                                                   |
| P6-03  | MCP endpoint and read tools                | ✅ (pending PR review) `/mcp` (stateless Streamable HTTP, `@nestjs/mcp`) with the AI grant as its token check. Six read tools: `list_accounts`, `list_transactions` (≤ 366 days, pages of ≤ 50, no notes), `get_financial_summary`, `get_budget_status`, `get_goal_status`, `list_upcoming_bills`; amounts as exact poisha plus a display string. Each tool needs its scope (403 step-up otherwise), membership, `finance.read` and Personal Finance; 60 calls/min per grant and 120 per user; every call audited and shown under **AI applications** in the activity log (labels for P6-02's grant and consent events added too). Tools take no workspace id; tenant isolation stays in the application layer (ADR-0009, decided 2026-12-23), with a cross-workspace test for every tool.                                                                                                                                                                                                                              |
| P6-04  | Record tool (replaces drafts)              | ✅ (pending PR review) Decided 2026-12-23: AI applications record transactions directly, no drafts or approvals; they can never edit, reverse or delete. Scope `transactions:write` replaces `transactions:draft`. `record_transaction` (all four kinds, taka converted to poisha exactly, app validation, idempotency key) posts through `TransactionsService` with source `ai` (migration 0021, additive), audited as `transaction.created` by the client; shown as **Recorded by AI** and under **AI applications** in activity. New read tool `list_categories_and_payees`. Marketing and consent copy updated.                                                                                                                                                                                                                                                                                                                                                                                                     |
| P6-05  | Connected applications, revocation, expiry | ✅ (pending PR review) No migration. AI Connect page (`/connect`, now in the sidebar as ready): the MCP URL to copy, how connecting works, what an application can and can't do, and your applications with status (Connected / Disconnected / Expired, authorization not online status), connected date, last successful use, idle expiry or end reason, permissions, details with the application id and its recent activity, and Disconnect with confirmation. API: `GET /v1/workspaces/:id/ai-connect` (marks idle grants expired first) and `POST …/ai-connect/applications/:grantId/revoke` (own grants only, idempotent, audited `ai_grant.revoked`); neither needs AI Connect on, so history and Disconnect still work when it is off. Activity log query gains `client` (one application's events). Disconnect stops the very next call; recorded transactions stay. The P6-01 spike (`apps/api/spikes`) is deleted; its checks live on in the OAuth and MCP integration tests.                                |
| P6-06  | Activity, rate limits, tool explorer       | ✅ (pending PR review) No migration. Every tool call that names its grant is audited with its result (decided 2026-12-23): `ai_tool.<tool>` succeeded, `ai_tool.denied` (rate limited, Personal Finance off, access lost) or `ai_tool.failed` (invalid input, not found, server error) with the tool and an error code, never arguments or amounts; rate-limited calls are audited at most once a minute per grant; a `record_transaction` retry is audited as `ai_tool.record_transaction`. AI Connect gains tabs: **Activity** (`GET …/ai-connect/activity`: your applications' calls with result and reason, filters by application and result, pages; the request limits, 60/min per application and 120 across them) and **Tool explorer** (`POST …/ai-connect/applications/:grantId/tools/:tool/test`: read tools only, with the grant's own scopes, workspace and checks; audited `ai_tool.tested` by you, not the application's use or limit). The MCP server's instructions no longer say the tools only read. |
| P6-07  | MCP security tests                         | ✅ (pending PR review) No migration, no product change. `mcp-security.e2e-spec.ts` (13 integration tests) for SECURITY.md §12's MCP rows: tokens at `/mcp` (wrong audience, tampered claims or signature, unsigned, expired after 15 minutes, refresh or session token as bearer), grants (revoked: no call, no refresh; idle-expired; narrowed in the grant record beats the token's scopes; account deleted), no tool that edits, reverses or deletes, no argument picks the workspace, kill switches (Personal Finance off: REST, MCP and the explorer refuse and the refusal is audited; AI Connect off: every token refused), and no token, note or amount in captured logs or the audit trail. `mcp-options.spec.ts`: no browser origins in production, audience-bound resource, body cap. Docs: SECURITY.md §9 and §12, DATABASE.md §6 brought in line with what was built (`ai_grants` and Better Auth tables; activity in `audit_events`).                                                                     |
| P6-07a | Fix: reconnect revived old tokens          | ✅ (pending PR review) Found in review. No migration. An MCP access token issued before its grant was created is refused (`iat` vs `ai_grants.created_at`, whole seconds; the grant's `created_at` now comes from the API clock that signs tokens). Before, reconnecting the same application within 15 minutes of a disconnect, an idle expiry or AI Connect switched off and on made the ended grant's unexpired tokens valid again: access tokens are JWTs Better Auth does not store, so revoking `oauth_access_tokens` rows never reached them. 3 integration tests in `mcp-security.e2e-spec.ts` (failed before the fix). ADR-0010 and SECURITY.md updated.                                                                                                                                                                                                                                                                                                                                                       |

### Verification (2026-12-23, after P6-07a)

| Check                                 | Result                                                                              |
| ------------------------------------- | ----------------------------------------------------------------------------------- |
| `format:check` / `lint` / `typecheck` | ✅ / ✅ 15 tasks / ✅ 15 tasks                                                      |
| `pnpm test`                           | ✅ 454 unit tests                                                                   |
| `pnpm test:integration`               | ✅ 291 (db 26, API 265, including 3 new reconnect tests that failed before the fix) |
| `pnpm build`                          | ✅ 9/9                                                                              |
| `pnpm test:e2e`                       | Not re-run: API token check only, no web or marketing change                        |

### Verification (2026-12-23, after P6-07)

| Check                                 | Result                                                                |
| ------------------------------------- | --------------------------------------------------------------------- |
| `format:check` / `lint` / `typecheck` | ✅ / ✅ 15 tasks / ✅ 15 tasks                                        |
| `pnpm test`                           | ✅ 454 unit tests (3 new: MCP endpoint settings)                      |
| `pnpm test:integration`               | ✅ 288 (db 26, API 262, including 13 MCP security tests)              |
| `pnpm build`                          | ✅ 9/9                                                                |
| `pnpm test:e2e`                       | Not re-run: tests and docs only, no web, marketing or API code change |

### Verification (2026-12-23, after P6-06)

| Check                                 | Result                                                                                                                                                             |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `format:check` / `lint` / `typecheck` | ✅ / ✅ 15 tasks / ✅ 15 tasks                                                                                                                                     |
| `pnpm test`                           | ✅ 451 unit tests (gate: refusals and failures audited, rate-limit audit once a minute, explorer runs)                                                             |
| `pnpm test:integration`               | ✅ 275 (db 26, API 249, including 3 for P6-06: every result listed and filtered without arguments; explorer with the grant's scopes, as the user; cross-workspace) |
| `pnpm build`                          | ✅ 9/9                                                                                                                                                             |
| `pnpm test:e2e` (web)                 | ✅ 95 (+1 skip), including AI Connect Activity and Tool explorer tabs (stubbed), desktop and mobile. Marketing unchanged, not re-run                               |

### Verification (2026-12-23, after P6-05)

| Check                                 | Result                                                                                                                                                                                |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `format:check` / `lint` / `typecheck` | ✅ / ✅ 15 tasks / ✅ 15 tasks                                                                                                                                                        |
| `pnpm test`                           | ✅ 447 unit tests                                                                                                                                                                     |
| `pnpm test:integration`               | ✅ 272 (db 26, API 246, including 5 for connected applications: list, Disconnect stops the next call and keeps recorded transactions, idle expiry, AI Connect off, cross-workspace)   |
| `pnpm build`                          | ✅ 9/9                                                                                                                                                                                |
| `pnpm test:e2e` (web)                 | ✅ 93 (+1 skip), including the AI Connect page (real empty state and feature switch; stubbed list, filters, details, Disconnect), desktop and mobile. Marketing unchanged, not re-run |

### Verification (2026-12-23, after P6-04)

| Check                                 | Result                                                                                                            |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `format:check` / `lint` / `typecheck` | ✅ / ✅ 15 tasks / ✅ 15 tasks                                                                                    |
| `pnpm test`                           | ✅ 447 unit tests                                                                                                 |
| `pnpm test:integration`               | ✅ 267 (db 26, API 241, including 14 MCP tests: four kinds recorded, retries, validation, scope, cross-workspace) |
| `pnpm build`                          | ✅ 9/9                                                                                                            |
| `pnpm test:e2e`                       | ✅ web 89 (+1 skip); marketing 107 (+3 skips) on port 3100 (a dev server held 3000)                               |

### Verification (2026-12-23, after P6-03)

| Check                                 | Result                                                                             |
| ------------------------------------- | ---------------------------------------------------------------------------------- |
| `format:check` / `lint` / `typecheck` | ✅ / ✅ 15 tasks / ✅ 15 tasks                                                     |
| `pnpm test`                           | ✅ 441 unit tests                                                                  |
| `pnpm test:integration`               | ✅ 262 (db 26, API 236, including 9 MCP tests through the official MCP client SDK) |
| `pnpm build`                          | ✅ 9/9                                                                             |
| `pnpm test:e2e` (web)                 | ✅ 89 (+1 skip)                                                                    |
| P6-01 spike                           | ✅ 7/7                                                                             |

### Verification (2026-12-23, after P6-02)

| Check                                 | Result                                                                              |
| ------------------------------------- | ----------------------------------------------------------------------------------- |
| `format:check` / `lint` / `typecheck` | ✅ / ✅ 15 tasks / ✅ 15 tasks                                                      |
| `pnpm test`                           | ✅ 431 unit tests                                                                   |
| `pnpm test:integration`               | ✅ 253 (db 26, API 227, including 11 for the OAuth and consent journey)             |
| `pnpm build`                          | ✅ 9/9                                                                              |
| `pnpm test:e2e` (web)                 | ✅ 89 (+1 skip), including 8 consent-screen tests (stubbed API, desktop and mobile) |

## Phase 5: Bangladesh localization and calculators ✅ (2026-12-22, reviewed 2026-12-23)

Already done before this phase, in the marketing increment of 2026-12-21: public savings, loan
and manual tax calculators on the marketing site, sharing `@ajkerhisab/calculators`, with Finance
Act 2026 rules read from the official gazette. Q-02 resolved 2026-12-22: the project owner checked
the rules against the gazette; they are reviewed again each year when a new Finance Act is gazetted.

| ID    | Item                          | Status                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ----- | ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P5-01 | Translation coverage check    | ✅ No migration. `pnpm lint` in `apps/web` now fails on literal UI text (`react/jsx-no-literals` plus `no-restricted-syntax` for braced phrases and literal `aria-label`/`placeholder`/`title`/`alt`), with a short allowlist of symbols and same-in-both values; the error, not-found and sign-in brand panel are exempt as deliberately bilingual. Catalogue tests: no empty message; a Bangla message may equal the English one only for 4 listed names and formats; the slogan constant matches the catalogue. Fixes found by the check: all 12 amount placeholders showed fixed digits (Bangla in English for transactions, Latin in Bangla elsewhere), now `common.amountPlaceholder`; the Bangla slogan on English pages is marked `lang="bn"` (footer, sign-in tagline and badge). New `BRAND_NAME`/`BRAND_SLOGAN` constants and a `taglineLang` prop on `Brand`. Tests: 3 unit, 1 browser (switch persists across reload, page `lang`, placeholder digits, slogan language). A native speaker still needs to review the Bangla copy                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| P5-02 | Bangla digits, ৳ everywhere   | ✅ No migration. Audit: every app page loaded in Bangla with the seeded salaried scenario (168 transactions) and scanned for Latin digits; three were found and fixed (the debts page's overdue count, the dashboard Customise announcement, the notifications due count). New lint rule: no `String(n)` inside `tr()` variables. Negative amounts now show the minus sign (`−৳`, U+2212) instead of a hyphen. `parseMoney` also accepts the minus sign (so a displayed amount parses back), `taka` before the number and `টাকা`/`Tk`/`BDT`/`taka` after it; a round-trip test parses every displayed amount back exactly in both languages. Tests: 2 unit groups (money), browser test extended (amount typed as "৫০০ টাকা", shown as −৳500.00 and −৳৫০০.০০)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| P5-03 | Savings calculator in the app | ✅ No migration, no API change. New page `/tools/savings` uses the shared `@ajkerhisab/calculators` arithmetic (web now depends on it: ADR-0003 graph and the web deploy watch paths updated). Start from your liquid total, one account, a savings goal (fills in its target and date) or a typed amount. Compared with your average income minus expenses over the last 3 full months (months before your first entry's month, and that partial month, are left out), from the cash flow report: shortfall and the month you'd reach the target at that pace. "Create a goal from this plan" opens the goal form pre-filled (target, date, linked account); nothing is saved until Save, and the amount already set aside is never pre-filled. Rounding: monthly amount up (ceil), average down (floor), months to reach up (ceil). Tests: 12 unit (plan, pace window, pace check), browser test on desktop and mobile (plan from liquid total, typed start, past date, goal created from the plan, goal as start; no comparison for a new user).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| P5-04 | Loan calculator in the app    | ✅ No migration, no API change. New page `/tools/loan`. The shared `calculateLoan` gained an optional `extraPayment` (paid on top of the EMI each month; the EMI is unchanged and the loan ends sooner; zero keeps the old result exactly, tested). Start from a typed amount, a debt you owe (outstanding amount; the term is the months left until its due date, when it has one) or a credit card balance; the rate is always typed, as debts don't store one. Shows EMI, total paid, total interest, the last payment when it differs, and with an extra payment the months and interest saved. Calendar schedule (first payment next month), first 12 rows until "Show all", every row when printed; CSV download built in the browser (UTF-8 BOM, CRLF, plain decimals). The printout states the inputs and "Not a lender quote". The payment (with any extra) is compared with your average income minus expenses over the last 3 full months, as in the savings calculator. "Record as a debt" (typed loans only) opens the debt form pre-filled with the principal and a due date at the end of the last payment month; nothing is recorded until saved. The journey test then used the tax calculator as its still-being-built page (since the Phase 5 review it checks the All calculators page instead). Tests: 4 unit (calculators: extra payments), 8 unit (web: inputs, plan, CSV), browser tests on desktop and mobile.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| P5-05 | Tax rule verification         | ✅ No migration, no API change. Q-02 resolved: the project owner checked the Finance Act 2026 rules (thresholds, dependant allowance, bands, minimum tax) against the gazette on 2026-12-22. The rule definition (`bd-individual-finance-act-2026-v1`) now records that review and when the next one is due: tax rules change every year, so when the next Finance Act is gazetted a new versioned rule is added (this one is never edited) and reviewed the same way. New boundary tests: the marginal rate on the first taka above every band edge, the minimum-tax crossover (regular and first-time), the 20-dependant maximum, and the review record. The public tax calculator now shows, at the top and in English and Bangla, that it is an estimate, not tax advice, and that you must consult a qualified tax lawyer before filing a return or making a financial decision; the downloaded scenario carries the same notice, and "Rules checked" shows 22 December 2026. Tests: 4 unit (calculators), 1 unit (marketing), marketing browser test extended.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| P5-06 | Public manual tax calculator  | ✅ Done earlier, in the marketing increment of 2026-12-21 (FR-CALC-004/006/008/011): see the paragraph above. P5-05 added its tax-lawyer notice; the Phase 5 review made its year list and "Rules checked" line come from the rule definition.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| P5-07 | Tax estimate in the app       | ✅ Migration `0019_tax_scenarios` (additive: one table). New page `/tools/tax` and API `GET /v1/workspaces/:id/tax/income?incomeYear=` plus `GET/POST /tax/scenarios`, `PUT/DELETE /tax/scenarios/:id` (personal-finance feature; finance.read to view, finance.write to save). Income per income category for the July–June year: actual is posted income from 1 July up to today, net of reversals (transfers, opening balances, loan principal and drafts never reach a category account); projected is each active recurring income template's remaining dates up to 30 June. By default Salary and Freelancing are counted; you can add or remove categories, add a typed expected amount, leave out the forecast, or type a gross income instead. Actual and projected are shown separately. Exemptions and deductions are entered by you (verified separately), never calculated; the tax comes from the shared `calculateIncomeTax` (rule `bd-individual-finance-act-2026-v1`). The result appears only after you confirm the ordinary-rate circumstances; the qualified-tax-lawyer notice is at the top and in print. Scenarios store inputs only (never a computed tax), up to 50 per workspace, audited as `tax_scenario.created/updated/deleted` with the income year only (no names or amounts); their categories must be this workspace's income categories; opening one saved under an older rule warns. Scenarios are in the personal data export (JSON and `tax_scenarios.csv`). "Save for this tax" opens a pre-filled savings goal (the amount still to pay, target date 30 June; editable). Choosing individual records (FR-CALC-005 "Selected") is by category only. Tests: 8 unit (web), 1 unit (schedule), 1 unit (CSV export), 6 integration (sums and exclusions, validation and the 50 limit, viewer read-only, cross-workspace leakage, audit without amounts), 1 browser (desktop and mobile). Bangla page checked: no Latin digits. |

### Review (2026-12-23)

Three parallel reviews (calculations and money; security and tenant isolation; requirements,
localization, UI and docs), each finding checked against the code. Nothing critical: no
floating-point money, no ledger change, no cross-workspace access; every tax route checks the
workspace, the feature and the permission on the server.

| Finding                                                                                                                                                                                                                       | Severity  | Fix                                                                                                                                                                |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| The money parser accepted any mix of 2- and 3-digit comma groups: "12,50" was ৳1,250 and "1,000,00" ৳1,00,000 (every amount field)                                                                                            | Important | Only lakh (12,34,567) or Western (1,234,567) grouping; the ৳ sign only before the number                                                                           |
| The tax estimate left out recurring income that was due but not recorded (neither actual nor ahead)                                                                                                                           | Important | Counted with the forecast as "Due, not recorded yet", in its own column (`due` in the API)                                                                         |
| Loan schedule: interest rounding could eat the repayment and leave a balloon last payment (৳1,84,375.99 after ৳10,995.23 a month)                                                                                             | Important | The payment rises a poisha at a time until the last payment is no bigger; where a poisha compounds (high rate, long term) the loan ends early and the page says so |
| The tax printout left out the bands and every input (FR-CALC-008)                                                                                                                                                             | Important | Print-only band table and input list                                                                                                                               |
| The "Verified adjustments" panel shut while you typed in it (focus lost)                                                                                                                                                      | Important | Stays open once opened                                                                                                                                             |
| "All calculators" (`/tools`) still said "being built"                                                                                                                                                                         | Important | A page with a card per calculator; the placeholder route is gone (nothing is being built any more)                                                                 |
| Tab titles were English only                                                                                                                                                                                                  | Important | The app shell sets the title in the member's language                                                                                                              |
| The matrix said "Tested" for Bangla tool pages and "Save for this tax" without tests; API.md had no tax routes                                                                                                                | Important | Browser tests added (Bangla loan and tax pages, the goal pre-fill); matrix wording made exact; tax routes documented                                               |
| A back-dated opening balance shrank the savings and loan pace average                                                                                                                                                         | Minor     | The window starts after the first income, expense or refund (`firstActivityMonth`)                                                                                 |
| Salary subcategories (and an archived Salary with income) weren't counted by default                                                                                                                                          | Minor     | Counted (`parentDefaultKey`)                                                                                                                                       |
| A future year's projection could count June dates                                                                                                                                                                             | Minor     | Projection never before 1 July                                                                                                                                     |
| From 1 July 2027 the page silently fell back to 2026-27                                                                                                                                                                       | Minor     | It says the current year's rule isn't available yet                                                                                                                |
| One unreadable stored scenario failed the whole list                                                                                                                                                                          | Minor     | Left out, logged by id; still deletable                                                                                                                            |
| Pre-filled amounts showed Latin digits on Bangla pages (16 places)                                                                                                                                                            | Minor     | In the page's digits; both parse back                                                                                                                              |
| Large live regions re-announced on every keystroke; savings page lost the typed-amount option on an accounts error; no loading state for "One account"; web tax page didn't cite the rebate source; the hint said "Freelance" | Minor     | Headline-only announcements; the error only where accounts are needed; skeleton; rebate link; "Freelancing"                                                        |
| The marketing tax calculator hard-coded its years and "Rules checked" date                                                                                                                                                    | Minor     | From the rule definition                                                                                                                                           |
| The savings calculator and the Goals page were a month apart on when a target is reached; the Goals estimate started next month while its own "needed per month" counted this month                                           | Minor     | Product owner chose one rule: this month counts as the first on both pages (Goals estimate moved a month earlier)                                                  |
| Test gaps: tax routes not in the kill switch; PUT with another workspace's categories; no 401/CSRF/malformed id; scenarios in export and erasure untested                                                                     | Minor     | Added                                                                                                                                                              |
| Docs drift                                                                                                                                                                                                                    | Minor     | P5-06 row, FR-CALC-005/007/008/009, DATABASE.md `tax_scenarios`, matrix, stale journey note, CSV README (scenario amounts in poisha)                               |

Checked and not changed: "Save for this tax" is offered only before the year ends, so it never
pre-fills a past date.

### Known issues and follow-ups (Phase 5)

- Tab titles are English on the first paint (route metadata is static); the shell switches them
  once the page loads.
- Scenario category ids live in jsonb, so the database can't enforce them (the service does).
- Supported income years are listed in the rule, the contracts enum and the tests: the yearly
  review adds the new year in all three, and retiring a year hides scenarios saved under it.
- FR-CALC-005: choosing individual records and reviewing unclassified income are not built.
- Bangla copy, including the review's new strings, awaits a native-speaker review.

### Verification (2026-12-23, Phase 5 review fixes)

| Check                                 | Result                                                                                                                                                                                                  |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `format:check` / `lint` + `typecheck` | ✅ / ✅ 24 tasks                                                                                                                                                                                        |
| `pnpm test`                           | ✅ 484 unit tests (money 63: grouping and ৳ position; calculators 54: no balloon payment; web 54: due income, subcategories, year coverage, Bangla pre-fills; API 179: goal estimate counts this month) |
| `pnpm test:integration`               | ✅ 302 (db 26, API 276; 2 new, 5 extended: due income, first activity month, session/Origin/id, unreadable scenarios, kill switch, export and erasure)                                                  |
| `pnpm build`                          | ✅ 9/9                                                                                                                                                                                                  |
| `pnpm test:e2e`                       | ✅ web 95 (+1 skip), desktop and mobile (All calculators page, Bangla calculators, "Save for this tax"); marketing 107 (+3 skips) on its own preview port                                               |

### Verification (2026-12-22, after P5-07)

| Check                                 | Result                                                     |
| ------------------------------------- | ---------------------------------------------------------- |
| `format:check` / `lint` / `typecheck` | ✅ / ✅ 15 tasks / ✅ 15 tasks                             |
| `pnpm test`                           | ✅ 428 unit tests                                          |
| `pnpm test:integration`               | ✅ 242 (db 26, API 216); tax tests also pass with `TZ=UTC` |
| `pnpm build`                          | ✅ 9/9                                                     |
| `pnpm test:e2e` (web)                 | ✅ 81 (+1 skip), locally                                   |
| Marketing e2e                         | Not rerun: no marketing code change                        |

### Verification (2026-12-22, after P5-04)

| Check                                 | Result                                                                                                                                                             |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `format:check` / `lint` / `typecheck` | ✅ / ✅ 15 tasks / ✅ 15 tasks                                                                                                                                     |
| `pnpm test`                           | ✅ 413 unit tests                                                                                                                                                  |
| `pnpm build`                          | ✅ 9/9                                                                                                                                                             |
| `pnpm test:e2e`                       | ✅ web 79 (+1 skip): one load-related timeout in a full run (a save still in progress after 5 s) passed 12/12 when repeated; marketing 107 (+3 skips) on port 3100 |
| Integration                           | Not rerun: no API or DB change                                                                                                                                     |

### Verification (2026-12-22, after P5-03)

| Check                                 | Result                                         |
| ------------------------------------- | ---------------------------------------------- |
| `format:check` / `lint` / `typecheck` | ✅ / ✅ 15 tasks / ✅ 15 tasks                 |
| `pnpm test`                           | ✅ 401 unit tests                              |
| `pnpm build`                          | ✅ 9/9                                         |
| `pnpm test:e2e` (web)                 | ✅ 75 (+1 skip), locally                       |
| Integration, marketing e2e            | Not rerun: no API, DB or marketing code change |

### Verification (2026-12-22, after P5-02)

| Check                                 | Result                                                              |
| ------------------------------------- | ------------------------------------------------------------------- |
| `format:check` / `lint` / `typecheck` | ✅ / ✅ 15 tasks / ✅ 15 tasks                                      |
| `pnpm test`                           | ✅ 389 unit tests                                                   |
| `pnpm test:integration`               | ✅ 236 (db 26, API 210)                                             |
| `pnpm build`                          | ✅ 9/9                                                              |
| `pnpm test:e2e`                       | ✅ web 71 (+1 skip), marketing 107 (+3 skips) on port 3100, locally |

### Verification (2026-12-22, after P5-01)

| Check                                 | Result                                                                                       |
| ------------------------------------- | -------------------------------------------------------------------------------------------- |
| `format:check` / `lint` / `typecheck` | ✅ / ✅ 15 tasks / ✅ 15 tasks                                                               |
| `pnpm test`                           | ✅ 377 unit tests                                                                            |
| `pnpm test:integration`               | ✅ 236 (db 26, API 210)                                                                      |
| `pnpm build`                          | ✅ 9/9                                                                                       |
| `pnpm test:e2e`                       | ✅ web 71 (+1 skip); marketing 107 (+3 skips) on port 3100 (a dev server held 3000), locally |

## Phase 4: Financial planning ✅ (2026-12-21 – 2026-12-22, reviewed 2026-12-23)

Decisions: a main category's budget includes its subcategories; budgets for past months are
view-only (this month up to 12 months ahead can change). A savings goal shows "Target reached"
by itself, but only the user marks it completed (then it takes no more savings until reopened).
Recurring transactions are income and expense only and never post by themselves: the user records
(amount and date editable for that occurrence) or skips each due one; resuming a paused template
jumps to the next scheduled date on or after today. A bill payment is an ordinary expense:
reversing it reopens the bill, and its amount, date, account and category can't be edited in
place (reverse and pay again). A bill that won't be paid in full can be closed; a repeating one
then moves on to its next occurrence, as on full payment. A debt is recorded as money moved now or as
already owed (an opening balance). Interest goes to a category of the user's choice, by default
Interest (paid) or Other income (received). Debts have a due date only; instalment schedules come
later. Reports are built in two steps (P4-06a: cash flow, spending, net worth, export; P4-06b:
budget, savings and debt reports). Cash flow shows income vs expenses and money in and out of
liquid accounts side by side. Yearly views default to the calendar year, with a switch to the
fiscal year (July–June).

| ID     | Item                                    | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ------ | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| P4-01  | Budgets                                 | ✅ Migration `0011_budgets` (adds `budgets`). `GET/POST /budgets`, `PATCH/DELETE /budgets/:id`, `POST /budgets/copy`: one overall and one per expense category per month; spending computed on read from expense journal lines (net of refunds and reversals), so the overall budget equals the summary's expenses; floored % and an over flag; copy keeps existing budgets and skips archived categories; audited without amounts; no Idempotency-Key (plans move no money). Web: Budgets page (month navigation, set/edit/remove, copy last month, past months view-only, empty/loading/error states), dashboard "Monthly budgets" panel and checklist item. Dev seed: six budgets per month for the salaried scenario                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| P4-02  | Savings goals                           | ✅ Migrations `0012_savings_goals` (adds `goals`, `goal_allocations`) and `0013_goal_allocation_guards` (allocations are append-only outside account erasure). `GET/POST /goals`, `GET/PATCH /goals/:id`, `GET/POST /goals/:id/allocations`: virtual allocations that never touch the ledger; Idempotency-Key on create and allocate; withdrawals never exceed what is saved (row lock); pace from the last 90 days, estimated month, amount needed per month, overdue; linked-account shortfall warning; lifecycle active ↔ completed, archive and restore; audited without amounts. The personal data export now includes budgets, goals with their history, and reconciliations. Web: Savings goals page (cards, add, withdraw, history, edit, complete, reopen, archive, restore, show archived; empty/loading/error states), dashboard panel and checklist item. Dev seed: two goals for the salaried scenario                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| P4-03  | Recurring transactions                  | ✅ Migration `0014_recurring_transactions` (adds `recurring_templates`, `recurring_occurrences` with unique template + date). `GET/POST /recurring`, `GET/PATCH/DELETE /recurring/:id`, `GET /recurring/:id/occurrences`, `POST /recurring/:id/record` (Idempotency-Key) and `/skip`: weekly, monthly or yearly every 1–12, month-end anchor kept, due count and next three dates; recording posts through the transaction service (`source: recurring`) under a row lock, so a date is recorded once; pause, resume (skipping what fell due while paused), re-anchoring edits, delete keeps recorded transactions; history follows edited transactions to their current version; audited without amounts; included in the personal data export. Web: Recurring page under Transactions (due now with record and skip, templates table with edit, pause, resume, history, delete; empty/loading/error states) and a dashboard "Scheduled transactions" panel. Dev seed: salary, rent and a subscription for the salaried scenario                                                                                                                                                                                                                                                                                                                                                          |
| P4-04  | Bills and subscriptions                 | ✅ Migration `0015_bills` (adds `bills`, `bill_payments`; unique previous bill). `GET/POST /bills`, `GET/PATCH/DELETE /bills/:id`, `GET /bills/:id/payments`, `POST /bills/:id/pay` (Idempotency-Key) and `/close`: payments are expenses (`source: bill`) in the bill's category, partial or full, never more than outstanding (row lock); paid counts posted payments only, so reversing one reopens the bill; bill payments can't be edited financially or refunded; full payment or closing creates the next weekly, monthly or yearly bill exactly once, month-end anchor kept. Bills page (open / paid & closed, outstanding, overdue and paid-this-month figures, pay, payments, edit, close, delete), dashboard "Upcoming bills", data export, seed (two upcoming bills). Schedule maths moved to `common/schedule.ts`. Tests: 12 API, 2 DB, 2 unit, 2 browser                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| P4-05  | Debt and lending                        | ✅ Migration `0016_debts` (adds `debts`, `debt_entries`). `GET/POST /debts`, `GET/PATCH /debts/:id`, `GET /debts/:id/movements`, `POST /debts/:id/repay`, `/repayments/:entryId/reverse` and `/cancel` (all financial writes take an Idempotency-Key): one loan payable/receivable ledger account per debt (hidden from Accounts, counted in net worth); opening through an asset account or Opening Balance Equity; repayments split principal (never income or expense) from interest (expense or income line, default category by `defaultKey`); never above outstanding (row lock); status open/overdue/settled/cancelled. Categories now expose `defaultKey`. Debt pages (overview, borrowed, lent) with record, repay/collect, history with reversal, edit, cancel; dashboard panel; data export; seed (a family loan and money lent). Tests: 11 API, 2 DB, 1 unit, 2 browser                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| P4-06a | Reports: cash flow, spending, net worth | ✅ No migration. `GET /reports/cashflow`, `/spending`, `/networth` and `/:report/export` (CSV, audited): sums of journal lines over a month range (≤ 24 months, never in the future), reconciled with `/summary` and the journal in tests. Web: Reports overview (month KPIs, six-month income vs expenses, top spending), Cash flow (income vs expenses and money in/out charts, monthly table), Spending (by category with subcategories, income by source), Net worth (trend, balances, month table); period picker (month, last 12 months, calendar or fiscal year), CSV export, print layout. Hand-drawn SVG charts with validated `chart-in`/`chart-out` tokens. Negative amounts in CSV stay numbers. Tests: 4 API, 1 + 3 unit (share maths, ranges), 6 web unit, 2 browser                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| P4-06b | Reports: budgets, savings, debt         | ✅ No migration. `GET /reports/budgets`, `/savings`, `/debts` (and their CSV exports): budget performance reuses the Budgets page's figures month by month; savings are sums of goal allocations (virtual, never cash flow); debts are journal sums per debt (outstanding at the period's end, principal and interest within it, reversals netted, cancelled debts left out). Web: Reports › Budgets, savings & debt page with the period picker, a CSV export per section and print; three summary panels on the Overview. Tests: 3 API (reconciled with the Budgets, goals and debts endpoints and Spending), 1 browser                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| P4-07  | Dashboard: widgets, customise, insights | ✅ Migration `0017_dashboard_layout` (`workspace_members.dashboard_layout` jsonb). `GET/PUT/DELETE /dashboard/layout` (per member; default every widget, from the review: insights, trend and the onboarding objectives' widgets), `GET /dashboard/insights` (fixed rules, current month), `GET /reports/payees`. Web: 12 widgets (new: insights, income & expenses, spending breakdown, spending pace, recent transactions, top payees); Customise dialog (checkbox + Move up/down, keyboard focus kept, moves announced, reset); checklist full width, every step real; Debt widget shows an empty state; the onboarding-goals and workspace cards removed. Account form: DPS/FDR hint. Tests: 9 unit (rules, layout), 3 API (layout per member and isolation, insights, payees reconcile with Spending), 1 browser + accounts hint                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| P4-08  | Activity filters, notifications         | ✅ Migration `0018_notification_reads`. Activity log: filter by area, who and dates (`GET /activity?area=&actor=&from=&to=`). Notifications: `GET /notifications`, `POST /notifications/read`, `/read-all`; live reminders (bills overdue or due within 3 days, scheduled transactions due, overdue debts, overspent budgets) with per-member read marks; a reminder lasts until dealt with, and re-keys (unread again) when its date or state changes. Web: bell with unread count in the top bar (refreshed after every successful change and every 5 minutes), Notifications page (mark read, mark all), sidebar entry. Tests: 2 unit, 2 API (reminders, read marks per member, isolation; activity filters), 1 browser                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| P4-09  | Data export and account deletion        | ✅ No migration. `GET /v1/me/export/csv`: a ZIP (new dependency `fflate` 0.8.4, MIT, no dependencies of its own) of 24 CSV files plus a README, built from the same collection as the JSON export so the two always agree: one file per kind of record, `workspace_id` on per-workspace rows, every amount in taka and as exact poisha, UTF-8 BOM, formula-safe; column names are typechecked against the export. The JSON export now also holds the member's dashboard layout and notification read marks. Both exports are audited with their format and limited to 5 per minute. Deletion now also erases the user's audit events outside any workspace (they kept the user's id as the target) and leaves one anonymous `user.deleted` entry (time and request id only). Web: Settings › Your data offers Download JSON and Download CSV (ZIP), and the delete dialog offers both before you confirm. AI grants and their tokens are revoked (P6); from the review, a workspace with another owner is kept and the export holds financial records only for owned workspaces; the retention policy is still to be defined. Tests: 5 unit (CSV files, amounts, formulas, workspaces, ZIP), 3 API (export contents, ZIP reconciles with the JSON journal and audits each format, session required) + deletion leaves only the anonymous entry, 1 browser (both downloads) + delete dialog |

### Review (2026-12-23)

Three parallel reviews (financial integrity; security and tenant isolation; requirements, done
criteria and docs), each finding checked against the code. Nothing critical: amounts stay
exact, the journal stays balanced, no cross-workspace access. Fixes are on the
`mcp-integration` branch with Phase 6.

| Finding                                                                                                                                                                                                                                      | Severity  | Fix                                                                                                                                                                                                                                                                                          |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `workspaces.created_by_user_id` cascaded: deleting a user's account deleted every workspace they created, even one another owner shares; the export held the ledger of every workspace the user was a member of (latent: no invitations yet) | Important | Migration `0022_workspace_creator_set_null` (nullable, `on delete set null`); financial records exported only for owned workspaces                                                                                                                                                           |
| Onboarding objectives no longer chose the dashboard widgets (J1, FR-ONB-002)                                                                                                                                                                 | Important | Default layout = insights + trend + each objective's widgets (`defaultVisibleWidgets`), worked out on read; no objectives shows all; widgets added later appear; `settings.widgets` deprecated                                                                                               |
| A backdated goal withdrawal could leave the saved amount below zero on days in between                                                                                                                                                       | Important | Refused unless the goal had that much on the date and every day after (`withdrawableOn`)                                                                                                                                                                                                     |
| Changing a monthly template to yearly (or back) lost a 31st anchor after a clamped month end                                                                                                                                                 | Minor     | Re-anchor only on a new next date or when leaving weekly                                                                                                                                                                                                                                     |
| A bill reopened by reversing its payment could change its due date or frequency while the next bill stayed on the old schedule                                                                                                               | Minor     | Refused (`next_bill_exists`): change it on the next bill                                                                                                                                                                                                                                     |
| The spending insight compared 1–31 March with 1–28 February                                                                                                                                                                                  | Minor     | Both windows have the same number of days; the insight names that number                                                                                                                                                                                                                     |
| Notification read marks accepted any well-formed key                                                                                                                                                                                         | Minor     | Only keys of current notifications are stored                                                                                                                                                                                                                                                |
| Charts said "a table has the same figures" where no table was shown (dashboard trend, Reports overview)                                                                                                                                      | Minor     | Screen-reader table under those charts                                                                                                                                                                                                                                                       |
| Leakage tests missing for some cases (no exploit)                                                                                                                                                                                            | Minor     | Added: outsider creates (recurring, bills, debts), PATCHes pointing at another workspace's accounts or categories (recurring, bills, goals), debt repayment reversal across workspaces and debts, every report CSV export, export and deletion cases, Phase 4 routes in the kill-switch test |
| `aria-labelledby` on plain cards; budget bar warned at 90% while the insight says 80%; white text on the dark theme's pink danger                                                                                                            | Minor     | Cards are labelled regions; bar uses `INSIGHT_BUDGET_NEAR_PERCENT`; new `--color-danger-foreground` token                                                                                                                                                                                    |
| Docs drift                                                                                                                                                                                                                                   | Minor     | FR J1, FR-ONB-002, FR-AUTH-007, FR-DASH-005, FR-BILL-003, FR-REP-005; matrix localization rows; API.md (MCP, deprecated `widgets`); DATABASE.md; SECURITY.md §10; TESTING.md                                                                                                                 |

Checked and kept as is: budget copy counts a budget skipped for an archived category as kept
(the contract's `kept` field says so).

### Known issues and follow-ups (Phase 4)

- Nav groups don't start expanded by objective (J1, FR-ONB-002): a group opens when it holds
  the current page.
- Debts have a due date only; instalment schedules are deferred.
- Data retention policy (backups, legally required records) is undefined.
- Notifications are in-app only; external channels wait on Q-12.
- Deleting a workspace the user solely owns doesn't tell its other members (latent until
  invitations exist).
- Budget, goal and report figures are computed on read (no stored snapshots); fine at V1
  sizes, to watch.
- A reversed payment on a closed bill leaves it closed (closing is a decision, not a payment).
- Bangla copy, including the review's new strings, awaits a native-speaker review.

### Verification (2026-12-23, Phase 4 review fixes)

| Check                                 | Result                                                                                                                                                         |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `format:check` / `lint` + `typecheck` | ✅ / ✅ 24 tasks                                                                                                                                               |
| `pnpm test`                           | ✅ 468 unit tests (API 178: objective defaults, withdrawable on a date, equal insight windows)                                                                 |
| `pnpm test:integration`               | ✅ 300 (db 26, API 274; 5 new, 10 extended). Migration 0022 applied to the test database                                                                       |
| `pnpm build`                          | ✅ 9/9                                                                                                                                                         |
| `pnpm test:e2e` (web)                 | ✅ 95 (+1 skip), desktop and mobile; dashboard, bills, debts and recurring specs pick the objectives whose widgets they check. Marketing unchanged, not re-run |

### Verification (2026-12-21, after P4-01)

| Check                                 | Result                         |
| ------------------------------------- | ------------------------------ |
| `format:check` / `lint` / `typecheck` | ✅ / ✅ 15 tasks / ✅ 15 tasks |
| `pnpm test`                           | ✅ 334 unit tests              |
| `pnpm test:integration`               | ✅ 170 (db 17, API 153)        |

### Verification (2026-12-22, after P4-02)

| Check                                 | Result                              |
| ------------------------------------- | ----------------------------------- |
| `format:check` / `lint` / `typecheck` | ✅ / ✅ 15 tasks / ✅ 15 tasks      |
| `pnpm test`                           | ✅ 339 unit tests                   |
| `pnpm test:integration`               | ✅ 183 (db 20, API 163)             |
| web `build`                           | ✅                                  |
| `pnpm test:e2e`                       | Ran in CI only (local servers busy) |

### Verification (2026-12-22, after P4-03)

| Check                                 | Result                                                                                                                             |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `format:check` / `lint` / `typecheck` | ✅ / ✅ 15 tasks / ✅ 15 tasks                                                                                                     |
| `pnpm test`                           | ✅ 344 unit tests                                                                                                                  |
| `pnpm test:integration`               | ✅ 194 (db 22, API 172)                                                                                                            |
| web `build`                           | ✅                                                                                                                                 |
| `pnpm test:e2e`                       | ✅ web 49 (+1 skip), marketing 107 (+3 skips), locally. Fixed three stale or timing-dependent tests (journey, budgets, CSV import) |

### Verification (2026-12-22, after P4-04)

| Check                                 | Result                                                 |
| ------------------------------------- | ------------------------------------------------------ |
| `format:check` / `lint` / `typecheck` | ✅ / ✅ 15 tasks / ✅ 15 tasks                         |
| `pnpm test`                           | ✅ 344 unit tests (api 118)                            |
| `pnpm test:integration`               | ✅ 208 (db 24, API 184)                                |
| `pnpm build`                          | ✅ 9/9                                                 |
| `pnpm test:e2e`                       | ✅ web 53 (+1 skip), marketing 107 (+3 skips), locally |

### Verification (2026-12-22, after P4-09)

| Check                                 | Result                                                 |
| ------------------------------------- | ------------------------------------------------------ |
| `format:check` / `lint` / `typecheck` | ✅ / ✅ 15 tasks / ✅ 15 tasks                         |
| `pnpm test`                           | ✅ 374 unit tests                                      |
| `pnpm test:integration`               | ✅ 236 (db 26, API 210)                                |
| `pnpm build`                          | ✅ 9/9                                                 |
| `pnpm test:e2e`                       | ✅ web 69 (+1 skip), marketing 107 (+3 skips), locally |

### Verification (2026-12-22, after P4-08)

| Check                                 | Result                                                 |
| ------------------------------------- | ------------------------------------------------------ |
| `format:check` / `lint` / `typecheck` | ✅ / ✅ 15 tasks / ✅ 15 tasks                         |
| `pnpm test`                           | ✅ 369 unit tests                                      |
| `pnpm test:integration`               | ✅ 233 (db 26, API 207)                                |
| `pnpm build`                          | ✅ 9/9                                                 |
| `pnpm test:e2e`                       | ✅ web 67 (+1 skip), marketing 107 (+3 skips), locally |

### Verification (2026-12-22, after P4-07)

| Check                                 | Result                                                 |
| ------------------------------------- | ------------------------------------------------------ |
| `format:check` / `lint` / `typecheck` | ✅ / ✅ 15 tasks / ✅ 15 tasks                         |
| `pnpm test`                           | ✅ 367 unit tests                                      |
| `pnpm test:integration`               | ✅ 231 (db 26, API 205)                                |
| `pnpm build`                          | ✅ 9/9                                                 |
| `pnpm test:e2e`                       | ✅ web 65 (+1 skip), marketing 107 (+3 skips), locally |

### Verification (2026-12-22, after P4-06b)

| Check                                 | Result                                                 |
| ------------------------------------- | ------------------------------------------------------ |
| `format:check` / `lint` / `typecheck` | ✅ / ✅ 15 tasks / ✅ 15 tasks                         |
| `pnpm test`                           | ✅ 358 unit tests                                      |
| `pnpm test:integration`               | ✅ 228 (db 26, API 202)                                |
| `pnpm build`                          | ✅ 9/9                                                 |
| `pnpm test:e2e`                       | ✅ web 63 (+1 skip), marketing 107 (+3 skips), locally |

### Verification (2026-12-22, after P4-06a)

| Check                                 | Result                                                 |
| ------------------------------------- | ------------------------------------------------------ |
| `format:check` / `lint` / `typecheck` | ✅ / ✅ 15 tasks / ✅ 15 tasks                         |
| `pnpm test`                           | ✅ 358 unit tests (api 123, contracts 78, web 22)      |
| `pnpm test:integration`               | ✅ 225 (db 26, API 199)                                |
| `pnpm build`                          | ✅ 9/9                                                 |
| `pnpm test:e2e`                       | ✅ web 61 (+1 skip), marketing 107 (+3 skips), locally |

### Verification (2026-12-22, after P4-05)

| Check                                 | Result                                                 |
| ------------------------------------- | ------------------------------------------------------ |
| `format:check` / `lint` / `typecheck` | ✅ / ✅ 15 tasks / ✅ 15 tasks                         |
| `pnpm test`                           | ✅ 345 unit tests (api 119)                            |
| `pnpm test:integration`               | ✅ 221 (db 26, API 195)                                |
| `pnpm build`                          | ✅ 9/9                                                 |
| `pnpm test:e2e`                       | ✅ web 57 (+1 skip), marketing 107 (+3 skips), locally |

## Marketing landing increment (2026-12-20)

Implemented the approved marketing design with the requested refinements. This is a public
UI increment alongside the ongoing Personal Finance work, not completion of Phase 7.

- Static Bangla (`/`, default) and English (`/en/`) pages share one Astro component, with localized
  titles/descriptions, canonical links, language alternates, Open Graph locale, sitemap and robots.
- Account-focused hero and clear workspace/savings actions; complete Personal Finance,
  Bangladesh, calculators, optional AI, trust, six Coming Soon cards, FAQ, closing CTA and footer.
- Interactive sample preview has keyboard-operated Overview/Accounts/Planning tabs, reconciled
  fictional account amounts, and a simpler mobile layout with two balances and one chart.
- Savings calculator uses the existing shared bigint engine, with localized fields, validation,
  empty/success/error states and explicit rounding. Editing an input clears the previous result
  so an old estimate cannot be mistaken for the new calculation. Controls stay disabled until
  hydration to prevent native form submission if JavaScript is unavailable; a noscript message
  explains this state. Amounts never leave the browser.
- Copy distinguishes available accounts from planned transactions, budgets, goals, AI Connect,
  tax and loan calculators. Trust copy reflects existing session/export/deletion controls.
- Public Coming Soon links lead to the existing workspace feature catalog. No public waitlist
  or notification storage was added; Q-08 remains open. No legal policy was invented.
- Theme palette and responsive styling use shared UI tokens. Prototype references are unchanged.
- Playwright starts Astro preview with `--ignore-lock`, keeping it in the foreground even
  when Astro detects an agent, so the test runner can manage the server lifecycle.

Verification: repository-wide lint, typecheck, unit tests (134), and production builds passed.
Marketing browser suite: 23 passed, 1 mobile-only check skipped on desktop. Coverage includes
both languages, Bangla input/output/errors, keyboard tabs, mobile menu, FAQ, theme persistence,
section links, no calculator API requests, a safe no-JavaScript fallback, and no horizontal
overflow at 320/768/1440px.
Desktop/mobile screenshots were inspected in light/dark, including Bangla dark mode.
No DB/auth/ledger logic changed, so integration tests were not rerun for this public UI increment.

Still outside this increment: tax and loan engines, working AI Connect, privacy/terms with
owner-reviewed copy, public notifications, self-hosted fonts, and deployment/launch approval.

## Marketing visual refinement (2026-12-20)

Completed the approved follow-up plan in the existing public landing implementation:

- Self-hosted variable Manrope and Noto Sans Bengali, including Bengali/Latin subsets,
  route-aware preloads, and SIL OFL copyright/license and source records. Browsers load
  fonts from the marketing origin. No workspace dependency or shared app font setup changed.
- Reworked the hero into a layered product scene with a subtle grid, headline underline,
  decorative wallet and goal cards, and a fuller dashboard sample with recent activity.
  The mobile layout removes the floating cards and uses one upright, readable preview.
- Replaced three equal feature cards with a dominant accounts story and supporting spending
  and savings stories. Sample account totals reconcile; charts, transaction examples and
  goals are explicitly illustrative, and availability labels stay visible.
- Gave the calculator a distinct heading, clearer form grouping, and a reserved result panel.
  The existing integer engine, localized validation and browser-only input handling remain.
- Tightened the Bangladesh strip, optional AI section, trust, upcoming features and closing CTA
  so the page alternates compositions instead of repeating identical rows.
- Added restrained card/link hover states, one-time entrances and preview tab transitions.
  Static content stays visible without JavaScript; reduced motion disables entrance effects
  and removes the dashboard tilt. No continuous animations or new animation library.

Verification: repository-wide lint, typecheck, 134 unit tests and all 9 build tasks passed.
Marketing production browser suite: 27 passed, 1 mobile-only check skipped on desktop.
The suite now verifies local font loading, actual language-specific font selection and
reduced motion, alongside existing calculator, keyboard, theme, no-JavaScript and responsive
coverage. Desktop/mobile screenshots were reviewed in both themes and languages. An additional
font-delay check at 1440px and 390px kept hero heights unchanged; observed layout shift stayed
below 0.002 in those checks. No API, database or ledger changes; integration tests were not rerun.

The prototype references remain unchanged. Fonts are now self-hosted for marketing; the
web app font follow-up, legal pages, tax/loan engines, AI Connect and launch work remain open.

## Bangla-first marketing URLs (2026-12-20)

- Bangla is the marketing default at `/`; English is explicitly available at `/en/`.
- Header/footer home links and language switches use the current language's canonical URL.
  Page language, localized titles, Open Graph locale, font preloads and calculator copy follow
  the selected route. The default HTML language and `x-default` alternate are now Bangla.
- The former `/bn/` route is a static Astro redirect to `/`, preserving existing bookmarks.
  It is excluded from the sitemap, which lists only the two canonical language pages.
- This only changes the public marketing routes. Authenticated app preferences and the shared
  translation package's fallback behavior are unchanged.

Verification: repository-wide lint, typecheck, 134 unit tests and all 9 build tasks passed.
Marketing production browser suite: 31 passed, 1 mobile-only check skipped on desktop.
Verification covers default language, both directions of switching,
canonical/hreflang metadata, the legacy redirect and sitemap, along with existing bilingual
calculator, theme, accessibility and responsive checks. No API/DB changes; integration tests
are not affected by this route-only change.

## Landing sample account images (2026-12-20)

Replaced the three stacked account cards' text placeholders with the product owner's supplied
Bangladesh Bank, bKash and Taka/cash images. Original downloads and source records live in
`apps/marketing/src/assets/account-icons`; Astro generates local 38px/76px WebP derivatives.
Images use fixed dimensions and contain sizing, remain decorative beside the account labels,
and keep their original artwork. Bangla/English labels and all sample balances are unchanged.

Verification: repository-wide lint, typecheck, 134 unit tests and all 9 build tasks passed.
Marketing browser suite: 31 passed, 1 mobile-only check skipped on desktop. Visual checks
confirmed all three local images load in light/dark themes and fit at 320px, 390px and 1440px.
No API, database or financial calculation logic changed.

### Consistent account images across the landing page

Extended the same images to the hero's floating bKash card and the dashboard preview's
Overview/Accounts lists. `AccountIcon.tsx` now renders all account artwork, including the
existing stacked cards. An Astro-only helper optimizes the originals and passes plain
image URLs/srcsets to React, so the client does not import image-processing code or fetch
full-size originals. Decorative images keep fixed dimensions and consistent containment;
account names, sample amounts, language routing and financial calculations are unchanged.

Verification: repository-wide lint, typecheck, 134 unit tests and builds passed; marketing
browser suite 31 passed, 1 mobile-only check skipped on desktop. Desktop/light and mobile/dark
checks confirmed image loading before/after tab switching, high-density image selection,
no hydration errors and no horizontal overflow. No API/DB changes or integration-test impact.
