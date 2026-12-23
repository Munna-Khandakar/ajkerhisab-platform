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

## Current coverage (2026-12-23, after the Phase 5 review)

| Suite                     | Tests                                                                                                                                                                                                                                                                                                   |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@ajkerhisab/money`       | 63 unit (exact arithmetic, rounding modes, allocation, parsing with Bangla digits, formatting)                                                                                                                                                                                                          |
| `@ajkerhisab/i18n`        | 14 unit (digits, lakh grouping, Asia/Dhaka dates, bn/en completeness, placeholder parity, interpolation)                                                                                                                                                                                                |
| `@ajkerhisab/contracts`   | 78 unit (calculator inputs, onboarding, accounts, transactions, imports, AI tools, paging, idempotency)                                                                                                                                                                                                 |
| `@ajkerhisab/calculators` | 54 unit (savings, loan amortization against a decimal reference, versioned tax bands)                                                                                                                                                                                                                   |
| `@ajkerhisab/ui`          | 3 unit                                                                                                                                                                                                                                                                                                  |
| `@ajkerhisab/db`          | 2 unit + 26 integration (migrations, reference data, seed, **ledger guarantees in raw SQL**: unbalanced, single-line, empty and mixed-currency entries rejected at commit, cross-workspace lines rejected, immutable lines and entries, no TRUNCATE, one reversal per entry, amounts beyond 2^53 exact) |
| `@ajkerhisab/api`         | 179 unit (env, redaction and safe error logging, cursors, permissions, ledger rules, schedules, goal and insight maths, dashboard defaults, MCP gate and options) + 276 integration with real PostgreSQL and Mailpit (see below)                                                                        |
| `@ajkerhisab/web`         | 54 unit + 95 e2e across desktop and mobile Chromium (1 desktop-only keyboard test skipped on mobile)                                                                                                                                                                                                    |
| `@ajkerhisab/marketing`   | 37 unit + 22 e2e cases across five browser/device projects                                                                                                                                                                                                                                              |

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
- **Organize** (`organize.e2e-spec.ts`): default categories, payees and tags per workspace;
  unique names; one level of subcategories; kind fixed; archive and restore (archived
  categories refuse postings); viewer read-only; cross-workspace 404.
- **Transactions** (`transactions.e2e-spec.ts`): income and expense, edits (descriptive in
  place, financial as reversal + linked replacement, concurrent edits → 409), transfers and
  card payments (never more than the card owes; renaming a payment is not re-checked), splits,
  refunds (capped, concurrent-safe, linked) and reversals, search and filters with keyset
  paging (forged cursors → 400 in `entry-cursor.spec.ts`), CSV export (formula-safe, row cap), cross-workspace 404 for
  every id in a path or body (accounts, categories, payees, tags, refund targets).
- **Imports** (`imports.e2e-spec.ts`): preview with per-row errors and duplicates, Bangla and
  semicolon files, unreadable files refused, idempotent commit re-checking rows, expiry after
  24 hours, the hourly sweep across workspaces, at most 5 open previews, cross-workspace 404.
- **Summary** (`summary.e2e-spec.ts`): monthly income, expenses net of refunds, cash flow and
  balances, reconciled against the transaction list, the accounts summary and the raw journal.
- **Reconciliations** (`reconciliations.e2e-spec.ts`): statement compare, match-only
  checkpoints, `stillMatches`, cross-workspace 404.
- **Planning (Phase 4)** has a file per feature: budgets (copy skips archived categories,
  past months read-only), goals (never below zero on any day, even backdated), recurring
  (month-end anchors kept across frequency changes, no double posting), bills (one next bill,
  reversal reopens, no schedule edits once the next bill exists), debts (repayment and its
  reversal, never another debt's entry), reports (reconciled with the journal; every CSV
  export refused to strangers), dashboard (layout defaults from objectives, insights over
  equal windows), notifications (read marks only for real notifications). Each has
  cross-workspace 404s for every id in a path or body, including outsider creates and PATCHes
  that point at another workspace's accounts, categories or payees.
- **Account data** (`account.e2e-spec.ts`): export with financial records only for owned
  workspaces (JSON and CSV), deletion that keeps a workspace shared with another owner, and
  deletion refused without a trusted Origin or a recent sign-in.
- **Tax estimate** (`tax.e2e-spec.ts`): income per category (actual, due but not recorded,
  ahead), scenarios saved as inputs only and audited without amounts, the 50 limit, viewer
  read-only, cross-workspace 404 and foreign categories refused on create and update, session,
  trusted Origin and well-formed ids, unreadable stored scenarios left out of the list.
- **Later phases** have their own files: AI Connect, MCP and MCP security
  (`mcp-security.e2e-spec.ts`, including the Personal Finance kill switch over Phase 3 to 5
  REST routes).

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
groups with duplicate check, activity log) in English plus a Bangla smoke test. Phase 3 and 4
journeys each have a spec: organize, transactions, budgets, goals, recurring, bills, debts,
reports, dashboard (default widgets from onboarding objectives, customise, insights) and
notifications; plus the calculators, AI Connect and consent, an accessibility smoke test and
localization.

**Not covered:** Google sign-in end to end (needs OAuth credentials), visual regression,
automated accessibility scanning (axe), load tests.
