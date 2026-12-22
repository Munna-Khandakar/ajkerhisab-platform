# 0003: Shared packages compile to `dist`

- **Status:** Accepted (2026-12-20)

## Context

Three different runtimes consume the shared packages: Next.js (Turbopack), Astro (Vite) and
NestJS (plain Node ESM). "Just-in-time" packages that export `.ts` source work in bundlers but
not in Node at runtime, and Node's type stripping doesn't apply under `node_modules`.

## Decision

Every runtime package (`i18n`, `money`, `calculators`, `contracts`, `db`, `ui`) compiles with
`tsc` to `dist/` (ESM, `.d.ts`, source maps). `exports` point at `dist`. Turborepo builds
dependencies first (`dependsOn: ["^build"]`) for build, typecheck, lint, test and dev, and
`pnpm dev` runs `tsc --watch` in each package. `@ajkerhisab/ui` ships its CSS from `src/styles`
(uncompiled) and exposes `./theme.css`. `@ajkerhisab/config` ships JSON/JS config only.

Dependency direction (no cycles):

```
config  (dev-only, everywhere)
i18n ← money ← calculators
i18n ← contracts
contracts, db, i18n, money → api
ui, i18n, money, calculators, contracts → web
ui, i18n, money, calculators → marketing
```

## Consequences

- Identical artifacts in every consumer. Docker images contain compiled JS only.
- A clean checkout must build before typechecking. Turbo does this automatically and caches it.
- `db` is server-only, and only `api` depends on it. The web app never imports it.
