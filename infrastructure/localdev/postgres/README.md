# Local PostgreSQL

- `init/` scripts run only when the `postgres-data` volume is created for the first time
  (`pnpm dev:reset` recreates it).
- `ajkerhisab` — development database (migrations + optional seed).
- `ajkerhisab_test` — integration-test database (`pnpm test:integration`).
