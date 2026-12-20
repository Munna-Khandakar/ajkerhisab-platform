# Architecture

AjkerHisab is a **TypeScript modular monolith** in a pnpm + Turborepo monorepo: three
independently deployable apps over shared, framework-free packages. NestJS is the only
authoritative backend.

```
                    Browser                               External AI client (Phase 6)
           ┌───────────┴───────────┐                                 │  OAuth 2.1 + MCP
   www.ajkerhisab.com      app.ajkerhisab.com                        │
   ┌───────────────┐       ┌────────────────┐   REST (server-side)   ▼
   │ apps/marketing│       │   apps/web     │──────────────►┌──────────────────────┐
   │ Astro static  │       │ Next.js 16 BFF │               │      apps/api        │
   │ + React       │       │ (no business   │◄──────────────│ NestJS 12 modular    │
   │   islands     │       │  logic)        │   JSON        │ monolith: REST /v1,  │
   └───────┬───────┘       └───────┬────────┘               │ /mcp, auth, ledger   │
           │ shared packages        │                        └──────────┬───────────┘
           ▼                        ▼                                   │ Drizzle (pg pool)
   ui · i18n · money · calculators · contracts                          ▼
                                                     db (server-only) → PostgreSQL 18 (private)
```

## Responsibilities

| Unit                      | Owns                                                                                                                     | Must not                                                                      |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------- |
| `apps/marketing`          | Public pages, SEO, sitemap, public calculators, legal pages                                                              | Call authenticated APIs or embed private data in static builds                |
| `apps/web`                | Sign-in UX, onboarding, app shell, Personal Finance UI, authenticated calculators, AI Connect UI                         | Hold business rules; access the DB; cache authenticated data in shared caches |
| `apps/api`                | AuthN/AuthZ enforcement, workspaces and membership, feature availability, ledger and reports, REST + OpenAPI, MCP, audit | Expose raw DB access to clients or MCP tools                                  |
| `@ajkerhisab/db`          | Drizzle schema, pool, migrations, seed                                                                                   | Be imported by browser code (only `api` depends on it)                        |
| `@ajkerhisab/contracts`   | Zod request/response schemas + types, shared by API and clients                                                          | Contain business logic                                                        |
| `@ajkerhisab/money`       | Exact bigint money arithmetic, parsing, formatting, rounding                                                             | Use floating point for authoritative amounts                                  |
| `@ajkerhisab/calculators` | Pure, deterministic calculators                                                                                          | Depend on frameworks, DB, auth or network                                     |
| `@ajkerhisab/i18n`        | en/bn messages, digits, Asia/Dhaka dates, number formatting                                                              | —                                                                             |
| `@ajkerhisab/ui`          | Tokens, Tailwind theme, shadcn/Radix components                                                                          | Import Next.js or Astro APIs                                                  |
| `@ajkerhisab/config`      | TS and ESLint presets                                                                                                    | Contain runtime code                                                          |

## Backend structure (`apps/api/src`)

```
config/            validated environment (Zod), injected as APP_ENV
modules/
  database/        Drizzle pool provider (DATABASE), closed on shutdown
  health/          /health/live, /health/ready
  # added per phase, one folder per domain (controller + service + repository + tests):
  # auth users workspaces features ledger accounts transactions categories budgets goals
  # recurring bills debts reports calculators imports ai-connect audit
bootstrap.ts       app factory (helmet, CORS, logging, OpenAPI, shutdown hooks)
main.ts            entry (loads .env in development only)
cli/migrate.ts     production migration entry
```

Domain modules expose services. Controllers (REST) and MCP tools are thin adapters over the
**same** services, so authorization and validation can't diverge.

## Cross-cutting rules

- **Tenancy:** every workspace-owned row carries `workspace_id`. Every protected operation checks
  identity → membership → permission → feature availability on the server. PostgreSQL RLS is
  being evaluated as defense in depth ([DATABASE.md](DATABASE.md), [SECURITY.md](SECURITY.md)).
- **Money:** [ADR-0004](../adr/0004-money-representation.md). **Ledger:** balanced journal entries;
  writes are atomic and idempotent (design in DATABASE.md, reviewed before Phase 3 writes).
- **Configuration:** each app validates its environment at startup. Only `PUBLIC_*` and
  `NEXT_PUBLIC_*` values reach browsers. Server-only modules in `apps/web` import `server-only`.
- **Observability:** structured JSON logs to stdout with secrets and financial details redacted.
  Tooling is chosen in Phase 7.

## Decisions

See [docs/adr](../adr/README.md). Deployment: [DEPLOYMENT.md](../engineering/DEPLOYMENT.md).
