# Local development

## Prerequisites

| Tool    | Version                                       | Notes                                            |
| ------- | --------------------------------------------- | ------------------------------------------------ |
| Node.js | 26 LTS (`.nvmrc`: 26.15.1; `engines` ≥ 26.13) | `nvm install && nvm use`                         |
| pnpm    | 12.30.1 (pinned in `packageManager`)          | Node 26 has no Corepack: `npm i -g pnpm@12.30.1` |
| Docker  | Docker Desktop or Engine with Compose v2      | Used only for dependencies                       |

## First run

```bash
git clone <repository-url> ajkerhisab-platform
cd ajkerhisab-platform
nvm use
pnpm install
pnpm dev:setup          # add --seed to load seed data without the prompt
pnpm dev
```

`pnpm dev:setup` is idempotent. Running it again is always safe. It:

1. Creates missing env files from their examples and generates a random `BETTER_AUTH_SECRET`.
   **It never changes an existing value.** When an example gains new settings, only the missing
   keys are appended to your file.
   `infrastructure/localdev/.env`, `apps/api/.env`, `apps/web/.env.local`, `apps/marketing/.env`, `packages/db/.env`
2. Starts Docker infrastructure and waits for the health checks (`docker compose up --wait`).
3. Applies migrations (and reference data: the feature catalog) to the development
   (`ajkerhisab`) and test (`ajkerhisab_test`) databases.
4. Asks whether to load seed data (`--seed` / `--no-seed` skip the prompt).
5. Reports whether Google sign-in is configured.

## Signing in locally

Open http://localhost:3001 and use **Continue with email**. The sign-in link is delivered to
**Mailpit** at http://localhost:8025, never to a real inbox. New accounts go through onboarding.

### Seeded people

`pnpm db:seed` (or answering yes in `pnpm dev:setup`) adds two synthetic users. Sign in as
either with **Continue with email**; the link arrives in Mailpit.

| Email                   | Scenario                                                                                                                                                                                                                                                                                                               |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `new.user@example.test` | Onboarded in Bangla, default categories and tags, no accounts: the empty states                                                                                                                                                                                                                                        |
| `salaried@example.test` | English. Six accounts (cash, bank, bKash, Nagad, credit card, DPS savings) and six months of history up to today: salary, rent, bills, transfers, card payments, a split, a refund, a reversal; budgets for each month; two savings goals; three recurring templates; two upcoming bills; a family loan and money lent |

The data is synthetic and the same on every run, dated relative to today. Seeding goes through
the API's own services (`apps/api/src/dev/scenarios.ts`), so every ledger rule applies. A
scenario whose email already exists is left alone; `pnpm dev:reset` starts from scratch. The
seed refuses `NODE_ENV=production` and any database that isn't on this machine.

**Google sign-in** appears only when `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set in
`apps/api/.env`. Create an OAuth client (type "Web application") in Google Cloud and add the
redirect URI `http://localhost:3001/api/auth/callback/google`. Use a development OAuth client,
never the production one.

## Services and ports

| Service            | URL                                                        | Config                                            |
| ------------------ | ---------------------------------------------------------- | ------------------------------------------------- |
| Marketing (Astro)  | http://localhost:3000                                      | `MARKETING_PORT` in `apps/marketing/.env`         |
| Web (Next.js)      | http://localhost:3001                                      | `WEB_PORT` in `apps/web/.env.local`               |
| API (NestJS)       | http://localhost:4000 · OpenAPI http://localhost:4000/docs | `PORT` in `apps/api/.env`                         |
| PostgreSQL 18      | 127.0.0.1:5432                                             | `POSTGRES_PORT` in `infrastructure/localdev/.env` |
| Mailpit            | http://localhost:8025 (SMTP 1025)                          | `MAILPIT_*_PORT`                                  |
| Redis (optional)   | 127.0.0.1:6379                                             | `COMPOSE_PROFILES=cache`                          |
| Adminer (optional) | http://localhost:8080                                      | `COMPOSE_PROFILES=tools`                          |

The marketing homepage defaults to Bangla at http://localhost:3000/; English is at
http://localhost:3000/en/. The language switcher navigates between these paths. The previous
`/bn/` address redirects to `/` for existing links.

All infrastructure ports bind to `127.0.0.1`. If you change a port, update the URLs that refer
to it (`DATABASE_URL` in `apps/api/.env` and `packages/db/.env`, `API_INTERNAL_URL` in
`apps/web/.env.local`, `CORS_ORIGINS`).

MinIO is intentionally **not** included. Nothing needs object storage yet, and the upstream
community image's availability is uncertain (Q-11).

## Commands

| Command                                      | What it does                                                                                                                                                                                     |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `pnpm dev:setup`                             | Idempotent bootstrap (above)                                                                                                                                                                     |
| `pnpm dev:infra`                             | Start the Docker services and wait until healthy                                                                                                                                                 |
| `pnpm dev`                                   | Run all apps with hot reload, plus `tsc --watch` for shared packages                                                                                                                             |
| `pnpm dev:stop`                              | Stop the Docker services (data is kept)                                                                                                                                                          |
| `pnpm dev:logs`                              | Follow infrastructure logs                                                                                                                                                                       |
| `pnpm dev:reset`                             | **Destructive:** deletes local Docker volumes after you type `reset`, then reruns setup                                                                                                          |
| `pnpm db:generate`                           | Generate a SQL migration from the Drizzle schema (`--name <slug>`)                                                                                                                               |
| `pnpm db:migrate`                            | Apply migrations to `DATABASE_URL` (`packages/db/.env`)                                                                                                                                          |
| `pnpm db:seed`                               | Reference data, then the seeded people (see _Seeded people_). Builds the API first; refuses `NODE_ENV=production` and non-local databases.                                                       |
| `pnpm db:studio`                             | Drizzle Studio                                                                                                                                                                                   |
| `pnpm build` / `lint` / `typecheck` / `test` | Turborepo tasks across the workspace (cached)                                                                                                                                                    |
| `pnpm test:integration`                      | PostgreSQL-backed tests (needs `dev:infra`)                                                                                                                                                      |
| `pnpm test:e2e`                              | Playwright against production builds; web e2e starts its own API (:4101) and web (:3101) on the test DB + Mailpit (first time: `pnpm --filter @ajkerhisab/web exec playwright install chromium`) |
| `pnpm format`                                | Prettier                                                                                                                                                                                         |

Run a single workspace with `pnpm --filter @ajkerhisab/<name> <script>`.

## Shared packages in development

Shared packages compile to `dist/` ([ADR-0003](../adr/0003-compiled-internal-packages.md)).
`pnpm dev` runs `tsc --watch` for each one, so changes reach the apps within a second or two.
Running one app on its own? Build its dependencies first:
`pnpm turbo run build --filter=@ajkerhisab/web^...`.

## Safety rules

- Local and CI environments use only local or throwaway databases. **Never** put production
  credentials in a local `.env`.
- `.env*` files are git-ignored. Only `.env.example` files are committed.
- Seed data is synthetic. Never load real customer data locally.

## Troubleshooting

| Symptom                                                | Fix                                                                                                             |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| `ERR_PNPM_UNSUPPORTED_ENGINE`                          | `nvm use` (Node 26)                                                                                             |
| Port already allocated                                 | Change the port in `infrastructure/localdev/.env` and the matching URLs                                         |
| `Can't find meta/_journal.json`                        | No migrations exist yet: run `pnpm db:generate`                                                                 |
| API exits with `Invalid API environment configuration` | The message lists each invalid variable. Compare `apps/api/.env` with `.env.example`.                           |
| Web shows "Something went wrong" right after sign-in   | The API isn't reachable from the web server: start it (`pnpm dev`) and infrastructure (`pnpm dev:infra`)        |
| No sign-in email arrives                               | Open Mailpit (http://localhost:8025). Check `SMTP_URL` in `apps/api/.env` and that `pnpm dev:infra` is running. |
| "Too many attempts" on sign-in                         | Magic links are limited to 5 per 5 minutes per IP. Wait, or restart the API (limits are in memory).             |
| Integration tests can't connect                        | `pnpm dev:infra`. `ajkerhisab_test` is created on first volume creation. After an old volume: `pnpm dev:reset`. |
