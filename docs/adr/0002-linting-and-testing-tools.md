# 0002: One linter (ESLint) and one test runner (Vitest) across the repo

- **Status:** Accepted (2026-12-20)

## Context

The NestJS 12 scaffolder generates oxlint and Vitest. Next.js generates ESLint
(`eslint-config-next`). Astro generates nothing. Two linters would mean two rule sets and two
sets of editor integrations.

## Decision

- **ESLint 10 flat config everywhere**, shared from `@ajkerhisab/config/eslint/{base,react}`
  (typescript-eslint recommended, React Hooks, Prettier compatibility). The web app layers
  `eslint-config-next` on top. `.astro` files are type-checked by `astro check`.
- A repo-wide rule forbids `parseFloat`, which nudges monetary code towards `@ajkerhisab/money`.
- **Vitest 5** for unit and integration tests in every workspace, and **Playwright** for e2e.
- **Prettier** for formatting (`pnpm format`, checked in CI).
- The NestJS Observe telemetry module and `@nestjs/mau` added by the scaffolder were **removed**.
  They send data to a third-party SaaS, and observability is a Phase 7 decision (Q-13).

## Consequences

One configuration to maintain. oxlint's speed isn't needed at this size. Type-aware lint rules
can be enabled later in the shared config.
