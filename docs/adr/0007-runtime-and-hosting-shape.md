# 0007: Static marketing, standalone Next.js, NestJS on Dokploy

- **Status:** Accepted (2026-12-20)

## Decision

- **Marketing:** Astro `output: 'static'`, served by `nginxinc/nginx-unprivileged`, with no
  Node runtime in production. Security headers and immutable caching for `/_astro/*`. Public
  calculators run client-side in React islands; nothing is persisted or sent anywhere.
- **Web:** Next.js `output: 'standalone'` with `outputFileTracingRoot` at the monorepo root. Cache
  Components are on, so caching is opt-in (`"use cache"`). Authenticated financial data must
  never be cached in shared caches. Next.js may act as a BFF but holds no business logic.
- **API:** NestJS in a non-root Node container. `/health/live` and `/health/ready` for Dokploy.
  JSON logs in production. Shutdown hooks close the DB pool. MCP will be served from the same
  process at `/mcp` (Phase 6) until operations justify splitting it out.
- **Images** are built with `turbo prune --docker`, so lockfile-only layers cache well. The API
  uses `pnpm deploy --prod` for a minimal `node_modules`. Measured sizes: marketing ≈ 91 MB,
  web ≈ 309 MB, API ≈ 359 MB.
- No Kubernetes, no extra VPS, no second deployment orchestrator.

## Consequences

The API image is the largest. The swagger UI assets and full NestJS dependency tree are the
first candidates to slim down in Phase 7.
