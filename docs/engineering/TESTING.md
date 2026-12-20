# Testing strategy

| Layer       | Tool                                          | Where                                                                                               | Command                 | Needs                                               |
| ----------- | --------------------------------------------- | --------------------------------------------------------------------------------------------------- | ----------------------- | --------------------------------------------------- |
| Unit        | Vitest 5                                      | `packages/*/src/**/*.test.ts`, `apps/api/src/**/*.spec.ts`, `apps/{web,marketing}/src/**/*.test.ts` | `pnpm test`             | nothing                                             |
| Integration | Vitest 5 + real PostgreSQL                    | `packages/db/src/*.integration.test.ts`, `apps/api/test/*.e2e-spec.ts`                              | `pnpm test:integration` | `pnpm dev:infra` (uses `TEST_DATABASE_URL`)         |
| End-to-end  | Playwright 1.66 (desktop and mobile Chromium) | `apps/web/e2e`, `apps/marketing/e2e`                                                                | `pnpm test:e2e`         | Chromium installed. Runs against production builds. |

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

| Suite                     | Tests                                                                                                                                                                      |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@ajkerhisab/money`       | 38 (exact arithmetic, rounding modes, allocation, parsing with Bangla digits, formatting)                                                                                  |
| `@ajkerhisab/i18n`        | 10 (digits, lakh grouping, Asia/Dhaka dates, bn/en completeness, placeholder parity, interpolation)                                                                        |
| `@ajkerhisab/contracts`   | 17 (incl. onboarding, strict profile updates, deletion confirmation, audit paging caps)                                                                                    |
| `@ajkerhisab/calculators` | 6                                                                                                                                                                          |
| `@ajkerhisab/ui`          | 3                                                                                                                                                                          |
| `@ajkerhisab/db`          | 2 unit + 5 integration (migrations idempotent and concurrent-safe, reference data loaded by migrations, seed idempotent, enum constraint)                                  |
| `@ajkerhisab/api`         | 22 unit (env validation, health, redaction, role permissions, feature availability table) + 28 integration with real PostgreSQL and Mailpit (see below)                    |
| `@ajkerhisab/web`         | 10 unit (BFF path mapping, header allowlist, Set-Cookie handling, navigation) + 17 e2e across desktop and mobile Chromium (1 desktop-only keyboard test skipped on mobile) |
| `@ajkerhisab/marketing`   | 6 unit + 4 e2e × 2 devices (public calculator, accessible errors, theme)                                                                                                   |

### API integration tests (`apps/api/test`, real Nest app + Better Auth + PostgreSQL + Mailpit)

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
no-store headers, the full new-user journey (magic link → 3-step onboarding → dashboard →
Explore Features toggle and Notify me → honest "being built" page → activity log → theme and
language preferences → sign-out), ⌘K search, account deletion, and keyboard access to the
shell (skip link, labelled navigation, expandable branches).

**Not covered:** Google sign-in end to end (needs OAuth credentials), visual regression,
automated accessibility scanning (axe), load tests.
