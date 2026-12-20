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

## Current coverage (Phase 1)

| Suite                     | Tests                                                                                                           |
| ------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `@ajkerhisab/money`       | 38 (exact arithmetic, rounding modes, allocation, parsing with Bangla digits, formatting)                       |
| `@ajkerhisab/i18n`        | 7 (digits, lakh grouping, Asia/Dhaka dates, translation completeness)                                           |
| `@ajkerhisab/contracts`   | 11                                                                                                              |
| `@ajkerhisab/calculators` | 6                                                                                                               |
| `@ajkerhisab/ui`          | 3                                                                                                               |
| `@ajkerhisab/db`          | 2 unit + 4 integration (migrations idempotent and concurrent-safe, seed idempotent, enum constraint)            |
| `@ajkerhisab/api`         | 7 unit (env validation, health) + 5 integration (readiness against PostgreSQL, security headers, CORS, OpenAPI) |
| `@ajkerhisab/web`         | 2 unit + 3 e2e × 2 devices                                                                                      |
| `@ajkerhisab/marketing`   | 6 unit + 4 e2e × 2 devices (public calculator, accessible errors, theme)                                        |
