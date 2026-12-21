# AjkerHisab · আজকের হিসাব

> আজকের হিসাব, আগামীর সঞ্চয়।

Financial management for Bangladesh, starting with Personal Finance. A pnpm + Turborepo
monorepo with an Astro marketing site, a Next.js web app and a NestJS API on PostgreSQL.

**Status:** early development; not ready for production use. See [PROGRESS](docs/engineering/PROGRESS.md).

## Quick start

Requires Node.js 26 (`nvm use`), pnpm 12.30.1 (`npm i -g pnpm@12.30.1`) and Docker.

```bash
pnpm install
pnpm dev:setup      # env files, Docker (PostgreSQL, Mailpit), migrations, optional seed
pnpm dev            # http://localhost:3000 · http://localhost:3001 · http://localhost:4000/docs
```

Full guide: [LOCAL-DEVELOPMENT.md](docs/engineering/LOCAL-DEVELOPMENT.md).

## Repository

```
apps/
  marketing/   Astro 7 static site + React islands         → www.ajkerhisab.com
  web/         Next.js 16 App Router (UI/BFF)               → app.ajkerhisab.com
  api/         NestJS 12 modular monolith (REST, MCP later) → api.ajkerhisab.com
packages/
  ui/          design tokens, Tailwind theme, shadcn/Radix components
  contracts/   Zod API schemas and types
  db/          Drizzle schema, migrations, seed (server-only)
  money/       exact BDT arithmetic (bigint poisha), parsing, formatting
  calculators/ pure financial calculators
  i18n/        English/Bangla messages, digits, Asia/Dhaka formatting
  config/      shared TypeScript and ESLint config
infrastructure/
  localdev/    Docker Compose for local dependencies + setup scripts
  docker/      production Dockerfiles (+ Nginx config, watch-path tool)
design/prototypes/  approved marketing and dashboard prototypes (reference, unchanged)
docs/          product, architecture, engineering, ADRs
```

## Commands

|                                                                                |                   |
| ------------------------------------------------------------------------------ | ----------------- |
| `pnpm dev` / `dev:setup` / `dev:infra` / `dev:stop` / `dev:logs` / `dev:reset` | Local development |
| `pnpm db:generate` / `db:migrate` / `db:seed` / `db:studio`                    | Database          |
| `pnpm build` / `lint` / `typecheck` / `test` / `test:integration` / `test:e2e` | Quality gates     |

## Documentation

- Product: [PRD](docs/product/PRD.md) · [Requirements](docs/product/FUNCTIONAL-REQUIREMENTS.md) · [Feature matrix](docs/product/FEATURE-MATRIX.md)
- Architecture: [Overview](docs/architecture/ARCHITECTURE.md) · [Database](docs/architecture/DATABASE.md) · [API](docs/architecture/API.md) · [Security](docs/architecture/SECURITY.md) · [MCP](docs/architecture/MCP.md) · [ADRs](docs/adr/README.md)
- Engineering: [Plan](docs/engineering/IMPLEMENTATION-PLAN.md) · [Progress](docs/engineering/PROGRESS.md) · [Local dev](docs/engineering/LOCAL-DEVELOPMENT.md) · [Deployment](docs/engineering/DEPLOYMENT.md) · [Testing](docs/engineering/TESTING.md) · [Design system](docs/engineering/DESIGN-SYSTEM.md)
- Agents: [AGENTS.md](AGENTS.md)

## Contributing

Contributions are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first. Report security issues
privately as described in [SECURITY.md](SECURITY.md).

## License

Copyright (C) 2026 Munna Khandakar.

Licensed under the [GNU Affero General Public License v3.0](LICENSE) (`AGPL-3.0-only`). If you
run a modified version as a network service, you must make your modified source available to
its users.

The license covers the code only. The **AjkerHisab** / **আজকের হিসাব** name and logo are not
licensed for use by forks or derivative services. All sample data is fictional.
