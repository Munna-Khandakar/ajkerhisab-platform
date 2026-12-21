# Testing strategy

| Layer       | Tool                                                                                                          | Where                                                                                               | Command                 | Needs                                                      |
| ----------- | ------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | ----------------------- | ---------------------------------------------------------- |
| Unit        | Vitest 5                                                                                                      | `packages/*/src/**/*.test.ts`, `apps/api/src/**/*.spec.ts`, `apps/{web,marketing}/src/**/*.test.ts` | `pnpm test`             | nothing                                                    |
| Integration | Vitest 5 + real PostgreSQL                                                                                    | `packages/db/src/*.integration.test.ts`, `apps/api/test/*.e2e-spec.ts`                              | `pnpm test:integration` | `pnpm dev:infra` (uses `TEST_DATABASE_URL`)                |
| End-to-end  | Playwright 1.66 (web: desktop/mobile Chromium; marketing: Chromium/Firefox/WebKit and mobile Chromium/WebKit) | `apps/web/e2e`, `apps/marketing/e2e`                                                                | `pnpm test:e2e`         | Browser engines installed. Runs against production builds. |

CI runs every layer on each pull request. Integration tests use a disposable PostgreSQL
service. See `.github/workflows/ci.yml`.

## Rules

- **Money:** every monetary function has exact-value tests: rounding modes, allocation sums,
  parsing that rejects anything ambiguous, and values beyond `Number.MAX_SAFE_INTEGER`.
- **Ledger (Phase 3+):** balanced entries, atomicity, idempotent retries, reversals, and reports
  that reconcile with the journal. These are integration tests against PostgreSQL, not mocks.
- **Tenancy (Phase 2+):** every endpoint that reads or writes workspace data gets an automated
  cross-workspace leakage test: user A must get 404/403 for workspace B's resources, through
  REST and MCP.
- **Integration tests use real infrastructure.** Unit tests may stub I/O, but never mock the
  thing under test.
- **Done means tested.** A feature isn't complete because its UI renders. It needs business
  logic, persistence, authorization, tests and UI states (see `AGENTS.md`).
- Never report a test, build or deployment as passing without running it.

## Current coverage (Phase 2, 2026-12-20)

| Suite                     | Tests                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@ajkerhisab/money`       | 38 (exact arithmetic, rounding modes, allocation, parsing with Bangla digits, formatting)                                                                                                                                                                                                                                                                                                                                                                                                       |
| `@ajkerhisab/i18n`        | 10 (digits, lakh grouping, Asia/Dhaka dates, bn/en completeness, placeholder parity, interpolation)                                                                                                                                                                                                                                                                                                                                                                                             |
| `@ajkerhisab/contracts`   | 29 (bounded normalized calculator inputs, onboarding/accounts, profile updates, deletion, audit paging and idempotency)                                                                                                                                                                                                                                                                                                                                                                         |
| `@ajkerhisab/calculators` | 45 (savings rounding, exact loan amortization/reconciliation and independent decimal reference; versioned tax bands, categories, minimums, credits and invalid cases)                                                                                                                                                                                                                                                                                                                           |
| `@ajkerhisab/ui`          | 3                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `@ajkerhisab/db`          | 2 unit + 17 integration (migrations idempotent and concurrent-safe, reference data, seed idempotent, enum constraint; **ledger guarantees with raw SQL**: unbalanced, single-line, empty and mixed-currency entries rejected at commit, cross-workspace lines rejected, immutable lines and entries, no appended lines, no TRUNCATE, posted → reversed only, one reversal per entry, account type/currency fixed with history, erasure only when explicitly enabled, amounts beyond 2^53 exact) |
| `@ajkerhisab/api`         | 33 unit (env validation, health, redaction, role permissions, feature availability, ledger rules, canonical JSON, account math) + 57 integration with real PostgreSQL and Mailpit (see below)                                                                                                                                                                                                                                                                                                   |
| `@ajkerhisab/web`         | 14 unit (BFF path mapping, header allowlist incl. Idempotency-Key, Set-Cookie handling, navigation and breadcrumbs, money input parsing and formatting) + 21 e2e across desktop and mobile Chromium (1 desktop-only keyboard test skipped on mobile)                                                                                                                                                                                                                                            |
| `@ajkerhisab/marketing`   | 36 unit + 22 e2e cases across five browser/device projects (107 passed, 3 desktop skips of the mobile-menu case); localized calculators, sharing metadata/assets, legal drafts, print/download, privacy and responsive/keyboard/theme checks                                                                                                                                                                                                                                                    |

### API integration tests (`apps/api/test`, real Nest app + Better Auth + PostgreSQL + Mailpit)

They refuse to run unless `TEST_DATABASE_URL` names a database ending in `_test`, and they apply
migrations first, so they never write to the development database.

- **Ledger:** income, split expense, transfer, card purchase and card payment balance exactly
  (card spending counted once); invalid entries write nothing; another workspace's account
  looks like a missing one; archived accounts refuse new postings but can be reversed;
  reversal mirrors on the original date, once, never of a reversal, never across workspaces;
  correction = reversal + linked replacement, and a failing correction changes nothing; one
  Opening Balance Equity account even under concurrency; account deletion erases the ledger.
- **Accounts:** onboarding creates the chosen accounts, opening balances and Bangla default
  groups in one transaction and is idempotent; opening balances post against equity (never
  income); validation (negative, fractional, oversized, future-dated, unknown type, extra
  fields); Idempotency-Key required, retries replayed, reuse → 422; rename/regroup/archive/
  restore audited; archived money still counted; history pages with running balance, hides
  reversed pairs, marks edits; internal ledger accounts never exposed; viewer read-only;
  cross-workspace 404 on every route via both workspace ids; CSRF; groups unique
  case-insensitively, deleting ungroups without moving money, defaults never recreated.
- **Export:** complete ledger per workspace with exact string amounts that balance.
- **Idempotency:** retry replays the stored result; same key + different body → 422; five
  concurrent identical requests → exactly one entry; a failed write keeps no key; keys are
  scoped per user and workspace.

- **Auth:** magic link end to end (email captured from Mailpit), single-use links, untrusted
  Origin rejected, sessions listed without tokens or IPs, revoke one / revoke others, sign-out,
  another user's session id → 404, token-exposing Better Auth endpoints disabled.
- **Onboarding:** three concurrent requests create exactly one workspace; validation issues;
  CSRF (missing Origin, foreign Origin, `Sec-Fetch-Site: cross-site`) → 403.
- **Cross-workspace leakage:** for another user's workspace, a random UUID and a malformed id,
  every workspace endpoint (read, update, features, feature toggle, activity) returns 404;
  members never see another member's account-level events.
- **Roles:** viewer can read but gets 403 on manage, update and activity; owner updates are audited.
- **Features:** effective status, enable/disable `available` only (409 otherwise), invalid key
  → 400, "Notify me" idempotent and Coming Soon only.
- **Audit:** UPDATE, DELETE and TRUNCATE on `audit_events` are rejected by the database; cursor paging.
- **Data:** export contains no tokens, passwords, secrets or IPs; account deletion requires the
  exact email and erases the user, their workspace and its audit trail, and ends the session.

### Web e2e (`apps/web/e2e`, production builds on ports 3101/4101, test DB, Mailpit)

Sign-in redirect, email validation, Bangla sign-in page, invalid-link error, security and
no-store headers, the full new-user journey (magic link → 4-step onboarding → dashboard →
Explore Features toggle and Notify me → honest "being built" page → activity log → theme and
language preferences → sign-out), ⌘K search, account deletion, and keyboard access to the
shell (skip link, labelled navigation, expandable branches), and the accounts journey
(onboarding balances, KPIs, add with amount validation, details and history, edit, archive,
groups with duplicate check, activity log) in English plus a Bangla smoke test.

**Not covered:** Google sign-in end to end (needs OAuth credentials), visual regression,
automated accessibility scanning (axe), load tests.
