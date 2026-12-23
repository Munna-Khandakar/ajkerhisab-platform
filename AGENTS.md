# AGENTS.md: instructions for coding agents

Read this first. App-level `AGENTS.md` files (apps/api, apps/web, apps/marketing) add framework
notes. This file wins on any conflict.

## Product

**AjkerHisab** (আজকের হিসাব: _আজকের হিসাব, আগামীর সঞ্চয়।_) is a workspace-based financial
management SaaS for **Bangladesh**: BDT (৳, integer poisha), Asia/Dhaka, English and Bangla. V1 is
**Personal Finance** (including the V1.1 improvements) for a single user in one personal
workspace. Future features stay visible as **Coming Soon**. No pricing, billing or payments.
External AI clients will connect through MCP with scoped, user-approved grants. Say "Features",
never "Modules", in UI copy.

Docs: `docs/product` (PRD, requirements, feature matrix), `docs/architecture`,
`docs/engineering` (plan, progress, local dev, deployment, testing, design system), `docs/adr`.

## Architecture boundaries

- `apps/api` (NestJS 12, ESM) is the **only** authoritative backend: authN/authZ, workspaces,
  feature availability, ledger, reports, REST + OpenAPI, MCP. REST and MCP use the **same**
  domain services. Organize code by domain under `src/modules/<domain>`. No microservices.
- `apps/web` (Next.js 16 App Router) is UI and BFF only. No business rules, no DB access. Never
  cache authenticated financial data in a shared cache (Cache Components are on, so caching is
  opt-in; never `"use cache"` user data without per-user keys and review). Browsers reach the
  API only through the same-origin proxy (`/api/auth/*`, `/api/v1/*`); see ADR-0008.
- `apps/marketing` (Astro 7, static): public pages and public calculators. No private data, no
  authenticated API calls. React islands only where interaction is needed.
- Packages (`@ajkerhisab/*`) compile to `dist`. Dependency direction is in ADR-0003. No cycles.
  `db` is server-only (used by `api` only). `ui` must not import `next/*` or `astro:*`.
  `calculators` stays pure.
- This repository is standalone. Do not add dependencies on external POS, restaurant or
  inventory codebases.

## Commands

```bash
nvm use && pnpm install
pnpm dev:setup            # idempotent: env files, Docker infra, migrations, optional seed
pnpm dev                  # marketing :3000, web :3001, api :4000
pnpm dev:infra | dev:stop | dev:logs | dev:reset (destructive; asks first)
pnpm db:generate --name <slug> | db:migrate | db:seed | db:studio
pnpm lint && pnpm typecheck && pnpm test && pnpm build
pnpm test:integration     # needs dev:infra
pnpm test:e2e
pnpm format
node infrastructure/docker/watch-paths.mjs   # after changing workspace deps → update DEPLOYMENT.md
```

## Conventions

- TypeScript strict, ESM. In NestJS and packages, relative imports end in `.js`.
- Validate every external input with Zod schemas from `@ajkerhisab/contracts`. Each app
  validates its environment at startup.
- Pin dependency versions. Shared versions go in the `catalog:` in `pnpm-workspace.yaml`.
  Justify any new framework in an ADR.
- Schema changes: edit `packages/db/src/schema`, run `pnpm db:generate`, review and commit the
  SQL. Migrations must be backward compatible (expand → contract).
- Design: follow `design/prototypes/*` (the reference files are read-only) and
  `docs/engineering/DESIGN-SYSTEM.md`. Use tokens and utilities from `@ajkerhisab/ui`, not
  hard-coded colors. Build light and dark themes and responsive layouts, keyboard-accessible,
  with empty, loading, error and success states.
- Small, reviewable increments. Never implement the whole product in one pass.

## Financial integrity (non-negotiable)

- Money is `bigint` minor units in code, `bigint` + currency in PostgreSQL, and an integer string
  on the wire. **Never** use floating-point arithmetic for authoritative amounts. Every division
  states its rounding mode.
- The ledger uses balanced journal entries, and writes are atomic, inside one DB transaction.
  Financial writes need an idempotency key.
- These are never income or expense: transfers, opening balances, loan principal, credit-card
  repayments, savings allocations.
- Posted history is corrected only by reversal or correction entries, never by silent edits or
  deletes. Refunds and reversals link to their originals.
- Never mix currencies. Reports must reconcile with the journal.
- Tax rules are versioned, cited definitions verified against official sources. Never invent
  slabs or rates. AI is never the calculation engine.

## Security rules

- Every protected operation checks identity, workspace membership, permission and feature
  availability **on the server**. Never trust a client-supplied workspace id. Hiding a menu
  item is not authorization.
- Every tenant table has `workspace_id`. Queries are tenant-scoped. Add a cross-workspace
  leakage test for every new data endpoint.
- In the API, every route needs a session unless marked `@Public()`. Workspace routes use
  `/:workspaceId` with `@UseGuards(WorkspaceGuard)` + `@RequirePermission(...)` (and
  `FeatureGuard` + `@RequireFeature(...)` for feature-gated routes); take the workspace from
  `@CurrentWorkspace()`, never from the body. Record important changes with `AuditService`
  inside the same transaction. Don't re-enable Better Auth endpoints listed in `disabledPaths`.
- MCP clients get explicit, scoped, revocable grants (separate from Google login). They can
  record new transactions (scope `transactions:write`, through the normal ledger rules, logged
  as the client) and can never edit, reverse or delete one (decided 2026-12-23, ADR-0010).
- Never log passwords, tokens, financial notes or unnecessary transaction details. Never commit
  secrets. Only `PUBLIC_*` and `NEXT_PUBLIC_*` reach browsers.
- Never connect local or CI environments to production databases. Never deploy, or change live
  DNS or Dokploy, without explicit approval.

## Definition of done

A feature is done only when it has working business logic, persistence, server-side
authorization, tests (unit; integration for DB, authZ and ledger; e2e for critical journeys),
complete UI states, and updated docs (`FEATURE-MATRIX.md`, `PROGRESS.md`, ADRs where relevant).
Run `lint`, `typecheck`, `test` and `build` (and integration/e2e when affected) before claiming
success, and report results faithfully. Ask before decisions that affect product behavior,
security, financial accuracy or architecture. Make minor reversible choices yourself and
document them.
