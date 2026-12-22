# AjkerHisab — Implementation Plan & Backlog

> Last updated: 2026-12-20. Status of each item is tracked in [PROGRESS.md](PROGRESS.md) and [FEATURE-MATRIX.md](../product/FEATURE-MATRIX.md).
> Priority: **P0** = launch blocker · **P1** = launch scope · **P2** = can follow launch.
> Every item's Definition of Done: business logic + persistence + authorization + tests + UI states + docs updated. A rendering UI isn't done.
> FR IDs refer to [FUNCTIONAL-REQUIREMENTS.md](../product/FUNCTIONAL-REQUIREMENTS.md).

## Phase 0 — Discovery and planning

| ID    | Item                                                           | Pri | Depends | Acceptance                                |
| ----- | -------------------------------------------------------------- | --- | ------- | ----------------------------------------- |
| P0-01 | Inspect prototypes; page, journey, dialog and widget inventory | P0  | —       | Inventory in FUNCTIONAL-REQUIREMENTS §1–2 |
| P0-02 | PRD, functional requirements, feature matrix                   | P0  | P0-01   | Docs in `docs/product`                    |
| P0-03 | Database, security and MCP architecture drafts                 | P0  | P0-01   | Docs in `docs/architecture`               |
| P0-04 | Prioritized backlog and open questions                         | P0  | P0-02   | This document                             |

## Phase 1 — Engineering foundation (current; stop for review afterwards)

| ID    | Item                                                                                    | Pri | Depends      | Acceptance                                                          |
| ----- | --------------------------------------------------------------------------------------- | --- | ------------ | ------------------------------------------------------------------- |
| P1-01 | pnpm 12 workspace + Turborepo 2.11; Node 26 pinned                                      | P0  | —            | `pnpm install` succeeds from a clean clone                          |
| P1-02 | `@ajkerhisab/config` (TS 6 and ESLint 10 presets)                                       | P0  | P1-01        | All packages extend shared configs                                  |
| P1-03 | Scaffold Astro 7.5 marketing (React islands, Tailwind 4, static)                        | P0  | P1-01        | Runs on :3000. Static build.                                        |
| P1-04 | Scaffold Next.js 16.5 web (App Router, standalone output)                               | P0  | P1-01        | Runs on :3001. Builds.                                              |
| P1-05 | Scaffold NestJS 12.7 API (ESM, env validation, health/readiness, OpenAPI)               | P0  | P1-01        | Runs on :4000. `/health` reports DB status.                         |
| P1-06 | Shared packages: money, i18n, calculators, contracts, ui, db                            | P0  | P1-02        | Compile with tsc to `dist`. Resolve from all consumers. Unit tests. |
| P1-07 | Localdev Docker Compose (Postgres 18; Mailpit; optional Redis and Adminer via profiles) | P0  | —            | Healthy services. Ports on 127.0.0.1 and configurable.              |
| P1-08 | Drizzle setup, `feature_catalog` migration and seed                                     | P0  | P1-06, P1-07 | `db:generate`, `db:migrate`, `db:seed`, `db:studio` work            |
| P1-09 | Root commands (`dev:setup`, `dev`, `dev:stop`, `dev:logs`, `dev:reset`…)                | P0  | P1-07        | Idempotent setup. Reset asks for confirmation.                      |
| P1-10 | Design tokens from prototypes (light, charcoal dark)                                    | P0  | P1-06        | Tokens consumed by marketing and web                                |
| P1-11 | Vitest and Playwright foundation                                                        | P0  | P1-03..05    | `pnpm test`, `pnpm test:e2e` run                                    |
| P1-12 | Production Dockerfiles (marketing → Nginx; web; api)                                    | P0  | P1-03..05    | Images build, run as non-root, have health checks                   |
| P1-13 | GitHub Actions CI foundation                                                            | P0  | P1-11        | Lint, typecheck, test, build, audit                                 |
| P1-14 | Dokploy strategy and watch paths documented                                             | P0  | P1-12        | `docs/engineering/DEPLOYMENT.md`                                    |

## Phase 2 — Platform foundation

| ID    | Item                                                                                                                         | Pri | Depends | Acceptance                               |
| ----- | ---------------------------------------------------------------------------------------------------------------------------- | --- | ------- | ---------------------------------------- |
| P2-01 | **Auth solution ADR** (Google, email, Next and Nest integration, self-hosting, sessions, MCP authorization-server fit, cost) | P0  | —       | ADR accepted by the user (Q-01)          |
| P2-02 | Users, identities, sessions schema                                                                                           | P0  | P2-01   | Migrations and tests                     |
| P2-03 | Google sign-in                                                                                                               | P0  | P2-02   | FR-AUTH-001. E2E login.                  |
| P2-04 | Email sign-in (Mailpit locally)                                                                                              | P0  | P2-02   | FR-AUTH-002                              |
| P2-05 | Sessions: list, revoke, logout                                                                                               | P0  | P2-03   | FR-AUTH-003/004                          |
| P2-06 | Workspaces, members, roles, permissions + `WorkspaceGuard`                                                                   | P0  | P2-02   | FR-WS-*. Cross-workspace tests.          |
| P2-07 | Feature availability service + guard + Explore Features + Notify me                                                          | P0  | P2-06   | FR-FEAT-001..007                         |
| P2-08 | Onboarding (4 steps; opening balances deferred to P3 or stubbed until ledger exists)                                         | P0  | P2-06   | FR-ONB-001/002                           |
| P2-09 | App shell: nested nav, breadcrumbs, search, language, theme, responsive                                                      | P0  | P1-10   | Matches prototype. Keyboard accessible.  |
| P2-10 | Light and dark themes                                                                                                        | P0  | P2-09   | Charcoal near-black dark, no heavy green |
| P2-11 | Audit event infrastructure                                                                                                   | P0  | P2-06   | Append-only. Redaction tested.           |
| P2-12 | RLS evaluation spike + ADR                                                                                                   | P1  | P2-06   | Decision recorded (Q-10)                 |
| P2-13 | Settings: profile, preferences                                                                                               | P1  | P2-05   | FR-SET-001/002                           |
| P2-14 | Security baseline: CSRF, CORS, headers, rate limits                                                                          | P0  | P2-05   | Security tests pass                      |

## Phase 3 — Personal Finance core

| ID    | Item                                                                 | Pri | Depends      | Acceptance                                            |
| ----- | -------------------------------------------------------------------- | --- | ------------ | ----------------------------------------------------- |
| P3-01 | **Ledger design review** (DATABASE.md §4) and sign-off               | P0  | P2-06        | Approved before write code                            |
| P3-02 | Ledger schema, balanced-entry DB trigger, immutability triggers      | P0  | P3-01        | Integration tests: unbalanced/mixed-currency rejected |
| P3-03 | `LedgerService.post` with idempotency keys                           | P0  | P3-02        | Retries don't duplicate                               |
| P3-04 | Accounts (types, opening balances, groups, archive, details)         | P0  | P3-03        | FR-ACC-001..005                                       |
| P3-05 | Categories, payees, tags (seed defaults per workspace)               | P0  | P3-02        | FR-ORG-*                                              |
| P3-06 | Income and expense                                                   | P0  | P3-04, P3-05 | FR-TX-001                                             |
| P3-07 | Transfers and card payments                                          | P0  | P3-06        | FR-TX-002/003. No income/expense impact.              |
| P3-08 | Splits                                                               | P0  | P3-06        | FR-TX-004                                             |
| P3-09 | Refunds and reversals                                                | P0  | P3-06        | FR-TX-005/006                                         |
| P3-10 | Search, filters, pagination                                          | P0  | P3-06        | FR-TX-008                                             |
| P3-11 | Financial summaries (balances, monthly totals) + reconciliation test | P0  | P3-07        | Report = ledger sums                                  |
| P3-12 | CSV export                                                           | P1  | P3-06        | FR-TX-011. Formula-injection safe.                    |
| P3-13 | CSV import (preview, errors, duplicates, idempotent commit)          | P1  | P3-06        | FR-TX-012                                             |
| P3-14 | Account reconcile (statement comparison)                             | P2  | P3-04        | FR-ACC-006                                            |
| P3-15 | Onboarding opening balances wired to ledger                          | P0  | P3-04, P2-08 | FR-ONB-003                                            |
| P3-16 | Dev seed scenarios (empty, salaried)                                 | P1  | P3-09        | Synthetic data only                                   |

## Phase 4 — Financial planning

| ID    | Item                                                                     | Pri | Depends   | Acceptance                            |
| ----- | ------------------------------------------------------------------------ | --- | --------- | ------------------------------------- |
| P4-01 | Budgets                                                                  | P0  | P3-11     | FR-BUD-*                              |
| P4-02 | Savings goals with virtual allocations                                   | P0  | P3-04     | FR-GOAL-*. No expense or cash impact. |
| P4-03 | Recurring templates + anchored recurrence + safe generation              | P0  | P3-06     | FR-REC-*. Unique occurrence.          |
| P4-04 | Bills with partial payments and next occurrence                          | P0  | P4-03     | FR-BILL-*                             |
| P4-05 | Debt and lending with interest                                           | P0  | P3-07     | FR-DEBT-*                             |
| P4-06 | Reports (cash flow, spending, net worth, budget, savings, debt) + export | P0  | P4-01..05 | FR-REP-*. Reconciliation tests.       |
| P4-07 | Dashboard widgets, customization, checklist, insights                    | P0  | P4-06     | FR-DASH-*                             |
| P4-08 | Activity log page, notifications (in-app)                                | P1  | P2-11     | FR-ACT-001, FR-NOTIF-001              |
| P4-09 | Data export and account deletion                                         | P0  | P4-06     | FR-AUTH-006/007                       |

## Phase 5 — Bangladesh localization and calculators

| ID    | Item                                                                                                          | Pri | Depends             | Acceptance                     |
| ----- | ------------------------------------------------------------------------------------------------------------- | --- | ------------------- | ------------------------------ |
| P5-01 | Full bn/en translation coverage + CI completeness check                                                       | P0  | P2-09               | FR-L10N-001                    |
| P5-02 | Bangla digit input, BDT formatting everywhere                                                                 | P0  | P1-06               | FR-L10N-002/003                |
| P5-03 | Savings calculator (public + app)                                                                             | P1  | P1-06               | FR-CALC-002                    |
| P5-04 | Loan calculator (public + app)                                                                                | P1  | P1-06               | FR-CALC-003                    |
| P5-05 | **Tax rule verification** against the official Finance Act gazette; versioned rule definitions with citations | P0  | —                   | Q-02 resolved. Boundary tests. |
| P5-06 | Tax calculator: public manual                                                                                 | P1  | P5-05               | FR-CALC-004/006/008/011        |
| P5-07 | Tax calculator: workspace-linked estimate, selection, forecast, saved scenarios, print, tax goal              | P1  | P5-05, P4-03, P4-02 | FR-CALC-005/007/009/012        |

## Phase 6 — AI Connect

| ID    | Item                                                                                         | Pri | Depends      | Acceptance                          |
| ----- | -------------------------------------------------------------------------------------------- | --- | ------------ | ----------------------------------- |
| P6-01 | **Compatibility and authorization spike** (ChatGPT, Claude, Inspector; SDK vs `@nestjs/mcp`) | P0  | P2-01        | Compatibility table + ADR (Q-03)    |
| P6-02 | OAuth authorization server / resource-server integration, consent screen                     | P0  | P6-01        | FR-AI-002                           |
| P6-03 | MCP transport + read tools                                                                   | P0  | P6-02, P4-06 | FR-AI-001/003                       |
| P6-04 | Drafts + approval workflow                                                                   | P0  | P6-03        | FR-AI-004/005. Idempotent approval. |
| P6-05 | Connected applications, revocation, expiry                                                   | P0  | P6-02        | FR-AI-006/007                       |
| P6-06 | Activity, rate limits, tool explorer                                                         | P1  | P6-03        | FR-AI-008..010                      |
| P6-07 | MCP security tests                                                                           | P0  | P6-05        | SECURITY.md §12 MCP rows            |

## Phase 7 — Marketing and launch readiness

| ID    | Item                                                                               | Pri | Depends    | Acceptance                                             |
| ----- | ---------------------------------------------------------------------------------- | --- | ---------- | ------------------------------------------------------ |
| P7-01 | Marketing landing page per prototype                                               | P0  | P1-03      | FR-MKT-001                                             |
| P7-02 | Public calculators as islands                                                      | P0  | P5-03..06  | FR-MKT-002                                             |
| P7-03 | Coming Soon, FAQ, privacy, terms                                                   | P0  | P7-01      | FR-MKT-003/005 (legal copy needs owner review)         |
| P7-04 | SEO, metadata, sitemap, canonical redirect                                         | P0  | P7-01      | FR-MKT-004                                             |
| P7-05 | Responsive and accessibility QA (desktop, tablet, mobile; keyboard; screen reader) | P0  | all UI     | Checklist complete                                     |
| P7-06 | Financial integrity test suite                                                     | P0  | P4-06      | All reconciliation and property tests green            |
| P7-07 | Security test suite                                                                | P0  | P6-07      | SECURITY.md §12 complete                               |
| P7-08 | Monitoring, error reporting, structured logs                                       | P0  | —          | Alerts configured                                      |
| P7-09 | Encrypted off-site backups + **restore drill**                                     | P0  | Q-06       | Restore verified on staging                            |
| P7-10 | Staging deployment via Dokploy                                                     | P0  | Q-04, Q-05 | All apps healthy on staging domains                    |
| P7-11 | Production launch checklist                                                        | P0  | all        | **Production deploy only with explicit user approval** |

## Critical path

`P1 → P2-01 (auth ADR) → P2-06 → P3-01 (ledger sign-off) → P3-03 → P3-06/07 → P4-06 → P6-01 → P6-04 → P7`
The tax-rule verification (P5-05) and MCP spike (P6-01) can start early in parallel because they're research-heavy.

## Open questions and blockers for the user

| ID   | Question                                                                                                                                                                                                                                                                                                                                                                                           | Needed by                            | Notes                                                         |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ | ------------------------------------------------------------- |
| Q-01 | ✅ **Resolved 2026-12-20: Better Auth** ([ADR-0008](../adr/0008-better-auth-and-bff.md)). **Authentication provider**: self-hosted library (e.g. Better Auth, Auth.js) vs hosted service. The choice must also cover acting as or integrating with the MCP OAuth authorization server.                                                                                                             | Phase 2 start                        | Candidate evaluation goes in the ADR. User approval required. |
| Q-02 | ✅ **Resolved 2026-12-22: the project owner checked the Finance Act 2026 rules against the gazette; reviewed again each year when a new Finance Act is gazetted (a new rule version, never an edit).** **Tax-rule verification**: who confirms the Finance Act 2026 slabs, thresholds, minimum tax and category rules against the official gazette? Is professional review required before launch? | Phase 5                              | Prototype values aren't authoritative                         |
| Q-03 | **ChatGPT MCP compatibility**: which ChatGPT plan or mode the target users have (connectors / developer mode), and is ChatGPT support a launch requirement?                                                                                                                                                                                                                                        | Phase 6 spike                        | Results are documented, with no universal-support claims      |
| Q-04 | **Dokploy access**: VPS specs, Dokploy version, existing services on the VPS, who can create projects. Staging on the same VPS?                                                                                                                                                                                                                                                                    | Phase 7 (deployment docs in Phase 1) | No changes to live systems without approval                   |
| Q-05 | **Domain and DNS**: who manages DNS for ajkerhisab.com? Canonical host (`www.` vs apex)? Staging hostnames?                                                                                                                                                                                                                                                                                        | Phase 7                              | Don't change live DNS without approval                        |
| Q-06 | **Backup storage target** for encrypted off-site backups (e.g. S3-compatible bucket, Backblaze B2, another server) and retention period                                                                                                                                                                                                                                                            | Phase 7                              | Also affects the privacy policy                               |
| Q-07 | **Guest demo** in production: keep a read-only demo workspace, a marketing-only preview, or drop it?                                                                                                                                                                                                                                                                                               | Phase 2                              | Prototype has guest and private local modes                   |
| Q-08 | **Notify me** on marketing (unauthenticated): collect emails (needs consent and storage) or link to sign-up?                                                                                                                                                                                                                                                                                       | Phase 7                              | Prototype stores interest locally only                        |
| Q-09 | **Feature catalog keys**: app prototype has 11 future features, marketing groups them into 6 cards, and the master instructions also name "Business Finance". Confirm the canonical list.                                                                                                                                                                                                          | Phase 2                              | Matrix maps them provisionally                                |
| Q-10 | ✅ **Resolved 2026-12-20: deferred for V1** ([ADR-0009](../adr/0009-row-level-security.md)). **RLS**: adopt PostgreSQL RLS as defense in depth?                                                                                                                                                                                                                                                    | Phase 3                              | Evaluation in P2-12                                           |
| Q-11 | **MinIO image availability**: upstream MinIO community Docker images may no longer be published or maintained. Choose an alternative S3-compatible dev store if object storage becomes needed.                                                                                                                                                                                                     | When attachments are planned         | Optional service. Not needed in V1.                           |
| Q-12 | **Email delivery provider** for production (sign-in links now; reminders later). Needed before staging: sign-in depends on it.                                                                                                                                                                                                                                                                     | Phase 2                              | Mailpit covers local only                                     |
| Q-13 | **Error reporting and monitoring tool** (self-hosted vs SaaS) and acceptable data-sharing                                                                                                                                                                                                                                                                                                          | Phase 7                              | Must support PII scrubbing                                    |
| Q-14 | **Legal content**: who provides or approves the privacy policy and terms (Bangladesh data protection considerations)?                                                                                                                                                                                                                                                                              | Phase 7                              | —                                                             |
| Q-15 | ✅ **Resolved 2026-12-20: up to 10 lines.** Split line limit: keep the prototype's 2–4 lines, or allow more?                                                                                                                                                                                                                                                                                       | Phase 3                              | UI limit only. The ledger supports n lines.                   |
