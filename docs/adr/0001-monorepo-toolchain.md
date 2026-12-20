# 0001: Monorepo and toolchain versions

- **Status:** Accepted (2026-12-20)

## Context

The master instructions mandate pnpm workspaces, Turborepo, TypeScript, Astro, Next.js and NestJS
at stable, mutually compatible, pinned versions. In December 2026 the current majors are newer
than many agents' training data, and some combinations don't fit together.

## Decision

| Tool            | Version                                                                                 | Why                                                                                                                                                                             |
| --------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Node.js         | **26 LTS** (`.nvmrc` 26.15.1; Docker `node:26.15.1-alpine3.24`; `engines` ≥ 26.13 < 27) | Astro 7 needs ≥ 22.23, Vitest 5 needs ≥ 22.12, ESLint 10 needs ≥ 22.13. 26 is the active LTS.                                                                                   |
| pnpm            | 12.30.1 (`packageManager`, `engines`)                                                   | Current stable. Catalogs pin shared versions in `pnpm-workspace.yaml`. `allowBuilds` limits install scripts; swagger's telemetry postinstall is blocked.                        |
| Turborepo       | 2.11.17                                                                                 | Dependency-aware tasks, caching, `turbo prune` for Docker                                                                                                                       |
| TypeScript      | **6.0.3**, not 7.x                                                                      | TS 7 (native compiler) is `latest`, but typescript-eslint 8.76 supports `<6.1`, and NestJS's decorator metadata relies on the TS 6 emit. Revisit when the ecosystem supports 7. |
| Next.js / React | 16.5.3 / 19.3.1                                                                         | App Router, Cache Components (caching is opt-in)                                                                                                                                |
| Astro           | 7.5.2 (+ @astrojs/react 7.1, sitemap 3.7)                                               | Static output, React islands                                                                                                                                                    |
| NestJS          | 12.7.3 (ESM)                                                                            | Modular monolith                                                                                                                                                                |
| Tailwind CSS    | 4.3.5 (`@tailwindcss/turbopack` for Next, `@tailwindcss/vite` for Astro)                | CSS-first theme shared from `@ajkerhisab/ui`                                                                                                                                    |
| Zod             | 4.6.7                                                                                   | Contracts and env validation (Standard Schema, accepted natively by Nest 12)                                                                                                    |
| Drizzle         | drizzle-orm 0.45.4, drizzle-kit 0.31.11, pg 8.23.1                                      | See ADR-0005                                                                                                                                                                    |
| PostgreSQL      | 18.7                                                                                    | Current stable major with a year of releases                                                                                                                                    |

Exact versions live in `package.json` files and the `catalog:` block. Ranges are avoided for
important dependencies.

## Consequences

- Developers need Node 26 (`nvm use`). Node 26 doesn't ship Corepack, so pnpm is installed globally.
- `eslint-config-next` 16.5 bundles plugins whose peer ranges stop at ESLint 9, although
  create-next-app 16.5 pairs it with ESLint 10. An override (`eslint:peer`) records this until upstream catches up.
- Local verification ran on Node 26.13.0. CI and Docker use 26.15.1.
