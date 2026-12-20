# Progress

## Phase 0: Discovery and planning ✅ (2026-12-20)

- Inspected both prototypes (moved unchanged to `design/prototypes/{dashboard,marketing}`).
- Wrote the PRD, functional requirements (38 routes, 18 journeys, 31 dialogs), feature matrix,
  database/security/MCP architecture drafts, and a prioritized backlog with open questions.

## Phase 1: Engineering foundation ✅, awaiting review (2026-12-20)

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

## Next: Phase 2 (platform foundation), after review

Start with the authentication ADR (Q-01), then users, workspaces, membership and permissions,
feature availability, the app shell and navigation, and themes. See
[IMPLEMENTATION-PLAN.md](IMPLEMENTATION-PLAN.md).
